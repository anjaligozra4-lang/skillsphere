from datetime import datetime, timedelta
import html
import secrets
from zoneinfo import ZoneInfo

from fastapi.testclient import TestClient
import pytest
from sqlalchemy import select

from app.core.config import get_settings
from app.core.security import ensure_utc, hash_opaque_token, utc_now
from app.email_service import (
    build_assessment_notification_email,
    build_interview_notification_email,
)
from app.models import (
    Application,
    Assessment,
    AssessmentAssignment,
    AssessmentQuestion,
    Company,
    EmailNotification,
    Interview,
    Job,
    QuestionBank,
    Recruiter,
    User,
)
from app.notification_service import (
    retry_email_notification,
    send_assessment_notification,
    send_interview_notification,
)


from tests.conftest import register_and_login


from tests.test_enhancements import _create_admin_headers, _setup_approved_job


def _setup_job_and_candidate(client: TestClient, database, smtp_outbox: list):
    rec_email = f"rec-{secrets.token_hex(4)}@example.com"
    cand_email = f"cand-{secrets.token_hex(4)}@example.com"

    rec_headers, job_id = _setup_approved_job(
        client,
        database,
        smtp_outbox,
        recruiter_email=rec_email,
        title="Senior AI Engineer",
        skills=["Python", "FastAPI", "SQL"],
    )

    cand_token = register_and_login(client, cand_email, "candidate", smtp_outbox)
    cand_headers = {"Authorization": f"Bearer {cand_token}"}

    # Candidate applies
    apply_res = client.post(f"/api/jobs/{job_id}/apply", headers=cand_headers)
    assert apply_res.status_code == 200
    app_id = apply_res.json()["id"]

    # Shortlist application
    status_res = client.put(
        f"/api/applications/{app_id}/status",
        json={"status": "shortlisted"},
        headers=rec_headers,
    )
    assert status_res.status_code == 200

    return {
        "rec_headers": rec_headers,
        "cand_headers": cand_headers,
        "rec_email": rec_email,
        "cand_email": cand_email,
        "job_id": job_id,
        "app_id": app_id,
    }


def test_assessment_notification_templates():
    """Verify build_assessment_notification_email produces correct subjects, details, and invalidation banners."""
    now = utc_now()
    expires = now + timedelta(days=3)
    prev_expires = now + timedelta(days=1)

    # 1. Assessment Scheduled
    subj, text, html_content = build_assessment_notification_email(
        "assessment_scheduled",
        candidate_name="Rohit Sharma",
        job_title="Senior AI Engineer",
        company_name="SkillSphere AI Labs",
        assessment_title="Python & ML Core Assessment",
        round_name="Round 1 — Technical Assessment",
        duration_minutes=45,
        total_marks=20,
        passing_marks=14,
        total_questions=15,
        instructions="Please ensure your webcam is active and do not refresh the page.",
        scheduled_at=now,
        expires_at=expires,
        recruiter_name="Ananya Verma",
        recruiter_email="ananya.recruiter@skillsphere.com",
        raw_token="test-token-scheduled-123",
    )

    assert subj == "Assessment Scheduled – Senior AI Engineer | SkillSphere"
    assert "Rohit Sharma" in text
    assert "Senior AI Engineer" in text
    assert "SkillSphere AI Labs" in text
    assert "Python & ML Core Assessment" in text
    assert "Round 1 — Technical Assessment" in text
    assert "45 minutes" in text
    assert "Passing Marks: 14" in text
    assert "Ananya Verma" in text
    assert "ananya.recruiter@skillsphere.com" in text
    assert "/assessment/test-token-scheduled-123" in text
    assert "/candidate" in text
    assert "Instructions & How to Attempt:" in text

    assert "Senior AI Engineer" in html_content
    assert "Python &amp; ML Core Assessment" in html_content or "Python & ML Core Assessment" in html_content
    assert "14 marks (out of 20)" in html_content
    assert "Ananya Verma" in html_content
    assert "test-token-scheduled-123" in html_content

    # 2. Assessment Rescheduled
    subj_resched, text_resched, html_resched = build_assessment_notification_email(
        "assessment_rescheduled",
        candidate_name="Rohit Sharma",
        job_title="Senior AI Engineer",
        company_name="SkillSphere AI Labs",
        assessment_title="Python & ML Core Assessment",
        round_name="Round 1 — Technical Assessment",
        duration_minutes=45,
        total_marks=20,
        passing_marks=14,
        total_questions=15,
        scheduled_at=now,
        expires_at=expires,
        previous_expires_at=prev_expires,
        recruiter_name="Ananya Verma",
        raw_token="test-token-rescheduled-456",
    )

    assert subj_resched == "Assessment Rescheduled – Senior AI Engineer | SkillSphere"
    assert "NO LONGER VALID" in text_resched
    assert "IMPORTANT: Your previous assessment deadline or test link is no longer valid." in text_resched
    assert "Previous Deadline:" in html_resched
    assert "No longer valid" in html_resched
    assert "text-decoration:line-through" in html_resched
    assert "test-token-rescheduled-456" in html_resched


def test_interview_notification_templates():
    """Verify build_interview_notification_email produces exact subjects, modes, joining instructions, and reschedule notice."""
    sched_dt = utc_now() + timedelta(days=2)
    prev_dt = utc_now() + timedelta(days=1)

    # 1. Interview Scheduled
    subj, text, html_content = build_interview_notification_email(
        "interview_scheduled",
        candidate_name="Priya Patel",
        job_title="Cloud Architect",
        company_name="Innovate Corp",
        round_number=1,
        round_name="System Design & Architecture",
        interview_mode="online",
        scheduled_at=sched_dt,
        duration_minutes=60,
        timezone_name="Asia/Kolkata",
        meeting_link="https://meet.skillsphere.com/sys-design-1",
        interviewer_name="Vikram Sethi",
        interviewer_email="vikram@innovate.com",
        recruiter_name="Sneha Rao",
        recruiter_email="sneha@innovate.com",
    )

    assert subj == "Interview Invitation – Cloud Architect | SkillSphere Technologies"
    assert "Priya Patel" in text
    assert "Round 1 — System Design & Architecture" in text
    assert "Cloud Architect (Innovate Corp)" in text
    assert "Online Video Interview" in text
    assert "https://meet.skillsphere.com/sys-design-1" in text
    assert "Vikram Sethi" in text
    assert "Instructions for Joining:" in text
    assert "at least 5 minutes before" in text
    assert "/candidate" in text

    assert "System Design &amp; Architecture" in html_content or "System Design & Architecture" in html_content
    assert "https://meet.skillsphere.com/sys-design-1" in html_content
    assert "Vikram Sethi" in html_content
    assert "Instructions for Joining" in html_content

    # 2. Interview Rescheduled
    subj_resched, text_resched, html_resched = build_interview_notification_email(
        "interview_rescheduled",
        candidate_name="Priya Patel",
        job_title="Cloud Architect",
        company_name="Innovate Corp",
        round_number=1,
        round_name="System Design & Architecture",
        interview_mode="in_person",
        scheduled_at=sched_dt,
        duration_minutes=60,
        timezone_name="Asia/Kolkata",
        location="Innovate Towers, 4th Floor, Tech Park",
        interviewer_name="Vikram Sethi",
        previous_scheduled_at=prev_dt,
    )

    assert subj_resched == "Interview Rescheduled – Cloud Architect | SkillSphere Technologies"
    assert "NO LONGER VALID" in text_resched
    assert "IMPORTANT: Your previous interview appointment is no longer valid." in text_resched
    assert "In-Person Interview" in text_resched
    assert "Innovate Towers, 4th Floor, Tech Park" in text_resched
    assert "Previous Schedule:" in html_resched
    assert "text-decoration:line-through" in html_resched
    assert "Schedule Change Notice" in html_resched


def test_recruiter_assign_assessment_triggers_email_notification(client: TestClient, database, smtp_outbox):
    """End-to-end: Recruiter assigns assessment -> candidate receives automatic email with exact subject and details."""
    admin_headers = _create_admin_headers(client, database, smtp_outbox, email="assess-admin@example.com")
    ctx = _setup_job_and_candidate(client, database, smtp_outbox)
    rec_headers = ctx["rec_headers"]
    app_id = ctx["app_id"]
    job_id = ctx["job_id"]
    cand_email = ctx["cand_email"]

    # 1. Admin adds questions to question bank
    q1 = client.post(
        "/api/admin/question-bank",
        json={
            "question_type": "mcq",
            "skill": "Python",
            "category": "core",
            "difficulty": "medium",
            "question_text": "What does GIL stand for in Python?",
            "options": ["Global Interpreter Lock", "General Interface Level", "Global Internal Logic", "Graphic Interface Layer"],
            "correct_option_index": 0,
            "marks": 5,
        },
        headers=admin_headers,
    )
    assert q1.status_code == 201
    q1_id = q1.json()["id"]

    q2 = client.post(
        "/api/admin/question-bank",
        json={
            "question_type": "mcq",
            "skill": "FastAPI",
            "category": "core",
            "difficulty": "medium",
            "question_text": "Which ASGI server is commonly used with FastAPI?",
            "options": ["Uvicorn", "Gunicorn only", "Nginx directly", "Apache HTTPD"],
            "correct_option_index": 0,
            "marks": 5,
        },
        headers=admin_headers,
    )
    assert q2.status_code == 201
    q2_id = q2.json()["id"]

    # 2. Recruiter creates and publishes assessment with questions
    ass_res = client.post(
        "/api/recruiter/assessments",
        json={
            "job_id": job_id,
            "title": "Full Stack Mastery Assessment",
            "instructions": "Answer all 2 questions carefully.",
            "duration_minutes": 40,
            "passing_marks": 5,
            "question_ids": [q1_id, q2_id],
            "status": "published",
        },
        headers=rec_headers,
    )
    assert ass_res.status_code == 201
    assessment_id = ass_res.json()["id"]

    # 2. Recruiter assigns assessment to candidate
    smtp_outbox.clear()
    assign_res = client.post(
        f"/api/recruiter/assessments/{assessment_id}/assign",
        json={"application_ids": [app_id]},
        headers=rec_headers,
    )
    assert assign_res.status_code == 200
    assign_data = assign_res.json()
    assert assign_data["assigned_count"] == 1
    assert assign_data["sent_count"] == 1
    assignment_id = assign_data["results"][0]["assignment_id"]

    # Check SMTP outbox
    assert len(smtp_outbox) >= 1
    email_entry = smtp_outbox[-1]
    assert email_entry["to"] == cand_email
    assert email_entry["subject"] == "Assessment Scheduled – Senior AI Engineer | SkillSphere"
    assert "Full Stack Mastery Assessment" in email_entry["text"]
    assert "40 minutes" in email_entry["text"]
    assert "/assessment/" in email_entry["text"]
    assert "/candidate" in email_entry["text"]

    # Verify EmailNotification database record
    with database() as db:
        notif = db.scalar(
            select(EmailNotification)
            .where(
                EmailNotification.application_id == app_id,
                EmailNotification.notification_type == "assessment_scheduled",
            )
        )
        assert notif is not None
        assert notif.status == "sent"
        assert notif.recipient_email == cand_email
        assert notif.subject == "Assessment Scheduled – Senior AI Engineer | SkillSphere"
        assert notif.sent_at is not None
        assert notif.error_message is None

    # 3. Recruiter resends/reschedules assignment with a new deadline
    future_deadline = (utc_now() + timedelta(days=5)).isoformat()
    smtp_outbox.clear()
    resend_res = client.post(
        f"/api/recruiter/assignments/{assignment_id}/resend",
        json={"expires_at": future_deadline},
        headers=rec_headers,
    )
    assert resend_res.status_code == 200

    # Check rescheduled email
    assert len(smtp_outbox) >= 1
    resched_email = smtp_outbox[-1]
    assert resched_email["to"] == cand_email
    assert resched_email["subject"] == "Assessment Rescheduled – Senior AI Engineer | SkillSphere"
    assert "NO LONGER VALID" in resched_email["text"]
    assert "/assessment/" in resched_email["text"]

    # Verify EmailNotification record for reschedule
    with database() as db:
        resched_notif = db.scalar(
            select(EmailNotification)
            .where(
                EmailNotification.application_id == app_id,
                EmailNotification.notification_type == "assessment_rescheduled",
            )
        )
        assert resched_notif is not None
        assert resched_notif.status == "sent"
        assert resched_notif.subject == "Assessment Rescheduled – Senior AI Engineer | SkillSphere"


def test_recruiter_schedule_and_reschedule_interview_triggers_email(client: TestClient, database, smtp_outbox):
    """End-to-end: Recruiter schedules and reschedules an interview -> candidate receives automated emails."""
    ctx = _setup_job_and_candidate(client, database, smtp_outbox)
    rec_headers = ctx["rec_headers"]
    app_id = ctx["app_id"]
    cand_email = ctx["cand_email"]

    # 1. Schedule Interview
    dt1 = (utc_now() + timedelta(days=3)).replace(microsecond=0).isoformat()
    smtp_outbox.clear()
    sched_res = client.post(
        f"/api/recruiter/applications/{app_id}/interviews",
        json={
            "round_name": "Technical Architecture",
            "interview_mode": "online",
            "scheduled_at": dt1,
            "duration_minutes": 45,
            "timezone": "Asia/Kolkata",
            "meeting_link": "https://meet.skillsphere.com/tech-arch-1",
            "interviewer_name": "VP of Engineering",
            "notes_for_candidate": "Please prepare to walk through your past projects.",
            "send_email": True,
        },
        headers=rec_headers,
    )
    assert sched_res.status_code == 201
    sched_data = sched_res.json()
    interview_id = sched_data["interview"]["id"]
    assert sched_data["notification_status"] == "sent"

    # Verify email
    assert len(smtp_outbox) >= 1
    invitation = smtp_outbox[-1]
    assert invitation["to"] == cand_email
    assert invitation["subject"] == "Interview Invitation – Senior AI Engineer | SkillSphere Technologies"
    assert "Technical Architecture" in invitation["text"]
    assert "https://meet.skillsphere.com/tech-arch-1" in invitation["text"]
    assert "VP of Engineering" in invitation["text"]
    assert "Instructions for Joining:" in invitation["text"]
    assert "/candidate" in invitation["text"]

    # Verify notification in recruiter audit log
    audit_res = client.get("/api/recruiter/notifications", headers=rec_headers)
    assert audit_res.status_code == 200
    types = [item["notification_type"] for item in audit_res.json()["items"]]
    assert "interview_scheduled" in types

    # 2. Reschedule Interview to a new date/time
    dt2 = (utc_now() + timedelta(days=4)).replace(microsecond=0).isoformat()
    smtp_outbox.clear()
    resched_res = client.put(
        f"/api/recruiter/interviews/{interview_id}/reschedule",
        json={
            "scheduled_at": dt2,
            "meeting_link": "https://meet.skillsphere.com/tech-arch-updated",
            "send_email": True,
        },
        headers=rec_headers,
    )
    assert resched_res.status_code == 200
    assert resched_res.json()["rescheduled"] is True

    # Verify rescheduled email
    assert len(smtp_outbox) >= 1
    resched_email = smtp_outbox[-1]
    assert resched_email["to"] == cand_email
    assert resched_email["subject"] == "Interview Rescheduled – Senior AI Engineer | SkillSphere Technologies"
    assert "NO LONGER VALID" in resched_email["text"]
    assert "https://meet.skillsphere.com/tech-arch-updated" in resched_email["text"]

    # 3. Reschedule without change -> no duplicate email sent
    smtp_outbox.clear()
    resched_no_change = client.put(
        f"/api/recruiter/interviews/{interview_id}/reschedule",
        json={
            "scheduled_at": dt2,
            "meeting_link": "https://meet.skillsphere.com/tech-arch-updated",
            "send_email": True,
        },
        headers=rec_headers,
    )
    assert resched_no_change.status_code == 200
    assert resched_no_change.json()["changed"] is False
    assert len(smtp_outbox) == 0


def test_smtp_failure_logging_secret_scrubbing_and_retry(client: TestClient, database, monkeypatch, smtp_outbox):
    """When SMTP delivery fails, secrets are scrubbed, status is set to failed, and retry succeeds."""
    import smtplib

    ctx = _setup_job_and_candidate(client, database, smtp_outbox)
    rec_headers = ctx["rec_headers"]
    app_id = ctx["app_id"]
    job_id = ctx["job_id"]

    settings = get_settings()
    leaked_password = "super-secret-smtp-password-999"
    monkeypatch.setattr(settings, "smtp_password", leaked_password)

    class FailingSMTP:
        def __init__(self, *args, **kwargs):
            pass

        def __enter__(self):
            raise smtplib.SMTPException(f"Connection failed authenticating with {leaked_password}")

        def __exit__(self, exc_type, exc, tb):
            return False

    monkeypatch.setattr("app.email_service.smtplib.SMTP", FailingSMTP)
    monkeypatch.setattr("app.email_service.smtplib.SMTP_SSL", FailingSMTP)

    # Schedule interview while SMTP is broken
    dt = (utc_now() + timedelta(days=2)).replace(microsecond=0).isoformat()
    sched_res = client.post(
        f"/api/recruiter/applications/{app_id}/interviews",
        json={
            "round_name": "Failing SMTP Round",
            "interview_mode": "online",
            "scheduled_at": dt,
            "meeting_link": "https://meet.skillsphere.com/fail-test",
            "send_email": True,
        },
        headers=rec_headers,
    )
    assert sched_res.status_code == 201
    failed_notif_id = sched_res.json()["notification"]["id"]
    assert sched_res.json()["notification_status"] == "failed"

    # Verify secret scrubbing in database
    with database() as db:
        notif = db.get(EmailNotification, failed_notif_id)
        assert notif.status == "failed"
        assert leaked_password not in notif.error_message
        assert "[REDACTED]" in notif.error_message

    # Restore working mocked SMTP and retry failed notification via recruiter API
    class WorkingSMTP:
        def __init__(self, *args, **kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc, tb):
            return False

        def ehlo(self):
            return (250, b"ok")

        def starttls(self):
            return (220, b"ok")

        def login(self, user, password):
            return (235, b"ok")

        def send_message(self, message):
            body = ""
            if message.is_multipart():
                for part in message.walk():
                    if part.get_content_type() == "text/plain":
                        body = part.get_content()
                        break
            else:
                body = message.get_content()
            smtp_outbox.append({"to": message["To"], "subject": message["Subject"], "text": body})
            return {}

    monkeypatch.setattr("app.email_service.smtplib.SMTP", WorkingSMTP)
    monkeypatch.setattr("app.email_service.smtplib.SMTP_SSL", WorkingSMTP)
    smtp_outbox.clear()
    retry_res = client.post(
        f"/api/recruiter/notifications/{failed_notif_id}/resend",
        headers=rec_headers,
    )
    assert retry_res.status_code == 200
    assert retry_res.json()["notification"]["status"] == "sent"
    assert len(smtp_outbox) == 1
    assert "Interview Invitation" in smtp_outbox[0]["subject"]
