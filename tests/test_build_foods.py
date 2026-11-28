"""Tests for web/scripts/build_foods.py on tiny synthetic USDA downloads."""
import json
import sys
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "web" / "scripts"))
import build_foods  # noqa: E402


def sr_zip(tmp_path):
    p = tmp_path / "sr.zip"
    pre = "FoodData_Central_sr_legacy_food_csv_2018-04/"
    with zipfile.ZipFile(p, "w") as z:
        z.writestr(pre + "food.csv", 'fdc_id,data_type,description\n'
                   '171287,sr_legacy_food,"Egg, whole, raw, fresh"\n'
                   '9,sr_legacy_food,No energy food\n'
                   '5,branded_food,Not SR\n')
        z.writestr(pre + "food_nutrient.csv", "id,fdc_id,nutrient_id,amount\n"
                   "1,171287,1008,143\n2,171287,1062,599\n3,171287,1003,12.56\n4,171287,1004,9.51\n"
                   "5,171287,1258,3.13\n6,171287,1005,0.72\n7,9,1003,1\n8,171287,1404,0.036\n9,171287,1272,0.058\n10,171287,1106,160\n")
        z.writestr(pre + "measure_unit.csv", "id,name\n1000,cup\n9999,undetermined\n")
        z.writestr(pre + "food_portion.csv", "id,fdc_id,amount,measure_unit_id,modifier,gram_weight\n"
                   "1,171287,1,9999,large,50\n2,171287,1,1000,,243\n")
    return p


def foundation_zip(tmp_path):
    p = tmp_path / "f.zip"
    food = {"fdcId": 321358, "description": "Hummus, commercial",
            "foodNutrients": [{"nutrient": {"id": 2047}, "amount": 229}, {"nutrient": {"id": 1003}, "amount": 7.35}],
            "foodPortions": [{"amount": 2.0, "measureUnit": {"name": "tablespoon"}, "modifier": "", "gramWeight": 33.9}]}
    with zipfile.ZipFile(p, "w") as z:
        z.writestr("f.json", json.dumps({"FoundationFoods": [food]}))
    return p


def test_sr_values_portions_and_missing(tmp_path):
    recs = {r[0]: r for r in build_foods.read_sr(sr_zip(tmp_path))}
    assert set(recs) == {"171287", "9"}  # branded rows ignored
    _, name, values, portions = recs["171287"]
    v = dict(zip([n for n, _ in build_foods.NUTRIENTS], values))
    assert (v["kcal"], v["protein"], v["fat"], v["satFat"], v["carbs"]) == (143, 12.56, 9.51, 3.13, 0.72)
    assert v["fibre"] is None  # not reported: null, not 0
    assert v["omega3"] == 0.094  # ALA + DHA; EPA and DPA not reported
    assert v["vitA"] == 160 and v["selenium"] is None
    assert portions == [["1 large", 50.0], ["1 cup", 243.0]]


def test_foundation_uses_atwater_energy(tmp_path):
    (fid, name, values, portions), = build_foods.read_foundation(foundation_zip(tmp_path))
    assert (fid, values[0], values[1]) == ("321358", 229.0, 7.35)
    assert portions == [["2 tablespoon", 33.9]]


def test_build_keeps_source_and_id_and_drops_foods_without_energy(tmp_path):
    table = build_foods.build([(build_foods.FOUNDATION, build_foods.read_foundation(foundation_zip(tmp_path))),
                               (build_foods.SR, build_foods.read_sr(sr_zip(tmp_path)))])
    assert [s["id"] for s in table["sources"]] == ["usda-foundation", "usda-sr"]
    assert all(s["licence"] == "CC0 1.0" for s in table["sources"])
    assert [(f[0], f[1]) for f in table["foods"]] == [(0, "321358"), (1, "171287")]
