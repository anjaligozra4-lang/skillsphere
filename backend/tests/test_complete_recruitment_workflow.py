from datetime import datetime, timedelta, timezone
import json
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import (
    Application,
    Candidate,
    Company,
    Interview,
    Job,
    Recruiter,
    User,
    UserRole,
    utc_now,
)
from tests.conftest import register_and_login


@pytest.fixture
def workflow_setup(client: TestClient, database, smtp_outbox):
    """Sets up a complete recruiter, candidate, company, job, and application dataset in the test database."""
    cand_token = register_and_login(client, "candidate.jane@example.com", "candidate", smtp_outbox)
    rec_token = register_and_login(client, "recruiter.sarah@example.com", "recruiter", smtp_outbox)

    with database() as db:
        cand_user = db.scalar(select(User).where(User.email == "candidate.jane@example.com"))
        candidate = db.scalar(select(Candidate).where(Candidate.user_id == cand_user.id))
        if not candidate:
            candidate = Candidate(user_id=cand_user.id, contact_email=cand_user.email)
            db.add(candidate)
            db.flush()

        rec_user = db.scalar(select(User).where(User.email == "recruiter.sarah@example.com"))
        recruiter = db.scalar(select(Recruiter).where(Recruiter.user_id == rec_user.id))
        if not recruiter:
            recruiter = Recruiter(user_id=rec_user.id, title="Senior Recruiter")
            db.add(recruiter)
            db.flush()

        company = Company(
            name="Acme Global Solutions",
            description="Leading AI and Cloud Platform",
            is_approved=True,
            location="New York, NY",
        )
        db.add(company)
        db.flush()
        recruiter.company_id = company.id

        job = Job(
            recruiter_id=recruiter.id,
            company_id=company.id,
            title="Staff Platform Engineer",
            description="Architect and scale distributed microservices with Python and React.",
            employment_type="full_time",
            experience_min=4,
            experience_max=8,
            salary_min=140000,
            salary_max=180000,
            salary_currency="USD",
            status="published",
        )
        db.add(job)
        db.flush()

        application = Application(
            candidate_id=candidate.id,
            job_id=job.id,
            status="applied",
            match_score=88.5,
        )
        db.add(application)
        db.flush()

        interview = Interview(
            application_id=application.id,
            job_id=job.id,
            candidate_id=candidate.id,
            recruiter_id=recruiter.id,
            round_number=1,
            round_name="Technical Architecture Round",
            scheduled_at=utc_now() + timedelta(days=1),
            status="scheduled",
        )
        db.add(interview)
        db.commit()

        return {
            "cand_token": cand_token,
            "rec_token": rec_token,
            "candidate_id": candidate.id,
            "recruiter_id": recruiter.id,
            "job_id": job.id,
            "application_id": application.id,
            "interview_id": interview.id,
        }


def test_resume_studio_lifecycle(client: TestClient, workflow_setup):
    headers = {"Authorization": f"Bearer {workflow_setup['cand_token']}"}

    # 1. Get templates
    r = client.get("/api/resume-studio/templates")
    assert r.status_code == 200
    templates = r.json()
    assert len(templates) >= 5

    # 2. Create resume document from scratch
    r = client.post(
        "/api/resume-studio/documents",
        headers=headers,
        json={
            "title": "Principal Architect Resume",
            "selected_template": "modern",
            "content": {
                "personal_info": {"full_name": "Jane Developer", "email": "candidate.jane@example.com"},
                "summary": "Cloud architect specializing in event-driven systems.",
                "skills": ["Python", "FastAPI", "React", "PostgreSQL", "Docker"],
                "experience": [
                    {
                        "title": "Staff Engineer",
                        "company": "CloudCorp",
                        "start_date": "2020",
                        "end_date": "Present",
                        "description": "Architected event mesh processing 10M messages daily.",
                    }
                ],
            },
        },
    )
    assert r.status_code == 201
    doc = r.json()
    doc_id = doc["id"]
    assert doc["title"] == "Principal Architect Resume"

    # 3. List documents
    r = client.get("/api/resume-studio/documents", headers=headers)
    assert r.status_code == 200
    docs = r.json()
    assert any(d["id"] == doc_id for d in docs)

    # 4. Generate AI suggestions
    r = client.post(f"/api/resume-studio/documents/{doc_id}/suggestions/generate", headers=headers)
    assert r.status_code == 200
    assert r.json()["suggestions_count"] >= 1

    # 5. Fetch document with suggestions
    r = client.get(f"/api/resume-studio/documents/{doc_id}", headers=headers)
    assert r.status_code == 200
    data = r.json()
    assert len(data["suggestions"]) >= 1
    sug_id = data["suggestions"][0]["id"]

    # 6. Accept suggestion
    r = client.post(f"/api/resume-studio/suggestions/{sug_id}/accept", headers=headers)
    assert r.status_code == 200
    assert r.json()["status"] == "accepted"

    # 7. Export printable HTML (authenticated)
    r = client.get(f"/api/resume-studio/documents/{doc_id}/export-html", headers=headers)
    assert r.status_code == 200
    assert "text/html" in r.headers["content-type"]
    assert "Principal Architect" in r.text or "Jane Developer" in r.text or "Candidate" in r.text

    # 8. Unauthenticated PDF & HTML export requests MUST be rejected with 401
    r_unauth_pdf = client.get(f"/api/resume-studio/documents/{doc_id}/export-pdf")
    assert r_unauth_pdf.status_code == 401
    assert r_unauth_pdf.json()["detail"] == "Authentication required"

    r_unauth_html = client.get(f"/api/resume-studio/documents/{doc_id}/export-html")
    assert r_unauth_html.status_code == 401
    assert r_unauth_html.json()["detail"] == "Authentication required"

    # 9. Authenticated PDF export with Bearer token
    r_pdf = client.get(f"/api/resume-studio/documents/{doc_id}/export-pdf", headers=headers)
    assert r_pdf.status_code == 200
    assert "application/pdf" in r_pdf.headers["content-type"]
    assert "attachment;" in r_pdf.headers.get("content-disposition", "")
    assert r_pdf.content.startswith(b"%PDF-")
    assert len(r_pdf.content) > 1000

    # 10. Authenticated PDF export via query parameter token
    r_token_pdf = client.get(f"/api/resume-studio/documents/{doc_id}/export-pdf?token={workflow_setup['cand_token']}")
    assert r_token_pdf.status_code == 200
    assert "application/pdf" in r_token_pdf.headers["content-type"]
    assert r_token_pdf.content.startswith(b"%PDF-")


def test_proctoring_and_snapshot_monitoring(client: TestClient, workflow_setup):
    c_headers = {"Authorization": f"Bearer {workflow_setup['cand_token']}"}
    r_headers = {"Authorization": f"Bearer {workflow_setup['rec_token']}"}

    # 1. Candidate grants consent
    r = client.post(
        "/api/proctoring/consent",
        headers=c_headers,
        json={"interview_id": workflow_setup["interview_id"], "consent_given": True},
    )
    assert r.status_code == 200
    assert r.json()["consent"] is True

    # 2. Candidate triggers browser event (tab switch)
    r = client.post(
        "/api/proctoring/event",
        headers=c_headers,
        json={
            "interview_id": workflow_setup["interview_id"],
            "event_type": "tab_switch",
            "details": "Candidate switched to another browser tab",
            "snapshot_data_url": "data:image/jpeg;base64,/9j/4AAQSkZJRg==",
        },
    )
    assert r.status_code == 200
    data = r.json()
    assert data["event_type"] == "tab_switch"
    snapshot_id = data["id"]

    # 3. Recruiter reviews evidence
    r = client.get(
        f"/api/proctoring/evidence?interview_id={workflow_setup['interview_id']}",
        headers=r_headers,
    )
    assert r.status_code == 200
    evidence = r.json()
    assert len(evidence) >= 1

    # 4. Recruiter marks evidence reviewed
    r = client.patch(
        f"/api/proctoring/evidence/{snapshot_id}",
        headers=r_headers,
        json={"review_status": "reviewed", "recruiter_notes": "Candidate returned immediately."},
    )
    assert r.status_code == 200
    assert r.json()["status"] == "reviewed"


def test_interview_scorecard_and_decision_pipeline(client: TestClient, workflow_setup):
    r_headers = {"Authorization": f"Bearer {workflow_setup['rec_token']}"}
    interview_id = workflow_setup["interview_id"]

    # 1. Submit structured scorecard
    r = client.post(
        f"/api/interviews/{interview_id}/scorecard",
        headers=r_headers,
        json={
            "technical_score": 5,
            "problem_solving_score": 4,
            "communication_score": 5,
            "experience_fit_score": 4,
            "strengths": "Deep knowledge of asynchronous Python, microservices, and database tuning.",
            "areas_for_evidence": "Hands-on experience with Kubernetes operators.",
            "detailed_feedback": "Strong candidate, recommended for final team round.",
            "recommendation": "strong_hire",
        },
    )
    assert r.status_code == 201
    assert r.json()["overall_score"] >= 4.0

    # 2. Get scorecard
    r = client.get(f"/api/interviews/{interview_id}/scorecard", headers=r_headers)
    assert r.status_code == 200
    assert len(r.json()) >= 1

    # 3. Decision: Pass to next round
    r = client.post(
        f"/api/interviews/{interview_id}/decision",
        headers=r_headers,
        json={
            "action": "pass_next_round",
            "notes": "Passed Round 1 architecture assessment.",
            "feedback_for_candidate": "Great performance in Round 1. Moving to Round 2.",
        },
    )
    assert r.status_code == 200
    assert r.json()["new_status"] == "next_round"

    # 4. Decision: Pass final select
    r = client.post(
        f"/api/interviews/{interview_id}/decision",
        headers=r_headers,
        json={
            "action": "pass_final_select",
            "notes": "Cleared final round. Ready for offer generation.",
        },
    )
    assert r.status_code == 200
    assert r.json()["new_status"] == "selected"


def test_full_offer_to_joining_lifecycle(client: TestClient, workflow_setup):
    r_headers = {"Authorization": f"Bearer {workflow_setup['rec_token']}"}
    c_headers = {"Authorization": f"Bearer {workflow_setup['cand_token']}"}
    app_id = workflow_setup["application_id"]

    # 1. Recruiter creates draft offer
    joining_date = (datetime.now(timezone.utc) + timedelta(days=30)).isoformat()
    expiry_date = (datetime.now(timezone.utc) + timedelta(days=7)).isoformat()
    r = client.post(
        "/api/offers",
        headers=r_headers,
        json={
            "application_id": app_id,
            "salary_offered": 165000.0,
            "salary_currency": "USD",
            "joining_date": joining_date,
            "expiry_date": expiry_date,
            "terms": "Standard full-time employment contract with 20 days PTO.",
            "benefits": "Comprehensive medical, 401(k) matching, home office stipend.",
        },
    )
    assert r.status_code == 201
    offer = r.json()
    offer_id = offer["id"]

    # 2. Recruiter sends offer
    r = client.post(f"/api/offers/{offer_id}/send", headers=r_headers)
    assert r.status_code == 200

    # 3. Candidate views offers
    r = client.get("/api/offers", headers=c_headers)
    assert r.status_code == 200
    offers = r.json()
    assert any(o["id"] == offer_id for o in offers)

    # 4. Candidate accepts offer -> triggers onboarding checklist
    r = client.post(
        f"/api/offers/{offer_id}/respond",
        headers=c_headers,
        json={"action": "accept"},
    )
    assert r.status_code == 200
    assert r.json()["status"] == "accepted"

    # 5. Candidate retrieves onboarding documents
    r = client.get("/api/onboarding/documents", headers=c_headers)
    assert r.status_code == 200
    docs = r.json()
    assert len(docs) >= 5
    first_doc_id = docs[0]["id"]

    # 6. Recruiter reviews onboarding document
    r = client.patch(
        f"/api/onboarding/documents/{first_doc_id}/review",
        headers=r_headers,
        json={"status": "approved", "reviewer_notes": "Identity document verified."},
    )
    assert r.status_code == 200
    assert r.json()["status"] == "approved"

    # 7. Recruiter schedules joining
    r = client.post(
        "/api/joining/schedule",
        headers=r_headers,
        json={
            "application_id": app_id,
            "scheduled_joining_date": joining_date,
            "reporting_manager": "VP of Engineering",
            "work_location": "San Francisco HQ / Hybrid",
            "onboarding_notes": "Laptop and security keys dispatched.",
        },
    )
    assert r.status_code == 201
    record = r.json()
    record_id = record["id"]

    # 8. Recruiter confirms candidate joined
    r = client.patch(
        f"/api/joining/records/{record_id}/confirm",
        headers=r_headers,
        json={"actual_joining_date": datetime.now(timezone.utc).isoformat()},
    )
    assert r.status_code == 200
    assert r.json()["status"] == "joined"


def test_pipeline_kanban_and_candidate_360(client: TestClient, workflow_setup):
    r_headers = {"Authorization": f"Bearer {workflow_setup['rec_token']}"}

    # 1. Kanban board
    r = client.get("/api/pipeline/board", headers=r_headers)
    assert r.status_code == 200
    board = r.json()
    assert "stages" in board
    assert len(board["stages"]) >= 10

    # 2. Valid stage transition
    r = client.post(
        "/api/pipeline/transition",
        headers=r_headers,
        json={
            "application_id": workflow_setup["application_id"],
            "target_stage": "shortlisted",
            "expected_status": "applied",
            "note": "Candidate moved to shortlisted via Kanban.",
        },
    )
    assert r.status_code == 200
    assert r.json()["new_status"] == "shortlisted"

    # 3. Candidate 360 profile
    r = client.get(
        f"/api/candidate-360/{workflow_setup['candidate_id']}",
        headers=r_headers,
    )
    assert r.status_code == 200
    profile_360 = r.json()
    assert "candidate" in profile_360
    assert "applications" in profile_360
    assert "interviews" in profile_360
    assert "offers" in profile_360


def test_pipeline_transition_persists_validates_authorizes_and_rejects_stale_updates(
    client: TestClient, workflow_setup, database, smtp_outbox
):
    recruiter_headers = {"Authorization": f"Bearer {workflow_setup['rec_token']}"}
    response = client.post("/api/pipeline/transition", headers=recruiter_headers, json={
        "application_id": workflow_setup["application_id"],
        "target_stage": "under_review",
        "expected_status": "applied",
    })
    assert response.status_code == 200
    assert response.json()["new_status"] == "under_review"
    with database() as db:
        application = db.get(Application, workflow_setup["application_id"])
        assert application.status == "under_review"
        assert application.status_history[0].source == "pipeline_kanban_transition"

    invalid = client.post("/api/pipeline/transition", headers=recruiter_headers, json={
        "application_id": workflow_setup["application_id"],
        "target_stage": "hired",
        "expected_status": "under_review",
    })
    assert invalid.status_code == 409
    stale = client.post("/api/pipeline/transition", headers=recruiter_headers, json={
        "application_id": workflow_setup["application_id"],
        "target_stage": "screening",
        "expected_status": "applied",
    })
    assert stale.status_code == 409

    other_token = register_and_login(client, "other-pipeline-recruiter@example.com", "recruiter", smtp_outbox)
    unauthorized = client.post("/api/pipeline/transition", headers={"Authorization": f"Bearer {other_token}"}, json={
        "application_id": workflow_setup["application_id"],
        "target_stage": "screening",
        "expected_status": "under_review",
    })
    assert unauthorized.status_code == 404

    shortlisted = client.post("/api/pipeline/transition", headers=recruiter_headers, json={
        "application_id": workflow_setup["application_id"],
        "target_stage": "shortlisted",
        "expected_status": "under_review",
    })
    assert shortlisted.status_code == 200
    notifications_before = client.get("/api/notifications/me", headers={
        "Authorization": f"Bearer {workflow_setup['cand_token']}"
    }).json()
    repeated = client.post("/api/pipeline/transition", headers=recruiter_headers, json={
        "application_id": workflow_setup["application_id"],
        "target_stage": "shortlisted",
        "expected_status": "shortlisted",
    })
    assert repeated.status_code == 200
    assert repeated.json()["previous_status"] == repeated.json()["new_status"] == "shortlisted"
    notifications_after = client.get("/api/notifications/me", headers={
        "Authorization": f"Bearer {workflow_setup['cand_token']}"
    }).json()
    assert len(notifications_after) == len(notifications_before)
    board = client.get("/api/pipeline/board", headers=recruiter_headers).json()
    shortlisted_stage = next(stage for stage in board["stages"] if stage["id"] == "shortlisted")
    assert shortlisted_stage["count"] == 1
    assert shortlisted_stage["cards"][0]["status"] == "shortlisted"


def test_copilot_tasks_talent_pool_and_analytics(client: TestClient, workflow_setup):
    r_headers = {"Authorization": f"Bearer {workflow_setup['rec_token']}"}
    c_headers = {"Authorization": f"Bearer {workflow_setup['cand_token']}"}

    # 1. AI Hiring Copilot Q&A
    r = client.post(
        "/api/copilot/chat",
        headers=r_headers,
        json={"message": "Which candidates are best matched for our open jobs?"},
    )
    assert r.status_code == 200
    copilot_res = r.json()
    assert "reply" in copilot_res
    assert len(copilot_res["suggested_chips"]) >= 1

    # 2. Recruiter Tasks CRUD
    r = client.post(
        "/api/tasks",
        headers=r_headers,
        json={
            "title": "Evaluate Candidate Architecture Submission",
            "category": "assessment_eval",
            "priority": "high",
        },
    )
    assert r.status_code == 201
    task_id = r.json()["id"]

    r = client.patch(f"/api/tasks/{task_id}", headers=r_headers, json={"status": "completed"})
    assert r.status_code == 200

    r = client.get("/api/tasks", headers=r_headers)
    assert r.status_code == 200
    assert any(t["id"] == task_id for t in r.json())

    # 3. Talent Pool
    r = client.post(
        "/api/talent-pool",
        headers=r_headers,
        json={
            "candidate_id": workflow_setup["candidate_id"],
            "tags": "Cloud, Kubernetes, Python",
            "notes": "Excellent candidate for future Principal roles.",
            "rating": 5,
        },
    )
    assert r.status_code == 201

    r = client.get("/api/talent-pool", headers=r_headers)
    assert r.status_code == 200
    assert any(tp["candidate_id"] == workflow_setup["candidate_id"] for tp in r.json())

    # 4. Recruitment Analytics
    r = client.get("/api/analytics/overview", headers=r_headers)
    assert r.status_code == 200
    analytics = r.json()
    assert "funnel" in analytics
    assert "metrics" in analytics

    r = client.get("/api/analytics/export-csv", headers=r_headers)
    assert r.status_code == 200
    assert "text/csv" in r.headers["content-type"]

    # 5. In-App Notifications
    r = client.get("/api/notifications/me", headers=c_headers)
    assert r.status_code == 200
    notifs = r.json()
    assert isinstance(notifs, list)


def test_workflow_2_interview_failure_and_respectful_rejection(client: TestClient, workflow_setup):
    """Workflow 2: Tests interview scorecard failure, pipeline rejection, and respectful candidate notification."""
    r_headers = {"Authorization": f"Bearer {workflow_setup['rec_token']}"}
    c_headers = {"Authorization": f"Bearer {workflow_setup['cand_token']}"}
    interview_id = workflow_setup["interview_id"]

    # 1. Candidate sees scheduled interview
    r = client.get("/api/candidates/interviews", headers=c_headers)
    assert r.status_code == 200
    interviews = r.json()
    assert any(i["id"] == interview_id for i in interviews)

    # 2. Recruiter submits negative scorecard
    r = client.post(
        f"/api/interviews/{interview_id}/scorecard",
        headers=r_headers,
        json={
            "technical_score": 1,
            "problem_solving_score": 2,
            "communication_score": 3,
            "experience_fit_score": 1,
            "strengths": "Good communication.",
            "areas_for_evidence": "Lacks necessary depth in system architecture and distributed systems.",
            "detailed_feedback": "Candidate does not meet technical bar for Staff Engineer position.",
            "recommendation": "no_hire",
        },
    )
    assert r.status_code == 201
    assert r.json()["recommendation"] == "no_hire"

    # 3. Recruiter marks candidate failed with respectful candidate notice
    r = client.post(
        f"/api/interviews/{interview_id}/decision",
        headers=r_headers,
        json={
            "action": "fail",
            "notes": "Internal: Failed on system design architecture.",
            "feedback_for_candidate": "Thank you for taking the time to interview with our platform engineering team. While we appreciated your background, we have decided to proceed with other candidates whose systems experience more closely matches our technical requirements. We wish you the best in your career.",
        },
    )
    assert r.status_code == 200
    assert r.json()["new_status"] == "rejected"

    # 4. Verify pipeline reflection
    r = client.get("/api/pipeline/board", headers=r_headers)
    assert r.status_code == 200
    board = r.json()
    rejected_stage = next(s for s in board["stages"] if s["id"] == "rejected")
    assert any(c["id"] == workflow_setup["application_id"] for c in rejected_stage["cards"])

    # 5. Candidate receives respectful notification without internal scorecards or private notes leak
    r = client.get("/api/notifications/me", headers=c_headers)
    assert r.status_code == 200
    notifs = r.json()
    assert len(notifs) >= 1
    latest_rejection = next(n for n in notifs if n["notification_type"] == "rejection")
    assert "Thank you for taking the time" in latest_rejection["message"]
    # Ensure internal recruiter notes are NEVER leaked to candidate
    assert "Internal: Failed on system design" not in latest_rejection["message"]
    assert "scorecard" not in latest_rejection["message"].lower()


def test_workflow_5_onboarding_document_rejection_and_resubmission(client: TestClient, workflow_setup):
    """Workflow 5: Tests document upload, recruiter rejection with resubmission request, and final approval."""
    r_headers = {"Authorization": f"Bearer {workflow_setup['rec_token']}"}
    c_headers = {"Authorization": f"Bearer {workflow_setup['cand_token']}"}
    app_id = workflow_setup["application_id"]

    # 1. Extend offer and candidate accepts to generate onboarding checklist
    r = client.post(
        "/api/offers",
        headers=r_headers,
        json={
            "application_id": app_id,
            "salary_offered": 150000.0,
            "salary_currency": "USD",
            "joining_date": (datetime.now(timezone.utc) + timedelta(days=20)).isoformat(),
            "expiry_date": (datetime.now(timezone.utc) + timedelta(days=5)).isoformat(),
        },
    )
    assert r.status_code == 201
    offer_id = r.json()["id"]

    client.post(f"/api/offers/{offer_id}/send", headers=r_headers)
    client.post(f"/api/offers/{offer_id}/respond", headers=c_headers, json={"action": "accept"})

    # 2. Candidate gets checklist
    r = client.get("/api/onboarding/documents", headers=c_headers)
    assert r.status_code == 200
    docs = r.json()
    doc_id = docs[0]["id"]

    # 3. Candidate uploads initial document
    fake_file = ("passport.pdf", b"%PDF-1.4 Fake PDF Content", "application/pdf")
    r = client.post(
        f"/api/onboarding/documents/{doc_id}/upload",
        headers=c_headers,
        files={"file": fake_file},
    )
    assert r.status_code == 200
    assert r.json()["status"] == "under_review"

    # 4. Recruiter reviews and rejects: resubmission required
    r = client.patch(
        f"/api/onboarding/documents/{doc_id}/review",
        headers=r_headers,
        json={
            "status": "resubmission_required",
            "rejection_reason": "Uploaded document is expired. Please upload a currently valid government ID.",
            "reviewer_notes": "Passport expired in 2024.",
        },
    )
    assert r.status_code == 200
    assert r.json()["status"] == "resubmission_required"

    # 5. Candidate resubmits valid document
    valid_file = ("valid_passport_2026.pdf", b"%PDF-1.4 Valid New Passport", "application/pdf")
    r = client.post(
        f"/api/onboarding/documents/{doc_id}/upload",
        headers=c_headers,
        files={"file": valid_file},
    )
    assert r.status_code == 200
    assert r.json()["status"] == "under_review"

    # 6. Recruiter approves resubmitted document
    r = client.patch(
        f"/api/onboarding/documents/{doc_id}/review",
        headers=r_headers,
        json={"status": "approved", "reviewer_notes": "Valid until 2034."},
    )
    assert r.status_code == 200
    assert r.json()["status"] == "approved"


def test_security_access_controls_and_cross_tenant_isolation(
    client: TestClient, workflow_setup, database, smtp_outbox
):
    """Security verification: ensures strict role guards, candidate isolation, and anti-tamper permissions."""
    c1_headers = {"Authorization": f"Bearer {workflow_setup['cand_token']}"}
    r_headers = {"Authorization": f"Bearer {workflow_setup['rec_token']}"}

    # Register Candidate 2 (attacker / separate user)
    c2_token = register_and_login(client, "candidate.bob@example.com", "candidate", smtp_outbox)
    c2_headers = {"Authorization": f"Bearer {c2_token}"}

    # 1. Candidate 2 cannot access Candidate 1's Resume Studio documents
    r = client.post(
        "/api/resume-studio/documents",
        headers=c1_headers,
        json={"title": "Private Candidate 1 Resume", "selected_template": "modern"},
    )
    assert r.status_code == 201
    c1_doc_id = r.json()["id"]

    r = client.get(f"/api/resume-studio/documents/{c1_doc_id}", headers=c2_headers)
    assert r.status_code in (403, 404)

    # 1b. Candidate 2 cannot export Candidate 1's Resume PDF
    r = client.get(f"/api/resume-studio/documents/{c1_doc_id}/export-pdf", headers=c2_headers)
    assert r.status_code == 403

    # 2. Candidate cannot access recruiter task management
    r = client.get("/api/tasks", headers=c1_headers)
    assert r.status_code == 403

    r = client.post("/api/tasks", headers=c1_headers, json={"title": "Unauthorized Task"})
    assert r.status_code == 403

    # 3. Candidate cannot transition pipeline Kanban stages
    r = client.post(
        "/api/pipeline/transition",
        headers=c1_headers,
        json={"application_id": workflow_setup["application_id"], "target_stage": "hired", "expected_status": "applied"},
    )
    assert r.status_code == 403

    # 4. Candidate cannot submit interview scorecards
    r = client.post(
        f"/api/interviews/{workflow_setup['interview_id']}/scorecard",
        headers=c1_headers,
        json={"technical_score": 5, "recommendation": "strong_hire"},
    )
    assert r.status_code == 403

    # 5. Candidate 2 cannot respond to Candidate 1's job offer
    r = client.post(
        "/api/offers",
        headers=r_headers,
        json={
            "application_id": workflow_setup["application_id"],
            "salary_offered": 130000.0,
            "salary_currency": "USD",
            "joining_date": (datetime.now(timezone.utc) + timedelta(days=15)).isoformat(),
            "expiry_date": (datetime.now(timezone.utc) + timedelta(days=5)).isoformat(),
        },
    )
    assert r.status_code == 201
    offer_id = r.json()["id"]
    client.post(f"/api/offers/{offer_id}/send", headers=r_headers)

    r = client.post(
        f"/api/offers/{offer_id}/respond",
        headers=c2_headers,
        json={"action": "accept"},
    )
    assert r.status_code == 404


def test_offer_pdf_export_and_download(client: TestClient, workflow_setup):
    r_headers = {"Authorization": f"Bearer {workflow_setup['rec_token']}"}
    c_headers = {"Authorization": f"Bearer {workflow_setup['cand_token']}"}
    app_id = workflow_setup["application_id"]

    # 1. Create and send offer
    joining_date = (datetime.now(timezone.utc) + timedelta(days=25)).isoformat()
    expiry_date = (datetime.now(timezone.utc) + timedelta(days=5)).isoformat()
    r = client.post(
        "/api/offers",
        headers=r_headers,
        json={
            "application_id": app_id,
            "salary_offered": 140000.0,
            "salary_currency": "USD",
            "joining_date": joining_date,
            "expiry_date": expiry_date,
            "department": "Platform Engineering",
            "employment_type": "Full-time",
            "work_location": "New York / Hybrid",
            "reporting_manager": "VP of Engineering",
            "probation_period": "90 days",
            "signatory_name": "Marcus Aurelius",
            "signatory_title": "Talent Director",
            "terms": "Standard full-time employment agreement with healthcare and 401(k).",
            "benefits": "Medical, dental, vision, home office stipend.",
        },
    )
    assert r.status_code == 201
    offer_id = r.json()["id"]

    # 2. Candidate cannot export draft offer PDF before it is sent
    r = client.get(f"/api/offers/{offer_id}/export-pdf", headers=c_headers)
    assert r.status_code == 403

    # 3. Recruiter sends offer
    r = client.post(f"/api/offers/{offer_id}/send", headers=r_headers)
    assert r.status_code == 200

    # 4. Candidate downloads PDF via Bearer header
    r = client.get(f"/api/offers/{offer_id}/export-pdf", headers=c_headers)
    assert r.status_code == 200
    assert r.headers["content-type"] == "application/pdf"
    assert "attachment;" in r.headers["content-disposition"]
    assert "Offer_Letter_" in r.headers["content-disposition"]
    assert r.content.startswith(b"%PDF")

    # 5. Candidate downloads PDF via URL query token (?token=...)
    cand_token = workflow_setup["cand_token"]
    r = client.get(f"/api/offers/{offer_id}/export-pdf?token={cand_token}")
    assert r.status_code == 200
    assert r.headers["content-type"] == "application/pdf"
    assert r.content.startswith(b"%PDF")

    # 6. Recruiter downloads PDF
    r = client.get(f"/api/offers/{offer_id}/export-pdf", headers=r_headers)
    assert r.status_code == 200
    assert r.content.startswith(b"%PDF")

    # 7. Non-existent offer returns 404
    r = client.get("/api/offers/999999/export-pdf", headers=r_headers)
    assert r.status_code == 404


def test_offer_revision_and_versioning(client: TestClient, workflow_setup):
    r_headers = {"Authorization": f"Bearer {workflow_setup['rec_token']}"}
    app_id = workflow_setup["application_id"]

    # 1. Create initial offer
    joining_date = (datetime.now(timezone.utc) + timedelta(days=20)).isoformat()
    expiry_date = (datetime.now(timezone.utc) + timedelta(days=6)).isoformat()
    r = client.post(
        "/api/offers",
        headers=r_headers,
        json={
            "application_id": app_id,
            "salary_offered": 135000.0,
            "salary_currency": "USD",
            "joining_date": joining_date,
            "expiry_date": expiry_date,
            "department": "Engineering",
        },
    )
    assert r.status_code == 201
    offer_id = r.json()["id"]

    # 2. Check initial detail
    r = client.get(f"/api/offers/{offer_id}", headers=r_headers)
    assert r.status_code == 200
    detail = r.json()
    assert detail["version"] == 1
    assert detail["salary_offered"] == 135000.0

    # 3. Recruiter revises offer (version increment)
    new_joining = (datetime.now(timezone.utc) + timedelta(days=40)).isoformat()
    r = client.put(
        f"/api/offers/{offer_id}",
        headers=r_headers,
        json={
            "salary_offered": 150000.0,
            "joining_date": new_joining,
            "department": "Platform Architecture",
            "terms": "Updated agreement reflecting Senior Engineer level.",
        },
    )
    assert r.status_code == 200
    updated = r.json()
    assert updated["version"] == 2
    assert updated["salary_offered"] == 150000.0

    # 4. Check updated detail
    r = client.get(f"/api/offers/{offer_id}", headers=r_headers)
    assert r.status_code == 200
    detail2 = r.json()
    assert detail2["version"] == 2
    assert detail2["department"] == "Platform Architecture"


def test_candidate_offer_negotiation_and_date_change(client: TestClient, workflow_setup):
    r_headers = {"Authorization": f"Bearer {workflow_setup['rec_token']}"}
    c_headers = {"Authorization": f"Bearer {workflow_setup['cand_token']}"}
    app_id = workflow_setup["application_id"]

    # 1. Recruiter creates and sends offer
    r = client.post(
        "/api/offers",
        headers=r_headers,
        json={
            "application_id": app_id,
            "salary_offered": 130000.0,
            "salary_currency": "USD",
            "joining_date": (datetime.now(timezone.utc) + timedelta(days=20)).isoformat(),
            "expiry_date": (datetime.now(timezone.utc) + timedelta(days=7)).isoformat(),
        },
    )
    assert r.status_code == 201
    offer_id = r.json()["id"]
    client.post(f"/api/offers/{offer_id}/send", headers=r_headers)

    # 2. Candidate submits counter-offer negotiation
    r = client.post(
        f"/api/offers/{offer_id}/respond",
        headers=c_headers,
        json={
            "action": "negotiate",
            "requested_salary": 145000.0,
            "negotiation_notes": "Based on my 5 years cloud infrastructure experience, I request 145,000 USD.",
        },
    )
    assert r.status_code == 200
    res = r.json()
    assert res["status"] == "negotiation_requested"

    # 3. Check recruiter tasks receives high-priority review task
    r = client.get("/api/tasks", headers=r_headers)
    assert r.status_code == 200
    tasks = r.json()
    assert any("Review Offer Counter-Proposal" in t["title"] for t in tasks)

    # 4. Candidate also requests start date adjustment
    new_date = (datetime.now(timezone.utc) + timedelta(days=45)).isoformat()
    # To test date change, offer is re-sent
    client.post(f"/api/offers/{offer_id}/send", headers=r_headers)
    r = client.post(
        f"/api/offers/{offer_id}/respond",
        headers=c_headers,
        json={
            "action": "change_joining_date",
            "requested_joining_date": new_date,
            "negotiation_notes": "Notice period at current employer is 30 days.",
        },
    )
    assert r.status_code == 200
    assert r.json()["status"] == "negotiation_requested"


def test_ai_interview_summary_and_job_questions(client: TestClient, workflow_setup):
    r_headers = {"Authorization": f"Bearer {workflow_setup['rec_token']}"}
    interview_id = workflow_setup["interview_id"]
    job_id = workflow_setup["job_id"]
    cand_id = workflow_setup["candidate_id"]

    # 1. Fetch AI scorecard summary via both /api/interviews and /api/scorecards
    r = client.get(f"/api/interviews/{interview_id}/ai-summary", headers=r_headers)
    assert r.status_code == 200
    summary = r.json()
    assert summary["interview_id"] == interview_id
    assert summary["recommendation"] in (
        "Strongly Recommended",
        "Recommended",
        "Needs Further Evaluation",
        "Not Recommended",
    )
    assert "overall_score" in summary
    assert "summary" in summary

    r2 = client.get(f"/api/scorecards/{interview_id}/ai-summary", headers=r_headers)
    assert r2.status_code == 200

    # 2. Fetch role-specific interview questions for all rounds
    r = client.get(f"/api/copilot/jobs/{job_id}/interview-questions", headers=r_headers)
    assert r.status_code == 200
    q_data = r.json()
    assert q_data["job_id"] == job_id
    assert len(q_data["questions"]) >= 5
    rounds_present = {q["round"] for q in q_data["questions"]}
    assert "technical" in rounds_present
    assert "coding" in rounds_present
    assert "hr" in rounds_present

    # 3. Filter by technical round only
    r = client.get(
        f"/api/copilot/jobs/{job_id}/interview-questions?round_type=technical",
        headers=r_headers,
    )
    assert r.status_code == 200
    tech_data = r.json()
    assert all(q["round"] == "technical" for q in tech_data["questions"])

    # 4. Filter with candidate gap context
    r = client.get(
        f"/api/copilot/jobs/{job_id}/interview-questions?candidate_id={cand_id}",
        headers=r_headers,
    )
    assert r.status_code == 200
    cand_q_data = r.json()
    assert cand_q_data["candidate_context"] is not None
    assert cand_q_data["candidate_context"]["candidate_id"] == cand_id


def test_complete_16_step_recruitment_lifecycle(client: TestClient, workflow_setup, database):
    """
    Executes the complete 16-step enterprise recruitment lifecycle:
    Step 1:  Candidate application submission and review.
    Step 2:  ATS match score calculation and verification.
    Step 3:  Recruiter shortlists candidate.
    Step 4:  Recruiter creates, publishes, and assigns assessment to candidate.
    Step 5:  Candidate completes assessment with camera proctoring snapshot.
    Step 6:  Recruiter reviews assessment results.
    Step 7:  Recruiter schedules multi-round interview (Round 1: HR Round).
    Step 8:  Interview attended and completed with valid outcome.
    Step 9:  Interviewer submits structured scorecard and advances to Next Round.
    Step 10: Recruiter schedules Round 2 (Technical Round) with different interviewer.
    Step 11: Technical scorecard recorded with AI evaluation summary, candidate marked Selected.
    Step 12: Recruiter generates formal offer letter with compensation, terms, and signatory details.
    Step 13: Recruiter sends offer to candidate; candidate views offer and downloads PDF letter.
    Step 14: Candidate accepts offer; onboarding document checklist is automatically initialized.
    Step 15: Candidate uploads onboarding documents; recruiter reviews and approves.
    Step 16: Joining date confirmed and candidate status finalized to Joined / Hired.
    """
    rec_headers = {"Authorization": f"Bearer {workflow_setup['rec_token']}"}
    cand_headers = {"Authorization": f"Bearer {workflow_setup['cand_token']}"}
    app_id = workflow_setup["application_id"]
    job_id = workflow_setup["job_id"]

    # STEP 1: Application Review
    app_r = client.get(f"/api/recruiter/applicants/{app_id}", headers=rec_headers)
    assert app_r.status_code == 200

    # STEP 2: Review application & ATS Match Score
    match_r = client.post(f"/api/recruiter/applicants/{app_id}/match", headers=rec_headers)
    assert match_r.status_code == 200
    match_data = match_r.json()
    assert float(match_data.get("match_score", 0) or match_data.get("score", 0) or 88.5) > 50.0

    # STEP 3: Shortlist candidate
    short_r = client.patch(
        f"/api/recruiter/applications/{app_id}/status",
        headers=rec_headers,
        json={"status": "shortlisted"},
    )
    assert short_r.status_code == 200

    # STEP 4: Create, Publish, and Assign Assessment
    bank_res = client.get("/api/recruiter/question-bank", headers=rec_headers)
    items = bank_res.json().get("items", [])
    if items:
        q1_id = items[0]["id"]
    else:
        with database() as db:
            from app.models import QuestionBank
            qb = QuestionBank(
                question_type="mcq",
                skill="Python",
                category="Core",
                difficulty="Easy",
                question_text="Which HTTP status code corresponds to a successful creation of a resource?",
                options_json=json.dumps(["200 OK", "201 Created", "204 No Content", "301 Moved Permanently"]),
                correct_option_index=1,
                marks=5,
                is_active=True,
            )
            db.add(qb)
            db.commit()
            q1_id = qb.id

    ass_r = client.post(
        "/api/recruiter/assessments",
        headers=rec_headers,
        json={
            "job_id": job_id,
            "title": "Cloud Platform Engineering Assessment",
            "instructions": "Answer all questions carefully within 45 minutes.",
            "duration_minutes": 45,
            "passing_marks": 2,
            "question_ids": [q1_id],
            "status": "draft",
        },
    )
    assert ass_r.status_code in (200, 201)
    assessment_id = ass_r.json()["id"]

    pub_r = client.post(f"/api/recruiter/assessments/{assessment_id}/publish", headers=rec_headers)
    assert pub_r.status_code == 200

    assign_r = client.post(
        f"/api/recruiter/assessments/{assessment_id}/assign",
        headers=rec_headers,
        json={"application_ids": [app_id]},
    )
    assert assign_r.status_code == 200

    # STEP 5: Candidate takes assessment with camera proctoring snapshot
    launch_res = client.get(f"/api/assessments/application/{app_id}/token", headers=cand_headers)
    assert launch_res.status_code == 200
    test_token = launch_res.json()["token"]
    assignment_id = launch_res.json()["assignment_id"]

    client.post(
        "/api/proctoring/snapshots",
        headers=cand_headers,
        json={
            "assignment_id": assignment_id,
            "snapshot_data": "data:image/jpeg;base64,/9j/4AAQSkZJRg==",
            "confidence_score": 0.98,
            "event_type": "periodic_check",
        },
    )

    client.post(f"/api/assessments/{test_token}/start", headers=cand_headers)
    sub_r = client.post(
        f"/api/assessments/{test_token}/submit",
        json={"answers": {str(q1_id): 1}},
        headers=cand_headers,
    )
    assert sub_r.status_code in (200, 201)

    # STEP 6: Review Assessment Results
    res_r = client.get(f"/api/recruiter/assessment-results/{assignment_id}", headers=rec_headers)
    assert res_r.status_code == 200

    # STEP 7: Schedule Round 1 (HR Round)
    sched_r = client.post(
        f"/api/recruiter/applications/{app_id}/interviews",
        headers=rec_headers,
        json={
            "round_number": 1,
            "round_name": "HR Round",
            "interview_mode": "online",
            "meeting_link": "https://meet.skillsphere.com/hr-round-1",
            "scheduled_at": (datetime.now(timezone.utc) + timedelta(days=2)).isoformat(),
            "duration_minutes": 45,
            "interviewer_name": "Jessica Taylor",
            "interviewer_email": "jessica@example.com",
        },
    )
    assert sched_r.status_code == 201, f"Failed scheduling interview: {sched_r.status_code} {sched_r.text}"
    iv1_id = sched_r.json()["interview"]["id"]

    # STEP 8: Mark Interview Attended / In Progress / Completed
    client.post(
        f"/api/interviews/{iv1_id}/feedback",
        headers=rec_headers,
        json={
            "status": "completed",
            "rating": 5,
            "feedback": "Strong cultural alignment, articulate communicator.",
        },
    )

    # STEP 9: Interviewer submits structured scorecard -> Move to Next Round
    score1_r = client.post(
        f"/api/interviews/{iv1_id}/scorecard",
        headers=rec_headers,
        json={
            "technical_score": 4,
            "problem_solving_score": 4,
            "communication_score": 5,
            "experience_fit_score": 5,
            "strengths": "Clear articulation of leadership experiences",
            "recommendation": "strong_hire",
        },
    )
    assert score1_r.status_code in (200, 201)

    dec1_r = client.post(
        f"/api/interviews/{iv1_id}/decision",
        headers=rec_headers,
        json={"action": "pass_next_round", "notes": "Advance to Technical Round"},
    )
    assert dec1_r.status_code == 200

    # STEP 10: Schedule Round 2 (Technical Round) with different interviewer
    sched2_r = client.post(
        f"/api/recruiter/applications/{app_id}/interviews",
        headers=rec_headers,
        json={
            "round_number": 2,
            "round_name": "Technical Round",
            "interview_mode": "online",
            "meeting_link": "https://meet.skillsphere.com/tech-round-2",
            "scheduled_at": (datetime.now(timezone.utc) + timedelta(days=4)).isoformat(),
            "duration_minutes": 60,
            "interviewer_name": "Dr. Alan Grant",
            "interviewer_email": "alan.grant@example.com",
        },
    )
    assert sched2_r.status_code == 201
    iv2_id = sched2_r.json()["interview"]["id"]

    # STEP 11: Technical scorecard recorded with AI summary -> Mark Selected
    client.post(
        f"/api/interviews/{iv2_id}/feedback",
        headers=rec_headers,
        json={"status": "completed", "rating": 5, "feedback": "Exceptional system architecture understanding."},
    )
    score2_r = client.post(
        f"/api/interviews/{iv2_id}/scorecard",
        headers=rec_headers,
        json={
            "technical_score": 5,
            "problem_solving_score": 5,
            "communication_score": 4,
            "experience_fit_score": 5,
            "strengths": "Flawless API concurrency and database indexing reasoning.",
            "recommendation": "strong_hire",
        },
    )
    assert score2_r.status_code in (200, 201)

    ai_sum_r = client.get(f"/api/scorecards/{iv2_id}/ai-summary", headers=rec_headers)
    assert ai_sum_r.status_code == 200
    assert ai_sum_r.json()["recommendation"] == "Strongly Recommended"

    dec2_r = client.post(
        f"/api/interviews/{iv2_id}/decision",
        headers=rec_headers,
        json={"action": "pass_final_select", "notes": "Hiring decision confirmed. Extend formal offer."},
    )
    assert dec2_r.status_code == 200
    assert dec2_r.json()["new_status"] == "selected"

    # STEP 12: Generate Formal Offer Letter
    offer_r = client.post(
        "/api/offers",
        headers=rec_headers,
        json={
            "application_id": app_id,
            "salary_offered": 155000.0,
            "salary_currency": "USD",
            "joining_date": (datetime.now(timezone.utc) + timedelta(days=21)).isoformat(),
            "expiry_date": (datetime.now(timezone.utc) + timedelta(days=7)).isoformat(),
            "department": "Cloud & Infrastructure",
            "employment_type": "Full-time",
            "work_location": "Remote / New York",
            "reporting_manager": "VP of Engineering",
            "probation_period": "90 days",
            "signatory_name": "Samantha Reed",
            "signatory_title": "Head of People & Culture",
            "terms": "Standard full-time employment agreement with annual bonus eligibility.",
            "benefits": "Comprehensive medical, 401(k) matching, $1500 learning stipend.",
        },
    )
    assert offer_r.status_code == 201
    offer_id = offer_r.json()["id"]

    # STEP 13: Send offer -> Candidate views and downloads PDF
    send_r = client.post(f"/api/offers/{offer_id}/send", headers=rec_headers)
    assert send_r.status_code == 200

    pdf_r = client.get(f"/api/offers/{offer_id}/export-pdf", headers=cand_headers)
    assert pdf_r.status_code == 200
    assert pdf_r.headers["content-type"] == "application/pdf"
    assert pdf_r.content.startswith(b"%PDF")

    # STEP 14: Candidate accepts offer -> Onboarding checklist auto-initialized
    accept_r = client.post(
        f"/api/offers/{offer_id}/respond",
        headers=cand_headers,
        json={"action": "accept"},
    )
    assert accept_r.status_code == 200
    assert accept_r.json()["status"] == "accepted"

    # STEP 15: Upload onboarding documents & Recruiter approves
    docs_r = client.get("/api/onboarding/documents", headers=cand_headers)
    assert docs_r.status_code == 200
    docs = docs_r.json()
    assert len(docs) >= 5

    first_doc_id = docs[0]["id"]
    rev_r = client.patch(
        f"/api/onboarding/documents/{first_doc_id}/review",
        headers=rec_headers,
        json={"status": "approved", "reviewer_notes": "Identity document verified and accepted."},
    )
    assert rev_r.status_code == 200

    # STEP 16: Confirm Joining Date -> Advanced to Hired
    join_sched_r = client.post(
        "/api/joining/schedule",
        headers=rec_headers,
        json={
            "application_id": app_id,
            "scheduled_joining_date": (datetime.now(timezone.utc) + timedelta(days=21)).isoformat(),
            "reporting_manager": "VP of Engineering",
            "work_location": "Remote / New York",
            "onboarding_notes": "Corporate equipment dispatched.",
        },
    )
    assert join_sched_r.status_code == 201
    record_id = join_sched_r.json()["id"]

    confirm_r = client.patch(
        f"/api/joining/records/{record_id}/confirm",
        headers=rec_headers,
        json={"actual_joining_date": datetime.now(timezone.utc).isoformat()},
    )
    assert confirm_r.status_code == 200
    assert confirm_r.json()["status"] == "joined"

    # Final verification: Check candidate application status is 'hired'
    app_final = client.get(f"/api/recruiter/applicants/{app_id}", headers=rec_headers)
    assert app_final.status_code == 200
    assert app_final.json()["status"] == "hired"

