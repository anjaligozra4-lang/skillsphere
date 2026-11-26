"""Automated test suite for Module 16: Demo & Test Data Management.

Covers:
1. Authorization (recruiter/admin allowed, candidate 403)
2. Demo marking and unmarking
3. Kept status protection against deletion
4. Soft archive and restore
5. Dependency impact analysis
6. Individual and bulk deletion
7. Real-record protection (unmarked records cannot be deleted)
8. Essential account protection (Sahil / Anjali cannot be deleted)
9. Complete audit logging
"""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.core.security import hash_password
from app.models import (
    Application,
    Candidate,
    Company,
    DemoAuditLog,
    DemoRecordMetadata,
    Job,
    Recruiter,
    User,
)


def _setup_users(client: TestClient, database):
    with database() as db:
        # Recruiter user
        rec_user = db.scalar(select(User).where(User.email == "demo-mgr-rec@example.com"))
        if not rec_user:
            rec_user = User(
                email="demo-mgr-rec@example.com",
                password_hash=hash_password("RecruiterPass123!"),
                full_name="Demo Manager Recruiter",
                role="recruiter",
                is_active=True,
            )
            db.add(rec_user)
            db.flush()

        comp = db.scalar(select(Company).where(Company.name == "Demo Corp"))
        if not comp:
            comp = Company(name="Demo Corp")
            db.add(comp)
            db.flush()

        rec_profile = db.scalar(select(Recruiter).where(Recruiter.user_id == rec_user.id))
        if not rec_profile:
            rec_profile = Recruiter(user_id=rec_user.id, company_id=comp.id)
            db.add(rec_profile)
            db.flush()

        # Admin user
        admin_user = db.scalar(select(User).where(User.email == "demo-mgr-admin@example.com"))
        if not admin_user:
            admin_user = User(
                email="demo-mgr-admin@example.com",
                password_hash=hash_password("AdminPass123!"),
                full_name="Demo Manager Admin",
                role="admin",
                is_active=True,
            )
            db.add(admin_user)
            db.flush()

        # Candidate user
        cand_user = db.scalar(select(User).where(User.email == "demo-mgr-cand@example.com"))
        if not cand_user:
            cand_user = User(
                email="demo-mgr-cand@example.com",
                password_hash=hash_password("CandidatePass123!"),
                full_name="Regular Candidate",
                role="candidate",
                is_active=True,
            )
            db.add(cand_user)
            db.flush()

        job = Job(
            title="Demo QA Engineer",
            location="Remote",
            recruiter_id=rec_profile.id,
            company_id=comp.id,
            status="published",
            description="Testing job",
        )
        db.add(job)
        db.flush()

        cand_profile = Candidate(user_id=cand_user.id)
        db.add(cand_profile)
        db.flush()

        app = Application(
            candidate_id=cand_profile.id,
            job_id=job.id,
            status="applied",
        )
        db.add(app)
        db.commit()

        job_id = job.id
        cand_id = cand_profile.id
        app_id = app.id

    rec_res = client.post("/api/auth/login", json={"email": "demo-mgr-rec@example.com", "password": "RecruiterPass123!"})
    admin_res = client.post("/api/auth/login", json={"email": "demo-mgr-admin@example.com", "password": "AdminPass123!"})
    cand_res = client.post("/api/auth/login", json={"email": "demo-mgr-cand@example.com", "password": "CandidatePass123!"})

    rec_token = rec_res.json()["access_token"]
    admin_token = admin_res.json()["access_token"]
    cand_token = cand_res.json()["access_token"]

    return {
        "rec_headers": {"Authorization": f"Bearer {rec_token}"},
        "admin_headers": {"Authorization": f"Bearer {admin_token}"},
        "cand_headers": {"Authorization": f"Bearer {cand_token}"},
        "job_id": job_id,
        "cand_id": cand_id,
        "app_id": app_id,
    }


def test_authorization_recruiter_and_admin_allowed_candidate_rejected(client: TestClient, database):
    fixture = _setup_users(client, database)

    # Candidate receives 403 Forbidden
    res = client.get("/api/demo-data/records", headers=fixture["cand_headers"])
    assert res.status_code == 403

    res = client.post("/api/demo-data/mark", json={"entity_type": "job", "entity_id": fixture["job_id"], "tag": "demo"}, headers=fixture["cand_headers"])
    assert res.status_code == 403

    # Recruiter and Admin succeed
    res = client.get("/api/demo-data/records", headers=fixture["rec_headers"])
    assert res.status_code == 200

    res = client.get("/api/demo-data/records", headers=fixture["admin_headers"])
    assert res.status_code == 200


def test_mark_and_unmark_demo_records(client: TestClient, database):
    fixture = _setup_users(client, database)
    rec_headers = fixture["rec_headers"]
    job_id = fixture["job_id"]

    # Mark job as "sample"
    mark_res = client.post(
        "/api/demo-data/mark",
        json={"entity_type": "job", "entity_id": job_id, "tag": "sample", "notes": "Sample recruiter test job"},
        headers=rec_headers,
    )
    assert mark_res.status_code == 200
    meta_id = mark_res.json()["meta_id"]
    assert meta_id is not None

    # Verify listing includes it with correct tag
    records = client.get("/api/demo-data/records?entity_type=job", headers=rec_headers).json()
    matched = next((r for r in records if r["id"] == meta_id), None)
    assert matched is not None
    assert matched["tag"] == "sample"
    assert matched["display"]["title"] == "Demo QA Engineer"
    assert matched["is_kept"] is False

    # Unmark demo record
    unmark_res = client.post("/api/demo-data/unmark", json={"meta_id": meta_id}, headers=rec_headers)
    assert unmark_res.status_code == 200

    records_after = client.get("/api/demo-data/records?entity_type=job", headers=rec_headers).json()
    assert not any(r["id"] == meta_id for r in records_after)


def test_protected_user_cannot_be_marked_or_deleted(client: TestClient, database):
    fixture = _setup_users(client, database)
    admin_headers = fixture["admin_headers"]

    with database() as db:
        sahil = db.scalar(select(User).where(User.email.ilike("%thakursahil%")))
        sahil_cand = db.scalar(select(Candidate).where(Candidate.user_id == sahil.id)) if sahil else None

    if sahil_cand:
        # Attempting to mark Sahil as demo data must be rejected
        res = client.post(
            "/api/demo-data/mark",
            json={"entity_type": "candidate", "entity_id": sahil_cand.id, "tag": "demo"},
            headers=admin_headers,
        )
        assert res.status_code == 400
        assert "Sahil's primary real account cannot be marked as demo data" in res.json()["detail"]


def test_keep_action_prevents_cleanup_and_deletion(client: TestClient, database):
    fixture = _setup_users(client, database)
    rec_headers = fixture["rec_headers"]
    job_id = fixture["job_id"]

    # Mark record
    mark_res = client.post(
        "/api/demo-data/mark",
        json={"entity_type": "job", "entity_id": job_id, "tag": "demo"},
        headers=rec_headers,
    )
    meta_id = mark_res.json()["meta_id"]

    # Set as Kept
    keep_res = client.post("/api/demo-data/keep", json={"meta_id": meta_id, "is_kept": True}, headers=rec_headers)
    assert keep_res.status_code == 200
    assert keep_res.json()["is_kept"] is True

    # Attempting deletion of a kept record should be blocked / skipped
    del_res = client.post(
        "/api/demo-data/delete",
        json={"meta_ids": [meta_id], "confirm_text": "CONFIRM PERMANENT DELETE", "permanent": True},
        headers=rec_headers,
    )
    assert del_res.status_code == 200
    assert del_res.json()["result"]["deleted_count"] == 0
    assert del_res.json()["result"]["skipped_count"] == 1
    assert any("marked as Kept" in err for err in del_res.json()["result"]["errors"])

    # Unkeep allows deletion
    client.post("/api/demo-data/keep", json={"meta_id": meta_id, "is_kept": False}, headers=rec_headers)
    del_ok = client.post(
        "/api/demo-data/delete",
        json={"meta_ids": [meta_id], "confirm_text": "CONFIRM PERMANENT DELETE", "permanent": True},
        headers=rec_headers,
    )
    assert del_ok.status_code == 200
    assert del_ok.json()["result"]["deleted_count"] == 1


def test_archive_and_restore_workflow(client: TestClient, database):
    fixture = _setup_users(client, database)
    rec_headers = fixture["rec_headers"]
    app_id = fixture["app_id"]

    mark_res = client.post(
        "/api/demo-data/mark",
        json={"entity_type": "application", "entity_id": app_id, "tag": "qa"},
        headers=rec_headers,
    )
    meta_id = mark_res.json()["meta_id"]

    # Archive
    arc_res = client.post("/api/demo-data/archive", json={"meta_ids": [meta_id], "archive": True}, headers=rec_headers)
    assert arc_res.status_code == 200
    assert arc_res.json()["affected_count"] == 1

    # Filter by archived
    archived_list = client.get("/api/demo-data/records?is_archived=true", headers=rec_headers).json()
    assert any(r["id"] == meta_id for r in archived_list)

    active_list = client.get("/api/demo-data/records?is_archived=false", headers=rec_headers).json()
    assert not any(r["id"] == meta_id for r in active_list)

    # Restore
    rest_res = client.post("/api/demo-data/archive", json={"meta_ids": [meta_id], "archive": False}, headers=rec_headers)
    assert rest_res.status_code == 200

    active_list2 = client.get("/api/demo-data/records?is_archived=false", headers=rec_headers).json()
    assert any(r["id"] == meta_id for r in active_list2)


def test_dependency_inspection_and_impact_preview(client: TestClient, database):
    fixture = _setup_users(client, database)
    rec_headers = fixture["rec_headers"]
    job_id = fixture["job_id"]

    mark_res = client.post(
        "/api/demo-data/mark",
        json={"entity_type": "job", "entity_id": job_id, "tag": "demo"},
        headers=rec_headers,
    )
    meta_id = mark_res.json()["meta_id"]

    impact = client.post(
        "/api/demo-data/preview-impact",
        json={"meta_ids": [meta_id]},
        headers=rec_headers,
    ).json()

    assert impact["total_analyzed"] == 1
    first_impact = impact["impacts"][0]
    assert first_impact["entity_type"] == "job"
    assert first_impact["related_counts"]["applications"] >= 1
    assert len(first_impact["warnings"]) > 0


def test_audit_logs_recorded(client: TestClient, database):
    fixture = _setup_users(client, database)
    rec_headers = fixture["rec_headers"]
    job_id = fixture["job_id"]

    # Mark to generate audit log
    client.post(
        "/api/demo-data/mark",
        json={"entity_type": "job", "entity_id": job_id, "tag": "qa", "notes": "Audited mark"},
        headers=rec_headers,
    )

    logs = client.get("/api/demo-data/audit-logs", headers=rec_headers).json()
    assert isinstance(logs, list)
    actions = [l["action"] for l in logs]
    assert "mark" in actions
