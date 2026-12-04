from datetime import datetime
from types import SimpleNamespace

import pytest

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base, get_db
from app.main import app
from app.wake_schedule import build_wakeup_schedule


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
    response = client.post(
        "/auth/register",
        json={
            "email": email,
            "password": "password123"
        }
    )

    assert response.status_code == 201

    login_response = client.post(
        "/auth/login",
        json={
            "email": email,
            "password": "password123"
        }
    )

    assert login_response.status_code == 200

    token = login_response.json()["access_token"]

    return {
        "Authorization": f"Bearer {token}"
    }


def alarm_payload(time_value="07:30", days=None, enabled=True):
    return {
        "time": time_value,
        "days": [0, 1, 2, 3, 4, 5, 6] if days is None else days,
        "task": "Математика",
        "level": "средняя",
        "melody": "Утренний свет",
        "volume": 70,
        "enabled": enabled
    }


def make_alarm(
    alarm_id,
    time_value,
    days,
    enabled=True,
    task="Математика"
):
    return SimpleNamespace(
        id=alarm_id,
        time=time_value,
        days=days,
        enabled=enabled,
        task=task,
        level="средняя",
        melody="Утренний свет",
        volume=70
    )


def test_schedule_requires_authentication(client):
    response = client.get("/schedule")

    assert response.status_code == 401


def test_schedule_is_empty_without_alarms(client):
    headers = register_and_get_headers(
        client,
        "user@example.com"
    )

    response = client.get("/schedule", headers=headers)

    assert response.status_code == 200

    data = response.json()

    assert data["items"] == []
    assert data["summary"]["total"] == 0
    assert data["summary"]["next_wakeup"] is None
    assert data["summary"]["days_with_wakeups"] == 0
    assert len(data["summary"]["by_day"]) == 7


def test_schedule_contains_only_own_enabled_alarms(client):
    headers = register_and_get_headers(
        client,
        "user@example.com"
    )

    other_headers = register_and_get_headers(
        client,
        "other@example.com"
    )

    enabled_alarm = client.post(
        "/alarms",
        json=alarm_payload("06:30"),
        headers=headers
    )

    disabled_alarm = client.post(
        "/alarms",
        json=alarm_payload("05:00", enabled=False),
        headers=headers
    )

    client.post(
        "/alarms",
        json=alarm_payload("04:00"),
        headers=other_headers
    )

    assert enabled_alarm.status_code == 201
    assert disabled_alarm.status_code == 201

    enabled_id = enabled_alarm.json()["id"]
    disabled_id = disabled_alarm.json()["id"]

    response = client.get(
        "/schedule?days=7&utc_offset_minutes=0",
        headers=headers
    )

    assert response.status_code == 200

    data = response.json()
    alarm_ids = {item["alarm_id"] for item in data["items"]}

    assert alarm_ids == {enabled_id}
    assert disabled_id not in alarm_ids
    assert 6 <= data["summary"]["total"] <= 7
    assert data["summary"]["active_alarms"] == 1
    assert data["summary"]["next_wakeup"] is not None
    assert len(data["summary"]["by_day"]) == 7
    assert (
        sum(day["count"] for day in data["summary"]["by_day"])
        == data["summary"]["total"]
    )


def test_schedule_includes_one_time_alarm_once(client):
    headers = register_and_get_headers(
        client,
        "user@example.com"
    )

    response = client.post(
        "/alarms",
        json=alarm_payload("23:59", days=[]),
        headers=headers
    )

    assert response.status_code == 201

    schedule_response = client.get(
        "/schedule?days=7",
        headers=headers
    )

    assert schedule_response.status_code == 200

    data = schedule_response.json()

    assert data["summary"]["total"] == 1
    assert len(data["items"]) == 1
    assert data["items"][0]["days"] == []


@pytest.mark.parametrize(
    "query",
    [
        "days=0",
        "days=15",
        "utc_offset_minutes=-900",
        "utc_offset_minutes=900",
    ]
)
def test_schedule_validates_query_parameters(client, query):
    headers = register_and_get_headers(
        client,
        "user@example.com"
    )

    response = client.get(
        f"/schedule?{query}",
        headers=headers
    )

    assert response.status_code == 422


def test_build_schedule_skips_past_time_and_disabled_alarms():
    now = datetime(2026, 12, 7, 6, 0)

    alarms = [
        make_alarm(1, "07:00", [0]),
        make_alarm(2, "05:00", [0]),
        make_alarm(3, "08:00", [0], enabled=False),
    ]

    schedule = build_wakeup_schedule(
        alarms,
        now_utc=now,
        days=7,
        utc_offset_minutes=0
    )

    assert schedule["window_start"].isoformat() == "2026-12-07"
    assert schedule["window_end"].isoformat() == "2026-12-13"
    assert schedule["summary"]["total"] == 1
    assert schedule["summary"]["active_alarms"] == 2

    item = schedule["items"][0]

    assert item["alarm_id"] == 1
    assert item["time"] == "07:00"
    assert item["date"].isoformat() == "2026-12-07"
    assert item["weekday"] == 0
    assert item["scheduled_for"] == datetime(2026, 12, 7, 7, 0)


def test_build_schedule_summary_times():
    now = datetime(2026, 12, 7, 6, 0)

    alarms = [
        make_alarm(1, "09:00", [0]),
        make_alarm(2, "07:00", [0]),
    ]

    schedule = build_wakeup_schedule(
        alarms,
        now_utc=now,
        days=1
    )

    summary = schedule["summary"]

    assert summary["total"] == 2
    assert summary["earliest_time"] == "07:00"
    assert summary["latest_time"] == "09:00"
    assert summary["average_time"] == "08:00"
    assert summary["days_with_wakeups"] == 1
    assert summary["next_wakeup"]["alarm_id"] == 2
    assert summary["by_day"][0]["count"] == 2


def test_build_schedule_moves_one_time_alarm_to_tomorrow():
    now = datetime(2026, 12, 7, 6, 0)

    schedule = build_wakeup_schedule(
        [make_alarm(1, "05:00", [])],
        now_utc=now,
        days=7
    )

    assert schedule["summary"]["total"] == 1
    assert schedule["items"][0]["date"].isoformat() == "2026-12-08"


def test_build_schedule_uses_local_timezone_offset():
    now = datetime(2026, 12, 7, 23, 0)

    schedule = build_wakeup_schedule(
        [make_alarm(1, "03:00", [1])],
        now_utc=now,
        days=1,
        utc_offset_minutes=180
    )

    assert schedule["window_start"].isoformat() == "2026-12-08"
    assert schedule["items"][0]["date"].isoformat() == "2026-12-08"
    assert schedule["items"][0]["scheduled_for"] == datetime(
        2026,
        12,
        8,
        0,
        0
    )
