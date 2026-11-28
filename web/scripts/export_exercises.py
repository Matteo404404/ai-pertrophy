"""Export the exercises seeded by the PyQt app to web/src/data/exercises.json.

The PyQt seed stores one coarse primary muscle per exercise ("Back", "Shoulders")
and no secondary muscles. Weekly fractional sets need finer groups and secondary
muscles, so MUSCLES below assigns them per exercise from standard anatomy. The
script fails if the seed and this table drift apart.

Run from anywhere: python web/scripts/export_exercises.py
"""
import json
import os
import re
import sqlite3
import sys
import tempfile
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
OUT = REPO / "web" / "src" / "data" / "exercises.json"

VALID = {"chest", "lats", "upper_back", "front_delts", "side_delts", "rear_delts",
         "biceps", "triceps", "forearms", "quads", "hamstrings", "glutes", "adductors",
         "calves", "abs", "lower_back"}

PRESS = (["chest"], ["triceps", "front_delts"])
ROW = (["upper_back", "lats"], ["biceps", "rear_delts"])
PULLDOWN = (["lats"], ["biceps", "upper_back"])
SQUAT = (["quads"], ["glutes", "adductors"])
QUAD_ISO = (["quads"], [])
CURL_LEG = (["hamstrings"], [])
LATERAL = (["side_delts"], [])
REAR = (["rear_delts"], ["upper_back"])
OHP = (["front_delts"], ["triceps", "side_delts"])
CURL = (["biceps"], [])
TRI = (["triceps"], [])
TRI_PRESS = (["triceps"], ["chest", "front_delts"])
CALF = (["calves"], [])

MUSCLES = {
    "Flat Barbell Bench Press": PRESS, "Flat DB Bench Press": PRESS,
    "Incline Barbell Press": PRESS, "Incline DB Press": PRESS,
    "30° Incline DB Press": PRESS, "Low Incline DB Press": PRESS,
    "Decline DB Press": PRESS, "Machine Chest Press": PRESS,
    "Smith Machine Incline Press": PRESS, "Dip (Chest Bias)": PRESS,
    "Cable Fly (Low-to-High)": (["chest"], ["front_delts"]),
    "Cable Fly (High-to-Low)": (["chest"], []),
    "Pec Deck / Machine Fly": (["chest"], []),
    "Chest-Supported T-Bar Row": ROW, "Seated Cable Row": ROW,
    "Barbell Bent-Over Row": (["upper_back", "lats"], ["biceps", "rear_delts", "lower_back"]),
    "Single Arm Cable Row": ROW, "Prone Incline DB Row": ROW, "Machine Row": ROW,
    "Meadows Row": ROW,
    "Lat Pulldown (Wide)": PULLDOWN, "Lat Pulldown (Neutral Close)": PULLDOWN,
    "Single Arm Lat Pulldown": PULLDOWN, "Pull-Up / Chin-Up": PULLDOWN,
    "Straight Arm Pulldown": (["lats"], []),
    "Hack Squat": SQUAT, "Leg Press": SQUAT, "Pendulum Squat": SQUAT,
    "Belt Squat": SQUAT, "Single Leg Leg Press": SQUAT,
    "Barbell Back Squat": (["quads"], ["glutes", "adductors", "lower_back"]),
    "Bulgarian Split Squat": (["quads"], ["glutes", "adductors"]),
    "Leg Extension": QUAD_ISO, "Single Leg Leg Extension": QUAD_ISO, "Sissy Squat": QUAD_ISO,
    "Seated Leg Curl": CURL_LEG, "Lying Leg Curl": CURL_LEG,
    "Single Leg Seated Leg Curl": CURL_LEG, "Nordic Hamstring Curl": CURL_LEG,
    "Romanian Deadlift": (["hamstrings"], ["glutes", "lower_back", "adductors"]),
    "Hip Thrust": (["glutes"], ["hamstrings"]),
    "Cable Pull-Through": (["glutes"], ["hamstrings"]),
    "Cable Lateral Raise": LATERAL, "DB Lateral Raise": LATERAL,
    "Machine Lateral Raise": LATERAL, "Behind-the-Body Cable Lateral Raise": LATERAL,
    "Face Pull": REAR, "Reverse Pec Deck": REAR, "Cable Rear Delt Fly": REAR,
    "Prone Incline Rear Delt Raise": REAR,
    "Overhead Press (DB)": OHP, "Machine Shoulder Press": OHP,
    "Smith Machine Overhead Press": OHP,
    "DB Front Raise": (["front_delts"], []),
    "Incline Dumbbell Curl": CURL, "Preacher Curl": CURL, "Cable Curl": CURL,
    "EZ Bar Curl": CURL, "EZ Bar Cable Curl": CURL, "Single Arm Cable Curl": CURL,
    "Bayesian Cable Curl": CURL, "Spider Curl": CURL, "Concentration Curl": CURL,
    "Hammer Cable Curl": (["biceps"], ["forearms"]),
    "Overhead Cable Triceps Extension": TRI, "Cable Pushdown": TRI,
    "Single Arm Overhead Cable Extension": TRI, "EZ Bar Skull Crusher": TRI,
    "Cable Kickback": TRI, "Rope Pushdown": TRI,
    "Close-Grip Bench Press": TRI_PRESS, "JM Press": TRI_PRESS,
    "Triceps Dip Machine": TRI_PRESS,
    "Seated Calf Raise": CALF, "Standing Calf Raise": CALF, "Leg Press Calf Raise": CALF,
}


# Movement pattern per exercise, from the group it belongs to above.
PATTERN_OF = {id(PRESS): "horizontal_push", id(ROW): "horizontal_pull", id(PULLDOWN): "vertical_pull",
              id(SQUAT): "squat", id(QUAD_ISO): "knee_extension", id(CURL_LEG): "knee_flexion",
              id(LATERAL): "shoulder_abduction", id(REAR): "rear_delt_fly", id(OHP): "vertical_push",
              id(CURL): "elbow_flexion", id(TRI): "elbow_extension", id(TRI_PRESS): "horizontal_push",
              id(CALF): "calf_raise"}
PATTERN = {
    "Cable Fly (Low-to-High)": "chest_fly", "Cable Fly (High-to-Low)": "chest_fly", "Pec Deck / Machine Fly": "chest_fly",
    "Dip (Chest Bias)": "vertical_push", "Barbell Bent-Over Row": "horizontal_pull", "Straight Arm Pulldown": "shoulder_extension",
    "Barbell Back Squat": "squat", "Bulgarian Split Squat": "lunge", "Romanian Deadlift": "hinge",
    "Hip Thrust": "hip_extension", "Cable Pull-Through": "hinge", "DB Front Raise": "shoulder_flexion",
    "Hammer Cable Curl": "elbow_flexion", "Triceps Dip Machine": "vertical_push",
}
# Muscle length where the primary muscle is trained, and where the resistance peaks,
# only where standard biomechanics makes it clear; the rest stay empty.
POSITION = {
    "Incline Dumbbell Curl": "lengthened", "Bayesian Cable Curl": "lengthened", "Preacher Curl": "lengthened",
    "Spider Curl": "shortened", "Concentration Curl": "mid_shortened",
    "Overhead Cable Triceps Extension": "lengthened", "Single Arm Overhead Cable Extension": "lengthened",
    "EZ Bar Skull Crusher": "mid_lengthened", "Cable Kickback": "shortened",
    "Seated Leg Curl": "lengthened", "Single Leg Seated Leg Curl": "lengthened", "Nordic Hamstring Curl": "lengthened",
    "Leg Extension": "shortened", "Single Leg Leg Extension": "shortened", "Sissy Squat": "lengthened",
    "Romanian Deadlift": "lengthened", "Hip Thrust": "shortened",
    "Behind-the-Body Cable Lateral Raise": "lengthened", "DB Lateral Raise": "shortened",
}
PROFILE = {
    "Incline Dumbbell Curl": "lengthened", "Bayesian Cable Curl": "lengthened", "Preacher Curl": "lengthened",
    "Spider Curl": "short", "Overhead Cable Triceps Extension": "lengthened", "Single Arm Overhead Cable Extension": "lengthened",
    "Cable Kickback": "short", "Romanian Deadlift": "lengthened", "Hip Thrust": "short", "DB Lateral Raise": "short",
    "Sissy Squat": "lengthened", "Nordic Hamstring Curl": "eccentric_overload",
}


def slug(name: str) -> str:
    s = name.lower().replace("°", "").replace("/", " ")
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")


def seeded_exercises():
    sys.path.insert(0, str(REPO))
    from app.database.db_manager import DatabaseManager
    path = os.path.join(tempfile.mkdtemp(), "seed.db")
    db = DatabaseManager(path)
    rows = db.conn.execute(
        "SELECT name, equipment, is_compound, is_unilateral FROM exercises ORDER BY id").fetchall()
    db.close()
    return [tuple(r) for r in rows]


def build(rows):
    names = [r[0] for r in rows]
    missing = sorted(set(names) - set(MUSCLES))
    extra = sorted(set(MUSCLES) - set(names))
    if missing or extra:
        raise SystemExit(f"Seed and MUSCLES differ. Missing: {missing}. Extra: {extra}")
    out = []
    for name, equipment, compound, unilateral in rows:
        primary, secondary = MUSCLES[name]
        assert set(primary) | set(secondary) <= VALID, name
        out.append({"id": slug(name), "name": name, "equipment": equipment,
                    "compound": bool(compound), "unilateral": bool(unilateral),
                    "bodyweight": equipment == "Bodyweight",
                    "primary": primary, "secondary": secondary,
                    "pattern": PATTERN.get(name) or PATTERN_OF[id(MUSCLES[name])],
                    **({"position": POSITION[name]} if name in POSITION else {}),
                    **({"profile": PROFILE[name]} if name in PROFILE else {})})
    assert len({e["id"] for e in out}) == len(out), "duplicate slugs"
    assert set(POSITION) | set(PROFILE) | set(PATTERN) <= set(names), "unknown names in POSITION, PROFILE or PATTERN"
    return out


if __name__ == "__main__":
    exercises = build(seeded_exercises())
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(exercises, indent=1, ensure_ascii=False) + "\n")
    print(f"Wrote {len(exercises)} exercises to {OUT}")
