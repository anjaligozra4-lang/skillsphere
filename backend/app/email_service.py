from datetime import datetime
from email.message import EmailMessage
from email.utils import formataddr, parseaddr
import html
import ipaddress
import logging
import re
import smtplib
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from app.core.config import get_settings
from app.core.security import ensure_utc, utc_now


logger = logging.getLogger(__name__)


def _is_loopback_smtp_host(host: str) -> bool:
    normalized = (host or "").strip().lower()
    if normalized == "localhost":
        return True
    try:
        return ipaddress.ip_address(normalized).is_loopback
    except ValueError:
        return False


def _missing_qa_smtp_variables(settings) -> list[str]:
    if not settings.qa_email_sink_enabled:
        return ["QA_EMAIL_SINK_ENABLED"]

    missing = []
    if not _is_loopback_smtp_host(settings.qa_smtp_host):
        missing.append("QA_SMTP_HOST (must be loopback)")
    try:
        port = int(settings.qa_smtp_port)
    except (TypeError, ValueError):
        port = 0
    if not 1 <= port <= 65535:
        missing.append("QA_SMTP_PORT")
    sender = (settings.qa_smtp_from_email or "").strip()
    if not sender or parseaddr(sender)[1] != sender or "@" not in sender:
        missing.append("QA_SMTP_FROM_EMAIL")
    if bool(settings.qa_smtp_username) != bool(settings.qa_smtp_password):
        missing.append("QA_SMTP_USERNAME and QA_SMTP_PASSWORD (both or neither)")
    return missing


class EmailConfigurationError(RuntimeError):
    """Raised when SMTP settings are incomplete or missing."""


class EmailDeliveryError(RuntimeError):
    """Raised when the SMTP provider fails or rejects delivery."""


def missing_smtp_variables() -> list[str]:
    settings = get_settings()
    if settings.app_env.strip().lower() == "qa":
        return _missing_qa_smtp_variables(settings)

    missing = []
    if not (settings.smtp_host or "").strip():
        missing.append("SMTP_HOST")
    if not settings.smtp_port:
        missing.append("SMTP_PORT")
    if not (settings.smtp_username or "").strip():
        missing.append("SMTP_USERNAME")
    if not (settings.smtp_password or "").strip():
        missing.append("SMTP_PASSWORD")
    if not (settings.smtp_from_email or "").strip():
        missing.append("SMTP_FROM_EMAIL")
    return missing


def is_smtp_configured() -> bool:
    return len(missing_smtp_variables()) == 0


def smtp_configuration_instructions() -> str:
    settings = get_settings()
    if settings.app_env.strip().lower() == "qa":
        return (
            "QA email is disabled unless QA_EMAIL_SINK_ENABLED=true and a valid "
            "loopback QA_SMTP_HOST, QA_SMTP_PORT, and QA_SMTP_FROM_EMAIL are configured."
        )

    missing = missing_smtp_variables()
    missing_str = ", ".join(missing) if missing else "SMTP settings"
    return (
        f"Email delivery is not configured (missing: {missing_str}). "
        "Configure SMTP_HOST, SMTP_PORT, SMTP_USERNAME, SMTP_PASSWORD, "
        "SMTP_FROM_EMAIL, and SMTP_FROM_NAME=SkillSphere in backend/.env and restart the backend."
    )


def sanitize_email_error(exc: Exception | str, *secrets_to_scrub: str) -> str:
    """Return a clean error message with any SMTP credentials scrubbed."""
    msg = str(exc) or exc.__class__.__name__
    for secret in secrets_to_scrub:
        if secret and len(secret.strip()) >= 3:
            msg = msg.replace(secret, "[REDACTED]").replace(secret.strip(), "[REDACTED]")
    return msg


def _send_email_via_smtp(to_email: str, subject: str, text_body: str, html_body: str) -> None:
    settings = get_settings()
    is_qa = settings.app_env.strip().lower() == "qa"
    if is_qa:
        if not settings.qa_email_sink_enabled:
            logger.warning("QA email blocked: delivery is disabled; no email was sent.")
            raise EmailDeliveryError("QA email blocked: delivery is disabled; no email was sent.")
        if _missing_qa_smtp_variables(settings):
            logger.warning("QA email blocked: local sink configuration is invalid; no email was sent.")
            raise EmailConfigurationError(
                "QA email blocked: valid loopback sink configuration is required; no email was sent."
            )
        host = settings.qa_smtp_host.strip()
        port = int(settings.qa_smtp_port)
        username = settings.qa_smtp_username.strip()
        password = settings.qa_smtp_password
        sender_email = settings.qa_smtp_from_email.strip()
    else:
        if not is_smtp_configured():
            raise EmailConfigurationError(smtp_configuration_instructions())
        host = settings.smtp_host.strip()
        port = int(settings.smtp_port)
        username = settings.smtp_username.strip()
        password = settings.smtp_password
        sender_email = settings.smtp_from_email.strip()

    message = EmailMessage()
    sender_name = "SkillSphere QA" if is_qa else (settings.smtp_from_name or "SkillSphere").strip()
    message["Subject"] = subject
    message["From"] = formataddr((sender_name, sender_email))
    message["To"] = to_email.strip()
    message.set_content(text_body)
    message.add_alternative(html_body, subtype="html")

    try:
        if is_qa:
            # QA can only reach the explicitly opted-in loopback test sink.
            with smtplib.SMTP(host, port, timeout=15) as server:
                if username:
                    server.login(username, password)
                refused = server.send_message(message)
            if refused:
                logger.warning("QA email blocked: local test sink rejected the message; no email was sent.")
                raise EmailDeliveryError(
                    "QA email blocked: local test sink rejected the message; no email was sent."
                )
            logger.info("QA email captured by local test sink; external delivery was not attempted.")
        else:
            if settings.smtp_use_ssl or port == 465:
                with smtplib.SMTP_SSL(host, port, timeout=15) as server:
                    server.login(username, password)
                    refused = server.send_message(message)
            else:
                with smtplib.SMTP(host, port, timeout=15) as server:
                    server.ehlo()
                    if settings.smtp_use_tls:
                        server.starttls()
                        server.ehlo()
                    server.login(username, password)
                    refused = server.send_message(message)
            if refused:
                raise EmailDeliveryError(f"SMTP server refused recipient(s): {', '.join(refused.keys())}")
    except EmailDeliveryError:
        raise
    except Exception as exc:
        if is_qa:
            logger.warning(
                "QA email blocked: local sink delivery failed (%s); no email was sent.",
                type(exc).__name__,
            )
            raise EmailDeliveryError(
                "QA email blocked: local test sink is unavailable; no email was sent."
            ) from None
        if isinstance(exc, (smtplib.SMTPException, OSError)):
            logger.warning("SMTP email delivery failed for %s: %s", to_email, type(exc).__name__)
            raise EmailDeliveryError(
                f"Email delivery failed via SMTP provider: {sanitize_email_error(exc, settings.smtp_password, settings.smtp_username)}"
            ) from exc
        raise


def _send_email_via_resend(to_email: str, subject: str, text_body: str, html_body: str) -> None:
    settings = get_settings()
    api_key = (getattr(settings, "resend_api_key", "") or "").strip()
    if not api_key:
        raise EmailConfigurationError("Resend API key is not configured.")
    from_email = (getattr(settings, "resend_from_email", "") or "").strip() or "SkillSphere <onboarding@resend.dev>"

    payload = {
        "from": from_email,
        "to": [to_email.strip()],
        "subject": subject,
        "text": text_body,
        "html": html_body,
    }

    try:
        import httpx
        with httpx.Client(timeout=15.0) as client:
            resp = client.post(
                "https://api.resend.com/emails",
                headers={
                    "Authorization": f"Bearer {api_key}",
                    "Content-Type": "application/json",
                },
                json=payload,
            )
            if resp.status_code >= 400:
                logger.warning("Resend API rejected email: status=%s body=%s", resp.status_code, resp.text)
                raise EmailDeliveryError(f"Resend email delivery failed with status {resp.status_code}: {resp.text}")
            logger.info("Email delivered successfully via Resend API to %s", to_email)
    except EmailDeliveryError:
        raise
    except Exception as exc:
        logger.warning("Resend API delivery error for %s: %s", to_email, type(exc).__name__)
        raise EmailDeliveryError(f"Email delivery failed via Resend API: {sanitize_email_error(exc, api_key)}") from exc


def send_email(to_email: str, subject: str, text_body: str, html_body: str) -> None:
    """Send an email using Resend (preferred for Render Free) or SMTP fallback."""
    settings = get_settings()

    # 1. If Resend API key is configured, use Resend API directly over HTTPS
    if (getattr(settings, "resend_api_key", None) or "").strip():
        try:
            _send_email_via_resend(to_email, subject, text_body, html_body)
            return
        except Exception as exc:
            logger.warning("Resend delivery failed; checking if SMTP fallback is available: %s", exc)
            if is_smtp_configured():
                _send_email_via_smtp(to_email, subject, text_body, html_body)
                return
            raise

    # 2. If SMTP is configured or QA environment, use SMTP
    if is_smtp_configured() or settings.app_env.strip().lower() == "qa":
        _send_email_via_smtp(to_email, subject, text_body, html_body)
        return

    # 3. In development / testing without email configured, log safely rather than crash
    if settings.app_env.strip().lower() in ("development", "test", "testing"):
        logger.warning("Email delivery skipped (no Resend API key or SMTP configured) for recipient: %s", to_email)
        return

    raise EmailConfigurationError(
        "No email provider is configured. Please configure RESEND_API_KEY (recommended for Render) or SMTP settings."
    )


def send_otp_email(to_email: str, full_name: str, otp_code: str, expire_minutes: int = 5) -> None:
    safe_name = html.escape(full_name or "SkillSphere User")
    safe_otp = html.escape(otp_code)
    subject = "Your SkillSphere Login Verification Code"

    text_body = (
        f"Hello {full_name or 'there'},\n\n"
        f"Your SkillSphere one-time login verification code is: {otp_code}\n\n"
        f"This code expires in {expire_minutes} minutes and allows up to 5 verification attempts.\n"
        "If you did not try to sign in to SkillSphere, please ignore this email and secure your password.\n\n"
        "— SkillSphere Security Team"
    )

    html_body = f"""<!DOCTYPE html>
<html lang="en">
<body style="margin:0;padding:24px;background:#f4f6fb;font-family:Arial,Helvetica,sans-serif;color:#18213a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e2e8f0;">
    <tr>
      <td style="padding:24px 28px;background:linear-gradient(120deg,#4f46e5,#6366f1,#0891b2);color:#ffffff;">
        <div style="font-size:22px;font-weight:800;letter-spacing:-0.4px;">SkillSphere</div>
        <div style="font-size:13px;opacity:0.9;margin-top:4px;">Secure Account Verification</div>
      </td>
    </tr>
    <tr>
      <td style="padding:28px;">
        <p style="margin:0 0 14px;font-size:15px;">Hello <strong>{safe_name}</strong>,</p>
        <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#475569;">
          Use the six-digit verification code below to complete your sign-in to SkillSphere.
        </p>
        <div style="margin:20px 0;padding:18px;text-align:center;background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;">
          <span style="font-size:32px;font-weight:800;letter-spacing:8px;color:#4f46e5;font-family:monospace;">{safe_otp}</span>
        </div>
        <p style="margin:0 0 10px;font-size:13px;color:#475569;">
          This code expires in <strong>{expire_minutes} minutes</strong> and can only be used once.
        </p>
        <p style="margin:0;font-size:12px;color:#64748b;line-height:1.6;">
          If you did not request this sign-in, you can safely ignore this message. Never share your OTP with anyone.
        </p>
      </td>
    </tr>
    <tr>
      <td style="padding:16px 28px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b;">
        SkillSphere Recruitment Platform · Automated Security Notification
      </td>
    </tr>
  </table>
</body>
</html>"""

    send_email(to_email, subject, text_body, html_body)


def send_password_reset_email(to_email: str, full_name: str, otp_code: str, expire_minutes: int = 10) -> None:
    safe_name = html.escape(full_name or "SkillSphere User")
    safe_otp = html.escape(otp_code)
    subject = "SkillSphere Password Reset Verification Code"

    text_body = (
        f"Hello {full_name or 'there'},\n\n"
        f"You recently requested to reset the password for your SkillSphere account.\n\n"
        f"Your six-digit password reset verification code is: {otp_code}\n\n"
        f"This code will expire in {expire_minutes} minutes and allows up to 5 verification attempts.\n\n"
        "If you did not request this password reset, please ignore this email. Your current password remains secure.\n\n"
        "— SkillSphere Security Team"
    )

    html_body = f"""<!DOCTYPE html>
<html lang="en">
<body style="margin:0;padding:24px;background:#f4f6fb;font-family:Arial,Helvetica,sans-serif;color:#18213a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e2e8f0;box-shadow:0 4px 16px rgba(0,0,0,0.06);">
    <tr>
      <td style="padding:28px 32px;background:linear-gradient(135deg,#4f46e5 0%,#6366f1 50%,#0891b2 100%);color:#ffffff;">
        <div style="font-size:24px;font-weight:800;letter-spacing:-0.5px;">SkillSphere</div>
        <div style="font-size:13px;opacity:0.92;margin-top:4px;font-weight:500;">Password Reset Verification</div>
      </td>
    </tr>
    <tr>
      <td style="padding:32px;">
        <p style="margin:0 0 16px;font-size:16px;font-weight:600;color:#1e293b;">Hello {safe_name},</p>
        <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#475569;">
          We received a request to reset the password for your SkillSphere account. Enter the six-digit verification code below to set a new password:
        </p>
        <div style="margin:24px 0;padding:20px;text-align:center;background:#f8fafc;border:1.5px dashed #c7d2fe;border-radius:12px;">
          <span style="font-size:34px;font-weight:800;letter-spacing:10px;color:#4f46e5;font-family:monospace;display:inline-block;padding-left:10px;">{safe_otp}</span>
        </div>
        <div style="margin:20px 0 0;padding:12px 16px;background:#eff6ff;border-radius:8px;border-left:4px solid #3b82f6;">
          <p style="margin:0;font-size:13px;line-height:1.5;color:#1e40af;">
            ⏳ <strong>Security Notice:</strong> This code is valid for <strong>{expire_minutes} minutes</strong> and allows a maximum of 5 verification attempts.
          </p>
        </div>
        <p style="margin:20px 0 0;font-size:12px;color:#64748b;line-height:1.6;">
          If you did not request a password reset, you can safely disregard this email. Your current password remains active and secure. Never share this code with anyone.
        </p>
      </td>
    </tr>
    <tr>
      <td style="padding:18px 32px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b;text-align:center;">
        SkillSphere Recruitment Platform · Automated Security Notification
      </td>
    </tr>
  </table>
</body>
</html>"""

    send_email(to_email, subject, text_body, html_body)


_ASSESSMENT_EMAIL_CONFIG: dict[str, dict[str, str]] = {
    "assessment_scheduled": {
        "subtitle": "Technical Assessment Assigned",
        "subject": "Assessment Scheduled – {job_title} | SkillSphere",
        "lead_text": "You have been assigned the '{assessment_title}' assessment for {job_title} at {company_name}.",
        "lead_html": "You have been assigned the <strong>{assessment_title}</strong> assessment ({round_name}) for the <strong>{job_title}</strong> position at <strong>{company_name}</strong>.",
        "footer": "SkillSphere Recruitment Platform · Assessment Notification",
    },
    "assessment_rescheduled": {
        "subtitle": "Assessment Schedule Updated",
        "subject": "Assessment Rescheduled – {job_title} | SkillSphere",
        "lead_text": "Please note that your assessment schedule and deadline for '{assessment_title}' ({job_title} at {company_name}) has been rescheduled.",
        "lead_html": "Please note that your <strong>{assessment_title}</strong> assessment deadline for <strong>{job_title}</strong> at <strong>{company_name}</strong> has been <strong>rescheduled</strong>. Updated details and deadline are below:",
        "footer": "SkillSphere Recruitment Platform · Updated Assessment Schedule",
    },
}


def build_assessment_notification_email(
    notification_type: str,
    candidate_name: str,
    job_title: str,
    company_name: str,
    *,
    assessment_title: str,
    round_name: str = "Round 1 — Technical Assessment",
    duration_minutes: int,
    total_marks: int | None = None,
    passing_marks: int | None = None,
    total_questions: int | None = None,
    instructions: str | None = None,
    scheduled_at: datetime | None = None,
    expires_at: datetime | None = None,
    previous_expires_at: datetime | None = None,
    recruiter_name: str | None = None,
    recruiter_email: str | None = None,
    raw_token: str | None = None,
    portal_url: str | None = None,
) -> tuple[str, str, str]:
    """Build SkillSphere-branded (subject, text_body, html_body) for assessment scheduled/rescheduled emails."""
    cfg = _ASSESSMENT_EMAIL_CONFIG.get(notification_type)
    if not cfg:
        raise ValueError(f"Unsupported assessment notification type: {notification_type}")

    settings = get_settings()
    base_url = (portal_url or settings.frontend_base_url or "http://localhost:5174").rstrip("/")
    dashboard_url = f"{base_url}/candidate"
    test_link = f"{base_url}/assessment/{raw_token}" if raw_token else dashboard_url

    display_name = (candidate_name or "Candidate").strip()
    clean_job = (job_title or "Role").strip()
    clean_company = (company_name or "SkillSphere Partner").strip()
    clean_title = (assessment_title or "Skill Assessment").strip()
    clean_round = (round_name or "Round 1 — Technical Assessment").strip()
    clean_instructions = (instructions or "").strip()
    clean_recruiter = (recruiter_name or "").strip()
    clean_recruiter_email = (recruiter_email or "").strip()

    dt_utc = ensure_utc(scheduled_at) or utc_now()
    date_str = dt_utc.strftime("%B %d, %Y")
    time_str = dt_utc.strftime("%I:%M %p UTC")

    exp_utc = ensure_utc(expires_at)
    expiry_str = exp_utc.strftime("%B %d, %Y at %I:%M %p UTC") if exp_utc else "See candidate portal"

    prev_exp_utc = ensure_utc(previous_expires_at)
    prev_expiry_str = prev_exp_utc.strftime("%B %d, %Y at %I:%M %p UTC") if prev_exp_utc else None

    fmt_ctx = {
        "job_title": clean_job,
        "company_name": clean_company,
        "assessment_title": clean_title,
        "round_name": clean_round,
    }
    subject = cfg["subject"].format(**fmt_ctx)
    lead_text = cfg["lead_text"].format(**fmt_ctx)

    text_lines = [
        f"Hello {display_name},",
        "",
        lead_text,
        "",
        "Assessment Details:",
        f"- Assessment: {clean_title}",
        f"- Round: {clean_round}",
        f"- Role: {clean_job} ({clean_company})",
        f"- Scheduled Date: {date_str}",
        f"- Scheduled Time: {time_str}",
        f"- Duration: {int(duration_minutes)} minutes",
    ]
    if total_questions:
        text_lines.append(f"- Questions: {int(total_questions)} Multiple-Choice Questions")
    if total_marks is not None:
        text_lines.append(f"- Total Marks: {total_marks}")
    if passing_marks is not None:
        text_lines.append(f"- Passing Marks: {passing_marks}" + (f" / {total_marks}" if total_marks else ""))
    text_lines.append(f"- Expiration Deadline: {expiry_str}")
    if notification_type == "assessment_rescheduled" and prev_expiry_str:
        text_lines.append(f"- Previous Deadline: {prev_expiry_str} (NO LONGER VALID)")

    if notification_type == "assessment_rescheduled":
        text_lines.extend([
            "",
            "IMPORTANT: Your previous assessment deadline or test link is no longer valid. Please access your assessment using the updated link below before the new expiration deadline.",
        ])

    text_lines.extend([
        "",
        "Instructions & How to Attempt:",
        f"1. Log in to your SkillSphere Candidate Dashboard at: {dashboard_url}",
        f"2. Or launch the assessment directly using your secure access link: {test_link}",
        f"3. Once started, the timer runs continuously for {int(duration_minutes)} minutes.",
        "4. Ensure a reliable, stable internet connection throughout the test.",
        "5. Do not refresh or navigate away from the test window during your session.",
    ])
    if clean_instructions:
        text_lines.extend(["", "Specific Instructions:", clean_instructions])

    text_lines.extend([
        "",
        "Company & Recruiter Details:",
        f"- Company: {clean_company}",
    ])
    if clean_recruiter:
        text_lines.append(f"- Recruiter: {clean_recruiter}")
    if clean_recruiter_email:
        text_lines.append(f"- Recruiter Contact: {clean_recruiter_email}")

    text_lines.extend([
        "",
        f"Direct Assessment Link: {test_link}",
        f"Candidate Dashboard: {dashboard_url}",
        "",
        "— SkillSphere Recruitment Team",
    ])
    text_body = "\n".join(text_lines)

    lead_html = cfg["lead_html"].format(
        job_title=html.escape(clean_job),
        company_name=html.escape(clean_company),
        assessment_title=html.escape(clean_title),
        round_name=html.escape(clean_round),
    )

    detail_rows = [
        f"<div><strong>Assessment:</strong> {html.escape(clean_title)}</div>",
        f"<div><strong>Round:</strong> {html.escape(clean_round)}</div>",
        f"<div><strong>Position:</strong> {html.escape(clean_job)} ({html.escape(clean_company)})</div>",
        f"<div><strong>Scheduled Date:</strong> {html.escape(date_str)}</div>",
        f"<div><strong>Scheduled Time:</strong> {html.escape(time_str)}</div>",
        f"<div><strong>Duration:</strong> {int(duration_minutes)} minutes once started</div>",
    ]
    if total_questions:
        detail_rows.append(f"<div><strong>Format:</strong> {int(total_questions)} Multiple-Choice Questions</div>")
    if total_marks is not None:
        detail_rows.append(f"<div><strong>Total Marks:</strong> {int(total_marks)}</div>")
    if passing_marks is not None:
        passing_label = f"{passing_marks} marks" + (f" (out of {total_marks})" if total_marks else "")
        detail_rows.append(f"<div><strong>Passing Marks:</strong> {html.escape(passing_label)}</div>")
    detail_rows.append(f"<div><strong>Expiration Deadline:</strong> {html.escape(expiry_str)}</div>")
    if notification_type == "assessment_rescheduled" and prev_expiry_str:
        detail_rows.append(
            f'<div><strong>Previous Deadline:</strong> <span style="text-decoration:line-through;color:#94a3b8;">{html.escape(prev_expiry_str)}</span> <span style="color:#dc2626;font-size:11px;font-weight:700;margin-left:4px;">(No longer valid)</span></div>'
        )

    details_html = (
        '<div style="margin:16px 0;padding:16px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;font-size:13px;line-height:1.7;color:#334155;">'
        + "".join(detail_rows)
        + "</div>"
    )

    reschedule_alert_html = ""
    if notification_type == "assessment_rescheduled":
        prev_display = f" ({html.escape(prev_expiry_str)})" if prev_expiry_str else ""
        reschedule_alert_html = (
            '<div style="margin:16px 0;padding:14px;background:#fef2f2;border-left:4px solid #ef4444;border-radius:8px;">'
            '<div style="font-size:13px;font-weight:700;color:#991b1b;margin-bottom:4px;">Assessment Schedule Update</div>'
            f'<div style="font-size:13px;line-height:1.6;color:#7f1d1d;">'
            f'Please note that your previous assessment deadline{prev_display} and test link are <strong>no longer valid</strong>. '
            'Please access your assessment using the updated link below before the new expiration deadline.'
            '</div>'
            '</div>'
        )

    instructions_box_html = (
        '<div style="margin:16px 0;padding:16px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;">'
        '<div style="font-size:13px;font-weight:700;color:#18213a;margin-bottom:8px;">Instructions &amp; How to Attempt</div>'
        '<ol style="margin:0;padding-left:18px;font-size:13px;line-height:1.65;color:#475569;">'
        f'<li>Log in to your <strong>Candidate Dashboard</strong> at <a href="{html.escape(dashboard_url, quote=True)}" style="color:#4f46e5;font-weight:600;">{html.escape(dashboard_url)}</a> or launch the test via the button below.</li>'
        f'<li>Once started, the assessment timer runs continuously for <strong>{int(duration_minutes)} minutes</strong>.</li>'
        '<li>Ensure a reliable, high-speed internet connection in a quiet environment.</li>'
        '<li>Do not refresh or leave the test browser tab during the attempt.</li>'
        '<li>Submit your answers before the deadline expires.</li>'
        '</ol>'
        '</div>'
    )

    extra_instructions_html = ""
    if clean_instructions:
        extra_instructions_html = (
            '<div style="margin:14px 0;padding:14px;background:#f8fafc;border-left:4px solid #4f46e5;border-radius:6px;">'
            '<div style="font-size:12px;font-weight:700;color:#4f46e5;margin-bottom:4px;">Recruiter Instructions</div>'
            f'<div style="font-size:13px;line-height:1.6;color:#334155;">{html.escape(clean_instructions).replace(chr(10), "<br/>")}</div>'
            '</div>'
        )

    company_box_html = (
        f'<div style="margin:16px 0;padding:12px 16px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;font-size:13px;line-height:1.6;color:#334155;">'
        f'<div><strong>Hiring Organization:</strong> {html.escape(clean_company)}</div>'
    )
    if clean_recruiter:
        company_box_html += f'<div><strong>Recruiter:</strong> {html.escape(clean_recruiter)}</div>'
    if clean_recruiter_email:
        company_box_html += f'<div><strong>Recruiter Contact:</strong> <a href="mailto:{html.escape(clean_recruiter_email)}" style="color:#4f46e5;">{html.escape(clean_recruiter_email)}</a></div>'
    company_box_html += '</div>'

    safe_link = html.escape(test_link, quote=True)
    safe_dash = html.escape(dashboard_url, quote=True)
    body_html = (
        f'<p style="margin:0 0 16px;font-size:14px;line-height:1.65;color:#334155;">{lead_html}</p>'
        f"{reschedule_alert_html}"
        f"{details_html}"
        f"{instructions_box_html}"
        f"{extra_instructions_html}"
        f"{company_box_html}"
        f'<div style="text-align:center;margin:24px 0;">'
        f'<a href="{safe_link}" style="display:inline-block;padding:13px 28px;background:#4f46e5;color:#ffffff;text-decoration:none;font-weight:700;border-radius:10px;font-size:14px;">Start Assessment</a>'
        f'</div>'
        f'<p style="margin:12px 0 0;font-size:12px;color:#64748b;word-break:break-all;">'
        f'Direct Assessment Link: <a href="{safe_link}" style="color:#4f46e5;">{safe_link}</a><br/>'
        f'Candidate Dashboard: <a href="{safe_dash}" style="color:#4f46e5;">{safe_dash}</a>'
        f'</p>'
        f'<p style="margin:16px 0 0;font-size:13px;color:#334155;">— SkillSphere Recruitment Team</p>'
    )
    html_body = _render_branded_email(cfg["subtitle"], display_name, body_html, cfg["footer"])
    return subject, text_body, html_body


def send_assessment_invitation_email(
    to_email: str,
    candidate_name: str,
    job_title: str,
    company_name: str,
    assessment_title: str,
    test_link: str,
    expires_at: datetime,
    instructions: str,
    duration_minutes: int,
    question_count: int,
    *,
    round_name: str = "Round 1 — Technical Assessment",
    total_marks: int | None = None,
    passing_marks: int | None = None,
    scheduled_at: datetime | None = None,
    previous_expires_at: datetime | None = None,
    recruiter_name: str | None = None,
    recruiter_email: str | None = None,
    notification_type: str = "assessment_scheduled",
    portal_url: str | None = None,
) -> None:
    recipient = validate_recipient_email(to_email)
    raw_token = test_link.rsplit("/", 1)[-1] if "/assessment/" in test_link else None
    subject, text_body, html_body = build_assessment_notification_email(
        notification_type=notification_type,
        candidate_name=candidate_name,
        job_title=job_title,
        company_name=company_name,
        assessment_title=assessment_title,
        round_name=round_name,
        duration_minutes=duration_minutes,
        total_marks=total_marks,
        passing_marks=passing_marks,
        total_questions=question_count,
        instructions=instructions,
        scheduled_at=scheduled_at,
        expires_at=expires_at,
        previous_expires_at=previous_expires_at,
        recruiter_name=recruiter_name,
        recruiter_email=recruiter_email,
        raw_token=raw_token,
        portal_url=portal_url,
    )
    send_email(recipient, subject, text_body, html_body)


def send_assessment_scheduled_email(
    to_email: str,
    candidate_name: str,
    job_title: str,
    company_name: str,
    assessment_title: str,
    test_link: str,
    expires_at: datetime,
    instructions: str,
    duration_minutes: int,
    question_count: int,
    *,
    round_name: str = "Round 1 — Technical Assessment",
    total_marks: int | None = None,
    passing_marks: int | None = None,
    scheduled_at: datetime | None = None,
    recruiter_name: str | None = None,
    recruiter_email: str | None = None,
    portal_url: str | None = None,
) -> None:
    send_assessment_invitation_email(
        to_email,
        candidate_name,
        job_title,
        company_name,
        assessment_title,
        test_link,
        expires_at,
        instructions,
        duration_minutes,
        question_count,
        round_name=round_name,
        total_marks=total_marks,
        passing_marks=passing_marks,
        scheduled_at=scheduled_at,
        recruiter_name=recruiter_name,
        recruiter_email=recruiter_email,
        notification_type="assessment_scheduled",
        portal_url=portal_url,
    )


def send_assessment_rescheduled_email(
    to_email: str,
    candidate_name: str,
    job_title: str,
    company_name: str,
    assessment_title: str,
    test_link: str,
    expires_at: datetime,
    instructions: str,
    duration_minutes: int,
    question_count: int,
    *,
    previous_expires_at: datetime | None = None,
    round_name: str = "Round 1 — Technical Assessment",
    total_marks: int | None = None,
    passing_marks: int | None = None,
    scheduled_at: datetime | None = None,
    recruiter_name: str | None = None,
    recruiter_email: str | None = None,
    portal_url: str | None = None,
) -> None:
    send_assessment_invitation_email(
        to_email,
        candidate_name,
        job_title,
        company_name,
        assessment_title,
        test_link,
        expires_at,
        instructions,
        duration_minutes,
        question_count,
        round_name=round_name,
        total_marks=total_marks,
        passing_marks=passing_marks,
        scheduled_at=scheduled_at,
        previous_expires_at=previous_expires_at,
        recruiter_name=recruiter_name,
        recruiter_email=recruiter_email,
        notification_type="assessment_rescheduled",
        portal_url=portal_url,
    )


_SIMPLE_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def validate_recipient_email(to_email: str | None) -> str:
    """Validate and normalize a recipient email address."""
    cleaned = (to_email or "").strip()
    if not cleaned or not _SIMPLE_EMAIL_RE.match(cleaned):
        raise ValueError("Candidate recipient email address is missing or invalid.")
    return cleaned


def _render_branded_email(
    header_subtitle: str,
    greeting_name: str,
    body_html: str,
    footer_text: str,
) -> str:
    safe_name = html.escape(greeting_name or "Candidate")
    safe_subtitle = html.escape(header_subtitle)
    safe_footer = html.escape(footer_text)
    return f"""<!DOCTYPE html>
<html lang="en">
<body style="margin:0;padding:24px;background:#f4f6fb;font-family:Arial,Helvetica,sans-serif;color:#18213a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e2e8f0;">
    <tr>
      <td style="padding:24px 28px;background:linear-gradient(120deg,#4f46e5,#6366f1,#0891b2);color:#ffffff;">
        <div style="font-size:22px;font-weight:800;letter-spacing:-0.4px;">SkillSphere</div>
        <div style="font-size:13px;opacity:0.92;margin-top:4px;">{safe_subtitle}</div>
      </td>
    </tr>
    <tr>
      <td style="padding:28px;">
        <p style="margin:0 0 14px;font-size:15px;">Hello <strong>{safe_name}</strong>,</p>
        {body_html}
      </td>
    </tr>
    <tr>
      <td style="padding:16px 28px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b;">
        {safe_footer}
      </td>
    </tr>
  </table>
</body>
</html>"""


_APPLICATION_EMAIL_CONFIG: dict[str, dict[str, str]] = {
    "application_submitted": {
        "subtitle": "Application Confirmation",
        "subject": "SkillSphere Application Confirmed: {job_title} at {company_name}",
        "lead_text": "Thank you for applying for '{job_title}' at {company_name}. We have successfully received your application.",
        "lead_html": "Thank you for applying for <strong>{job_title}</strong> at <strong>{company_name}</strong>. We have successfully received your application.",
        "badge_label": "Application Submitted",
        "badge_bg": "#eff6ff",
        "badge_fg": "#1d4ed8",
        "cta_label": "View Candidate Dashboard",
        "cta_path": "/candidate",
        "closing_text": "Our recruitment team will review your profile and notify you automatically as your application progresses.",
        "footer": "SkillSphere Recruitment Platform · Application Confirmation",
    },
    "application_under_review": {
        "subtitle": "Application Under Review",
        "subject": "SkillSphere Update: Your application for {job_title} at {company_name} is Under Review",
        "lead_text": "Your application for '{job_title}' at {company_name} is currently under review by the hiring team.",
        "lead_html": "Your application for <strong>{job_title}</strong> at <strong>{company_name}</strong> is now <strong>under review</strong> by our recruitment team.",
        "badge_label": "Under Review",
        "badge_bg": "#f0f9ff",
        "badge_fg": "#0369a1",
        "cta_label": "View Application Status",
        "cta_path": "/candidate",
        "closing_text": "We will share another update as soon as the hiring team completes this review stage.",
        "footer": "SkillSphere Recruitment Platform · Application Status Notification",
    },
    "application_shortlisted": {
        "subtitle": "Application Shortlisted",
        "subject": "SkillSphere Update: Shortlisted for {job_title} at {company_name}",
        "lead_text": "Great news! Your application for '{job_title}' at {company_name} has been shortlisted for the next stage.",
        "lead_html": "Great news! Your application for <strong>{job_title}</strong> at <strong>{company_name}</strong> has been <strong>shortlisted</strong> for further review.",
        "badge_label": "Shortlisted",
        "badge_bg": "#eef2ff",
        "badge_fg": "#3730a3",
        "cta_label": "View Application Status",
        "cta_path": "/candidate",
        "closing_text": "Our recruitment team will reach out with next steps shortly.",
        "footer": "SkillSphere Recruitment Platform · Application Status Notification",
    },
    "application_selected": {
        "subtitle": "Final Selection Confirmation",
        "subject": "Congratulations! Selected for {job_title} at {company_name}",
        "lead_text": "Congratulations! You have been selected for the '{job_title}' position at {company_name}.",
        "lead_html": "Congratulations! We are delighted to inform you that you have been <strong>selected</strong> for the <strong>{job_title}</strong> position at <strong>{company_name}</strong>.",
        "badge_label": "Selected",
        "badge_bg": "#ecfdf5",
        "badge_fg": "#065f46",
        "cta_label": "Open Candidate Dashboard",
        "cta_path": "/candidate",
        "closing_text": "Please review any next steps shared below and sign in to your SkillSphere dashboard for details.",
        "footer": "SkillSphere Recruitment Platform · Selection Notification",
    },
    "application_hired": {
        "subtitle": "Final Hiring Confirmation",
        "subject": "Welcome Aboard! Hired for {job_title} at {company_name}",
        "lead_text": "Congratulations! Your recruitment process for '{job_title}' at {company_name} is complete, and your status is now Hired.",
        "lead_html": "Congratulations! We are thrilled to confirm that you have been <strong>hired</strong> for the <strong>{job_title}</strong> role at <strong>{company_name}</strong>.",
        "badge_label": "Hired",
        "badge_bg": "#ecfdf5",
        "badge_fg": "#065f46",
        "cta_label": "Open Candidate Dashboard",
        "cta_path": "/candidate",
        "closing_text": "Our HR and onboarding team will coordinate with you shortly regarding your start date and onboarding steps.",
        "footer": "SkillSphere Recruitment Platform · Hiring Confirmation",
    },
    "application_rejected": {
        "subtitle": "Application Status Update",
        "subject": "SkillSphere Application Update: {job_title} at {company_name}",
        "lead_text": "Thank you for applying for '{job_title}' at {company_name}. After careful review, we will not be moving forward with your application for this role.",
        "lead_html": "Thank you for taking the time to apply for <strong>{job_title}</strong> at <strong>{company_name}</strong>. After careful consideration, we regret to inform you that we will not be moving forward with your candidacy for this opening.",
        "badge_label": "Not Selected",
        "badge_bg": "#fef2f2",
        "badge_fg": "#991b1b",
        "cta_label": "Explore Other Opportunities",
        "cta_path": "/jobs",
        "closing_text": "We truly appreciate your interest in {company_name} and encourage you to apply for future openings on SkillSphere.",
        "footer": "SkillSphere Recruitment Platform · Candidate Communication",
    },
}


def build_application_status_email(
    notification_type: str,
    candidate_name: str,
    job_title: str,
    company_name: str,
    *,
    reason: str | None = None,
    note: str | None = None,
    portal_url: str | None = None,
) -> tuple[str, str, str]:
    """Build SkillSphere-branded (subject, text_body, html_body) for shortlist, selection, or rejection."""
    cfg = _APPLICATION_EMAIL_CONFIG.get(notification_type)
    if not cfg:
        raise ValueError(f"Unsupported application notification type: {notification_type}")

    settings = get_settings()
    base_url = (portal_url or settings.frontend_base_url or "http://localhost:5174").rstrip("/")
    action_url = f"{base_url}{cfg['cta_path']}"
    display_name = (candidate_name or "Candidate").strip()
    clean_job = job_title.strip()
    clean_company = company_name.strip()
    clean_reason = (reason or "").strip()
    clean_note = (note or "").strip()

    subject = cfg["subject"].format(job_title=clean_job, company_name=clean_company)
    lead_text = cfg["lead_text"].format(job_title=clean_job, company_name=clean_company)
    closing_text = cfg["closing_text"].format(job_title=clean_job, company_name=clean_company)

    text_lines = [
        f"Hello {display_name},",
        "",
        lead_text,
        "",
        f"Role: {clean_job}",
        f"Company: {clean_company}",
        f"Status: {cfg['badge_label']}",
    ]
    if clean_reason:
        text_lines.append(f"Summary / Reason: {clean_reason}")
    if clean_note:
        text_lines.extend(["", "Recruiter Notes / Next Steps:", clean_note])
    text_lines.extend([
        "",
        closing_text,
        f"Candidate Dashboard: {action_url}",
        "",
        "— SkillSphere Recruitment Team",
    ])
    text_body = "\n".join(text_lines)

    safe_job = html.escape(clean_job)
    safe_company = html.escape(clean_company)
    lead_html = cfg["lead_html"].format(job_title=safe_job, company_name=safe_company)
    details_html = (
        f'<div style="margin:16px 0;padding:16px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;font-size:13px;line-height:1.7;color:#334155;">'
        f'<div><strong>Position:</strong> {safe_job}</div>'
        f'<div><strong>Company:</strong> {safe_company}</div>'
        f'<div><strong>Status:</strong> <span style="display:inline-block;padding:2px 8px;border-radius:999px;background:{cfg["badge_bg"]};color:{cfg["badge_fg"]};font-weight:700;">{html.escape(cfg["badge_label"])}</span></div>'
    )
    if clean_reason:
        details_html += f'<div><strong>Summary:</strong> {html.escape(clean_reason)}</div>'
    details_html += "</div>"

    notes_html = ""
    if clean_note:
        formatted_note = html.escape(clean_note).replace("\n", "<br/>")
        notes_html = (
            '<div style="margin:14px 0;padding:14px;background:#f8fafc;border-left:4px solid #4f46e5;border-radius:6px;">'
            '<div style="font-size:12px;font-weight:700;color:#4f46e5;margin-bottom:4px;">Recruiter Notes / Next Steps</div>'
            f'<div style="font-size:13px;line-height:1.6;color:#334155;">{formatted_note}</div>'
            "</div>"
        )

    safe_url = html.escape(action_url, quote=True)
    body_html = (
        f'<p style="margin:0 0 16px;font-size:14px;line-height:1.65;color:#334155;">{lead_html}</p>'
        f"{details_html}"
        f"{notes_html}"
        f'<p style="margin:16px 0 0;font-size:13px;line-height:1.6;color:#475569;">{html.escape(closing_text)}</p>'
        f'<div style="text-align:center;margin:22px 0;">'
        f'<a href="{safe_url}" style="display:inline-block;padding:12px 24px;background:#4f46e5;color:#ffffff;text-decoration:none;font-weight:700;border-radius:10px;font-size:14px;">{html.escape(cfg["cta_label"])}</a>'
        f"</div>"
        f'<p style="margin:12px 0 0;font-size:12px;color:#64748b;">Candidate Dashboard: <a href="{safe_url}" style="color:#4f46e5;">{safe_url}</a></p>'
        f'<p style="margin:16px 0 0;font-size:13px;color:#334155;">— SkillSphere Recruitment Team</p>'
    )
    html_body = _render_branded_email(cfg["subtitle"], display_name, body_html, cfg["footer"])
    return subject, text_body, html_body


_INTERVIEW_EMAIL_CONFIG: dict[str, dict[str, str]] = {
    "interview_scheduled": {
        "subtitle": "Interview Invitation",
        "subject": "Interview Invitation – {job_title} | SkillSphere Technologies",
        "lead_text": "Your interview round for '{job_title}' at {company_name} has been scheduled.",
        "lead_html": "Your <strong>{round_name}</strong> (Round {round_number}) for <strong>{job_title}</strong> at <strong>{company_name}</strong> has been scheduled.",
        "footer": "SkillSphere Recruitment Platform · Interview Invitation",
    },
    "interview_rescheduled": {
        "subtitle": "Interview Rescheduled",
        "subject": "Interview Rescheduled – {job_title} | SkillSphere Technologies",
        "lead_text": "Please note that your interview for '{job_title}' at {company_name} has been rescheduled to a new date and time.",
        "lead_html": "Please note that your <strong>{round_name}</strong> (Round {round_number}) for <strong>{job_title}</strong> at <strong>{company_name}</strong> has been <strong>rescheduled</strong> to a new date and time. Updated details are below:",
        "footer": "SkillSphere Recruitment Platform · Updated Interview Schedule",
    },
    "interview_cancelled": {
        "subtitle": "Interview Cancelled",
        "subject": "Interview Cancelled – {job_title} | SkillSphere Technologies",
        "lead_text": "Your {round_name} (Round {round_number}) for '{job_title}' at {company_name} previously scheduled for {schedule_str} has been cancelled.",
        "lead_html": "Your <strong>{round_name}</strong> (Round {round_number}) for <strong>{job_title}</strong> at <strong>{company_name}</strong> previously scheduled for <strong>{schedule_str}</strong> has been <strong>cancelled</strong>.",
        "footer": "SkillSphere Recruitment Platform · Interview Update",
    },
    "interview_reminder_24h": {
        "subtitle": "Interview Reminder (24 Hours)",
        "subject": "Interview Reminder (24 Hours) – {job_title} | SkillSphere Technologies",
        "lead_text": "This is a friendly reminder that your {round_name} (Round {round_number}) for '{job_title}' at {company_name} is scheduled within the next 24 hours.",
        "lead_html": "This is a friendly reminder that your <strong>{round_name}</strong> (Round {round_number}) for <strong>{job_title}</strong> at <strong>{company_name}</strong> is coming up within the next <strong>24 hours</strong>.",
        "footer": "SkillSphere Recruitment Platform · Automated Interview Reminder",
    },
    "interview_reminder_1h": {
        "subtitle": "Interview Reminder (1 Hour)",
        "subject": "Interview Reminder (1 Hour) – {job_title} | SkillSphere Technologies",
        "lead_text": "Your {round_name} (Round {round_number}) for '{job_title}' at {company_name} is starting soon (within 1 hour).",
        "lead_html": "Your <strong>{round_name}</strong> (Round {round_number}) for <strong>{job_title}</strong> at <strong>{company_name}</strong> is starting soon (within <strong>1 hour</strong>).",
        "footer": "SkillSphere Recruitment Platform · Automated Interview Reminder",
    },
}


_MODE_LABELS = {
    "online": "Online Video Interview",
    "in_person": "In-Person Interview",
    "phone": "Phone Interview",
}


def build_interview_notification_email(
    notification_type: str,
    candidate_name: str,
    job_title: str,
    company_name: str,
    *,
    round_number: int,
    round_name: str,
    interview_mode: str,
    scheduled_at: datetime,
    duration_minutes: int,
    timezone_name: str = "UTC",
    meeting_link: str | None = None,
    location: str | None = None,
    interviewer_name: str | None = None,
    interviewer_email: str | None = None,
    recruiter_name: str | None = None,
    recruiter_email: str | None = None,
    notes_for_candidate: str | None = None,
    cancellation_reason: str | None = None,
    previous_scheduled_at: datetime | None = None,
    portal_url: str | None = None,
) -> tuple[str, str, str]:
    """Build SkillSphere-branded (subject, text_body, html_body) for interview lifecycle emails."""
    cfg = _INTERVIEW_EMAIL_CONFIG.get(notification_type)
    if not cfg:
        raise ValueError(f"Unsupported interview notification type: {notification_type}")

    settings = get_settings()
    base_url = (portal_url or settings.frontend_base_url or "http://localhost:5174").rstrip("/")
    dashboard_url = f"{base_url}/candidate"

    display_name = (candidate_name or "Candidate").strip()
    clean_job = job_title.strip()
    clean_company = company_name.strip()
    clean_round = (round_name or f"Round {round_number}").strip()
    tz_label = (timezone_name or "UTC").strip()
    dt_utc = ensure_utc(scheduled_at)
    display_dt = dt_utc
    effective_tz_label = tz_label
    if dt_utc is not None and tz_label and tz_label.upper() != "UTC":
        try:
            display_dt = dt_utc.astimezone(ZoneInfo(tz_label))
        except (ZoneInfoNotFoundError, KeyError, ValueError):
            display_dt = dt_utc
            effective_tz_label = f"{tz_label} / UTC"
    date_str = display_dt.strftime("%B %d, %Y") if display_dt else "See candidate dashboard"
    time_str = display_dt.strftime("%I:%M %p") if display_dt else "See candidate dashboard"
    schedule_str = f"{date_str} at {time_str} ({effective_tz_label})" if display_dt else "See candidate dashboard"

    # Previous schedule formatting (if rescheduled)
    prev_schedule_str = None
    if previous_scheduled_at is not None:
        dt_prev_utc = ensure_utc(previous_scheduled_at)
        display_prev_dt = dt_prev_utc
        if dt_prev_utc is not None and tz_label and tz_label.upper() != "UTC":
            try:
                display_prev_dt = dt_prev_utc.astimezone(ZoneInfo(tz_label))
            except (ZoneInfoNotFoundError, KeyError, ValueError):
                display_prev_dt = dt_prev_utc
        prev_date_str = display_prev_dt.strftime("%B %d, %Y") if display_prev_dt else None
        prev_time_str = display_prev_dt.strftime("%I:%M %p") if display_prev_dt else None
        if prev_date_str and prev_time_str:
            prev_schedule_str = f"{prev_date_str} at {prev_time_str} ({effective_tz_label})"

    mode_label = _MODE_LABELS.get((interview_mode or "online").lower(), interview_mode or "Online")
    clean_link = (meeting_link or "").strip()
    clean_location = (location or "").strip()
    clean_interviewer = (interviewer_name or "").strip()
    clean_interviewer_email = (interviewer_email or "").strip()
    clean_recruiter = (recruiter_name or "").strip()
    clean_recruiter_email = (recruiter_email or "").strip()
    clean_notes = (notes_for_candidate or "").strip()
    clean_cancel_reason = (cancellation_reason or "").strip()

    fmt_ctx = {
        "job_title": clean_job,
        "company_name": clean_company,
        "round_number": round_number,
        "round_name": clean_round,
        "schedule_str": schedule_str,
    }
    subject = cfg["subject"].format(**fmt_ctx)
    lead_text = cfg["lead_text"].format(**fmt_ctx)

    text_lines = [
        f"Hello {display_name},",
        "",
        lead_text,
        "",
        "Interview Details:",
        f"- Round: Round {round_number} — {clean_round}",
        f"- Role: {clean_job} ({clean_company})",
        f"- Mode: {mode_label}",
        f"- Date: {date_str}",
        f"- Time: {time_str}",
        f"- Timezone: {effective_tz_label}",
        f"- Duration: {duration_minutes} minutes",
    ]
    if clean_interviewer:
        text_lines.append(f"- Interviewer: {clean_interviewer}")
    if clean_interviewer_email:
        text_lines.append(f"- Interviewer Contact: {clean_interviewer_email}")
    if notification_type != "interview_cancelled":
        if clean_link:
            text_lines.append(f"- Meeting Link: {clean_link}")
        if clean_location:
            text_lines.append(f"- Location / Venue: {clean_location}")
        if notification_type == "interview_rescheduled" and prev_schedule_str:
            text_lines.append(f"- Previous Schedule: {prev_schedule_str} (NO LONGER VALID)")
        if clean_notes:
            text_lines.extend(["", "Preparation / Notes for Candidate:", clean_notes])
    elif clean_cancel_reason:
        text_lines.extend(["", f"Reason for Cancellation: {clean_cancel_reason}"])

    if notification_type == "interview_rescheduled":
        text_lines.extend([
            "",
            "IMPORTANT: Your previous interview appointment is no longer valid. Please attend the interview at the updated date and time indicated above.",
        ])

    if notification_type != "interview_cancelled":
        text_lines.extend([
            "",
            "Instructions for Joining:",
            "- Please join or arrive at least 5 minutes before the scheduled start time.",
            "- Ensure you are in a quiet, well-lit environment with a stable internet connection.",
        ])
        if (interview_mode or "").lower() == "online":
            text_lines.extend([
                "- Test your webcam, microphone, and speakers prior to joining.",
                "- Keep a copy of your resume and work portfolio ready for screen sharing.",
            ])
        elif (interview_mode or "").lower() in {"in_person", "offline"}:
            text_lines.extend([
                "- Carry a valid government-issued photo ID for security entry.",
                "- Bring 2 printed copies of your resume.",
            ])
        elif (interview_mode or "").lower() == "phone":
            text_lines.extend([
                "- Keep your phone charged and ensure adequate cellular reception.",
            ])
        text_lines.append(f"- You can track all interview updates in your Candidate Dashboard: {dashboard_url}")

    text_lines.extend([
        "",
        "Company & Recruiter Details:",
        f"- Company: {clean_company}",
    ])
    if clean_recruiter:
        text_lines.append(f"- Recruiter: {clean_recruiter}")
    if clean_recruiter_email:
        text_lines.append(f"- Recruiter Contact: {clean_recruiter_email}")

    text_lines.extend(["", f"Candidate Dashboard: {dashboard_url}", "", "— SkillSphere Recruitment Team"])
    text_body = "\n".join(text_lines)

    lead_html = cfg["lead_html"].format(
        job_title=html.escape(clean_job),
        company_name=html.escape(clean_company),
        round_number=round_number,
        round_name=html.escape(clean_round),
        schedule_str=html.escape(schedule_str),
    )

    detail_rows = [
        f"<div><strong>Round:</strong> Round {round_number} — {html.escape(clean_round)}</div>",
        f"<div><strong>Position:</strong> {html.escape(clean_job)} ({html.escape(clean_company)})</div>",
        f"<div><strong>Mode:</strong> {html.escape(mode_label)}</div>",
        f"<div><strong>Interview Date:</strong> {html.escape(date_str)}</div>",
        f"<div><strong>Interview Time:</strong> {html.escape(time_str)}</div>",
        f"<div><strong>Timezone:</strong> {html.escape(effective_tz_label)}</div>",
        f"<div><strong>Duration:</strong> {int(duration_minutes)} minutes</div>",
    ]
    if clean_interviewer:
        detail_rows.append(f"<div><strong>Interviewer:</strong> {html.escape(clean_interviewer)}</div>")
    if clean_interviewer_email:
        detail_rows.append(f'<div><strong>Interviewer Contact:</strong> <a href="mailto:{html.escape(clean_interviewer_email)}" style="color:#4f46e5;">{html.escape(clean_interviewer_email)}</a></div>')
    if notification_type != "interview_cancelled":
        if clean_link:
            safe_meet = html.escape(clean_link, quote=True)
            detail_rows.append(f'<div><strong>Meeting Link:</strong> <a href="{safe_meet}" style="color:#4f46e5;">{html.escape(clean_link)}</a></div>')
        if clean_location:
            detail_rows.append(f"<div><strong>Location / Venue:</strong> {html.escape(clean_location)}</div>")
        if notification_type == "interview_rescheduled" and prev_schedule_str:
            detail_rows.append(
                f'<div><strong>Previous Schedule:</strong> <span style="text-decoration:line-through;color:#94a3b8;">{html.escape(prev_schedule_str)}</span> <span style="color:#dc2626;font-size:11px;font-weight:700;margin-left:4px;">(Cancelled / No longer valid)</span></div>'
            )

    details_html = (
        '<div style="margin:16px 0;padding:16px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;font-size:13px;line-height:1.7;color:#334155;">'
        + "".join(detail_rows)
        + "</div>"
    )

    reschedule_alert_html = ""
    if notification_type == "interview_rescheduled":
        prev_disp = f" ({html.escape(prev_schedule_str)})" if prev_schedule_str else ""
        reschedule_alert_html = (
            '<div style="margin:16px 0;padding:14px;background:#fef2f2;border-left:4px solid #ef4444;border-radius:8px;">'
            '<div style="font-size:13px;font-weight:700;color:#991b1b;margin-bottom:4px;">Schedule Change Notice</div>'
            f'<div style="font-size:13px;line-height:1.6;color:#7f1d1d;">'
            f'Please note that your previous interview appointment{prev_disp} is <strong>no longer valid</strong>. '
            'Please attend your interview at the new scheduled date and time indicated below.'
            '</div>'
            '</div>'
        )

    instructions_html = ""
    if notification_type != "interview_cancelled":
        safe_dash_link = html.escape(dashboard_url, quote=True)
        instructions_items = [
            "<li>Please join or arrive at least <strong>5 minutes</strong> before the scheduled start time.</li>",
            "<li>Ensure you are in a quiet, well-lit space with minimal background noise.</li>",
        ]
        if (interview_mode or "").lower() == "online":
            instructions_items.append("<li>Verify that your camera, microphone, and internet connection are functioning properly.</li>")
            instructions_items.append("<li>Keep your resume and relevant portfolio samples ready for discussion or screen sharing.</li>")
        elif (interview_mode or "").lower() in {"in_person", "offline"}:
            instructions_items.append("<li>Bring a valid photo ID for premises entry and building reception check-in.</li>")
            instructions_items.append("<li>Carry 2 printed copies of your resume.</li>")
        elif (interview_mode or "").lower() == "phone":
            instructions_items.append("<li>Ensure your phone is charged and positioned in an area with reliable cell reception.</li>")
        instructions_items.append(f'<li>Track all your interview schedules directly from your <a href="{safe_dash_link}" style="color:#4f46e5;font-weight:600;">Candidate Dashboard</a>.</li>')

        instructions_html = (
            '<div style="margin:16px 0;padding:16px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;">'
            '<div style="font-size:13px;font-weight:700;color:#18213a;margin-bottom:8px;">Instructions for Joining</div>'
            '<ul style="margin:0;padding-left:18px;font-size:13px;line-height:1.65;color:#475569;">'
            + "".join(instructions_items)
            + '</ul>'
            '</div>'
        )

    company_box_html = (
        f'<div style="margin:14px 0;padding:12px 16px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;font-size:13px;line-height:1.6;color:#334155;">'
        f'<div><strong>Company:</strong> {html.escape(clean_company)}</div>'
    )
    if clean_recruiter:
        company_box_html += f'<div><strong>Recruiter:</strong> {html.escape(clean_recruiter)}</div>'
    if clean_recruiter_email:
        company_box_html += f'<div><strong>Recruiter Contact:</strong> <a href="mailto:{html.escape(clean_recruiter_email)}" style="color:#4f46e5;">{html.escape(clean_recruiter_email)}</a></div>'
    company_box_html += '</div>'

    extra_html = ""
    if notification_type != "interview_cancelled" and clean_notes:
        extra_html = (
            '<div style="margin:14px 0;padding:14px;background:#f8fafc;border-left:4px solid #4f46e5;border-radius:6px;">'
            '<div style="font-size:12px;font-weight:700;color:#4f46e5;margin-bottom:4px;">Preparation &amp; Instructions</div>'
            f'<div style="font-size:13px;line-height:1.6;color:#334155;">{html.escape(clean_notes).replace(chr(10), "<br/>")}</div>'
            "</div>"
        )
    elif notification_type == "interview_cancelled" and clean_cancel_reason:
        extra_html = (
            '<div style="margin:14px 0;padding:14px;background:#fef2f2;border-left:4px solid #dc2626;border-radius:6px;">'
            '<div style="font-size:12px;font-weight:700;color:#991b1b;margin-bottom:4px;">Cancellation Note</div>'
            f'<div style="font-size:13px;line-height:1.6;color:#7f1d1d;">{html.escape(clean_cancel_reason).replace(chr(10), "<br/>")}</div>'
            "</div>"
        )

    safe_dash = html.escape(dashboard_url, quote=True)
    body_html = (
        f'<p style="margin:0 0 16px;font-size:14px;line-height:1.65;color:#334155;">{lead_html}</p>'
        f"{reschedule_alert_html}"
        f"{details_html}"
        f"{instructions_html}"
        f"{extra_html}"
        f"{company_box_html}"
        '<div style="text-align:center;margin:22px 0;">'
        f'<a href="{safe_dash}" style="display:inline-block;padding:12px 24px;background:#4f46e5;color:#ffffff;text-decoration:none;font-weight:700;border-radius:10px;font-size:14px;">View Candidate Dashboard</a>'
        "</div>"
        f'<p style="margin:12px 0 0;font-size:12px;color:#64748b;">Candidate Dashboard: <a href="{safe_dash}" style="color:#4f46e5;">{safe_dash}</a></p>'
        '<p style="margin:16px 0 0;font-size:13px;color:#334155;">— SkillSphere Recruitment Team</p>'
    )
    html_body = _render_branded_email(cfg["subtitle"], display_name, body_html, cfg["footer"])
    return subject, text_body, html_body


def send_application_status_email(
    to_email: str,
    notification_type: str,
    candidate_name: str,
    job_title: str,
    company_name: str,
    *,
    reason: str | None = None,
    note: str | None = None,
    portal_url: str | None = None,
) -> None:
    recipient = validate_recipient_email(to_email)
    subject, text_body, html_body = build_application_status_email(
        notification_type,
        candidate_name,
        job_title,
        company_name,
        reason=reason,
        note=note,
        portal_url=portal_url,
    )
    send_email(recipient, subject, text_body, html_body)


def send_application_shortlisted_email(
    to_email: str,
    candidate_name: str,
    job_title: str,
    company_name: str,
    *,
    reason: str | None = None,
    note: str | None = None,
    portal_url: str | None = None,
) -> None:
    send_application_status_email(
        to_email,
        "application_shortlisted",
        candidate_name,
        job_title,
        company_name,
        reason=reason,
        note=note,
        portal_url=portal_url,
    )


def send_application_rejected_email(
    to_email: str,
    candidate_name: str,
    job_title: str,
    company_name: str,
    *,
    reason: str | None = None,
    note: str | None = None,
    portal_url: str | None = None,
) -> None:
    send_application_status_email(
        to_email,
        "application_rejected",
        candidate_name,
        job_title,
        company_name,
        reason=reason,
        note=note,
        portal_url=portal_url,
    )


def send_application_selected_email(
    to_email: str,
    candidate_name: str,
    job_title: str,
    company_name: str,
    *,
    reason: str | None = None,
    note: str | None = None,
    portal_url: str | None = None,
) -> None:
    send_application_status_email(
        to_email,
        "application_selected",
        candidate_name,
        job_title,
        company_name,
        reason=reason,
        note=note,
        portal_url=portal_url,
    )


def send_interview_notification_email(
    to_email: str,
    notification_type: str,
    candidate_name: str,
    job_title: str,
    company_name: str,
    *,
    round_number: int,
    round_name: str,
    interview_mode: str,
    scheduled_at: datetime,
    duration_minutes: int,
    timezone_name: str = "UTC",
    meeting_link: str | None = None,
    location: str | None = None,
    interviewer_name: str | None = None,
    interviewer_email: str | None = None,
    recruiter_name: str | None = None,
    recruiter_email: str | None = None,
    notes_for_candidate: str | None = None,
    cancellation_reason: str | None = None,
    previous_scheduled_at: datetime | None = None,
    portal_url: str | None = None,
) -> None:
    recipient = validate_recipient_email(to_email)
    subject, text_body, html_body = build_interview_notification_email(
        notification_type,
        candidate_name,
        job_title,
        company_name,
        round_number=round_number,
        round_name=round_name,
        interview_mode=interview_mode,
        scheduled_at=scheduled_at,
        duration_minutes=duration_minutes,
        timezone_name=timezone_name,
        meeting_link=meeting_link,
        location=location,
        interviewer_name=interviewer_name,
        interviewer_email=interviewer_email,
        recruiter_name=recruiter_name,
        recruiter_email=recruiter_email,
        notes_for_candidate=notes_for_candidate,
        cancellation_reason=cancellation_reason,
        previous_scheduled_at=previous_scheduled_at,
        portal_url=portal_url,
    )
    send_email(recipient, subject, text_body, html_body)


def send_interview_scheduled_email(
    to_email: str,
    candidate_name: str,
    job_title: str,
    company_name: str,
    *,
    round_number: int,
    round_name: str,
    interview_mode: str,
    scheduled_at: datetime,
    duration_minutes: int,
    timezone_name: str = "UTC",
    meeting_link: str | None = None,
    location: str | None = None,
    interviewer_name: str | None = None,
    interviewer_email: str | None = None,
    recruiter_name: str | None = None,
    recruiter_email: str | None = None,
    notes_for_candidate: str | None = None,
    portal_url: str | None = None,
) -> None:
    send_interview_notification_email(
        to_email,
        "interview_scheduled",
        candidate_name,
        job_title,
        company_name,
        round_number=round_number,
        round_name=round_name,
        interview_mode=interview_mode,
        scheduled_at=scheduled_at,
        duration_minutes=duration_minutes,
        timezone_name=timezone_name,
        meeting_link=meeting_link,
        location=location,
        interviewer_name=interviewer_name,
        interviewer_email=interviewer_email,
        recruiter_name=recruiter_name,
        recruiter_email=recruiter_email,
        notes_for_candidate=notes_for_candidate,
        portal_url=portal_url,
    )


def send_interview_rescheduled_email(
    to_email: str,
    candidate_name: str,
    job_title: str,
    company_name: str,
    *,
    round_number: int,
    round_name: str,
    interview_mode: str,
    scheduled_at: datetime,
    duration_minutes: int,
    timezone_name: str = "UTC",
    meeting_link: str | None = None,
    location: str | None = None,
    interviewer_name: str | None = None,
    interviewer_email: str | None = None,
    recruiter_name: str | None = None,
    recruiter_email: str | None = None,
    notes_for_candidate: str | None = None,
    previous_scheduled_at: datetime | None = None,
    portal_url: str | None = None,
) -> None:
    send_interview_notification_email(
        to_email,
        "interview_rescheduled",
        candidate_name,
        job_title,
        company_name,
        round_number=round_number,
        round_name=round_name,
        interview_mode=interview_mode,
        scheduled_at=scheduled_at,
        duration_minutes=duration_minutes,
        timezone_name=timezone_name,
        meeting_link=meeting_link,
        location=location,
        interviewer_name=interviewer_name,
        interviewer_email=interviewer_email,
        recruiter_name=recruiter_name,
        recruiter_email=recruiter_email,
        notes_for_candidate=notes_for_candidate,
        previous_scheduled_at=previous_scheduled_at,
        portal_url=portal_url,
    )


def send_application_submitted_email(
    to_email: str,
    candidate_name: str,
    job_title: str,
    company_name: str,
    *,
    reason: str | None = None,
    note: str | None = None,
    portal_url: str | None = None,
) -> None:
    send_application_status_email(
        to_email,
        "application_submitted",
        candidate_name,
        job_title,
        company_name,
        reason=reason,
        note=note,
        portal_url=portal_url,
    )


def send_application_under_review_email(
    to_email: str,
    candidate_name: str,
    job_title: str,
    company_name: str,
    *,
    reason: str | None = None,
    note: str | None = None,
    portal_url: str | None = None,
) -> None:
    send_application_status_email(
        to_email,
        "application_under_review",
        candidate_name,
        job_title,
        company_name,
        reason=reason,
        note=note,
        portal_url=portal_url,
    )


def send_application_hired_email(
    to_email: str,
    candidate_name: str,
    job_title: str,
    company_name: str,
    *,
    reason: str | None = None,
    note: str | None = None,
    portal_url: str | None = None,
) -> None:
    send_application_status_email(
        to_email,
        "application_hired",
        candidate_name,
        job_title,
        company_name,
        reason=reason,
        note=note,
        portal_url=portal_url,
    )


def send_interview_cancelled_email(
    to_email: str,
    candidate_name: str,
    job_title: str,
    company_name: str,
    *,
    round_number: int,
    round_name: str,
    interview_mode: str,
    scheduled_at: datetime,
    duration_minutes: int,
    timezone_name: str = "UTC",
    interviewer_name: str | None = None,
    cancellation_reason: str | None = None,
    portal_url: str | None = None,
) -> None:
    send_interview_notification_email(
        to_email,
        "interview_cancelled",
        candidate_name,
        job_title,
        company_name,
        round_number=round_number,
        round_name=round_name,
        interview_mode=interview_mode,
        scheduled_at=scheduled_at,
        duration_minutes=duration_minutes,
        timezone_name=timezone_name,
        interviewer_name=interviewer_name,
        cancellation_reason=cancellation_reason,
        portal_url=portal_url,
    )


def send_interview_reminder_email(
    to_email: str,
    notification_type: str,
    candidate_name: str,
    job_title: str,
    company_name: str,
    *,
    round_number: int,
    round_name: str,
    interview_mode: str,
    scheduled_at: datetime,
    duration_minutes: int,
    timezone_name: str = "UTC",
    meeting_link: str | None = None,
    location: str | None = None,
    interviewer_name: str | None = None,
    notes_for_candidate: str | None = None,
    portal_url: str | None = None,
) -> None:
    if notification_type not in {"interview_reminder_24h", "interview_reminder_1h"}:
        raise ValueError(f"Unsupported interview reminder type: {notification_type}")
    send_interview_notification_email(
        to_email,
        notification_type,
        candidate_name,
        job_title,
        company_name,
        round_number=round_number,
        round_name=round_name,
        interview_mode=interview_mode,
        scheduled_at=scheduled_at,
        duration_minutes=duration_minutes,
        timezone_name=timezone_name,
        meeting_link=meeting_link,
        location=location,
        interviewer_name=interviewer_name,
        notes_for_candidate=notes_for_candidate,
        portal_url=portal_url,
    )
