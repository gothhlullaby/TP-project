
import pytest

from datetime import timedelta

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base, get_db
from app.main import app
from app.models import PasswordResetToken, utcnow
from app.security import hash_password_reset_token


# Отдельная тестовая база данных в памяти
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


@pytest.fixture(autouse=True)
def captured_reset_emails(monkeypatch):
    """Перехватывает письма, чтобы тесты могли получить reset-токен."""
    emails = []

    def fake_send_password_reset_email(
        recipient_email,
        reset_token,
        expires_in_minutes
    ):
        emails.append(
            {
                "recipient_email": recipient_email,
                "reset_token": reset_token,
                "expires_in_minutes": expires_in_minutes
            }
        )

    monkeypatch.setattr(
        "app.routers.auth.send_password_reset_email",
        fake_send_password_reset_email
    )

    return emails


def test_register_user(client):
    response = client.post(
        "/auth/register",
        json={
            "email": "user@example.com",
            "password": "password123"
        }
    )

    assert response.status_code == 201
    assert response.json()["email"] == "user@example.com"
    assert "hashed_password" not in response.json()


def test_register_duplicate_email(client):
    payload = {
        "email": "user@example.com",
        "password": "password123"
    }

    client.post("/auth/register", json=payload)

    response = client.post("/auth/register", json=payload)

    assert response.status_code == 409


def test_register_short_password(client):
    response = client.post(
        "/auth/register",
        json={
            "email": "user@example.com",
            "password": "123"
        }
    )

    assert response.status_code == 422


def test_login_user(client):
    client.post(
        "/auth/register",
        json={
            "email": "user@example.com",
            "password": "password123"
        }
    )

    response = client.post(
        "/auth/login",
        json={
            "email": "user@example.com",
            "password": "password123"
        }
    )

    assert response.status_code == 200
    assert "access_token" in response.json()
    assert response.json()["token_type"] == "bearer"


def test_login_wrong_password(client):
    client.post(
        "/auth/register",
        json={
            "email": "user@example.com",
            "password": "password123"
        }
    )

    response = client.post(
        "/auth/login",
        json={
            "email": "user@example.com",
            "password": "wrongpassword"
        }
    )

    assert response.status_code == 401


def test_get_current_user(client):
    client.post(
        "/auth/register",
        json={
            "email": "user@example.com",
            "password": "password123"
        }
    )

    login_response = client.post(
        "/auth/login",
        json={
            "email": "user@example.com",
            "password": "password123"
        }
    )

    token = login_response.json()["access_token"]

    response = client.get(
        "/auth/me",
        headers={
            "Authorization": f"Bearer {token}"
        }
    )

    assert response.status_code == 200
    assert response.json()["email"] == "user@example.com"


def test_get_current_user_without_token(client):
    response = client.get("/auth/me")

    assert response.status_code == 401


def register_user(client, email="user@example.com", password="password123"):
    response = client.post(
        "/auth/register",
        json={
            "email": email,
            "password": password
        }
    )

    assert response.status_code == 201

    return response


def request_password_reset(client, email="user@example.com"):
    return client.post(
        "/auth/forgot-password",
        json={"email": email}
    )


def test_forgot_password_sends_email_without_exposing_token(
    client,
    captured_reset_emails
):
    register_user(client)

    response = request_password_reset(client)

    assert response.status_code == 200

    data = response.json()

    assert "reset_token" not in data
    assert data["expires_in_minutes"] > 0
    assert "письмо" in data["message"].lower()

    assert len(captured_reset_emails) == 1

    email = captured_reset_emails[0]

    assert email["recipient_email"] == "user@example.com"
    assert email["reset_token"]
    assert email["expires_in_minutes"] == data["expires_in_minutes"]


def test_forgot_password_unknown_email_does_not_expose_account(
    client,
    captured_reset_emails
):
    response = request_password_reset(
        client,
        "missing@example.com"
    )

    assert response.status_code == 200

    data = response.json()

    assert "reset_token" not in data
    assert data["message"]
    assert captured_reset_emails == []


def test_forgot_password_returns_neutral_response_when_email_fails(
    client,
    monkeypatch
):
    def failing_send_password_reset_email(**kwargs):
        raise RuntimeError("SMTP is unavailable")

    monkeypatch.setattr(
        "app.routers.auth.send_password_reset_email",
        failing_send_password_reset_email
    )

    register_user(client)

    response = request_password_reset(client)

    assert response.status_code == 200
    assert "reset_token" not in response.json()

    with TestingSessionLocal() as db:
        assert db.query(PasswordResetToken).count() == 0


def test_reset_token_is_stored_as_hash(client, captured_reset_emails):
    register_user(client)

    request_password_reset(client)

    token = captured_reset_emails[0]["reset_token"]

    with TestingSessionLocal() as db:
        record = db.query(PasswordResetToken).filter(
            PasswordResetToken.token_hash
            == hash_password_reset_token(token)
        ).first()

        assert record is not None
        assert record.token_hash != token
        assert len(record.token_hash) == 64


def test_reset_password_changes_password(client, captured_reset_emails):
    register_user(client)

    request_password_reset(client)

    token = captured_reset_emails[0]["reset_token"]

    response = client.post(
        "/auth/reset-password",
        json={
            "token": token,
            "new_password": "newpassword123"
        }
    )

    assert response.status_code == 200
    assert "изменён" in response.json()["message"].lower()

    old_login = client.post(
        "/auth/login",
        json={
            "email": "user@example.com",
            "password": "password123"
        }
    )

    assert old_login.status_code == 401

    new_login = client.post(
        "/auth/login",
        json={
            "email": "user@example.com",
            "password": "newpassword123"
        }
    )

    assert new_login.status_code == 200
    assert new_login.json()["access_token"]


def test_reset_token_is_single_use(client, captured_reset_emails):
    register_user(client)

    request_password_reset(client)

    token = captured_reset_emails[0]["reset_token"]

    payload = {
        "token": token,
        "new_password": "newpassword123"
    }

    first_response = client.post(
        "/auth/reset-password",
        json=payload
    )

    second_response = client.post(
        "/auth/reset-password",
        json=payload
    )

    assert first_response.status_code == 200
    assert second_response.status_code == 400


def test_reset_password_with_invalid_token(client):
    response = client.post(
        "/auth/reset-password",
        json={
            "token": "invalid-token-value-123456",
            "new_password": "newpassword123"
        }
    )

    assert response.status_code == 400


def test_reset_password_with_expired_token(client, captured_reset_emails):
    register_user(client)

    request_password_reset(client)

    token = captured_reset_emails[0]["reset_token"]

    with TestingSessionLocal() as db:
        record = db.query(PasswordResetToken).filter(
            PasswordResetToken.token_hash
            == hash_password_reset_token(token)
        ).first()

        assert record is not None

        record.expires_at = utcnow() - timedelta(minutes=1)
        db.commit()

    response = client.post(
        "/auth/reset-password",
        json={
            "token": token,
            "new_password": "newpassword123"
        }
    )

    assert response.status_code == 400


def test_reset_password_with_short_password(client, captured_reset_emails):
    register_user(client)

    request_password_reset(client)

    token = captured_reset_emails[0]["reset_token"]

    response = client.post(
        "/auth/reset-password",
        json={
            "token": token,
            "new_password": "short"
        }
    )

    assert response.status_code == 422


def test_new_reset_request_invalidates_previous_token(
    client,
    captured_reset_emails
):
    register_user(client)

    request_password_reset(client)
    request_password_reset(client)

    first_token = captured_reset_emails[0]["reset_token"]
    second_token = captured_reset_emails[1]["reset_token"]

    assert first_token != second_token

    response = client.post(
        "/auth/reset-password",
        json={
            "token": first_token,
            "new_password": "newpassword123"
        }
    )

    assert response.status_code == 400
