import json
from pathlib import Path

import pytest

pytest.importorskip("dotenv")
from app.core import nutrition_lookup
from app.core.nutrition_lookup import NutritionLookup, nutrients_per_100g

FIXTURE = Path(__file__).parent / "fixtures" / "usda_egg_search.json"


class _Resp:
    def __init__(self, data):
        self._data = data

    def raise_for_status(self):
        pass

    def json(self):
        return self._data


def test_egg_matches_usda_values(monkeypatch):
    # USDA SR Legacy "Egg, whole, raw, fresh" (fdcId 171287), per 100 g:
    # 143 kcal, 12.6 g protein, 0.72 g carbohydrate, 9.51 g fat, 82 IU vitamin D.
    data = json.loads(FIXTURE.read_text())
    monkeypatch.setattr(nutrition_lookup.requests, "get", lambda *a, **k: _Resp(data))
    monkeypatch.setenv("USDA_API_KEY", "test")
    results = NutritionLookup().search_foods("egg whole raw")
    m = results[0]["macros_per_100g"]
    assert m["calories"] == pytest.approx(143, rel=0.02)
    assert m["protein_g"] == pytest.approx(12.6, rel=0.02)
    assert m["carbs_g"] == pytest.approx(0.72, rel=0.02)
    assert m["fats_g"] == pytest.approx(9.51, rel=0.02)
    assert m["Vitamin D3"] == pytest.approx(82, rel=0.02)
    assert m["Omega-3"] == pytest.approx(0.036 + 0.058 + 0.007, abs=0.001)
    assert m["Water"] == pytest.approx(0.0762, abs=0.0001)


def test_atwater_energy_used_when_kcal_missing():
    # Foundation foods often report only Atwater energy (2047/2048), not 1008.
    m = nutrients_per_100g([
        {"nutrientId": 2047, "value": 120.0},
        {"nutrientId": 2048, "value": 118.0},
        {"nutrientId": 1062, "value": 502.0},  # Energy in kJ, must be ignored
        {"nutrientId": 1004, "value": 2.0},
        {"nutrientId": 1258, "value": 0.6},  # saturated fatty acids, not total fat
    ])
    assert m["calories"] == 120.0
    assert m["fats_g"] == 2.0
