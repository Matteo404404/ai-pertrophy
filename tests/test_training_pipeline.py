"""Tiny end-to-end check of the LSTM pipeline and the no-checkpoint fallback.

Trains for one epoch on a handful of synthetic users, so it needs no saved
checkpoint and runs on CPU in seconds.
"""
import json

import pandas as pd
import pytest
import torch

from research_lab.generator.enhanced_synthetic_generator import EnhancedSyntheticDataGenerator
from research_lab.training.dataset import create_dataloaders
from research_lab.training.trainer import StrengthPredictorTrainer
from ml_engine.models.pytorch_strength_predictor import create_model
from ml_engine.inference.predictor import StrengthPredictor, HORIZON_LABELS
from ml_engine.inference.hybrid_predictor import HybridPredictor
from ml_engine.inference.preprocessor import InferencePreprocessor


@pytest.fixture(scope="module")
def trained(tmp_path_factory):
    out = tmp_path_factory.mktemp("model")
    df = EnhancedSyntheticDataGenerator(num_users=20, days_history=90, seed=42).generate_dataset()
    train_loader, val_loader, dataset = create_dataloaders(df, batch_size=32)
    stats_path = out / "normalization_stats.json"
    stats_path.write_text(json.dumps(dataset.get_normalization_stats()))

    model = create_model(input_dim=35, hidden_dim=32, num_layers=1, num_heads=4, predict_horizons=4)
    trainer = StrengthPredictorTrainer(model, device=torch.device("cpu"), checkpoint_dir=str(out / "ckpt"))
    trainer.setup_optimizer(lr=1e-3)
    trainer.train(train_loader, val_loader, num_epochs=1)
    model_path = out / "strength_predictor.pt"
    trainer.save_final_model(str(model_path))
    return model_path, stats_path


def test_checkpoint_round_trip(trained):
    model_path, stats_path = trained
    predictor = StrengthPredictor(str(model_path), normalization_stats_path=str(stats_path))
    assert predictor.model is not None
    result = predictor.predict(torch.zeros(1, 14, 35), num_mc_samples=2)
    assert list(result) == HORIZON_LABELS
    assert result["horizon_1_session"]["weight"] >= 0


class _FakeDB:
    def __init__(self, sessions):
        self.sessions = sessions

    def get_user_workout_history_df(self, user_id, exercise_name):
        return pd.DataFrame({
            "date": pd.date_range("2026-01-01", periods=self.sessions, freq="2D"),
            "total_sets": [3] * self.sessions,
            "weight_kg": [80.0 + i * 0.5 for i in range(self.sessions)],
            "reps": [8] * self.sessions,
            "rir": [2] * self.sessions,
        })

    def get_user_ml_profile(self, user_id):
        return {"training_literacy_index": 0.5}


def test_preprocessor_fills_missing_values():
    df = pd.DataFrame({"weight_kg": [60.0] * 14, "reps": [8] * 14,
                       "rir": [float("nan")] * 14, "total_sets": [3] * 14})
    tensor = InferencePreprocessor().prepare_user_sequence(df, {"age": None})
    assert tensor.shape == (1, 14, 35)
    assert not tensor.isnan().any()


def test_no_checkpoint_falls_back_to_heuristic(tmp_path):
    hp = HybridPredictor(_FakeDB(20), model_path=str(tmp_path / "missing.pt"),
                         stats_path=str(tmp_path / "missing.json"))
    assert hp.lstm_model is None
    result = hp.predict(1, "Hack Squat")
    assert result["type"].startswith("Heuristic")
    assert "train_model.py" in result["reason"]


def test_unloadable_checkpoint_falls_back_to_heuristic(tmp_path):
    bad = tmp_path / "strength_predictor.pt"
    bad.write_bytes(b"not a checkpoint")
    stats = tmp_path / "normalization_stats.json"
    stats.write_text("{}")
    hp = HybridPredictor(_FakeDB(20), model_path=str(bad), stats_path=str(stats))
    assert hp.lstm_model is None
    assert hp.predict(1, "Hack Squat")["type"].startswith("Heuristic")


def test_lstm_used_with_enough_history(trained):
    model_path, stats_path = trained
    hp = HybridPredictor(_FakeDB(20), model_path=str(model_path), stats_path=str(stats_path))
    assert hp.predict(1, "Hack Squat")["type"].startswith("Deep Learning")
