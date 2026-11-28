"""Build a small synthetic Tracked-style database for tests. No real data.

Tables and columns follow Tracked 8.x (table and column names only); a few unused
columns (sharedWithFriends) and tables (progress_photos, chats) check the report of
what was not imported. Regenerate the web
test fixture with:

    python web/scripts/tracked_fixture.py /tmp/synthetic.db
    python web/scripts/import_tracked.py /tmp/synthetic.db -o web/src/core/__fixtures__/tracked-import.json
"""
import sqlite3
import sys

SCHEMA = """
CREATE TABLE settings (id TEXT, unitPreference TEXT, dailyStepsGoal INTEGER, weeklyCardioMinutesGoal INTEGER,
  bodyweightGoal TEXT, bodyweightRate NUMERIC, bodyweightTarget INTEGER, defaulRestPeriod INTEGER, weekStartsOn INTEGER,
  musicStreamingService TEXT);
CREATE TABLE phases (id TEXT, roadmapId TEXT, title TEXT, phaseType TEXT, sortOrder INTEGER, plannedStart TEXT,
  plannedEnd TEXT, actualStart TEXT, actualEnd TEXT, status TEXT, deleted INTEGER);
CREATE TABLE workout_folders (id TEXT, name TEXT, position INTEGER, deleted INTEGER);
CREATE TABLE workout_folder_items (id TEXT, folderId TEXT, workoutGroupId TEXT, position INTEGER, deleted INTEGER);
CREATE TABLE muscle_groups (id TEXT, name TEXT, category TEXT, deleted INTEGER);
CREATE TABLE exercises (id TEXT, name TEXT, equipment TEXT, unilateral INTEGER, isBodyweight INTEGER, deleted INTEGER);
CREATE TABLE exercise_muscle_groups (id TEXT, muscleGroupId TEXT, exerciseId TEXT, "group" TEXT, deleted INTEGER);
CREATE TABLE workout_groups (id TEXT, name TEXT, deleted INTEGER, description TEXT, category TEXT);
CREATE TABLE workouts (id TEXT, workoutGroupId TEXT, taskOrder TEXT, deleted INTEGER, _updated INTEGER, name TEXT,
  description TEXT, category TEXT);
CREATE TABLE workout_tasks (id TEXT, exerciseOrder TEXT, workoutId TEXT, deleted INTEGER);
CREATE TABLE workout_task_exercises (id TEXT, workoutTaskId TEXT, exerciseId TEXT, sets TEXT,
  repetitions TEXT, repsInReserve TEXT, restPeriod TEXT, deleted INTEGER, tempo TEXT);
CREATE TABLE sessions (id TEXT, startedAt TEXT, endedAt TEXT, sessionDt TEXT, name TEXT,
  workoutId TEXT, deleted INTEGER, completed INTEGER, gymId TEXT, readinessEnergy INTEGER, readinessMood INTEGER,
  readinessSleep INTEGER, readinessSoreness INTEGER, readinessStress INTEGER, satisfaction INTEGER, intensity TEXT,
  progress INTEGER, motivation INTEGER, enjoyment INTEGER, sharedWithFriends INTEGER, deload INTEGER, enrollmentId TEXT,
  programMesocycleIndex INTEGER, programMicrocycleIndex INTEGER, programDayIndex INTEGER);
CREATE TABLE sets (id TEXT, repetitions INTEGER, weight NUMERIC, rir INTEGER, sessionId TEXT,
  exerciseId TEXT, createdAt TEXT, deleted INTEGER, notes TEXT, reachedFailure INTEGER, method TEXT,
  secondaryRepetitions INTEGER, secondaryWeight NUMERIC, secondaryRir INTEGER, secondaryNotes TEXT, video TEXT);
CREATE TABLE isometric_sets (id TEXT, primaryLimbData TEXT, secondaryLimbData TEXT, notes TEXT, sessionId TEXT,
  exerciseId TEXT, workoutTaskExerciseId TEXT, createdAt TEXT, deleted INTEGER);
CREATE TABLE gyms (id TEXT, name TEXT, deleted INTEGER);
CREATE TABLE equipment (id TEXT, view TEXT, name TEXT, category TEXT, deleted INTEGER);
CREATE TABLE gym_equipment (id TEXT, gymId TEXT, equipmentId TEXT, outOfService INTEGER, deleted INTEGER);
CREATE TABLE gym_exercise (id TEXT, gymId TEXT, exerciseId TEXT, source TEXT, deleted INTEGER);
CREATE TABLE nutrition_measurement_units (id INTEGER, code TEXT, name TEXT, type TEXT, symbol TEXT, deleted INTEGER);
CREATE TABLE nutrition_nutrients (id INTEGER, code TEXT, name TEXT, unitId INTEGER, deleted INTEGER);
CREATE TABLE nutrition_food_categories (id INTEGER, name TEXT, deleted INTEGER);
CREATE TABLE nutrition_foods (id TEXT, name TEXT, brand TEXT, categoryId INTEGER, sourceDatabase TEXT, sourceId TEXT,
  gtinUpc TEXT, isLiquid INTEGER, customEmoji TEXT, deleted INTEGER);
CREATE TABLE nutrition_food_nutrients (foodId TEXT, nutrientId INTEGER, valuePer100g NUMERIC, deleted INTEGER);
CREATE TABLE nutrition_food_portions (id TEXT, foodId TEXT, description TEXT, gramWeight NUMERIC, deleted INTEGER);
CREATE TABLE nutrition_food_attributes (id TEXT, foodId TEXT, attributeType TEXT, value TEXT, deleted INTEGER);
CREATE TABLE nutrition_meals (id TEXT, consumedAt TEXT, consumedDate TEXT, timeOfDay INTEGER, mealCategory TEXT,
  mealLabel TEXT, customName TEXT, deleted INTEGER);
CREATE TABLE nutrition_food_log_entries (id TEXT, foodId TEXT, mealId TEXT, sortOrder INTEGER, servingSize NUMERIC,
  servingUnit TEXT, displayUnit TEXT, gramsEquivalent NUMERIC, calories INTEGER, proteinG NUMERIC, carbsG NUMERIC,
  fatG NUMERIC, fiberG NUMERIC, sodiumMg NUMERIC, customNutritionOverride TEXT, loggedAt TEXT, consumedAt TEXT,
  mealCategory TEXT, deleted INTEGER);
CREATE TABLE nutrition_water_intake (id TEXT, amountMl INTEGER, consumedAt TEXT, deleted INTEGER);
CREATE TABLE nutrition_water_goals (id TEXT, dailyGoalMl INTEGER, effectiveFrom TEXT, isActive INTEGER, deleted INTEGER);
CREATE TABLE checklist_items (id TEXT, type TEXT, title TEXT, config TEXT, deleted INTEGER);
CREATE TABLE checklist_completions (id TEXT, checklistItemId TEXT, logDt TEXT, completedAt TEXT, deleted INTEGER);
CREATE TABLE sleep_logs (id TEXT, logDt TEXT, durationMinutes INTEGER, timeInBedMinutes INTEGER, bedtimeAt TEXT,
  wakeAt TEXT, deepMinutes INTEGER, remMinutes INTEGER, lightMinutes INTEGER, awakeMinutes INTEGER, efficiency INTEGER,
  quality INTEGER, source TEXT, deleted INTEGER);
CREATE TABLE daily_steps (id TEXT, steps INTEGER, goalAtTime INTEGER, logDt TEXT, source TEXT, deleted INTEGER);
CREATE TABLE health_daily_metrics (id TEXT, metric TEXT, logDt TEXT, value NUMERIC, unit TEXT, source TEXT, deleted INTEGER);
CREATE TABLE measurements (id TEXT, category TEXT, site TEXT, value NUMERIC, logDt TEXT, source TEXT, deleted INTEGER);
CREATE TABLE cardio (id TEXT, unitOfDistance TEXT, distance NUMERIC, time INTEGER, calories NUMERIC, avgHeartRate NUMERIC,
  sessionId TEXT, exerciseId TEXT, notes TEXT, startedAt TEXT, deleted INTEGER);
CREATE TABLE progress_photos (id TEXT, imageId TEXT, logDate TEXT, photoType TEXT, deleted INTEGER);
CREATE TABLE chats (id TEXT);
CREATE TABLE bodyweight (id TEXT, weight NUMERIC, logDt TEXT, deleted INTEGER);
"""


def build(path):
    con = sqlite3.connect(path)
    con.executescript(SCHEMA)
    x = con.executemany
    x("INSERT INTO settings VALUES (?,?,?,?,?,?,?,?,?,?)", [("s", "metric", 9000, 120, "lose", 0.4, 72, 150, 1, "spotify")])
    x("INSERT INTO phases VALUES (?,?,?,?,?,?,?,?,?,?,0)", [
        ("ph1", "rm1", "Spring cut", "fat_loss", 1, "2026-01-01", "2026-03-31", "2026-01-04", None, "active"),
        ("ph2", "rm1", "No dates", "strength", 2, None, None, None, None, "planned")])
    x("INSERT INTO workout_folders VALUES (?,?,?,0)", [("fo1", "Block 1", 0)])
    x("INSERT INTO workout_folder_items VALUES (?,?,?,?,0)", [("fi1", "fo1", "wg1", 0)])
    x("INSERT INTO muscle_groups VALUES (?,?,?,0)", [
        ("m-quad", "Quadriceps", "legs"), ("m-glute", "Gluteus Maximus (Glutes)", "legs"),
        ("m-bf", "Biceps Femoris Long Head (Hamstrings)", "legs"), ("m-pec", "Sternal Pec (Chest (Pectoral))", "chest"),
        ("m-tri", "Triceps", "arms"), ("m-ant", "Anterior Delts (Delts)", "shoulders"), ("m-hip", "Psoas", "legs"),
    ])
    x("INSERT INTO exercises VALUES (?,?,?,?,?,0)", [
        ("e-lp", "Leg Press", '["Machine"]', 0, 0),  # matches the bundled library by name
        ("e-sb", "Smith Bench Press", '["Smith Machine"]', 0, 0),
        ("e-curl", "Nordic Thing", '["None"]', 0, 1),  # bodyweight-loaded
        ("e-plank", "Weighted Plank Hold", '["Bodyweight"]', 0, 1),
        ("e-run", "Outdoor Run", '[]', 0, 0),
    ])
    x("INSERT INTO exercise_muscle_groups VALUES (?,?,?,?,?)", [
        ("g1", "m-quad", "e-lp", "primary", 0), ("g2", "m-glute", "e-lp", "secondary", 0),
        ("g3", "m-pec", "e-sb", "primary", 0), ("g4", "m-tri", "e-sb", "secondary", 0),
        ("g5", "m-ant", "e-sb", "secondary", 0), ("g6", "m-hip", "e-sb", "secondary", 0),
        ("g7", "m-bf", "e-curl", "primary", 0), ("g8", "m-tri", "e-curl", "primary", 1),
    ])
    x("INSERT INTO workout_groups VALUES (?,?,?,?,?)", [("wg1", "Full body A", 0, "Twice a week", "full_body"), ("wg2", "Old plan", 1, None, None),
                                                   ("wg3", "Legs B", 0, None, None), ("wg4", "Legs B", 0, None, None)])
    x("INSERT INTO workouts VALUES (?,?,?,0,?,?,?,?)", [
        ("w-master", "wg1", '["t1","t2"]', 200, None, None, None), ("w-s1", "wg1", '["t1"]', 100, None, None, None),
        ("w-old", "wg2", '["t1"]', 50, None, None, None), ("w-legs", "wg3", '["t1"]', 10, None, None, None),
        ("w-legs2", "wg4", '["t1"]', 9, None, None, None),  # an exact copy of Legs B
    ])
    # exerciseOrder lists exercise ids; t2 is a superset listed curl-last.
    x("INSERT INTO workout_tasks VALUES (?,?,?,0)", [("t1", '["e-lp"]', "w-master"), ("t2", '["e-sb","e-curl"]', "w-master")])
    x("INSERT INTO workout_task_exercises VALUES (?,?,?,?,?,?,?,0,?)", [
        ("x1", "t1", "e-lp", "3", "6-10", "1-2", "180 seconds", "3-1-1-0"),
        ("x3", "t2", "e-curl", None, None, None, None, None),
        ("x2", "t2", "e-sb", "2", "4-6", "1", "150 seconds", None),
    ])
    x("INSERT INTO sessions VALUES (" + ",".join("?" * 25) + ")", [
        ("s1", "2026-01-05 10:00:00.000+00", "2026-01-05 11:00:00.000+00", "2026-01-05", None, "w-s1", 0, 1,
         "gym1", 4, 3, 5, 2, 1, 4, "4", 3, 9, 5, 0, 1, "en1", 0, 2, 1),  # motivation 9 is out of range: dropped
        ("s2", None, None, "2026-01-08", "Extra day", None, 0, 0) + (None,) * 17,
        ("s3", None, None, "2026-01-09", None, None, 0, 0) + (None,) * 17,  # no sets: skipped
        ("s4", None, None, "2026-01-10", None, None, 1, 1) + (None,) * 17,  # deleted
        ("s5", "1767960000000", None, "2026-01-09", "Plank day", None, 0, 1) + (None,) * 17,  # holds only, epoch start
    ])
    x("INSERT INTO sets VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", [
        ("a2", 8, 140, 1, "s1", "e-lp", "2026-01-05T10:20:00.000Z", 0, "seat 4", 1, "rest_pause", 7, None, 2, "left knee", "file:///v.mp4"),
        ("a1", 10, 130, 2, "s1", "e-lp", "2026-01-05T10:10:00.000Z", 0, None, 0, "warmup", None, None, None, None, None),
        ("a3", 6, 60, None, "s1", "e-sb", "2026-01-05T10:40:00.000Z", 0) + (None,) * 8,
        ("a4", 5, None, 0, "s2", "e-curl", "2026-01-08T09:00:00.000Z", 0) + (None,) * 8,
        ("a5", 5, 999, 0, "s2", "e-curl", "2026-01-08T09:05:00.000Z", 1) + (None,) * 8,  # deleted
        ("a6", 5, 80, 0, "s4", "e-sb", "2026-01-10T09:05:00.000Z", 0) + (None,) * 8,
    ])
    x("INSERT INTO isometric_sets VALUES (?,?,?,?,?,?,?,?,?)", [
        ("i1", '[{"weight": 0, "timeInMilliseconds": 45000}, {"weight": 10, "timeInMilliseconds": 30500, "rir": 1}]',
         '[{"timeInMilliseconds": 40000}]', None, "s5", "e-plank", "x9", "2026-01-09T09:00:00.000Z", 0),
        ("i2", '[{"timeInMilliseconds": 0}]', None, None, "s5", "e-plank", "x9", "2026-01-09T09:10:00.000Z", 0),  # empty hold
    ])
    x("INSERT INTO gyms VALUES (?,?,?)", [("gym1", "Home gym", 0), ("gym2", "Closed gym", 1)])
    x("INSERT INTO equipment VALUES (?,?,?,?,0)", [("q1", "public", "Olympic Barbell", "free_weights"),
                                                   ("q2", "public", "Adjustable Dumbbells", "free_weights"),
                                                   ("q3", "public", "Broken Cable Tower", "cable")])
    x("INSERT INTO gym_equipment VALUES (?,?,?,?,0)", [("ge1", "gym1", "q1", 0), ("ge2", "gym1", "q2", 0), ("ge3", "gym1", "q3", 1)])
    x("INSERT INTO gym_exercise VALUES (?,?,?,?,0)", [("gx1", "gym1", "e-lp", "user")])
    x("INSERT INTO nutrition_measurement_units VALUES (?,?,?,?,?,0)", [
        (1, "g", "gram", "mass", "g"), (2, "mg", "milligram", "mass", "mg"), (3, "kcal", "kilocalorie", "energy", "kcal"),
        (4, "ug", "microgram", "mass", "µg"), (5, "IU", "international unit", "other", "IU")])
    x("INSERT INTO nutrition_nutrients VALUES (?,?,?,?,0)", [
        (1, "208", "Energy", 3), (2, "203", "Protein", 1), (3, "205", "Carbohydrate, by difference", 1),
        (4, "204", "Total lipid (fat)", 1), (5, "606", "Fatty acids, total saturated", 1), (6, "301", "Calcium, Ca", 2),
        (7, "328", "Vitamin D (D2 + D3)", 4), (8, "324", "Vitamin D (IU)", 5), (9, "269", "Sugars, total", 1),
        (10, "306", "Potassium, K", 1)])  # potassium stored in g: converted to mg
    x("INSERT INTO nutrition_food_categories VALUES (?,?,0)", [(1, "Dairy and Egg Products"), (2, "Supplements")])
    x("INSERT INTO nutrition_foods VALUES (?,?,?,?,?,?,?,?,?,0)", [
        ("f-yog", "Greek yogurt", "Brandless", 1, "USDA", "123", "8710000000001", 0, None),
        ("f-cre", "Creatine monohydrate", None, 2, "USER", "u1", None, 0, None),
        ("f-oat", "Oats", None, None, "USER", "u2", None, 0, None),
    ])
    x("INSERT INTO nutrition_food_nutrients VALUES (?,?,?,0)", [
        ("f-yog", 1, 97), ("f-yog", 2, 9), ("f-yog", 3, 4), ("f-yog", 4, 5), ("f-yog", 5, 3.2), ("f-yog", 6, 100),
        ("f-yog", 7, 0.1), ("f-yog", 8, 4), ("f-yog", 9, 4), ("f-yog", 10, 0.141)])
    x("INSERT INTO nutrition_food_portions VALUES (?,?,?,?,0)", [("p1", "f-yog", "1 cup", 245)])
    x("INSERT INTO nutrition_food_attributes VALUES (?,?,?,?,0)", [("a1", "f-oat", "diet", "vegan")])
    x("INSERT INTO nutrition_meals VALUES (?,?,?,?,?,?,?,0)", [
        ("m1", "2026-01-05T07:30:00.000Z", "2026-01-05", 450, "breakfast", None, None),
        ("m2", "2026-01-05T16:00:00.000Z", "2026-01-05", 960, "snack", None, "Pre-workout"),
    ])
    x("INSERT INTO nutrition_food_log_entries VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", [
        ("fe1", "f-yog", "m1", 0, 200, "g", "g", 200, 194, 18, 8, 10, 0, 72, None, None, "2026-01-05T07:30:00.000Z", "breakfast", 0),
        ("fe2", "f-oat", "m2", 0, 1, "cup", "cup", 80, 300, 10, 54, 5, 8, None, '{"calories": 310}', None,
         "2026-01-05T16:00:00.000Z", "snack", 0),
        ("fe3", "f-cre", None, 0, 5, "g", "g", 5, None, None, None, None, None, None, None, None, "2026-01-05T08:00:00.000Z", "breakfast", 0),
        ("fe4", "f-yog", "m1", 1, 100, "g", "g", 100, 97, 9, 4, 5, 0, 36, None, None, "2026-01-05T07:30:00.000Z", "breakfast", 1),  # deleted
    ])
    x("INSERT INTO nutrition_water_intake VALUES (?,?,?,0)", [
        ("wa1", 250, "2026-01-05T09:00:00.000Z"), ("wa2", 500, "2026-01-05T13:15:00.000Z"), ("wa3", 0, "2026-01-05T14:00:00.000Z")])
    x("INSERT INTO nutrition_water_goals VALUES (?,?,?,?,0)", [("wg", 2500, "2026-01-01", 1)])
    x("INSERT INTO checklist_items VALUES (?,?,?,?,0)", [("ci1", "supplement", "Vitamin D", '{"dose": 25, "unit": "µg"}'),
                                                         ("ci2", "water", "Hit water goal", None)])
    x("INSERT INTO checklist_completions VALUES (?,?,?,?,0)", [("cc1", "ci1", "2026-01-05", "2026-01-05T08:05:00.000Z"),
                                                               ("cc2", "ci2", "2026-01-05", None)])
    x("INSERT INTO sleep_logs VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,0)", [
        ("sl1", "2026-01-05", 420, 465, "2026-01-04T22:30:00.000Z", "2026-01-05T06:15:00.000Z", 80, 95, 230, 45, 90, 4, "manual"),
        ("sl2", "2026-01-06", 390, None, None, None, None, None, None, None, None, None, "manual"),
    ])
    x("INSERT INTO daily_steps VALUES (?,?,?,?,?,0)", [("st1", 8432, 8000, "2026-01-05", "health_connect")])
    x("INSERT INTO health_daily_metrics VALUES (?,?,?,?,?,?,0)", [
        ("h1", "resting_heart_rate", "2026-01-05", 54, "bpm", "health_connect"),
        ("h2", "hrv_sdnn_ms", "2026-01-05", 61, "ms", "healthkit"),  # SDNN is not RMSSD: not imported
        ("h3", "waist_circumference_cm", "2026-01-05", 81.5, "cm", "manual")])
    x("INSERT INTO measurements VALUES (?,?,?,?,?,?,0)", [("me1", "circumference", "Upper Arm", 36.5, "2026-01-05", "tracked")])
    x("INSERT INTO cardio VALUES (?,?,?,?,?,?,?,?,?,?,0)", [
        ("c1", "mi", 2, 1800, 250, 140, "s2", "e-run", "easy", None)])
    x("INSERT INTO progress_photos VALUES (?,?,?,?,0)", [("pp1", "img1", "2026-01-05", "front")])
    x("INSERT INTO chats VALUES (?)", [("chat1",)])
    x("INSERT INTO bodyweight VALUES (?,?,?,?)", [
        ("b1", 75.4, "2026-01-05", 0), ("b2", 75.1, "2026-01-06", 0), ("b3", 70.0, "2026-01-07", 1),
    ])
    con.commit()
    con.close()


if __name__ == "__main__":
    build(sys.argv[1])
