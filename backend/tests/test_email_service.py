import logging

import pytest

from app.email_service import (
    build_password_reset_message,
    build_password_reset_url,
    send_password_reset_email
)


def test_build_password_reset_url(monkeypatch):
    monkeypatch.setenv(
        "FRONTEND_BASE_URL",
        "https://app.example.com/index.html"
    )

    assert build_password_reset_url("abc123") == (
        "https://app.example.com/index.html#reset_token=abc123"
    )


def test_build_password_reset_url_keeps_existing_query(monkeypatch):
    monkeypatch.setenv(
        "FRONTEND_BASE_URL",
        "https://app.example.com/?screen=login"
    )

    assert build_password_reset_url("abc123") == (
        "https://app.example.com/?screen=login#reset_token=abc123"
    )


def test_build_password_reset_message(monkeypatch):
    monkeypatch.setenv(
        "FRONTEND_BASE_URL",
        "https://app.example.com/index.html"
    )
    monkeypatch.setenv("SMTP_FROM_EMAIL", "no-reply@example.com")
    monkeypatch.setenv("SMTP_FROM_NAME", "Smart Alarm")

    message = build_password_reset_message(
        recipient_email="user@example.com",
        reset_token="abc123",
        expires_in_minutes=30
    )

    assert message["To"] == "user@example.com"
    assert "Восстановление пароля" in message["Subject"]

    text_body = message.get_body(preferencelist=("plain",)).get_content()

    assert (
        "https://app.example.com/index.html#reset_token=abc123"
        in text_body
    )
    assert "30 минут" in text_body

    html_body = message.get_body(preferencelist=("html",)).get_content()

    assert "reset_token=abc123" in html_body


def test_send_password_reset_email_uses_log_fallback(
    monkeypatch,
    caplog
):
    monkeypatch.delenv("SMTP_HOST", raising=False)
    monkeypatch.setenv("APP_ENV", "development")
    monkeypatch.setenv("PASSWORD_RESET_LOG_LINK", "true")
    monkeypatch.setenv(
        "FRONTEND_BASE_URL",
        "https://app.example.com/index.html"
    )

    with caplog.at_level(logging.WARNING):
        send_password_reset_email(
            recipient_email="user@example.com",
            reset_token="abc123",
            expires_in_minutes=30
        )

    assert "reset_token=abc123" in caplog.text


def test_send_password_reset_email_requires_smtp_in_production(
    monkeypatch
):
    monkeypatch.delenv("SMTP_HOST", raising=False)
    monkeypatch.setenv("APP_ENV", "production")
    monkeypatch.setenv("PASSWORD_RESET_LOG_LINK", "false")

    with pytest.raises(RuntimeError, match="SMTP_HOST"):
        send_password_reset_email(
            recipient_email="user@example.com",
            reset_token="abc123",
            expires_in_minutes=30
        )


def test_send_password_reset_email_uses_smtp(monkeypatch):
    sent = {}

    class FakeSMTP:
        def __init__(self, host, port, timeout=None):
            sent["host"] = host
            sent["port"] = port
            sent["timeout"] = timeout

        def ehlo(self):
            sent["ehlo"] = sent.get("ehlo", 0) + 1

        def starttls(self, context=None):
            sent["starttls"] = True

        def login(self, username, password):
            sent["login"] = (username, password)

        def send_message(self, message):
            sent["message"] = message

        def quit(self):
            sent["quit"] = True

    monkeypatch.setenv("SMTP_HOST", "smtp.example.com")
    monkeypatch.setenv("SMTP_PORT", "587")
    monkeypatch.setenv("SMTP_USERNAME", "mailer@example.com")
    monkeypatch.setenv("SMTP_PASSWORD", "secret")
    monkeypatch.setenv("SMTP_USE_TLS", "true")
    monkeypatch.setenv("SMTP_USE_SSL", "false")
    monkeypatch.setenv("SMTP_FROM_EMAIL", "no-reply@example.com")
    monkeypatch.setattr("app.email_service.smtplib.SMTP", FakeSMTP)

    send_password_reset_email(
        recipient_email="user@example.com",
        reset_token="abc123",
        expires_in_minutes=30
    )

    assert sent["host"] == "smtp.example.com"
    assert sent["port"] == 587
    assert sent["starttls"] is True
    assert sent["login"] == ("mailer@example.com", "secret")
    assert sent["message"]["To"] == "user@example.com"
    assert sent["quit"] is True
