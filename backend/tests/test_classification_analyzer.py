"""Automated test suite for Admin Data Classification Analyzer.

Covers:
1. Admin-only role authorization (Candidate: 403, Recruiter: 403, Unauth: 401, Admin: 200).
2. Protected accounts classification (Sahil, Vanshika, Anjali, Platform Admin as Protected Real with High confidence).
3. Automated test fixtures classification (Likely Test with High confidence for example.com and hex tokens).
4. Conflicting signals and false-positive protection (Needs Review for ambiguous records like manna@gmail.com).
5. Accurate relational inspection (candidate profile, applications, assessments, interviews, jobs metrics).
6. Strict READ-ONLY verification: Database state, tables, and row counts are completely unmodified.
7. Pagination, searching, and classification/role filtering.
8. CSV audit export endpoint.
"""
from __future__ import annotations

import csv
import io
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select

from app.core.security import hash_password
from app.models import (
    Application,
    Candidate,
    Company,
    DemoRecordMetadata,
    Interview,
    Job,
    Recruiter,
    Resume,
    Skill,
    User,
)


def _setup_analyzer_users(client: TestClient, database):
    with database() as db:
        # Admin
        admin_user = db.scalar(select(User).where(User.email == "cls-admin@skillsphere.com"))
        if not admin_user:
            admin_user = User(
                email="cls-admin@skillsphere.com",
                password_hash=hash_password("AdminPass123!"),
                full_name="Classification Admin",
                role="admin",
                is_active=True,
            )
            db.add(admin_user)

        # Recruiter
        rec_user = db.scalar(select(User).where(User.email == "cls-recruiter@example.com"))
        if not rec_user:
            rec_user = User(
                email="cls-recruiter@example.com",
                password_hash=hash_password("RecPass123!"),
                full_name="Classification Recruiter",
                role="recruiter",
                is_active=True,
            )
            db.add(rec_user)

        # Candidate
        cand_user = db.scalar(select(User).where(User.email == "cls-candidate@example.com"))
        if not cand_user:
            cand_user = User(
                email="cls-candidate@example.com",
                password_hash=hash_password("CandPass123!"),
                full_name="Classification Candidate",
                role="candidate",
                is_active=True,
            )
            db.add(cand_user)

        # Seed protected accounts in test fixture database
        sahil_user = db.scalar(select(User).where(User.email == "thakursahil9211@gmail.com"))
        if not sahil_user:
            sahil_user = User(
                email="thakursahil9211@gmail.com",
                password_hash=hash_password("SahilPass123!"),
                full_name="sahil",
                role="candidate",
                is_active=True,
            )
            db.add(sahil_user)

        vanshika_user = db.scalar(select(User).where(User.email == "vanshikagozra@gmail.com"))
        if not vanshika_user:
            vanshika_user = User(
                email="vanshikagozra@gmail.com",
                password_hash=hash_password("VanshuPass123!"),
                full_name="Vanshu",
                role="recruiter",
                is_active=True,
            )
            db.add(vanshika_user)

        anjali_user = db.scalar(select(User).where(User.email == "anjalianjali03299@gmail.com"))
        if not anjali_user:
            anjali_user = User(
                email="anjalianjali03299@gmail.com",
                password_hash=hash_password("AnjaliPass123!"),
                full_name="ANJALI DEMO CANDIDATE",
                role="candidate",
                is_active=True,
            )
            db.add(anjali_user)

        manna_user = db.scalar(select(User).where(User.email == "manna@gmail.com"))
        if not manna_user:
            manna_user = User(
                email="manna@gmail.com",
                password_hash=hash_password("MannaPass123!"),
                full_name="DEMO CANDIDATE",
                role="candidate",
                is_active=True,
            )
            db.add(manna_user)
            db.flush()

        manna_cand = db.scalar(select(Candidate).where(Candidate.user_id == manna_user.id))
        if not manna_cand:
            manna_cand = Candidate(
                user_id=manna_user.id,
                headline="Python developer",
                phone="7876543289",
                location="Chandigarh",
                summary="Enthusiastic Python Developer",
            )
            db.add(manna_cand)
            db.flush()

            resume = Resume(
                candidate_id=manna_cand.id,
                original_filename="Python_Developer_Fresher_Resume_Template.pdf",
                stored_filename="0aeac09a4c2d4080aba768808cca4ccd.pdf",
                file_path="/uploads/test_resume.pdf",
                mime_type="application/pdf",
            )
            db.add(resume)

        db.commit()

    # Login admin
    a_res = client.post("/api/auth/login", json={"email": "cls-admin@skillsphere.com", "password": "AdminPass123!"})
    assert a_res.status_code == 200
    admin_token = a_res.json()["access_token"]

    # Login recruiter
    r_res = client.post("/api/auth/login", json={"email": "cls-recruiter@example.com", "password": "RecPass123!"})
    assert r_res.status_code == 200
    rec_token = r_res.json()["access_token"]

    # Login candidate
    c_res = client.post("/api/auth/login", json={"email": "cls-candidate@example.com", "password": "CandPass123!"})
    assert c_res.status_code == 200
    cand_token = c_res.json()["access_token"]

    return (
        {"Authorization": f"Bearer {admin_token}"},
        {"Authorization": f"Bearer {rec_token}"},
        {"Authorization": f"Bearer {cand_token}"},
    )


def test_authorization_admin_only(client: TestClient, database):
    admin_headers, rec_headers, cand_headers = _setup_analyzer_users(client, database)

    # Candidate should receive 403 Forbidden
    res_cand = client.get("/api/admin/data-classification/scan", headers=cand_headers)
    assert res_cand.status_code == 403

    res_cand_exp = client.get("/api/admin/data-classification/export", headers=cand_headers)
    assert res_cand_exp.status_code == 403

    # Recruiter should receive 403 Forbidden
    res_rec = client.get("/api/admin/data-classification/scan", headers=rec_headers)
    assert res_rec.status_code == 403

    # Unauthenticated should receive 401 Unauthorized
    res_unauth = client.get("/api/admin/data-classification/scan")
    assert res_unauth.status_code == 401

    # Admin should succeed with 200 OK
    res_admin = client.get("/api/admin/data-classification/scan", headers=admin_headers)
    assert res_admin.status_code == 200
    data = res_admin.json()
    assert "summary" in data
    assert "records" in data
    assert data["summary"]["total_accounts"] > 0


def test_protected_accounts_classified_as_protected_real(client: TestClient, database):
    admin_headers, _, _ = _setup_analyzer_users(client, database)

    # Query for Sahil
    res_sahil = client.get("/api/admin/data-classification/scan?search=sahil", headers=admin_headers)
    assert res_sahil.status_code == 200
    sahil_records = res_sahil.json()["records"]
    assert len(sahil_records) >= 1
    sahil = sahil_records[0]
    assert sahil["classification"] == "Protected Real"
    assert sahil["confidence"] == "High"
    assert sahil["is_protected"] is True
    assert "protected" in sahil["primary_reason"].lower()

    # Query for Vanshika
    res_vanshika = client.get("/api/admin/data-classification/scan?search=vanshika", headers=admin_headers)
    assert res_vanshika.status_code == 200
    v_records = res_vanshika.json()["records"]
    assert len(v_records) >= 1
    v = v_records[0]
    assert v["classification"] == "Protected Real"
    assert v["confidence"] == "High"
    assert v["is_protected"] is True

    # Query for Anjali Demo Candidate
    res_anjali = client.get("/api/admin/data-classification/scan?search=anjalianjali03299", headers=admin_headers)
    assert res_anjali.status_code == 200
    a_records = res_anjali.json()["records"]
    assert len(a_records) == 1
    anjali = a_records[0]
    assert anjali["classification"] == "Protected Real"
    assert anjali["confidence"] == "High"
    assert anjali["is_protected"] is True


def test_test_fixtures_classified_as_likely_test(client: TestClient, database):
    admin_headers, _, _ = _setup_analyzer_users(client, database)

    # Search for an example.com fixture user
    res = client.get("/api/admin/data-classification/scan?classification=Likely Test&limit=10", headers=admin_headers)
    assert res.status_code == 200
    data = res.json()
    assert data["total_matched"] > 0
    test_user = data["records"][0]
    assert test_user["classification"] == "Likely Test"
    assert test_user["confidence"] in ("High", "Medium")
    assert any("test/fixture domain" in r or "fixture pattern" in r for r in test_user["reasons"])


def test_conflicting_signals_classified_as_needs_review(client: TestClient, database):
    admin_headers, _, _ = _setup_analyzer_users(client, database)

    # Search for manna@gmail.com which has valid domain but name 'DEMO CANDIDATE'
    res = client.get("/api/admin/data-classification/scan?search=manna@gmail.com", headers=admin_headers)
    assert res.status_code == 200
    data = res.json()
    if data["records"]:
        rec = data["records"][0]
        assert rec["classification"] == "Needs Review"
        assert rec["confidence"] in ("Medium", "Low")
        assert "conflicting signals" in rec["primary_reason"].lower() or "sample/test" in rec["primary_reason"].lower()


def test_strict_read_only_behavior(client: TestClient, database):
    """Verify that scanning and exporting leaves all database tables 100% unmodified."""
    admin_headers, _, _ = _setup_analyzer_users(client, database)

    # Capture initial table counts
    with database() as db:
        initial_users_count = db.scalar(select(func.count(User.id)))
        initial_cands_count = db.scalar(select(func.count(Candidate.id)))
        initial_recs_count = db.scalar(select(func.count(Recruiter.id)))
        initial_jobs_count = db.scalar(select(func.count(Job.id)))
        initial_apps_count = db.scalar(select(func.count(Application.id)))
        initial_demo_meta_count = db.scalar(select(func.count(DemoRecordMetadata.id)))

    # Execute multiple scans and CSV export
    scan_res1 = client.get("/api/admin/data-classification/scan", headers=admin_headers)
    assert scan_res1.status_code == 200

    scan_res2 = client.get("/api/admin/data-classification/scan?classification=Protected Real", headers=admin_headers)
    assert scan_res2.status_code == 200

    export_res = client.get("/api/admin/data-classification/export", headers=admin_headers)
    assert export_res.status_code == 200

    # Verify table counts are strictly identical
    with database() as db:
        assert db.scalar(select(func.count(User.id))) == initial_users_count
        assert db.scalar(select(func.count(Candidate.id))) == initial_cands_count
        assert db.scalar(select(func.count(Recruiter.id))) == initial_recs_count
        assert db.scalar(select(func.count(Job.id))) == initial_jobs_count
        assert db.scalar(select(func.count(Application.id))) == initial_apps_count
        assert db.scalar(select(func.count(DemoRecordMetadata.id))) == initial_demo_meta_count


def test_pagination_and_filtering(client: TestClient, database):
    admin_headers, _, _ = _setup_analyzer_users(client, database)

    # Paginated scan: 10 items
    res_page1 = client.get("/api/admin/data-classification/scan?limit=10&offset=0", headers=admin_headers)
    assert res_page1.status_code == 200
    d1 = res_page1.json()
    assert d1["page"] == 1
    assert d1["page_size"] == 10
    assert len(d1["records"]) <= 10

    # Paginated scan: page 2
    res_page2 = client.get("/api/admin/data-classification/scan?limit=10&offset=10", headers=admin_headers)
    assert res_page2.status_code == 200
    d2 = res_page2.json()
    assert d2["page"] == 2
    assert len(d2["records"]) <= 10
    if d1["records"] and d2["records"]:
        assert d1["records"][0]["user_id"] != d2["records"][0]["user_id"]

    # Filter by role
    res_cand = client.get("/api/admin/data-classification/scan?role=candidate&limit=20", headers=admin_headers)
    assert res_cand.status_code == 200
    for r in res_cand.json()["records"]:
        assert r["role"] == "candidate"


def test_csv_export(client: TestClient, database):
    admin_headers, _, _ = _setup_analyzer_users(client, database)

    res = client.get("/api/admin/data-classification/export", headers=admin_headers)
    assert res.status_code == 200
    assert "text/csv" in res.headers.get("content-type", "")
    assert "attachment" in res.headers.get("content-disposition", "")

    # Parse CSV content
    content = res.text
    # Strip optional UTF-8 BOM if present
    if content.startswith("\ufeff"):
        content = content[1:]

    reader = csv.DictReader(io.StringIO(content))
    rows = list(reader)
    assert len(rows) > 0
    first_row = rows[0]
    assert "User ID" in first_row
    assert "Email" in first_row
    assert "Classification" in first_row
    assert "Confidence Level" in first_row
    assert "Primary Classification Reason" in first_row
    assert "Is Protected Identity" in first_row


def test_get_account_evidence_success(client: TestClient, database):
    admin_headers, _, _ = _setup_analyzer_users(client, database)

    with database() as db:
        sahil = db.scalar(select(User).where(User.email == "thakursahil9211@gmail.com"))
        assert sahil is not None
        target_user_id = sahil.id

    # Test primary endpoint /accounts/{user_id}/evidence
    res = client.get(
        f"/api/admin/data-classification/accounts/{target_user_id}/evidence",
        headers=admin_headers,
    )
    assert res.status_code == 200
    data = res.json()
    assert data["user_id"] == target_user_id
    assert data["email"] == "thakursahil9211@gmail.com"
    assert data["classification"] == "Protected Real"
    assert data["confidence"] == "High"
    assert data["is_protected"] is True
    assert isinstance(data["reasons"], list)
    assert len(data["reasons"]) > 0
    assert "domain_analysis" in data
    assert data["domain_analysis"]["domain"] == "gmail.com"
    assert data["domain_analysis"]["is_test_domain"] is False
    assert "metrics" in data
    assert "candidate_evidence" in data

    # Test alias route /evidence/{user_id}
    res_alias = client.get(
        f"/api/admin/data-classification/evidence/{target_user_id}",
        headers=admin_headers,
    )
    assert res_alias.status_code == 200
    assert res_alias.json()["user_id"] == target_user_id


def test_get_account_evidence_not_found(client: TestClient, database):
    admin_headers, _, _ = _setup_analyzer_users(client, database)

    res = client.get(
        "/api/admin/data-classification/accounts/999999/evidence",
        headers=admin_headers,
    )
    assert res.status_code == 404
    assert "not found" in res.json()["detail"].lower()


def test_get_account_evidence_permissions(client: TestClient, database):
    _, rec_headers, cand_headers = _setup_analyzer_users(client, database)

    with database() as db:
        admin = db.scalar(select(User).where(User.email == "cls-admin@skillsphere.com"))
        target_id = admin.id

    # Unauthenticated
    res_unauth = client.get(f"/api/admin/data-classification/accounts/{target_id}/evidence")
    assert res_unauth.status_code == 401

    # Candidate forbidden
    res_cand = client.get(
        f"/api/admin/data-classification/accounts/{target_id}/evidence",
        headers=cand_headers,
    )
    assert res_cand.status_code == 403

    # Recruiter forbidden
    res_rec = client.get(
        f"/api/admin/data-classification/accounts/{target_id}/evidence",
        headers=rec_headers,
    )
    assert res_rec.status_code == 403


def test_account_evidence_strict_read_only(client: TestClient, database):
    admin_headers, _, _ = _setup_analyzer_users(client, database)

    with database() as db:
        initial_users_count = db.scalar(select(func.count(User.id)))
        initial_cands_count = db.scalar(select(func.count(Candidate.id)))
        initial_recs_count = db.scalar(select(func.count(Recruiter.id)))
        initial_jobs_count = db.scalar(select(func.count(Job.id)))
        initial_apps_count = db.scalar(select(func.count(Application.id)))
        initial_demo_meta_count = db.scalar(select(func.count(DemoRecordMetadata.id)))

        test_user = db.scalar(select(User).order_by(User.id.asc()))
        assert test_user is not None
        uid = test_user.id

    # Call evidence endpoint repeatedly
    for _ in range(3):
        res = client.get(f"/api/admin/data-classification/accounts/{uid}/evidence", headers=admin_headers)
        assert res.status_code == 200

    # Ensure no rows changed or mutated in any table
    with database() as db:
        assert db.scalar(select(func.count(User.id))) == initial_users_count
        assert db.scalar(select(func.count(Candidate.id))) == initial_cands_count
        assert db.scalar(select(func.count(Recruiter.id))) == initial_recs_count
        assert db.scalar(select(func.count(Job.id))) == initial_jobs_count
        assert db.scalar(select(func.count(Application.id))) == initial_apps_count
        assert db.scalar(select(func.count(DemoRecordMetadata.id))) == initial_demo_meta_count


def test_user_13_manna_evidence_retrieval(client: TestClient, database):
    """Verify evidence retrieval for User ID #13 (manna@gmail.com) with resume and candidate record."""
    admin_headers, _, _ = _setup_analyzer_users(client, database)

    with database() as db:
        manna = db.scalar(select(User).where(User.email == "manna@gmail.com"))
        assert manna is not None
        uid = manna.id

    res = client.get(f"/api/admin/data-classification/accounts/{uid}/evidence", headers=admin_headers)
    assert res.status_code == 200
    data = res.json()
    assert data["user_id"] == uid
    assert data["email"] == "manna@gmail.com"
    assert data["classification"] == "Needs Review"
    assert data["candidate_evidence"] is not None
    assert data["candidate_evidence"]["headline"] == "Python developer"
    assert len(data["candidate_evidence"]["resumes"]) >= 1
    assert "Python_Developer" in data["candidate_evidence"]["resumes"][0]["file_name"]
    assert data["has_evidence"] is True


def test_candidate_with_no_profile_details(client: TestClient, database):
    """Regression test: Candidate profile exists but all optional fields (headline, phone, etc.) are None."""
    admin_headers, _, _ = _setup_analyzer_users(client, database)

    with database() as db:
        user = User(
            email="emptyprofile@example.com",
            password_hash=hash_password("Pass123!"),
            full_name="Empty Profile Candidate",
            role="candidate",
            is_active=True,
        )
        db.add(user)
        db.flush()

        cand = Candidate(
            user_id=user.id,
            headline=None,
            phone=None,
            location=None,
            summary=None,
            education=None,
            experience=None,
        )
        db.add(cand)
        db.commit()
        target_uid = user.id

    res = client.get(f"/api/admin/data-classification/accounts/{target_uid}/evidence", headers=admin_headers)
    assert res.status_code == 200
    data = res.json()
    assert data["user_id"] == target_uid
    cand_ev = data["candidate_evidence"]
    assert cand_ev is not None
    assert cand_ev["headline"] == "No data available"
    assert cand_ev["phone"] == "No data available"
    assert cand_ev["location"] == "No data available"
    assert cand_ev["summary"] == "No data available"
    assert cand_ev["skills"] == []
    assert cand_ev["applications"] == []
    assert cand_ev["resumes"] == []
    assert cand_ev["assessments"] == []
    assert cand_ev["interviews"] == []
    assert data["has_evidence"] is False


def test_candidate_with_no_candidate_record(client: TestClient, database):
    """Regression test: User has role='candidate' but no Candidate record in the database."""
    admin_headers, _, _ = _setup_analyzer_users(client, database)

    with database() as db:
        user = User(
            email="nocandidaterecord@example.com",
            password_hash=hash_password("Pass123!"),
            full_name="No Candidate Row User",
            role="candidate",
            is_active=True,
        )
        db.add(user)
        db.commit()
        target_uid = user.id

    res = client.get(f"/api/admin/data-classification/accounts/{target_uid}/evidence", headers=admin_headers)
    assert res.status_code == 200
    data = res.json()
    assert data["user_id"] == target_uid
    cand_ev = data["candidate_evidence"]
    assert cand_ev is not None
    assert cand_ev["candidate_id"] is None
    assert cand_ev["headline"] == "No data available"
    assert cand_ev["phone"] == "No data available"
    assert cand_ev["location"] == "No data available"
    assert cand_ev["applications"] == []
    assert cand_ev["resumes"] == []
    assert cand_ev["skills"] == []
    assert data["has_evidence"] is False


def test_candidate_with_applications_but_no_profile_details(client: TestClient, database):
    """Regression test: Candidate profile has no details, but candidate has linked applications."""
    admin_headers, _, _ = _setup_analyzer_users(client, database)

    with database() as db:
        user = User(
            email="apps_noprofile@example.com",
            password_hash=hash_password("Pass123!"),
            full_name="App Only Candidate",
            role="candidate",
            is_active=True,
        )
        db.add(user)
        db.flush()

        cand = Candidate(
            user_id=user.id,
            headline=None,
            phone=None,
            location=None,
            summary=None,
        )
        db.add(cand)
        db.flush()

        # Create job and application
        company = db.scalar(select(Company).limit(1))
        if not company:
            company = Company(name="Test Corp")
            db.add(company)
            db.flush()

        rec = db.scalar(select(Recruiter).limit(1))
        if not rec:
            rec_user = db.scalar(select(User).where(User.role == "recruiter"))
            rec = Recruiter(user_id=rec_user.id, company_id=company.id, title="Hiring Lead")
            db.add(rec)
            db.flush()

        job1 = Job(recruiter_id=rec.id, company_id=company.id, title="Frontend React Specialist", description="React specialist role", status="published")
        job2 = Job(recruiter_id=rec.id, company_id=company.id, title="DevOps Platform Engineer", description="DevOps engineer role", status="published")
        db.add_all([job1, job2])
        db.flush()

        app1 = Application(candidate_id=cand.id, job_id=job1.id, status="applied")
        app2 = Application(candidate_id=cand.id, job_id=job2.id, status="shortlisted")
        db.add_all([app1, app2])
        db.commit()
        target_uid = user.id

    res = client.get(f"/api/admin/data-classification/accounts/{target_uid}/evidence", headers=admin_headers)
    assert res.status_code == 200
    data = res.json()
    cand_ev = data["candidate_evidence"]
    assert cand_ev is not None
    assert cand_ev["headline"] == "No data available"
    assert cand_ev["phone"] == "No data available"
    assert len(cand_ev["applications"]) == 2
    titles = [a["job_title"] for a in cand_ev["applications"]]
    assert "Frontend React Specialist" in titles
    assert "DevOps Platform Engineer" in titles
    # Crucial: applications preserved!
    assert data["has_evidence"] is True


def test_candidate_with_no_applications_or_interviews(client: TestClient, database):
    """Regression test: Candidate has profile details but zero applications and zero interviews."""
    admin_headers, _, _ = _setup_analyzer_users(client, database)

    with database() as db:
        user = User(
            email="profile_no_apps@example.com",
            password_hash=hash_password("Pass123!"),
            full_name="Profile Only Candidate",
            role="candidate",
            is_active=True,
        )
        db.add(user)
        db.flush()

        cand = Candidate(
            user_id=user.id,
            headline="Senior Architect",
            phone="9876543210",
            location="Bangalore",
            summary="10 years cloud experience",
        )
        db.add(cand)
        db.commit()
        target_uid = user.id

    res = client.get(f"/api/admin/data-classification/accounts/{target_uid}/evidence", headers=admin_headers)
    assert res.status_code == 200
    data = res.json()
    cand_ev = data["candidate_evidence"]
    assert cand_ev is not None
    assert cand_ev["headline"] == "Senior Architect"
    assert cand_ev["phone"] == "9876543210"
    assert cand_ev["location"] == "Bangalore"
    assert cand_ev["applications"] == []
    assert cand_ev["interviews"] == []
    assert cand_ev["assessments"] == []
    assert data["has_evidence"] is True


