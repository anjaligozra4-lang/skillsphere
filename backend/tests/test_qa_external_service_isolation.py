import asyncio
from types import SimpleNamespace

import pytest
from fastapi import HTTPException

from app import cloudinary_service, livekit_service
from app.core.config import Settings


def settings_for_qa(**qa_values) -> Settings:
    settings = Settings(
        _env_file=None,
        app_env="qa",
        cloudinary_cloud_name="production-cloud",
        cloudinary_api_key="production-cloud-key",
        cloudinary_api_secret="production-cloud-secret",
        livekit_url="https://production-livekit.example.net",
        livekit_api_key="production-livekit-key",
        livekit_api_secret="production-livekit-secret",
    )
    for name, value in qa_values.items():
        setattr(settings, name, value)
    return settings


def test_qa_cloudinary_missing_credentials_do_not_fall_back_or_upload(monkeypatch):
    settings = settings_for_qa()
    monkeypatch.setattr(cloudinary_service, "get_settings", lambda: settings)
    upload_calls = []
    delete_calls = []
    monkeypatch.setattr(cloudinary_service.cloudinary.uploader, "upload", lambda *a, **k: upload_calls.append(a))
    monkeypatch.setattr(cloudinary_service.cloudinary.uploader, "upload_large", lambda *a, **k: upload_calls.append(a))
    monkeypatch.setattr(cloudinary_service.cloudinary.uploader, "destroy", lambda *a, **k: delete_calls.append(a))

    assert cloudinary_service.is_cloudinary_configured() is False
    with pytest.raises(HTTPException) as exc_info:
        cloudinary_service.upload_video_to_cloudinary(b"mock video", folder="qa-tests")
    assert exc_info.value.status_code == 503
    assert "production-cloud-secret" not in exc_info.value.detail
    assert cloudinary_service.delete_cloudinary_video("production/asset") is False
    assert upload_calls == []
    assert delete_calls == []


@pytest.mark.parametrize(
    "overrides",
    [
        {"qa_cloudinary_cloud_name": "production-cloud"},
        {"qa_cloudinary_api_key": "production-cloud-key"},
        {"qa_cloudinary_api_secret": "production-cloud-secret"},
    ],
)
def test_qa_cloudinary_rejects_production_account_or_credentials(monkeypatch, overrides):
    values = {
        "qa_cloudinary_cloud_name": "qa-cloud",
        "qa_cloudinary_api_key": "qa-cloud-key",
        "qa_cloudinary_api_secret": "qa-cloud-secret",
    }
    values.update(overrides)
    settings = settings_for_qa(**values)
    monkeypatch.setattr(cloudinary_service, "get_settings", lambda: settings)
    config_calls = []
    monkeypatch.setattr(cloudinary_service.cloudinary, "config", lambda **kw: config_calls.append(kw))

    with pytest.raises(HTTPException) as exc_info:
        cloudinary_service.configure_cloudinary()
    assert exc_info.value.status_code == 503
    assert "production-cloud-key" not in exc_info.value.detail
    assert "production-cloud-secret" not in exc_info.value.detail
    assert config_calls == []


def test_qa_cloudinary_upload_uses_only_explicit_qa_account(monkeypatch):
    settings = settings_for_qa(
        qa_cloudinary_cloud_name="qa-cloud",
        qa_cloudinary_api_key="qa-cloud-key",
        qa_cloudinary_api_secret="qa-cloud-secret",
    )
    monkeypatch.setattr(cloudinary_service, "get_settings", lambda: settings)
    config_calls = []
    upload_calls = []
    monkeypatch.setattr(cloudinary_service.cloudinary, "config", lambda **kw: config_calls.append(kw))
    monkeypatch.setattr(
        cloudinary_service.cloudinary.uploader,
        "upload",
        lambda *args, **kwargs: upload_calls.append((args, kwargs)) or {
            "public_id": "qa/mock-asset",
            "secure_url": "https://res.cloudinary.test/qa/mock-asset.mp4",
            "resource_type": "video",
            "format": "mp4",
            "bytes": 10,
        },
    )

    result = cloudinary_service.upload_video_to_cloudinary(b"mock video", folder="qa-tests")

    assert result["public_id"] == "qa/mock-asset"
    assert len(config_calls) == 1
    assert config_calls[0]["cloud_name"] == "qa-cloud"
    assert config_calls[0]["api_key"] == "qa-cloud-key"
    assert config_calls[0]["api_secret"] == "qa-cloud-secret"
    assert len(upload_calls) == 1


def test_non_qa_cloudinary_configuration_keeps_existing_credentials(monkeypatch):
    settings = Settings(
        _env_file=None,
        app_env="development",
        cloudinary_cloud_name="development-cloud",
        cloudinary_api_key="development-key",
        cloudinary_api_secret="development-secret",
    )
    monkeypatch.setattr(cloudinary_service, "get_settings", lambda: settings)
    config_calls = []
    monkeypatch.setattr(cloudinary_service.cloudinary, "config", lambda **kw: config_calls.append(kw))

    assert cloudinary_service.is_cloudinary_configured() is True
    cloudinary_service.configure_cloudinary()

    assert config_calls[0]["cloud_name"] == "development-cloud"
    assert config_calls[0]["api_key"] == "development-key"
    assert config_calls[0]["api_secret"] == "development-secret"


def test_qa_livekit_missing_credentials_never_constructs_client(monkeypatch):
    settings = settings_for_qa()
    monkeypatch.setattr(livekit_service, "get_settings", lambda: settings)
    client_calls = []
    monkeypatch.setattr(livekit_service, "LiveKitAPI", lambda **kwargs: client_calls.append(kwargs))

    with pytest.raises(HTTPException) as exc_info:
        asyncio.run(livekit_service.start_egress_recording_async("qa-room", "mock.mp4"))
    assert exc_info.value.status_code == 503
    assert "production-livekit-secret" not in exc_info.value.detail
    assert client_calls == []


def test_qa_livekit_uses_explicit_qa_endpoint_for_connections(monkeypatch):
    settings = settings_for_qa(
        qa_livekit_url="https://qa-project.livekit.example.net",
        qa_livekit_api_key="qa-livekit-key",
        qa_livekit_api_secret="qa-livekit-secret",
    )
    monkeypatch.setattr(livekit_service, "get_settings", lambda: settings)
    client_options = []

    class MockLiveKitAPI:
        def __init__(self, **kwargs):
            client_options.append(kwargs)
            self.egress = self

        async def start_room_composite_egress(self, request):
            return SimpleNamespace(egress_id="mock-egress")

        async def aclose(self):
            return None

    monkeypatch.setattr(livekit_service, "LiveKitAPI", MockLiveKitAPI)

    assert asyncio.run(livekit_service.start_egress_recording_async("qa-room", "mock.mp4")) == "mock-egress"
    assert livekit_service.get_livekit_url() == "https://qa-project.livekit.example.net"
    assert client_options == [{
        "url": "https://qa-project.livekit.example.net",
        "api_key": "qa-livekit-key",
        "api_secret": "qa-livekit-secret",
    }]


@pytest.mark.parametrize(
    "overrides",
    [
        {"qa_livekit_url": "https://production-livekit.example.net"},
        {"qa_livekit_api_key": "production-livekit-key"},
        {"qa_livekit_api_secret": "production-livekit-secret"},
        {"qa_livekit_url": "not a URL"},
        {"qa_livekit_url": ""},
    ],
)
def test_qa_livekit_rejects_production_or_invalid_configuration(monkeypatch, overrides):
    values = {
        "qa_livekit_url": "https://qa-project.livekit.example.net",
        "qa_livekit_api_key": "qa-livekit-key",
        "qa_livekit_api_secret": "qa-livekit-secret",
    }
    values.update(overrides)
    settings = settings_for_qa(**values)
    monkeypatch.setattr(livekit_service, "get_settings", lambda: settings)
    client_calls = []
    monkeypatch.setattr(livekit_service, "LiveKitAPI", lambda **kwargs: client_calls.append(kwargs))

    with pytest.raises(HTTPException) as exc_info:
        livekit_service._get_livekit_credentials()
    assert exc_info.value.status_code == 503
    assert "production-livekit-key" not in exc_info.value.detail
    assert "production-livekit-secret" not in exc_info.value.detail
    assert client_calls == []


def test_non_qa_livekit_credentials_remain_unchanged(monkeypatch):
    settings = Settings(
        _env_file=None,
        app_env="development",
        livekit_url="https://development-livekit.example.net",
        livekit_api_key="development-key",
        livekit_api_secret="development-secret",
    )
    monkeypatch.setattr(livekit_service, "get_settings", lambda: settings)

    assert livekit_service._get_livekit_credentials() == (
        "https://development-livekit.example.net",
        "development-key",
        "development-secret",
    )


def test_qa_specific_environment_variables_are_selected(monkeypatch):
    monkeypatch.setenv("APP_ENV", "qa")
    monkeypatch.setenv("CLOUDINARY_CLOUD_NAME", "production-cloud")
    monkeypatch.setenv("CLOUDINARY_API_KEY", "production-cloud-key")
    monkeypatch.setenv("CLOUDINARY_API_SECRET", "production-cloud-secret")
    monkeypatch.setenv("QA_CLOUDINARY_CLOUD_NAME", "qa-cloud")
    monkeypatch.setenv("QA_CLOUDINARY_API_KEY", "qa-cloud-key")
    monkeypatch.setenv("QA_CLOUDINARY_API_SECRET", "qa-cloud-secret")
    monkeypatch.setenv("LIVEKIT_URL", "https://production-livekit.example.net")
    monkeypatch.setenv("LIVEKIT_API_KEY", "production-livekit-key")
    monkeypatch.setenv("LIVEKIT_API_SECRET", "production-livekit-secret")
    monkeypatch.setenv("QA_LIVEKIT_URL", "https://qa-project.livekit.example.net")
    monkeypatch.setenv("QA_LIVEKIT_API_KEY", "qa-livekit-key")
    monkeypatch.setenv("QA_LIVEKIT_API_SECRET", "qa-livekit-secret")
    settings = Settings(_env_file=None)
    monkeypatch.setattr(cloudinary_service, "get_settings", lambda: settings)
    monkeypatch.setattr(livekit_service, "get_settings", lambda: settings)

    assert cloudinary_service._get_cloudinary_credentials() == (
        "qa-cloud", "qa-cloud-key", "qa-cloud-secret"
    )
    assert livekit_service._get_livekit_credentials() == (
        "https://qa-project.livekit.example.net",
        "qa-livekit-key",
        "qa-livekit-secret",
    )
