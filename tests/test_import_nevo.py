"""Tests for web/scripts/import_nevo.py on synthetic files (no real NEVO data)."""
import json
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "web" / "scripts"))
import import_nevo  # noqa: E402

HEADER = ["Voedingsmiddelgroep", "NEVO-code", "Voedingsmiddelnaam/Dutch food name", "Engelse naam/Food name",
          "Synoniem", "Hoeveelheid/Quantity", "ENERCJ (kJ)", "ENERCC (kcal)", "PROT (g)", "CHO (g)", "FAT (g)",
          "FIBT (g)", "NA (mg)", "VITB12 (µg)", "ALC (g)", "VITK (mg)"]
ROWS = [
    ["Kaas", "1", "Kaas Goudse 48+", "Cheese Gouda 48+", "jonge kaas", "per 100g", "1500", "356", "24,5", "0", "27,9", "", "820", "1,5", "0", "9"],
    ["Brood", "2", "Brood volkoren", "", "", "per 100g", "900", "218", "9", "39,2", "2,5", "7,1", "", "", "0", ""],
    ["Leeg", "3", "Zonder energie", "No energy", "", "per 100g", "", "", "1", "1", "1", "", "", "", "", ""],
]


def test_csv_pipe_with_decimal_commas(tmp_path):
    p = tmp_path / "nevo.csv"
    p.write_text("\n".join("|".join(r) for r in [HEADER] + ROWS), encoding="utf-8")
    out = tmp_path / "out.json"
    foods, unused = import_nevo.main([str(p), "-o", str(out)])
    data = json.loads(out.read_text())["data"]["foods"]
    assert [f["id"] for f in data] == ["nevo-1", "nevo-2"]  # the row without energy is skipped
    cheese = data[0]
    assert cheese["name"] == "Cheese Gouda 48+"
    assert cheese["alt"] == ["Kaas Goudse 48+", "jonge kaas"]  # Dutch name and synonyms kept for search
    assert cheese["per100"] == {"kcal": 356, "protein": 24.5, "carbs": 0, "fat": 27.9, "fibre": None, "sodium": 820, "b12": 1.5, "alcohol": 0}
    assert cheese["names"] == {"nl": "Kaas Goudse 48+", "en": "Cheese Gouda 48+"}
    assert cheese["licence"] == "NEVO online version 2025/9.0, RIVM, Bilthoven"
    assert data[1]["name"] == "Brood volkoren"  # no English name: the Dutch one is used
    # columns the app does not use are reported, not silently dropped
    # VITK given in mg, not the µg the app uses: reported, not converted
    assert set(unused) == {"Voedingsmiddelgroep", "ENERCJ (kJ)", "VITK (mg)"}


def test_xlsx(tmp_path):
    openpyxl = pytest.importorskip("openpyxl")
    wb = openpyxl.Workbook()
    wb.active.title = "Info"
    wb.active.append(["Not the data sheet"])
    ws = wb.create_sheet("NEVO2025")
    for r in [HEADER] + ROWS[:1]:
        ws.append(r)
    p = tmp_path / "nevo.xlsx"
    wb.save(p)
    foods, _, _ = import_nevo.convert(import_nevo.read_rows(p), "2025/9.0")
    assert foods[0]["per100"]["protein"] == 24.5


def test_missing_required_column_stops(tmp_path):
    p = tmp_path / "bad.csv"
    p.write_text("NEVO-code;Voedingsmiddelnaam;PROT\n1;Kaas;24\n", encoding="utf-8")
    with pytest.raises(SystemExit, match="ENERCC|kcal"):
        import_nevo.main([str(p), "-o", str(tmp_path / "o.json")])
