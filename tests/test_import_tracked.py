"""Tests for web/scripts/import_tracked.py on a synthetic Tracked database."""
import json
import sys
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parents[1] / "web" / "scripts"
sys.path.insert(0, str(SCRIPTS))

import import_tracked  # noqa: E402
import tracked_fixture  # noqa: E402


def run(tmp_path):
    db = tmp_path / "db.db"
    tracked_fixture.build(db)
    out = tmp_path / "backup.json"
    import_tracked.main([str(db), "-o", str(out)])
    return json.loads(out.read_text())


def test_sessions_and_sets(tmp_path):
    data = run(tmp_path)["data"]
    assert [s["id"] for s in data["sessions"]] == ["trk-s1", "trk-s2", "trk-s5"]
    s1 = data["sessions"][0]
    assert s1["date"] == "2026-01-05"
    assert s1["name"] == "Full body A"  # from the workout group
    assert s1["endedAt"] - s1["startedAt"] == 3_600_000
    sets = [s for s in data["sets"] if s["sessionId"] == "trk-s1"]
    assert [(s["weight"], s["reps"], s["rir"]) for s in sets] == [(130, 10, 2), (140, 8, 1), (60, 6, None)]
    assert [s["order"] for s in sets] == [0, 1, 2]
    assert all(s["exerciseId"] == "leg-press" for s in sets[:2])  # matched to the library
    nulls = [s for s in data["sets"] if s["sessionId"] == "trk-s2"]
    assert len(nulls) == 1 and nulls[0]["weight"] == 0.0  # deleted set dropped, null weight is 0


def test_custom_exercises_get_mapped_muscles(tmp_path):
    ex = {e["id"]: e for e in run(tmp_path)["data"]["exercises"]}
    assert set(ex) == {"trk-e-sb", "trk-e-curl", "trk-e-plank"}  # the run is cardio, not an exercise
    assert ex["trk-e-sb"]["primary"] == ["chest"]
    assert ex["trk-e-sb"]["secondary"] == ["triceps", "front_delts"]  # Psoas has no mapping
    assert ex["trk-e-sb"]["equipment"] == "Smith Machine"
    assert ex["trk-e-curl"]["primary"] == ["hamstrings"]  # Biceps Femoris, deleted triceps row ignored
    assert ex["trk-e-curl"]["bodyweight"] is True
    assert ex["trk-e-sb"]["bodyweight"] is False


def test_templates_and_bodyweight(tmp_path):
    data = run(tmp_path)["data"]
    assert [t["name"] for t in data["templates"]] == ["Full body A", "Legs B"]  # the copy of Legs B is dropped
    t = data["templates"][0]
    assert t["name"] == "Full body A"
    assert [(i["exerciseId"], i["sets"], i["rir"], i["restSec"]) for i in t["items"]] == [
        ("leg-press", 3, 1, 180), ("trk-e-sb", 2, 1, 150), ("trk-e-curl", 1, None, None)]
    assert [(w["date"], w["kg"], w["source"]) for w in data["weighins"]] == [
        ("2026-01-05", 75.4, "tracked"), ("2026-01-06", 75.1, "tracked")]


def test_muscle_rules():
    assert import_tracked.map_muscle("Biceps Brachii Long Head (Biceps)") == "biceps"
    assert import_tracked.map_muscle("Semimembrinosus (Hamstrings)") == "hamstrings"
    assert import_tracked.map_muscle("Lat Thoracic (Lats)") == "lats"
    assert import_tracked.map_muscle("Clavicular Pec (Chest)") == "chest"
    assert import_tracked.map_muscle("Total Body") is None
    assert import_tracked.parse_ts("2026-10-18 13:30:15.979+00") == 1792330215979


def test_food_diary_meals_and_supplements(tmp_path):
    data = run(tmp_path)["data"]
    food = {f["id"]: f for f in data["food"]}
    assert set(food) == {"trk-fe1", "trk-fe2", "trk-fe3", "trk-chk-cc1"}  # deleted fe4 dropped
    y = food["trk-fe1"]
    assert (y["date"], y["meal"], y["name"], y["amount"], y["unit"], y["grams"]) == ("2026-01-05", "breakfast", "Greek yogurt", 200, "g", 200)
    assert (y["kcal"], y["protein"], y["carbs"], y["fat"]) == (194, 18, 8, 10)  # as Tracked stored them
    n = y["nutrients"]
    assert n["sodium"] == 72 and n["satFat"] == 6.4 and n["calcium"] == 200 and n["vitD"] == 0.2
    assert n["potassium"] == 282  # 0.141 g per 100 g, converted to mg
    assert n["x:Vitamin D (IU)"] == 8  # a nutrient the app has no key for is kept, not dropped
    oats = food["trk-fe2"]
    assert oats["kcal"] == 310  # the custom override wins
    assert oats["meal"] == "trk-m2" and oats["unit"] == "cup" and oats["grams"] == 80
    assert data["meals"] == [{"id": "trk-meal-m2", "date": "2026-01-05", "key": "trk-m2", "name": "Pre-workout", "order": 4.096}]
    cre = food["trk-fe3"]
    assert cre["kind"] == "supplement" and cre["kcal"] == 0 and cre["amount"] == 5  # no invented calories
    vit = food["trk-chk-cc1"]
    assert (vit["kind"], vit["name"], vit["amount"], vit["unit"], vit["kcal"]) == ("supplement", "Vitamin D", 25, "µg", 0)
    assert food["trk-fe1"]["kind"] == "food"


def test_custom_foods(tmp_path):
    foods = {f["id"]: f for f in run(tmp_path)["data"]["foods"]}
    assert set(foods) == {"trk-food-f-yog", "trk-food-f-oat", "trk-food-f-cre"}
    y = foods["trk-food-f-yog"]
    assert y["kind"] == "custom" and y["source"] == "Tracked" and y["sourceId"] == "tracked:f-yog"
    assert y["per100"]["protein"] == 9 and y["portions"] == [["1 cup", 245]] and y["barcode"] == "8710000000001"
    assert foods["trk-food-f-oat"]["per100"]["kcal"] == 387.5  # no table values: derived from the entry
    assert foods["trk-food-f-cre"]["supplement"] is True


def test_water_sleep_steps_metrics(tmp_path):
    data = run(tmp_path)["data"]
    assert [(w["id"], w["ml"]) for w in data["water"]] == [("trk-wa1", 250), ("trk-wa2", 500)]  # 0 ml dropped
    h = {r["id"]: r for r in data["health"]}
    s = h["trk-sleep-sl1"]
    assert s["asleepMin"] == 420 and s["end"] - s["start"] == 465 * 60000
    assert s["stageMin"] == {"deep": 80, "rem": 95, "light": 230, "awake": 45} and s["efficiency"] == 90
    s2 = h["trk-sleep-sl2"]
    assert s2["end"] - s2["start"] == 390 * 60000 and "stageMin" not in s2
    assert h["trk-steps-st1"]["value"] == 8432 and h["trk-steps-st1"]["kind"] == "steps"
    assert h["trk-hm-h1"]["kind"] == "restingHr"
    assert "trk-hm-h2" not in h  # SDNN is not RMSSD
    m = {x["id"]: x for x in data["measurements"]}
    assert (m["trk-me1"]["site"], m["trk-me1"]["value"]) == ("upper_arm", 36.5)
    assert (m["trk-hm-h3"]["site"], m["trk-hm-h3"]["unit"]) == ("waist", "cm")


def test_cardio_holds_gym_and_checkins(tmp_path):
    data = run(tmp_path)["data"]
    c = data["cardio"][0]
    assert (c["date"], c["minutes"], c["type"], c["name"], c["distanceKm"], c["avgHr"]) == (
        "2026-01-08", 30, "run", "Outdoor Run", 3.219, 140)  # 2 mi, time in seconds
    holds = [s for s in data["sets"] if s.get("holdSec")]
    assert [(s["id"], s["holdSec"], s["weight"], s["reps"]) for s in holds] == [
        ("trk-i1-0", 45, 0, 0), ("trk-i1-1", 30.5, 10, 0)]  # empty hold and second limb skipped
    ex = {e["id"]: e for e in data["exercises"]}
    assert ex["trk-e-plank"]["hold"] is True
    s5 = next(s for s in data["sessions"] if s["id"] == "trk-s5")
    assert s5["startedAt"] == 1767960000000  # epoch milliseconds read as is
    assert data["gyms"] == [{"id": "trk-gym1", "name": "Home gym", "equipment": ["Barbell", "Dumbbell"],
                             "items": ["Adjustable Dumbbells", "Olympic Barbell"], "exerciseIds": ["leg-press"]}]
    s1 = data["sessions"][0]
    assert s1["gymId"] == "trk-gym1"
    assert s1["checkIn"]["before"] == {"sleep": 5, "energy": 4, "mood": 3, "sorenessLevel": 2, "stress": 1}
    assert s1["checkIn"]["after"] == {"satisfaction": 4, "intensity": 4, "progress": 3, "enjoyment": 5}


def test_reimport_is_stable(tmp_path):
    (tmp_path / "a").mkdir()
    (tmp_path / "b").mkdir()
    a = run(tmp_path / "a")["data"]
    b = run(tmp_path / "b")["data"]
    assert a == b
    for k, rows in a.items():
        if not isinstance(rows, list):
            continue
        ids = [r["id"] for r in rows]
        assert len(ids) == len(set(ids)), k


def test_unknown_tables_and_columns_are_reported(tmp_path, capsys):
    run(tmp_path)
    err = capsys.readouterr().err
    assert "table progress_photos (1 rows) not imported" in err
    assert "sessions: columns not imported: sharedWithFriends" in err
    assert "hrv_sdnn_ms (1 rows)" in err
    assert "chats" not in err  # app internals stay silent


def test_nutrient_and_cardio_rules():
    assert import_tracked.map_nutrient("Fatty acids, total saturated", "g") == ("satFat", 1.0)
    assert import_tracked.map_nutrient("Total lipid (fat)", "g") == ("fat", 1.0)
    assert import_tracked.map_nutrient("Energy", "kJ") is None
    assert import_tracked.map_nutrient("Vitamin B-12", "mcg") == ("b12", 1.0)
    assert import_tracked.map_nutrient("Sodium, Na", "g") == ("sodium", 1000.0)
    assert import_tracked.cardio_type("Stationary Bike") == "bike"
    assert import_tracked.cardio_type("Rowing Machine") == "rower"
    assert import_tracked.cardio_type("Battle ropes") == "rope"
    assert import_tracked.cardio_type("Yoga") == "custom"


def test_set_details_templates_sessions_settings(tmp_path, capsys):
    backup = run(tmp_path)
    data = backup["data"]
    sets = {s["id"]: s for s in data["sets"]}
    a2 = sets["trk-a2"]
    assert (a2["note"], a2["failure"], a2["method"], a2["videoRef"]) == ("seat 4", True, "rest_pause", "file:///v.mp4")
    assert a2["side2"] == {"weight": 140.0, "reps": 7, "rir": 2, "note": "left knee"}  # second limb kept as the other side
    assert sets["trk-a1"]["warmup"] is True
    t = data["templates"][0]
    assert (t["folder"], t["description"], t["tag"]) == ("Block 1", "Twice a week", "full_body")
    assert t["items"][0]["tempo"] == "3-1-1-0"
    s1 = data["sessions"][0]
    assert s1["deload"] is True and s1["programRef"] == {"enrollmentId": "en1", "meso": 0, "micro": 2, "day": 1}
    assert backup["data"]["settingsPatch"] == {"restSec": 150, "waterGoalMl": 2500}
    assert data["phases"] == [{"id": "trk-phase-ph1", "type": "cut", "name": "Spring cut", "start": "2026-01-04", "end": "2026-03-31",
                               "goals": {"stepsPerDay": 9000, "cardioMinPerWeek": 120, "weightRatePerWeek": -0.4}}]
    err = capsys.readouterr().err
    assert "weekStartsOn = 1" in err and "bodyweightTarget = 72" in err
    assert "musicStreamingService" not in err  # app settings stay silent
