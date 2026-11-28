"""Turn your own copy of the NEVO dataset into an import file for the app.

NEVO (the Dutch food composition table, RIVM) may not be redistributed, so it is not
in this repository. Request it yourself at
https://www.rivm.nl/en/dutch-food-composition-database/use-of-nevo-online after
accepting the conditions of use, then run:

    python web/scripts/import_nevo.py NEVO2025_v9.0.csv -o nevo-foods.json

and import nevo-foods.json in the app (Settings, Import). The file stays on your
devices. Values are copied unchanged (only the decimal comma is read as a decimal
point), Dutch and English names are both kept, and the app shows the reference the
conditions require.

The column layout of the 2025 download was not available when this was written.
Columns are found by their NEVO component codes (ENERCC, PROT, CHO, FAT, ...) and
name headers; every column that is not used is listed, and the script stops when a
required column is missing. CSV (any of | ; , tab) and XLSX are read.
"""
import argparse
import csv
import io
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

# NEVO component code -> (app nutrient, unit the app expects). A column whose header
# names a different unit is not used and is reported.
COMPONENTS = {
    "ENERCC": ("kcal", "kcal"), "PROT": ("protein", "g"), "CHO": ("carbs", "g"), "FAT": ("fat", "g"),
    "FIBT": ("fibre", "g"), "SUGAR": ("sugars", "g"), "FASAT": ("satFat", "g"), "NA": ("sodium", "mg"),
    "K": ("potassium", "mg"), "CA": ("calcium", "mg"), "FE": ("iron", "mg"), "MG": ("magnesium", "mg"),
    "ZN": ("zinc", "mg"), "VITC": ("vitC", "mg"), "VITD": ("vitD", "µg"), "VITB12": ("b12", "µg"),
    "VITA_RAE": ("vitA", "µg"), "VITE": ("vitE", "mg"), "VITK": ("vitK", "µg"), "THIA": ("thiamin", "mg"),
    "RIBF": ("riboflavin", "mg"), "VITB6": ("b6", "mg"), "NIA": ("niacin", "mg"), "FOL": ("folate", "µg"),
    "P": ("phosphorus", "mg"), "SE": ("selenium", "µg"), "ID": ("iodine", "µg"), "CU": ("copper", "mg"),
    "ALC": ("alcohol", "g"), "FAPUN3": ("omega3", "g"), "WATER": ("water", "g"),
}
NUTRIENT_KEYS = [k for k, _ in COMPONENTS.values()]
REQUIRED = ["kcal", "protein", "carbs", "fat"]


def norm(h):
    return re.sub(r"\s+", " ", str(h or "")).strip()


def classify(header):
    """Return ('code'|'nl'|'en'|'syn'|'qty'|'nutrient', key) or None."""
    h = norm(header)
    low = h.lower()
    if "nevo" in low and "code" in low:
        return ("code", None)
    if "voedingsmiddelnaam" in low or "dutch" in low:
        return ("nl", None)
    if "engelse naam" in low or "english" in low or low == "food name" or low.endswith("/food name"):
        return ("en", None)
    if "synoniem" in low or "synonym" in low:
        return ("syn", None)
    if "hoeveelheid" in low or "quantity" in low:
        return ("qty", None)
    token = re.split(r"[\s(/]", h, maxsplit=1)[0].upper()
    if token in COMPONENTS:
        key, unit = COMPONENTS[token]
        m = re.search(r"\(([^)]+)\)", h)
        given = (m.group(1).strip().replace("ug", "µg").replace("mcg", "µg") if m else unit)
        return ("nutrient", key) if given == unit else None
    return None


def number(v):
    s = norm(v)
    if s in ("", "-", "NA", "n.a."):
        return None
    try:
        return float(s.replace(",", "."))
    except ValueError:
        return None


def read_rows(path):
    p = Path(path)
    if p.suffix.lower() in (".xlsx", ".xlsm"):
        import openpyxl  # MIT; only needed for Excel files
        wb = openpyxl.load_workbook(p, read_only=True, data_only=True)
        for ws in wb.worksheets:
            rows = [list(r) for r in ws.iter_rows(values_only=True)]
            if rows and any(classify(h) == ("nutrient", "kcal") for h in rows[0]):
                return rows
        raise SystemExit("No worksheet with an ENERCC column found.")
    raw = p.read_bytes()
    for enc in ("utf-8-sig", "cp1252"):
        try:
            text = raw.decode(enc)
            break
        except UnicodeDecodeError:
            continue
    first = text.splitlines()[0] if text else ""
    delim = max(["|", ";", "\t", ","], key=first.count)
    return [row for row in csv.reader(io.StringIO(text), delimiter=delim)]


def convert(rows, version):
    header, body = rows[0], rows[1:]
    cols, unused = {}, []
    for i, h in enumerate(header):
        c = classify(h)
        if c is None or (c[0] != "nutrient" and c[0] in cols) or (c[0] == "nutrient" and c[1] in cols):
            if norm(h):
                unused.append(norm(h))
            continue
        cols[c[1] if c[0] == "nutrient" else c[0]] = i
    missing = [k for k in ["code"] + REQUIRED if k not in cols]  # REQUIRED are nutrient keys + ([] if "nl" in cols or "en" in cols else ["name"])
    if missing:
        raise SystemExit(f"Required columns not found: {missing}. Headers seen: {[norm(h) for h in header]}")
    licence = f"NEVO online version {version}, RIVM, Bilthoven"
    foods, skipped = [], 0
    for row in body:
        cell = lambda k: row[cols[k]] if k in cols and cols[k] < len(row) else None
        code = norm(cell("code"))
        nl, en = norm(cell("nl")), norm(cell("en"))
        if not code or not (nl or en):
            skipped += 1
            continue
        per100 = {k: number(cell(k)) for k in NUTRIENT_KEYS if k in cols}
        if per100.get("kcal") is None:
            skipped += 1
            continue
        syn = [s.strip() for s in re.split(r"[;/]", norm(cell("syn"))) if s.strip()]
        alt = [n for n in [nl] + syn if n and n != (en or nl)]
        foods.append({
            "id": f"nevo-{code}", "kind": "nevo", "name": en or nl, "alt": alt, "per100": per100,
            "names": {k: v for k, v in (("nl", nl), ("en", en)) if v},
            "portions": [], "sourceId": code, "licence": licence,
        })
    return foods, unused, skipped


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("file", help="your NEVO download, CSV or XLSX")
    ap.add_argument("-o", "--out", default="nevo-foods.json")
    ap.add_argument("--version", default="2025/9.0", help="NEVO version, shown in the required reference")
    args = ap.parse_args(argv)
    foods, unused, skipped = convert(read_rows(args.file), args.version)
    backup = {"format": "ai-pertrophy-backup", "version": 1,
              "exportedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z"),
              "data": {"foods": foods}}
    Path(args.out).write_text(json.dumps(backup, ensure_ascii=False))
    print(f"Wrote {args.out}: {len(foods)} foods, {skipped} rows skipped.", file=sys.stderr)
    if unused:
        print(f"Columns not used ({len(unused)}): " + ", ".join(unused), file=sys.stderr)
    return foods, unused


if __name__ == "__main__":
    main()
