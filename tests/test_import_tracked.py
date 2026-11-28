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
    assert [s["id"] for s in data["sessions"]] == ["trk-s1", "trk-s2"]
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
    assert set(ex) == {"trk-e-sb", "trk-e-curl"}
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
