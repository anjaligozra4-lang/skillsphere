import asyncio

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.core.config import Settings, get_settings
from app.core.security import hash_password
from app.chatbot_service import ChatbotAIError, call_external_llm
from app.models import Company, Job, User
from tests.conftest import login_with_otp, register_and_login


def test_settings_load_gemini_api_key_from_env_without_legacy_name(tmp_path, monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.delenv("AI_API_KEY", raising=False)
    env_file = tmp_path / ".env"
    env_file.write_text("AI_PROVIDER=gemini\nGEMINI_API_KEY=unit-test-gemini-key\n", encoding="utf-8")

    settings = Settings(_env_file=env_file)

    assert settings.ai_provider == "gemini"
    assert settings.gemini_api_key == "unit-test-gemini-key"
    assert settings.ai_api_key == ""


def _setup_recruiter_and_job(client: TestClient, database, smtp_outbox, email="rec-chat@example.com"):
    token = register_and_login(client, email, "recruiter", smtp_outbox)
    headers = {"Authorization": f"Bearer {token}"}
    company_res = client.post("/api/companies", json={"name": f"ChatbotCorp-{email}"}, headers=headers)
    assert company_res.status_code == 200
    with database() as db:
        comp = db.get(Company, company_res.json()["id"])
        comp.is_approved = True
        db.commit()

    job_res = client.post(
        "/api/jobs",
        json={
            "title": "Senior AI Software Engineer",
            "description": "Build high-throughput backend services and modern user interfaces with Python and React.",
            "location": "San Francisco, CA",
            "employment_type": "full_time",
            "experience_min": 3,
            "experience_max": 8,
            "skills": ["Python", "FastAPI", "React", "PostgreSQL"],
        },
        headers=headers,
    )
    assert job_res.status_code == 201
    job_id = job_res.json()["id"]
    with database() as db:
        db.get(Job, job_id).status = "published"
        db.commit()
    return headers, job_id


def test_candidate_chat_and_history(client: TestClient, smtp_outbox, monkeypatch):
    """Test candidate conversation flow, context grounding, and history persistence."""
    prompts = []

    async def fake_ai(prompt, settings):
        prompts.append(prompt)
        current_query = prompt.rsplit("Candidate Query:", 1)[-1].lower()
        if "proctoring" in current_query:
            return "Proctoring checks the camera and may flag a missing face or leaving fullscreen."
        if "status of my applications" in current_query:
            return "You do not have any submitted applications yet."
        return "I can help with your SkillSphere career questions."

    monkeypatch.setattr("app.chatbot_service.call_external_llm", fake_ai)
    token = register_and_login(client, "test-candidate-chat@example.com", "candidate", smtp_outbox)
    headers = {"Authorization": f"Bearer {token}"}

    # 1. Initially without applications
    chat_res1 = client.post(
        "/api/candidate/chat",
        json={"message": "Hello, what is the status of my applications?"},
        headers=headers,
    )
    assert chat_res1.status_code == 200
    reply1 = chat_res1.json()["reply"]
    assert "not have any submitted applications" in reply1.lower() or "haven't submitted" in reply1.lower()

    # 2. Ask FAQ question about proctoring
    chat_res2 = client.post(
        "/api/candidate/chat",
        json={"message": "How does automated proctoring work on SkillSphere?"},
        headers=headers,
    )
    assert chat_res2.status_code == 200
    reply2 = chat_res2.json()["reply"]
    assert "camera" in reply2.lower()
    assert "proctoring" in reply2.lower()
    assert "status of my applications" in prompts[1].lower()
    assert "not have any submitted applications yet" in prompts[1].lower()

    # 3. Retrieve conversation history
    history_res = client.get("/api/candidate/chat/history", headers=headers)
    assert history_res.status_code == 200
    history = history_res.json()
    assert len(history) == 4  # 2 user messages + 2 assistant messages
    assert history[0]["role"] == "user"
    assert history[1]["role"] == "assistant"
    assert history[2]["role"] == "user"
    assert history[3]["role"] == "assistant"

    history_page = client.get("/api/candidate/chat/history?limit=2&offset=2", headers=headers)
    assert history_page.status_code == 200
    assert [item["role"] for item in history_page.json()] == ["user", "assistant"]
    assert history_page.json()[0]["content"] == "How does automated proctoring work on SkillSphere?"

    # 4. Clear conversation history
    clear_res = client.delete("/api/candidate/chat/history", headers=headers)
    assert clear_res.status_code == 200
    assert clear_res.json()["status"] == "cleared"

    # Verify history is now empty
    history_after = client.get("/api/candidate/chat/history", headers=headers).json()
    assert len(history_after) == 0


def test_role_aware_chat_uses_ai_and_sends_recent_context(client: TestClient, database, smtp_outbox, monkeypatch):
    prompts = []

    async def fake_ai(prompt, settings):
        prompts.append(prompt)
        return f"AI reply {len(prompts)} tailored to this message."

    monkeypatch.setattr("app.chatbot_router.call_external_llm", fake_ai)
    guest_response = client.post(
        "/api/chat",
        json={
            "message": "How can I improve it?",
            "history": [
                {"role": "user", "content": "I am updating my resume."},
                {"role": "assistant", "content": "What role are you targeting?"},
            ],
        },
    )
    assert guest_response.status_code == 200
    assert guest_response.json()["reply"].startswith("AI reply 1")
    assert "role is guest" in prompts[0]
    assert "I am updating my resume." in prompts[0]
    assert "How can I improve it?" in prompts[0]

    with database() as db:
        db.add(User(
            email="chat-admin@example.com",
            password_hash=hash_password("StrongPass123"),
            full_name="Chat Admin",
            role="admin",
        ))
        db.commit()
    admin_token = login_with_otp(client, smtp_outbox, "chat-admin@example.com", "StrongPass123")["access_token"]
    admin_response = client.post(
        "/api/chat",
        json={"message": "How do I manage users?", "history": []},
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert admin_response.status_code == 200
    assert admin_response.json()["reply"].startswith("AI reply 2")
    assert "role is admin" in prompts[1]
    assert "VERIFIED CANDIDATE DATA" not in prompts[1]

    recruiter_token = register_and_login(client, "chat-recruiter@example.com", "recruiter", smtp_outbox)
    recruiter_response = client.post(
        "/api/chat",
        json={"message": "How do I create a job posting?", "history": []},
        headers={"Authorization": f"Bearer {recruiter_token}"},
    )
    assert recruiter_response.status_code == 200
    assert recruiter_response.json()["reply"].startswith("AI reply 3")
    assert "role is recruiter" in prompts[2]
    assert "VERIFIED CANDIDATE DATA" not in prompts[2]


def test_role_aware_chat_returns_clear_provider_error_when_ai_is_unavailable(client: TestClient, monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, "ai_provider", "gemini")
    monkeypatch.setattr(settings, "ai_api_key", "")
    monkeypatch.setattr(settings, "gemini_api_key", "")
    monkeypatch.setattr(settings, "ai_model", "")
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    jobs_response = client.post("/api/chat", json={"message": "How do I find published jobs?"})
    resume_response = client.post("/api/chat", json={"message": "How should I improve my resume?"})
    assert jobs_response.status_code == resume_response.status_code == 503
    assert "not configured" in jobs_response.json()["detail"]
    assert "not configured" in resume_response.json()["detail"]


def test_chat_route_returns_clear_error_when_gemini_fails(client: TestClient, monkeypatch):
    async def failed_ai(prompt, settings):
        raise ChatbotAIError("Gemini API request failed (HTTP 503).")

    monkeypatch.setattr("app.chatbot_router.call_external_llm", failed_ai)
    response = client.post("/api/chat", json={"message": "How do I find a job?"})
    assert response.status_code == 502
    assert response.json()["detail"] == "Gemini API request failed (HTTP 503)."
    assert "API key" not in response.text


def test_gemini_interactions_api_receives_each_prompt_and_returns_model_text(monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, "ai_provider", "gemini")
    monkeypatch.setattr(settings, "ai_api_key", "")
    monkeypatch.setattr(settings, "gemini_api_key", "test-gemini-key")
    monkeypatch.setattr(settings, "ai_model", "")
    requests = []

    class FakeResponse:
        def __init__(self, reply):
            self.reply = reply

        def raise_for_status(self):
            return None

        def json(self):
            return {"output_text": self.reply}

    class FakeAsyncClient:
        def __init__(self, timeout):
            assert timeout == 45.0

        async def __aenter__(self):
            return self

        async def __aexit__(self, exc_type, exc, tb):
            return False

        async def post(self, url, *, headers, json):
            requests.append((url, headers, json))
            return FakeResponse(f"Gemini response {len(requests)}")

    monkeypatch.setattr("app.chatbot_service.httpx.AsyncClient", FakeAsyncClient)
    first = asyncio.run(call_external_llm("User question: how do I find Python jobs?", settings))
    second = asyncio.run(call_external_llm("User question: how can I improve my resume?", settings))

    assert first == "Gemini response 1"
    assert second == "Gemini response 2"
    assert first != second
    assert len(requests) == 2
    for url, headers, body in requests:
        assert url == "https://generativelanguage.googleapis.com/v1beta/interactions"
        assert headers["x-goog-api-key"] == "test-gemini-key"
        assert body["model"] == "gemini-3.8-flash"
        assert body["store"] is False
    assert "Python jobs" in requests[0][2]["input"]
    assert "improve my resume" in requests[1][2]["input"]


def test_gemini_retries_flash_lite_if_default_model_is_overloaded(monkeypatch, caplog):
    settings = get_settings()
    monkeypatch.setattr(settings, "ai_provider", "gemini")
    monkeypatch.setattr(settings, "ai_api_key", "")
    monkeypatch.setattr(settings, "gemini_api_key", "test-gemini-key")
    monkeypatch.setattr(settings, "ai_model", "")
    requests = []

    class SuccessResponse:
        def raise_for_status(self):
            return None

        def json(self):
            return {"steps": [{"type": "model_output", "content": [{"type": "text", "text": "Dynamic Flash-Lite answer."}]}]}

    class OverloadedResponse:
        status_code = 503
        text = '{"error":{"message":"temporarily overloaded"}}'

        def raise_for_status(self):
            request = httpx.Request("POST", "https://generativelanguage.googleapis.com/v1beta/interactions")
            response = httpx.Response(503, text=self.text, request=request)
            raise httpx.HTTPStatusError("503", request=request, response=response)

    class FakeAsyncClient:
        def __init__(self, timeout):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, exc_type, exc, tb):
            return False

        async def post(self, url, *, headers, json):
            requests.append(json)
            if json["model"] == "gemini-3.8-flash":
                return OverloadedResponse()
            return SuccessResponse()

    monkeypatch.setattr("app.chatbot_service.httpx.AsyncClient", FakeAsyncClient)
    reply = asyncio.run(call_external_llm("How do I prepare for an interview?", settings))

    assert reply == "Dynamic Flash-Lite answer."
    assert [request["model"] for request in requests] == ["gemini-3.8-flash", "gemini-3.5-flash-lite"]
    assert "temporarily overloaded" in caplog.text


def test_gemini_retries_flash_lite_after_primary_transport_failure(monkeypatch, caplog):
    settings = get_settings()
    monkeypatch.setattr(settings, "ai_provider", "gemini")
    monkeypatch.setattr(settings, "ai_api_key", "")
    monkeypatch.setattr(settings, "gemini_api_key", "test-gemini-key")
    monkeypatch.setattr(settings, "ai_model", "")
    requested_models = []

    class SuccessResponse:
        def raise_for_status(self):
            return None

        def json(self):
            return {"output_text": "Generated after retry."}

    class FakeAsyncClient:
        def __init__(self, timeout):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, exc_type, exc, tb):
            return False

        async def post(self, url, *, headers, json):
            requested_models.append(json["model"])
            if json["model"] == "gemini-3.8-flash":
                raise httpx.ConnectError("temporary connection failure")
            return SuccessResponse()

    monkeypatch.setattr("app.chatbot_service.httpx.AsyncClient", FakeAsyncClient)
    reply = asyncio.run(call_external_llm("How do I prepare for an interview?", settings))

    assert reply == "Generated after retry."
    assert requested_models == ["gemini-3.8-flash", "gemini-3.5-flash-lite"]
    assert "temporary connection failure" in caplog.text


def test_gemini_api_failure_is_logged_without_key_and_raised_clearly(monkeypatch, caplog):
    settings = get_settings()
    monkeypatch.setattr(settings, "ai_provider", "gemini")
    monkeypatch.setattr(settings, "ai_api_key", "")
    monkeypatch.setattr(settings, "gemini_api_key", "test-gemini-secret")
    monkeypatch.setattr(settings, "ai_model", "gemini-3.8-flash")

    class FakeResponse:
        status_code = 429
        text = '{"error":{"message":"RESOURCE_EXHAUSTED: request quota exceeded"}}'

        def raise_for_status(self):
            request = httpx.Request("POST", "https://generativelanguage.googleapis.com/v1beta/interactions")
            raise httpx.HTTPStatusError("429", request=request, response=httpx.Response(429, text=self.text, request=request))

    class FakeAsyncClient:
        def __init__(self, timeout):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, exc_type, exc, tb):
            return False

        async def post(self, url, *, headers, json):
            return FakeResponse()

    monkeypatch.setattr("app.chatbot_service.httpx.AsyncClient", FakeAsyncClient)
    with pytest.raises(ChatbotAIError, match="HTTP 429"):
        asyncio.run(call_external_llm("Hello Gemini", settings))
    assert "RESOURCE_EXHAUSTED" in caplog.text
    assert "test-gemini-secret" not in caplog.text


def test_candidate_application_tracking_and_timeline(client: TestClient, database, smtp_outbox, monkeypatch):
    """Test recruitment stages (Applied -> Under Review -> Assessment -> Interview -> Final Decision)."""
    async def fake_ai(prompt, settings):
        assert "VERIFIED CANDIDATE DATA" in prompt
        return "Your Senior AI Software Engineer application is at the Selected stage."

    monkeypatch.setattr("app.chatbot_service.call_external_llm", fake_ai)
    rec_headers, job_id = _setup_recruiter_and_job(client, database, smtp_outbox)

    cand_token = register_and_login(client, "candidate-tracking@example.com", "candidate", smtp_outbox)
    cand_headers = {"Authorization": f"Bearer {cand_token}"}

    # 1. Candidate applies for the job
    apply_res = client.post(f"/api/jobs/{job_id}/apply", headers=cand_headers)
    assert apply_res.status_code == 200
    app_id = apply_res.json()["id"]

    # 2. Check tracking - should be in "Applied" stage
    track_res1 = client.get("/api/candidate/applications/tracking", headers=cand_headers)
    assert track_res1.status_code == 200
    tracking1 = track_res1.json()
    assert len(tracking1) == 1
    assert tracking1[0]["current_stage"] == "Applied"
    assert tracking1[0]["current_step_index"] == 0
    timeline1 = tracking1[0]["timeline"]
    assert len(timeline1) == 5
    assert timeline1[0]["status"] in ("completed", "current")
    assert timeline1[1]["status"] == "upcoming"

    # 3. Recruiter moves application to "under_review"
    status_res = client.patch(
        f"/api/recruiter/applications/{app_id}/status",
        json={"status": "under_review"},
        headers=rec_headers,
    )
    assert status_res.status_code == 200

    track_res2 = client.get("/api/candidate/applications/tracking", headers=cand_headers)
    assert track_res2.status_code == 200
    assert track_res2.json()[0]["current_stage"] == "Under Review"
    assert track_res2.json()[0]["current_step_index"] == 1

    # 4. Recruiter schedules interview
    from datetime import timedelta
    from app.core.security import utc_now
    future_time = (utc_now() + timedelta(days=3)).replace(microsecond=0).isoformat()
    iv_res = client.post(
        f"/api/recruiter/applications/{app_id}/interviews",
        json={
            "round_name": "Technical Architecture",
            "scheduled_at": future_time,
            "interview_mode": "online",
            "meeting_link": "https://meet.skillsphere.local/test-arch",
            "send_email": True,
        },
        headers=rec_headers,
    )
    assert iv_res.status_code == 201

    track_res3 = client.get("/api/candidate/applications/tracking", headers=cand_headers)
    assert track_res3.status_code == 200
    assert track_res3.json()[0]["current_stage"] == "Interview"
    assert track_res3.json()[0]["current_step_index"] == 3
    assert len(track_res3.json()[0]["interviews"]) == 1

    # 5. Recruiter selects candidate
    decision_res = client.post(
        f"/api/recruiter/applications/{app_id}/select",
        json={"reason": "Exceptional full-stack architecture skills"},
        headers=rec_headers,
    )
    assert decision_res.status_code == 200

    track_res4 = client.get("/api/candidate/applications/tracking", headers=cand_headers)
    assert track_res4.status_code == 200
    assert track_res4.json()[0]["current_stage"] == "Selected"
    assert track_res4.json()[0]["current_step_index"] == 4

    # 6. Ask Chatbot about status now -> should report Selected!
    chat_res = client.post(
        "/api/candidate/chat",
        json={"message": "What is the status of my applications?"},
        headers=cand_headers,
    )
    assert chat_res.status_code == 200
    chat_reply = chat_res.json()["reply"]
    assert "Senior AI Software Engineer" in chat_reply
    assert "Selected" in chat_reply


def test_candidate_notifications_lifecycle(client: TestClient, database, smtp_outbox):
    """Test notification generation, listing, unread counting, and marking read."""
    rec_headers, job_id = _setup_recruiter_and_job(client, database, smtp_outbox, email="rec-notif@example.com")

    cand_token = register_and_login(client, "candidate-notif@example.com", "candidate", smtp_outbox)
    cand_headers = {"Authorization": f"Bearer {cand_token}"}

    # 1. Candidate applies -> notification generated
    apply_res = client.post(f"/api/jobs/{job_id}/apply", headers=cand_headers)
    assert apply_res.status_code == 200
    app_id = apply_res.json()["id"]

    notifs_res1 = client.get("/api/candidate/notifications", headers=cand_headers)
    assert notifs_res1.status_code == 200
    data1 = notifs_res1.json()
    assert data1["unread_count"] >= 1
    first_notif_id = data1["items"][0]["id"]
    assert data1["items"][0]["is_read"] is False

    # 2. Mark single notification read
    read_res = client.post(f"/api/candidate/notifications/{first_notif_id}/read", headers=cand_headers)
    assert read_res.status_code == 200
    assert read_res.json()["status"] == "ok"

    notifs_res2 = client.get("/api/candidate/notifications", headers=cand_headers)
    assert notifs_res2.json()["unread_count"] == data1["unread_count"] - 1

    # 3. Recruiter updates status -> new notification generated
    client.patch(
        f"/api/recruiter/applications/{app_id}/status",
        json={"status": "under_review"},
        headers=rec_headers,
    )

    notifs_res3 = client.get("/api/candidate/notifications", headers=cand_headers)
    assert notifs_res3.json()["unread_count"] >= 1

    # 4. Mark all as read
    mark_all_res = client.post("/api/candidate/notifications/mark-all-read", headers=cand_headers)
    assert mark_all_res.status_code == 200
    assert mark_all_res.json()["status"] == "ok"

    notifs_res4 = client.get("/api/candidate/notifications", headers=cand_headers)
    assert notifs_res4.json()["unread_count"] == 0


def test_candidate_chatbot_security_and_rbac(client: TestClient, database, smtp_outbox):
    """Test RBAC boundaries and candidate isolation."""
    cand1_token = register_and_login(client, "cand1@example.com", "candidate", smtp_outbox)
    cand1_headers = {"Authorization": f"Bearer {cand1_token}"}

    cand2_token = register_and_login(client, "cand2@example.com", "candidate", smtp_outbox)
    cand2_headers = {"Authorization": f"Bearer {cand2_token}"}

    rec_headers, job_id = _setup_recruiter_and_job(client, database, smtp_outbox, email="rec-rbac@example.com")

    # Recruiter cannot access candidate chatbot -> 403
    rec_chat = client.post("/api/candidate/chat", json={"message": "hello"}, headers=rec_headers)
    assert rec_chat.status_code == 403

    rec_history = client.get("/api/candidate/chat/history", headers=rec_headers)
    assert rec_history.status_code == 403

    # Unauthenticated request -> 401
    anon_chat = client.post("/api/candidate/chat", json={"message": "hello"})
    assert anon_chat.status_code == 401

    # Candidate 1 applies to generate a notification
    client.post(f"/api/jobs/{job_id}/apply", headers=cand1_headers)
    cand1_notifs = client.get("/api/candidate/notifications", headers=cand1_headers).json()
    cand1_notif_id = cand1_notifs["items"][0]["id"]

    # Candidate 2 cannot mark Candidate 1's notification as read -> 404
    cross_read = client.post(f"/api/candidate/notifications/{cand1_notif_id}/read", headers=cand2_headers)
    assert cross_read.status_code == 404
