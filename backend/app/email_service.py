"""Отправка писем для восстановления пароля."""

import html
import logging
import os
import smtplib
import ssl
from email.message import EmailMessage
from email.utils import formataddr
from urllib.parse import urlencode

logger = logging.getLogger(__name__)

DEFAULT_FRONTEND_URL = "http://127.0.0.1:5500/index.html"
DEFAULT_SMTP_PORT = 587
DEFAULT_SMTP_TIMEOUT = 10


def _env_bool(name: str, default: bool) -> bool:
    value = os.getenv(name)

    if value is None:
        return default

    return value.strip().lower() in {"1", "true", "yes", "on"}


def _env_int(
    name: str,
    default: int,
    minimum: int = 1,
    maximum: int | None = None
) -> int:
    raw_value = os.getenv(name)

    if raw_value is None:
        return default

    try:
        value = int(raw_value)
    except (TypeError, ValueError):
        return default

    if value < minimum:
        return default

    if maximum is not None and value > maximum:
        return default

    return value


def is_production() -> bool:
    return os.getenv(
        "APP_ENV",
        "development"
    ).strip().lower() in {"production", "prod"}


def build_password_reset_url(token: str) -> str:
    base_url = (
        os.getenv(
            "FRONTEND_BASE_URL",
            DEFAULT_FRONTEND_URL
        ).strip().rstrip("#")
        or DEFAULT_FRONTEND_URL
    )

    # Токен передаём во фрагменте URL: он не попадает в логи сервера
    # и в заголовок Referer при переходе на сторонние ресурсы.
    separator = "&" if "#" in base_url else "#"

    return f"{base_url}{separator}{urlencode({'reset_token': token})}"


def build_password_reset_message(
    recipient_email: str,
    reset_token: str,
    expires_in_minutes: int
) -> EmailMessage:
    reset_url = build_password_reset_url(reset_token)

    from_email = (
        os.getenv("SMTP_FROM_EMAIL")
        or os.getenv("SMTP_USERNAME")
        or "no-reply@smartalarm.local"
    ).strip()

    from_name = os.getenv(
        "SMTP_FROM_NAME",
        "Smart Alarm"
    ).strip() or "Smart Alarm"

    message = EmailMessage()
    message["Subject"] = "Восстановление пароля в Smart Alarm"
    message["From"] = formataddr((from_name, from_email))
    message["To"] = recipient_email

    message.set_content(
        "\n".join(
            [
                "Здравствуйте!",
                "",
                "Вы запросили восстановление пароля в Smart Alarm.",
                f"Перейдите по ссылке: {reset_url}",
                "",
                f"Ссылка действует {expires_in_minutes} минут.",
                "Если вы не запрашивали восстановление, просто проигнорируйте письмо.",
                "",
                "Smart Alarm"
            ]
        )
    )

    safe_url = html.escape(reset_url, quote=True)

    message.add_alternative(
        f"""
        <!DOCTYPE html>
        <html lang="ru">
        <body style="margin:0;padding:24px;background:#f4f2dd;font-family:Arial,sans-serif;color:#2a2a2a;">
            <div style="max-width:520px;margin:0 auto;padding:28px;border-radius:24px;background:#fbfaee;">
                <h1 style="margin:0 0 16px;font-size:24px;">Smart Alarm</h1>
                <p style="margin:0 0 12px;">Вы запросили восстановление пароля.</p>
                <p style="margin:0 0 20px;">
                    <a href="{safe_url}"
                       style="display:inline-block;padding:12px 20px;border-radius:999px;background:#aad8d8;color:#2a2a2a;text-decoration:none;font-weight:bold;">
                        Сменить пароль
                    </a>
                </p>
                <p style="margin:0 0 12px;">
                    Ссылка действует {expires_in_minutes} минут.
                </p>
                <p style="margin:0;color:#6b6b6b;font-size:14px;">
                    Если вы не запрашивали восстановление, просто проигнорируйте письмо.
                </p>
            </div>
        </body>
        </html>
        """,
        subtype="html"
    )

    return message


def send_password_reset_email(
    recipient_email: str,
    reset_token: str,
    expires_in_minutes: int
) -> None:
    message = build_password_reset_message(
        recipient_email=recipient_email,
        reset_token=reset_token,
        expires_in_minutes=expires_in_minutes
    )

    smtp_host = os.getenv("SMTP_HOST", "").strip()

    # Локальный режим без SMTP: ссылка пишется в лог, но никогда
    # не возвращается через API. В production этот fallback выключен.
    if not smtp_host:
        if _env_bool("PASSWORD_RESET_LOG_LINK", not is_production()):
            logger.warning(
                "SMTP не настроен. Ссылка восстановления для %s: %s",
                recipient_email,
                build_password_reset_url(reset_token)
            )
            return

        raise RuntimeError("SMTP_HOST не задан")

    smtp_port = _env_int(
        "SMTP_PORT",
        DEFAULT_SMTP_PORT,
        minimum=1,
        maximum=65535
    )
    smtp_timeout = _env_int(
        "SMTP_TIMEOUT",
        DEFAULT_SMTP_TIMEOUT,
        minimum=1,
        maximum=120
    )
    use_ssl = _env_bool("SMTP_USE_SSL", False)
    use_tls = _env_bool("SMTP_USE_TLS", not use_ssl)
    username = os.getenv("SMTP_USERNAME", "").strip()
    password = os.getenv("SMTP_PASSWORD", "")
    context = ssl.create_default_context()

    if use_ssl:
        smtp = smtplib.SMTP_SSL(
            smtp_host,
            smtp_port,
            timeout=smtp_timeout,
            context=context
        )
    else:
        smtp = smtplib.SMTP(
            smtp_host,
            smtp_port,
            timeout=smtp_timeout
        )

    try:
        smtp.ehlo()

        if use_tls and not use_ssl:
            smtp.starttls(context=context)
            smtp.ehlo()

        if username:
            smtp.login(username, password)

        smtp.send_message(message)
    finally:
        try:
            smtp.quit()
        except smtplib.SMTPException:
            smtp.close()
