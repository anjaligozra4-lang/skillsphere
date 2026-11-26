import pytest
from fastapi.testclient import TestClient

from app.chatbot_language import analyze_chat_message, classify_intent, detect_language, normalize_chat_text
from app.core.config import get_settings


@pytest.mark.parametrize(
    ("message", "expected_intent", "expected_language"),
    [
        ("Hello", "greeting", "English"),
        ("Hi bro", "greeting", "English"),
        ("Mujhe job chahiye", "job_search", "Hinglish"),
        ("Resume kaise upload karu?", "resume", "Hinglish"),
        ("Meri profile kaise update hogi?", "profile", "Hinglish"),
        ("Login nahi ho raha", "login", "Hinglish"),
        ("Bhai help kar do", "help", "Hinglish"),
        ("Naukri kaise milegi?", "job_search", "Hinglish"),
        ("Main recruiter hoon", "recruiter", "Hinglish"),
        ("How to apply for a job?", "job_application", "English"),
        ("Yaar ye kaam nahi kar raha", "technical_support", "Hinglish"),
        ("ਮੈਨੂੰ ਨੌਕਰੀ ਚਾਹੀਦੀ ਹੈ", "job_search", "Punjabi"),
        ("Menu naukri chahidi", "job_search", "Punjabi (Roman)"),
        ("Meri application ka status kya hai?", "job_application", "Hinglish"),
    ],
)
def test_language_and_intent_examples(message, expected_intent, expected_language):
    result = analyze_chat_message(message)
    assert result["detected_intent"] == expected_intent
    assert result["detected_language"] == expected_language
    assert result["confidence"] >= 0.7


def test_normalization_handles_unicode_spacing_and_common_slang():
    assert normalize_chat_text("  PLZ   btao, resume krdo! ") == "please batao , resume kar do !"


def test_short_followup_inherits_prior_intent_without_changing_user_text():
    intent, confidence = classify_intent("Where is it?", ["How do I upload my resume?"])
    assert intent == "resume"
    assert 0.5 < confidence < 0.8
    assert classify_intent("something completely different")[0] == "unknown"


def test_chat_health_never_returns_configured_credentials(client: TestClient, monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, "ai_provider", "gemini")
    monkeypatch.setattr(settings, "gemini_api_key", "test-only-secret")
    monkeypatch.setattr(settings, "ai_api_key", "")

    response = client.get("/api/chatbot/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ready", "provider": "gemini", "ai_configured": True}
    assert "test-only-secret" not in response.text


def test_chat_rate_limit_returns_retry_after(client: TestClient, monkeypatch):
    async def fake_ai(prompt, settings):
        return "A unique answer for this message."

    monkeypatch.setattr("app.chatbot_router.call_external_llm", fake_ai)
    final_response = None
    for index in range(31):
        final_response = client.post("/api/chat", json={"message": f"Question {index}"})
        if final_response.status_code == 429:
            break

    assert final_response is not None
    assert final_response.status_code == 429
    assert final_response.headers.get("Retry-After")


def test_guest_chat_returns_language_intent_and_conversation_metadata(client: TestClient, monkeypatch):
    async def fake_ai(prompt, settings):
        assert "Reply in the language used by the user" in prompt
        return "Puedes buscar empleos con la página de trabajos."

    monkeypatch.setattr("app.chatbot_router.call_external_llm", fake_ai)
    response = client.post("/api/chat", json={
        "message": "Where can I find jobs?",
        "conversation_id": "guest-session-1",
        "history": [],
    })

    assert response.status_code == 200
    data = response.json()
    assert data["reply"].startswith("Puedes buscar")
    assert data["detected_language"] == "English"
    assert data["detected_intent"] == "job_search"
    assert data["confidence"] >= 0.7
    assert data["conversation_id"] == "guest-session-1"
    assert data["timestamp"]


def test_chat_rejects_blank_and_overlong_messages(client: TestClient):
    blank = client.post("/api/chat", json={"message": "   "})
    overlong = client.post("/api/chat", json={"message": "x" * 2001})

    assert blank.status_code == 422
    assert overlong.status_code == 422
