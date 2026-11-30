from datetime import timedelta
import re
from fastapi.testclient import TestClient
import pytest
from sqlalchemy import select

from app.core.config import get_settings
from app.core.security import hash_password, utc_now, verify_password
from app.models import LoginOtpChallenge, RefreshToken, User


def _extract_otp_from_outbox(smtp_outbox: list[dict], recipient_email: str) -> str:
    for msg in reversed(smtp_outbox):
        if recipient_email.lower() in msg["to"].lower():
            text = msg.get("text", "")
            match = re.search(r"\b(\d{6})\b", text)
            if match:
                return match.group(1)
    raise ValueError(f"No 6-digit OTP found in email for {recipient_email}")


def test_request_otp_nonexistent_email_anti_enumeration(client: TestClient, smtp_outbox: list[dict]):
    """Requesting OTP for a non-existent email returns generic 200 without sending email."""
    res = client.post(
        "/api/auth/forgot-password/request-otp",
        json={"email": "nobody_exists_here_999@example.com"},
    )
    assert res.status_code == 200
    data = res.json()
    assert "If this email is registered" in data["message"]
    # No email should be sent for a non-existent user
    assert len(smtp_outbox) == 0


def test_request_otp_valid_user_sends_email_and_creates_challenge(client: TestClient, database, smtp_outbox: list[dict]):
    """Requesting OTP for an existing user sends a 6-digit code via email and creates a challenge."""
    email = "forgot_candidate_1@example.com"
    # Register user first
    reg = client.post(
        "/api/auth/register",
        json={
            "full_name": "Forgot Candidate",
            "email": email,
            "password": "InitialPassword123!",
            "role": "candidate",
        },
    )
    assert reg.status_code == 201

    res = client.post(
        "/api/auth/forgot-password/request-otp",
        json={"email": email},
    )
    assert res.status_code == 200
    data = res.json()
    assert "If this email is registered" in data["message"]
    assert "challenge_token" in data

    # Verify email was dispatched
    assert len(smtp_outbox) == 1
    assert email in smtp_outbox[0]["to"]
    assert "Password Reset" in smtp_outbox[0]["subject"]

    otp = _extract_otp_from_outbox(smtp_outbox, email)
    assert len(otp) == 6 and otp.isdigit()

    # Check database challenge
    with database() as db:
        user = db.scalar(select(User).where(User.email == email))
        challenge = db.scalar(
            select(LoginOtpChallenge)
            .where(LoginOtpChallenge.user_id == user.id)
            .order_by(LoginOtpChallenge.id.desc())
        )
        assert challenge is not None
        assert challenge.attempts == 0
        assert challenge.consumed_at is None
        assert challenge.locked_at is None
        assert challenge.max_attempts == 5


def test_request_otp_resend_cooldown_enforced(client: TestClient, smtp_outbox: list[dict]):
    """Requesting OTP again within the cooldown window returns 429 Too Many Requests."""
    email = "cooldown_test_user@example.com"
    client.post(
        "/api/auth/register",
        json={
            "full_name": "Cooldown User",
            "email": email,
            "password": "InitialPassword123!",
            "role": "candidate",
        },
    )

    first_req = client.post(
        "/api/auth/forgot-password/request-otp",
        json={"email": email},
    )
    assert first_req.status_code == 200
    assert len(smtp_outbox) == 1

    # Immediate second request
    second_req = client.post(
        "/api/auth/forgot-password/request-otp",
        json={"email": email},
    )
    assert second_req.status_code == 429
    assert "Please wait" in second_req.json()["detail"]
    assert "Retry-After" in second_req.headers
    # No second email sent
    assert len(smtp_outbox) == 1


def test_verify_otp_invalid_code_and_lockout(client: TestClient, database, smtp_outbox: list[dict]):
    """Invalid OTP decrements remaining attempts and locks the challenge after 5 failures."""
    email = "lockout_user@example.com"
    client.post(
        "/api/auth/register",
        json={
            "full_name": "Lockout User",
            "email": email,
            "password": "InitialPassword123!",
            "role": "candidate",
        },
    )
    client.post(
        "/api/auth/forgot-password/request-otp",
        json={"email": email},
    )

    # 1st wrong attempt
    res1 = client.post(
        "/api/auth/forgot-password/verify-otp",
        json={"email": email, "otp": "000000"},
    )
    assert res1.status_code == 400
    assert "4 attempt(s) remaining" in res1.json()["detail"]

    # Attempts 2, 3, 4
    for remaining in [3, 2, 1]:
        res = client.post(
            "/api/auth/forgot-password/verify-otp",
            json={"email": email, "otp": "000000"},
        )
        assert res.status_code == 400
        assert f"{remaining} attempt(s) remaining" in res.json()["detail"]

    # 5th attempt locks the code
    res5 = client.post(
        "/api/auth/forgot-password/verify-otp",
        json={"email": email, "otp": "000000"},
    )
    assert res5.status_code == 400
    assert "locked" in res5.json()["detail"].lower()

    # 6th attempt (even with right OTP if it were right) is locked
    res6 = client.post(
        "/api/auth/forgot-password/verify-otp",
        json={"email": email, "otp": "123456"},
    )
    assert res6.status_code == 400
    assert "locked" in res6.json()["detail"].lower()


def test_verify_otp_expired_code(client: TestClient, database, smtp_outbox: list[dict]):
    """Expired OTP challenge cannot be verified."""
    email = "expired_otp_user@example.com"
    client.post(
        "/api/auth/register",
        json={
            "full_name": "Expired User",
            "email": email,
            "password": "InitialPassword123!",
            "role": "candidate",
        },
    )
    client.post(
        "/api/auth/forgot-password/request-otp",
        json={"email": email},
    )
    otp = _extract_otp_from_outbox(smtp_outbox, email)

    # Backdate challenge expiry in database
    with database() as db:
        user = db.scalar(select(User).where(User.email == email))
        challenge = db.scalar(
            select(LoginOtpChallenge)
            .where(LoginOtpChallenge.user_id == user.id)
            .order_by(LoginOtpChallenge.id.desc())
        )
        challenge.expires_at = utc_now() - timedelta(minutes=1)
        db.commit()

    res = client.post(
        "/api/auth/forgot-password/verify-otp",
        json={"email": email, "otp": otp},
    )
    assert res.status_code == 400
    assert "expired" in res.json()["detail"].lower()


def test_complete_forgot_password_reset_and_login_flow(client: TestClient, database, smtp_outbox: list[dict]):
    """End-to-end flow: request OTP -> verify OTP -> reset password -> login with new password -> old password rejected."""
    email = "full_flow_candidate@example.com"
    old_pw = "OriginalPassword123!"
    new_pw = "BrandNewSecurePassword456!"

    # 1. Register candidate
    reg = client.post(
        "/api/auth/register",
        json={
            "full_name": "Full Flow Candidate",
            "email": email,
            "password": old_pw,
            "role": "candidate",
        },
    )
    assert reg.status_code == 201

    # 2. Verify login with old password works initially
    login_old = client.post("/api/auth/login", json={"email": email, "password": old_pw})
    assert login_old.status_code == 200
    old_refresh = login_old.json()["refresh_token"]

    # 3. Request password reset OTP
    req_otp = client.post("/api/auth/forgot-password/request-otp", json={"email": email})
    assert req_otp.status_code == 200
    otp = _extract_otp_from_outbox(smtp_outbox, email)

    # 4. Verify OTP
    verify_res = client.post("/api/auth/forgot-password/verify-otp", json={"email": email, "otp": otp})
    assert verify_res.status_code == 200
    v_data = verify_res.json()
    assert "reset_token" in v_data
    reset_token = v_data["reset_token"]

    # Single-use: attempting to verify same OTP again fails
    re_verify = client.post("/api/auth/forgot-password/verify-otp", json={"email": email, "otp": otp})
    assert re_verify.status_code == 400

    # 5. Reset Password
    reset_res = client.post(
        "/api/auth/forgot-password/reset-password",
        json={
            "email": email,
            "reset_token": reset_token,
            "new_password": new_pw,
        },
    )
    assert reset_res.status_code == 200
    assert "Password has been reset successfully" in reset_res.json()["message"]

    # 6. Verify old password no longer works
    login_old_fail = client.post("/api/auth/login", json={"email": email, "password": old_pw})
    assert login_old_fail.status_code == 401

    # 7. Verify new password works
    login_new = client.post("/api/auth/login", json={"email": email, "password": new_pw})
    assert login_new.status_code == 200
    assert login_new.json()["email"] == email

    # 8. Verify previous refresh tokens were revoked
    refresh_attempt = client.post("/api/auth/refresh", json={"refresh_token": old_refresh})
    assert refresh_attempt.status_code == 401


def test_reset_password_with_invalid_or_tampered_token_fails(client: TestClient):
    """Resetting password with an invalid token fails."""
    res = client.post(
        "/api/auth/forgot-password/reset-password",
        json={
            "email": "any_user@example.com",
            "reset_token": "tampered.or.invalid.token.string",
            "new_password": "NewSecurePassword123!",
        },
    )
    assert res.status_code == 400
    assert "invalid or has expired" in res.json()["detail"].lower()


def test_reset_password_validation_enforces_length(client: TestClient):
    """Passwords shorter than 8 characters are rejected."""
    res = client.post(
        "/api/auth/forgot-password/reset-password",
        json={
            "email": "any_user@example.com",
            "reset_token": "a" * 32,
            "new_password": "short",
        },
    )
    assert res.status_code == 422
