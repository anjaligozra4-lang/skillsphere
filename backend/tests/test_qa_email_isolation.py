from email.message import EmailMessage
import logging

import pytest

from app import email_service
from app.core.config import Settings
from app.email_service import EmailConfigurationError, EmailDeliveryError


def make_qa_settings(**overrides) -> Settings:
    values = {
        "app_env": "qa",
        # Simulate credentials inherited from the existing .env. QA transport
        # must ignore these fields entirely.
        "smtp_host": "smtp.gmail.com",
        "smtp_port": 587,
        "smtp_username": "legacy-gmail-user",
        "smtp_password": "legacy-gmail-password",
        "smtp_from_email": "legacy@example.com",
        "smtp_use_tls": True,
        "smtp_use_ssl": False,
    }
    settings = Settings(_env_file=None, **values)
    for name, value in overrides.items():
        setattr(settings, name, value)
    return settings


class SmtpSpy:
    instances = []
    sent_messages = []

    def __init__(self, host, port, timeout=15):
        self.host = host
        self.port = port
        self.timeout = timeout
        self.logged_in = False
        self.tls_started = False
        type(self).instances.append(self)

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        return False

    def ehlo(self):
        return 250, b"ok"

    def starttls(self):
        self.tls_started = True
        return 220, b"ready"

    def login(self, user, password):
        self.logged_in = True
        return 235, b"ok"

    def send_message(self, message: EmailMessage):
        type(self).sent_messages.append(message)
        return {}


@pytest.fixture(autouse=True)
def reset_smtp_spy(monkeypatch):
    SmtpSpy.instances.clear()
    SmtpSpy.sent_messages.clear()
    monkeypatch.setattr(email_service.smtplib, "SMTP", SmtpSpy)
    monkeypatch.setattr(email_service.smtplib, "SMTP_SSL", SmtpSpy)


def test_qa_blocks_gmail_and_ignores_dotenv_smtp_settings(tmp_path, monkeypatch, caplog):
    dotenv = tmp_path / "qa.env"
    dotenv.write_text(
        "APP_ENV=qa\n"
        "SMTP_HOST=smtp.gmail.com\n"
        "SMTP_PORT=587\n"
        "SMTP_USERNAME=dotenv-gmail-user\n"
        "SMTP_PASSWORD=dotenv-gmail-password\n"
        "SMTP_FROM_EMAIL=dotenv@example.com\n",
        encoding="utf-8",
    )
    for name in (
        "APP_ENV",
        "SMTP_HOST",
        "SMTP_PORT",
        "SMTP_USERNAME",
        "SMTP_PASSWORD",
        "SMTP_FROM_EMAIL",
        "SMTP_USE_TLS",
        "SMTP_USE_SSL",
        "QA_EMAIL_SINK_ENABLED",
        "QA_SMTP_HOST",
        "QA_SMTP_PORT",
        "QA_SMTP_USERNAME",
        "QA_SMTP_PASSWORD",
        "QA_SMTP_FROM_EMAIL",
    ):
        monkeypatch.delenv(name, raising=False)
    settings = Settings(_env_file=dotenv)
    monkeypatch.setattr(email_service, "get_settings", lambda: settings)

    assert settings.smtp_host == "smtp.gmail.com"
    assert email_service.is_smtp_configured() is False
    with pytest.raises(EmailDeliveryError, match="QA email blocked: delivery is disabled"):
        email_service._send_email_via_smtp(
            "candidate@example.com",
            "QA test subject",
            "OTP 481205 and private message content",
            "<p>private HTML content</p>",
        )

    assert SmtpSpy.instances == []
    assert SmtpSpy.sent_messages == []
    assert "dotenv-gmail-user" not in caplog.text
    assert "dotenv-gmail-password" not in caplog.text
    assert "dotenv@example.com" not in caplog.text
    assert "private message content" not in caplog.text
    assert "481205" not in caplog.text


@pytest.mark.parametrize(
    "overrides",
    [
        {"qa_smtp_host": "smtp.gmail.com"},
        {"qa_smtp_host": "mail.example.net"},
    ],
)
def test_qa_rejects_external_smtp_even_with_sink_opt_in(overrides, monkeypatch):
    values = {
        "qa_email_sink_enabled": True,
        "qa_smtp_host": "127.0.0.1",
        "qa_smtp_from_email": "qa-sender@example.test",
    }
    values.update(overrides)
    settings = make_qa_settings(**values)
    monkeypatch.setattr(email_service, "get_settings", lambda: settings)

    assert email_service.is_smtp_configured() is False
    with pytest.raises(EmailConfigurationError, match="valid loopback sink"):
        email_service._send_email_via_smtp("qa@example.test", "Subject", "Body", "<p>Body</p>")
    assert SmtpSpy.instances == []


@pytest.mark.parametrize(
    "overrides",
    [
        {"qa_smtp_host": ""},
        {"qa_smtp_host": "127.0.0.1", "qa_smtp_from_email": ""},
        {"qa_smtp_host": "127.0.0.1", "qa_smtp_port": 70000},
        {"qa_smtp_host": "127.0.0.1", "qa_smtp_username": "sink-user"},
    ],
)
def test_qa_missing_or_invalid_sink_settings_fail_closed(overrides, monkeypatch):
    values = {
        "qa_email_sink_enabled": True,
        "qa_smtp_host": "127.0.0.1",
        "qa_smtp_from_email": "qa-sender@example.test",
    }
    values.update(overrides)
    settings = make_qa_settings(**values)
    monkeypatch.setattr(email_service, "get_settings", lambda: settings)

    with pytest.raises(EmailConfigurationError, match="valid loopback sink"):
        email_service._send_email_via_smtp("qa@example.test", "Subject", "Body", "<p>Body</p>")
    assert SmtpSpy.instances == []


def test_qa_local_sink_requires_opt_in_and_uses_only_qa_settings(monkeypatch, caplog):
    caplog.set_level(logging.INFO, logger="app.email_service")
    settings = make_qa_settings(
        qa_email_sink_enabled=True,
        qa_smtp_host="localhost",
        qa_smtp_port=1025,
        qa_smtp_from_email="qa-sender@example.test",
    )
    monkeypatch.setattr(email_service, "get_settings", lambda: settings)

    assert email_service.is_smtp_configured() is True
    email_service._send_email_via_smtp(
        "candidate@example.test",
        "QA-only subject",
        "QA-only message body",
        "<p>QA-only message body</p>",
    )

    assert len(SmtpSpy.instances) == 1
    assert SmtpSpy.instances[0].host == "localhost"
    assert SmtpSpy.instances[0].port == 1025
    assert SmtpSpy.instances[0].logged_in is False
    assert SmtpSpy.instances[0].tls_started is False
    message = SmtpSpy.sent_messages[0]
    assert message["From"] == "SkillSphere QA <qa-sender@example.test>"
    assert "captured by local test sink" in caplog.text
    assert "QA-only message body" not in caplog.text


def test_qa_sink_requires_and_reads_explicit_process_environment(monkeypatch):
    monkeypatch.setenv("APP_ENV", "qa")
    monkeypatch.setenv("QA_EMAIL_SINK_ENABLED", "true")
    monkeypatch.setenv("QA_SMTP_HOST", "127.0.0.1")
    monkeypatch.setenv("QA_SMTP_PORT", "1025")
    monkeypatch.setenv("QA_SMTP_FROM_EMAIL", "qa-sender@example.test")
    settings = Settings(_env_file=None)
    monkeypatch.setattr(email_service, "get_settings", lambda: settings)

    assert settings.qa_email_sink_enabled is True
    assert email_service.is_smtp_configured() is True


def test_qa_unavailable_sink_fails_closed_without_logging_credentials_or_content(monkeypatch, caplog):
    settings = make_qa_settings(
        qa_email_sink_enabled=True,
        qa_smtp_host="127.0.0.1",
        qa_smtp_from_email="qa-sender@example.test",
        qa_smtp_username="qa-sink-user-secret",
        qa_smtp_password="qa-sink-password-secret",
    )
    monkeypatch.setattr(email_service, "get_settings", lambda: settings)

    class UnavailableSink:
        def __init__(self, host, port, timeout=15):
            raise OSError("qa-sink-password-secret OTP 905311 private body")

    monkeypatch.setattr(email_service.smtplib, "SMTP", UnavailableSink)
    with pytest.raises(EmailDeliveryError, match="local test sink is unavailable") as exc_info:
        email_service._send_email_via_smtp(
            "qa@example.test", "Private subject", "OTP 905311 private body", "<p>private body</p>"
        )

    assert "qa-sink-password-secret" not in str(exc_info.value)
    assert "qa-sink-user-secret" not in str(exc_info.value)
    assert "905311" not in str(exc_info.value)
    assert "private body" not in str(exc_info.value)
    assert "qa-sink-password-secret" not in caplog.text
    assert "qa-sink-user-secret" not in caplog.text
    assert "905311" not in caplog.text
    assert "private body" not in caplog.text
    assert "local sink delivery failed" in caplog.text


def test_non_qa_smtp_behavior_remains_unchanged(monkeypatch):
    settings = Settings(
        _env_file=None,
        app_env="development",
        smtp_host="smtp.gmail.com",
        smtp_port=587,
        smtp_username="dev-smtp-user",
        smtp_password="dev-smtp-password",
        smtp_from_email="dev-sender@example.com",
        smtp_use_tls=True,
        smtp_use_ssl=False,
    )
    monkeypatch.setattr(email_service, "get_settings", lambda: settings)

    assert email_service.is_smtp_configured() is True
    email_service._send_email_via_smtp("candidate@example.com", "Subject", "Body", "<p>Body</p>")

    assert len(SmtpSpy.instances) == 1
    assert SmtpSpy.instances[0].host == "smtp.gmail.com"
    assert SmtpSpy.instances[0].logged_in is True
    assert SmtpSpy.instances[0].tls_started is True
    assert len(SmtpSpy.sent_messages) == 1
