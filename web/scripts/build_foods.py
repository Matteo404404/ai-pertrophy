"""Build web/public/foods.json, the offline food table bundled with the app.

Sources that may be bundled (see docs/FOOD_SOURCES.md):
  - USDA FoodData Central SR Legacy (April 2018), CSV download
  - USDA FoodData Central Foundation Foods, JSON download
Both are public domain (CC0 1.0). Downloads are cached in web/scripts/.cache.

Every food keeps its source and the source's own id. Values are per 100 g; a
nutrient the source does not report is null, never 0.

    python web/scripts/build_foods.py
"""
import csv
import io
import json
import sys
import urllib.request
import zipfile
from datetime import date
from pathlib import Path

HERE = Path(__file__).resolve().parent
CACHE = HERE / ".cache"
OUT = HERE.parent / "public" / "foods.json"
BASE = "https://fdc.nal.usda.gov/fdc-datasets/"
USER_AGENT = "food-db-builder/0.1 (offline food table builder)"

SR = {"id": "usda-sr", "name": "USDA FoodData Central, SR Legacy", "version": "2018-04",
      "licence": "CC0 1.0", "url": "https://fdc.nal.usda.gov/",
      "file": "FoodData_Central_sr_legacy_food_csv_2018-04.zip"}
FOUNDATION = {"id": "usda-foundation", "name": "USDA FoodData Central, Foundation Foods", "version": "2026-10-29",
              "licence": "CC0 1.0", "url": "https://fdc.nal.usda.gov/",
              "file": "FoodData_Central_foundation_food_json_2026-10-29.zip"}

# Output nutrients, per 100 g, and the FDC nutrient ids for each, first match wins.
NUTRIENTS = [
    ("kcal", [1008, 2047, 2048]),   # kcal; Atwater energy when 1008 is absent
    ("protein", [1003]),            # g
    ("carbs", [1005, 1050]),        # g, by difference, else by summation
    ("fat", [1004]),                # g
    ("fibre", [1079]),              # g
    ("sugars", [2000, 1063]),       # g
    ("satFat", [1258]),             # g
    ("sodium", [1093]),             # mg
    ("potassium", [1092]),          # mg
    ("calcium", [1087]),            # mg
    ("iron", [1089]),               # mg
    ("magnesium", [1090]),          # mg
    ("zinc", [1095]),               # mg
    ("vitC", [1162]),               # mg
    ("vitD", [1114]),               # ug
    ("b12", [1178]),                # ug
    ("folate", [1190, 1177]),       # ug DFE, else total
    ("vitA", [1106]),               # ug RAE
    ("vitE", [1109]),               # mg alpha-tocopherol
    ("vitK", [1185]),               # ug phylloquinone
    ("thiamin", [1165]),            # mg
    ("riboflavin", [1166]),         # mg
    ("b6", [1175]),                 # mg
    ("niacin", [1167]),             # mg
    ("phosphorus", [1091]),         # mg
    ("selenium", [1103]),           # ug
    ("iodine", [1100]),             # ug
    ("copper", [1098]),             # mg
    ("omega3", "omega3"),           # g, sum below
    ("alcohol", [1018]),            # g
    ("water", [1051]),              # g
]

# Omega-3: ALA (c,c,c, else undifferentiated 18:3) + EPA + DHA + DPA; null when none is reported.
OMEGA3 = [[1404, 1270], [1278], [1272], [1280]]


def fetch(name):
    CACHE.mkdir(exist_ok=True)
    path = CACHE / name
    if not path.exists():
        req = urllib.request.Request(BASE + name, headers={"User-Agent": USER_AGENT})
        with urllib.request.urlopen(req, timeout=120) as resp, open(path, "wb") as fh:
            fh.write(resp.read())
    return path


def pick(by_id):
    """Map {nutrient id: amount per 100 g} to the output list, None where missing."""
    out = []
    for _, ids in NUTRIENTS:
        if ids == "omega3":
            parts = [next((by_id[i] for i in alt if by_id.get(i) is not None), None) for alt in OMEGA3]
            v = None if all(p is None for p in parts) else sum(p for p in parts if p is not None)
        else:
            v = next((by_id[i] for i in ids if by_id.get(i) is not None), None)
        out.append(None if v is None else round(float(v), 3))
    return out


def portion_label(amount, unit, modifier):
    amount = ("%g" % float(amount)) if amount not in (None, "") else ""
    text = " ".join(x for x in (amount, unit or "", modifier or "") if x).strip()
    return text or "portion"


def read_sr(path):
    z = zipfile.ZipFile(path)
    prefix = next(n for n in z.namelist() if n.endswith("food.csv")).rsplit("/", 1)[0] + "/"

    def rows(name):
        with z.open(prefix + name) as fh:
            yield from csv.DictReader(io.TextIOWrapper(fh, encoding="utf-8"))

    foods = {r["fdc_id"]: r["description"] for r in rows("food.csv") if r["data_type"] == "sr_legacy_food"}
    nutr = {}
    for r in rows("food_nutrient.csv"):
        if r["fdc_id"] in foods and r["amount"] != "":
            nutr.setdefault(r["fdc_id"], {})[int(r["nutrient_id"])] = float(r["amount"])
    units = {r["id"]: r["name"] for r in rows("measure_unit.csv")}
    portions = {}
    for r in rows("food_portion.csv"):
        if r["fdc_id"] in foods and r["gram_weight"]:
            unit = units.get(r["measure_unit_id"], "")
            unit = "" if unit == "undetermined" else unit
            label = portion_label(r["amount"], unit, r["modifier"])
            portions.setdefault(r["fdc_id"], []).append([label, round(float(r["gram_weight"]), 1)])
    return [(fid, name, pick(nutr.get(fid, {})), portions.get(fid, [])) for fid, name in foods.items()]


def read_foundation(path):
    z = zipfile.ZipFile(path)
    data = json.load(z.open(z.namelist()[0]))
    out = []
    for f in data["FoundationFoods"]:
        by_id = {n["nutrient"]["id"]: n.get("amount") for n in f.get("foodNutrients", []) if "nutrient" in n}
        portions = [
            [portion_label(p.get("amount") or p.get("value"), (p.get("measureUnit") or {}).get("name", "").replace("undetermined", ""),
                           p.get("modifier")), round(float(p["gramWeight"]), 1)]
            for p in f.get("foodPortions", []) if p.get("gramWeight")
        ]
        out.append((str(f["fdcId"]), f["description"], pick(by_id), portions))
    return out


def build(sources):
    """sources: list of (meta, records). Returns the JSON-ready table."""
    table = {
        "version": 1,
        "built": date.today().isoformat(),
        "nutrients": [n for n, _ in NUTRIENTS],
        "sources": [{k: v for k, v in meta.items() if k != "file"} for meta, _ in sources],
        "foods": [],
    }
    for si, (_, records) in enumerate(sources):
        for fid, name, values, portions in sorted(records, key=lambda r: r[1].lower()):
            if values[0] is None:  # no energy value: not usable for logging
                continue
            table["foods"].append([si, fid, name, values, portions])
    return table


def main():
    sources = [(FOUNDATION, read_foundation(fetch(FOUNDATION["file"]))), (SR, read_sr(fetch(SR["file"])))]
    table = build(sources)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(table, ensure_ascii=False, separators=(",", ":")))
    per = {s["id"]: sum(1 for f in table["foods"] if table["sources"][f[0]]["id"] == s["id"]) for s in table["sources"]}
    print(f"Wrote {OUT} ({OUT.stat().st_size // 1024} KB): {per}", file=sys.stderr)


if __name__ == "__main__":
    main()
