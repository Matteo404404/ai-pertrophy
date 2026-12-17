# ai-pertrophy

A local-first tracker for strength training, cardio, food, sleep and bodyweight, for Android and the browser (`web/`). Data stays on the device. It reads and writes Health Connect, imports a Tracked history, and syncs between your own devices through a folder you share with Syncthing, with no server.

![Logging, imports and Health Connect data go into IndexedDB on the device, sync through a Syncthing folder, and feed the e1RM, weekly sets, plateau and next-set analysis](docs/diagram.png)
*How it works, as of 17 Dec 2026. Source: [docs/diagram.html](docs/diagram.html).*

The original PyQt6 desktop app, with a Banister fitness-fatigue heuristic and an LSTM strength forecast, is still in this repository: see "Desktop app" below.

## Tested on a device

Run on one Android 17 phone with a Fitbit writing to Health Connect: installing, the Health Connect permission screens, reading a year of sleep, resting heart rate, HRV, weight, steps and exercise sessions, the 3D body with imported data, and importing a Tracked history and a NEVO file.

Also run on that phone for 1.0.1: writing to Health Connect (a water entry written, then removed when deleted in the app), reading a year of exercise sessions with their detail, and the full Tracked import with food.

Not yet run on a device: the camera barcode scanner, the round timer with the screen off (there is no foreground service, so audio may stop), Syncthing folder sync between two devices, and photos and set videos.

Licensed under the GNU General Public License v3.0 (see [LICENSE](LICENSE)).

## Desktop app (PyQt6): what it does

- Tracking of workouts, sleep, diet and supplements in a local SQLite database (18 tables, 76 seeded exercises with biomechanics notes, 8 workout templates).
- Per-exercise forecast: the Banister heuristic for new or sparse data, the LSTM when a checkpoint is available and there are at least 14 sessions. The LSTM has Bayesian output layers and is sampled several times to give an uncertainty range.
- Analytics page: SRA (fitness-fatigue) curve, estimated 1RM trend, tonnage, muscle readiness and stimulus-to-fatigue charts, plus an optional weekly debrief written by a local Ollama model.
- Learning page: a chat coach that sends your question and a built-in knowledge base to a local Ollama model (`qwen3:1.7b`).
- Food search through the USDA FoodData Central API, falling back to an Ollama estimate.
- A knowledge assessment with three tiers (30 questions in `data/questions.json`).

## Web and Android app (`web/`)

A newer, phone-first app lives in `web/`. It is local-first: all data stays on the device in IndexedDB. It does not use the PyQt app's database.

- Train: set-by-set logging (kg, reps, reps in reserve), a rest timer, templates, an exercise library (the 76 seeded exercises with primary and secondary muscles, movement pattern, and where clear the muscle length trained and the resistance profile, plus your own). The picker searches and filters by muscle (tap the body), equipment, movement, recent use, favourites and your own exercises. Creating or editing an exercise sets muscles on the body, equipment, movement, unilateral or alternating, bodyweight loading, default reps, RIR and rest for templates, cues and up to three video links.
- History, rep records and estimated 1RM per exercise (Epley on reps + RIR, sets of 12 or fewer reps to failure). Each exercise has an overview (muscles on the body, records, related exercises), analytics (e1RM and heaviest load with the plateau trend and its interval, volume per week, rep and RIR distributions, estimated reps at each load against rep records, a calendar of sessions, a comparison with another exercise) and a set history with changes against the previous session. For bodyweight exercises (pull-ups, dips) the logged load includes bodyweight, and the app says so next to the number.
- Weekly hard sets per muscle (1 for a primary muscle, 0.5 for a secondary one). Progress, Muscles shows them on the body, or days trained per week, or the volume-response result, with a week slider that can play the weeks; each muscle has a page with its weekly sets and frequency over time, the exercises behind them, its main lifts and the weeks behind the volume response. Time charts zoom with a pinch and pan with a drag.
- A 3D body (three.js, muscles from Z-Anatomy, CC BY-SA 4.0): drag to turn, pinch to zoom, double-tap to reset, tap a muscle to select it. It loads only on screens that show it.
- Body: weigh-ins with an exponentially smoothed trend. Weigh-ins logged here, imported from Tracked and read from Health Connect are merged, and one reading is not counted twice.
- Training from Health Connect: every exercise session is listed by type with its source app. One recorded by several apps counts once; one that overlaps a logged workout by at least half of the shorter session belongs to that workout, and one that overlaps logged cardio of the same kind merges with it (values shown with their source, and a wrong merge can be undone). Strength, yoga and stretching sessions from a watch are never counted as cardio.
- Home: a week or month calendar; tapping a day opens everything logged for it, with shortcuts to log food, water or a workout on that day.
- Recovery (Android): sleep with stages, resting heart rate and HRV (RMSSD) against your own 28-day baseline, steps per day and recorded activity, read from Health Connect. Data from a Fitbit arrives through Health Connect. In a browser this view only shows data imported from a phone backup.
- Food: offline search of a bundled USDA table (FoodData Central, public domain) plus your own foods, recipes and imported NEVO foods; search ignores accents and case and matches every name a food has. Log by grams or portion, with daily energy, protein, carbohydrate, fat, fibre and micronutrients where the source has them. Barcodes: type the number, scan with the camera (ZXing on Android, no Google Play services; BarcodeDetector in browsers that have it), and look the product up on Open Food Facts once; it is then cached on the device.
- Targets: a starting estimate from Mifflin-St Jeor times an activity factor, labelled as an estimate. After 14 logged days and 8 weigh-ins in the last 28 days the app switches to an energy-balance estimate: mean intake minus the change of the weight trend times 7700 kcal per kg.
- Programs: weeks of planned sessions from templates with an optional deload week; the Train tab shows today's session, and a missed day is never counted as done.
- Next-set suggestions by double progression, or by the program's rule for the exercise (fixed load step, RIR ramp across the weeks before the deload), with the rule and the sets it used shown next to the numbers. Hold exercises are logged in seconds with a target time and holds per set.
- Progress, Training: weekly hard sets, tonnage and reps (total or per muscle, with the phase band), sessions per week against the target with streaks, days per muscle, a calendar heat map, sets by RIR band and rep range, minutes per set and rest gaps, a period summary (exercises progressed, stalled or regressed by e1RM; muscles under or over the band) and week and month reviews. Records per exercise (best e1RM, heaviest load, best reps at each load, best set and session volume, longest hold) with a records timeline; new records on Home, in the session summary and behind a Records button in the logger.
- Programs: progression rule per exercise, a calendar of planned sessions where one can be moved or skipped, weekly adherence, a report and a duplicate button. The session summary shows duration, gym, sets, reps and volume against the previous session of the template, density, a 7-day bodyweight line, readiness and reflection scores and new records. Leaving the exercise form, a template or a program with unsaved changes asks first.
- Logger: each set takes a note, a method (drop set, rest-pause, cluster, myo-reps, partials) and a failure flag, and a video kept on the device; the exercise page shows all records; program sessions are moved with a date picker.
- Cardio: a form per type (treadmill, run, walk, bike, elliptical, rower, stair climber, swimming, boxing, HIIT, circuit, jump rope, other) with the type's own fields, heart rate, the device's calorie estimate, RPE and notes; rounds with work, rest and per-round values and a round timer with sound cues (kept right by timestamps; no foreground service, so with the screen off Android may stop its audio). Progress, Cardio: weekly minutes by type and heart-rate zone (maximum heart rate from Settings, else 208 - 0.7 x age, labelled as an estimate), time in zone per session from Health Connect samples, pace, speed and power trends, records per type, the phase's weekly cardio goal, and weekly cardio beside resting heart rate and HRV as separate series. Each session counts once under the merge rules.
- Body: gyms (equipment per gym, an "at my gym" filter in the exercise picker, the gym recorded on each workout), a bodyweight insights page (trend rate, 30-day consistency, normal swing, graph, table, body-fat checkpoints), a sleep page (averages, best and worst night, stages, months, nights logged by hand), measurements with trends and progress photos. Photos and set videos stay on the device, outside backups and the sync folder, unless "Share photos and videos" is on in Settings.
- Short, skippable check-ins before and after a workout; notes per exercise and per session; injuries and limitations flagged when an exercise is planned or picked; calculators for 1RM, plates and warm-up sets; manual cardio; water per day; optional cycle tracking (off by default).
- Insights that describe your own data and stay empty below a stated amount of data: plateau detection per exercise (slope with a 95% interval), weekly sets against the following week's e1RM change per muscle, self-experiments compared with the period before, and recovery next to performance as paired values.
- Food plans: copy a meal or a day, save a day as a plan, frequent foods at the top of search.
- Sync between your own devices through a folder shared with Syncthing (Settings): each device writes only its own file and reads the others, merged by last-writer-wins with tombstones. No server.
- Export and import of all data as one JSON file (Settings). Every record has a stable id, an `updatedAt` time and a soft-delete flag, so imports merge by last-writer-wins.

Run it in a browser (Node 20 or newer):

```bash
cd web
npm install
npm run dev        # development server
npm test           # vitest
npm run build      # type check and production build in web/dist (installable, works offline)
```

### Android

`web/android` is a Capacitor project with a small Kotlin plugin for Health Connect (`HealthConnectPlugin.kt`). It uses no Google Play services: the Health Connect client is `androidx.health.connect:connect-client` 1.1.0 (AOSP, Apache-2.0), and the template's google-services Gradle plugin was removed. It needs JDK 21 and the Android SDK (platform 36).

```bash
cd web
npm run build && npx cap sync android
cd android
echo "sdk.dir=$HOME/Android/Sdk" > local.properties
JAVA_HOME=~/.local/share/jdks/jdk-21 ./gradlew assembleDebug
# APK: web/android/app/build/outputs/apk/debug/app-debug.apk
```

Release: version, signing key outside the repository, the F-Droid recipe (`docs/fdroid`) and store texts (`fastlane/metadata`) are described in [docs/RELEASE.md](docs/RELEASE.md). The launcher icon and splash are drawn by `web/scripts/make_icons.py`.

Health Connect permissions are requested one by one, with the reason shown in the app. Without the history permission Health Connect shares only the last 30 days. Exercise sessions are read with what Health Connect holds inside them (segments, laps, distance, speed, power, cadence, elevation, steps, calories and the heart-rate curve). Writing is a separate choice with a switch per kind: workouts and cardio as exercise sessions (with distance, speed and power where logged), food with its meal and nutrients, water, weigh-ins and body fat logged in the app. Each record carries the app's id as `clientRecordId` and its last change as `clientRecordVersion`, so an edit replaces it and a deletion removes it; records imported from Tracked are not written, and the app skips its own records when reading back.

### Importing from Tracked

`web/scripts/import_tracked.py` converts the Tracked app database (`db.db`, SQLite; keep `db.db-wal` next to it) into a backup file for Settings, Import. It converts training (sessions, sets, isometric holds in seconds, readiness and reflection scores, the gym, exercises mapped to the library by name or created with their muscles, templates), body data (bodyweight, measurements, resting heart rate, HRV as RMSSD only, body fat), the food diary (meal, food, amount and unit, nutrients as Tracked stored them; foods become custom foods with source Tracked; supplements as their own kind), water, sleep, steps and cardio. Ids come from Tracked's ids, so importing again updates instead of duplicating. Each run lists the tables and columns it did not import (progress photos, set videos, goals, programs, recipes and anything unknown). It skips the second limb of unilateral sets. Pass `--tz Europe/Amsterdam` (or your zone) so timestamps land on the right day.

```bash
python web/scripts/import_tracked.py /path/to/db.db -o tracked-backup.json
```

### Food data

What each source allows, read from the official pages, is in [docs/FOOD_SOURCES.md](docs/FOOD_SOURCES.md). In short: USDA is bundled; CIQUAL may be bundled but its files could not be downloaded yet; NEVO is import-only from your own download; CREA and BDA are not used; Open Food Facts is looked up one product at a time.

Rebuild the bundled table (downloads about 7 MB into `web/scripts/.cache`):

```bash
python web/scripts/build_foods.py     # writes web/public/foods.json
```

NEVO, after you have requested the dataset from RIVM and accepted its conditions:

```bash
python web/scripts/import_nevo.py NEVO2025_v9.0.csv -o nevo-foods.json   # CSV or XLSX
```

Then import `nevo-foods.json` in Settings. It stays on your devices; it is not part of this repository.

### Body model

`web/public/body.bin` (about 0.9 MB, 104,000 triangles) is built from the Z-Anatomy muscular system; licences and what was changed are in [docs/ASSETS.md](docs/ASSETS.md). To rebuild it:

```bash
cd web
curl -L -o scripts/.cache/MuscularSystem100.fbx https://raw.githubusercontent.com/LluisV/Z-Anatomy/4ef7d59f4a2cc002f65ebd2bbb395ae4df3a5faf/Resources/Models/FBX/MuscularSystem100.fbx
node scripts/build_body.mjs
```

## Desktop app: install

Requires Python 3.10 or newer.

```bash
git clone https://github.com/Matteo404404/ai-pertrophy.git
cd ai-pertrophy
python -m venv .venv
source .venv/bin/activate
pip install -e ".[test]"
```

On Linux, `pip` installs the CUDA build of PyTorch, which is large. For a CPU-only setup, install PyTorch first with `pip install torch --index-url https://download.pytorch.org/whl/cpu`.

Optional extras:

- USDA food search: get a free key at https://fdc.nal.usda.gov/api-key-signup and either export `USDA_API_KEY` or put `USDA_API_KEY=your_key` in a `.env` file in the repo root. The `.env` file is gitignored.
- Ollama for the coach, the weekly debrief and the food fallback: install [Ollama](https://ollama.com) and run `ollama pull qwen3:1.7b`. The app starts `ollama serve` itself if Ollama is installed but not running, and works without it.

## Run

```bash
python main.py
```

The first start creates `data/users.db` with three demo users (Alex_Beginner, Sarah_Intermediate, Marcus_Advanced).

## Train the LSTM (optional)

No trained model is included. Without one, every forecast uses the Banister heuristic, and the prediction dialog says that no LSTM checkpoint was found.

```bash
python train_model.py --num_users 5000 --num_epochs 50
```

This generates synthetic users with `research_lab/generator`, trains the model (on CUDA if available, with early stopping) and writes:

- `ml_engine/data/training_data.csv` (reused on the next run unless you pass `--regenerate`)
- `ml_engine/data/normalization_stats.json`
- `ml_engine/models/strength_predictor.pt`
- best-epoch checkpoints in `research_lab/training/checkpoints/`

Each run overwrites the first three files. All of them are gitignored. The app needs both `strength_predictor.pt` and `normalization_stats.json` to use the LSTM. For a quick check that the pipeline works, use `--num_users 20 --num_epochs 1`.

## Tests

```bash
pytest
```

The suite covers the database and core logic, the Banister heuristic, a one-epoch training run with a checkpoint save and reload, and the fallback when no checkpoint is present. It needs no saved model and runs in a few seconds on CPU.

## Layout

```
main.py              GUI entry point
train_model.py       generates synthetic data and trains the LSTM
app/core/            assessment, user manager, tracking logic, USDA/Ollama food lookup
app/database/        SQLite schema, seeding and queries
app/gui/             PyQt6 windows, tabs and chart helpers
ml_engine/           code the app uses at runtime: LSTM definition, Banister heuristic,
                     preprocessing and the hybrid predictor that picks between them
research_lab/        training-only code: synthetic data generator, dataset, trainer
data/questions.json  assessment questions
tests/               pytest suite (also covers web/scripts)
web/                 web and Android app (React, Vite, Capacitor)
web/scripts/         exercise export, food table builder, body model builder, Tracked and NEVO importers, icon generator
docs/FOOD_SOURCES.md licences and terms of every food source
docs/ASSETS.md       licences of third-party assets and libraries (3D model, three.js)
```

## Limits

- The LSTM is trained only on synthetic data from `research_lab/generator`. It has not been evaluated on real training logs, and this repo reports no accuracy figures.
- The heuristic and the generator encode training-science assumptions (Banister model constants, recovery multipliers) that are not fitted to data.
- The Ollama model name `qwen3:1.7b` is hard-coded in `app/gui/learning.py`, `app/gui/analytics.py` and `app/core/nutrition_lookup.py`.
- The coach sends the whole knowledge base with each question; there is no retrieval step.
- This is a personal project, not medical or nutrition advice.