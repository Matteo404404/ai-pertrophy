"""Build a small synthetic Tracked-style database for tests. No real data.

Only the tables and columns the importer reads are created. Regenerate the web
test fixture with:

    python web/scripts/tracked_fixture.py /tmp/synthetic.db
    python web/scripts/import_tracked.py /tmp/synthetic.db -o web/src/core/__fixtures__/tracked-import.json
"""
import sqlite3
import sys

SCHEMA = """
CREATE TABLE settings (id TEXT, unitPreference TEXT);
CREATE TABLE muscle_groups (id TEXT, name TEXT, category TEXT, deleted INTEGER);
CREATE TABLE exercises (id TEXT, name TEXT, equipment TEXT, unilateral INTEGER, isBodyweight INTEGER, deleted INTEGER);
CREATE TABLE exercise_muscle_groups (id TEXT, muscleGroupId TEXT, exerciseId TEXT, "group" TEXT, deleted INTEGER);
CREATE TABLE workout_groups (id TEXT, name TEXT, deleted INTEGER);
CREATE TABLE workouts (id TEXT, workoutGroupId TEXT, taskOrder TEXT, deleted INTEGER, _updated INTEGER);
CREATE TABLE workout_tasks (id TEXT, exerciseOrder TEXT, workoutId TEXT, deleted INTEGER);
CREATE TABLE workout_task_exercises (id TEXT, workoutTaskId TEXT, exerciseId TEXT, sets TEXT,
  repetitions TEXT, repsInReserve TEXT, restPeriod TEXT, deleted INTEGER);
CREATE TABLE sessions (id TEXT, startedAt TEXT, endedAt TEXT, sessionDt TEXT, name TEXT,
  workoutId TEXT, deleted INTEGER, completed INTEGER);
CREATE TABLE sets (id TEXT, repetitions INTEGER, weight NUMERIC, rir INTEGER, sessionId TEXT,
  exerciseId TEXT, createdAt TEXT, deleted INTEGER);
CREATE TABLE isometric_sets (id TEXT, deleted INTEGER);
CREATE TABLE bodyweight (id TEXT, weight NUMERIC, logDt TEXT, deleted INTEGER);
"""


def build(path):
    con = sqlite3.connect(path)
    con.executescript(SCHEMA)
    x = con.executemany
    x("INSERT INTO settings VALUES (?,?)", [("s", "metric")])
    x("INSERT INTO muscle_groups VALUES (?,?,?,0)", [
        ("m-quad", "Quadriceps", "legs"), ("m-glute", "Gluteus Maximus (Glutes)", "legs"),
        ("m-bf", "Biceps Femoris Long Head (Hamstrings)", "legs"), ("m-pec", "Sternal Pec (Chest (Pectoral))", "chest"),
        ("m-tri", "Triceps", "arms"), ("m-ant", "Anterior Delts (Delts)", "shoulders"), ("m-hip", "Psoas", "legs"),
    ])
    x("INSERT INTO exercises VALUES (?,?,?,?,?,0)", [
        ("e-lp", "Leg Press", '["Machine"]', 0, 0),  # matches the bundled library by name
        ("e-sb", "Smith Bench Press", '["Smith Machine"]', 0, 0),
        ("e-curl", "Nordic Thing", '["None"]', 0, 1),  # bodyweight-loaded
    ])
    x("INSERT INTO exercise_muscle_groups VALUES (?,?,?,?,?)", [
        ("g1", "m-quad", "e-lp", "primary", 0), ("g2", "m-glute", "e-lp", "secondary", 0),
        ("g3", "m-pec", "e-sb", "primary", 0), ("g4", "m-tri", "e-sb", "secondary", 0),
        ("g5", "m-ant", "e-sb", "secondary", 0), ("g6", "m-hip", "e-sb", "secondary", 0),
        ("g7", "m-bf", "e-curl", "primary", 0), ("g8", "m-tri", "e-curl", "primary", 1),
    ])
    x("INSERT INTO workout_groups VALUES (?,?,?)", [("wg1", "Full body A", 0), ("wg2", "Old plan", 1), ("wg3", "Legs B", 0), ("wg4", "Legs B", 0)])
    x("INSERT INTO workouts VALUES (?,?,?,0,?)", [
        ("w-master", "wg1", '["t1","t2"]', 200), ("w-s1", "wg1", '["t1"]', 100), ("w-old", "wg2", '["t1"]', 50),
        ("w-legs", "wg3", '["t1"]', 10),
        ("w-legs2", "wg4", '["t1"]', 9),  # an exact copy of Legs B
    ])
    # exerciseOrder lists exercise ids; t2 is a superset listed curl-last.
    x("INSERT INTO workout_tasks VALUES (?,?,?,0)", [("t1", '["e-lp"]', "w-master"), ("t2", '["e-sb","e-curl"]', "w-master")])
    x("INSERT INTO workout_task_exercises VALUES (?,?,?,?,?,?,?,0)", [
        ("x1", "t1", "e-lp", "3", "6-10", "1-2", "180 seconds"),
        ("x3", "t2", "e-curl", None, None, None, None),
        ("x2", "t2", "e-sb", "2", "4-6", "1", "150 seconds"),
    ])
    x("INSERT INTO sessions VALUES (?,?,?,?,?,?,?,?)", [
        ("s1", "2026-01-05 10:00:00.000+00", "2026-01-05 11:00:00.000+00", "2026-01-05", None, "w-s1", 0, 1),
        ("s2", None, None, "2026-01-08", "Extra day", None, 0, 0),
        ("s3", None, None, "2026-01-09", None, None, 0, 0),  # no sets: skipped
        ("s4", None, None, "2026-01-10", None, None, 1, 1),  # deleted
    ])
    x("INSERT INTO sets VALUES (?,?,?,?,?,?,?,?)", [
        ("a2", 8, 140, 1, "s1", "e-lp", "2026-01-05T10:20:00.000Z", 0),
        ("a1", 10, 130, 2, "s1", "e-lp", "2026-01-05T10:10:00.000Z", 0),
        ("a3", 6, 60, None, "s1", "e-sb", "2026-01-05T10:40:00.000Z", 0),
        ("a4", 5, None, 0, "s2", "e-curl", "2026-01-08T09:00:00.000Z", 0),
        ("a5", 5, 999, 0, "s2", "e-curl", "2026-01-08T09:05:00.000Z", 1),  # deleted
        ("a6", 5, 80, 0, "s4", "e-sb", "2026-01-10T09:05:00.000Z", 0),
    ])
    x("INSERT INTO isometric_sets VALUES (?,?)", [("i1", 0)])
    x("INSERT INTO bodyweight VALUES (?,?,?,?)", [
        ("b1", 75.4, "2026-01-05", 0), ("b2", 75.1, "2026-01-06", 0), ("b3", 70.0, "2026-01-07", 1),
    ])
    con.commit()
    con.close()


if __name__ == "__main__":
    build(sys.argv[1])
