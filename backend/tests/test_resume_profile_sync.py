import json

from sqlalchemy import select

from app.models import Application, Candidate, CandidateSkill, Company, Job, Resume, ResumeAnalysis, Skill, User
from app.services import extract_resume_fields
from tests.conftest import register_and_login


def _create_job_and_application(client, database, smtp_outbox, suffix="sync"):
    recruiter_token = register_and_login(client, f"{suffix}-recruiter@example.com", "recruiter", smtp_outbox)
    recruiter_headers = {"Authorization": f"Bearer {recruiter_token}"}
    company_response = client.post("/api/companies", headers=recruiter_headers, json={"name": f"{suffix.title()} Company"})
    assert company_response.status_code == 200
    with database() as db:
        company = db.get(Company, company_response.json()["id"])
        company.is_approved = True
        db.commit()
    job_response = client.post("/api/jobs", headers=recruiter_headers, json={
        "title": "Python API Engineer",
        "description": "Build production Python APIs and services.",
        "location": "Remote",
        "employment_type": "full_time",
        "experience_min": 0,
        "experience_max": 4,
        "skills": ["Python", "Docker"],
    })
    assert job_response.status_code == 201
    job_id = job_response.json()["id"]
    with database() as db:
        db.get(Job, job_id).status = "published"
        db.commit()
    candidate_token = register_and_login(client, f"{suffix}-candidate@example.com", "candidate", smtp_outbox)
    candidate_headers = {"Authorization": f"Bearer {candidate_token}"}
    application_response = client.post(f"/api/jobs/{job_id}/apply", headers=candidate_headers)
    assert application_response.status_code in {200, 201}
    return candidate_headers, recruiter_headers, job_id, application_response.json()["id"]


def test_resume_extraction_includes_explicit_profile_fields():
    extracted = extract_resume_fields(
        """Alex Morgan
alex.morgan@example.test
+1 415 555 0123
Location: San Francisco, CA
Professional Summary
Backend engineer focused on Python services.
Technical Skills
Python, FastAPI
Languages
English, Spanish
LinkedIn: https://linkedin.com/in/alex-morgan
Portfolio: https://alexmorgan.dev
Experience
API Engineer at Acme
"""
    )
    assert extracted["full_name"] == "Alex Morgan"
    assert extracted["email"] == "alex.morgan@example.test"
    assert extracted["location"] == "San Francisco, CA"
    assert "Backend engineer" in extracted["summary"]
    assert {"Python", "FastAPI"}.issubset(set(extracted["skills"]))
    assert extracted["languages"] == ["English", "Spanish"]
    assert extracted["linkedin_url"].startswith("https://linkedin.com/")
    assert extracted["portfolio_url"] == "https://alexmorgan.dev"


def test_candidate_resume_sync_requires_confirmation_preserves_unapproved_fields_and_refreshes_ats(
    client, database, smtp_outbox
):
    candidate_headers, recruiter_headers, job_id, application_id = _create_job_and_application(client, database, smtp_outbox)
    with database() as db:
        candidate = db.scalar(select(Candidate).join(User).where(User.email == "sync-candidate@example.com"))
        candidate.phone = "Existing phone"
        candidate.location = "Existing location"
        original_status = db.get(Application, application_id).status
        db.commit()

    document_response = client.post("/api/resume-studio/documents", headers=candidate_headers, json={
        "title": "Reviewed Resume",
        "content": {
            "personal_info": {
                "full_name": "Alex Morgan", "email": "alex@example.test", "phone": "New phone",
                "location": "New location", "headline": "API Engineer",
                "linkedin_url": "https://linkedin.com/in/alex",
            },
            "summary": "Python API engineer",
            "skills": ["Python", "python", "FastAPI"],
            "education": [{"degree": "BSc", "institution": "North College", "year": "2022"}],
            "experience": [], "projects": [], "certifications": [], "languages": ["English", "english"],
            "portfolio_url": "https://alex.example",
        },
    })
    assert document_response.status_code == 201
    document_id = document_response.json()["id"]
    sync_payload = {
        "source_type": "studio",
        "source_id": document_id,
        "approved_fields": ["full_name", "skills", "location", "languages", "linkedin_url"],
        "values": {
            "full_name": "Alex M. Morgan",  # candidate edits the preview before confirming
            "skills": ["Python", "python", "FastAPI"],
            "location": "New location",
            "languages": ["English", "english"],
            "linkedin_url": "https://linkedin.com/in/alex",
            "contact_email": "alex@example.test",
            "phone": "New phone",
        },
    }
    first_sync = client.post("/api/resume-studio/profile-sync", headers=candidate_headers, json=sync_payload)
    assert first_sync.status_code == 200, first_sync.text
    assert first_sync.json()["already_synced"] is False
    assert first_sync.json()["ats_refreshed"] is True
    assert first_sync.json()["updated_applications"][0]["application_id"] == application_id

    with database() as db:
        candidate = db.scalar(select(Candidate).join(User).where(User.email == "sync-candidate@example.com"))
        application = db.get(Application, application_id)
        assert candidate.user.full_name == "Alex M. Morgan"
        assert candidate.phone == "Existing phone"  # unapproved resume phone never overwrote the profile
        assert candidate.location == "New location"
        assert json.loads(candidate.languages) == ["English"]
        assert candidate.linkedin_url == "https://linkedin.com/in/alex"
        names = {link.skill.name for link in candidate.skills}
        assert names == {"Python", "FastAPI"}
        assert application.match_score is not None
        assert application.status == original_status  # ATS refresh never auto-shortlists.
        analysis = db.scalar(select(ResumeAnalysis).where(ResumeAnalysis.application_id == application_id))
        assert analysis is not None
        assert "Python" in json.loads(analysis.matched_skills)
        assert "Docker" in json.loads(analysis.missing_skills)
        assert "FastAPI" not in json.loads(analysis.missing_skills)
    board = client.get("/api/pipeline/board", headers=recruiter_headers).json()
    card = next(card for stage in board["stages"] for card in stage["cards"] if card["id"] == application_id)
    assert card["match_score"] == first_sync.json()["updated_applications"][0]["match_score"]

    repeated = client.post("/api/resume-studio/profile-sync", headers=candidate_headers, json=sync_payload)
    assert repeated.status_code == 200
    assert repeated.json()["already_synced"] is True
    assert repeated.json()["ats_refreshed"] is False


def test_resume_profile_sync_rejects_unowned_source_and_incomplete_data(client, database, smtp_outbox):
    owner_token = register_and_login(client, "resume-owner@example.com", "candidate", smtp_outbox)
    owner_headers = {"Authorization": f"Bearer {owner_token}"}
    other_token = register_and_login(client, "resume-other@example.com", "candidate", smtp_outbox)
    other_headers = {"Authorization": f"Bearer {other_token}"}
    document = client.post("/api/resume-studio/documents", headers=owner_headers, json={
        "title": "Owner resume", "content": {"skills": []},
    })
    assert document.status_code == 201
    payload = {
        "source_type": "studio", "source_id": document.json()["id"],
        "approved_fields": ["skills"], "values": {"skills": []},
    }
    assert client.post("/api/resume-studio/profile-sync", headers=other_headers, json=payload).status_code == 404
    assert client.post("/api/resume-studio/profile-sync", headers=owner_headers, json=payload).status_code == 422


def test_processed_uploaded_resume_can_be_synced_after_approval(client, database, smtp_outbox):
    token = register_and_login(client, "uploaded-sync-candidate@example.com", "candidate", smtp_outbox)
    headers = {"Authorization": f"Bearer {token}"}
    client.get("/api/candidates/me", headers=headers)
    with database() as db:
        candidate = db.scalar(select(Candidate).join(User).where(User.email == "uploaded-sync-candidate@example.com"))
        resume = Resume(
            candidate_id=candidate.id,
            original_filename="actual-resume.pdf",
            stored_filename="actual-resume-test.pdf",
            file_path="unused-test-path",
            mime_type="application/pdf",
            processing_status="processed",
            extracted_data=json.dumps({"full_name": "Morgan Lee", "location": "Pune", "skills": ["Python"]}),
        )
        db.add(resume)
        db.commit()
        resume_id = resume.id
    response = client.post("/api/resume-studio/profile-sync", headers=headers, json={
        "source_type": "upload", "source_id": resume_id,
        "approved_fields": ["full_name", "location", "skills"],
        "values": {"full_name": "Morgan Lee", "location": "Pune", "skills": ["Python"]},
    })
    assert response.status_code == 200, response.text
    profile = client.get("/api/candidates/me", headers=headers).json()
    assert profile["full_name"] == "Morgan Lee"
    assert profile["location"] == "Pune"
    assert profile["skills"] == ["Python"]


def test_resume_profile_sync_database_failure_returns_error_without_persisting(
    client, database, smtp_outbox, monkeypatch
):
    from sqlalchemy.exc import SQLAlchemyError
    from sqlalchemy.orm import Session

    token = register_and_login(client, "database-failure-candidate@example.com", "candidate", smtp_outbox)
    headers = {"Authorization": f"Bearer {token}"}
    document = client.post("/api/resume-studio/documents", headers=headers, json={
        "title": "Resume", "content": {"personal_info": {"full_name": "Changed Name"}},
    })
    assert document.status_code == 201

    def fail_commit(_self):
        raise SQLAlchemyError("database unavailable")

    original_commit = Session.commit
    monkeypatch.setattr(Session, "commit", fail_commit)
    response = client.post("/api/resume-studio/profile-sync", headers=headers, json={
        "source_type": "studio", "source_id": document.json()["id"],
        "approved_fields": ["full_name"], "values": {"full_name": "Changed Name"},
    })
    assert response.status_code == 503
    assert "Profile sync could not be saved" in response.json()["detail"]
    monkeypatch.setattr(Session, "commit", original_commit)
    profile = client.get("/api/candidates/me", headers=headers).json()
    assert profile["full_name"] == "Test Candidate"


def test_resume_profile_sync_ats_failure_rolls_back_profile(client, database, smtp_outbox, monkeypatch):
    candidate_headers, _, _, _ = _create_job_and_application(client, database, smtp_outbox, suffix="sync-failure")
    with database() as db:
        user = db.scalar(select(User).where(User.email == "sync-failure-candidate@example.com"))
        before = user.full_name
    document = client.post("/api/resume-studio/documents", headers=candidate_headers, json={
        "title": "Resume", "content": {"personal_info": {"full_name": "Changed Name"}},
    })
    assert document.status_code == 201

    def fail_matching(*_args, **_kwargs):
        raise RuntimeError("matching unavailable")

    monkeypatch.setattr("app.recruitment_workflow_router.evaluate_candidate_job_match", fail_matching)
    response = client.post("/api/resume-studio/profile-sync", headers=candidate_headers, json={
        "source_type": "studio", "source_id": document.json()["id"],
        "approved_fields": ["full_name"], "values": {"full_name": "Changed Name"},
    })
    assert response.status_code == 503
    assert "No changes were saved" in response.json()["detail"]
    with database() as db:
        user = db.scalar(select(User).where(User.email == "sync-failure-candidate@example.com"))
        assert user.full_name == before
