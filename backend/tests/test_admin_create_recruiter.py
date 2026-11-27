import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.core.security import create_access_token, hash_password
from app.models import Company, Recruiter, User


@pytest.fixture
def admin_token(database):
    with database() as db:
        admin = User(
            email="admin-test@skillsphere.local",
            password_hash=hash_password("AdminSecurePassword123!"),
            full_name="Platform Admin",
            role="admin",
            is_active=True,
        )
        db.add(admin)
        db.commit()
        db.refresh(admin)
        admin_id = admin.id
    return create_access_token(str(admin_id), "admin")


@pytest.fixture
def candidate_token(database):
    with database() as db:
        candidate = User(
            email="candidate-test@example.com",
            password_hash=hash_password("CandidatePassword123!"),
            full_name="Candidate User",
            role="candidate",
            is_active=True,
        )
        db.add(candidate)
        db.commit()
        db.refresh(candidate)
        cand_id = candidate.id
    return create_access_token(str(cand_id), "candidate")


@pytest.fixture
def recruiter_token(database):
    with database() as db:
        recruiter = User(
            email="existing-recruiter@example.com",
            password_hash=hash_password("RecruiterPassword123!"),
            full_name="Existing Recruiter",
            role="recruiter",
            is_active=True,
        )
        db.add(recruiter)
        db.commit()
        db.refresh(recruiter)
        rec_id = recruiter.id
    return create_access_token(str(rec_id), "recruiter")


def test_admin_can_create_recruiter_and_profile(client: TestClient, database, admin_token):
    headers = {"Authorization": f"Bearer {admin_token}"}
    payload = {
        "full_name": "New Recruiter Lead",
        "email": "newrecruiter@example.com",
        "password": "SecurePassword123!",
        "role": "recruiter",
    }
    response = client.post("/api/admin/users", json=payload, headers=headers)
    assert response.status_code == 201

    data = response.json()
    assert data["email"] == "newrecruiter@example.com"
    assert data["full_name"] == "New Recruiter Lead"
    assert data["role"] == "recruiter"
    assert data["is_active"] is True
    assert "id" in data

    # Verify password hash and plaintext passwords are NEVER returned
    assert "password" not in data
    assert "password_hash" not in data

    # Verify database persistence for User and Recruiter profile
    with database() as db:
        user_in_db = db.scalar(select(User).where(User.email == "newrecruiter@example.com"))
        assert user_in_db is not None
        assert user_in_db.role == "recruiter"
        assert user_in_db.password_hash != "SecurePassword123!"

        recruiter_profile = db.scalar(select(Recruiter).where(Recruiter.user_id == user_in_db.id))
        assert recruiter_profile is not None
        assert recruiter_profile.user_id == user_in_db.id
        assert recruiter_profile.company_id is None


def test_admin_create_recruiter_with_company(client: TestClient, database, admin_token):
    with database() as db:
        company = Company(name="Acme Corporation", location="San Francisco, CA", is_approved=True)
        db.add(company)
        db.commit()
        db.refresh(company)
        company_id = company.id

    headers = {"Authorization": f"Bearer {admin_token}"}
    payload = {
        "full_name": "Company Recruiter",
        "email": "company.recruiter@example.com",
        "password": "SecurePassword123!",
        "role": "recruiter",
        "company_id": company_id,
    }
    response = client.post("/api/admin/users", json=payload, headers=headers)
    assert response.status_code == 201

    with database() as db:
        user = db.scalar(select(User).where(User.email == "company.recruiter@example.com"))
        assert user is not None
        recruiter = db.scalar(select(Recruiter).where(Recruiter.user_id == user.id))
        assert recruiter is not None
        assert recruiter.company_id == company_id


def test_admin_create_recruiter_invalid_company_fails(client: TestClient, admin_token):
    headers = {"Authorization": f"Bearer {admin_token}"}
    payload = {
        "full_name": "Invalid Company Recruiter",
        "email": "no.company@example.com",
        "password": "SecurePassword123!",
        "role": "recruiter",
        "company_id": 999999,
    }
    response = client.post("/api/admin/users", json=payload, headers=headers)
    assert response.status_code == 404
    assert "Company not found" in response.json()["detail"]


def test_non_admin_receives_403(client: TestClient, candidate_token, recruiter_token):
    payload = {
        "full_name": "Unauthorized Attempt",
        "email": "unauthorized@example.com",
        "password": "Password123!",
        "role": "recruiter",
    }
    # Candidate role
    res_cand = client.post("/api/admin/users", json=payload, headers={"Authorization": f"Bearer {candidate_token}"})
    assert res_cand.status_code == 403

    # Recruiter role
    res_rec = client.post("/api/admin/users", json=payload, headers={"Authorization": f"Bearer {recruiter_token}"})
    assert res_rec.status_code == 403

    # Unauthenticated
    res_anon = client.post("/api/admin/users", json=payload)
    assert res_anon.status_code == 401


def test_duplicate_email_receives_409(client: TestClient, database, admin_token):
    with database() as db:
        existing = User(
            email="alreadyexists@example.com",
            password_hash=hash_password("ExistingPassword123!"),
            full_name="Already Exists",
            role="recruiter",
            is_active=True,
        )
        db.add(existing)
        db.commit()

    headers = {"Authorization": f"Bearer {admin_token}"}
    # Exact email match
    payload = {
        "full_name": "Duplicate User",
        "email": "alreadyexists@example.com",
        "password": "Password123!",
        "role": "recruiter",
    }
    res = client.post("/api/admin/users", json=payload, headers=headers)
    assert res.status_code == 409
    assert "already registered" in res.json()["detail"].lower()

    # Case-insensitive email match
    payload_upper = {
        "full_name": "Duplicate User",
        "email": "ALREADYEXISTS@EXAMPLE.COM",
        "password": "Password123!",
        "role": "recruiter",
    }
    res_upper = client.post("/api/admin/users", json=payload_upper, headers=headers)
    assert res_upper.status_code == 409
    assert "already registered" in res_upper.json()["detail"].lower()


def test_invalid_input_is_rejected(client: TestClient, admin_token):
    headers = {"Authorization": f"Bearer {admin_token}"}

    # Short full_name
    res = client.post("/api/admin/users", json={
        "full_name": "A",
        "email": "valid@example.com",
        "password": "Password123!",
        "role": "recruiter",
    }, headers=headers)
    assert res.status_code == 422

    # Short password
    res = client.post("/api/admin/users", json={
        "full_name": "Valid Name",
        "email": "valid@example.com",
        "password": "short",
        "role": "recruiter",
    }, headers=headers)
    assert res.status_code == 422

    # Invalid email
    res = client.post("/api/admin/users", json={
        "full_name": "Valid Name",
        "email": "not-an-email",
        "password": "Password123!",
        "role": "recruiter",
    }, headers=headers)
    assert res.status_code == 422

    # Non-recruiter role
    res = client.post("/api/admin/users", json={
        "full_name": "Valid Name",
        "email": "candidate.role@example.com",
        "password": "Password123!",
        "role": "candidate",
    }, headers=headers)
    assert res.status_code == 422

    res_admin = client.post("/api/admin/users", json={
        "full_name": "Valid Name",
        "email": "admin.role@example.com",
        "password": "Password123!",
        "role": "admin",
    }, headers=headers)
    assert res_admin.status_code == 422


def test_existing_accounts_and_user_management_unaffected(client: TestClient, database, admin_token):
    headers = {"Authorization": f"Bearer {admin_token}"}

    # Create a recruiter via admin endpoint
    create_res = client.post("/api/admin/users", json={
        "full_name": "Verified Recruiter",
        "email": "verified.recruiter@example.com",
        "password": "Password123!",
        "role": "recruiter",
    }, headers=headers)
    assert create_res.status_code == 201
    user_id = create_res.json()["id"]

    # Verify existing GET /api/admin/users includes the new user
    list_res = client.get("/api/admin/users", headers=headers)
    assert list_res.status_code == 200
    users = list_res.json()
    created_user_in_list = next((u for u in users if u["id"] == user_id), None)
    assert created_user_in_list is not None
    assert created_user_in_list["email"] == "verified.recruiter@example.com"
    assert created_user_in_list["role"] == "recruiter"
    assert created_user_in_list["is_active"] is True

    # Verify existing PATCH /api/admin/users/{user_id}/status disables/enables properly
    disable_res = client.patch(f"/api/admin/users/{user_id}/status", params={"is_active": False}, headers=headers)
    assert disable_res.status_code == 200
    assert disable_res.json()["is_active"] is False

    enable_res = client.patch(f"/api/admin/users/{user_id}/status", params={"is_active": True}, headers=headers)
    assert enable_res.status_code == 200
    assert enable_res.json()["is_active"] is True
