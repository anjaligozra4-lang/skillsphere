import pytest

from app.core.config import Settings


QA_URL = "mysql+pymysql://qa_user:qa-test-password@127.0.0.1:3306/skillsphere_qa"


@pytest.fixture
def clean_database_environment(monkeypatch):
    for name in (
        "APP_ENV",
        "DATABASE_URL_OVERRIDE",
        "DATABASE_URL",
        "MYSQL_PASSWORD",
        "MYSQL_DATABASE",
    ):
        monkeypatch.delenv(name, raising=False)


def qa_settings() -> Settings:
    return Settings(
        _env_file=None,
        app_env="qa",
        mysql_password="fallback-password-must-not-be-used",
        mysql_database="skillsphere_db",
    )


def assert_safe_qa_configuration_error(settings: Settings) -> None:
    with pytest.raises(RuntimeError) as exc_info:
        _ = settings.database_url

    message = str(exc_info.value)
    assert "skillsphere_qa" in message
    assert "fallback-password-must-not-be-used" not in message
    assert "qa-test-password" not in message
    assert "127.0.0.1" not in message


def test_qa_requires_explicit_override_and_never_uses_other_fallbacks(
    clean_database_environment, monkeypatch
):
    monkeypatch.setenv(
        "DATABASE_URL",
        "mysql+pymysql://legacy_user:legacy-password@127.0.0.1:3306/skillsphere_db",
    )
    assert_safe_qa_configuration_error(qa_settings())


def test_qa_rejects_empty_override(clean_database_environment, monkeypatch):
    monkeypatch.setenv("DATABASE_URL_OVERRIDE", "")
    assert_safe_qa_configuration_error(qa_settings())


def test_qa_rejects_skillsphere_db(clean_database_environment, monkeypatch):
    monkeypatch.setenv(
        "DATABASE_URL_OVERRIDE",
        "mysql+pymysql://qa_user:qa-test-password@127.0.0.1:3306/skillsphere_db",
    )
    assert_safe_qa_configuration_error(qa_settings())


def test_qa_rejects_sqlite(clean_database_environment, monkeypatch):
    monkeypatch.setenv("DATABASE_URL_OVERRIDE", "sqlite:///./skillsphere_qa.db")
    assert_safe_qa_configuration_error(qa_settings())


def test_qa_rejects_unexpected_database_name(clean_database_environment, monkeypatch):
    monkeypatch.setenv(
        "DATABASE_URL_OVERRIDE",
        "mysql+pymysql://qa_user:qa-test-password@127.0.0.1:3306/another_database",
    )
    assert_safe_qa_configuration_error(qa_settings())


def test_qa_rejects_malformed_url(clean_database_environment, monkeypatch):
    monkeypatch.setenv("DATABASE_URL_OVERRIDE", "not a valid database URL")
    assert_safe_qa_configuration_error(qa_settings())


def test_qa_accepts_only_the_named_qa_database(clean_database_environment, monkeypatch):
    monkeypatch.setenv("DATABASE_URL_OVERRIDE", QA_URL)

    assert qa_settings().database_url == QA_URL


def test_non_qa_development_database_fallbacks_remain_unchanged(
    clean_database_environment,
):
    sqlite_settings = Settings(
        _env_file=None,
        app_env="development",
        mysql_password="",
        database_url_override="",
    )
    assert sqlite_settings.database_url == "sqlite:///./skillsphere.db"

    mysql_settings = Settings(
        _env_file=None,
        app_env="development",
        mysql_host="db.local",
        mysql_port=3307,
        mysql_user="legacy_user",
        mysql_password="dev password",
        mysql_database="skillsphere_db",
        database_url_override="",
    )
    assert mysql_settings.database_url == (
        "mysql+pymysql://legacy_user:dev+password@db.local:3307/skillsphere_db"
    )
