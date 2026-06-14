import os
import sys
import pytest
import numpy as np
import pandas as pd

project_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if project_root not in sys.path:
    sys.path.insert(0, project_root)

from ml_engine.data.tdee_calculator import TDEECalculator, ActivityLevel, EquationType, calculate_maintenance_calories
from ml_engine.data.data_generator import AdvancedDataGenerator, ExperienceLevel


class TestTDEECalculator:
    @pytest.fixture(autouse=True)
    def setup(self):
        self.calc = TDEECalculator()

    def test_bmr_mifflin_male(self):
        bmr, _ = self.calc.calculate_bmr(80, 180, 25, "male", EquationType.MIFFLIN_ST_JEOR)
        expected = 10*80 + 6.25*180 - 5*25 + 5
        assert abs(bmr - expected) < 1

    def test_bmr_katch_mcardle(self):
        bmr, _ = self.calc.calculate_bmr(80, 180, 25, "male", 15.0, EquationType.KATCH_MCARDLE)
        expected = 370 + 21.6 * (80 * 0.85)
        assert abs(bmr - expected) < 1

    def test_bmr_female(self):
        bmr, _ = self.calc.calculate_bmr(80, 180, 25, "female")
        expected = 10*80 + 6.25*180 - 5*25 - 161
        assert abs(bmr - expected) < 1

    def test_full_tdee_calculation(self):
        result = self.calc.calculate_tdee(
            weight_kg=80, height_cm=180, age_years=25, sex="male",
            activity_level=ActivityLevel.MODERATELY_ACTIVE,
            training_sessions_per_week=4, cardio_minutes_per_week=120,
            protein_percent=25
        )
        assert 2000 < result.tdee < 4000
        assert result.bmr > 1500
        assert result.neat > 200
        assert result.eat > 50
        assert result.tef > 150

    def test_metabolic_adaptation(self):
        factor = self.calc.calculate_adaptive_factor(75, 80, 1800, 2500, 6)
        assert 0.75 < factor < 1.0

    def test_convenience_function(self):
        maint = calculate_maintenance_calories(70, 165, 28, "female", "moderately_active")
        assert 1500 < maint < 2800


class TestDataGenerator:
    @pytest.fixture(autouse=True)
    def setup(self):
        self.generator = AdvancedDataGenerator()

    def test_user_profiles(self):
        users = self.generator.users
        assert len(users) == 3
        levels = {u.experience_level for u in users}
        assert levels == {ExperienceLevel.BEGINNER, ExperienceLevel.INTERMEDIATE, ExperienceLevel.ADVANCED}

    def test_gain_rates_in_range(self):
        for user in self.generator.users:
            rate = user.baseline_gain_rate_kg_week
            if user.experience_level == ExperienceLevel.BEGINNER:
                assert 0.1 <= rate <= 0.4
            elif user.experience_level == ExperienceLevel.INTERMEDIATE:
                assert 0.02 <= rate <= 0.2
            else:
                assert 0.02 <= rate <= 0.1

    def test_generate_user_data(self):
        df = self.generator.generate_user_data(self.generator.users[0], days=30)
        assert len(df) == 30
        assert len(df.columns) > 50
        for col in ['date', 'weight_kg', 'calories', 'protein_g', 'total_sets', 'sleep_duration_hours', 'muscle_gain_kg_per_week']:
            assert col in df.columns
        assert df['weight_kg'].between(60, 120).all()
        assert df['calories'].between(1200, 4500).all()
        assert df['protein_g'].between(80, 300).all()
        assert df['sleep_duration_hours'].between(4, 11).all()
        assert df['total_sets'].between(0, 35).all()

    def test_training_phases(self):
        df = self.generator.generate_user_data(self.generator.users[1], days=90)
        phases = df['phase'].value_counts()
        assert 'deload' not in phases.index
        building_pct = phases.get('building', 0) / len(df) * 100
        assert building_pct > 60

    def test_generate_all_users(self):
        df = self.generator.generate_all_users_data(days=60)
        assert len(df) == 60 * 3
        assert df['user_name'].nunique() == 3
        assert all(df['user_name'].value_counts() == 60)


class TestMuscleGainRealism:
    @pytest.fixture(autouse=True)
    def setup(self):
        self.generator = AdvancedDataGenerator()
        self.df = self.generator.generate_all_users_data(days=60)

    def test_beginner_gain_rate(self):
        bg = self.df[self.df['user_name'].str.contains('Beginner')]['muscle_gain_kg_per_week'].mean()
        assert 0.08 <= bg <= 0.35

    def test_intermediate_gain_rate(self):
        ig = self.df[self.df['user_name'].str.contains('Intermediate')]['muscle_gain_kg_per_week'].mean()
        assert 0.01 <= ig <= 0.12

    def test_advanced_gain_rate(self):
        ag = self.df[self.df['user_name'].str.contains('Advanced')]['muscle_gain_kg_per_week'].mean()
        assert 0.005 <= ag <= 0.08


class TestTrainingRealism:
    @pytest.fixture(autouse=True)
    def setup(self):
        np.random.seed(42)
        self.generator = AdvancedDataGenerator()
        self.df = self.generator.generate_all_users_data(days=60)

    def test_volume(self):
        train = self.df[self.df['is_training_day']]
        mean_vol = train['total_sets'].mean()
        assert 4 <= mean_vol <= 20
        assert train['total_sets'].min() >= 0
        assert train['total_sets'].max() <= 35

    def test_rpe(self):
        train = self.df[self.df['is_training_day']]
        rpe_mean = train['average_rpe'].mean()
        assert 6 <= rpe_mean <= 9
        assert train['average_rpe'].min() >= 1
        assert train['average_rpe'].max() <= 10

    def test_frequency(self):
        freq = self.df.groupby('user_name')['is_training_day'].mean() * 7
        assert freq.between(1.9, 6).all()
