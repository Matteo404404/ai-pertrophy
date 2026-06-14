import os
import sys
import pytest
from datetime import datetime

project_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if project_root not in sys.path:
    sys.path.insert(0, project_root)


@pytest.fixture(scope="module")
def db():
    from app.database.db_manager import DatabaseManager
    test_db_path = "data/test_verification.db"
    if os.path.exists(test_db_path):
        os.remove(test_db_path)
    _db = DatabaseManager(test_db_path)
    yield _db
    _db.close()
    if os.path.exists(test_db_path):
        os.remove(test_db_path)


@pytest.fixture(scope="module")
def alex(db):
    return db.get_user_by_username("Alex_Beginner")


class TestDatabaseManager:
    def test_demo_users(self, db):
        users = db.get_all_users()
        assert len(users) >= 3

    def test_create_user(self, db):
        uid = db.create_user("TestUser", "beginner", primary_goal="hypertrophy", weight_kg=80.0)
        assert uid > 0

    def test_tier_progress(self, db, alex):
        progress = db.get_user_tier_progress(alex['id'])
        assert progress['current_tier'] >= 0

    def test_diet_entry(self, db, alex):
        diet_id = db.save_diet_entry(
            user_id=alex['id'], entry_date=datetime.now().date(),
            protein_g=150.0, total_calories=2500, protein_per_kg=2.0,
            meals_count=4, hydration_liters=3.0, notes="Test"
        )
        assert diet_id > 0

    def test_sleep_entry(self, db, alex):
        sleep_id = db.save_sleep_entry(
            user_id=alex['id'], entry_date=datetime.now().date(),
            sleep_duration_hours=8.0, sleep_quality=7,
            time_to_fall_asleep_minutes=15, awakenings_count=1
        )
        assert sleep_id > 0


class TestAssessmentEngine:
    @pytest.fixture(autouse=True)
    def setup(self):
        from app.core.assessment_engine import AssessmentEngine
        self.engine = AssessmentEngine("data/questions.json")
        assert self.engine.get_total_question_count() > 0

    def test_start_assessment(self):
        info = self.engine.start_assessment(0)
        assert 'tier_level' in info
        assert 'total_questions' in info
        assert info['total_questions'] > 0

    def test_get_question(self):
        self.engine.start_assessment(0)
        q = self.engine.get_current_question()
        assert q is not None
        assert 'question' in q
        assert 'options' in q
        assert len(q['options']) >= 2

    def test_submit_correct(self):
        self.engine.start_assessment(0)
        q = self.engine.get_current_question()
        correct = next(o for o in q['options'] if o['correct'])
        result = self.engine.submit_answer(correct['text'])
        assert 'status' in result

    def test_no_repeats(self):
        self.engine.start_assessment(0)
        seen = set()
        n_questions = int(self.engine.current_assessment['passing_percentage'] * 10)
        for _ in range(min(10, n_questions)):
            q = self.engine.get_current_question()
            if not q:
                break
            assert q['id'] not in seen, f"Question {q['id']} repeated"
            seen.add(q['id'])
            correct = next(o for o in q['options'] if o['correct'])
            self.engine.submit_answer(correct['text'])


class TestUserManager:
    @pytest.fixture(autouse=True)
    def setup(self, db, alex):
        from app.core.user_manager import UserManager
        self.manager = UserManager(db)
        self.manager.set_current_user(alex['id'])

    def test_get_current_user(self):
        user = self.manager.get_current_user()
        assert user['username'] == 'Alex_Beginner'

    def test_calculate_stats(self, db, alex):
        stats = self.manager.calculate_user_stats(alex['id'])
        assert 'total_assessments' in stats
        assert 'current_tier' in stats

    def test_tier_access(self, db, alex):
        can1 = self.manager.can_access_tier(0)
        can2 = self.manager.can_access_tier(1)
        assert isinstance(can1, bool)

    def test_tier_status(self):
        status = self.manager.get_tier_status()
        assert 'tiers' in status
        assert len(status['tiers']) > 0

    def test_recommendations(self):
        recs = self.manager.get_personalized_recommendations()
        assert len(recs) > 0

    def test_dashboard(self):
        data = self.manager.get_dashboard_data()
        assert len(data) > 0


class TestTrackingSystem:
    @pytest.fixture(autouse=True)
    def setup(self, db):
        from app.core.tracking_system import TrackingSystem
        self.tracking = TrackingSystem(db)

    def test_diet_stats(self, db, alex):
        stats = self.tracking.calculate_diet_stats(alex['id'], days=7)
        assert 'entries_count' in stats
        assert 'avg_protein_g' in stats

    def test_diet_recommendations(self, db, alex):
        recs = self.tracking.get_diet_recommendations(alex['id'], user_weight_kg=75.0)
        assert len(recs) > 0

    def test_sleep_stats(self, db, alex):
        stats = self.tracking.calculate_sleep_stats(alex['id'], days=7)
        assert 'entries_count' in stats

    def test_training_stats(self, db, alex):
        stats = self.tracking.calculate_training_stats(alex['id'], days=7)
        assert 'entries_count' in stats


class TestIntegration:
    def test_full_workflow(self, db):
        from app.core.assessment_engine import AssessmentEngine
        from app.core.user_manager import UserManager

        uid = db.create_user("IntegrationTest", "intermediate", primary_goal="muscle_growth", weight_kg=70.0)
        assert uid > 0

        manager = UserManager(db)
        manager.set_current_user(uid)

        engine = AssessmentEngine("data/questions.json")
        info = engine.start_assessment(0)
        assert info['total_questions'] > 0

        for i in range(min(3, info['total_questions'])):
            q = engine.get_current_question()
            if not q:
                break
            correct = next(o for o in q['options'] if o['correct'])
            engine.submit_answer(correct['text'])

        diet_id = db.save_diet_entry(
            user_id=uid, entry_date=datetime.now().date(),
            protein_g=140.0, total_calories=2300, protein_per_kg=2.0
        )
        assert diet_id > 0

        sleep_id = db.save_sleep_entry(
            user_id=uid, entry_date=datetime.now().date(),
            sleep_duration_hours=7.5, sleep_quality=8
        )
        assert sleep_id > 0

        dashboard = manager.get_dashboard_data()
        assert len(dashboard) > 0

        recs = manager.get_personalized_recommendations()
        assert len(recs) > 0
