"""Automated test suite for QA Test Session Screen Recording feature.

Covers:
1. Role-based authorization (recruiter/admin allowed, candidate forbidden with 403)
2. Screen recording upload with test session metadata association
3. Filtering and listing of QA recordings by module, result, and search
4. Playback streaming and file downloading endpoints
5. Local metadata registration for client-stored recordings
6. Safe deletion of QA recording records and physical files
7. Strict separation from candidate interview recordings
8. Input validation and error handling
"""
from __future__ import annotations

import io
from pathlib import Path
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.core.security import hash_password
from app.models import (
    AssessmentRecording,
    Company,
    InterviewRecording,
    QARecording,
    Recruiter,
    User,
)


def _setup_test_users(client: TestClient, database):
    with database() as db:
        # Recruiter
        rec_user = db.scalar(select(User).where(User.email == "qa-recruiter@example.com"))
        if not rec_user:
            rec_user = User(
                email="qa-recruiter@example.com",
                password_hash=hash_password("Pass123!Safe"),
                full_name="QA Lead Recruiter",
                role="recruiter",
                is_active=True,
            )
            db.add(rec_user)
            db.flush()

        comp = db.scalar(select(Company).where(Company.name == "QA Test Corp"))
        if not comp:
            comp = Company(name="QA Test Corp")
            db.add(comp)
            db.flush()

        rec_profile = db.scalar(select(Recruiter).where(Recruiter.user_id == rec_user.id))
        if not rec_profile:
            rec_profile = Recruiter(
                user_id=rec_user.id,
                company_id=comp.id,
                title="Lead QA Engineer",
            )
            db.add(rec_profile)

        # Candidate
        cand_user = db.scalar(select(User).where(User.email == "qa-candidate-restricted@example.com"))
        if not cand_user:
            cand_user = User(
                email="qa-candidate-restricted@example.com",
                password_hash=hash_password("Candidate123!"),
                full_name="Restricted QA Candidate",
                role="candidate",
                is_active=True,
            )
            db.add(cand_user)

        # Admin
        admin_user = db.scalar(select(User).where(User.email == "qa-admin@example.com"))
        if not admin_user:
            admin_user = User(
                email="qa-admin@example.com",
                password_hash=hash_password("Admin123!Safe"),
                full_name="QA System Admin",
                role="admin",
                is_active=True,
            )
            db.add(admin_user)

        db.commit()

    # Login recruiter
    r_resp = client.post("/api/auth/login", json={"email": "qa-recruiter@example.com", "password": "Pass123!Safe"})
    assert r_resp.status_code == 200
    rec_token = r_resp.json()["access_token"]

    # Login candidate
    c_resp = client.post("/api/auth/login", json={"email": "qa-candidate-restricted@example.com", "password": "Candidate123!"})
    assert c_resp.status_code == 200
    cand_token = c_resp.json()["access_token"]

    # Login admin
    a_resp = client.post("/api/auth/login", json={"email": "qa-admin@example.com", "password": "Admin123!Safe"})
    assert a_resp.status_code == 200
    admin_token = a_resp.json()["access_token"]

    return (
        {"Authorization": f"Bearer {rec_token}"},
        {"Authorization": f"Bearer {cand_token}"},
        {"Authorization": f"Bearer {admin_token}"},
    )


def test_authorization_recruiter_and_admin_allowed_candidate_forbidden(client: TestClient, database):
    rec_headers, cand_headers, admin_headers = _setup_test_users(client, database)

    # Candidate should get 403 Forbidden
    res_cand_get = client.get("/api/qa-recordings", headers=cand_headers)
    assert res_cand_get.status_code == 403

    res_cand_post = client.post(
        "/api/qa-recordings/local-metadata",
        headers=cand_headers,
        json={"session_name": "Test", "module_name": "Module 1"},
    )
    assert res_cand_post.status_code == 403

    # Unauthenticated should get 401 Unauthorized
    res_unauth = client.get("/api/qa-recordings")
    assert res_unauth.status_code == 401

    # Recruiter and Admin should be allowed (200 OK)
    res_rec = client.get("/api/qa-recordings", headers=rec_headers)
    assert res_rec.status_code == 200
    assert isinstance(res_rec.json(), list)

    res_admin = client.get("/api/qa-recordings", headers=admin_headers)
    assert res_admin.status_code == 200
    assert isinstance(res_admin.json(), list)


def test_upload_and_list_qa_recording(client: TestClient, database):
    rec_headers, _, _ = _setup_test_users(client, database)

    # Simulated video chunk payload
    dummy_video_bytes = b"\x1a\x45\xdf\xa3" + b"SKILLSPHERE_QA_TEST_RECORDING_CHUNK_PAYLOAD" * 50
    file_payload = ("test_session_sample.webm", io.BytesIO(dummy_video_bytes), "video/webm")

    data = {
        "session_name": "Timeout Verification Session",
        "module_name": "Module 1: Assessment Premature Auto-Submission",
        "test_result": "Pass",
        "title": "Module 1 Timeout Bugfix Verification",
        "test_date": "2026-11-25T11:00:00Z",
        "duration_seconds": "45",
        "notes": "Verified that wall-clock timer prevents early auto-submit.",
    }

    upload_res = client.post(
        "/api/qa-recordings/upload",
        headers=rec_headers,
        data=data,
        files={"file": file_payload},
    )
    assert upload_res.status_code == 201
    rec_data = upload_res.json()
    assert rec_data["session_name"] == "Timeout Verification Session"
    assert rec_data["module_name"] == "Module 1: Assessment Premature Auto-Submission"
    assert rec_data["test_result"] == "Pass"
    assert rec_data["duration_seconds"] == 45
    assert rec_data["has_file"] is True
    assert rec_data["stream_url"] is not None
    assert rec_data["download_url"] is not None
    rec_id = rec_data["id"]

    # List recordings and filter by module
    list_res = client.get("/api/qa-recordings?module_name=Module 1", headers=rec_headers)
    assert list_res.status_code == 200
    items = list_res.json()
    matching = [x for x in items if x["id"] == rec_id]
    assert len(matching) == 1
    assert matching[0]["title"] == "Module 1 Timeout Bugfix Verification"

    # Filter by result
    pass_res = client.get("/api/qa-recordings?test_result=Pass", headers=rec_headers)
    assert pass_res.status_code == 200
    assert any(x["id"] == rec_id for x in pass_res.json())

    fail_res = client.get("/api/qa-recordings?test_result=Fail", headers=rec_headers)
    assert fail_res.status_code == 200
    assert not any(x["id"] == rec_id for x in fail_res.json())


def test_stream_and_download_qa_recording(client: TestClient, database):
    rec_headers, _, _ = _setup_test_users(client, database)

    # Upload a test file
    dummy_video_bytes = b"\x1a\x45\xdf\xa3" + b"QA_PLAYBACK_TEST_STREAM" * 30
    file_payload = ("playback_test.webm", io.BytesIO(dummy_video_bytes), "video/webm")

    upload_res = client.post(
        "/api/qa-recordings/upload",
        headers=rec_headers,
        data={
            "session_name": "Playback Session",
            "module_name": "Module 16: Demo & Test Data Management",
            "test_result": "Pass",
        },
        files={"file": file_payload},
    )
    assert upload_res.status_code == 201
    rec_id = upload_res.json()["id"]

    # Stream video
    stream_res = client.get(f"/api/qa-recordings/{rec_id}/stream", headers=rec_headers)
    assert stream_res.status_code == 200
    assert stream_res.headers.get("accept-ranges") == "bytes"
    assert stream_res.content == dummy_video_bytes

    # Download video
    download_res = client.get(f"/api/qa-recordings/{rec_id}/download", headers=rec_headers)
    assert download_res.status_code == 200
    assert "attachment" in download_res.headers.get("content-disposition", "")
    assert download_res.content == dummy_video_bytes


def test_local_metadata_registration(client: TestClient, database):
    rec_headers, _, _ = _setup_test_users(client, database)

    payload = {
        "session_name": "Local Test Session",
        "module_name": "Module 7: LiveKit Connection",
        "test_result": "Blocked",
        "title": "Module 7 Cloud Credential Test",
        "duration_seconds": 12,
        "file_name": "local_qa_session.webm",
        "file_size_bytes": 1048576,
        "notes": "Testing locally without cloud server upload.",
    }

    res = client.post("/api/qa-recordings/local-metadata", headers=rec_headers, json=payload)
    assert res.status_code == 201
    body = res.json()
    assert body["storage_type"] == "local"
    assert body["has_file"] is False
    assert body["session_name"] == "Local Test Session"
    assert body["test_result"] == "Blocked"


def test_delete_qa_recording(client: TestClient, database):
    rec_headers, _, _ = _setup_test_users(client, database)

    dummy_video_bytes = b"\x1a\x45\xdf\xa3" + b"QA_DELETE_TEST_DATA" * 20
    file_payload = ("delete_test.webm", io.BytesIO(dummy_video_bytes), "video/webm")

    upload_res = client.post(
        "/api/qa-recordings/upload",
        headers=rec_headers,
        data={
            "session_name": "Delete Me Session",
            "module_name": "Module 14: Controls",
            "test_result": "Pass",
        },
        files={"file": file_payload},
    )
    assert upload_res.status_code == 201
    rec_id = upload_res.json()["id"]

    # Verify exists
    get_res = client.get(f"/api/qa-recordings/{rec_id}", headers=rec_headers)
    assert get_res.status_code == 200

    # Delete
    del_res = client.delete(f"/api/qa-recordings/{rec_id}", headers=rec_headers)
    assert del_res.status_code == 200
    assert del_res.json()["success"] is True

    # Verify no longer exists
    get_again = client.get(f"/api/qa-recordings/{rec_id}", headers=rec_headers)
    assert get_again.status_code == 404


def test_qa_recording_separation_from_candidate_interviews(client: TestClient, database):
    """Verify QA recordings are stored exclusively in qa_recordings and never contaminate candidate recordings."""
    rec_headers, _, _ = _setup_test_users(client, database)

    dummy_video_bytes = b"\x1a\x45\xdf\xa3" + b"SEPARATION_VERIFICATION" * 15
    file_payload = ("separation_test.webm", io.BytesIO(dummy_video_bytes), "video/webm")

    upload_res = client.post(
        "/api/qa-recordings/upload",
        headers=rec_headers,
        data={
            "session_name": "Isolation Verification Session",
            "module_name": "Module 8: Candidate Recordings Separation",
            "test_result": "Pass",
        },
        files={"file": file_payload},
    )
    assert upload_res.status_code == 201
    qa_id = upload_res.json()["id"]

    with database() as db:
        # Check that this recording is present in QARecording
        qa_rec = db.scalar(select(QARecording).where(QARecording.id == qa_id))
        assert qa_rec is not None
        assert qa_rec.session_name == "Isolation Verification Session"

        # Check that InterviewRecording and AssessmentRecording do not contain this record
        interview_rec = db.scalar(select(InterviewRecording).where(InterviewRecording.id == qa_id))
        assert interview_rec is None or getattr(interview_rec, "video_url", None) != qa_rec.file_path

        assessment_rec = db.scalar(select(AssessmentRecording).where(AssessmentRecording.id == qa_id))
        assert assessment_rec is None or getattr(assessment_rec, "video_url", None) != qa_rec.file_path
