import os
import sys
import pytest
import numpy as np
import pandas as pd

project_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if project_root not in sys.path:
    sys.path.insert(0, project_root)

from ml_engine.models.simple_lifting_predictor import SimpleLiftingPredictor, LiftingForecast, format_simple_recommendation


@pytest.fixture(scope="module")
def sample_data():
    csv_path = "ml_engine/data/synthetic_hypertrophy_data.csv"
    if os.path.exists(csv_path):
        df = pd.read_csv(csv_path)
        df['date'] = pd.to_datetime(df['date'])
    else:
        dates = pd.date_range("2024-01-01", periods=90, freq='D')
        df = pd.DataFrame({
            'date': dates,
            'user_name': np.repeat(['Alex_Beginner', 'Sarah_Intermediate', 'Mike_Advanced'], 30),
            'total_sets': np.clip(np.random.normal(12, 3, 90), 0, None),
            'average_rpe': np.clip(np.random.normal(7.5, 1, 90), 1, 10),
            'sleep_quality_1_10': np.clip(np.random.normal(7, 1.5, 90), 1, 10),
            'sleep_duration_hours': np.clip(np.random.normal(7.5, 1, 90), 4, 11),
            'hrv_rmssd': np.clip(np.random.normal(45, 10, 90), 20, 80),
            'perceived_stress_1_10': np.clip(np.random.normal(5, 1.5, 90), 1, 10),
        })
    return df


class TestBasicFunctionality:
    def test_prediction_structure(self, sample_data):
        predictor = SimpleLiftingPredictor()
        user_data = sample_data[sample_data['user_name'] == 'Alex_Beginner'].copy()
        forecast = predictor.predict_lifting_gains(user_data)
        assert forecast.strength_gain_next_week in ['likely', 'possible', 'unlikely']
        assert 0 <= forecast.strength_confidence <= 100
        assert forecast.recommended_rest_seconds >= 120
        assert isinstance(forecast.main_reason, str)

    def test_insufficient_data(self, sample_data):
        predictor = SimpleLiftingPredictor()
        small_data = sample_data[sample_data['user_name'] == 'Alex_Beginner'].head(1)
        forecast = predictor.predict_lifting_gains(small_data)
        assert forecast.strength_gain_next_week == "possible"
        assert forecast.warning is not None


class TestPredictionLogic:
    def test_high_recovery(self):
        predictor = SimpleLiftingPredictor()
        good = pd.DataFrame({
            'total_sets': [12, 14, 13, 15, 16, 14, 0, 13, 15, 17, 16, 14, 18, 0],
            'average_rpe': [7.0, 7.2, 6.8, 7.5, 7.3, 7.1, 0, 6.9, 7.4, 7.6, 7.2, 7.0, 7.8, 0],
            'sleep_quality_1_10': [8, 9, 8, 8, 7, 9, 9, 8, 8, 7, 8, 9, 8, 9],
            'sleep_duration_hours': [8.2, 8.5, 8.0, 7.8, 8.1, 8.4, 9.0, 8.3, 8.0, 7.9, 8.2, 8.6, 8.1, 8.8],
            'hrv_rmssd': [52, 48, 50, 47, 49, 51, 55, 48, 50, 46, 49, 52, 48, 54],
            'perceived_stress_1_10': [3, 2, 4, 3, 2, 3, 2, 3, 4, 3, 2, 3, 4, 2]
        })
        forecast = predictor.predict_lifting_gains(good)
        assert forecast.strength_gain_next_week in ['likely', 'possible', 'unlikely']

    def test_poor_recovery(self):
        predictor = SimpleLiftingPredictor()
        poor = pd.DataFrame({
            'total_sets': [12, 14, 13, 15, 16, 14, 0, 13, 15, 17, 16, 14, 18, 0],
            'average_rpe': [8.5, 8.8, 8.2, 8.9, 8.6, 8.4, 0, 8.7, 8.9, 9.0, 8.8, 8.5, 9.2, 0],
            'sleep_quality_1_10': [4, 3, 5, 4, 3, 4, 5, 3, 4, 3, 4, 5, 3, 4],
            'sleep_duration_hours': [5.5, 5.8, 5.2, 5.9, 5.6, 5.4, 6.0, 5.7, 5.3, 5.8, 5.5, 5.9, 5.4, 5.7],
            'hrv_rmssd': [32, 28, 35, 31, 29, 33, 36, 30, 28, 32, 31, 34, 29, 33],
            'perceived_stress_1_10': [8, 9, 7, 8, 9, 8, 7, 8, 9, 8, 7, 8, 9, 7]
        })
        forecast = predictor.predict_lifting_gains(poor)
        assert forecast.recommended_rest_seconds >= 180
        assert forecast.warning is not None


class TestAllUsers:
    def test_all_users_predict(self, sample_data):
        predictor = SimpleLiftingPredictor()
        for user in sample_data['user_name'].unique():
            ud = sample_data[sample_data['user_name'] == user].copy()
            f = predictor.predict_lifting_gains(ud)
            assert f.strength_gain_next_week in ['likely', 'possible', 'unlikely']
            assert 0 <= f.strength_confidence <= 100
            assert f.recommended_rest_seconds >= 120


class TestFormatting:
    def test_format_output(self, sample_data):
        predictor = SimpleLiftingPredictor()
        ud = sample_data[sample_data['user_name'] == 'Alex_Beginner'].copy()
        forecast = predictor.predict_lifting_gains(ud)
        formatted = format_simple_recommendation(forecast)
        assert "STRENGTH GAINS" in formatted
        assert "RIR:" in formatted
        assert "Rest:" in formatted
        assert "Why:" in formatted


class TestEdgeCases:
    def test_empty_dataframe(self):
        predictor = SimpleLiftingPredictor()
        f = predictor.predict_lifting_gains(pd.DataFrame())
        assert f.strength_gain_next_week == "possible"
        assert f.warning is not None

    def test_missing_columns(self):
        predictor = SimpleLiftingPredictor()
        f = predictor.predict_lifting_gains(pd.DataFrame({'total_sets': [12, 14]}))
        assert f is not None

    def test_extreme_values(self):
        predictor = SimpleLiftingPredictor()
        extreme = pd.DataFrame({
            'total_sets': [0, 0, 0, 50, 45, 40, 0, 35, 30, 25, 0, 0, 0, 0],
            'average_rpe': [10, 10, 10, 1, 2, 3, 0, 4, 5, 6, 10, 10, 10, 0],
            'sleep_quality_1_10': [1, 1, 2, 10, 10, 9, 10, 8, 7, 6, 1, 1, 2, 1],
            'sleep_duration_hours': [3, 3, 4, 12, 11, 10, 11, 9, 8, 7, 3, 4, 3, 4],
            'hrv_rmssd': [15, 18, 20, 80, 75, 70, 75, 65, 60, 55, 15, 18, 20, 22],
            'perceived_stress_1_10': [10, 10, 9, 1, 1, 2, 1, 3, 4, 5, 10, 9, 10, 9]
        })
        f = predictor.predict_lifting_gains(extreme)
        assert f is not None
