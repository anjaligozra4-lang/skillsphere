import json
import logging
import os
import re
from datetime import datetime, timezone
from typing import Any

import httpx
from sqlalchemy import desc, func, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import ensure_utc, isoformat_utc, utc_now
from app.models import (
    Application,
    AssessmentAssignment,
    Candidate,
    CandidateChatMessage,
    CandidateNotification,
    EmailNotification,
    Interview,
    Job,
    Resume,
)
from app.notification_service import serialize_candidate_notification

logger = logging.getLogger(__name__)


class ChatbotAIError(RuntimeError):
    """A safe-to-return AI configuration or provider error."""

    def __init__(self, message: str, status_code: int = 502, retry_after: int | None = None):
        super().__init__(message)
        self.status_code = status_code
        self.retry_after = retry_after


# ==============================================================================
# Recruitment Stage Definitions & Mapping
# ==============================================================================

RECRUITMENT_STAGES = [
    {"key": "applied", "label": "Applied", "description": "Application submitted successfully"},
    {"key": "under_review", "label": "Under Review", "description": "Profile and resume being reviewed by recruiter"},
    {"key": "assessment", "label": "Assessment", "description": "Skill assessment assigned or completed"},
    {"key": "interview", "label": "Interview", "description": "Technical or behavioral interview rounds"},
    {"key": "final_decision", "label": "Final Decision", "description": "Hiring decision reached"},
]


def determine_application_stage(application: Application) -> tuple[str, str, int]:
    """
    Map actual database fields to the 5 recruitment stages:
    Returns (stage_key, stage_label, current_step_index [0..4]).
    """
    raw_status = (application.status or "applied").lower()
    has_assignments = bool(application.assessment_assignments)
    has_interviews = bool(application.interviews)

    # Final decision stages (terminal)
    if raw_status in ("selected", "accepted", "hired"):
        return ("final_decision", "Selected", 4)
    if raw_status in ("rejected", "withdrawn"):
        return ("final_decision", "Rejected" if raw_status == "rejected" else "Withdrawn", 4)

    # Interview stage
    if raw_status == "interview" or has_interviews:
        return ("interview", "Interview", 3)

    # Assessment stage
    if raw_status == "shortlisted" or has_assignments:
        return ("assessment", "Assessment", 2)

    # Under review stage
    if raw_status in ("under_review", "screening"):
        return ("under_review", "Under Review", 1)

    # Default: Applied
    return ("applied", "Applied", 0)


def build_application_timeline(application: Application) -> list[dict[str, Any]]:
    """Build detailed step-by-step progress tracking for a single candidate application."""
    current_key, current_label, current_idx = determine_application_stage(application)
    raw_status = (application.status or "applied").lower()
    is_rejected = raw_status == "rejected"
    is_withdrawn = raw_status == "withdrawn"
    is_selected = raw_status in ("selected", "accepted", "hired")

    steps = []
    for idx, stage in enumerate(RECRUITMENT_STAGES):
        step_key = stage["key"]
        step_label = stage["label"]

        if idx < current_idx:
            step_status = "completed"
        elif idx == current_idx:
            if step_key == "final_decision":
                step_status = "selected" if is_selected else "rejected" if is_rejected else "withdrawn" if is_withdrawn else "current"
                step_label = "Offer Extended" if is_selected else "Not Selected" if is_rejected else "Withdrawn" if is_withdrawn else "Final Decision"
            else:
                step_status = "current"
        else:
            step_status = "upcoming"

        # Context details for each step
        detail = None
        if step_key == "applied":
            detail = f"Submitted on {application.created_at.strftime('%b %d, %Y')}" if application.created_at else None
        elif step_key == "under_review":
            if current_idx >= 1:
                detail = "Resume screened by hiring team"
        elif step_key == "assessment":
            if application.assessment_assignments:
                assignment = application.assessment_assignments[0]
                res = assignment.result
                if res:
                    detail = f"{assignment.assessment.title}: {res.obtained_marks}/{res.total_marks} ({res.percentage:.1f}%)"
                else:
                    detail = f"{assignment.assessment.title}: {assignment.test_status.title()}"
            elif current_idx > 2:
                detail = "Assessment completed"
        elif step_key == "interview":
            if application.interviews:
                rounds_count = len(application.interviews)
                latest_iv = application.interviews[-1]
                detail = f"{rounds_count} round(s) - Latest: Round {latest_iv.round_number} ({latest_iv.status.title()})"
            elif current_idx > 3:
                detail = "Interview completed"
        elif step_key == "final_decision":
            if is_selected:
                detail = "Congratulations! You have been selected for this position."
            elif is_rejected:
                detail = application.decision_reason or "Review concluded. Best wishes for other roles."
            elif is_withdrawn:
                detail = "Application withdrawn by candidate."

        steps.append({
            "key": step_key,
            "label": step_label,
            "status": step_status,
            "detail": detail,
        })

    return steps


# ==============================================================================
# Candidate Context Assembly
# ==============================================================================

def get_candidate_context(db: Session, candidate: Candidate) -> dict[str, Any]:
    """Assemble authenticated real candidate data for AI grounding."""
    user = candidate.user
    applications = (
        db.scalars(
            select(Application)
            .where(Application.candidate_id == candidate.id)
            .order_by(desc(Application.created_at))
        ).all()
    )

    app_summaries = []
    for app in applications:
        stage_key, stage_label, _ = determine_application_stage(app)
        assignment = app.assessment_assignments[0] if app.assessment_assignments else None
        res_obj = assignment.result if assignment else None

        interviews_list = [
            {
                "round_number": iv.round_number,
                "round_name": iv.round_name,
                "status": iv.status,
                "scheduled_at": isoformat_utc(iv.scheduled_at),
                "mode": iv.interview_mode,
            }
            for iv in app.interviews
        ]

        app_summaries.append({
            "application_id": app.id,
            "job_title": app.job.title if app.job else "Unknown Role",
            "company_name": app.job.company.name if app.job and app.job.company else "Unknown Company",
            "applied_date": app.created_at.strftime("%Y-%m-%d") if app.created_at else None,
            "database_status": app.status,
            "stage": stage_label,
            "stage_key": stage_key,
            "match_score": float(app.match_score) if app.match_score is not None else None,
            "assessment": {
                "title": assignment.assessment.title if assignment else None,
                "status": assignment.test_status if assignment else None,
                "score": f"{res_obj.obtained_marks}/{res_obj.total_marks}" if res_obj else None,
                "percentage": float(res_obj.percentage) if res_obj else None,
                "is_passed": res_obj.is_passed if res_obj else None,
            } if assignment else None,
            "interviews": interviews_list,
            "decision": {
                "status": app.status,
                "reason": app.decision_reason,
                "note": app.decision_note,
                "decided_at": isoformat_utc(app.decided_at) if app.decided_at else None,
            } if app.decided_at or app.status in ("selected", "accepted", "hired", "rejected", "withdrawn") else None,
        })

    skills_list = [cs.skill.name for cs in candidate.skills] if candidate.skills else []

    return {
        "candidate_id": candidate.id,
        "name": user.full_name,
        "email": candidate.contact_email or user.email,
        "headline": candidate.headline or "Job Seeker",
        "skills": skills_list,
        "applications": app_summaries,
        "total_applications": len(app_summaries),
    }


def get_candidate_application_tracking(db: Session, candidate: Candidate) -> list[dict[str, Any]]:
    """Return all applications for the candidate with real stage timelines."""
    applications = (
        db.scalars(
            select(Application)
            .where(Application.candidate_id == candidate.id)
            .order_by(desc(Application.created_at))
        ).all()
    )

    results = []
    for app in applications:
        stage_key, stage_label, step_idx = determine_application_stage(app)
        timeline = build_application_timeline(app)
        assignment = app.assessment_assignments[0] if app.assessment_assignments else None
        res_obj = assignment.result if assignment else None

        interviews_data = [
            {
                "id": iv.id,
                "round_number": iv.round_number,
                "round_name": iv.round_name,
                "status": iv.status,
                "interview_mode": iv.interview_mode,
                "scheduled_at": isoformat_utc(iv.scheduled_at),
                "scheduled_at_formatted": iv.scheduled_at.strftime("%b %d, %Y at %I:%M %p") if iv.scheduled_at else None,
                "livekit_room_name": iv.livekit_room_name,
            }
            for iv in app.interviews
        ]

        results.append({
            "id": app.id,
            "job_id": app.job_id,
            "job_title": app.job.title if app.job else "Unknown Role",
            "company_name": app.job.company.name if app.job and app.job.company else "Unknown Company",
            "location": app.job.location if app.job else None,
            "employment_type": app.job.employment_type if app.job else None,
            "applied_at": isoformat_utc(app.created_at),
            "applied_date": app.created_at.strftime("%b %d, %Y") if app.created_at else None,
            "raw_status": app.status,
            "current_stage": stage_label,
            "current_stage_key": stage_key,
            "current_step_index": step_idx,
            "match_score": float(app.match_score) if app.match_score is not None else None,
            "timeline": timeline,
            "assessment": {
                "title": assignment.assessment.title if assignment else None,
                "type": assignment.assessment.assessment_type if assignment and hasattr(assignment.assessment, "assessment_type") else "mcq",
                "status": assignment.test_status if assignment else None,
                "score": res_obj.obtained_marks if res_obj else None,
                "total_marks": res_obj.total_marks if res_obj else (assignment.assessment.total_marks if assignment else None),
                "percentage": float(res_obj.percentage) if res_obj else None,
                "is_passed": res_obj.is_passed if res_obj else None,
                "result_status": res_obj.result_status if res_obj else None,
                "result_message": res_obj.result_message if res_obj else None,
                "expires_at": isoformat_utc(assignment.expires_at) if assignment else None,
            } if assignment else None,
            "interviews": interviews_data,
            "decision": {
                "status": app.status,
                "reason": app.decision_reason,
                "note": app.decision_note,
                "decided_at": isoformat_utc(app.decided_at) if app.decided_at else None,
            } if app.decided_at or app.status in ("selected", "accepted", "hired", "rejected", "withdrawn") else None,
        })

    return results


# ==============================================================================
# Notification Management & Backfill
# ==============================================================================

def backfill_candidate_notifications_if_empty(db: Session, candidate: Candidate) -> None:
    """Ensure candidate has notifications by migrating past email notifications if table is empty."""
    existing_count = db.scalar(
        select(func.count(CandidateNotification.id)).where(CandidateNotification.candidate_id == candidate.id)
    )
    if existing_count and existing_count > 0:
        return

    # Check for historical email notifications
    emails = db.scalars(
        select(EmailNotification)
        .where(EmailNotification.candidate_id == candidate.id)
        .order_by(desc(EmailNotification.created_at))
        .limit(20)
    ).all()

    for em in emails:
        notif_type = "status_change"
        if "interview" in (em.notification_type or ""):
            notif_type = "interview_scheduled"
        elif "selected" in (em.notification_type or "") or "rejected" in (em.notification_type or ""):
            notif_type = "decision"
        elif "assessment" in (em.notification_type or ""):
            notif_type = "assessment_assigned"

        notif = CandidateNotification(
            candidate_id=candidate.id,
            application_id=em.application_id,
            title=em.subject or "Application Notification",
            message=em.body_text or f"Update regarding {em.notification_type.replace('_', ' ')}",
            notification_type=notif_type,
            link=f"/jobs/{em.job_id}" if em.job_id else None,
            is_read=True,  # Historical backfills default to read
            created_at=em.created_at or utc_now(),
        )
        db.add(notif)

    if emails:
        db.commit()


def get_candidate_notifications_data(db: Session, candidate: Candidate, limit: int = 50) -> dict[str, Any]:
    """Retrieve in-app notifications and unread count for candidate."""
    backfill_candidate_notifications_if_empty(db, candidate)

    notifs = (
        db.scalars(
            select(CandidateNotification)
            .where(CandidateNotification.candidate_id == candidate.id)
            .order_by(desc(CandidateNotification.created_at))
            .limit(limit)
        ).all()
    )

    unread_count = db.scalar(
        select(func.count(CandidateNotification.id)).where(
            CandidateNotification.candidate_id == candidate.id,
            CandidateNotification.is_read.is_(False),
        )
    ) or 0

    return {
        "items": [serialize_candidate_notification(n) for n in notifs],
        "unread_count": unread_count,
        "total": len(notifs),
    }


def mark_candidate_notification_as_read(db: Session, candidate: Candidate, notification_id: int) -> bool:
    """Mark a specific notification as read, enforcing ownership check."""
    notif = db.get(CandidateNotification, notification_id)
    if not notif or notif.candidate_id != candidate.id:
        return False
    notif.is_read = True
    db.commit()
    return True


def mark_all_candidate_notifications_as_read(db: Session, candidate: Candidate) -> int:
    """Mark all notifications for candidate as read."""
    unread_notifs = db.scalars(
        select(CandidateNotification).where(
            CandidateNotification.candidate_id == candidate.id,
            CandidateNotification.is_read.is_(False),
        )
    ).all()
    for n in unread_notifs:
        n.is_read = True
    db.commit()
    return len(unread_notifs)


# ==============================================================================
# AI Integration & Intelligent Context-Aware Engine
# ==============================================================================

PLATFORM_FAQS = {
    "proctoring": (
        "SkillSphere uses automated proctoring during skill assessments. You must provide camera and microphone "
        "permissions before starting. The proctoring system flags events such as tab switching, fullscreen exit, "
        "or camera disconnection. These alerts are reviewed by recruiters alongside your score."
    ),
    "ai_matching": (
        "Our AI Skill Matching engine parses your uploaded resume using OCR and NLP, extracts your verified skills, "
        "and compares them directly against job requirements to compute a transparent Match Score percentage."
    ),
    "interviews": (
        "Interviews on SkillSphere are conducted in real time using LiveKit video rooms. When it is time for your "
        "interview, navigate to your candidate dashboard to join the room. You can test your camera and microphone "
        "in the waiting room before the recruiter admits you."
    ),
    "application_stages": (
        "Recruitment on SkillSphere moves through 5 stages:\n"
        "1. Applied: Application submitted successfully.\n"
        "2. Under Review: Recruiter reviews your resume & qualifications.\n"
        "3. Assessment: Technical MCQ or video assessment assigned.\n"
        "4. Interview: Scheduled live video rounds with recruiters.\n"
        "5. Final Decision: Official selection/offer or review conclusion."
    ),
}


def generate_context_aware_fallback_reply(context: dict[str, Any], query: str) -> str:
    """
    Intelligent context-grounded response engine.
    Used when external LLM is not configured, unavailable, or encounters an error.
    NEVER invents statuses, scores, or decisions; strictly uses live verified database data.
    """
    q = query.lower().strip()
    name = context.get("name") or "there"
    apps = context.get("applications", [])

    # 1. Greetings
    if re.search(r"\b(hi|hello|hey|good morning|good evening|good afternoon)\b", q):
        app_count = len(apps)
        if app_count > 0:
            return (
                f"Hello {name}! I am your SkillSphere Copilot. You currently have {app_count} active job application(s). "
                "How can I help you today? You can ask me to check your application status, explain assessment guidelines, "
                "or list upcoming interview rounds."
            )
        return (
            f"Hello {name}! I am your SkillSphere Copilot. You haven't submitted any job applications yet. "
            "You can browse published jobs, check platform guidelines, or ask me for resume advice!"
        )

    # 2. Application Status queries
    if any(k in q for k in ["status", "application", "track", "applied", "job update", "how are my"]):
        if not apps:
            return (
                f"You do not have any submitted applications yet, {name}. "
                "Visit the 'Find Jobs' page to explore open positions matching your skills and apply!"
            )

        lines = [f"Here is the verified status of your {len(apps)} application(s):"]
        for idx, app in enumerate(apps, 1):
            title = app["job_title"]
            company = app["company_name"]
            stage = app["stage"]
            applied_on = app.get("applied_date") or "recently"

            app_line = f"{idx}. **{title}** at **{company}** — Stage: **{stage}** (Applied: {applied_on})"
            if app.get("match_score") is not None:
                app_line += f" · AI Match: {app['match_score']:.1f}%"

            # Check assessment
            ass = app.get("assessment")
            if ass and ass.get("title"):
                if ass.get("status") == "submitted":
                    app_line += f"\n   · Assessment '{ass['title']}': Completed ({ass.get('score', 'evaluated')})"
                else:
                    app_line += f"\n   · Assessment '{ass['title']}': {ass.get('status', 'assigned').title()}"

            # Check interview
            ivs = app.get("interviews", [])
            if ivs:
                latest = ivs[-1]
                app_line += f"\n   · Interview Round {latest['round_number']} ({latest['round_name']}): {latest['status'].title()}"

            # Check decision
            dec = app.get("decision")
            if dec and dec.get("reason"):
                app_line += f"\n   · Hiring Note: {dec['reason']}"

            lines.append(app_line)

        lines.append("\nYou can switch to the 'My Applications' tab in this chatbot for a visual timeline of each application.")
        return "\n".join(lines)

    # 3. Assessment / Test queries
    if any(k in q for k in ["assessment", "test", "quiz", "exam", "score", "marks"]):
        ass_apps = [a for a in apps if a.get("assessment")]
        if not ass_apps:
            return (
                f"You do not currently have any active assessments assigned, {name}. "
                "When a recruiter shortlists your application for an assessment, you will receive an in-app alert "
                "and an invitation link here. Remember that SkillSphere assessments require camera and microphone access."
            )
        lines = ["Here are your current assessments:"]
        for a in ass_apps:
            ass = a["assessment"]
            status_desc = f"Status: {ass['status']}"
            if ass.get("score"):
                status_desc += f" (Score: {ass['score']})"
            lines.append(f"• **{ass['title']}** for **{a['job_title']}** at {a['company_name']} — {status_desc}")
        return "\n".join(lines)

    # 4. Interview queries
    if any(k in q for k in ["interview", "meeting", "round", "livekit", "schedule"]):
        iv_apps = [a for a in apps if a.get("interviews")]
        if not iv_apps:
            return (
                f"You have no scheduled interview rounds at the moment, {name}. "
                "Once your application advances past the review and assessment stages, recruiter invitations for LiveKit "
                "video interviews will appear here and in your Notifications tab."
            )
        lines = ["Here are your interview details:"]
        for a in iv_apps:
            for iv in a["interviews"]:
                dt = iv.get("scheduled_at") or "TBD"
                lines.append(
                    f"• **Round {iv['round_number']} ({iv['round_name']})** for **{a['job_title']}** ({a['company_name']}): "
                    f"{iv['status'].title()} via {iv['mode'].title()} (Scheduled: {dt})"
                )
        return "\n".join(lines)

    # 5. FAQ topics
    if "proctor" in q or "camera" in q or "cheating" in q or "fullscreen" in q:
        return PLATFORM_FAQS["proctoring"]

    if "match" in q or "algorithm" in q or ("score" in q and "skill" in q):
        return PLATFORM_FAQS["ai_matching"]

    if "stage" in q or "steps" in q or "process" in q or "how does hiring" in q:
        return PLATFORM_FAQS["application_stages"]

    # 5.5 Support / Problem / Bug / Ticket queries
    if any(k in q for k in ["support", "problem", "bug", "issue", "ticket", "not working", "login problem", "contact support", "help me"]):
        return (
            f"If you are experiencing an issue or need assistance, {name}, you can visit the SkillSphere Help & Support Center at /support. "
            "There you can create a support ticket detailing the problem and optionally attach a screenshot or document. "
            "Our support team reviews tickets directly, and you can track updates and reply in the conversation thread."
        )

    # 6. Resume advice
    if "resume" in q or "profile" in q or "cv" in q:
        skills_str = ", ".join(context.get("skills", [])) or "None listed"
        return (
            f"Here are top tips to optimize your profile on SkillSphere, {name}:\n"
            f"1. Your current listed skills: **{skills_str}**.\n"
            "2. Make sure your uploaded resume explicitly lists your key technologies, experience years, and project outcomes.\n"
            "3. Our AI Skill Matching engine cross-references these against recruiter job requirements for ranking.\n"
            "4. You can edit OCR-extracted data in your dashboard anytime to keep information accurate."
        )

    # 7. Default general assistance
    return (
        f"I am here to assist you with your career journey on SkillSphere, {name}.\n\n"
        "You can ask me:\n"
        "• 'What is the status of my applications?'\n"
        "• 'Do I have any pending assessments or test scores?'\n"
        "• 'What interview rounds are scheduled?'\n"
        "• 'How does automated proctoring work?'\n"
        "• 'How do I improve my resume skill match score?'"
    )


async def call_external_llm(prompt: str, settings: Any) -> str:
    """Call the configured model using backend-only credentials."""
    provider = (getattr(settings, "ai_provider", "") or "").strip().lower()
    configured_gemini_key = (getattr(settings, "gemini_api_key", "") or "").strip()
    configured_legacy_key = (getattr(settings, "ai_api_key", "") or "").strip()
    if provider not in ("gemini", "openai"):
        inferred_key = configured_gemini_key or configured_legacy_key or os.getenv("GEMINI_API_KEY", "") or os.getenv("OPENAI_API_KEY", "")
        if inferred_key.startswith(("AIza", "AQ.")):
            provider = "gemini"
        elif inferred_key.startswith("sk-"):
            provider = "openai"
        else:
            raise ChatbotAIError("AI provider must be configured as gemini or openai.")

    if provider == "gemini":
        api_key = configured_gemini_key or os.getenv("GEMINI_API_KEY", "").strip() or configured_legacy_key
    else:
        api_key = configured_legacy_key or os.getenv("OPENAI_API_KEY", "").strip()
    if not api_key:
        raise ChatbotAIError(f"{provider.title()} AI is not configured on the backend.")

    configured_model = (getattr(settings, "ai_model", "") or "").strip()
    model = configured_model
    if not model and provider == "gemini":
        model = "gemini-3.8-flash"
    elif not model:
        model = "gpt-4o-mini"

    try:
        request_timeout = 45.0 if provider == "gemini" else 20.0
        async with httpx.AsyncClient(timeout=request_timeout) as client:
            if provider == "openai":
                res = await client.post(
                    "https://api.openai.com/v1/chat/completions",
                    headers={
                        "Authorization": f"Bearer {api_key}",
                        "Content-Type": "application/json",
                    },
                    json={
                        "model": model,
                        "messages": [
                            {"role": "user", "content": prompt},
                        ],
                        "temperature": 0.4,
                        "max_tokens": 600,
                    },
                )
                res.raise_for_status()
                data = res.json()
                reply = data["choices"][0]["message"]["content"].strip()
            else:
                # Gemini Interactions is Google's current default conversational API.
                gemini_models = [model]
                if not configured_model and model == "gemini-3.8-flash":
                    gemini_models.append("gemini-3.5-flash-lite")
                for model_index, request_model in enumerate(gemini_models):
                    try:
                        res = await client.post(
                            "https://generativelanguage.googleapis.com/v1beta/interactions",
                            headers={
                                "x-goog-api-key": api_key,
                                "Content-Type": "application/json",
                            },
                            json={
                                "model": request_model,
                                "input": prompt,
                                "store": False,
                            },
                        )
                        res.raise_for_status()
                    except httpx.HTTPStatusError as exc:
                        response_text = exc.response.text[:1500].replace(api_key, "[REDACTED]")
                        logger.error("Gemini API returned HTTP %s for %s: %s", exc.response.status_code, request_model, response_text)
                        if exc.response.status_code == 503 and model_index < len(gemini_models) - 1:
                            logger.warning("Gemini model %s is unavailable; retrying with %s.", request_model, gemini_models[model_index + 1])
                            continue
                        retry_after = None
                        if exc.response.status_code == 429:
                            header_retry = exc.response.headers.get("Retry-After") or exc.response.headers.get("retry-after")
                            if header_retry and header_retry.strip().isdigit():
                                retry_after = int(header_retry.strip())
                            else:
                                try:
                                    err_json = exc.response.json()
                                    for detail_item in err_json.get("error", {}).get("details", []):
                                        if "retryDelay" in detail_item:
                                            raw_delay = str(detail_item["retryDelay"]).rstrip("s")
                                            retry_after = max(1, int(float(raw_delay)))
                                            break
                                except Exception:
                                    pass
                        raise ChatbotAIError(
                            f"Gemini API request failed (HTTP {exc.response.status_code}).",
                            status_code=exc.response.status_code,
                            retry_after=retry_after,
                        ) from None
                    except httpx.RequestError as exc:
                        error_text = str(exc).replace(api_key, "[REDACTED]")
                        logger.error("Gemini API transport failure for %s (%s): %s", request_model, type(exc).__name__, error_text)
                        if model_index < len(gemini_models) - 1:
                            logger.warning("Gemini model %s could not be reached; retrying with %s.", request_model, gemini_models[model_index + 1])
                            continue
                        raise ChatbotAIError(f"Gemini API could not be reached ({type(exc).__name__}). Please try again.") from None
                    data = res.json()
                    reply = (data.get("output_text") or "").strip()
                    if not reply:
                        output_steps = [step for step in data.get("steps", []) if step.get("type") == "model_output"]
                        reply = "\n".join(
                            part.get("text", "")
                            for step in output_steps
                            for part in step.get("content", [])
                            if part.get("type") == "text" and part.get("text")
                        ).strip()
                    if not reply:
                        raise ChatbotAIError("Gemini API returned an empty response.")
                    return reply
                raise ChatbotAIError("Gemini API returned an empty response.")
            if not reply:
                raise ChatbotAIError(f"{provider.title()} AI returned an empty response.")
            return reply
    except ChatbotAIError:
        raise
    except httpx.HTTPStatusError as exc:
        response_text = exc.response.text[:1500].replace(api_key, "[REDACTED]")
        logger.error("%s API returned HTTP %s: %s", provider.title(), exc.response.status_code, response_text)
        raise ChatbotAIError(f"{provider.title()} API request failed (HTTP {exc.response.status_code}).") from None
    except httpx.RequestError as exc:
        logger.error("%s API transport failure (%s): %s", provider.title(), type(exc).__name__, str(exc))
        raise ChatbotAIError(f"{provider.title()} API could not be reached. Please try again.") from None
    except (KeyError, IndexError, TypeError, ValueError) as exc:
        logger.error("%s API returned an invalid response (%s).", provider.title(), type(exc).__name__)
        raise ChatbotAIError(f"{provider.title()} API returned an invalid response.") from None


def get_recent_candidate_chat_messages(
    db: Session, candidate: Candidate, limit: int = 12
) -> list[dict[str, str]]:
    """Return recent turns for this candidate only, ordered oldest first."""
    rows = list(db.scalars(
        select(CandidateChatMessage)
        .where(CandidateChatMessage.candidate_id == candidate.id)
        .order_by(CandidateChatMessage.created_at.desc(), CandidateChatMessage.id.desc())
        .limit(limit)
    ).all())
    rows.reverse()
    return [{"role": row.role, "content": row.content} for row in rows if row.role in {"user", "assistant"}]


async def process_candidate_chat(
    db: Session,
    candidate: Candidate,
    user_message: str,
    *,
    detected_language: str | None = None,
    detected_intent: str | None = None,
    confidence: float | None = None,
    recent_messages: list[dict[str, str]] | None = None,
) -> str:
    """
    Main chat handler:
    1. Persist candidate message in chat history.
    2. Assemble verified real candidate context.
    3. Generate an AI response through the configured external model.
    4. Persist assistant reply in chat history.
    5. Return assistant reply.
    """
    cleaned_input = (user_message or "").strip()
    if not cleaned_input:
        return "Please enter a message or select a question below."

    # Keep recent turns from this candidate's own history for conversational context.
    conversation = recent_messages if recent_messages is not None else get_recent_candidate_chat_messages(db, candidate)

    # 1. Save candidate message
    user_msg_record = CandidateChatMessage(
        candidate_id=candidate.id,
        role="user",
        content=cleaned_input,
    )
    db.add(user_msg_record)
    db.commit()

    # 2. Get verified live context
    context = get_candidate_context(db, candidate)

    # 3. Check for external LLM
    settings = get_settings()
    prompt = (
            "You are SkillSphere Copilot, the AI Career Assistant for the SkillSphere hiring platform.\n"
            f"You are directly assisting candidate {context['name']}.\n\n"
            "VERIFIED CANDIDATE DATA (Strict Source of Truth):\n"
            f"{json.dumps(context, indent=2)}\n\n"
            "CRITICAL RULES:\n"
            "1. NEVER fabricate or hallucinate applications, interview dates, scores, or decisions.\n"
            "2. Ground every application status query strictly in the candidate data provided above.\n"
            "3. If they ask about an application not listed, clearly tell them they have no record of applying to that role.\n"
            "4. Answer platform FAQs accurately (proctoring, AI skill matching, LiveKit video interviews).\n"
            "5. Keep responses concise, friendly, encouraging, and actionable.\n\n"
            f"6. Reply in the user's language when clear; detected language: {detected_language or 'best effort'}.\n"
            f"7. Intent hint: {detected_intent or 'unknown'} (confidence {confidence if confidence is not None else 0.25:.2f}).\n"
            "8. For confidence below 0.45, briefly ask the user to rephrase. From 0.45 to below 0.8, answer provisionally and clarify if meanings compete. Above that, answer directly.\n"
            "9. Understand informal English, Hindi/Hinglish, Punjabi and transliteration; ask briefly when unclear.\n"
            "10. If the candidate asks for support, reports a bug, mentions an issue/problem, or needs help with their account, guide them to the Help & Support page at /support to create a ticket. NEVER claim you created a support ticket yourself unless an actual ticket was created through the backend API.\n\n"
            "RECENT CONVERSATION (oldest first):\n"
            + "\n".join(
                f"{item['role'].title()}: {item['content']}"
                for item in conversation
                if item.get("role") in {"user", "assistant"}
            )
            + "\n\n"
            f"Candidate Query: {cleaned_input}\n"
            "Assistant Reply:"
    )
    reply = await call_external_llm(prompt, settings)

    # 5. Save assistant reply
    assistant_msg_record = CandidateChatMessage(
        candidate_id=candidate.id,
        role="assistant",
        content=reply,
    )
    db.add(assistant_msg_record)
    db.commit()

    return reply


def generate_role_aware_fallback_reply(
    role: str,
    user_message: str,
    recent_messages: list[dict[str, str]],
    *,
    ai_configured: bool,
) -> str:
    """Give a message-specific, safe answer when the configured AI provider is unavailable."""
    normalized = (user_message or "").strip()
    query = normalized.lower()
    if len(query.split()) <= 5 and any(word in query for word in ("it", "that", "this", "they", "those")):
        prior_user_text = next(
            (item["content"] for item in reversed(recent_messages) if item.get("role") == "user"),
            "",
        )
        query = f"{prior_user_text.lower()} {query}"

    if any(word in query for word in ("resume", "cv", "ocr", "profile")):
        answer = (
            "For a stronger resume, tailor the headline and skills to the role, quantify project outcomes, "
            "and check any OCR-imported details before saving. Candidates can update their resume and profile "
            "from the candidate dashboard."
        )
    elif any(word in query for word in ("skill", "match", "matching")):
        answer = (
            "SkillSphere compares the skills listed in a candidate's profile or resume with the skills required "
            "by a job. Add accurate, specific skills and relevant project evidence to make that comparison useful."
        )
    elif any(word in query for word in ("interview", "schedule", "meeting")):
        answer = (
            "Interview details and status are available in the relevant dashboard. Candidates can review their "
            "own invitations; recruiters can manage interview rounds for their applicants. Check the interview "
            "section for its time, mode, and current status."
        )
    elif any(word in query for word in ("application", "applied", "status", "shortlist")):
        answer = (
            "Applications move through review, assessment, interview, and decision stages. Candidates can track "
            "their own application status in the candidate dashboard. Recruiters can review applicants for jobs "
            "they manage."
        )
    elif any(word in query for word in ("job", "posting", "vacancy", "opening", "career")):
        if role == "recruiter":
            answer = "Recruiters can create and manage job postings from Jobs Management. New postings may need administrator approval before they appear in Find Jobs."
        elif role == "admin":
            answer = "Use Jobs Management to review postings and their approval status. Published roles appear in Find Jobs for candidates."
        else:
            answer = "Open Find Jobs to search published roles by keyword, location, employment type, skills, and experience. Select a listing to read its details and apply."
    elif any(word in query for word in ("recruit", "hiring", "assessment", "test", "proctor")):
        answer = (
            "SkillSphere supports the recruitment flow from job posting and application review through skills "
            "assessments, interviews, and a final decision. Candidates see their own progress; recruiters manage "
            "the applicants and assessments for their jobs."
        )
    elif any(word in query for word in ("admin", "user", "account", "manage")):
        answer = (
            "The SkillSphere dashboard changes by role: administrators manage users and platform listings, "
            "recruiters manage their jobs and applicants, and candidates manage their profile and applications."
        )
    elif any(word in query for word in ("support", "help", "problem", "bug", "issue", "ticket", "not working", "login problem", "contact support")):
        answer = (
            "If you are experiencing an issue or need assistance, visit the Help & Support page at /support. "
            "You can create a ticket with your issue description and optional screenshots, and our administrative "
            "support team will review and reply directly."
        )
    else:
        answer = (
            f'You asked: “{normalized[:240]}”. SkillSphere brings job search, candidate profiles, applications, '
            "skills assessments, and interviews into one recruitment workflow. Tell me which part you mean and "
            "I can give you more specific guidance."
        )

    if ai_configured:
        return "The AI service is temporarily unavailable. Here is a practical fallback: " + answer
    return "AI chat is not configured on the backend yet. Here is a practical fallback: " + answer
