import io
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.models import SupportTicket, User
from tests.conftest import login_with_otp, register_and_login


def get_admin_token(client: TestClient, database, smtp_outbox, email: str = "admin_test@skillsphere.com") -> tuple[int, str]:
    token = register_and_login(client, email, "candidate", smtp_outbox)
    with database() as db:
        user = db.scalar(select(User).where(User.email == email))
        user.role = "admin"
        db.commit()
        admin_id = user.id
    admin_token = login_with_otp(client, smtp_outbox, email, "StrongPass123")["access_token"]
    return admin_id, admin_token


def test_create_ticket_validation(client: TestClient, smtp_outbox):
    cand_token = register_and_login(client, "cand_val@test.com", "candidate", smtp_outbox)
    headers = {"Authorization": f"Bearer {cand_token}"}

    # Short subject
    res1 = client.post(
        "/api/support/tickets",
        json={"subject": "ab", "category": "Technical Issue", "description": "This is a detailed description"},
        headers=headers,
    )
    assert res1.status_code == 422
    assert "Subject must be at least 3 characters" in res1.json()["detail"]

    # Invalid category
    res2 = client.post(
        "/api/support/tickets",
        json={"subject": "Valid Subject", "category": "NonExistentCategory", "description": "This is a detailed description"},
        headers=headers,
    )
    assert res2.status_code == 422
    assert "Invalid category" in res2.json()["detail"]

    # Short description
    res3 = client.post(
        "/api/support/tickets",
        json={"subject": "Valid Subject", "category": "Technical Issue", "description": "Too short"},
        headers=headers,
    )
    assert res3.status_code == 422
    assert "Problem description must be at least 10 characters" in res3.json()["detail"]


def test_create_and_list_ticket_success(client: TestClient, smtp_outbox):
    cand_token = register_and_login(client, "cand_success@test.com", "candidate", smtp_outbox)
    headers = {"Authorization": f"Bearer {cand_token}"}

    create_res = client.post(
        "/api/support/tickets",
        json={
            "subject": "Cannot start video interview",
            "category": "Interview",
            "description": "My camera is not detected when I join the LiveKit waiting room.",
            "priority": "high",
        },
        headers=headers,
    )
    assert create_res.status_code == 200
    ticket_data = create_res.json()
    assert ticket_data["ticket_number"].startswith("TCK-")
    assert ticket_data["status"] == "open"
    assert ticket_data["priority"] == "high"
    assert ticket_data["category"] == "Interview"

    # Check listing
    list_res = client.get("/api/support/tickets", headers=headers)
    assert list_res.status_code == 200
    list_data = list_res.json()
    assert list_data["total"] == 1
    assert list_data["items"][0]["ticket_number"] == ticket_data["ticket_number"]

    # In-app notification was generated for candidate
    notifs_res = client.get("/api/candidate/notifications", headers=headers)
    assert notifs_res.status_code == 200
    assert any("Support Ticket Created" in n["title"] for n in notifs_res.json()["items"])


def test_ticket_ownership_isolation(client: TestClient, smtp_outbox):
    cand_a_token = register_and_login(client, "cand_a@test.com", "candidate", smtp_outbox)
    cand_b_token = register_and_login(client, "cand_b@test.com", "candidate", smtp_outbox)

    # Cand A creates ticket
    res_a = client.post(
        "/api/support/tickets",
        json={
            "subject": "Candidate A Private Ticket",
            "category": "Resume",
            "description": "OCR did not parse my certifications correctly.",
        },
        headers={"Authorization": f"Bearer {cand_a_token}"},
    )
    assert res_a.status_code == 200
    ticket_id = res_a.json()["id"]

    # Cand B tries to get Cand A's ticket -> 403 Forbidden
    res_b_get = client.get(
        f"/api/support/tickets/{ticket_id}",
        headers={"Authorization": f"Bearer {cand_b_token}"},
    )
    assert res_b_get.status_code == 403
    assert "permission" in res_b_get.json()["detail"].lower()

    # Cand B tries to reply to Cand A's ticket -> 403 Forbidden
    res_b_post = client.post(
        f"/api/support/tickets/{ticket_id}/messages",
        json={"message": "Unauthorized reply attempt"},
        headers={"Authorization": f"Bearer {cand_b_token}"},
    )
    assert res_b_post.status_code == 403

    # Cand B lists tickets -> Cand B sees 0 tickets
    res_b_list = client.get(
        "/api/support/tickets",
        headers={"Authorization": f"Bearer {cand_b_token}"},
    )
    assert res_b_list.status_code == 200
    assert res_b_list.json()["total"] == 0


def test_recruiter_ticket_flow(client: TestClient, smtp_outbox):
    rec_token = register_and_login(client, "rec_support@test.com", "recruiter", smtp_outbox)
    other_rec_token = register_and_login(client, "rec_other_support@test.com", "recruiter", smtp_outbox)
    cand_token = register_and_login(client, "cand_recruiter_support@test.com", "candidate", smtp_outbox)
    headers = {"Authorization": f"Bearer {rec_token}"}

    create_res = client.post(
        "/api/support/tickets",
        json={
            "subject": "Company approval status question",
            "category": "Recruiter",
            "description": "Our company profile has been submitted and we need verification for job postings.",
            "priority": "medium",
        },
        headers=headers,
    )
    assert create_res.status_code == 200
    rec_ticket = create_res.json()
    assert rec_ticket["user_role"] == "recruiter"
    assert rec_ticket["category"] == "Recruiter"

    other_rec_res = client.post(
        "/api/support/tickets",
        json={
            "subject": "Another recruiter private ticket",
            "category": "Recruiter",
            "description": "This ticket belongs to a different recruiter account.",
        },
        headers={"Authorization": f"Bearer {other_rec_token}"},
    )
    candidate_res = client.post(
        "/api/support/tickets",
        json={
            "subject": "Candidate private ticket",
            "category": "Profile",
            "description": "This ticket belongs to a candidate account.",
        },
        headers={"Authorization": f"Bearer {cand_token}"},
    )
    assert other_rec_res.status_code == candidate_res.status_code == 200

    # Recruiters can list and open their own tickets only.
    list_res = client.get("/api/support/tickets", headers=headers)
    assert list_res.status_code == 200
    assert list_res.json()["total"] == 1
    assert list_res.json()["items"][0]["id"] == rec_ticket["id"]
    for private_ticket in (other_rec_res.json(), candidate_res.json()):
        assert client.get(
            f"/api/support/tickets/{private_ticket['id']}", headers=headers
        ).status_code == 403
        assert client.post(
            f"/api/support/tickets/{private_ticket['id']}/messages",
            json={"message": "Unauthorized cross-account reply."},
            headers=headers,
        ).status_code == 403

    detail_res = client.get(f"/api/support/tickets/{rec_ticket['id']}", headers=headers)
    assert detail_res.status_code == 200
    assert detail_res.json()["messages"] == []

    reply_res = client.post(
        f"/api/support/tickets/{rec_ticket['id']}/messages",
        json={"message": "Following up on our company approval request."},
        headers=headers,
    )
    assert reply_res.status_code == 200
    assert reply_res.json()["ticket_status"] == "open"
    assert client.get(
        f"/api/support/tickets/{rec_ticket['id']}", headers=headers
    ).json()["messages"][0]["message"] == "Following up on our company approval request."

    close_res = client.patch(f"/api/support/tickets/{rec_ticket['id']}/close", headers=headers)
    assert close_res.status_code == 200
    assert close_res.json()["status"] == "closed"
    reopen_res = client.patch(f"/api/support/tickets/{rec_ticket['id']}/reopen", headers=headers)
    assert reopen_res.status_code == 200
    assert reopen_res.json()["status"] == "in_progress"

    list_res = client.get("/api/support/tickets", headers=headers)
    assert list_res.status_code == 200
    assert list_res.json()["total"] == 1


def test_admin_support_management_and_metrics(client: TestClient, database, smtp_outbox):
    cand_token = register_and_login(client, "cand_metric@test.com", "candidate", smtp_outbox)
    admin_id, admin_token = get_admin_token(client, database, smtp_outbox, "admin_support@skillsphere.com")

    # Create ticket as candidate
    cand_res = client.post(
        "/api/support/tickets",
        json={
            "subject": "Assessment issue",
            "category": "Assessments",
            "description": "Timer expired before submitting the last question.",
            "priority": "urgent",
        },
        headers={"Authorization": f"Bearer {cand_token}"},
    )
    assert cand_res.status_code == 200
    ticket_id = cand_res.json()["id"]

    admin_headers = {"Authorization": f"Bearer {admin_token}"}

    # Admin checks metrics
    metrics_res = client.get("/api/support/admin/metrics", headers=admin_headers)
    assert metrics_res.status_code == 200
    metrics = metrics_res.json()
    assert metrics["total_tickets"] >= 1
    assert metrics["open_tickets"] >= 1
    assert metrics["urgent_tickets"] >= 1

    # Admin lists tickets with search & filters
    admin_list = client.get("/api/support/admin/tickets?priority=urgent&category=Assessments", headers=admin_headers)
    assert admin_list.status_code == 200
    assert admin_list.json()["total"] >= 1

    # Admin views ticket conversation
    admin_detail = client.get(f"/api/support/tickets/{ticket_id}", headers=admin_headers)
    assert admin_detail.status_code == 200
    assert admin_detail.json()["id"] == ticket_id

    # Admin replies to ticket -> status auto transitions from open to in_progress
    reply_res = client.post(
        f"/api/support/tickets/{ticket_id}/messages",
        json={"message": "We have reviewed your assessment log and granted a retry attempt."},
        headers=admin_headers,
    )
    assert reply_res.status_code == 200
    assert reply_res.json()["ticket_status"] == "in_progress"

    # Verify ticket status in DB
    updated_detail = client.get(f"/api/support/tickets/{ticket_id}", headers=admin_headers)
    assert updated_detail.json()["status"] == "in_progress"
    assert len(updated_detail.json()["messages"]) == 1

    # Candidate sees admin reply in their notification feed
    cand_notifs = client.get("/api/candidate/notifications", headers={"Authorization": f"Bearer {cand_token}"})
    assert any("Support Ticket Update" in n["title"] for n in cand_notifs.json()["items"])


def test_ticket_status_workflow_and_closure(client: TestClient, database, smtp_outbox):
    cand_token = register_and_login(client, "cand_flow@test.com", "candidate", smtp_outbox)
    _, admin_token = get_admin_token(client, database, smtp_outbox, "admin_flow@skillsphere.com")

    cand_headers = {"Authorization": f"Bearer {cand_token}"}
    admin_headers = {"Authorization": f"Bearer {admin_token}"}

    create_res = client.post(
        "/api/support/tickets",
        json={
            "subject": "Bug in password reset",
            "category": "Account & Login",
            "description": "Password reset button is unresponsive on mobile devices.",
        },
        headers=cand_headers,
    )
    assert create_res.status_code == 200
    ticket_id = create_res.json()["id"]

    # Candidate closes ticket
    close_res = client.patch(f"/api/support/tickets/{ticket_id}/close", headers=cand_headers)
    assert close_res.status_code == 200
    assert close_res.json()["status"] == "closed"
    assert close_res.json()["closed_at"] is not None

    # Replying to closed ticket is rejected with 400
    reply_res = client.post(
        f"/api/support/tickets/{ticket_id}/messages",
        json={"message": "Trying to post to closed ticket"},
        headers=cand_headers,
    )
    assert reply_res.status_code == 400
    assert "ticket is closed" in reply_res.json()["detail"].lower()

    # Reopening ticket
    reopen_res = client.patch(f"/api/support/tickets/{ticket_id}/reopen", headers=cand_headers)
    assert reopen_res.status_code == 200
    assert reopen_res.json()["status"] == "in_progress"
    assert reopen_res.json()["closed_at"] is None

    # Replying now succeeds
    reply_res2 = client.post(
        f"/api/support/tickets/{ticket_id}/messages",
        json={"message": "Reopened because problem occurred again."},
        headers=cand_headers,
    )
    assert reply_res2.status_code == 200

    # Admin marks resolved
    resolve_res = client.patch(
        f"/api/support/admin/tickets/{ticket_id}/status",
        json={"status": "resolved"},
        headers=admin_headers,
    )
    assert resolve_res.status_code == 200
    assert resolve_res.json()["status"] == "resolved"
    assert resolve_res.json()["resolved_at"] is not None


def test_admin_priority_and_assignment(client: TestClient, database, smtp_outbox):
    cand_token = register_and_login(client, "cand_prio@test.com", "candidate", smtp_outbox)
    admin_id, admin_token = get_admin_token(client, database, smtp_outbox, "admin_prio@skillsphere.com")

    cand_headers = {"Authorization": f"Bearer {cand_token}"}
    admin_headers = {"Authorization": f"Bearer {admin_token}"}

    create_res = client.post(
        "/api/support/tickets",
        json={
            "subject": "General question",
            "category": "Other",
            "description": "How do I download my candidate profile as a PDF?",
            "priority": "low",
        },
        headers=cand_headers,
    )
    assert create_res.status_code == 200
    ticket_id = create_res.json()["id"]

    # Admin updates priority to high
    prio_res = client.patch(
        f"/api/support/admin/tickets/{ticket_id}/priority",
        json={"priority": "high"},
        headers=admin_headers,
    )
    assert prio_res.status_code == 200
    assert prio_res.json()["priority"] == "high"

    # Admin assigns ticket to self
    assign_res = client.patch(
        f"/api/support/admin/tickets/{ticket_id}/assign",
        json={"assigned_admin_id": admin_id},
        headers=admin_headers,
    )
    assert assign_res.status_code == 200
    assert assign_res.json()["assigned_admin_id"] == admin_id


def test_attachment_validation_and_download(client: TestClient, smtp_outbox):
    cand_token = register_and_login(client, "cand_att@test.com", "candidate", smtp_outbox)
    other_token = register_and_login(client, "cand_other@test.com", "candidate", smtp_outbox)
    cand_headers = {"Authorization": f"Bearer {cand_token}"}

    # Reject disallowed file extension
    disallowed_file = io.BytesIO(b"malicious script")
    bad_res = client.post(
        "/api/support/tickets",
        data={
            "subject": "Malicious file attempt",
            "category": "Technical Issue",
            "description": "Trying to upload an invalid file extension.",
        },
        files={"file": ("malicious.exe", disallowed_file, "application/x-msdownload")},
        headers=cand_headers,
    )
    assert bad_res.status_code in (415, 422)

    # Valid PNG image
    valid_png_bytes = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x06\x00\x00\x00\x1f\x15c4"
    valid_file = io.BytesIO(valid_png_bytes)
    good_res = client.post(
        "/api/support/tickets",
        data={
            "subject": "Screenshot of bug",
            "category": "Technical Issue",
            "description": "Here is the screenshot of the visual glitch on mobile.",
        },
        files={"file": ("screenshot.png", valid_file, "image/png")},
        headers=cand_headers,
    )
    assert good_res.status_code == 200
    ticket = good_res.json()
    assert ticket["attachment"] is not None
    stored_name = ticket["attachment"]["stored_filename"]

    # Owner can download
    dl_res = client.get(
        f"/api/support/tickets/{ticket['id']}/attachments/{stored_name}",
        headers=cand_headers,
    )
    assert dl_res.status_code == 200
    assert dl_res.content == valid_png_bytes

    # Other candidate cannot download -> 403
    other_dl_res = client.get(
        f"/api/support/tickets/{ticket['id']}/attachments/{stored_name}",
        headers={"Authorization": f"Bearer {other_token}"},
    )
    assert other_dl_res.status_code == 403


def test_unauthenticated_requests_rejected(client: TestClient):
    assert client.get("/api/support/tickets").status_code == 401
    assert client.post("/api/support/tickets", json={"subject": "Test"}).status_code == 401
    assert client.get("/api/support/admin/metrics").status_code == 401
