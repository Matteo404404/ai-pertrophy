"""Convert a Tracked app database (db.db, SQLite) into an ai-pertrophy backup file.

The Tracked Android app keeps its data in files/SQLite/db.db. Copy that file (with
db.db-wal next to it, or the latest writes are missing) and run:

    python web/scripts/import_tracked.py /path/to/db.db -o tracked-backup.json

Then open the web app, Settings, Import, and pick tracked-backup.json. Import merges
by id, so running it again later updates records instead of duplicating them.

What is converted: sessions that have sets, their sets (weight, reps, RIR), the
exercises they use, workout templates, and bodyweight entries. Isometric sets,
the second limb of unilateral sets, cardio, nutrition, sleep and steps are skipped.
Weights are taken as stored; the database this was written against uses kg.
"""
import argparse
import json
import re
import shutil
import sqlite3
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path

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


def map_muscle(name):
    for key, muscle in MUSCLE_RULES:
        if key.lower() in (name or "").lower():
            return muscle
    return None  # hip flexors, "Total Body"


def norm(name):
    return re.sub(r"[^a-z0-9]+", "", (name or "").lower())


def parse_ts(value):
    """Tracked timestamps look like '2026-10-18 13:30:15.979+00'. Returns epoch ms."""
    if not value:
        return None
    s = str(value).strip().replace(" ", "T", 1)
    s = re.sub(r"([+-]\d{2})$", r"\1:00", s).replace("Z", "+00:00")
    try:
        dt = datetime.fromisoformat(s)
    except ValueError:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return int(dt.timestamp() * 1000)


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


def convert(con, library):
    by_name = {norm(e["name"]): e["id"] for e in library}
    cur = con.cursor()
    warnings = []

    unit = cur.execute("SELECT unitPreference FROM settings LIMIT 1").fetchone()
    if unit and unit[0] and unit[0] != "metric":
        warnings.append(f"unitPreference is {unit[0]!r}; weights were not converted.")

    group_names = {r["id"]: r["name"] for r in cur.execute("SELECT id, name FROM workout_groups")}
    workout_group = {r["id"]: r["workoutGroupId"] for r in cur.execute("SELECT id, workoutGroupId FROM workouts")}

    # Exercises: reuse the library entry when the name matches, else a custom one.
    muscles = {}
    for r in cur.execute(
        'SELECT emg.exerciseId, emg."group" AS grp, mg.name FROM exercise_muscle_groups emg '
        "JOIN muscle_groups mg ON mg.id = emg.muscleGroupId WHERE COALESCE(emg.deleted, 0) = 0"
    ):
        m = map_muscle(r["name"])
        if m:
            muscles.setdefault(r["exerciseId"], {"primary": [], "secondary": []})
            key = "primary" if r["grp"] == "primary" else "secondary"
            if m not in muscles[r["exerciseId"]][key]:
                muscles[r["exerciseId"]][key].append(m)
    ex_cols = {c[1] for c in cur.execute("PRAGMA table_info(exercises)")}
    bw_col = "isBodyweight" if "isBodyweight" in ex_cols else "0"
    exercise_rows = {r["id"]: r for r in cur.execute(
        f"SELECT id, name, equipment, unilateral, {bw_col} AS isBodyweight FROM exercises")}
    library_bodyweight = {e["id"] for e in library if e.get("bodyweight")}
    exercise_id = {}
    custom = {}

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

    # Sessions and sets.
    sessions, sets = [], []
    set_rows = cur.execute(
        "SELECT id, sessionId, exerciseId, repetitions, weight, rir, createdAt FROM sets "
        "WHERE COALESCE(deleted, 0) = 0 AND repetitions IS NOT NULL ORDER BY sessionId, createdAt, id"
    ).fetchall()
    sets_by_session = {}
    for r in set_rows:
        sets_by_session.setdefault(r["sessionId"], []).append(r)
    for s in cur.execute(
        "SELECT id, sessionDt, startedAt, endedAt, name, workoutId FROM sessions "
        "WHERE COALESCE(deleted, 0) = 0 ORDER BY sessionDt"
    ).fetchall():
        rows = sets_by_session.get(s["id"])
        if not rows or not s["sessionDt"]:
            continue
        day = str(s["sessionDt"])[:10]
        started = parse_ts(s["startedAt"]) or date_noon_ms(day)
        name = s["name"] or group_names.get(workout_group.get(s["workoutId"])) or None
        sid = "trk-" + s["id"]
        sessions.append({
            "id": sid, "date": day, "startedAt": started,
            "endedAt": parse_ts(s["endedAt"]) or started, "name": name, "templateId": None,
        })
        for i, r in enumerate(rows):
            sets.append({
                "id": "trk-" + r["id"], "sessionId": sid, "exerciseId": ex_id(r["exerciseId"]),
                "order": i, "weight": float(r["weight"] or 0), "reps": int(r["repetitions"]),
                "rir": None if r["rir"] is None else int(r["rir"]), "done": True,
                "at": parse_ts(r["createdAt"]),
            })

    # Templates: per live workout group, the newest workout no session points at
    # (the master copy); groups without one use their newest workout.
    used = {r[0] for r in cur.execute("SELECT workoutId FROM sessions WHERE workoutId IS NOT NULL")}
    # workout_tasks.exerciseOrder lists exercise ids; the prescriptions are the
    # workout_task_exercises rows of that task (several when it is a superset).
    tasks = {r["id"]: json_list(r["exerciseOrder"]) for r in cur.execute("SELECT id, exerciseOrder FROM workout_tasks")}
    wte = {}
    for r in cur.execute(
        "SELECT id, workoutTaskId, exerciseId, sets, repetitions, repsInReserve, restPeriod "
        "FROM workout_task_exercises WHERE COALESCE(deleted, 0) = 0 ORDER BY id"):
        wte.setdefault(r["workoutTaskId"], []).append(r)
    templates = []
    seen_templates = set()
    for g in cur.execute("SELECT id, name FROM workout_groups WHERE COALESCE(deleted, 0) = 0 ORDER BY name").fetchall():
        ws = cur.execute(
            "SELECT id, taskOrder FROM workouts WHERE workoutGroupId = ? AND COALESCE(deleted, 0) = 0 "
            "ORDER BY _updated DESC", (g["id"],)).fetchall()
        if not ws:
            continue
        w = next((x for x in ws if x["id"] not in used), ws[0])
        items = []
        for task_id in json_list(w["taskOrder"]):
            order = tasks.get(task_id, [])
            rows = sorted(wte.get(task_id, []),
                          key=lambda t: order.index(t["exerciseId"]) if t["exerciseId"] in order else len(order))
            for t in rows:
                if not t["exerciseId"]:
                    continue
                items.append({
                    "exerciseId": ex_id(t["exerciseId"]), "sets": first_int(t["sets"]) or 1,
                    "reps": t["repetitions"], "rir": first_int(t["repsInReserve"]),
                    "restSec": first_int(t["restPeriod"]),
                })
        if not items:
            continue
        # Tracked keeps many identical copies (same name, same exercises and sets); keep one.
        key = (g["name"] or "Workout", tuple((i["exerciseId"], i["sets"], i["reps"], i["rir"]) for i in items))
        if key in seen_templates:
            continue
        seen_templates.add(key)
        templates.append({"id": "trk-" + g["id"], "name": g["name"] or "Workout", "items": items})

    weighins = [
        {"id": "trk-" + r["id"], "date": str(r["logDt"])[:10], "kg": float(r["weight"]), "source": "tracked"}
        for r in cur.execute(
            "SELECT id, weight, logDt FROM bodyweight WHERE COALESCE(deleted, 0) = 0 "
            "AND weight > 0 AND logDt IS NOT NULL ORDER BY logDt")
    ]

    skipped_iso = 0
    try:
        skipped_iso = cur.execute("SELECT count(*) FROM isometric_sets WHERE COALESCE(deleted, 0) = 0").fetchone()[0]
    except sqlite3.OperationalError:
        pass
    if skipped_iso:
        warnings.append(f"{skipped_iso} isometric sets skipped.")

    data = {
        "exercises": sorted(custom.values(), key=lambda e: e["name"]),
        "sessions": sessions, "sets": sets, "templates": templates,
        "weighins": weighins, "food": [],
    }
    return data, warnings


def to_backup(data, now=None):
    now = now or datetime.now(timezone.utc)
    return {"format": "ai-pertrophy-backup", "version": 1,
            "exportedAt": now.strftime("%Y-%m-%dT%H:%M:%S.000Z"), "data": data}


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("db", help="path to Tracked db.db")
    ap.add_argument("-o", "--out", default="tracked-backup.json")
    args = ap.parse_args(argv)
    library = json.loads(LIBRARY.read_text())
    con, tmp = open_copy(args.db)
    try:
        data, warnings = convert(con, library)
    finally:
        con.close()
        shutil.rmtree(tmp, ignore_errors=True)
    Path(args.out).write_text(json.dumps(to_backup(data), indent=1, ensure_ascii=False) + "\n")
    print(f"Wrote {args.out}: " + ", ".join(f"{len(v)} {k}" for k, v in data.items()), file=sys.stderr)
    for w in warnings:
        print("Note: " + w, file=sys.stderr)


if __name__ == "__main__":
    main()
