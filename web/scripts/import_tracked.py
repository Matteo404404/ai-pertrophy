"""Convert a Tracked app database (db.db, SQLite) into an ai-pertrophy backup file.

The Tracked Android app keeps its data in files/SQLite/db.db. Copy that file (with
db.db-wal next to it, or the latest writes are missing) and run:

    python web/scripts/import_tracked.py /path/to/db.db -o tracked-backup.json

Then open the web app, Settings, Import, and pick tracked-backup.json. Every record
gets an id derived from its Tracked id, and import merges by id, so running it again
later updates records instead of duplicating them.

What is converted:
- training: sessions with sets or holds, sets (weight, reps, RIR), isometric holds
  (one set per hold, in seconds), readiness and reflection scores, the gym, the
  exercises used, workout templates;
- body: bodyweight, body measurements, resting heart rate, HRV (RMSSD only), body fat
  and energy from the daily health metrics;
- food: the food diary (meal, food name, amount and unit, nutrients as Tracked stored
  them), the foods it uses as custom foods with source "Tracked", supplements as their
  own entry kind, water;
- recovery and activity: sleep logs, daily steps, cardio.

Not converted, and listed at the end of each run: the second limb of unilateral sets,
progress photos and set videos (files on the phone), goals, programs and roadmaps,
recipes and meal plans, and any table or column this script does not know. Weights
are taken as stored; the database this was written against uses kg. Calendar days of
timestamps are taken in --tz (default: this computer's time zone).
"""
import argparse
import json
import re
import shutil
import sqlite3
import sys
import tempfile
from datetime import datetime, timedelta, timezone
from pathlib import Path

try:
    from zoneinfo import ZoneInfo
except ImportError:  # pragma: no cover
    ZoneInfo = None

LIBRARY = Path(__file__).resolve().parents[1] / "src" / "data" / "exercises.json"

# Tracked muscle-group names to the app's muscles. Order matters: the first rule
# whose keyword appears in the name wins ("Biceps Femoris" is a hamstring).
MUSCLE_RULES = [
    ("Hamstrings", "hamstrings"), ("Biceps Femoris", "hamstrings"),
    ("Semitendinosus", "hamstrings"), ("Semimembr", "hamstrings"),
    ("Anterior Delts", "front_delts"), ("Medial Delts", "side_delts"),
    ("Posterior Delts", "rear_delts"), ("Delts", "front_delts"),
    ("Pec", "chest"), ("Chest", "chest"),
    ("Lat", "lats"),
    ("Upper Back", "upper_back"), ("Trap", "upper_back"), ("Rhomboid", "upper_back"),
    ("Teres", "upper_back"), ("spinat", "upper_back"), ("Subscapularis", "upper_back"),
    ("External Rotators", "upper_back"),
    ("Forearms", "forearms"),
    ("Triceps", "triceps"),
    ("Biceps", "biceps"), ("Elbow Flexors", "biceps"), ("Brachialis", "biceps"),
    ("Coracobrachialis", "biceps"),
    ("Quadriceps", "quads"), ("Vastus", "quads"), ("Rectus Femoris", "quads"),
    ("Sartorius", "quads"),
    ("Glute", "glutes"), ("Abductors", "glutes"), ("TFL", "glutes"),
    ("Adductor", "adductors"), ("Gracilis", "adductors"),
    ("Calves", "calves"), ("Lower Leg", "calves"), ("Tibialis", "calves"),
    ("Erector Spinae", "lower_back"),
    ("Abdominals", "abs"), ("Abdominus", "abs"), ("Oblique", "abs"), ("Serratus", "abs"),
]

# Tracked nutrient names to the app's nutrient keys and units. First match wins, so
# the specific names come before the general ones ("saturated" before "fat").
NUTRIENT_RULES = [
    (("energy", "calorie"), "kcal", "kcal"),
    (("saturated",), "satFat", "g"),
    (("omega-3", "omega 3", "n-3"), "omega3", "g"),
    (("protein",), "protein", "g"),
    (("carbohydrate",), "carbs", "g"),
    (("total lipid", "total fat", "fat, total", "fat"), "fat", "g"),
    (("fiber", "fibre"), "fibre", "g"),
    (("sugar",), "sugars", "g"),
    (("sodium",), "sodium", "mg"), (("potassium",), "potassium", "mg"), (("calcium",), "calcium", "mg"),
    (("iron",), "iron", "mg"), (("magnesium",), "magnesium", "mg"), (("zinc",), "zinc", "mg"),
    (("vitamin c", "ascorbic"), "vitC", "mg"), (("vitamin d",), "vitD", "µg"),
    (("vitamin b-12", "vitamin b12", "cobalamin"), "b12", "µg"), (("folate",), "folate", "µg"),
    (("vitamin a",), "vitA", "µg"), (("vitamin e", "tocopherol"), "vitE", "mg"), (("vitamin k",), "vitK", "µg"),
    (("thiamin",), "thiamin", "mg"), (("riboflavin",), "riboflavin", "mg"),
    (("vitamin b-6", "vitamin b6"), "b6", "mg"), (("niacin",), "niacin", "mg"),
    (("phosphorus",), "phosphorus", "mg"), (("selenium",), "selenium", "µg"), (("iodine",), "iodine", "µg"),
    (("copper",), "copper", "mg"), (("alcohol",), "alcohol", "g"), (("water",), "water", "g"),
]
UNIT_SCALE = {"kcal": 1, "g": 1, "mg": 1e-3, "µg": 1e-6, "mcg": 1e-6, "ug": 1e-6}

# Tracked daily health metrics the app stores, as (kind, unit Tracked uses).
HEALTH_METRICS = {
    "resting_heart_rate": "restingHr", "hrv_rmssd_ms": "hrv", "body_fat_pct": "bodyFat",
    "active_energy_kcal": "activeKcal", "total_energy_kcal": "totalKcal",
}
MEASUREMENT_METRICS = {"waist_circumference_cm": ("waist", "cm")}
DEFAULT_MEALS = {"breakfast", "lunch", "dinner", "snack"}
# Tracked cardio exercise names to the app's cardio types; first keyword found wins.
CARDIO_RULES = [("treadmill", "treadmill"), ("run", "run"), ("jog", "run"), ("walk", "walk"), ("hike", "walk"),
                ("bike", "bike"), ("cycl", "bike"), ("spin", "bike"), ("ellip", "elliptical"),
                ("cross trainer", "elliptical"), ("row", "rower"), ("stair", "stairs"), ("step mill", "stairs"),
                ("swim", "swim"), ("box", "boxing"), ("hiit", "hiit"), ("circuit", "circuit"), ("rope", "rope"),
                ("skip", "rope")]


def cardio_type(name):
    n = (name or "").lower()
    return next((t for k, t in CARDIO_RULES if k in n), "custom")
APP_EQUIPMENT = ["Barbell", "Dumbbell", "Cable", "Machine", "Smith Machine", "Bodyweight", "Kettlebell", "Bands", "Trap bar"]

# Columns every Tracked table carries for its own sync; never reported.
META_COLUMNS = {"_status", "_updated", "_created", "_changes", "accountId", "createdAt", "updatedAt", "deleted",
                "createdBy", "id"}
# Settings about the Tracked app itself (social, notifications, display); never reported.
APP_SETTINGS = {"appearance", "readinessSurvey", "intensityMeasures", "showIntensityMeasures", "lastSyncedAt", "showSessionEndSurvey",
                "showSetNotes", "trackSetVideos", "previousPlaceholderSetScope", "showUnitConversionTool", "activityEnabled",
                "streaksEnabled", "newFollowersEnabled", "updatesEnabled", "announcementsEnabled", "hideInSessionTimer",
                "clientOnboardingScreens", "currentStepsStreak", "longestStepsStreak", "lastStepsStreakDate", "stepsStreakTimezone",
                "bodyweightMovingAverageWindow", "monthlyReport", "musicStreamingEnabled", "musicStreamingService", "showAIPredictions",
                "nutritionDisplayMode", "workoutSharingEnabled", "progressionAlgorithm", "voiceLoggingEnabled", "aerobicWarmup",
                "aerobicWarmupDuration", "hideExerciseScrollBar", "languagePreference", "dashboardLayout", "cardioDistanceUnit",
                "cardioPaceDisplay", "bodyweightUnitPreference", "measurementUnitPreference", "restTimerSoundEnabled",
                "dashboardHiddenNav", "useHeartDataInReadiness"}
# App internals with no training, body or food data; never reported.
SILENT_TABLES = re.compile(
    r"^(sqlite_|__drizzle|migration_sync|sync_operations|.*_fts.*|.*search.*|.*sync_status|.*_sync_metadata|"
    r"feature_flag_lkg|ragSyncStatus|knowledgeChunks|exerciseKnowledge|chats|chatSettings|chatSources|messages|"
    r"models|sources|notifications|mcp_operation_receipts|health_write_ledger|prediction_calibration|teams|"
    r"team_members|accounts|nutrition_nutrient_categories|nutrition_nutrient_metadata|nutrition_nutrient_reference_values|"
    r"nutrition_food_category_groups|nutrition_daily_nutrition_summary|nutrition_food_frequency|nutrition_recent_foods|"
    r"check_in_response_drafts|gym_member|muscle_groups)$")


def map_muscle(name):
    for key, muscle in MUSCLE_RULES:
        if key.lower() in (name or "").lower():
            return muscle
    return None  # hip flexors, "Total Body"


def map_nutrient(name, unit):
    """(app key, factor from Tracked's unit to the app's) or None."""
    n = (name or "").lower()
    u = (unit or "").lower().replace("μ", "µ")
    for keys, key, app_unit in NUTRIENT_RULES:
        if any(k in n for k in keys):
            if key == "kcal":
                return (key, 1.0) if u in ("kcal", "") else None  # kJ stays as an extra nutrient
            if u in UNIT_SCALE and app_unit in UNIT_SCALE:
                return key, UNIT_SCALE[u] / UNIT_SCALE[app_unit]
            return (key, 1.0) if not u else None
    return None


def norm(name):
    return re.sub(r"[^a-z0-9]+", "", (name or "").lower())


def parse_ts(value):
    """Tracked timestamps are text like '2026-10-18 13:30:15.979+00' or epoch numbers. Returns epoch ms."""
    if value is None or value == "":
        return None
    if isinstance(value, (int, float)) or re.fullmatch(r"\d{9,14}(\.\d+)?", str(value)):
        v = float(value)
        return int(v if v > 1e11 else v * 1000)
    s = str(value).strip().replace(" ", "T", 1)
    s = re.sub(r"([+-]\d{2})$", r"\1:00", s).replace("Z", "+00:00")
    try:
        dt = datetime.fromisoformat(s)
    except ValueError:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return int(dt.timestamp() * 1000)


def local_day(ms, tz):
    return datetime.fromtimestamp(ms / 1000, tz).strftime("%Y-%m-%d")


def date_noon_ms(day):
    return int(datetime.fromisoformat(day).replace(hour=12, tzinfo=timezone.utc).timestamp() * 1000)


def first_int(text):
    m = re.search(r"\d+", str(text or ""))
    return int(m.group()) if m else None


def json_list(text):
    try:
        v = json.loads(text or "[]")
    except (TypeError, ValueError):
        return []
    return v if isinstance(v, list) else []


def json_obj(text):
    try:
        v = json.loads(text or "{}")
    except (TypeError, ValueError):
        return {}
    return v if isinstance(v, dict) else {}


def num(v):
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return f if f == f else None


def r1(v, d=2):
    return None if v is None else round(v, d)


def scale_1_5(v):
    n = num(v)
    return int(n) if n is not None and 1 <= n <= 5 else None


def open_copy(src):
    """Open a private copy so the source and its WAL are never written to."""
    src = Path(src)
    tmp = Path(tempfile.mkdtemp(prefix="tracked-import-"))
    for suffix in ("", "-wal", "-shm"):
        p = src.with_name(src.name + suffix)
        if p.exists():
            shutil.copy2(p, tmp / p.name)
    con = sqlite3.connect(tmp / src.name)
    con.row_factory = sqlite3.Row
    return con, tmp


class Reader:
    """Reads tables that may be missing (older Tracked versions) and records which columns were used."""

    def __init__(self, con):
        self.con = con
        self.tables = {r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}
        self.used = {}

    def cols(self, table):
        if table not in self.tables:
            return set()
        return {c[1] for c in self.con.execute(f'PRAGMA table_info("{table}")')}

    def rows(self, table, columns, where="COALESCE(deleted, 0) = 0", order=None):
        """SELECT the listed columns that exist (missing ones read as NULL)."""
        have = self.cols(table)
        if not have:
            return []
        self.used.setdefault(table, set()).update(columns)
        sel = ", ".join(f'"{c}"' if c in have else f'NULL AS "{c}"' for c in columns)
        if "deleted" not in have and where.startswith("COALESCE(deleted"):
            where = "1"
        if order and not all(part.split()[0].strip('"') in have for part in order.split(",")):
            order = None  # an older Tracked version without that column: keep the table's own order
        sql = f'SELECT {sel} FROM "{table}" WHERE {where}' + (f" ORDER BY {order}" if order else "")
        return self.con.execute(sql).fetchall()

    def unknown(self):
        """Tables with rows that were not read, and columns of read tables that were not used."""
        notes = []
        for t in sorted(self.tables):
            if SILENT_TABLES.match(t):
                continue
            try:
                n = self.con.execute(f'SELECT count(*) FROM "{t}"').fetchone()[0]
            except sqlite3.DatabaseError:
                continue
            if not n:
                continue
            if t not in self.used:
                notes.append(f"table {t} ({n} rows) not imported")
                continue
            extra = sorted(self.cols(t) - self.used[t] - META_COLUMNS - (APP_SETTINGS if t == "settings" else set()))
            if extra:
                notes.append(f"{t}: columns not imported: {', '.join(extra)}")
        return notes


def convert(con, library, tz=None):
    tz = tz or datetime.now().astimezone().tzinfo
    db = Reader(con)
    by_name = {norm(e["name"]): e["id"] for e in library}
    warnings = []

    settings = (db.rows("settings", ["unitPreference", "unitPreferenceHeight"], where="1") or [None])[0]
    if settings and settings["unitPreference"] and settings["unitPreference"] != "metric":
        warnings.append(f"unitPreference is {settings['unitPreference']!r}; weights were not converted.")
    length_unit = "in" if settings and settings["unitPreferenceHeight"] == "imperial" else "cm"

    group_names = {r["id"]: r["name"] for r in db.rows("workout_groups", ["id", "name"], where="1")}
    workout_group = {r["id"]: r["workoutGroupId"] for r in db.rows("workouts", ["id", "workoutGroupId"], where="1")}

    # Exercises: reuse the library entry when the name matches, else a custom one.
    muscles = {}
    mg_names = {r["id"]: r["name"] for r in db.rows("muscle_groups", ["id", "name"], where="1")}
    for r in db.rows("exercise_muscle_groups", ["exerciseId", "group", "muscleGroupId"]):
        m = map_muscle(mg_names.get(r["muscleGroupId"]))
        if m:
            muscles.setdefault(r["exerciseId"], {"primary": [], "secondary": []})
            key = "primary" if r["group"] == "primary" else "secondary"
            if m not in muscles[r["exerciseId"]][key]:
                muscles[r["exerciseId"]][key].append(m)
    exercise_rows = {r["id"]: r for r in db.rows(
        "exercises", ["id", "name", "equipment", "unilateral", "isBodyweight", "type"], where="1")}
    library_bodyweight = {e["id"] for e in library if e.get("bodyweight")}
    exercise_id = {}
    custom = {}
    hold_exercises = set()

    def ex_id(tid):
        if tid in exercise_id:
            return exercise_id[tid]
        row = exercise_rows.get(tid)
        name = row["name"] if row else "Unknown exercise"
        lib = by_name.get(norm(name))
        if lib:
            exercise_id[tid] = lib
            if row and row["isBodyweight"] and lib not in library_bodyweight:
                warnings.append(f"{name}: bodyweight in Tracked, not in the library entry it was matched to.")
            return lib
        mus = muscles.get(tid, {"primary": [], "secondary": []})
        secondary = [m for m in mus["secondary"] if m not in mus["primary"]]
        equipment = json_list(row["equipment"]) if row else []
        new_id = "trk-" + tid
        custom[new_id] = {
            "id": new_id, "name": name, "equipment": ", ".join(e for e in equipment if e and e != "None") or None,
            "unilateral": bool(row["unilateral"]) if row else False,
            # Tracked logs bodyweight as the load of these exercises.
            "bodyweight": bool(row["isBodyweight"]) if row else False,
            "primary": mus["primary"], "secondary": secondary, "custom": True,
        }
        exercise_id[tid] = new_id
        return new_id

    # Gyms with their equipment, mapped to the app's equipment kinds where the name says which.
    equipment_rows = {r["id"]: r for r in db.rows("equipment", ["id", "name", "category"], where="1")}
    gym_items = {}
    for r in db.rows("gym_equipment", ["gymId", "equipmentId", "outOfService"]):
        e = equipment_rows.get(r["equipmentId"])
        if e and not r["outOfService"]:
            gym_items.setdefault(r["gymId"], []).append(e)
    gym_exercises = {}
    for r in db.rows("gym_exercise", ["gymId", "exerciseId"]):
        gym_exercises.setdefault(r["gymId"], []).append(r["exerciseId"])
    gyms = []
    for g in db.rows("gyms", ["id", "name"], order="name"):
        items = gym_items.get(g["id"], [])
        kinds = sorted({k for e in items for k in APP_EQUIPMENT
                        if norm(k) in norm(e["name"]) or norm(k) == norm(e["category"])})
        gyms.append({"id": "trk-" + g["id"], "name": g["name"] or "Gym", "equipment": kinds,
                     "items": sorted({e["name"] for e in items if e["name"]}),
                     "exerciseIds": sorted({ex_id(x) for x in gym_exercises.get(g["id"], [])})})
    gym_ids = {g["id"][4:] for g in gyms}

    # Sessions, sets and holds.
    sets_by_session = {}
    for r in db.rows("sets", ["id", "sessionId", "exerciseId", "repetitions", "weight", "rir", "createdAt", "notes", "reachedFailure",
                              "method", "secondaryRepetitions", "secondaryWeight", "secondaryRir", "secondaryNotes",
                              "secondaryReachedFailure", "video", "videoMetadata", "secondaryVideo"],
                     where="COALESCE(deleted, 0) = 0 AND repetitions IS NOT NULL", order="sessionId, createdAt, id"):
        sets_by_session.setdefault(r["sessionId"], []).append(("set", r))
    holds = 0
    for r in db.rows("isometric_sets", ["id", "sessionId", "exerciseId", "primaryLimbData", "notes", "createdAt"],
                     order="sessionId, createdAt, id"):
        rounds = [x for x in json_list(r["primaryLimbData"]) if isinstance(x, dict) and num(x.get("timeInMilliseconds"))]
        for n, x in enumerate(rounds):
            sets_by_session.setdefault(r["sessionId"], []).append(("hold", r, n, x))
            holds += 1
    sessions, sets = [], []
    for s in db.rows("sessions", [
        "id", "sessionDt", "startedAt", "endedAt", "name", "workoutId", "gymId", "readinessEnergy", "readinessMood",
        "readinessSleep", "readinessSoreness", "readinessStress", "satisfaction", "intensity", "progress",
        "motivation", "enjoyment", "sessionRpe", "reflection", "duration", "deload", "completed", "enrollmentId",
        "programMesocycleIndex", "programMicrocycleIndex", "programDayIndex",
    ], order="sessionDt"):
        rows = sets_by_session.get(s["id"])
        if not rows or not s["sessionDt"]:
            continue
        day = str(s["sessionDt"])[:10]
        started = parse_ts(s["startedAt"]) or date_noon_ms(day)
        ended = parse_ts(s["endedAt"]) or (started + int(num(s["duration"]) * 1000) if num(s["duration"]) else started)
        name = s["name"] or group_names.get(workout_group.get(s["workoutId"])) or None
        sid = "trk-" + s["id"]
        before = {k: scale_1_5(s[c]) for k, c in (("sleep", "readinessSleep"), ("energy", "readinessEnergy"),
                  ("mood", "readinessMood"), ("sorenessLevel", "readinessSoreness"), ("stress", "readinessStress"))}
        after = {k: scale_1_5(s[k]) for k in ("satisfaction", "intensity", "progress", "motivation", "enjoyment")}
        rpe = num(s["sessionRpe"])
        if rpe is not None and 1 <= rpe <= 10:
            after["effort"] = int(rpe)
        before = {k: v for k, v in before.items() if v is not None}
        after = {k: v for k, v in after.items() if v is not None}
        session = {"id": sid, "date": day, "startedAt": started, "endedAt": max(ended, started), "name": name,
                   "templateId": None}
        if before or after:
            session["checkIn"] = {"before": before or None, "after": after or None}
        if s["reflection"]:
            session["notes"] = str(s["reflection"])
        if s["gymId"] in gym_ids:
            session["gymId"] = "trk-" + s["gymId"]
        if s["deload"]:
            session["deload"] = True
        ref = {k: v for k, v in {"enrollmentId": s["enrollmentId"], "meso": s["programMesocycleIndex"],
                                 "micro": s["programMicrocycleIndex"], "day": s["programDayIndex"]}.items() if v is not None}
        if ref:
            session["programRef"] = ref
        sessions.append(session)
        rows.sort(key=lambda t: (str(t[1]["createdAt"] or ""), t[1]["id"], t[2] if t[0] == "hold" else 0))
        for i, t in enumerate(rows):
            r = t[1]
            if t[0] == "set":
                sets.append(set_entry(r, sid, i, ex_id(r["exerciseId"])))
            else:
                n, x = t[2], t[3]
                eid = ex_id(r["exerciseId"])
                hold_exercises.add(eid)
                rir = num(x.get("rir"))
                sets.append({
                    "id": f"trk-{r['id']}-{n}", "sessionId": sid, "exerciseId": eid, "order": i,
                    "weight": float(num(x.get("weight")) or 0), "reps": 0,
                    "holdSec": round(num(x["timeInMilliseconds"]) / 1000, 1),
                    "rir": None if rir is None else int(rir), "done": True, "at": parse_ts(r["createdAt"]),
                })
    for eid in hold_exercises:
        if eid in custom:
            custom[eid]["hold"] = True
        else:
            warnings.append(f"{eid}: has holds in Tracked; mark it as a hold exercise in the app if it is one.")

    # Templates: per live workout group, the newest workout no session points at
    # (the master copy); groups without one use their newest workout.
    used = {r["workoutId"] for r in db.rows("sessions", ["workoutId"], where="workoutId IS NOT NULL")}
    # workout_tasks.exerciseOrder lists exercise ids; the prescriptions are the
    # workout_task_exercises rows of that task (several when it is a superset).
    tasks = {r["id"]: json_list(r["exerciseOrder"]) for r in db.rows("workout_tasks", ["id", "exerciseOrder", "workoutId"], where="1")}
    folder_names = {r["id"]: r["name"] for r in db.rows("workout_folders", ["id", "name", "position"])}
    group_folder = {r["workoutGroupId"]: folder_names.get(r["folderId"]) for r in db.rows("workout_folder_items", ["folderId", "workoutGroupId", "position"])}
    wte = {}
    for r in db.rows("workout_task_exercises",
                     ["id", "workoutTaskId", "exerciseId", "sets", "repetitions", "repsInReserve", "restPeriod", "tempo"], order="id"):
        wte.setdefault(r["workoutTaskId"], []).append(r)
    workouts_by_group = {}
    for w in db.rows("workouts", ["id", "workoutGroupId", "taskOrder", "_updated", "name", "description", "category"], order="_updated DESC"):
        workouts_by_group.setdefault(w["workoutGroupId"], []).append(w)
    templates = []
    seen_templates = set()
    for g in db.rows("workout_groups", ["id", "name", "description", "category"], order="name"):
        ws = workouts_by_group.get(g["id"])
        if not ws:
            continue
        w = next((x for x in ws if x["id"] not in used), ws[0])
        items = []
        for task_id in json_list(w["taskOrder"]):
            order = tasks.get(task_id, [])
            rows = sorted(wte.get(task_id, []),
                          key=lambda t: order.index(t["exerciseId"]) if t["exerciseId"] in order else len(order))
            group = f"trk-{task_id}" if len(rows) > 1 else None
            for t in rows:
                if not t["exerciseId"]:
                    continue
                item = {
                    "exerciseId": ex_id(t["exerciseId"]), "sets": first_int(t["sets"]) or 1,
                    "reps": t["repetitions"], "rir": first_int(t["repsInReserve"]),
                    "restSec": first_int(t["restPeriod"]),
                }
                if group:
                    item["superset"] = group
                if t["tempo"]:
                    item["tempo"] = str(t["tempo"])
                items.append(item)
        if not items:
            continue
        # Tracked keeps many identical copies (same name, same exercises and sets); keep one.
        key = (g["name"] or "Workout", tuple((i["exerciseId"], i["sets"], i["reps"], i["rir"]) for i in items))
        if key in seen_templates:
            continue
        seen_templates.add(key)
        tpl = {"id": "trk-" + g["id"], "name": g["name"] or w["name"] or "Workout", "items": items}
        if g["id"] in group_folder and group_folder[g["id"]]:
            tpl["folder"] = group_folder[g["id"]]
        description = g["description"] or w["description"]
        if description:
            tpl["description"] = str(description)
        category = g["category"] or w["category"]
        if category:
            tpl["tag"] = str(category)
        templates.append(tpl)

    weighins = [
        {"id": "trk-" + r["id"], "date": str(r["logDt"])[:10], "kg": float(r["weight"]), "source": "tracked"}
        for r in db.rows("bodyweight", ["id", "weight", "logDt"],
                         where="COALESCE(deleted, 0) = 0 AND weight > 0 AND logDt IS NOT NULL", order="logDt")
    ]

    food, foods, meals, supplements_from_checklist = convert_food(db, tz, warnings)
    water = [
        {"id": "trk-" + r["id"], "date": local_day(parse_ts(r["consumedAt"]), tz), "ml": int(r["amountMl"]),
         "at": parse_ts(r["consumedAt"])}
        for r in db.rows("nutrition_water_intake", ["id", "amountMl", "consumedAt"], order="consumedAt")
        if parse_ts(r["consumedAt"]) and num(r["amountMl"]) and 0 < num(r["amountMl"]) <= 5000
    ]
    goal = db.rows("nutrition_water_goals", ["dailyGoalMl", "effectiveFrom", "isActive"], order="effectiveFrom DESC")
    settings_patch, phases = convert_settings_and_phases(db, warnings, num(goal[0]["dailyGoalMl"]) if goal else None)

    health, measurements = convert_health(db, tz, length_unit, warnings)
    cardio = convert_cardio(db, exercise_rows, tz)

    data = {
        "exercises": sorted(custom.values(), key=lambda e: e["name"]),
        "sessions": sessions, "sets": sets, "templates": templates,
        "weighins": weighins, "food": food + supplements_from_checklist, "foods": foods, "meals": meals,
        "water": water, "health": health, "cardio": cardio, "gyms": gyms, "measurements": measurements, "phases": phases,
    }
    if holds:
        warnings.append(f"{holds} holds imported as sets in seconds.")
    warnings.extend("Not imported: " + n for n in db.unknown())
    return data, warnings, settings_patch


def set_entry(r, sid, order, exercise_id):
    """One set with what Tracked kept beside the numbers: note, failure, method, the second limb, a video reference."""
    out = {
        "id": "trk-" + r["id"], "sessionId": sid, "exerciseId": exercise_id, "order": order,
        "weight": float(r["weight"] or 0), "reps": int(r["repetitions"]),
        "rir": None if r["rir"] is None else int(r["rir"]), "done": True, "at": parse_ts(r["createdAt"]),
    }
    if r["notes"]:
        out["note"] = str(r["notes"])
    if r["reachedFailure"]:
        out["failure"] = True
    if r["method"]:
        out["method"] = str(r["method"])
        if "warm" in str(r["method"]).lower():
            out["warmup"] = True
    if r["secondaryRepetitions"] is not None:
        side = {"weight": float(r["secondaryWeight"] if r["secondaryWeight"] is not None else (r["weight"] or 0)),
                "reps": int(r["secondaryRepetitions"]),
                "rir": None if r["secondaryRir"] is None else int(r["secondaryRir"])}
        if r["secondaryNotes"]:
            side["note"] = str(r["secondaryNotes"])
        if r["secondaryReachedFailure"]:
            side["failure"] = True
        out["side2"] = side
    video = r["video"] or r["secondaryVideo"]
    if video:
        # Only a reference: the file stays on the phone that recorded it.
        out["videoRef"] = str(video)[:300]
    return out


def tracked_phase_type(text):
    t = (text or "").lower()
    for keys, kind in ((("cut", "fat", "lose", "deficit"), "cut"), (("bulk", "gain", "surplus"), "bulk"),
                       (("strength", "peak", "power"), "strength"), (("maint",), "maintain")):
        if any(k in t for k in keys):
            return kind
    return "hypertrophy"


def convert_settings_and_phases(db, warnings, water_goal):
    """Settings that fit the app go into a settings patch; goals go to the phase that covers today, else the latest."""
    s = (db.rows("settings", ["dailyStepsGoal", "weeklyCardioMinutesGoal", "bodyweightGoal", "bodyweightTarget",
                              "bodyweightRate", "weekStartsOn", "defaulRestPeriod", "defaultUnilateralRestPeriod",
                              "warmupRestPeriod", "preferredSleepSource", "trackWarmupSets", "bodyweightGoalStart"],
                 where="1") or [None])[0]
    patch, mapped = {}, []
    if s and num(s["defaulRestPeriod"]) and num(s["defaulRestPeriod"]) > 0:
        patch["restSec"] = int(num(s["defaulRestPeriod"]))
        mapped.append(f"rest {patch['restSec']} s")
    if water_goal:
        patch["waterGoalMl"] = int(water_goal)
        mapped.append(f"water goal {int(water_goal)} ml")
    goals = {}
    if s:
        if num(s["dailyStepsGoal"]):
            goals["stepsPerDay"] = int(num(s["dailyStepsGoal"]))
        if num(s["weeklyCardioMinutesGoal"]):
            goals["cardioMinPerWeek"] = int(num(s["weeklyCardioMinutesGoal"]))
        rate = num(s["bodyweightRate"])
        if rate is not None:
            # Tracked stores the rate as a size; the goal says the direction.
            goals["weightRatePerWeek"] = -abs(rate) if (s["bodyweightGoal"] or "") == "lose" else abs(rate) if (s["bodyweightGoal"] or "") == "gain" else 0
        for col, why in (("weekStartsOn", "weeks start on Monday in the app"), ("defaultUnilateralRestPeriod", "the app has one rest default"),
                         ("warmupRestPeriod", "warm-up sets have no own rest in the app"), ("preferredSleepSource", "choose the sleep source in Recovery"),
                         ("trackWarmupSets", "warm-up sets are kept when a set's method says so"), ("bodyweightTarget", "the app has no target weight")):
            if s[col] not in (None, "", 0, -1):
                warnings.append(f"Setting not mapped: {col} = {s[col]} ({why}).")
    phases = []
    for p in db.rows("phases", ["id", "title", "phaseType", "plannedStart", "plannedEnd", "actualStart", "actualEnd", "status"], order="sortOrder"):
        start = str(p["actualStart"] or p["plannedStart"] or "")[:10]
        end = str(p["actualEnd"] or p["plannedEnd"] or "")[:10]
        if len(start) == 10 and len(end) == 10 and end >= start:
            phases.append({"id": "trk-phase-" + p["id"], "type": tracked_phase_type(f"{p['phaseType']} {p['title']}"),
                           "name": p["title"] or None, "start": start, "end": end, "goals": {}})
    if not phases:
        for r in db.rows("roadmaps", ["id", "title", "startedAt", "targetEndDate", "status", "description"]):
            start = str(r["startedAt"] or (s["bodyweightGoalStart"] if s else "") or "")[:10]
            end = str(r["targetEndDate"] or "")[:10]
            if len(start) == 10 and len(end) == 10 and end >= start:
                kind = {"lose": "cut", "gain": "bulk"}.get((s["bodyweightGoal"] if s else "") or "", "hypertrophy")
                phases.append({"id": "trk-roadmap-" + r["id"], "type": kind, "name": r["title"] or None, "start": start, "end": end, "goals": {}})
    if goals and phases:
        today = datetime.now().strftime("%Y-%m-%d")
        target = next((p for p in phases if p["start"] <= today <= p["end"]), phases[-1])
        target["goals"] = goals
        mapped.append(f"goals {', '.join(goals)} on phase {target['name'] or target['start']}")
    elif goals:
        warnings.append("Goals not mapped (no phase or roadmap with dates): " + ", ".join(f"{k} {v}" for k, v in goals.items()))
    if mapped:
        warnings.append("Settings mapped: " + "; ".join(mapped) + ".")
    return patch, phases


def nutrient_table(db):
    units = {r["id"]: r["symbol"] or r["code"] for r in db.rows("nutrition_measurement_units", ["id", "code", "symbol"])}
    out = {}
    for r in db.rows("nutrition_nutrients", ["id", "code", "name", "unitId"]):
        unit = units.get(r["unitId"]) or ""
        out[r["id"]] = (r["name"] or r["code"] or str(r["id"]), unit, map_nutrient(r["name"] or r["code"], unit))
    return out


def is_supplement(food, category, attrs):
    words = " ".join([category or "", food["sourceDatabase"] or "", *attrs]).lower()
    return "supplement" in words


def convert_food(db, tz, warnings):
    """Food diary entries, the foods they use (as custom foods), meals and supplements."""
    nutrients = nutrient_table(db)
    per100 = {}
    extras100 = {}
    for r in db.rows("nutrition_food_nutrients", ["foodId", "nutrientId", "valuePer100g"]):
        v = num(r["valuePer100g"])
        if v is None or r["nutrientId"] not in nutrients:
            continue
        name, unit, mapped = nutrients[r["nutrientId"]]
        if mapped:
            per100.setdefault(r["foodId"], {})[mapped[0]] = round(v * mapped[1], 4)
        else:
            label = f"x:{name}" if not unit or f"({unit})" in name else f"x:{name} ({unit})"
            extras100.setdefault(r["foodId"], {})[label] = v
    categories = {r["id"]: r["name"] for r in db.rows("nutrition_food_categories", ["id", "name"])}
    attrs = {}
    for r in db.rows("nutrition_food_attributes", ["foodId", "attributeType", "value"]):
        attrs.setdefault(r["foodId"], []).extend([str(r["attributeType"] or ""), str(r["value"] or "")])
    portions = {}
    for r in db.rows("nutrition_food_portions", ["foodId", "description", "gramWeight"]):
        if num(r["gramWeight"]):
            portions.setdefault(r["foodId"], []).append([r["description"] or "portion", num(r["gramWeight"])])
    food_rows = {r["id"]: r for r in db.rows(
        "nutrition_foods", ["id", "name", "brand", "categoryId", "sourceDatabase", "sourceId", "gtinUpc", "isLiquid"],
        where="1")}
    meal_rows = {r["id"]: r for r in db.rows(
        "nutrition_meals", ["id", "consumedAt", "consumedDate", "mealCategory", "mealLabel", "customName", "timeOfDay"])}

    entries, used_foods, meals = [], {}, {}
    for e in db.rows("nutrition_food_log_entries", [
        "id", "foodId", "mealId", "sortOrder", "servingSize", "servingUnit", "displayUnit", "gramsEquivalent",
        "calories", "proteinG", "carbsG", "fatG", "fiberG", "sodiumMg", "customNutritionOverride", "consumedAt",
        "mealCategory", "notes", "source", "originalPortionAmount", "timeOfDay",
    ], order="consumedAt, sortOrder, id"):
        f = food_rows.get(e["foodId"])
        meal = meal_rows.get(e["mealId"])
        at = parse_ts(e["consumedAt"]) or (parse_ts(meal["consumedAt"]) if meal else None)
        day = (str(meal["consumedDate"])[:10] if meal and meal["consumedDate"] else None) or (local_day(at, tz) if at else None)
        if not day:
            continue
        amount = num(e["servingSize"])
        unit = e["displayUnit"] or e["servingUnit"]
        grams = num(e["gramsEquivalent"])
        if grams is None and unit and unit.lower() in ("g", "gram", "grams", "ml"):
            grams = amount
        override = json_obj(e["customNutritionOverride"])
        stored = {"kcal": num(override.get("calories", e["calories"])), "protein": num(override.get("proteinG", e["proteinG"])),
                  "carbs": num(override.get("carbsG", e["carbsG"])), "fat": num(override.get("fatG", e["fatG"])),
                  "fibre": num(override.get("fiberG", e["fiberG"])), "sodium": num(override.get("sodiumMg", e["sodiumMg"]))}
        extra = {}
        if grams and f is not None:
            for k, v in per100.get(f["id"], {}).items():
                if stored.get(k) is None:
                    extra[k] = round(v * grams / 100, 4)
            for k, v in extras100.get(f["id"], {}).items():
                extra[k] = round(v * grams / 100, 4)
        name = (f["name"] if f is not None else None) or "Unknown food"
        category = categories.get(f["categoryId"]) if f is not None else None
        supplement = f is not None and is_supplement(f, category, attrs.get(f["id"], []))
        cat = (meal["mealCategory"] if meal else None) or e["mealCategory"]
        label = (meal["customName"] or meal["mealLabel"]) if meal else None
        if cat and cat.lower() in DEFAULT_MEALS and not label:
            meal_key = cat.lower()
        elif meal:
            meal_key = "trk-" + meal["id"]
            meals[meal_key] = {"id": "trk-meal-" + meal["id"], "date": day, "key": meal_key,
                               "name": label or (cat or "Meal").capitalize(), "order": 4 + int(num(meal["timeOfDay"]) or 0) / 10000}
        else:
            meal_key = (cat or "snack").lower() if (cat or "snack").lower() in DEFAULT_MEALS else "snack"
        entry = {
            "id": "trk-" + e["id"], "date": day, "name": name, "grams": r1(grams) or 0,
            "kcal": r1(stored["kcal"], 1) or 0, "protein": r1(stored["protein"]) or 0, "carbs": r1(stored["carbs"]) or 0,
            "fat": r1(stored["fat"]) or 0, "fibre": r1(stored["fibre"]),
            "nutrients": {**({"sodium": stored["sodium"]} if stored["sodium"] is not None else {}), **extra},
            "meal": meal_key, "amount": amount, "unit": unit, "at": at,
            "foodId": f"custom:trk-food-{e['foodId']}" if f is not None else None, "source": "Tracked",
            "kind": "supplement" if supplement else "food",
        }
        if amount is not None and unit:
            entry["portion"] = f"{amount:g} {unit}"
        entries.append(entry)
        if f is not None:
            used_foods[f["id"]] = (f, grams, stored, supplement)

    foods = []
    for fid, (f, grams, stored, supplement) in sorted(used_foods.items()):
        p = dict(per100.get(fid, {}))
        if not p and grams:
            # No per-100 g values: derive them from the logged entry, as Tracked stored it.
            p = {k: round(v * 100 / grams, 3) for k, v in stored.items() if v is not None}
        p.update({k: v for k, v in extras100.get(fid, {}).items()})
        foods.append({
            "id": "trk-food-" + fid, "name": f["name"] or "Food", "kind": "custom", "per100": p,
            "portions": portions.get(fid, []), "brand": f["brand"], "barcode": f["gtinUpc"],
            "sourceId": f"tracked:{fid}", "source": "Tracked", "licence": None, "supplement": supplement or None,
        })

    supplements = []
    items = {r["id"]: r for r in db.rows("checklist_items", ["id", "type", "title", "config"], where="COALESCE(deleted, 0) = 0 AND type = 'supplement'")}
    for c in db.rows("checklist_completions", ["id", "checklistItemId", "logDt", "completedAt"]):
        it = items.get(c["checklistItemId"])
        if not it or not c["logDt"]:
            continue
        cfg = json_obj(it["config"])
        dose = num(cfg.get("dose") if cfg.get("dose") is not None else cfg.get("amount"))
        unit = cfg.get("unit") or cfg.get("doseUnit")
        supplements.append({
            "id": "trk-chk-" + c["id"], "date": str(c["logDt"])[:10], "name": it["title"] or cfg.get("name") or "Supplement",
            "grams": 0, "kcal": 0, "protein": 0, "carbs": 0, "fat": 0, "nutrients": {}, "kind": "supplement",
            "amount": dose, "unit": unit, "at": parse_ts(c["completedAt"]), "meal": "snack", "source": "Tracked",
        })
    return entries, foods, sorted(meals.values(), key=lambda m: (m["date"], m["order"])), supplements


def convert_health(db, tz, length_unit, warnings):
    health, measurements, skipped = [], [], {}
    for r in db.rows("sleep_logs", ["id", "logDt", "durationMinutes", "timeInBedMinutes", "bedtimeAt", "wakeAt",
                                    "deepMinutes", "remMinutes", "lightMinutes", "awakeMinutes", "efficiency",
                                    "quality", "source"], order="logDt"):
        if not r["logDt"] or not num(r["durationMinutes"]):
            continue
        day = str(r["logDt"])[:10]
        end = parse_ts(r["wakeAt"])
        start = parse_ts(r["bedtimeAt"])
        in_bed = num(r["timeInBedMinutes"]) or num(r["durationMinutes"])
        if end is None:
            # No times stored: place the night so it ends at 07:00 local on the day it belongs to.
            end = int(datetime.fromisoformat(day).replace(hour=7, tzinfo=tz).timestamp() * 1000)
        if start is None:
            start = end - int(in_bed * 60000)
        stages = {k: int(num(r[c])) for k, c in (("deep", "deepMinutes"), ("rem", "remMinutes"),
                  ("light", "lightMinutes"), ("awake", "awakeMinutes")) if num(r[c]) is not None}
        rec = {"id": "trk-sleep-" + r["id"], "kind": "sleep", "date": day, "start": start, "end": end,
               "asleepMin": int(num(r["durationMinutes"])), "source": "tracked", "origin": "tracked"}
        if stages:
            rec["stageMin"] = stages
        if num(r["efficiency"]) is not None:
            rec["efficiency"] = num(r["efficiency"])
        if scale_1_5(r["quality"]):
            rec["quality"] = scale_1_5(r["quality"])
        health.append(rec)
    for r in db.rows("daily_steps", ["id", "steps", "logDt", "source"], order="logDt"):
        if r["logDt"] and num(r["steps"]) is not None:
            health.append({"id": "trk-steps-" + r["id"], "kind": "steps", "date": str(r["logDt"])[:10],
                           "value": int(num(r["steps"])), "source": "tracked", "origin": "tracked"})
    for r in db.rows("health_daily_metrics", ["id", "metric", "logDt", "value", "unit", "source"], order="logDt"):
        v = num(r["value"])
        if v is None or not r["logDt"]:
            continue
        if r["metric"] in HEALTH_METRICS:
            health.append({"id": "trk-hm-" + r["id"], "kind": HEALTH_METRICS[r["metric"]], "date": str(r["logDt"])[:10],
                           "value": v, "source": "tracked", "origin": "tracked:" + (r["source"] or "manual")})
        elif r["metric"] in MEASUREMENT_METRICS:
            site, unit = MEASUREMENT_METRICS[r["metric"]]
            measurements.append({"id": "trk-hm-" + r["id"], "date": str(r["logDt"])[:10], "site": site, "value": v, "unit": unit})
        else:
            skipped[r["metric"]] = skipped.get(r["metric"], 0) + 1
    for metric, n in sorted(skipped.items()):
        # hrv_sdnn_ms is a different HRV measure from the app's RMSSD and is never mixed with it.
        warnings.append(f"Not imported: health_daily_metrics {metric} ({n} rows)")
    for r in db.rows("measurements", ["id", "category", "site", "value", "logDt", "source"], order="logDt"):
        v = num(r["value"])
        if v is None or not r["logDt"] or not r["site"]:
            continue
        unit = "%" if "fat" in str(r["category"]).lower() or "fat" in str(r["site"]).lower() else length_unit
        measurements.append({"id": "trk-" + r["id"], "date": str(r["logDt"])[:10],
                             "site": str(r["site"]).lower().replace(" ", "_"), "value": v, "unit": unit})
    return health, measurements


def convert_cardio(db, exercise_rows, tz):
    sessions = {r["id"]: r for r in db.rows("sessions", ["id", "sessionDt", "startedAt"], where="1")}
    out = []
    for r in db.rows("cardio", ["id", "sessionId", "exerciseId", "unitOfDistance", "distance", "time", "calories",
                                "avgHeartRate", "maxHeartRate", "notes", "startedAt", "perceivedEffort", "rounds",
                                "incline", "speed", "resistance", "elevation"]):
        secs = num(r["time"])  # Tracked shows cardio time as seconds
        if not secs:
            continue
        s = sessions.get(r["sessionId"])
        start = parse_ts(r["startedAt"]) or (parse_ts(s["startedAt"]) if s else None)
        day = (str(s["sessionDt"])[:10] if s and s["sessionDt"] else None) or (local_day(start, tz) if start else None)
        if not day:
            continue
        dist = num(r["distance"])
        unit = (r["unitOfDistance"] or "km").lower()
        km = None if dist is None else dist * (1.609344 if unit.startswith("mi") else 0.001 if unit in ("m", "meters") else 1)
        ex = exercise_rows.get(r["exerciseId"])
        speed = num(r["speed"])
        fields = {k: v for k, v in {
            "speedKmh": r1(speed * (1.609344 if unit.startswith("mi") else 1), 2) if speed is not None else None,
            "inclinePct": num(r["incline"]), "level": num(r["resistance"]), "elevationM": num(r["elevation"]),
            "rounds": num(r["rounds"]),
        }.items() if v is not None}
        rpe = num(r["perceivedEffort"])
        entry = {"id": "trk-" + r["id"], "date": day, "start": start, "minutes": round(secs / 60, 1),
                 "type": cardio_type(ex["name"] if ex else None), "name": (ex["name"] if ex else None) or "Cardio", "distanceKm": r1(km, 3),
                 "kcal": num(r["calories"]), "note": r["notes"] or None,
                 "avgHr": num(r["avgHeartRate"]), "maxHr": num(r["maxHeartRate"]),
                 "rpe": int(rpe) if rpe is not None and 1 <= rpe <= 10 else None, "fields": fields}
        out.append({k: v for k, v in entry.items() if v is not None})
    return out


def to_backup(data, now=None):
    now = now or datetime.now(timezone.utc)
    return {"format": "ai-pertrophy-backup", "version": 1,
            "exportedAt": now.strftime("%Y-%m-%dT%H:%M:%S.000Z"), "data": data}


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("db", help="path to Tracked db.db")
    ap.add_argument("-o", "--out", default="tracked-backup.json")
    ap.add_argument("--tz", help="IANA time zone for calendar days, e.g. Europe/Amsterdam")
    args = ap.parse_args(argv)
    tz = ZoneInfo(args.tz) if args.tz and ZoneInfo else None
    library = json.loads(LIBRARY.read_text())
    con, tmp = open_copy(args.db)
    try:
        data, warnings, patch = convert(con, library, tz)
    finally:
        con.close()
        shutil.rmtree(tmp, ignore_errors=True)
    backup = to_backup(data)
    if patch:
        backup["data"]["settingsPatch"] = patch
    Path(args.out).write_text(json.dumps(backup, indent=1, ensure_ascii=False) + "\n")
    print(f"Wrote {args.out}: " + ", ".join(f"{len(v)} {k}" for k, v in data.items() if isinstance(v, list)), file=sys.stderr)
    for w in warnings:
        print("Note: " + w, file=sys.stderr)


if __name__ == "__main__":
    main()
