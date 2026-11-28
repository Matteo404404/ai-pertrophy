# AI_pertrophy

A PyQt6 desktop app for logging hypertrophy training, sleep and nutrition. It forecasts strength progress per exercise with a Banister fitness-fatigue heuristic and, once an exercise has 14 or more logged sessions and a trained checkpoint is present, an LSTM model.

Licensed under CC BY-NC 4.0 (see [LICENSE](LICENSE)).

## What it does

- Tracking of workouts, sleep, diet and supplements in a local SQLite database (18 tables, 76 seeded exercises with biomechanics notes, 8 workout templates).
- Per-exercise forecast: the Banister heuristic for new or sparse data, the LSTM when a checkpoint is available and there are at least 14 sessions. The LSTM has Bayesian output layers and is sampled several times to give an uncertainty range.
- Analytics page: SRA (fitness-fatigue) curve, estimated 1RM trend, tonnage, muscle readiness and stimulus-to-fatigue charts, plus an optional weekly debrief written by a local Ollama model.
- Learning page: a chat coach that sends your question and a built-in knowledge base to a local Ollama model (`qwen3:1.7b`).
- Food search through the USDA FoodData Central API, falling back to an Ollama estimate.
- A knowledge assessment with three tiers (30 questions in `data/questions.json`).

## Install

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
assets/style.qss     Qt stylesheet
tests/               pytest suite
```

## Limits

- The LSTM is trained only on synthetic data from `research_lab/generator`. It has not been evaluated on real training logs, and this repo reports no accuracy figures.
- The heuristic and the generator encode training-science assumptions (Banister model constants, recovery multipliers) that are not fitted to data.
- The Ollama model name `qwen3:1.7b` is hard-coded in `app/gui/learning.py`, `app/gui/analytics.py` and `app/core/nutrition_lookup.py`.
- The coach sends the whole knowledge base with each question; there is no retrieval step.
- This is a personal project, not medical or nutrition advice.
