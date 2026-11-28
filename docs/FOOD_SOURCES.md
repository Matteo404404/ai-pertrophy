# Food data sources

What each source allows for this app (GPL-3.0, offline, meant for F-Droid). All pages
were read on 2026-11-28. Where a page could not be read, that is stated; nothing below
is filled in from search summaries.

| Source | Licence or terms | Allowed here | Status in the app |
|---|---|---|---|
| USDA FoodData Central | Public domain, CC0 1.0 | Bundle | Bundled: SR Legacy 2018-04 and Foundation Foods 2026-10-29 |
| CIQUAL 2020 (ANSES, France) | Licence Ouverte / Open Licence (Etalab) | Bundle, with attribution | Not bundled yet: the files were unreachable on the day |
| NEVO online 2025/9.0 (RIVM, Netherlands) | RIVM conditions of use, agreed at download | Import only, by the user, unchanged | Importer: `web/scripts/import_nevo.py` |
| CREA tables (alimentinutrizione.it, Italy) | No licence; copying not allowed without the source | Nothing | Not used |
| BDA (bda-ieo.it, Italy) | Could not be read | Nothing until read | Not used |
| Open Food Facts | ODbL (database), DbCL (contents), CC BY-SA (images) | Online lookup with a local cache, attribution | Barcode lookup |

## USDA FoodData Central

- Read: http://fdc.nal.usda.gov/api-guide/ and http://fdc.nal.usda.gov/faq/
- The API guide: "USDA FoodData Central data are in the public domain and they are not
  copyrighted. They are published under CC0 1.0 Universal (CC0 1.0). No permission is
  needed for their use, but we request that users list FoodData Central as the source of
  the data".
- Files used: `FoodData_Central_sr_legacy_food_csv_2018-04.zip` and
  `FoodData_Central_foundation_food_json_2026-10-29.zip` from
  https://fdc.nal.usda.gov/fdc-datasets/. The Foundation CSV zip of 2026-10-29 has no
  `food.csv` or `food_nutrient.csv`, so the JSON download is used for Foundation Foods.
- The app names FoodData Central as the source of every USDA food.

## CIQUAL (ANSES)

- Read: https://www.data.gouv.fr/datasets/table-de-composition-nutritionnelle-des-aliments-ciqual-2020
  and its API record https://www.data.gouv.fr/api/1/datasets/5369a15fa3a729239d2065b7/
- Licence on the page: "Licence Ouverte / Open Licence" (API licence id `fr-lo`). The
  page also says the dataset is now published on recherche.data.gouv in an updated
  version that "annule et remplace" this one.
- Could not read: https://ciqual.anses.fr/ and its file downloads answered HTTP 503 with a
  maintenance page. The newer record on entrepot.recherche.data.gouv.fr is behind a
  bot challenge (Anubis), which this project does not try to get past.
- Tried again later on 2026-11-28: the XML download still answered HTTP 503 with the
  maintenance page.
- Consequence: the licence allows bundling with attribution to ANSES-CIQUAL, but no file
  could be downloaded and its format checked, so CIQUAL is not in the build yet.

## NEVO online (RIVM)

- Read: https://www.rivm.nl/en/dutch-food-composition-database/use-of-nevo-online,
  the conditions https://www.rivm.nl/sites/default/files/2025-11/Conditions-of-use-NEVO-online-2025-dataset.pdf
  and the background document https://www.rivm.nl/sites/default/files/2025-11/NEVO-online-background-information-2025.pdf
- Conditions, quoted: "By requesting a version of the NEVO online dataset, agreement will
  come into effect"; "Using the information from NEVO online is only allowed unchanged and
  stating the source and version number"; "The user is entitled to make additions [...]
  The user is not entitled to make amendment"; "Any output from software for nutritional
  calculations produced by the user must contain one of the following references: 'Based
  on data from NEVO online version 2025/9.0, RIVM, Bilthoven' [...]"; "The user is not
  allowed to charge (end)users for the use of NEVO online version 2025/9.0 data."
- Consequence: the dataset is not redistributed in this repository. The user downloads it
  himself after accepting the conditions, and `import_nevo.py` turns his copy into an
  import file that stays on his device. Values are copied unchanged, the Dutch and English
  names are kept, and the app shows the required reference wherever NEVO foods appear.
- Checked on the real 2025 file (by the coordinator, 2026-11-28): pipe-delimited, decimal
  commas, headers such as "NEVO-code", "Voedingsmiddelnaam/Dutch food name", "Engelse
  naam/Food name", "ENERCC (kcal)". 2,328 foods, none skipped. The importer finds columns
  by component code, checks the unit in the header, and lists every column it does not use.
- `NEVO2025_v9.0_Recepten_Recipes.csv` (in the same zip) describes the recipes behind
  some NEVO foods. Their nutrient values are already in the main table, so it adds nothing
  for logging and is not imported. It could later serve to show or adapt a NEVO recipe.

## CREA, Italy (alimentinutrizione.it)

- Read: https://www.alimentinutrizione.it/sezioni/tabelle-nutrizionali (update 2019,
  "Ultimo aggiornamento: Dicembre 2019").
- Terms, quoted: "I dati possono essere consultati dal sito liberamente da tutti gli
  interessati" and "Dati e testi di www.alimentinutrizione.it non possono essere copiati o
  in altro modo riprodotti [...] senza una chiara indicazione della fonte originale".
- No named licence and no download file on the page.
- Consequence: nothing from CREA is used.

## BDA, Italy (bda-ieo.it)

- Could not read: https://www.bda-ieo.it/ and http://www.bda-ieo.it/ failed with an
  expired TLS certificate. Its terms are unknown, so nothing from BDA is used.

## Generic Italian foods

No Italian food table with a licence that allows bundling or a downloadable file was
found. Italian generic foods therefore come only from USDA (and CIQUAL once it can be
downloaded). Packaged Italian products come from Open Food Facts. No values are invented.

## Open Food Facts

- Read: https://world.openfoodfacts.org/terms-of-use, https://world.openfoodfacts.org/data
  and https://openfoodfacts.github.io/openfoodfacts-server/api/
- Terms, quoted: "The Open Food Facts database is available under the Open Database
  License"; "Individual contents of the database are available under the Database Contents
  License"; "Products images are available under the Creative Commons Attribution
  ShareAlike licence"; re-users "have to mention the licence and to attribute the
  authorship to Open Food Facts with a link to https://openfoodfacts.org"; "Derivative
  works must be shared under the same conditions."
- API: "always use a custom User-Agent to identify your app"; reads need no login; "15
  req/min/IP address for all read product queries".
- Consequence: the app looks up one barcode at a time when the user asks, caches the
  product on the device, shows "Open Food Facts, ODbL" with a link on each cached product,
  and never bulk-downloads. In the Android app requests carry the User-Agent
  `ai-pertrophy/0.1 (open-source fitness app)`; a browser does not let a page set it.
