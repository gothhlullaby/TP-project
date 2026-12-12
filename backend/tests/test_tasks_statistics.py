import pytest

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base, get_db
from app.main import app
from app.models import Alarm, TaskChallenge
from app.routers.tasks import normalize_grammar


TEST_DATABASE_URL = "sqlite://"

test_engine = create_engine(
    TEST_DATABASE_URL,
    connect_args={"check_same_thread": False},
    poolclass=StaticPool
)

TestingSessionLocal = sessionmaker(
    autocommit=False,
    autoflush=False,
    bind=test_engine
)


@pytest.fixture
def client():
    Base.metadata.create_all(bind=test_engine)

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db

    with TestClient(app) as test_client:
        yield test_client

    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=test_engine)


def register_and_get_headers(client, email):
    client.post(
        "/auth/register",
        json={
            "email": email,
            "password": "password123"
        }
    )

    response = client.post(
        "/auth/login",
        json={
            "email": email,
            "password": "password123"
        }
    )

    token = response.json()["access_token"]

    return {
        "Authorization": f"Bearer {token}"
    }


def create_alarm(client, headers, task, level="средняя"):
    return client.post(
        "/alarms",
        json={
            "time": "07:30",
            "days": [0, 1, 2, 3, 4],
            "task": task,
            "level": level,
            "melody": "Утренний свет",
            "volume": 70,
            "enabled": True
        },
        headers=headers
    )


def get_expected_answer(challenge_id):
    db = TestingSessionLocal()
    try:
        challenge = db.query(TaskChallenge).filter(
            TaskChallenge.id == challenge_id
        ).first()

        return challenge.expected_answer
    finally:
        db.close()


def test_math_task_and_correct_answer(client):
    headers = register_and_get_headers(
        client,
        "math@example.com"
    )

    alarm_response = create_alarm(
        client,
        headers,
        "Математика"
    )

    assert alarm_response.status_code == 201

    alarm_id = alarm_response.json()["id"]

    task_response = client.get(
        f"/tasks/math?alarm_id={alarm_id}",
        headers=headers
    )

    assert task_response.status_code == 200

    task = task_response.json()

    assert task["id"] is not None
    assert task["question"]
    assert "expected_answer" not in task

    expected_answer = get_expected_answer(task["id"])

    check_response = client.post(
        "/tasks/math/check",
        json={
            "challenge_id": task["id"],
            "answer": expected_answer,
            "response_time_seconds": 10
        },
        headers=headers
    )

    assert check_response.status_code == 200
    assert check_response.json()["is_correct"] is True


def test_math_task_with_wrong_answer(client):
    headers = register_and_get_headers(
        client,
        "wrong-math@example.com"
    )

    alarm_response = create_alarm(
        client,
        headers,
        "Математика"
    )

    alarm_id = alarm_response.json()["id"]

    task_response = client.get(
        f"/tasks/math?alarm_id={alarm_id}",
        headers=headers
    )

    challenge_id = task_response.json()["id"]

    check_response = client.post(
        "/tasks/math/check",
        json={
            "challenge_id": challenge_id,
            "answer": "wrong",
            "response_time_seconds": 8
        },
        headers=headers
    )

    assert check_response.status_code == 200
    assert check_response.json()["is_correct"] is False


def test_phrase_task_and_correct_answer(client):
    headers = register_and_get_headers(
        client,
        "phrase@example.com"
    )

    alarm_response = create_alarm(
        client,
        headers,
        "Ввод фразы"
    )

    assert alarm_response.status_code == 201

    alarm_id = alarm_response.json()["id"]

    task_response = client.get(
        f"/tasks/phrase?alarm_id={alarm_id}",
        headers=headers
    )

    assert task_response.status_code == 200

    task = task_response.json()

    assert task["id"] is not None
    assert task["question"]
    assert "expected_answer" not in task

    expected_answer = get_expected_answer(task["id"])

    check_response = client.post(
        "/tasks/phrase/check",
        json={
            "challenge_id": task["id"],
            "answer": expected_answer,
            "response_time_seconds": 5
        },
        headers=headers
    )

    assert check_response.status_code == 200
    assert check_response.json()["is_correct"] is True


def test_grammar_wrong_answer_returns_correct_answer(client):
    headers = register_and_get_headers(
        client,
        "grammar-wrong@example.com"
    )

    alarm_response = create_alarm(
        client,
        headers,
        "Ввод фразы",
        level="сложная"
    )

    alarm_id = alarm_response.json()["id"]

    task = client.get(
        f"/tasks/phrase?alarm_id={alarm_id}",
        headers=headers
    ).json()

    expected_answer = get_expected_answer(task["id"])

    assert "Запомните фразу" not in task["question"]
    assert task["question"] != expected_answer

    check_response = client.post(
        "/tasks/phrase/check",
        json={
            "challenge_id": task["id"],
            "answer": "совсем неправильно",
            "response_time_seconds": 4
        },
        headers=headers
    )

    assert check_response.status_code == 200

    data = check_response.json()

    assert data["is_correct"] is False
    assert data["correct_answer"] == expected_answer
    assert expected_answer in data["message"]


@pytest.mark.parametrize(
    "level,email",
    [
        ("лёгкая", "grammar-easy@example.com"),
        ("средняя", "grammar-medium@example.com"),
        ("сложная", "grammar-hard@example.com"),
    ]
)
def test_grammar_levels_use_short_sentences(client, level, email):
    headers = register_and_get_headers(client, email)

    alarm_response = create_alarm(
        client,
        headers,
        "Ввод фразы",
        level=level
    )

    alarm_id = alarm_response.json()["id"]

    task = client.get(
        f"/tasks/phrase?alarm_id={alarm_id}",
        headers=headers
    ).json()

    assert task["level"] == level
    assert task["question"]
    assert task["question"].endswith(".")
    assert len(task["question"].split()) <= 12


@pytest.mark.parametrize(
    "level,email",
    [
        ("лёгкая", "math-easy@example.com"),
        ("средняя", "math-medium@example.com"),
        ("сложная", "math-hard@example.com"),
    ]
)
def test_math_levels_accept_correct_answer(client, level, email):
    headers = register_and_get_headers(client, email)

    alarm_response = create_alarm(
        client,
        headers,
        "Математика",
        level=level
    )

    alarm_id = alarm_response.json()["id"]

    task = client.get(
        f"/tasks/math?alarm_id={alarm_id}",
        headers=headers
    ).json()

    expected_answer = get_expected_answer(task["id"])

    check_response = client.post(
        "/tasks/math/check",
        json={
            "challenge_id": task["id"],
            "answer": expected_answer,
            "response_time_seconds": 5
        },
        headers=headers
    )

    assert task["level"] == level
    assert check_response.status_code == 200
    assert check_response.json()["is_correct"] is True


def test_grammar_normalization_ignores_case_yo_and_final_dot():
    assert (
        normalize_grammar("Он пошёл в школу.")
        == normalize_grammar("он пошел в школу")
    )


def test_task_challenge_cannot_be_used_twice(client):
    headers = register_and_get_headers(
        client,
        "twice@example.com"
    )

    alarm_response = create_alarm(
        client,
        headers,
        "Математика"
    )

    alarm_id = alarm_response.json()["id"]

    task_response = client.get(
        f"/tasks/math?alarm_id={alarm_id}",
        headers=headers
    )

    challenge_id = task_response.json()["id"]
    expected_answer = get_expected_answer(challenge_id)

    payload = {
        "challenge_id": challenge_id,
        "answer": expected_answer,
        "response_time_seconds": 5
    }

    first_response = client.post(
        "/tasks/math/check",
        json=payload,
        headers=headers
    )

    second_response = client.post(
        "/tasks/math/check",
        json=payload,
        headers=headers
    )

    assert first_response.status_code == 200
    assert second_response.status_code == 400


def test_user_cannot_check_another_users_task(client):
    first_user_headers = register_and_get_headers(
        client,
        "first-task@example.com"
    )

    second_user_headers = register_and_get_headers(
        client,
        "second-task@example.com"
    )

    alarm_response = create_alarm(
        client,
        first_user_headers,
        "Математика"
    )

    alarm_id = alarm_response.json()["id"]

    task_response = client.get(
        f"/tasks/math?alarm_id={alarm_id}",
        headers=first_user_headers
    )

    challenge_id = task_response.json()["id"]

    response = client.post(
        "/tasks/math/check",
        json={
            "challenge_id": challenge_id,
            "answer": "10",
            "response_time_seconds": 5
        },
        headers=second_user_headers
    )

    assert response.status_code == 404


def test_statistics_and_history(client):
    headers = register_and_get_headers(
        client,
        "statistics@example.com"
    )

    math_alarm = create_alarm(
        client,
        headers,
        "Математика"
    )

    math_alarm_id = math_alarm.json()["id"]

    math_task = client.get(
        f"/tasks/math?alarm_id={math_alarm_id}",
        headers=headers
    ).json()

    math_answer = get_expected_answer(math_task["id"])

    client.post(
        "/tasks/math/check",
        json={
            "challenge_id": math_task["id"],
            "answer": math_answer,
            "response_time_seconds": 10
        },
        headers=headers
    )

    phrase_alarm = create_alarm(
        client,
        headers,
        "Ввод фразы"
    )

    phrase_alarm_id = phrase_alarm.json()["id"]

    phrase_task = client.get(
        f"/tasks/phrase?alarm_id={phrase_alarm_id}",
        headers=headers
    ).json()

    client.post(
        "/tasks/phrase/check",
        json={
            "challenge_id": phrase_task["id"],
            "answer": "неверная фраза",
            "response_time_seconds": 5
        },
        headers=headers
    )

    statistics_response = client.get(
        "/statistics",
        headers=headers
    )

    assert statistics_response.status_code == 200

    statistics = statistics_response.json()

    assert statistics["total_tasks"] == 2
    assert statistics["correct_tasks"] == 1
    assert statistics["incorrect_tasks"] == 1
    assert statistics["accuracy_percent"] == 50.0
    assert statistics["average_response_time_seconds"] == 7.5

    history_response = client.get(
        "/statistics/history",
        headers=headers
    )

    assert history_response.status_code == 200

    history = history_response.json()

    assert history["total"] == 2
    assert len(history["results"]) == 2


def test_statistics_without_token(client):
    response = client.get("/statistics")

    assert response.status_code == 401


def test_tasks_without_token(client):
    response = client.get("/tasks/math?alarm_id=1")

    assert response.status_code == 401


# Для Насти: список заданий возвращает только задания текущего пользователя.
def test_task_list_returns_current_user_challenges(client):
    headers = register_and_get_headers(
        client,
        "task-list@example.com"
    )

    alarm = create_alarm(
        client,
        headers,
        "Математика"
    )

    alarm_id = alarm.json()["id"]

    first_task = client.get(
        f"/tasks/math?alarm_id={alarm_id}",
        headers=headers
    ).json()

    expected_answer = get_expected_answer(first_task["id"])

    client.post(
        "/tasks/math/check",
        json={
            "challenge_id": first_task["id"],
            "answer": expected_answer,
            "response_time_seconds": 3
        },
        headers=headers
    )

    second_task = client.get(
        f"/tasks/math?alarm_id={alarm_id}",
        headers=headers
    ).json()

    response = client.get(
        "/tasks",
        headers=headers
    )

    assert response.status_code == 200

    data = response.json()

    assert data["total"] == 2
    assert len(data["tasks"]) == 2
    assert data["tasks"][0]["id"] == second_task["id"]
    assert data["tasks"][1]["id"] == first_task["id"]
    assert data["tasks"][0]["alarm_id"] == alarm_id
    assert data["tasks"][0]["is_completed"] is False
    assert data["tasks"][1]["is_completed"] is True
    assert "expected_answer" not in data["tasks"][0]

    incomplete_response = client.get(
        f"/tasks?alarm_id={alarm_id}&is_completed=false",
        headers=headers
    )

    assert incomplete_response.status_code == 200
    assert incomplete_response.json()["total"] == 1
    assert (
        incomplete_response.json()["tasks"][0]["id"]
        == second_task["id"]
    )


# Для Насти: список заданий изолирован между пользователями.
def test_task_list_is_isolated_between_users(client):
    first_headers = register_and_get_headers(
        client,
        "task-list-first@example.com"
    )
    second_headers = register_and_get_headers(
        client,
        "task-list-second@example.com"
    )

    alarm = create_alarm(
        client,
        first_headers,
        "Математика"
    )

    alarm_id = alarm.json()["id"]

    client.get(
        f"/tasks/math?alarm_id={alarm_id}",
        headers=first_headers
    )

    response = client.get(
        "/tasks",
        headers=second_headers
    )

    assert response.status_code == 200
    assert response.json()["total"] == 0
    assert response.json()["tasks"] == []


# Для Насти: список заданий требует авторизацию.
def test_task_list_without_token(client):
    response = client.get("/tasks")

    assert response.status_code == 401


# Для Насти: читаем флаг enabled будильника для проверки отключения после задания.
def _get_alarm_enabled(alarm_id):
    db = TestingSessionLocal()
    try:
        alarm = db.query(Alarm).filter(Alarm.id == alarm_id).first()
        return alarm.enabled
    finally:
        db.close()


# Для Насти: после верного ответа будильник отключается.
def test_correct_answer_disables_alarm(client):
    headers = register_and_get_headers(client, "disable-alarm@example.com")

    alarm_response = create_alarm(client, headers, "Математика")
    alarm_id = alarm_response.json()["id"]

    assert _get_alarm_enabled(alarm_id) is True

    task = client.get(
        f"/tasks/math?alarm_id={alarm_id}",
        headers=headers
    ).json()

    expected_answer = get_expected_answer(task["id"])

    check_response = client.post(
        "/tasks/math/check",
        json={
            "challenge_id": task["id"],
            "answer": expected_answer,
            "response_time_seconds": 5
        },
        headers=headers
    )

    assert check_response.status_code == 200
    assert check_response.json()["is_correct"] is True
    assert _get_alarm_enabled(alarm_id) is False


# Для Насти: при ошибочном ответе будильник не отключается.
def test_incorrect_answer_does_not_disable_alarm(client):
    headers = register_and_get_headers(client, "keep-alarm@example.com")

    alarm_response = create_alarm(client, headers, "Математика")
    alarm_id = alarm_response.json()["id"]

    task = client.get(
        f"/tasks/math?alarm_id={alarm_id}",
        headers=headers
    ).json()

    check_response = client.post(
        "/tasks/math/check",
        json={
            "challenge_id": task["id"],
            "answer": "wrong",
            "response_time_seconds": 5
        },
        headers=headers
    )

    assert check_response.status_code == 200
    assert check_response.json()["is_correct"] is False
    assert _get_alarm_enabled(alarm_id) is True


# Для Насти: при ошибке в математике возвращаем правильный ответ.
def test_math_wrong_answer_returns_correct_answer(client):
    headers = register_and_get_headers(client, "math-correct@example.com")

    alarm_response = create_alarm(client, headers, "Математика")
    alarm_id = alarm_response.json()["id"]

    task = client.get(
        f"/tasks/math?alarm_id={alarm_id}",
        headers=headers
    ).json()

    expected_answer = get_expected_answer(task["id"])

    check_response = client.post(
        "/tasks/math/check",
        json={
            "challenge_id": task["id"],
            "answer": "wrong",
            "response_time_seconds": 4
        },
        headers=headers
    )

    assert check_response.status_code == 200

    data = check_response.json()

    assert data["is_correct"] is False
    assert data["correct_answer"] == expected_answer


# Для Насти: срабатывание по времени создаёт активное occurrence.
def test_trigger_alarm_creates_active_occurrence(client):
    headers = register_and_get_headers(client, "trigger@example.com")

    alarm_id = create_alarm(client, headers, "Математика").json()["id"]
    scheduled_for = "2026-12-01T07:30:00"

    response = client.post(
        f"/alarms/{alarm_id}/trigger",
        params={"scheduled_for": scheduled_for},
        headers=headers
    )

    assert response.status_code == 200

    data = response.json()

    assert data["alarm_id"] == alarm_id
    assert data["status"] == "ringing"

    active = client.get(
        "/alarms/active-occurrence",
        headers=headers
    )

    assert active.status_code == 200
    assert active.json()["alarm_id"] == alarm_id
    assert active.json()["scheduled_for"] == "2026-12-01T07:30:00"


# Для Насти: повторный trigger того же времени не создаёт дубль.
def test_trigger_alarm_is_idempotent(client):
    headers = register_and_get_headers(client, "trigger-once@example.com")

    alarm_id = create_alarm(client, headers, "Математика").json()["id"]
    scheduled_for = "2026-12-01T07:30:00"

    first = client.post(
        f"/alarms/{alarm_id}/trigger",
        params={"scheduled_for": scheduled_for},
        headers=headers
    )

    second = client.post(
        f"/alarms/{alarm_id}/trigger",
        params={"scheduled_for": scheduled_for},
        headers=headers
    )

    assert first.status_code == 200
    assert second.status_code == 200
    assert first.json()["id"] == second.json()["id"]


# Для Насти: выключенный будильник нельзя запустить.
def test_trigger_disabled_alarm_returns_400(client):
    headers = register_and_get_headers(client, "trigger-disabled@example.com")

    alarm_id = create_alarm(client, headers, "Математика").json()["id"]

    client.patch(
        f"/alarms/{alarm_id}/toggle",
        headers=headers
    )

    response = client.post(
        f"/alarms/{alarm_id}/trigger",
        params={"scheduled_for": "2026-12-01T07:30:00"},
        headers=headers
    )

    assert response.status_code == 400
    assert response.json()["detail"] == "Alarm is disabled"


# Для Насти: обязательность задания — будильник замолкает только
# после верного ответа, occurrence закрывается.
def test_correct_answer_completes_active_occurrence(client):
    headers = register_and_get_headers(client, "trigger-solve@example.com")

    alarm_id = create_alarm(client, headers, "Математика").json()["id"]

    client.post(
        f"/alarms/{alarm_id}/trigger",
        params={"scheduled_for": "2026-12-01T07:30:00"},
        headers=headers
    )

    task = client.get(
        f"/tasks/math?alarm_id={alarm_id}",
        headers=headers
    ).json()

    expected_answer = get_expected_answer(task["id"])

    check_response = client.post(
        "/tasks/math/check",
        json={
            "challenge_id": task["id"],
            "answer": expected_answer,
            "response_time_seconds": 3
        },
        headers=headers
    )

    assert check_response.status_code == 200
    assert check_response.json()["is_correct"] is True

    active = client.get(
        "/alarms/active-occurrence",
        headers=headers
    )

    assert active.status_code == 200
    assert active.json() is None
    assert _get_alarm_enabled(alarm_id) is False


# Для Насти: пока будильник звонит, его нельзя изменить или удалить.
def test_ringing_alarm_cannot_be_modified(client):
    headers = register_and_get_headers(client, "trigger-lock@example.com")

    alarm_id = create_alarm(client, headers, "Математика").json()["id"]

    client.post(
        f"/alarms/{alarm_id}/trigger",
        params={"scheduled_for": "2026-12-01T07:30:00"},
        headers=headers
    )

    update_response = client.put(
        f"/alarms/{alarm_id}",
        json={
            "time": "08:00",
            "days": [0, 1, 2, 3, 4],
            "task": "Математика",
            "level": "средняя",
            "melody": "Утренний свет",
            "volume": 70,
            "enabled": True
        },
        headers=headers
    )

    toggle_response = client.patch(
        f"/alarms/{alarm_id}/toggle",
        headers=headers
    )

    delete_response = client.delete(
        f"/alarms/{alarm_id}",
        headers=headers
    )

    assert update_response.status_code == 409
    assert toggle_response.status_code == 409
    assert delete_response.status_code == 409


# Для Насти: чужой будильник по времени не запускается.
def test_trigger_another_users_alarm_returns_404(client):
    owner_headers = register_and_get_headers(
        client,
        "trigger-owner@example.com"
    )
    other_headers = register_and_get_headers(
        client,
        "trigger-other@example.com"
    )

    alarm_id = create_alarm(
        client,
        owner_headers,
        "Математика"
    ).json()["id"]

    response = client.post(
        f"/alarms/{alarm_id}/trigger",
        params={"scheduled_for": "2026-12-01T07:30:00"},
        headers=other_headers
    )

    assert response.status_code == 404


# Для Насти: активное срабатывание и trigger требуют авторизации.
def test_trigger_and_active_occurrence_require_token(client):
    create_response = client.post(
        "/alarms/1/trigger",
        params={"scheduled_for": "2026-12-01T07:30:00"}
    )

    active_response = client.get("/alarms/active-occurrence")

    assert create_response.status_code == 401
    assert active_response.status_code == 401
