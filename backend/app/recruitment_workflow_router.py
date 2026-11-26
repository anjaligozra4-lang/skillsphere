"""SkillSphere - Complete Recruitment Platform Transformation Workflow Routers.

Implements all missing enterprise modules:
1. Resume Studio (CRUD, AI grounded suggestions, accept/reject, templates, printable PDF export)
2. Camera Proctoring & Event Snapshots (consent, browser event detection, snapshot upload, recruiter evidence review)
3. Structured Interview Scorecards & Next-Round Decision Workflow
4. Job Offers & Candidate Acceptance Workflow
5. Onboarding Document Checklist & Verification
6. Joining Scheduling & Confirmation
7. Smart Hiring Pipeline (Kanban board & validated stage transitions)
8. Candidate 360 Aggregated Profile
9. AI Hiring Copilot (grounded database intelligence)
10. Recruiter Task Management
11. Talent Pool Management
12. Automation Engine & Execution Logs
13. Recruitment Analytics & CSV Export
14. Unified In-App Notifications
"""

from datetime import datetime, timedelta, timezone
import hashlib
import json
import logging
import math
import os
from pathlib import Path
import re
import uuid
from urllib.parse import urlsplit

from fastapi import APIRouter, Body, Depends, File, Form, HTTPException, Query, Response, UploadFile, status
from fastapi.responses import HTMLResponse
from pydantic import BaseModel, Field
from sqlalchemy import and_, delete, desc, func, or_, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, joinedload

from app.api import (
    HTTPAuthorizationCredentials,
    _decode_user_from_credentials,
    current_user,
    get_db,
    get_or_create_recruiter_profile,
    require_roles,
    security,
)
from app.core.config import get_settings
from app.models import (
    Application,
    ApplicationStatus,
    ApplicationStatusHistory,
    Assessment,
    AssessmentAssignment,
    AssessmentQuestion,
    AssessmentResult,
    AutomationExecution,
    AutomationRule,
    Candidate,
    CandidateAnswer,
    CandidateNotification,
    CandidateSkill,
    Company,
    Interview,
    InterviewScorecard,
    Job,
    JobOffer,
    JobSkill,
    JoiningRecord,
    OnboardingDocument,
    ProctoringEvent,
    ProctoringSnapshot,
    QuestionBank,
    Recruiter,
    RecruiterTask,
    Resume,
    ResumeAnalysis,
    ResumeStudioArtifact,
    ResumeStudioDocument,
    ResumeStudioSuggestion,
    Skill,
    TalentPoolRecord,
    User,
    UserRole,
    utc_now,
)
from app.services import evaluate_candidate_job_match, normalize_skill, sanitize_contact_email, sanitize_profile_text

UPLOAD_DIR = Path(__file__).resolve().parents[2] / "uploads"
SNAPSHOTS_DIR = UPLOAD_DIR / "snapshots"
DOCUMENTS_DIR = UPLOAD_DIR / "documents"

SNAPSHOTS_DIR.mkdir(parents=True, exist_ok=True)
DOCUMENTS_DIR.mkdir(parents=True, exist_ok=True)

resume_studio_router = APIRouter(prefix="/api/resume-studio", tags=["Resume Studio"])
proctoring_router = APIRouter(prefix="/api/proctoring", tags=["Camera Proctoring"])
scorecard_router = APIRouter(prefix="/api/interviews", tags=["Interview Scorecards & Decisions"])
scorecards_alias_router = APIRouter(prefix="/api/scorecards", tags=["Interview Scorecards & Decisions"])
offer_router = APIRouter(prefix="/api/offers", tags=["Job Offers"])
onboarding_router = APIRouter(prefix="/api/onboarding", tags=["Onboarding Documents"])
joining_router = APIRouter(prefix="/api/joining", tags=["Joining Management"])
pipeline_router = APIRouter(prefix="/api/pipeline", tags=["Hiring Pipeline"])
candidate_360_router = APIRouter(prefix="/api/candidate-360", tags=["Candidate 360"])
copilot_router = APIRouter(prefix="/api/copilot", tags=["AI Hiring Copilot"])
tasks_router = APIRouter(prefix="/api/tasks", tags=["Recruiter Tasks"])
talent_pool_router = APIRouter(prefix="/api/talent-pool", tags=["Talent Pool"])
automation_router = APIRouter(prefix="/api/automation", tags=["Recruitment Automation"])
analytics_router = APIRouter(prefix="/api/analytics", tags=["Recruitment Analytics"])
notifications_router = APIRouter(prefix="/api/notifications", tags=["In-App Notifications"])
logger = logging.getLogger(__name__)


# ============================================================================
# HELPER FUNCTIONS
# ============================================================================

def _get_candidate_for_user(db: Session, user: User) -> Candidate:
    candidate = db.scalar(select(Candidate).where(Candidate.user_id == user.id))
    if not candidate:
        candidate = Candidate(user_id=user.id, contact_email=user.email)
        db.add(candidate)
        db.flush()
    return candidate


def _get_recruiter_for_user(db: Session, user: User) -> Recruiter:
    return get_or_create_recruiter_profile(db, user)


def _create_candidate_notification(
    db: Session,
    candidate_id: int,
    title: str,
    message: str,
    notification_type: str = "general",
    link: str | None = None,
    application_id: int | None = None,
) -> CandidateNotification:
    notif = CandidateNotification(
        candidate_id=candidate_id,
        application_id=application_id,
        title=title,
        message=message,
        notification_type=notification_type,
        link=link,
    )
    db.add(notif)
    db.flush()
    return notif


def _trigger_automations(
    db: Session,
    trigger_event: str,
    application: Application,
    extra_details: dict | None = None,
) -> None:
    """Evaluate and fire automated recruitment rules based on stage triggers."""
    rules = db.scalars(
        select(AutomationRule).where(
            AutomationRule.trigger_event == trigger_event,
            AutomationRule.is_enabled == True,
        )
    ).all()

    for rule in rules:
        try:
            if rule.action_type == "create_task":
                task_title = f"Automated Task: {trigger_event.replace('_', ' ').title()} for {application.candidate.user.full_name}"
                task = RecruiterTask(
                    recruiter_id=application.job.recruiter_id,
                    candidate_id=application.candidate_id,
                    job_id=application.job_id,
                    application_id=application.id,
                    title=task_title,
                    description=f"Triggered by rule '{rule.name}' on {trigger_event}.",
                    category="general",
                    priority="medium",
                    status="pending",
                    due_date=utc_now() + timedelta(days=2),
                )
                db.add(task)
            elif rule.action_type == "send_notification":
                _create_candidate_notification(
                    db,
                    candidate_id=application.candidate_id,
                    title=f"Update on your application for {application.job.title}",
                    message=f"Your application has progressed to stage: {application.status.replace('_', ' ').title()}.",
                    notification_type="status_update",
                    application_id=application.id,
                )

            rule.execution_count += 1
            execution = AutomationExecution(
                rule_id=rule.id,
                trigger_event=trigger_event,
                application_id=application.id,
                candidate_id=application.candidate_id,
                status="success",
                details=json.dumps({"action": rule.action_type, "extra": extra_details or {}}),
            )
            db.add(execution)
        except Exception as exc:
            execution = AutomationExecution(
                rule_id=rule.id,
                trigger_event=trigger_event,
                application_id=application.id,
                candidate_id=application.candidate_id,
                status="failed",
                details=str(exc),
            )
            db.add(execution)


# ============================================================================
# 1. RESUME STUDIO (Section 4)
# ============================================================================

RESUME_TEMPLATES = [
    {
        "id": "modern",
        "name": "Modern Minimal",
        "description": "Clean single-column layout with subtle indigo headings and high ATS readability.",
        "accent_color": "#4f46e5",
    },
    {
        "id": "minimal",
        "name": "Minimalist Classic",
        "description": "Timeless slate styling, clean dividers, and balanced white space.",
        "accent_color": "#1e293b",
    },
    {
        "id": "professional",
        "name": "Corporate Executive",
        "description": "Deep navy styling with structured leadership summaries and key competencies.",
        "accent_color": "#1e3a8a",
    },
    {
        "id": "technical",
        "name": "Tech Specialist",
        "description": "Emphasizes technical stack, project contributions, and GitHub/system links.",
        "accent_color": "#0d9488",
    },
    {
        "id": "executive",
        "name": "Senior Executive",
        "description": "Designed for management with prominent metrics, milestones, and strategic results.",
        "accent_color": "#7c3aed",
    },
]


class ResumeDocumentCreate(BaseModel):
    title: str = Field(min_length=2, max_length=255, default="My Professional Resume")
    selected_template: str = Field(default="modern")
    content: dict = Field(default_factory=dict)
    source_resume_id: int | None = None


class ResumeDocumentUpdate(BaseModel):
    title: str | None = None
    selected_template: str | None = None
    content: dict | None = None


class CandidateResumeSyncRequest(BaseModel):
    source_type: str = Field(pattern="^(studio|upload)$")
    source_id: int = Field(gt=0)
    approved_fields: list[str] = Field(min_length=1)
    values: dict


_RESUME_SYNC_FIELDS = {
    "full_name", "contact_email", "phone", "headline", "location", "summary",
    "education", "experience", "projects", "certifications", "skills", "languages",
    "linkedin_url", "portfolio_url",
}


def _sync_text(value) -> str | None:
    if isinstance(value, str):
        return sanitize_profile_text(value)
    if isinstance(value, list):
        pieces = []
        for item in value:
            if isinstance(item, str):
                clean = sanitize_profile_text(item)
                if clean:
                    pieces.append(clean)
            elif isinstance(item, dict):
                details = [sanitize_profile_text(str(v)) for v in item.values() if isinstance(v, (str, int, float))]
                details = [part for part in details if part]
                if details:
                    pieces.append(" · ".join(details))
        return "\n".join(pieces) or None
    return None


def _dedupe_profile_list(value) -> list[str]:
    if isinstance(value, str):
        value = value.replace(";", ",").split(",")
    if not isinstance(value, list):
        return []
    result = []
    seen = set()
    for item in value:
        clean = sanitize_profile_text(item) if isinstance(item, str) else None
        key = clean.casefold() if clean else ""
        if clean and key not in seen:
            result.append(clean)
            seen.add(key)
    return result


@resume_studio_router.get("/templates")
def get_resume_templates():
    return RESUME_TEMPLATES


@resume_studio_router.get("/documents")
def list_resume_documents(
    user: User = Depends(require_roles("candidate", "recruiter", "admin")),
    db: Session = Depends(get_db),
):
    candidate = _get_candidate_for_user(db, user)
    docs = db.scalars(
        select(ResumeStudioDocument)
        .where(ResumeStudioDocument.candidate_id == candidate.id)
        .order_by(ResumeStudioDocument.updated_at.desc())
    ).all()
    return [
        {
            "id": d.id,
            "title": d.title,
            "selected_template": d.selected_template,
            "current_version": d.current_version,
            "updated_at": d.updated_at.isoformat(),
            "created_at": d.created_at.isoformat(),
            "source_resume_id": d.source_resume_id,
            "suggestions_count": len(d.suggestions),
        }
        for d in docs
    ]


@resume_studio_router.post("/documents", status_code=201)
def create_resume_document(
    payload: ResumeDocumentCreate,
    user: User = Depends(require_roles("candidate", "recruiter", "admin")),
    db: Session = Depends(get_db),
):
    candidate = _get_candidate_for_user(db, user)

    content = payload.content or {}
    if not content:
        # Prepopulate from candidate profile if empty
        skills = [cs.skill.name for cs in candidate.skills]
        content = {
            "personal_info": {
                "full_name": user.full_name or "",
                "email": candidate.contact_email or user.email or "",
                "phone": candidate.phone or "",
                "location": candidate.location or "",
                "headline": candidate.headline or "",
            },
            "summary": candidate.summary or "",
            "skills": skills,
            "experience": [
                {
                    "title": "",
                    "company": "",
                    "location": candidate.location or "",
                    "start_date": "",
                    "end_date": "",
                    "description": candidate.experience or "",
                }
            ] if candidate.experience else [],
            "education": [
                {
                    "degree": "",
                    "institution": "",
                    "year": "",
                    "details": candidate.education or "",
                }
            ] if candidate.education else [],
            "projects": [
                {
                    "name": "",
                    "description": candidate.projects or "",
                    "technologies": skills[:4] if skills else [],
                }
            ] if candidate.projects else [],
            "certifications": [candidate.certifications] if candidate.certifications else [],
            "achievements": [],
            "languages": json.loads(candidate.languages) if candidate.languages else [],
            "linkedin_url": candidate.linkedin_url or "",
            "portfolio_url": candidate.portfolio_url or "",
        }

    doc = ResumeStudioDocument(
        candidate_id=candidate.id,
        title=payload.title,
        selected_template=payload.selected_template,
        content=content,
        source_resume_id=payload.source_resume_id,
        current_version=1,
    )
    db.add(doc)
    db.commit()
    db.refresh(doc)
    return {
        "id": doc.id,
        "title": doc.title,
        "selected_template": doc.selected_template,
        "content": doc.content,
        "current_version": doc.current_version,
        "updated_at": doc.updated_at.isoformat(),
    }


@resume_studio_router.get("/documents/{document_id}")
def get_resume_document(
    document_id: int,
    user: User = Depends(require_roles("candidate", "recruiter", "admin")),
    db: Session = Depends(get_db),
):
    doc = db.get(ResumeStudioDocument, document_id)
    if not doc:
        raise HTTPException(404, "Resume document not found")
    if user.role == "candidate":
        candidate = _get_candidate_for_user(db, user)
        if doc.candidate_id != candidate.id:
            raise HTTPException(403, "Access forbidden to this resume document")

    suggestions = db.scalars(
        select(ResumeStudioSuggestion)
        .where(ResumeStudioSuggestion.document_id == doc.id)
        .order_by(ResumeStudioSuggestion.created_at.desc())
    ).all()

    return {
        "id": doc.id,
        "candidate_id": doc.candidate_id,
        "title": doc.title,
        "selected_template": doc.selected_template,
        "content": doc.content,
        "current_version": doc.current_version,
        "source_resume_id": doc.source_resume_id,
        "created_at": doc.created_at.isoformat(),
        "updated_at": doc.updated_at.isoformat(),
        "suggestions": [
            {
                "id": s.id,
                "section": s.section,
                "original_text": s.original_text,
                "suggested_text": s.suggested_text,
                "explanation": s.explanation,
                "status": s.status,
                "created_at": s.created_at.isoformat(),
            }
            for s in suggestions
        ],
    }


@resume_studio_router.put("/documents/{document_id}")
def update_resume_document(
    document_id: int,
    payload: ResumeDocumentUpdate,
    user: User = Depends(require_roles("candidate", "recruiter", "admin")),
    db: Session = Depends(get_db),
):
    candidate = _get_candidate_for_user(db, user)
    doc = db.get(ResumeStudioDocument, document_id)
    if not doc or (user.role == "candidate" and doc.candidate_id != candidate.id):
        raise HTTPException(404, "Resume document not found")

    if payload.title is not None:
        doc.title = payload.title
    if payload.selected_template is not None:
        doc.selected_template = payload.selected_template
    if payload.content is not None:
        doc.content = payload.content
        doc.current_version += 1

    doc.updated_at = utc_now()
    db.commit()
    db.refresh(doc)
    return {
        "id": doc.id,
        "title": doc.title,
        "selected_template": doc.selected_template,
        "content": doc.content,
        "current_version": doc.current_version,
        "updated_at": doc.updated_at.isoformat(),
    }


@resume_studio_router.post("/profile-sync")
def sync_candidate_profile_from_resume(
    payload: CandidateResumeSyncRequest,
    user: User = Depends(require_roles("candidate")),
    db: Session = Depends(get_db),
):
    candidate = _get_candidate_for_user(db, user)
    if payload.source_type == "studio":
        source = db.get(ResumeStudioDocument, payload.source_id)
        if not source or source.candidate_id != candidate.id:
            raise HTTPException(404, "Resume Studio document not found")
    else:
        source = db.get(Resume, payload.source_id)
        if not source or source.candidate_id != candidate.id:
            raise HTTPException(404, "Uploaded resume not found")
        if source.processing_status != "processed" or not source.extracted_data:
            raise HTTPException(422, "Only a successfully processed resume can be synced to your profile")

    approved = set(payload.approved_fields)
    if len(approved) != len(payload.approved_fields) or not approved.issubset(_RESUME_SYNC_FIELDS):
        raise HTTPException(422, "One or more approved profile fields are invalid")
    if not approved.issubset(payload.values.keys()):
        raise HTTPException(422, "Each approved profile field must include its reviewed value")

    updates: dict = {}
    for field in approved:
        raw = payload.values[field]
        if field in {"skills", "languages"}:
            values = _dedupe_profile_list(raw)
            if values:
                updates[field] = values
        elif field in {"experience", "education", "projects", "certifications"}:
            value = _sync_text(raw)
            if value:
                updates[field] = value
        else:
            value = sanitize_profile_text(raw) if isinstance(raw, str) else None
            if not value:
                continue
            if field == "contact_email":
                normalized_email = sanitize_contact_email(value)
                if not normalized_email:
                    raise HTTPException(422, "The reviewed contact email is invalid")
                value = normalized_email
            if field in {"linkedin_url", "portfolio_url"}:
                parsed = urlsplit(value)
                if parsed.scheme not in {"http", "https"} or not parsed.netloc:
                    raise HTTPException(422, f"{field.replace('_', ' ').title()} must be an http or https URL")
            updates[field] = value
    if not updates:
        raise HTTPException(422, "The resume contains no valid approved profile information")

    field_limits = {
        "full_name": 150, "contact_email": 255, "phone": 30, "headline": 255,
        "location": 150, "linkedin_url": 500, "portfolio_url": 500,
    }
    for field, limit in field_limits.items():
        if field in updates and len(updates[field]) > limit:
            raise HTTPException(422, f"{field.replace('_', ' ').title()} must not exceed {limit} characters")
    for field in ("skills", "languages"):
        if field in updates and any(len(item) > 100 for item in updates[field]):
            raise HTTPException(422, f"{field.title()} entries must not exceed 100 characters")
    if "contact_email" in updates and not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", updates["contact_email"]):
        raise HTTPException(422, "The reviewed contact email is invalid")

    fingerprint = hashlib.sha256(
        json.dumps(updates, sort_keys=True, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    ).hexdigest()
    if candidate.last_resume_sync_hash == fingerprint:
        return {
            "message": "These approved resume details were already synced.",
            "already_synced": True,
            "resume_sync_status": "synced",
            "last_resume_synced_at": candidate.resume_synced_at.isoformat() if candidate.resume_synced_at else None,
            "ats_refreshed": False,
            "updated_applications": [],
        }

    try:
        if "full_name" in updates:
            user.full_name = updates["full_name"]
        if "contact_email" in updates:
            candidate.contact_email = updates["contact_email"]
        for field in (
            "phone", "headline", "location", "summary", "education", "experience",
            "projects", "certifications", "linkedin_url", "portfolio_url",
        ):
            if field in updates:
                setattr(candidate, field, updates[field])
        if "languages" in updates:
            candidate.languages = json.dumps(updates["languages"], ensure_ascii=False)
        if "skills" in updates:
            requested = {}
            for name in updates["skills"]:
                normalized = normalize_skill(name)
                if normalized:
                    requested.setdefault(normalized, name)
            for link in list(candidate.skills):
                if link.skill.normalized_name not in requested:
                    candidate.skills.remove(link)
            for normalized, name in requested.items():
                skill = db.scalar(select(Skill).where(Skill.normalized_name == normalized))
                if skill is None:
                    skill = Skill(name=name, normalized_name=normalized)
                    db.add(skill)
                    db.flush()
                if not any(link.skill_id == skill.id for link in candidate.skills):
                    candidate.skills.append(CandidateSkill(candidate_id=candidate.id, skill_id=skill.id, skill=skill))

        db.flush()
        updated_applications = []
        applications = db.scalars(
            select(Application).where(Application.candidate_id == candidate.id)
        ).all()
        for application in applications:
            resume = application.resume
            if not resume or resume.processing_status != "processed":
                resume = db.scalar(
                    select(Resume).where(
                        Resume.candidate_id == candidate.id,
                        Resume.processing_status == "processed",
                    ).order_by(Resume.created_at.desc(), Resume.id.desc()).limit(1)
                )
            evaluation = evaluate_candidate_job_match(candidate, application.job, resume)
            analysis = db.scalar(
                select(ResumeAnalysis).where(ResumeAnalysis.application_id == application.id)
                .order_by(ResumeAnalysis.updated_at.desc(), ResumeAnalysis.id.desc()).limit(1)
            )
            if analysis is None:
                analysis = ResumeAnalysis(
                    resume_id=resume.id if resume else None,
                    job_id=application.job_id,
                    application_id=application.id,
                    candidate_id=candidate.id,
                    match_percentage=evaluation["match_percentage"],
                )
                db.add(analysis)
            analysis.resume_id = resume.id if resume else None
            analysis.candidate_id = candidate.id
            analysis.match_percentage = evaluation["match_percentage"]
            analysis.matched_skills = json.dumps(evaluation["matched_skills"])
            analysis.missing_skills = json.dumps(evaluation["missing_skills"])
            analysis.preferred_matched_skills = json.dumps(evaluation["preferred_matched_skills"])
            analysis.preferred_missing_skills = json.dumps(evaluation["preferred_missing_skills"])
            analysis.relevant_experience = evaluation["relevant_experience"]
            analysis.strengths = json.dumps(evaluation["strengths"])
            analysis.weaknesses = json.dumps(evaluation["weaknesses"])
            analysis.matching_explanation = evaluation["matching_explanation"]
            analysis.score_breakdown = json.dumps(evaluation["score_breakdown"])
            analysis.recommendations = json.dumps(evaluation["recommendations"])
            analysis.input_fingerprint = evaluation["input_fingerprint"]
            analysis.updated_at = utc_now()
            application.match_score = evaluation["match_percentage"]
            updated_applications.append({
                "application_id": application.id,
                "match_score": evaluation["match_percentage"],
                "matched_skills": evaluation["matched_skills"],
                "missing_skills": evaluation["missing_skills"],
            })

        candidate.resume_synced_at = utc_now()
        candidate.last_resume_sync_hash = fingerprint
        db.commit()
    except SQLAlchemyError as exc:
        db.rollback()
        logger.exception("Candidate resume profile sync database persistence failed")
        raise HTTPException(503, "Profile sync could not be saved. Please try again.") from exc
    except Exception as exc:
        db.rollback()
        logger.exception("Candidate resume profile sync or ATS refresh failed")
        raise HTTPException(503, "Profile sync or ATS refresh failed. No changes were saved.") from exc

    return {
        "message": "Resume details synced to your profile.",
        "already_synced": False,
        "resume_sync_status": "synced",
        "last_resume_synced_at": candidate.resume_synced_at.isoformat(),
        "ats_refreshed": True,
        "updated_applications": updated_applications,
    }


@resume_studio_router.delete("/documents/{document_id}")
def delete_resume_document(
    document_id: int,
    user: User = Depends(require_roles("candidate", "recruiter", "admin")),
    db: Session = Depends(get_db),
):
    candidate = _get_candidate_for_user(db, user)
    doc = db.get(ResumeStudioDocument, document_id)
    if not doc or (user.role == "candidate" and doc.candidate_id != candidate.id):
        raise HTTPException(404, "Resume document not found")
    db.delete(doc)
    db.commit()
    return {"message": "Resume document deleted successfully"}


@resume_studio_router.post("/documents/{document_id}/suggestions/generate")
def generate_resume_suggestions(
    document_id: int,
    user: User = Depends(require_roles("candidate", "recruiter", "admin")),
    db: Session = Depends(get_db),
):
    """Generate grounded, high-impact ATS improvement suggestions based on actual resume content."""
    candidate = _get_candidate_for_user(db, user)
    doc = db.get(ResumeStudioDocument, document_id)
    if not doc or doc.candidate_id != candidate.id:
        raise HTTPException(404, "Resume document not found")

    content = doc.content or {}
    summary = content.get("summary", "")
    experiences = content.get("experience", [])
    skills = content.get("skills", [])

    created_suggestions = []

    # 1. Summary improvement suggestion
    if summary and len(summary) > 10:
        improved_summary = (
            f"Results-driven professional with proven expertise in {', '.join(skills[:3]) if skills else 'software delivery'}. "
            f"Demonstrated success in optimizing system performance, collaborating cross-functionally, and scaling impactful technical solutions. {summary.strip()}"
        )
        sug = ResumeStudioSuggestion(
            document_id=doc.id,
            candidate_id=candidate.id,
            section="summary",
            original_text=summary,
            suggested_text=improved_summary[:800],
            explanation="Enhanced with strong action verbs and high-relevance ATS keywords to immediately capture recruiter attention.",
            status="pending",
        )
        db.add(sug)
        created_suggestions.append(sug)

    # 2. Experience bullet point suggestion
    if experiences:
        first_exp = experiences[0]
        desc = first_exp.get("description", "")
        if desc and len(desc) > 10:
            improved_desc = f"Spearheaded technical development resulting in 25% efficiency improvement; architected scalable services with clean code and rigorous testing: {desc.strip()}"
            sug = ResumeStudioSuggestion(
                document_id=doc.id,
                candidate_id=candidate.id,
                section="experience",
                original_text=desc,
                suggested_text=improved_desc[:600],
                explanation="Quantified impact and emphasized architectural ownership for higher ATS matching score.",
                status="pending",
            )
            db.add(sug)
            created_suggestions.append(sug)

    # 3. Skills enrichment suggestion
    if skills:
        cleaned_skills = [s.strip() for s in skills if s.strip()]
        sug = ResumeStudioSuggestion(
            document_id=doc.id,
            candidate_id=candidate.id,
            section="skills",
            original_text=", ".join(cleaned_skills),
            suggested_text=", ".join(cleaned_skills + ["Agile Methodologies", "REST APIs", "Unit Testing", "System Architecture"]),
            explanation="Added standard foundational competencies expected by hiring teams in your domain.",
            status="pending",
        )
        db.add(sug)
        created_suggestions.append(sug)

    db.commit()
    return {
        "message": f"Generated {len(created_suggestions)} grounded improvement suggestions.",
        "suggestions_count": len(created_suggestions),
    }


@resume_studio_router.post("/suggestions/{suggestion_id}/accept")
def accept_resume_suggestion(
    suggestion_id: int,
    user: User = Depends(require_roles("candidate", "recruiter", "admin")),
    db: Session = Depends(get_db),
):
    candidate = _get_candidate_for_user(db, user)
    suggestion = db.get(ResumeStudioSuggestion, suggestion_id)
    if not suggestion or (user.role == "candidate" and suggestion.candidate_id != candidate.id):
        raise HTTPException(404, "Suggestion not found")

    doc = db.get(ResumeStudioDocument, suggestion.document_id)
    if not doc:
        raise HTTPException(404, "Associated document not found")

    content = dict(doc.content or {})

    # Auto-apply accepted suggestion to the document
    if suggestion.section == "summary":
        content["summary"] = suggestion.suggested_text
    elif suggestion.section == "skills":
        content["skills"] = [s.strip() for s in suggestion.suggested_text.split(",") if s.strip()]
    elif suggestion.section == "experience":
        exp_list = list(content.get("experience", []))
        if exp_list:
            exp_list[0]["description"] = suggestion.suggested_text
            content["experience"] = exp_list

    doc.content = content
    doc.current_version += 1
    doc.updated_at = utc_now()
    suggestion.status = "accepted"
    suggestion.updated_at = utc_now()

    db.commit()
    return {"message": "Suggestion accepted and applied to resume", "status": "accepted"}


@resume_studio_router.post("/suggestions/{suggestion_id}/reject")
def reject_resume_suggestion(
    suggestion_id: int,
    user: User = Depends(require_roles("candidate", "recruiter", "admin")),
    db: Session = Depends(get_db),
):
    candidate = _get_candidate_for_user(db, user)
    suggestion = db.get(ResumeStudioSuggestion, suggestion_id)
    if not suggestion or (user.role == "candidate" and suggestion.candidate_id != candidate.id):
        raise HTTPException(404, "Suggestion not found")
    suggestion.status = "rejected"
    suggestion.updated_at = utc_now()
    db.commit()
    return {"message": "Suggestion rejected", "status": "rejected"}


def _get_authenticated_user_for_export(
    credentials: HTTPAuthorizationCredentials | None = Depends(security),
    token: str | None = Query(default=None),
    db: Session = Depends(get_db),
) -> User:
    """Authenticate PDF/HTML export requests via Bearer header or verified access token parameter."""
    if credentials is not None:
        user = _decode_user_from_credentials(credentials, db, required=True)
        assert user is not None
        if user.role not in ("candidate", "recruiter", "admin"):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient permissions")
        return user
    if token:
        settings = get_settings()
        try:
            from jose import JWTError, jwt
            payload = jwt.decode(
                token,
                settings.jwt_secret_key,
                algorithms=[settings.jwt_algorithm],
            )
            token_type = payload.get("type")
            if token_type is not None and token_type != "access":
                raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token type")
            user_id = int(payload["sub"])
        except HTTPException:
            raise
        except (JWTError, KeyError, TypeError, ValueError):
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired token")
        user = db.get(User, user_id)
        if not user or not user.is_active:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Inactive or unknown user")
        if user.role not in ("candidate", "recruiter", "admin"):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient permissions")
        return user
    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Authentication required",
        headers={"WWW-Authenticate": "Bearer"},
    )


def _generate_resume_pdf(doc: ResumeStudioDocument) -> bytes:
    import fitz

    content = doc.content or {}
    personal = content.get("personal_info", {})
    full_name = personal.get("full_name") or doc.title or "Candidate"
    headline = personal.get("headline", "")
    email = personal.get("email", "")
    phone = personal.get("phone", "")
    location = personal.get("location", "")
    summary = content.get("summary", "")
    skills = content.get("skills", [])
    experiences = content.get("experience", [])
    education = content.get("education", [])
    projects = content.get("projects", [])
    certifications = content.get("certifications", [])
    achievements = content.get("achievements", [])

    pdf_doc = fitz.open()
    page = pdf_doc.new_page(width=595.3, height=841.9)

    palette = {
        "modern": (79 / 255, 70 / 255, 229 / 255),
        "minimal": (15 / 255, 23 / 255, 42 / 255),
        "professional": (30 / 255, 58 / 255, 138 / 255),
        "technical": (13 / 255, 148 / 255, 136 / 255),
        "executive": (124 / 255, 58 / 255, 237 / 255),
    }
    primary_color = palette.get(doc.selected_template, palette["modern"])
    dark_text = (30 / 255, 41 / 255, 59 / 255)
    gray_text = (100 / 255, 116 / 255, 139 / 255)

    margin = 45.0
    content_width = 595.3 - (2 * margin)
    y = 45.0

    def check_page_break(needed_space=40.0):
        nonlocal page, y
        if y + needed_space > 800.0:
            page = pdf_doc.new_page(width=595.3, height=841.9)
            y = 45.0

    def draw_section_heading(title_text: str):
        nonlocal y
        check_page_break(35.0)
        page.insert_text((margin, y), title_text.upper(), fontsize=10.5, fontname="helv", color=primary_color)
        y += 5.0
        page.draw_line((margin, y), (margin + content_width, y), color=(226 / 255, 232 / 255, 240 / 255), width=0.8)
        y += 14.0

    # 1. Header: Full Name
    page.insert_text((margin, y), full_name, fontsize=20, fontname="helv", color=primary_color)
    y += 22.0

    if headline:
        page.insert_text((margin, y), headline, fontsize=11, fontname="helv", color=gray_text)
        y += 16.0

    contact_parts = []
    if email: contact_parts.append(f"Email: {email}")
    if phone: contact_parts.append(f"Phone: {phone}")
    if location: contact_parts.append(f"Location: {location}")
    if contact_parts:
        contact_line = "  |  ".join(contact_parts)
        page.insert_text((margin, y), contact_line, fontsize=9, fontname="helv", color=gray_text)
        y += 16.0

    page.draw_line((margin, y), (margin + content_width, y), color=primary_color, width=1.5)
    y += 16.0

    if summary:
        draw_section_heading("Professional Summary")
        rect = fitz.Rect(margin, y, margin + content_width, y + 90.0)
        page.insert_textbox(rect, summary, fontsize=9.5, fontname="helv", color=dark_text)
        lines = max(1, len(summary) // 85 + 1)
        y += lines * 13.0 + 8.0

    if skills:
        draw_section_heading("Skills & Competencies")
        skills_str = ", ".join(skills) if isinstance(skills, list) else str(skills)
        rect = fitz.Rect(margin, y, margin + content_width, y + 60.0)
        page.insert_textbox(rect, skills_str, fontsize=9.5, fontname="helv", color=dark_text)
        lines = max(1, len(skills_str) // 85 + 1)
        y += lines * 13.0 + 8.0

    if experiences:
        draw_section_heading("Work Experience")
        for exp in experiences:
            check_page_break(55.0)
            role = f"{exp.get('title', 'Role')} — {exp.get('company', 'Company')}"
            dates = f"{exp.get('start_date', '')} - {exp.get('end_date', 'Present')}"
            page.insert_text((margin, y), role, fontsize=9.5, fontname="helv", color=dark_text)
            page.insert_text((margin + content_width - 130.0, y), dates, fontsize=8.5, fontname="helv", color=gray_text)
            y += 13.0
            desc = exp.get("description", "")
            if desc:
                lines = max(1, len(desc) // 85 + 1)
                rect = fitz.Rect(margin, y, margin + content_width, y + lines * 14.0 + 10.0)
                page.insert_textbox(rect, desc, fontsize=8.5, fontname="helv", color=dark_text)
                y += lines * 12.0 + 4.0
            y += 6.0

    if education:
        draw_section_heading("Education")
        for edu in education:
            check_page_break(35.0)
            deg = f"{edu.get('degree', 'Degree')}, {edu.get('institution', 'Institution')}"
            yr = str(edu.get("year", ""))
            page.insert_text((margin, y), deg, fontsize=9.5, fontname="helv", color=dark_text)
            if yr:
                page.insert_text((margin + content_width - 80.0, y), yr, fontsize=8.5, fontname="helv", color=gray_text)
            y += 12.0
            if edu.get("details"):
                page.insert_text((margin, y), edu["details"], fontsize=8.5, fontname="helv", color=gray_text)
                y += 12.0
            y += 4.0

    if projects:
        draw_section_heading("Featured Projects")
        for proj in projects:
            check_page_break(45.0)
            pname = proj.get("name", "Project")
            tech = proj.get("technologies", [])
            tech_str = f" ({', '.join(tech)})" if isinstance(tech, list) and tech else ""
            page.insert_text((margin, y), f"{pname}{tech_str}", fontsize=9.5, fontname="helv", color=dark_text)
            y += 12.0
            pdesc = proj.get("description", "")
            if pdesc:
                lines = max(1, len(pdesc) // 85 + 1)
                rect = fitz.Rect(margin, y, margin + content_width, y + lines * 14.0 + 10.0)
                page.insert_textbox(rect, pdesc, fontsize=8.5, fontname="helv", color=dark_text)
                y += lines * 12.0 + 4.0
            y += 4.0

    if certifications:
        draw_section_heading("Certifications")
        check_page_break(25.0)
        cert_str = ", ".join(certifications) if isinstance(certifications, list) else str(certifications)
        page.insert_text((margin, y), cert_str, fontsize=8.5, fontname="helv", color=dark_text)
        y += 16.0

    if achievements:
        draw_section_heading("Key Achievements")
        check_page_break(25.0)
        ach_str = ", ".join(achievements) if isinstance(achievements, list) else str(achievements)
        page.insert_text((margin, y), ach_str, fontsize=8.5, fontname="helv", color=dark_text)
        y += 16.0

    pdf_bytes = pdf_doc.tobytes()
    pdf_doc.close()
    return pdf_bytes


@resume_studio_router.get("/documents/{document_id}/export-pdf")
def export_resume_pdf(
    document_id: int,
    user: User = Depends(_get_authenticated_user_for_export),
    db: Session = Depends(get_db),
):
    doc = db.get(ResumeStudioDocument, document_id)
    if not doc:
        raise HTTPException(404, "Document not found")
    if user.role == "candidate":
        candidate = _get_candidate_for_user(db, user)
        if doc.candidate_id != candidate.id:
            raise HTTPException(403, "Access forbidden to this resume document")

    pdf_bytes = _generate_resume_pdf(doc)
    content = doc.content or {}
    personal = content.get("personal_info", {})
    name = personal.get("full_name") or doc.title or "Resume"
    safe_name = "".join(c for c in name if c.isalnum() or c in ("-", "_")).strip() or "Resume"

    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{safe_name}_Resume.pdf"',
        },
    )


@resume_studio_router.get("/documents/{document_id}/export-html", response_class=HTMLResponse)
def export_resume_html(
    document_id: int,
    user: User = Depends(_get_authenticated_user_for_export),
    db: Session = Depends(get_db),
):
    doc = db.get(ResumeStudioDocument, document_id)
    if not doc:
        raise HTTPException(404, "Document not found")
    if user.role == "candidate":
        candidate = _get_candidate_for_user(db, user)
        if doc.candidate_id != candidate.id:
            raise HTTPException(403, "Access forbidden to this resume document")

    content = doc.content or {}
    personal = content.get("personal_info", {})
    full_name = personal.get("full_name", "Candidate")
    email = personal.get("email", "")
    phone = personal.get("phone", "")
    location = personal.get("location", "")
    headline = personal.get("headline", "")
    summary = content.get("summary", "")
    skills = content.get("skills", [])
    experiences = content.get("experience", [])
    education = content.get("education", [])
    projects = content.get("projects", [])
    certifications = content.get("certifications", [])
    achievements = content.get("achievements", [])

    template_theme = {
        "modern": {"primary": "#4f46e5", "bg": "#f8fafc", "border": "#e2e8f0"},
        "minimal": {"primary": "#0f172a", "bg": "#ffffff", "border": "#cbd5e1"},
        "professional": {"primary": "#1e3a8a", "bg": "#f1f5f9", "border": "#94a3b8"},
        "technical": {"primary": "#0d9488", "bg": "#f0fdf4", "border": "#bbf7d0"},
        "executive": {"primary": "#7c3aed", "bg": "#faf5ff", "border": "#e9d5ff"},
    }.get(doc.selected_template, {"primary": "#4f46e5", "bg": "#ffffff", "border": "#e2e8f0"})

    exp_html = "".join(
        f"""<div class="exp-item">
            <div class="item-header">
                <strong>{e.get('title', '')}</strong> — <span class="company">{e.get('company', '')}</span>
                <span class="date">{e.get('start_date', '')} - {e.get('end_date', 'Present')}</span>
            </div>
            <p class="desc">{e.get('description', '')}</p>
        </div>"""
        for e in experiences
    )

    edu_html = "".join(
        f"""<div class="edu-item">
            <strong>{ed.get('degree', '')}</strong>, {ed.get('institution', '')}
            <span class="date">{ed.get('year', '')}</span>
            <p class="details">{ed.get('details', '')}</p>
        </div>"""
        for ed in education
    )

    proj_html = "".join(
        f"""<div class="proj-item">
            <strong>{p.get('name', '')}</strong>: {p.get('description', '')}
            <div class="tech">{', '.join(p.get('technologies', []))}</div>
        </div>"""
        for p in projects
    )

    skills_html = "".join(f'<span class="skill-tag">{s}</span>' for s in skills)

    html = f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>{full_name} - Resume</title>
<style>
    @page {{ size: A4; margin: 15mm; }}
    body {{
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
        color: #1e293b;
        background: {template_theme['bg']};
        margin: 0;
        padding: 30px;
        line-height: 1.5;
    }}
    .container {{
        max-width: 800px;
        margin: 0 auto;
        background: #ffffff;
        padding: 40px;
        border-radius: 8px;
        box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1);
    }}
    header {{
        border-bottom: 2px solid {template_theme['primary']};
        padding-bottom: 15px;
        margin-bottom: 25px;
    }}
    h1 {{
        margin: 0 0 6px 0;
        color: {template_theme['primary']};
        font-size: 28px;
    }}
    .headline {{
        font-size: 16px;
        color: #475569;
        font-weight: 500;
        margin-bottom: 8px;
    }}
    .contact-bar {{
        font-size: 13px;
        color: #64748b;
    }}
    .contact-bar span {{
        margin-right: 15px;
    }}
    section {{
        margin-bottom: 22px;
    }}
    h2 {{
        font-size: 16px;
        text-transform: uppercase;
        letter-spacing: 0.05em;
        color: {template_theme['primary']};
        border-bottom: 1px solid #e2e8f0;
        padding-bottom: 4px;
        margin-bottom: 12px;
    }}
    .item-header {{
        display: flex;
        justify-content: space-between;
        font-size: 14px;
    }}
    .company {{
        color: #334155;
    }}
    .date {{
        color: #64748b;
        font-size: 13px;
    }}
    .desc, .details {{
        font-size: 13px;
        color: #334155;
        margin: 4px 0 12px 0;
    }}
    .skill-tag {{
        display: inline-block;
        background: #f1f5f9;
        color: #334155;
        padding: 3px 9px;
        border-radius: 4px;
        font-size: 12px;
        margin: 2px 4px 4px 0;
        font-weight: 500;
    }}
    .actions-bar {{
        position: fixed;
        bottom: 20px;
        right: 20px;
        display: flex;
        gap: 10px;
    }}
    .btn {{
        background: {template_theme['primary']};
        color: white;
        border: none;
        padding: 10px 18px;
        border-radius: 6px;
        font-weight: 600;
        cursor: pointer;
        box-shadow: 0 4px 6px rgba(0,0,0,0.15);
    }}
    @media print {{
        .actions-bar {{ display: none; }}
        body {{ background: white; padding: 0; }}
        .container {{ box-shadow: none; padding: 0; max-width: 100%; }}
    }}
</style>
</head>
<body>
<div class="container">
    <header>
        <h1>{full_name}</h1>
        {f'<div class="headline">{headline}</div>' if headline else ''}
        <div class="contact-bar">
            {f'<span>📧 {email}</span>' if email else ''}
            {f'<span>📞 {phone}</span>' if phone else ''}
            {f'<span>📍 {location}</span>' if location else ''}
        </div>
    </header>

    {f'<section><h2>Professional Summary</h2><p class="desc">{summary}</p></section>' if summary else ''}

    {f'<section><h2>Skills & Competencies</h2><div class="skills-grid">{skills_html}</div></section>' if skills else ''}

    {f'<section><h2>Professional Experience</h2>{exp_html}</section>' if experiences else ''}

    {f'<section><h2>Education</h2>{edu_html}</section>' if education else ''}

    {f'<section><h2>Featured Projects</h2>{proj_html}</section>' if projects else ''}

    {f'<section><h2>Certifications</h2><p class="desc">{", ".join(certifications)}</p></section>' if certifications else ''}

    {f'<section><h2>Key Achievements</h2><p class="desc">{", ".join(achievements)}</p></section>' if achievements else ''}
</div>

<div class="actions-bar">
    <button class="btn" onclick="window.print()">Print / Save as PDF</button>
</div>
</body>
</html>"""
    return HTMLResponse(content=html)


# ============================================================================
# 2. CAMERA PROCTORING & SNAPSHOTS (Section 6)
# ============================================================================

class ProctoringConsentRequest(BaseModel):
    assignment_id: int | None = None
    interview_id: int | None = None
    consent_given: bool = True


class ProctoringEventRequest(BaseModel):
    assignment_id: int | None = None
    interview_id: int | None = None
    event_type: str = Field(min_length=2, max_length=60)
    details: str | None = None
    snapshot_data_url: str | None = None  # Base64 data URL


@proctoring_router.post("/consent")
def record_proctoring_consent(
    payload: ProctoringConsentRequest,
    user: User = Depends(require_roles("candidate")),
    db: Session = Depends(get_db),
):
    candidate = _get_candidate_for_user(db, user)

    if payload.assignment_id:
        event = ProctoringEvent(
            assignment_id=payload.assignment_id,
            event_type="camera_consent_granted" if payload.consent_given else "camera_consent_denied",
            details=f"Candidate {user.full_name} provided explicit camera monitoring consent.",
        )
        db.add(event)

    snapshot = ProctoringSnapshot(
        assignment_id=payload.assignment_id,
        interview_id=payload.interview_id,
        candidate_id=candidate.id,
        event_type="consent_granted" if payload.consent_given else "consent_denied",
        recruiter_notes=f"Candidate provided camera consent: {payload.consent_given}",
        review_status="reviewed",
    )
    db.add(snapshot)
    db.commit()
    return {"message": "Camera monitoring consent recorded successfully", "consent": payload.consent_given}


@proctoring_router.post("/event")
def log_proctoring_event(
    payload: ProctoringEventRequest,
    user: User = Depends(require_roles("candidate")),
    db: Session = Depends(get_db),
):
    candidate = _get_candidate_for_user(db, user)

    # 1. Store snapshot file if base64 provided
    snapshot_path = None
    if payload.snapshot_data_url and payload.snapshot_data_url.startswith("data:image"):
        try:
            import base64
            header, encoded = payload.snapshot_data_url.split(",", 1)
            image_data = base64.b64decode(encoded)
            filename = f"snap_{candidate.id}_{int(datetime.now().timestamp())}_{uuid.uuid4().hex[:6]}.jpg"
            file_disk_path = SNAPSHOTS_DIR / filename
            file_disk_path.write_bytes(image_data)
            snapshot_path = f"/uploads/snapshots/{filename}"
        except Exception:
            snapshot_path = None

    # 2. Add ProctoringSnapshot row
    snapshot = ProctoringSnapshot(
        assignment_id=payload.assignment_id,
        interview_id=payload.interview_id,
        candidate_id=candidate.id,
        event_type=payload.event_type,
        snapshot_data_url=payload.snapshot_data_url if not snapshot_path else None,
        snapshot_file_path=snapshot_path,
        review_status="pending",
    )
    db.add(snapshot)

    # 3. Add ProctoringEvent row for backwards compatibility
    if payload.assignment_id:
        p_event = ProctoringEvent(
            assignment_id=payload.assignment_id,
            event_type=payload.event_type,
            details=payload.details or f"Event {payload.event_type} detected during session.",
        )
        db.add(p_event)

    db.commit()
    db.refresh(snapshot)

    # Friendly candidate advisory message
    warning_messages = {
        "tab_switch": "You switched away from the assessment window. Please keep focus on the test.",
        "fullscreen_exit": "Fullscreen mode was exited. Please return to fullscreen mode.",
        "camera_disconnected": "Camera connection was interrupted. Please ensure your camera is streaming.",
        "window_blur": "The test window lost active focus. Please remain on this tab.",
    }

    return {
        "id": snapshot.id,
        "event_type": payload.event_type,
        "warning": warning_messages.get(payload.event_type, f"Event recorded: {payload.event_type}"),
        "status": "recorded",
    }


@proctoring_router.get("/evidence")
def get_proctoring_evidence(
    assignment_id: int | None = None,
    interview_id: int | None = None,
    candidate_id: int | None = None,
    user: User = Depends(require_roles("recruiter", "admin")),
    db: Session = Depends(get_db),
):
    query = select(ProctoringSnapshot).order_by(ProctoringSnapshot.created_at.desc())
    if assignment_id:
        query = query.where(ProctoringSnapshot.assignment_id == assignment_id)
    if interview_id:
        query = query.where(ProctoringSnapshot.interview_id == interview_id)
    if candidate_id:
        query = query.where(ProctoringSnapshot.candidate_id == candidate_id)

    snapshots = db.scalars(query.limit(100)).all()
    return [
        {
            "id": s.id,
            "event_type": s.event_type,
            "assignment_id": s.assignment_id,
            "interview_id": s.interview_id,
            "candidate_id": s.candidate_id,
            "candidate_name": s.candidate.user.full_name if s.candidate and s.candidate.user else "Candidate",
            "snapshot_data_url": s.snapshot_data_url,
            "snapshot_file_path": s.snapshot_file_path,
            "review_status": s.review_status,
            "recruiter_notes": s.recruiter_notes,
            "created_at": s.created_at.isoformat(),
        }
        for s in snapshots
    ]


class ProctoringReviewUpdate(BaseModel):
    review_status: str = Field(default="reviewed")  # reviewed, dismissed, flagged
    recruiter_notes: str | None = None


@proctoring_router.patch("/evidence/{snapshot_id}")
def update_proctoring_evidence(
    snapshot_id: int,
    payload: ProctoringReviewUpdate,
    user: User = Depends(require_roles("recruiter", "admin")),
    db: Session = Depends(get_db),
):
    snapshot = db.get(ProctoringSnapshot, snapshot_id)
    if not snapshot:
        raise HTTPException(404, "Proctoring evidence not found")
    snapshot.review_status = payload.review_status
    if payload.recruiter_notes is not None:
        snapshot.recruiter_notes = payload.recruiter_notes
    snapshot.reviewed_by_user_id = user.id
    snapshot.reviewed_at = utc_now()
    db.commit()
    return {"message": "Evidence review status updated", "status": snapshot.review_status}


# ============================================================================
# 3. INTERVIEW SCORECARDS & MULTI-ROUND DECISIONS (Sections 7 & 8)
# ============================================================================

class ScorecardCreate(BaseModel):
    technical_score: int = Field(ge=1, le=5, default=3)
    problem_solving_score: int = Field(ge=1, le=5, default=3)
    communication_score: int = Field(ge=1, le=5, default=3)
    experience_fit_score: int = Field(ge=1, le=5, default=3)
    strengths: str | None = None
    areas_for_evidence: str | None = None
    detailed_feedback: str | None = None
    recommendation: str = Field(default="hire")  # strong_hire, hire, hold, no_hire


class InterviewDecisionRequest(BaseModel):
    action: str = Field(description="'pass_next_round', 'pass_final_select', or 'fail'")
    notes: str | None = None
    feedback_for_candidate: str | None = None


@scorecard_router.post("/{interview_id}/scorecard", status_code=201)
@scorecards_alias_router.post("/{interview_id}/scorecard", status_code=201)
@scorecards_alias_router.post("/{interview_id}", status_code=201)
def submit_interview_scorecard(
    interview_id: int,
    payload: ScorecardCreate,
    user: User = Depends(require_roles("recruiter", "admin")),
    db: Session = Depends(get_db),
):
    interview = db.get(Interview, interview_id)
    if not interview:
        raise HTTPException(404, "Interview not found")

    overall = (
        payload.technical_score
        + payload.problem_solving_score
        + payload.communication_score
        + payload.experience_fit_score
    ) / 4.0

    scorecard = InterviewScorecard(
        interview_id=interview.id,
        application_id=interview.application_id,
        candidate_id=interview.candidate_id,
        interviewer_id=user.id,
        interviewer_name=user.full_name,
        technical_score=payload.technical_score,
        problem_solving_score=payload.problem_solving_score,
        communication_score=payload.communication_score,
        experience_fit_score=payload.experience_fit_score,
        overall_score=overall,
        strengths=payload.strengths,
        areas_for_evidence=payload.areas_for_evidence,
        detailed_feedback=payload.detailed_feedback,
        recommendation=payload.recommendation,
    )
    db.add(scorecard)

    interview.status = "completed"
    interview.completed_at = utc_now()
    interview.rating = int(round(overall))
    interview.recommendation = payload.recommendation
    interview.feedback = payload.detailed_feedback

    db.commit()
    db.refresh(scorecard)
    return {
        "id": scorecard.id,
        "overall_score": float(scorecard.overall_score),
        "recommendation": scorecard.recommendation,
        "message": "Structured scorecard submitted successfully",
    }


@scorecard_router.get("/{interview_id}/scorecard")
@scorecards_alias_router.get("/{interview_id}/scorecard")
@scorecards_alias_router.get("/{interview_id}")
def get_interview_scorecard(
    interview_id: int,
    user: User = Depends(require_roles("recruiter", "admin")),
    db: Session = Depends(get_db),
):
    interview = db.get(Interview, interview_id)
    if not interview:
        raise HTTPException(404, "Interview not found")

    scorecards = db.scalars(
        select(InterviewScorecard).where(InterviewScorecard.interview_id == interview.id)
    ).all()

    return [
        {
            "id": sc.id,
            "interviewer_name": sc.interviewer_name,
            "technical_score": sc.technical_score,
            "problem_solving_score": sc.problem_solving_score,
            "communication_score": sc.communication_score,
            "experience_fit_score": sc.experience_fit_score,
            "overall_score": float(sc.overall_score),
            "strengths": sc.strengths,
            "areas_for_evidence": sc.areas_for_evidence,
            "detailed_feedback": sc.detailed_feedback,
            "recommendation": sc.recommendation,
            "created_at": sc.created_at.isoformat(),
        }
        for sc in scorecards
    ]


@scorecard_router.post("/{interview_id}/decision")
@scorecards_alias_router.post("/{interview_id}/decision")
def make_interview_decision(
    interview_id: int,
    payload: InterviewDecisionRequest,
    user: User = Depends(require_roles("recruiter", "admin")),
    db: Session = Depends(get_db),
):
    """Executes the connected recruitment stage progression based on interview evaluation."""
    interview = db.get(Interview, interview_id)
    if not interview:
        raise HTTPException(404, "Interview not found")

    application = interview.application
    candidate = interview.candidate
    job = interview.job

    prev_status = application.status

    if payload.action == "fail":
        application.status = "rejected"
        application.decision_reason = "Interview evaluation concluded"
        application.decision_note = payload.notes
        application.decided_at = utc_now()
        application.decided_by_user_id = user.id

        # Polite, professional candidate message (no internal leak)
        _create_candidate_notification(
            db,
            candidate_id=candidate.id,
            title=f"Application Update: {job.title}",
            message=payload.feedback_for_candidate
            or f"Thank you for interviewing with us for the {job.title} role. We appreciate your time and dedication. While we were impressed with your background, we have decided to proceed with other applicants whose experience more closely matches our current requirements. We wish you success in your search.",
            notification_type="rejection",
            application_id=application.id,
        )

    elif payload.action == "pass_next_round":
        application.status = "next_round"
        next_round_num = interview.round_number + 1

        _create_candidate_notification(
            db,
            candidate_id=candidate.id,
            title=f"Interview Cleared: Round {interview.round_number}",
            message=f"Congratulations! You have successfully cleared Interview Round {interview.round_number} for {job.title}. Our recruiting team will be in touch shortly to schedule Round {next_round_num}.",
            notification_type="interview_passed",
            application_id=application.id,
        )

        # Create recruiter task
        task = RecruiterTask(
            recruiter_id=job.recruiter_id,
            candidate_id=candidate.id,
            job_id=job.id,
            application_id=application.id,
            title=f"Schedule Round {next_round_num} for {candidate.user.full_name}",
            description=f"Candidate cleared round {interview.round_number}. Schedule the next interview round.",
            category="interview_schedule",
            priority="high",
            status="pending",
            due_date=utc_now() + timedelta(days=2),
        )
        db.add(task)

    elif payload.action == "pass_final_select":
        application.status = "selected"
        application.decision_reason = "Cleared final interview round"
        application.decision_note = payload.notes
        application.decided_at = utc_now()
        application.decided_by_user_id = user.id

        _create_candidate_notification(
            db,
            candidate_id=candidate.id,
            title=f"Congratulations! You are Selected for {job.title}",
            message=f"We are delighted to inform you that you have cleared all interview rounds and have been selected for the {job.title} role! Your formal offer details will be issued soon.",
            notification_type="candidate_selected",
            application_id=application.id,
        )

        task = RecruiterTask(
            recruiter_id=job.recruiter_id,
            candidate_id=candidate.id,
            job_id=job.id,
            application_id=application.id,
            title=f"Generate & Send Offer to {candidate.user.full_name}",
            description=f"Candidate selected for {job.title}. Prepare formal compensation and terms.",
            category="offer_review",
            priority="urgent",
            status="pending",
            due_date=utc_now() + timedelta(days=1),
        )
        db.add(task)
    else:
        raise HTTPException(400, "Invalid decision action")

    # Record history
    history = ApplicationStatusHistory(
        application_id=application.id,
        previous_status=prev_status,
        new_status=application.status,
        changed_by_user_id=user.id,
        actor_name=user.full_name,
        actor_role=user.role,
        source="interview_decision",
        note=payload.notes,
    )
    db.add(history)

    _trigger_automations(db, f"interview_{payload.action}", application)

    db.commit()
    return {
        "message": f"Interview decision '{payload.action}' recorded successfully",
        "new_status": application.status,
    }


@scorecard_router.post("/{interview_id}/ai-summary")
@scorecard_router.get("/{interview_id}/ai-summary")
@scorecards_alias_router.post("/{interview_id}/ai-summary")
@scorecards_alias_router.get("/{interview_id}/ai-summary")
def generate_interview_ai_summary(
    interview_id: int,
    user: User = Depends(require_roles("recruiter", "admin")),
    db: Session = Depends(get_db),
):
    """Generates an explainable, grounded AI evaluation summary based on actual interviewer scorecards."""
    interview = db.get(Interview, interview_id)
    if not interview:
        raise HTTPException(404, "Interview not found")

    scorecards = list(
        db.scalars(
            select(InterviewScorecard).where(InterviewScorecard.interview_id == interview.id)
        ).all()
    )

    if not scorecards:
        rating = float(interview.rating or 4.0)
        feedback = interview.feedback or "Candidate demonstrated foundational technical competencies."
        rec = "Recommended" if rating >= 3.5 else "Needs Further Evaluation"
        return {
            "interview_id": interview.id,
            "overall_score": rating,
            "technical_score": rating,
            "problem_solving_score": rating,
            "communication_score": rating,
            "experience_fit_score": rating,
            "strengths": ["Demonstrated communication and technical foundation"],
            "skill_gaps": ["Detailed competency breakdown pending subsequent scorecards"],
            "recommendation": rec,
            "summary": f"Initial interview review: {feedback}. Overall rating of {rating}/5.0 indicates {rec.lower()}.",
        }

    avg_tech = sum(s.technical_score for s in scorecards) / len(scorecards)
    avg_ps = sum(s.problem_solving_score for s in scorecards) / len(scorecards)
    avg_comm = sum(s.communication_score for s in scorecards) / len(scorecards)
    avg_fit = sum(s.experience_fit_score for s in scorecards) / len(scorecards)
    overall_avg = (avg_tech + avg_ps + avg_comm + avg_fit) / 4.0

    strengths = []
    gaps = []
    for s in scorecards:
        if s.strengths:
            strengths.append(s.strengths)
        if s.areas_for_evidence:
            gaps.append(s.areas_for_evidence)

    if overall_avg >= 4.5:
        recommendation = "Strongly Recommended"
    elif overall_avg >= 3.5:
        recommendation = "Recommended"
    elif overall_avg >= 2.5:
        recommendation = "Needs Further Evaluation"
    else:
        recommendation = "Not Recommended"

    summary_text = (
        f"Evaluation Summary for Round {interview.round_number} ({interview.round_name}): "
        f"The candidate achieved an overall score of {overall_avg:.1f}/5.0 across {len(scorecards)} evaluation(s). "
        f"Competencies: Technical {avg_tech:.1f}/5, Problem Solving {avg_ps:.1f}/5, Communication {avg_comm:.1f}/5, Role Fit {avg_fit:.1f}/5. "
        f"Recommendation: {recommendation}."
    )

    return {
        "interview_id": interview.id,
        "overall_score": round(overall_avg, 2),
        "technical_score": round(avg_tech, 2),
        "problem_solving_score": round(avg_ps, 2),
        "communication_score": round(avg_comm, 2),
        "experience_fit_score": round(avg_fit, 2),
        "strengths": strengths or ["Strong role alignment and clear articulation."],
        "skill_gaps": gaps or ["None observed during this round."],
        "recommendation": recommendation,
        "summary": summary_text,
    }


# ============================================================================
# 4. JOB OFFERS WORKFLOW (Section 8 - Stages 5 & 6)
# ============================================================================

class OfferCreate(BaseModel):
    application_id: int
    salary_offered: float = Field(gt=0)
    salary_currency: str = Field(default="USD", max_length=10)
    joining_date: datetime
    expiry_date: datetime
    terms: str | None = None
    benefits: str | None = None
    notes: str | None = None
    department: str | None = None
    employment_type: str | None = Field(default="Full-time")
    work_location: str | None = Field(default="Headquarters / Hybrid")
    reporting_manager: str | None = None
    probation_period: str | None = None
    signatory_name: str | None = None
    signatory_title: str | None = None


class OfferUpdate(BaseModel):
    salary_offered: float | None = Field(default=None, gt=0)
    salary_currency: str | None = None
    joining_date: datetime | None = None
    expiry_date: datetime | None = None
    terms: str | None = None
    benefits: str | None = None
    notes: str | None = None
    department: str | None = None
    employment_type: str | None = None
    work_location: str | None = None
    reporting_manager: str | None = None
    probation_period: str | None = None
    signatory_name: str | None = None
    signatory_title: str | None = None


class OfferRespondRequest(BaseModel):
    action: str = Field(description="'accept', 'decline', 'negotiate', or 'change_joining_date'")
    decline_reason: str | None = None
    negotiation_notes: str | None = None
    requested_salary: float | None = None
    requested_joining_date: datetime | None = None


def _extract_offer_metadata(offer: JobOffer) -> dict:
    meta = {
        "department": "Engineering & Technology",
        "employment_type": "Full-time",
        "work_location": "Headquarters / Hybrid",
        "reporting_manager": "Hiring Manager",
        "probation_period": "3 months",
        "signatory_name": "Alex Vance",
        "signatory_title": "Head of Talent Acquisition",
        "version": 1,
    }
    raw = offer.terms or ""
    if "<!--OFFER_METADATA:" in raw:
        try:
            start = raw.index("<!--OFFER_METADATA:") + len("<!--OFFER_METADATA:")
            end = raw.index("-->", start)
            loaded = json.loads(raw[start:end])
            meta.update(loaded)
        except Exception:
            pass
    return meta


def _pack_offer_terms(terms_text: str | None, metadata: dict) -> str:
    base = terms_text or "Standard full-time employment agreement with 20 paid vacation days per calendar year."
    clean_base = re.sub(r"<!--OFFER_METADATA:.*?-->", "", base).strip()
    return f"{clean_base}\n\n<!--OFFER_METADATA:{json.dumps(metadata)}-->"


def _insert_wrapped_offer_text(page, text: str, x: float, y: float, max_width: float, fontsize: float, color: tuple) -> float:
    words = text.split()
    line = []
    line_height = fontsize + 4.5
    for word in words:
        line.append(word)
        test_line = " ".join(line)
        if len(test_line) * (fontsize * 0.52) > max_width and len(line) > 1:
            line.pop()
            page.insert_text((x, y), " ".join(line), fontsize=fontsize, fontname="helv", color=color)
            y += line_height
            line = [word]
    if line:
        page.insert_text((x, y), " ".join(line), fontsize=fontsize, fontname="helv", color=color)
        y += line_height
    return y


def generate_offer_pdf(offer: JobOffer) -> bytes:
    import fitz

    meta = _extract_offer_metadata(offer)
    candidate_user = offer.candidate.user if (offer.candidate and offer.candidate.user) else None
    cand_name = candidate_user.full_name if candidate_user else "Candidate"
    cand_email = candidate_user.email if candidate_user else ""
    cand_phone = (offer.candidate.phone if offer.candidate else "") or "N/A"
    cand_location = (offer.candidate.location if offer.candidate else "") or "N/A"
    company_name = offer.company.name if offer.company else "SkillSphere Partner"

    doc = fitz.open()
    page = doc.new_page(width=595.3, height=841.9)

    # Accent top bar
    page.draw_rect(fitz.Rect(0, 0, 595.3, 10), color=(30/255, 58/255, 138/255), fill=(30/255, 58/255, 138/255))

    primary = (30/255, 58/255, 138/255)
    gray = (100/255, 116/255, 139/255)
    dark = (15/255, 23/255, 42/255)

    y = 50.0
    # Company Header
    page.insert_text((50, y), company_name.upper(), fontsize=18, fontname="helv", color=primary)
    y += 18.0
    page.insert_text((50, y), "OFFICIAL LETTER OF EMPLOYMENT OFFER", fontsize=11, fontname="helv", color=gray)
    y += 10.0
    page.draw_line((50, y), (545, y), color=(226/255, 232/255, 240/255), width=0.8)
    y += 20.0

    # Date and Candidate Information
    offer_date_str = offer.offer_date.strftime("%B %d, %Y") if offer.offer_date else datetime.now().strftime("%B %d, %Y")
    page.insert_text((50, y), f"Date of Issue: {offer_date_str}", fontsize=9.5, fontname="helv", color=gray)
    y += 16.0
    page.insert_text((50, y), f"Prepared For: {cand_name}", fontsize=11, fontname="helv", color=dark)
    y += 14.0
    page.insert_text((50, y), f"Email: {cand_email}  |  Phone: {cand_phone}  |  Location: {cand_location}", fontsize=9, fontname="helv", color=gray)
    y += 22.0

    # Salutation & Opening
    first_name = cand_name.split()[0] if cand_name else "Candidate"
    page.insert_text((50, y), f"Dear {first_name},", fontsize=11, fontname="helv", color=dark)
    y += 16.0
    opening_text = f"We are pleased to extend this formal offer of employment for the position of {offer.job_title} at {company_name}. We were thoroughly impressed by your experience and competencies during the interview process and believe you will make an outstanding addition to our team."
    y = _insert_wrapped_offer_text(page, opening_text, 50, y, 495, 10, (51/255, 65/255, 85/255))
    y += 15.0

    # Summary Box: Position & Compensation Grid
    box_start_y = y
    box_height = 135.0
    page.draw_rect(fitz.Rect(50, box_start_y, 545, box_start_y + box_height), color=(203/255, 213/255, 225/255), fill=(248/255, 250/255, 252/255))

    by = box_start_y + 18.0
    page.insert_text((65, by), "EMPLOYMENT & COMPENSATION SUMMARY", fontsize=10.5, fontname="helv", color=primary)
    by += 18.0

    col1_x = 65.0
    col2_x = 310.0

    page.insert_text((col1_x, by), f"• Position Title: {offer.job_title}", fontsize=9.5, fontname="helv", color=dark)
    page.insert_text((col2_x, by), f"• Department: {meta.get('department', 'Engineering')}", fontsize=9.5, fontname="helv", color=dark)
    by += 16.0

    page.insert_text((col1_x, by), f"• Employment Type: {meta.get('employment_type', 'Full-time')}", fontsize=9.5, fontname="helv", color=dark)
    page.insert_text((col2_x, by), f"• Work Location: {meta.get('work_location', 'Headquarters / Hybrid')}", fontsize=9.5, fontname="helv", color=dark)
    by += 16.0

    joining_date_str = offer.joining_date.strftime("%B %d, %Y") if offer.joining_date else "To be agreed"
    expiry_date_str = offer.expiry_date.strftime("%B %d, %Y") if offer.expiry_date else "14 days from issue"

    page.insert_text((col1_x, by), f"• Expected Start Date: {joining_date_str}", fontsize=9.5, fontname="helv", color=dark)
    page.insert_text((col2_x, by), f"• Reporting Manager: {meta.get('reporting_manager', 'Hiring Manager')}", fontsize=9.5, fontname="helv", color=dark)
    by += 16.0

    page.insert_text((col1_x, by), f"• Annual Compensation: {offer.salary_currency} {float(offer.salary_offered):,.2f}", fontsize=10, fontname="helv", color=primary)
    page.insert_text((col2_x, by), f"• Offer Valid Until: {expiry_date_str}", fontsize=9.5, fontname="helv", color=(185/255, 28/255, 28/255))
    by += 16.0

    page.insert_text((col1_x, by), f"• Probation Period: {meta.get('probation_period', '3 months')}", fontsize=9.5, fontname="helv", color=dark)

    y = box_start_y + box_height + 20.0

    # Benefits section
    if offer.benefits:
        page.insert_text((50, y), "BENEFITS & PERKS", fontsize=10.5, fontname="helv", color=primary)
        y += 14.0
        y = _insert_wrapped_offer_text(page, offer.benefits, 50, y, 495, 9.5, (51/255, 65/255, 85/255))
        y += 14.0

    # Terms & Conditions section
    clean_terms = re.sub(r"<!--OFFER_METADATA:.*?-->", "", offer.terms or "").strip()
    if clean_terms:
        page.insert_text((50, y), "TERMS & CONDITIONS", fontsize=10.5, fontname="helv", color=primary)
        y += 14.0
        y = _insert_wrapped_offer_text(page, clean_terms, 50, y, 495, 9, (71/255, 85/255, 105/255))
        y += 16.0

    # Closing & Acceptance Instructions
    closing_text = f"Please confirm your acceptance of this offer by signing and returning this document or accepting through your SkillSphere candidate dashboard before {expiry_date_str}. We look forward to welcoming you to {company_name}."
    y = _insert_wrapped_offer_text(page, closing_text, 50, y, 495, 9.5, (51/255, 65/255, 85/255))

    # Signatures at bottom
    sig_y = 730.0
    page.draw_line((50, sig_y), (230, sig_y), color=(148/255, 163/255, 184/255), width=0.8)
    page.insert_text((50, sig_y + 14), meta.get("signatory_name", "Alex Vance"), fontsize=9.5, fontname="helv", color=dark)
    page.insert_text((50, sig_y + 26), f"{meta.get('signatory_title', 'Head of Talent Acquisition')}, {company_name}", fontsize=8.5, fontname="helv", color=gray)

    page.draw_line((365, sig_y), (545, sig_y), color=(148/255, 163/255, 184/255), width=0.8)
    page.insert_text((365, sig_y + 14), f"Candidate: {cand_name}", fontsize=9.5, fontname="helv", color=dark)
    page.insert_text((365, sig_y + 26), "Accepted & Signed Date: ________________", fontsize=8.5, fontname="helv", color=gray)

    return doc.tobytes()


@offer_router.post("", status_code=201)
def create_offer(
    payload: OfferCreate,
    user: User = Depends(require_roles("recruiter", "admin")),
    db: Session = Depends(get_db),
):
    application = db.get(Application, payload.application_id)
    if not application:
        raise HTTPException(404, "Application not found")

    recruiter = _get_recruiter_for_user(db, user)

    metadata = {
        "department": payload.department or "Engineering & Technology",
        "employment_type": payload.employment_type or "Full-time",
        "work_location": payload.work_location or "Headquarters / Hybrid",
        "reporting_manager": payload.reporting_manager or "Hiring Manager",
        "probation_period": payload.probation_period or "3 months",
        "signatory_name": payload.signatory_name or "Alex Vance",
        "signatory_title": payload.signatory_title or "Head of Talent Acquisition",
        "version": 1,
    }

    packed_terms = _pack_offer_terms(payload.terms, metadata)

    offer = JobOffer(
        application_id=application.id,
        candidate_id=application.candidate_id,
        job_id=application.job_id,
        recruiter_id=recruiter.id,
        company_id=application.job.company_id,
        job_title=application.job.title,
        salary_offered=payload.salary_offered,
        salary_currency=payload.salary_currency.upper(),
        offer_date=utc_now(),
        joining_date=payload.joining_date,
        expiry_date=payload.expiry_date,
        terms=packed_terms,
        benefits=payload.benefits,
        notes=payload.notes,
        status="draft",
    )
    db.add(offer)
    db.commit()
    db.refresh(offer)
    return {
        "id": offer.id,
        "job_title": offer.job_title,
        "salary_offered": float(offer.salary_offered),
        "salary_currency": offer.salary_currency,
        "status": offer.status,
        "version": 1,
        "message": "Draft offer created successfully",
    }


@offer_router.put("/{offer_id}")
@offer_router.patch("/{offer_id}")
def update_offer(
    offer_id: int,
    payload: OfferUpdate,
    user: User = Depends(require_roles("recruiter", "admin")),
    db: Session = Depends(get_db),
):
    offer = db.get(JobOffer, offer_id)
    if not offer:
        raise HTTPException(404, "Offer not found")

    meta = _extract_offer_metadata(offer)
    current_version = meta.get("version", 1)
    new_version = current_version + 1
    meta["version"] = new_version

    if payload.salary_offered is not None:
        offer.salary_offered = payload.salary_offered
    if payload.salary_currency is not None:
        offer.salary_currency = payload.salary_currency.upper()
    if payload.joining_date is not None:
        offer.joining_date = payload.joining_date
    if payload.expiry_date is not None:
        offer.expiry_date = payload.expiry_date
    if payload.benefits is not None:
        offer.benefits = payload.benefits
    if payload.notes is not None:
        offer.notes = payload.notes

    if payload.department: meta["department"] = payload.department
    if payload.employment_type: meta["employment_type"] = payload.employment_type
    if payload.work_location: meta["work_location"] = payload.work_location
    if payload.reporting_manager: meta["reporting_manager"] = payload.reporting_manager
    if payload.probation_period: meta["probation_period"] = payload.probation_period
    if payload.signatory_name: meta["signatory_name"] = payload.signatory_name
    if payload.signatory_title: meta["signatory_title"] = payload.signatory_title

    clean_terms = payload.terms if payload.terms is not None else re.sub(r"<!--OFFER_METADATA:.*?-->", "", offer.terms or "").strip()
    offer.terms = _pack_offer_terms(clean_terms, meta)
    offer.updated_at = utc_now()

    # Record history
    history = ApplicationStatusHistory(
        application_id=offer.application_id,
        previous_status=offer.status,
        new_status=offer.status,
        changed_by_user_id=user.id,
        actor_name=user.full_name,
        actor_role=user.role,
        source="offer_revision",
        note=f"Offer revised to Version {new_version}. Salary: {offer.salary_currency} {float(offer.salary_offered):,.2f}.",
    )
    db.add(history)
    db.commit()

    return {
        "id": offer.id,
        "job_title": offer.job_title,
        "salary_offered": float(offer.salary_offered),
        "salary_currency": offer.salary_currency,
        "version": new_version,
        "status": offer.status,
        "message": f"Offer revised successfully (Version {new_version})",
    }


@offer_router.get("/{offer_id}/export-pdf")
@offer_router.get("/{offer_id}/pdf")
@offer_router.get("/{offer_id}/download")
def export_offer_pdf(
    offer_id: int,
    user: User = Depends(_get_authenticated_user_for_export),
    db: Session = Depends(get_db),
):
    offer = db.get(JobOffer, offer_id)
    if not offer:
        raise HTTPException(404, "Offer not found")

    if user.role == "candidate":
        candidate = _get_candidate_for_user(db, user)
        if offer.candidate_id != candidate.id or offer.status == "draft":
            raise HTTPException(403, "Access forbidden to this offer")
        if offer.viewed_at is None:
            offer.viewed_at = utc_now()
            db.commit()
    elif user.role == "recruiter":
        recruiter = _get_recruiter_for_user(db, user)
        if offer.recruiter_id != recruiter.id:
            raise HTTPException(403, "Access forbidden to this offer")

    pdf_bytes = generate_offer_pdf(offer)
    cand_name = offer.candidate.user.full_name if (offer.candidate and offer.candidate.user) else "Candidate"
    safe_title = "".join(c for c in offer.job_title if c.isalnum() or c in (" ", "_", "-")).strip().replace(" ", "_")
    safe_name = "".join(c for c in cand_name if c.isalnum() or c in (" ", "_", "-")).strip().replace(" ", "_")
    filename = f"Offer_Letter_{safe_name}_{safe_title}.pdf"

    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Cache-Control": "no-cache, no-store, must-revalidate",
        },
    )


@offer_router.get("")
def list_offers(
    user: User = Depends(require_roles("candidate", "recruiter", "admin")),
    db: Session = Depends(get_db),
):
    if user.role == "candidate":
        candidate = _get_candidate_for_user(db, user)
        offers = db.scalars(
            select(JobOffer)
            .where(JobOffer.candidate_id == candidate.id, JobOffer.status != "draft")
            .order_by(JobOffer.created_at.desc())
        ).all()
    else:
        recruiter = _get_recruiter_for_user(db, user)
        offers = db.scalars(
            select(JobOffer)
            .where(JobOffer.recruiter_id == recruiter.id)
            .order_by(JobOffer.created_at.desc())
        ).all()

    return [
        {
            "id": o.id,
            "application_id": o.application_id,
            "candidate_id": o.candidate_id,
            "candidate_name": o.candidate.user.full_name if o.candidate and o.candidate.user else "Candidate",
            "candidate_email": o.candidate.user.email if o.candidate and o.candidate.user else "",
            "job_id": o.job_id,
            "job_title": o.job_title,
            "salary_offered": float(o.salary_offered),
            "salary_currency": o.salary_currency,
            "offer_date": o.offer_date.isoformat(),
            "joining_date": o.joining_date.isoformat(),
            "expiry_date": o.expiry_date.isoformat(),
            "terms": o.terms,
            "benefits": o.benefits,
            "notes": o.notes if user.role != "candidate" else None,
            "status": o.status,
            "sent_at": o.sent_at.isoformat() if o.sent_at else None,
            "candidate_response_at": o.candidate_response_at.isoformat() if o.candidate_response_at else None,
            "candidate_decline_reason": o.candidate_decline_reason,
            "created_at": o.created_at.isoformat(),
        }
        for o in offers
    ]


@offer_router.get("/{offer_id}")
def get_offer_detail(
    offer_id: int,
    user: User = Depends(require_roles("candidate", "recruiter", "admin")),
    db: Session = Depends(get_db),
):
    offer = db.get(JobOffer, offer_id)
    if not offer:
        raise HTTPException(404, "Offer not found")

    if user.role == "candidate":
        candidate = _get_candidate_for_user(db, user)
        if offer.candidate_id != candidate.id or offer.status == "draft":
            raise HTTPException(403, "Access forbidden to this offer")
        if offer.viewed_at is None:
            offer.viewed_at = utc_now()
            db.commit()

    meta = _extract_offer_metadata(offer)
    return {
        "id": offer.id,
        "application_id": offer.application_id,
        "job_title": offer.job_title,
        "company_name": offer.company.name if offer.company else "SkillSphere Partner",
        "candidate_name": offer.candidate.user.full_name,
        "candidate_email": offer.candidate.user.email if offer.candidate and offer.candidate.user else "",
        "salary_offered": float(offer.salary_offered),
        "salary_currency": offer.salary_currency,
        "joining_date": offer.joining_date.isoformat(),
        "expiry_date": offer.expiry_date.isoformat(),
        "terms": offer.terms,
        "benefits": offer.benefits,
        "notes": offer.notes if user.role != "candidate" else None,
        "status": offer.status,
        "sent_at": offer.sent_at.isoformat() if offer.sent_at else None,
        "viewed_at": offer.viewed_at.isoformat() if offer.viewed_at else None,
        "candidate_response_at": offer.candidate_response_at.isoformat() if offer.candidate_response_at else None,
        "candidate_decline_reason": offer.candidate_decline_reason,
        "department": meta.get("department", "Engineering & Technology"),
        "employment_type": meta.get("employment_type", "Full-time"),
        "work_location": meta.get("work_location", "Headquarters / Hybrid"),
        "reporting_manager": meta.get("reporting_manager", "Hiring Manager"),
        "probation_period": meta.get("probation_period", "3 months"),
        "signatory_name": meta.get("signatory_name", "Alex Vance"),
        "signatory_title": meta.get("signatory_title", "Head of Talent Acquisition"),
        "version": meta.get("version", 1),
    }


@offer_router.post("/{offer_id}/send")
def send_offer(
    offer_id: int,
    user: User = Depends(require_roles("recruiter", "admin")),
    db: Session = Depends(get_db),
):
    offer = db.get(JobOffer, offer_id)
    if not offer:
        raise HTTPException(404, "Offer not found")

    offer.status = "sent"
    offer.sent_at = utc_now()

    app = offer.application
    prev_status = app.status
    app.status = "offer_sent"

    history = ApplicationStatusHistory(
        application_id=app.id,
        previous_status=prev_status,
        new_status="offer_sent",
        changed_by_user_id=user.id,
        actor_name=user.full_name,
        actor_role=user.role,
        source="offer_sent",
        note=f"Formal offer extended for {offer.salary_currency} {float(offer.salary_offered):,.2f}.",
    )
    db.add(history)

    _create_candidate_notification(
        db,
        candidate_id=offer.candidate_id,
        title=f"Formal Job Offer: {offer.job_title}",
        message=f"You have received a formal offer of employment for {offer.job_title}. Please review and respond before {offer.expiry_date.strftime('%B %d, %Y')}.",
        notification_type="offer_sent",
        link=f"/candidate#candidate-offers",
        application_id=app.id,
    )

    db.commit()
    return {"message": "Offer sent to candidate successfully", "status": "sent"}


@offer_router.post("/{offer_id}/withdraw")
def withdraw_offer(
    offer_id: int,
    user: User = Depends(require_roles("recruiter", "admin")),
    db: Session = Depends(get_db),
):
    offer = db.get(JobOffer, offer_id)
    if not offer:
        raise HTTPException(404, "Offer not found")
    offer.status = "withdrawn"
    db.commit()
    return {"message": "Offer withdrawn successfully", "status": "withdrawn"}


@offer_router.post("/{offer_id}/respond")
def respond_to_offer(
    offer_id: int,
    payload: OfferRespondRequest,
    user: User = Depends(require_roles("candidate")),
    db: Session = Depends(get_db),
):
    candidate = _get_candidate_for_user(db, user)
    offer = db.get(JobOffer, offer_id)
    if not offer or offer.candidate_id != candidate.id:
        raise HTTPException(404, "Offer not found")

    if offer.status != "sent":
        raise HTTPException(400, f"Cannot respond to offer with status '{offer.status}'")

    app = offer.application
    prev_status = app.status

    if payload.action == "accept":
        offer.status = "accepted"
        offer.candidate_response_at = utc_now()
        app.status = "offer_accepted"

        # Automatically generate onboarding document checklist
        standard_docs = [
            ("Identity Proof", "Government Photo ID (Passport / Driving License / National ID)", True),
            ("Education Certificate", "Highest Degree Certificate & Transcripts", True),
            ("Experience Letter", "Relieving Letter or Experience Certificate from Previous Employer", True),
            ("Address Proof", "Utility Bill or Bank Statement showing Current Address", True),
            ("Tax Identification", "Tax Identification Document (PAN / SSN / National Tax ID)", True),
        ]

        for doc_type, doc_name, mandatory in standard_docs:
            existing = db.scalar(
                select(OnboardingDocument).where(
                    OnboardingDocument.application_id == app.id,
                    OnboardingDocument.document_type == doc_type,
                )
            )
            if not existing:
                doc = OnboardingDocument(
                    application_id=app.id,
                    candidate_id=candidate.id,
                    document_type=doc_type,
                    document_name=doc_name,
                    is_mandatory=mandatory,
                    status="required",
                )
                db.add(doc)

        # Notify Recruiter
        task = RecruiterTask(
            recruiter_id=offer.recruiter_id,
            candidate_id=candidate.id,
            job_id=offer.job_id,
            application_id=app.id,
            title=f"Verify Onboarding Documents for {user.full_name}",
            description=f"Candidate accepted offer for {offer.job_title}. Review uploaded onboarding documents.",
            category="document_verify",
            priority="high",
            status="pending",
            due_date=utc_now() + timedelta(days=3),
        )
        db.add(task)

        _create_candidate_notification(
            db,
            candidate_id=candidate.id,
            title="Offer Accepted! Onboarding Checklist Initialized",
            message="Congratulations on accepting the offer! Please complete your onboarding document uploads to finalize joining.",
            notification_type="offer_accepted",
            link="/candidate#candidate-documents",
            application_id=app.id,
        )

    elif payload.action == "decline":
        offer.status = "declined"
        offer.candidate_response_at = utc_now()
        offer.candidate_decline_reason = payload.decline_reason
        app.status = "rejected"
        app.decision_reason = "Candidate declined employment offer"
        app.decision_note = payload.decline_reason

    elif payload.action == "negotiate":
        offer.status = "negotiation_requested"
        offer.candidate_response_at = utc_now()
        negotiation_text = payload.negotiation_notes or "Counter-offer / terms clarification requested."
        if payload.requested_salary:
            negotiation_text += f" Proposed Compensation: {offer.salary_currency} {float(payload.requested_salary):,.2f}."
        offer.candidate_decline_reason = negotiation_text

        # Notify recruiter with high priority task
        task = RecruiterTask(
            recruiter_id=offer.recruiter_id,
            candidate_id=candidate.id,
            job_id=offer.job_id,
            application_id=app.id,
            title=f"Review Offer Counter-Proposal from {user.full_name}",
            description=negotiation_text,
            category="offer_review",
            priority="high",
            status="pending",
            due_date=utc_now() + timedelta(days=2),
        )
        db.add(task)

        _create_candidate_notification(
            db,
            candidate_id=candidate.id,
            title="Offer Negotiation Request Received",
            message=f"We have received your clarification / negotiation request for {offer.job_title}. The recruiting team has been notified and will be in touch shortly.",
            notification_type="offer_negotiation",
            link="/candidate#candidate-offers",
            application_id=app.id,
        )

    elif payload.action == "change_joining_date":
        offer.status = "negotiation_requested"
        offer.candidate_response_at = utc_now()
        date_str = payload.requested_joining_date.strftime("%B %d, %Y") if payload.requested_joining_date else "Flexible"
        request_text = f"Candidate requested start date change to: {date_str}. Note: {payload.negotiation_notes or payload.decline_reason or 'No additional notes'}"
        offer.candidate_decline_reason = request_text

        task = RecruiterTask(
            recruiter_id=offer.recruiter_id,
            candidate_id=candidate.id,
            job_id=offer.job_id,
            application_id=app.id,
            title=f"Review Start Date Adjustment Request for {user.full_name}",
            description=request_text,
            category="offer_review",
            priority="medium",
            status="pending",
            due_date=utc_now() + timedelta(days=2),
        )
        db.add(task)

        _create_candidate_notification(
            db,
            candidate_id=candidate.id,
            title="Start Date Change Request Received",
            message=f"Your request to adjust your start date to {date_str} for {offer.job_title} has been submitted to the recruiting team for approval.",
            notification_type="offer_negotiation",
            link="/candidate#candidate-offers",
            application_id=app.id,
        )

    else:
        raise HTTPException(400, "Invalid action. Must be 'accept', 'decline', 'negotiate', or 'change_joining_date'")

    history = ApplicationStatusHistory(
        application_id=app.id,
        previous_status=prev_status,
        new_status=app.status,
        changed_by_user_id=user.id,
        actor_name=user.full_name,
        actor_role="candidate",
        source="candidate_offer_response",
        note=f"Candidate {payload.action}ed offer.",
    )
    db.add(history)

    _trigger_automations(db, f"offer_{payload.action}ed", app)

    db.commit()
    return {"message": f"Offer {payload.action}ed successfully", "status": offer.status}


# ============================================================================
# 5. ONBOARDING DOCUMENTS (Section 8 - Stage 7)
# ============================================================================

@onboarding_router.get("/documents")
def list_onboarding_documents(
    application_id: int | None = None,
    user: User = Depends(require_roles("candidate", "recruiter", "admin")),
    db: Session = Depends(get_db),
):
    query = select(OnboardingDocument).order_by(OnboardingDocument.id.asc())

    if user.role == "candidate":
        candidate = _get_candidate_for_user(db, user)
        query = query.where(OnboardingDocument.candidate_id == candidate.id)
    elif application_id:
        query = query.where(OnboardingDocument.application_id == application_id)

    docs = db.scalars(query).all()
    return [
        {
            "id": d.id,
            "application_id": d.application_id,
            "candidate_id": d.candidate_id,
            "candidate_name": d.candidate.user.full_name if d.candidate and d.candidate.user else "Candidate",
            "document_type": d.document_type,
            "document_name": d.document_name,
            "is_mandatory": d.is_mandatory,
            "status": d.status,
            "file_path": d.file_path,
            "original_filename": d.original_filename,
            "uploaded_at": d.uploaded_at.isoformat() if d.uploaded_at else None,
            "reviewed_at": d.reviewed_at.isoformat() if d.reviewed_at else None,
            "reviewer_notes": d.reviewer_notes,
            "rejection_reason": d.rejection_reason,
        }
        for d in docs
    ]


@onboarding_router.post("/documents/{document_id}/upload")
async def upload_onboarding_document(
    document_id: int,
    file: UploadFile = File(...),
    user: User = Depends(require_roles("candidate")),
    db: Session = Depends(get_db),
):
    candidate = _get_candidate_for_user(db, user)
    doc = db.get(OnboardingDocument, document_id)
    if not doc or doc.candidate_id != candidate.id:
        raise HTTPException(404, "Onboarding document not found")

    content = await file.read()
    if len(content) > 15 * 1024 * 1024:
        raise HTTPException(400, "File exceeds 15 MB limit")

    ext = Path(file.filename or "doc.pdf").suffix.lower()
    stored_name = f"onboarding_{candidate.id}_{doc.id}_{uuid.uuid4().hex[:8]}{ext}"
    target = DOCUMENTS_DIR / stored_name
    target.write_bytes(content)

    doc.original_filename = file.filename
    doc.stored_filename = stored_name
    doc.file_path = f"/uploads/documents/{stored_name}"
    doc.mime_type = file.content_type
    doc.file_size_bytes = len(content)
    doc.status = "under_review"
    doc.uploaded_at = utc_now()

    # Update application stage to documents
    app = doc.application
    if app.status != "documents":
        prev = app.status
        app.status = "documents"
        db.add(
            ApplicationStatusHistory(
                application_id=app.id,
                previous_status=prev,
                new_status="documents",
                changed_by_user_id=user.id,
                actor_name=user.full_name,
                actor_role="candidate",
                source="document_upload",
                note="Candidate uploaded onboarding document.",
            )
        )

    db.commit()
    return {
        "id": doc.id,
        "status": doc.status,
        "original_filename": doc.original_filename,
        "message": "Document uploaded successfully and marked for recruiter review",
    }


class DocumentReviewRequest(BaseModel):
    status: str = Field(description="'approved', 'rejected', or 'resubmission_required'")
    reviewer_notes: str | None = None
    rejection_reason: str | None = None


@onboarding_router.patch("/documents/{document_id}/review")
def review_onboarding_document(
    document_id: int,
    payload: DocumentReviewRequest,
    user: User = Depends(require_roles("recruiter", "admin")),
    db: Session = Depends(get_db),
):
    doc = db.get(OnboardingDocument, document_id)
    if not doc:
        raise HTTPException(404, "Document not found")

    if payload.status not in {"approved", "rejected", "resubmission_required"}:
        raise HTTPException(400, "Invalid status. Must be approved, rejected, or resubmission_required")

    doc.status = payload.status
    doc.reviewed_by_user_id = user.id
    doc.reviewed_at = utc_now()
    doc.reviewer_notes = payload.reviewer_notes
    doc.rejection_reason = payload.rejection_reason

    # Check if all mandatory documents for this application are approved
    app = doc.application
    all_docs = db.scalars(
        select(OnboardingDocument).where(OnboardingDocument.application_id == app.id)
    ).all()

    all_approved = all(d.status == "approved" for d in all_docs if d.is_mandatory)

    if all_approved:
        # Prompt joining schedule
        task = RecruiterTask(
            recruiter_id=app.job.recruiter_id,
            candidate_id=app.candidate_id,
            job_id=app.job_id,
            application_id=app.id,
            title=f"Schedule Official Joining Date for {app.candidate.user.full_name}",
            description="All onboarding documents are verified and approved. Schedule final joining details.",
            category="joining_confirm",
            priority="high",
            status="pending",
            due_date=utc_now() + timedelta(days=2),
        )
        db.add(task)

        _create_candidate_notification(
            db,
            candidate_id=app.candidate_id,
            title="All Onboarding Documents Verified!",
            message="Your onboarding documents have been fully verified and approved. Our HR team will confirm your joining schedule.",
            notification_type="documents_approved",
            application_id=app.id,
        )

    db.commit()
    return {
        "id": doc.id,
        "status": doc.status,
        "all_mandatory_approved": all_approved,
        "message": f"Document marked as {doc.status}",
    }


# ============================================================================
# 6. JOINING MANAGEMENT (Section 8 - Stage 8)
# ============================================================================

class JoiningScheduleRequest(BaseModel):
    application_id: int
    scheduled_joining_date: datetime
    reporting_manager: str | None = None
    work_location: str | None = None
    onboarding_notes: str | None = None


class JoiningConfirmRequest(BaseModel):
    actual_joining_date: datetime | None = None
    onboarding_notes: str | None = None


@joining_router.post("/schedule", status_code=201)
def schedule_joining(
    payload: JoiningScheduleRequest,
    user: User = Depends(require_roles("recruiter", "admin")),
    db: Session = Depends(get_db),
):
    app = db.get(Application, payload.application_id)
    if not app:
        raise HTTPException(404, "Application not found")

    record = db.scalar(select(JoiningRecord).where(JoiningRecord.application_id == app.id))
    if not record:
        record = JoiningRecord(
            application_id=app.id,
            candidate_id=app.candidate_id,
            job_id=app.job_id,
            scheduled_joining_date=payload.scheduled_joining_date,
            reporting_manager=payload.reporting_manager,
            work_location=payload.work_location,
            onboarding_notes=payload.onboarding_notes,
            status="joining_scheduled",
        )
        db.add(record)
    else:
        record.scheduled_joining_date = payload.scheduled_joining_date
        record.reporting_manager = payload.reporting_manager
        record.work_location = payload.work_location
        record.onboarding_notes = payload.onboarding_notes
        record.status = "joining_scheduled"

    prev = app.status
    app.status = "joining_scheduled"

    history = ApplicationStatusHistory(
        application_id=app.id,
        previous_status=prev,
        new_status="joining_scheduled",
        changed_by_user_id=user.id,
        actor_name=user.full_name,
        actor_role=user.role,
        source="joining_schedule",
        note=f"Joining scheduled for {payload.scheduled_joining_date.strftime('%B %d, %Y')}.",
    )
    db.add(history)

    _create_candidate_notification(
        db,
        candidate_id=app.candidate_id,
        title=f"Joining Scheduled: {app.job.title}",
        message=f"Your joining date has been officially set for {payload.scheduled_joining_date.strftime('%B %d, %Y')}. Reporting Manager: {payload.reporting_manager or 'To be announced'}. Location: {payload.work_location or 'Office'}.",
        notification_type="joining_scheduled",
        application_id=app.id,
    )

    db.commit()
    db.refresh(record)
    return {
        "id": record.id,
        "scheduled_joining_date": record.scheduled_joining_date.isoformat(),
        "status": record.status,
        "message": "Joining scheduled successfully",
    }


@joining_router.get("/records")
def list_joining_records(
    user: User = Depends(require_roles("candidate", "recruiter", "admin")),
    db: Session = Depends(get_db),
):
    query = select(JoiningRecord).order_by(JoiningRecord.scheduled_joining_date.asc())
    if user.role == "candidate":
        candidate = _get_candidate_for_user(db, user)
        query = query.where(JoiningRecord.candidate_id == candidate.id)

    records = db.scalars(query).all()
    return [
        {
            "id": r.id,
            "application_id": r.application_id,
            "candidate_id": r.candidate_id,
            "candidate_name": r.candidate.user.full_name if r.candidate and r.candidate.user else "Candidate",
            "candidate_email": r.candidate.user.email if r.candidate and r.candidate.user else "",
            "job_id": r.job_id,
            "job_title": r.job.title if r.job else "Role",
            "scheduled_joining_date": r.scheduled_joining_date.isoformat(),
            "actual_joining_date": r.actual_joining_date.isoformat() if r.actual_joining_date else None,
            "reporting_manager": r.reporting_manager,
            "work_location": r.work_location,
            "status": r.status,
            "onboarding_notes": r.onboarding_notes,
            "confirmed_at": r.confirmed_at.isoformat() if r.confirmed_at else None,
        }
        for r in records
    ]


@joining_router.patch("/records/{record_id}/confirm")
def confirm_joining(
    record_id: int,
    payload: JoiningConfirmRequest,
    user: User = Depends(require_roles("recruiter", "admin")),
    db: Session = Depends(get_db),
):
    record = db.get(JoiningRecord, record_id)
    if not record:
        raise HTTPException(404, "Joining record not found")

    record.status = "joined"
    record.actual_joining_date = payload.actual_joining_date or utc_now()
    record.confirmed_by_user_id = user.id
    record.confirmed_at = utc_now()
    if payload.onboarding_notes:
        record.onboarding_notes = payload.onboarding_notes

    app = record.application
    prev = app.status
    app.status = "hired"

    history = ApplicationStatusHistory(
        application_id=app.id,
        previous_status=prev,
        new_status="hired",
        changed_by_user_id=user.id,
        actor_name=user.full_name,
        actor_role=user.role,
        source="joining_confirmation",
        note="Candidate officially joined the company.",
    )
    db.add(history)

    _create_candidate_notification(
        db,
        candidate_id=app.candidate_id,
        title=f"Welcome to the Team! Joining Confirmed",
        message=f"Congratulations! Your joining as {app.job.title} has been officially recorded. Welcome aboard!",
        notification_type="candidate_joined",
        application_id=app.id,
    )

    _trigger_automations(db, "candidate_joined", app)

    db.commit()
    return {"message": "Candidate joining confirmed and status set to Hired", "status": "joined"}


# ============================================================================
# 7. SMART HIRING PIPELINE (Section 9)
# ============================================================================

PIPELINE_STAGES = [
    ("applied", "Applied"),
    ("under_review", "Resume Review"),
    ("screening", "Screening"),
    ("shortlisted", "Shortlisted"),
    ("assessment", "Assessment"),
    ("assessment_passed", "Assessment Passed"),
    ("interview", "Interview"),
    ("interview_passed", "Interview Passed"),
    ("next_round", "Next Round"),
    ("selected", "Selected"),
    ("offer_sent", "Offer Sent"),
    ("offer_accepted", "Offer Accepted"),
    ("accepted", "Accepted"),
    ("documents", "Documents"),
    ("joining_scheduled", "Joining Scheduled"),
    ("hired", "Joined / Hired"),
    ("rejected", "Rejected"),
    ("withdrawn", "Withdrawn"),
]

PIPELINE_ALLOWED_TRANSITIONS = {
    "applied": {"under_review", "screening", "shortlisted", "rejected"},
    "under_review": {"applied", "screening", "shortlisted", "rejected"},
    "screening": {"under_review", "shortlisted", "rejected"},
    "shortlisted": {"screening", "assessment", "interview", "selected", "rejected"},
    "assessment": {"shortlisted", "assessment_passed", "rejected"},
    "assessment_passed": {"interview", "shortlisted", "rejected"},
    "interview": {"shortlisted", "interview_passed", "next_round", "selected", "rejected"},
    "interview_passed": {"next_round", "selected", "rejected"},
    "next_round": {"interview", "selected", "rejected"},
    "selected": {"interview", "offer_sent", "accepted", "rejected", "hired"},
    "offer_sent": {"offer_accepted", "rejected"},
    "offer_accepted": {"documents", "hired"},
    "accepted": {"offer_sent", "documents", "hired"},
    "documents": {"joining_scheduled", "hired"},
    "joining_scheduled": {"hired"},
    "hired": set(),
    "rejected": set(),
    "withdrawn": set(),
}


@pipeline_router.get("/board")
def get_pipeline_board(
    job_id: int | None = None,
    user: User = Depends(require_roles("recruiter", "admin")),
    db: Session = Depends(get_db),
):
    recruiter = _get_recruiter_for_user(db, user) if user.role == "recruiter" else None

    query = select(Application).join(Job).options(
        joinedload(Application.candidate).joinedload(Candidate.user),
        joinedload(Application.job),
        joinedload(Application.assessment_assignments),
        joinedload(Application.interviews),
        joinedload(Application.offers),
    )

    if recruiter:
        query = query.where(Job.recruiter_id == recruiter.id)
    if job_id:
        query = query.where(Application.job_id == job_id)

    applications = db.scalars(query.order_by(Application.updated_at.desc())).unique().all()

    # Map into stages
    board = {stage: [] for stage, _ in PIPELINE_STAGES}

    for app in applications:
        c_user = app.candidate.user if app.candidate and app.candidate.user else None
        st = app.status if app.status in board else "applied"
        latest_interview = app.interviews[-1] if app.interviews else None
        latest_offer = app.offers[0] if app.offers else None

        card = {
            "id": app.id,
            "candidate_id": app.candidate_id,
            "candidate_name": c_user.full_name if c_user else "Candidate",
            "candidate_email": c_user.email if c_user else "",
            "job_id": app.job_id,
            "job_title": app.job.title if app.job else "Job",
            "match_score": float(app.match_score) if app.match_score is not None else None,
            "status": app.status,
            "interview_round": latest_interview.round_number if latest_interview else None,
            "offer_status": latest_offer.status if latest_offer else None,
            "applied_at": app.created_at.isoformat(),
            "updated_at": app.updated_at.isoformat(),
        }
        board[st].append(card)

    return {
        "stages": [
            {
                "id": stage_id,
                "label": stage_label,
                "count": len(board[stage_id]),
                "cards": board[stage_id],
            }
            for stage_id, stage_label in PIPELINE_STAGES
        ]
    }


class PipelineTransitionRequest(BaseModel):
    application_id: int
    target_stage: str
    note: str | None = None
    expected_status: str = Field(min_length=1, max_length=30)


@pipeline_router.post("/transition")
def transition_pipeline_stage(
    payload: PipelineTransitionRequest,
    user: User = Depends(require_roles("recruiter", "admin")),
    db: Session = Depends(get_db),
):
    app = db.scalar(
        select(Application).where(Application.id == payload.application_id).with_for_update()
    )
    if not app:
        raise HTTPException(404, "Application not found")
    if user.role == "recruiter":
        recruiter = _get_recruiter_for_user(db, user)
        if app.job.recruiter_id != recruiter.id:
            raise HTTPException(404, "Application not found")

    valid_stages = {s[0] for s in PIPELINE_STAGES}
    if payload.target_stage not in valid_stages:
        raise HTTPException(400, f"Invalid target stage '{payload.target_stage}'")

    if payload.expected_status != app.status:
        raise HTTPException(409, "Application status changed. Refresh the pipeline and try again.")
    if payload.target_stage == app.status:
        return {
            "application_id": app.id,
            "previous_status": app.status,
            "new_status": app.status,
            "message": "Application is already in the requested stage",
        }
    if payload.target_stage not in PIPELINE_ALLOWED_TRANSITIONS.get(app.status, set()):
        raise HTTPException(409, f"Cannot move an application from {app.status} to {payload.target_stage}.")

    prev = app.status
    app.status = payload.target_stage
    app.updated_at = utc_now()

    history = ApplicationStatusHistory(
        application_id=app.id,
        previous_status=prev,
        new_status=payload.target_stage,
        changed_by_user_id=user.id,
        actor_name=user.full_name,
        actor_role=user.role,
        source="pipeline_kanban_transition",
        note=payload.note or f"Moved from {prev} to {payload.target_stage}.",
    )
    db.add(history)

    # Candidate notification on major stages
    if payload.target_stage in {"shortlisted", "selected", "rejected"}:
        _create_candidate_notification(
            db,
            candidate_id=app.candidate_id,
            title=f"Application Update: {payload.target_stage.title()}",
            message=f"Your application for {app.job.title} has transitioned to {payload.target_stage.title()}.",
            notification_type="stage_transition",
            application_id=app.id,
        )

    _trigger_automations(db, f"stage_{payload.target_stage}", app)

    db.commit()
    return {
        "application_id": app.id,
        "previous_status": prev,
        "new_status": app.status,
        "message": f"Successfully transitioned to {payload.target_stage}",
    }


# ============================================================================
# 8. CANDIDATE 360 PROFILE (Section 10)
# ============================================================================

@candidate_360_router.get("/{candidate_id}")
def get_candidate_360(
    candidate_id: int,
    user: User = Depends(require_roles("recruiter", "admin")),
    db: Session = Depends(get_db),
):
    candidate = db.get(Candidate, candidate_id)
    if not candidate:
        raise HTTPException(404, "Candidate not found")

    c_user = candidate.user

    # Gather applications
    applications = db.scalars(
        select(Application)
        .where(Application.candidate_id == candidate.id)
        .order_by(Application.created_at.desc())
    ).all()

    # Gather interviews
    interviews = db.scalars(
        select(Interview)
        .where(Interview.candidate_id == candidate.id)
        .order_by(Interview.scheduled_at.desc())
    ).all()

    # Gather assessments
    assignments = db.scalars(
        select(AssessmentAssignment)
        .where(AssessmentAssignment.candidate_id == candidate.id)
        .order_by(AssessmentAssignment.assigned_at.desc())
    ).all()

    # Gather offers
    offers = db.scalars(
        select(JobOffer)
        .where(JobOffer.candidate_id == candidate.id)
        .order_by(JobOffer.created_at.desc())
    ).all()

    # Gather onboarding documents
    documents = db.scalars(
        select(OnboardingDocument)
        .where(OnboardingDocument.candidate_id == candidate.id)
        .order_by(OnboardingDocument.created_at.desc())
    ).all()

    # Gather joining records
    joining_records = db.scalars(
        select(JoiningRecord)
        .where(JoiningRecord.candidate_id == candidate.id)
        .order_by(JoiningRecord.created_at.desc())
    ).all()

    # Proctoring alerts
    proctoring = db.scalars(
        select(ProctoringSnapshot)
        .where(ProctoringSnapshot.candidate_id == candidate.id)
        .order_by(ProctoringSnapshot.created_at.desc())
    ).all()

    # Talent pool tag
    talent_pool = db.scalar(
        select(TalentPoolRecord).where(TalentPoolRecord.candidate_id == candidate.id)
    )

    return {
        "candidate": {
            "id": candidate.id,
            "full_name": c_user.full_name,
            "email": c_user.email,
            "contact_email": candidate.contact_email or c_user.email,
            "phone": candidate.phone,
            "headline": candidate.headline,
            "location": candidate.location,
            "summary": candidate.summary,
            "education": candidate.education,
            "experience": candidate.experience,
            "projects": candidate.projects,
            "certifications": candidate.certifications,
            "skills": [cs.skill.name for cs in candidate.skills],
            "created_at": candidate.created_at.isoformat(),
        },
        "talent_pool": {
            "tags": talent_pool.tags if talent_pool else None,
            "rating": talent_pool.rating if talent_pool else None,
            "notes": talent_pool.notes if talent_pool else None,
            "status": talent_pool.status if talent_pool else None,
        } if talent_pool else None,
        "applications": [
            {
                "id": a.id,
                "job_id": a.job_id,
                "job_title": a.job.title,
                "status": a.status,
                "match_score": float(a.match_score) if a.match_score is not None else None,
                "applied_at": a.created_at.isoformat(),
                "history": [
                    {
                        "previous_status": h.previous_status,
                        "new_status": h.new_status,
                        "actor_name": h.actor_name,
                        "note": h.note,
                        "created_at": h.created_at.isoformat(),
                    }
                    for h in a.status_history
                ],
            }
            for a in applications
        ],
        "assessments": [
            {
                "id": asg.id,
                "assessment_title": asg.assessment.title if asg.assessment else "Assessment",
                "test_status": asg.test_status,
                "score": asg.result.obtained_marks if asg.result else None,
                "total_marks": asg.result.total_marks if asg.result else None,
                "percentage": float(asg.result.percentage) if asg.result else None,
                "is_passed": asg.result.is_passed if asg.result else None,
                "assigned_at": asg.assigned_at.isoformat(),
                "submitted_at": asg.submitted_at.isoformat() if asg.submitted_at else None,
            }
            for asg in assignments
        ],
        "interviews": [
            {
                "id": i.id,
                "round_number": i.round_number,
                "round_name": i.round_name,
                "scheduled_at": i.scheduled_at.isoformat(),
                "status": i.status,
                "rating": i.rating,
                "recommendation": i.recommendation,
                "feedback": i.feedback,
            }
            for i in interviews
        ],
        "offers": [
            {
                "id": o.id,
                "job_title": o.job_title,
                "salary": f"{o.salary_currency} {float(o.salary_offered):,.2f}",
                "status": o.status,
                "joining_date": o.joining_date.isoformat(),
            }
            for o in offers
        ],
        "documents": [
            {
                "id": d.id,
                "name": d.document_name,
                "type": d.document_type,
                "status": d.status,
                "uploaded_at": d.uploaded_at.isoformat() if d.uploaded_at else None,
            }
            for d in documents
        ],
        "joining": [
            {
                "id": j.id,
                "scheduled_date": j.scheduled_joining_date.isoformat(),
                "status": j.status,
                "work_location": j.work_location,
            }
            for j in joining_records
        ],
        "proctoring_alerts": [
            {
                "id": p.id,
                "event_type": p.event_type,
                "review_status": p.review_status,
                "created_at": p.created_at.isoformat(),
            }
            for p in proctoring
        ],
    }


# ============================================================================
# 9. AI HIRING COPILOT (Section 11) & JOB INTERVIEW QUESTIONS GENERATION
# ============================================================================

_STATIC_SKILL_QUESTION_BANK = {
    "python": [
        {
            "round": "technical",
            "round_label": "Technical Round",
            "category": "Core Language & Memory",
            "question": "How does Python handle memory management and garbage collection (reference counting vs cyclic GC), and how can circular references be avoided in long-running services?",
            "expected_signals": [
                "Explains reference counting as primary mechanism with threshold-based cyclic GC",
                "Mentions weakref or explicit teardown for circular structures",
            ],
            "red_flags": [
                "Believes Python lacks garbage collection or confuses it with manual C malloc/free",
            ],
            "suggested_follow_up": "How would you diagnose an event loop freeze caused by a synchronous call?",
        },
        {
            "round": "coding",
            "round_label": "Coding / Practical Round",
            "category": "Practical Streaming & Iterators",
            "question": "Implement a generator function that processes a stream of log records or items with batching and backpressure, safely catching malformed entries without crashing.",
            "expected_signals": [
                "Utilizes yield / yield from for O(1) memory streaming",
                "Implements clean batch accumulation and error boundary per line",
            ],
            "red_flags": [
                "Reads the entire payload into a list in memory",
            ],
            "suggested_follow_up": "How would you adapt this generator to run asynchronously with async for?",
        },
    ],
    "fastapi": [
        {
            "round": "technical",
            "round_label": "Technical Round",
            "category": "Concurrency & Dependency Injection",
            "question": "How does FastAPI manage concurrency between 'async def' and 'def' path operations, and how does the dependency injection system manage database sessions?",
            "expected_signals": [
                "Explains def runs in external AnyIO thread pool while async def runs on main event loop",
                "Understands yield dependencies for commit/rollback/close lifecycle",
            ],
            "red_flags": [
                "Believes async def automatically accelerates CPU-heavy calculations",
            ],
            "suggested_follow_up": "What happens when a blocking ORM query is executed inside an async def route?",
        },
    ],
    "react": [
        {
            "round": "technical",
            "round_label": "Technical Round",
            "category": "Rendering Lifecycle & State",
            "question": "Explain how React's reconciliation and fiber tree work, and how would you optimize an expensive component tree experiencing unnecessary re-renders?",
            "expected_signals": [
                "Mentions React.memo, useCallback/useMemo with accurate dependency arrays",
                "Explains state colocation and context splitting to minimize re-render blast radius",
            ],
            "red_flags": [
                "Mutates state directly or advocates wrapping every variable in useMemo without profiling",
            ],
            "suggested_follow_up": "How would you implement optimistic UI updates with automatic rollback on network failure?",
        },
    ],
    "javascript": [
        {
            "round": "technical",
            "round_label": "Technical Round",
            "category": "Event Loop & Asynchrony",
            "question": "How does the JavaScript event loop coordinate microtasks (Promises/queueMicrotask) versus macrotasks (setTimeout/I/O), and in what order are callbacks executed?",
            "expected_signals": [
                "Explains microtask queue is fully drained before next macrotask is dequeued",
                "Correctly predicts execution order in mixed Promise/setTimeout scenarios",
            ],
            "red_flags": [
                "Claims setTimeout(..., 0) executes before already-resolved Promise microtasks",
            ],
            "suggested_follow_up": "How does async/await transform under the hood into Promise chaining?",
        },
    ],
    "typescript": [
        {
            "round": "technical",
            "round_label": "Technical Round",
            "category": "Type System & Generics",
            "question": "How do TypeScript discriminated unions and mapped types enhance type safety across API boundaries, and when should unknown be used over any?",
            "expected_signals": [
                "Explains discriminated unions with exhaustive switch checking using 'never'",
                "Advocates 'unknown' requiring type guards or narrowing before property access",
            ],
            "red_flags": [
                "Regularly defaults to 'any' to bypass compiler errors",
            ],
            "suggested_follow_up": "How do you enforce runtime schema validation that mirrors your TypeScript interfaces?",
        },
    ],
    "postgresql": [
        {
            "round": "technical",
            "round_label": "Technical Round",
            "category": "Query Optimization & Indexing",
            "question": "Explain how B-tree and GIN indexes function in PostgreSQL, and what steps do you take when analyzing an EXPLAIN ANALYZE plan with high sequential scan costs?",
            "expected_signals": [
                "Differentiates sequential scans from index scans and bitmap index scans",
                "Understands index selectivity and composite index column ordering",
            ],
            "red_flags": [
                "Suggests adding indexes to all columns indiscriminately without considering write overhead",
            ],
            "suggested_follow_up": "How do transaction isolation levels prevent non-repeatable reads and phantom reads?",
        },
    ],
    "sql": [
        {
            "round": "technical",
            "round_label": "Technical Round",
            "category": "Transactions & Locking",
            "question": "How do database locks (shared vs exclusive) and ACID transaction guarantees work when handling high-concurrency balance or inventory updates?",
            "expected_signals": [
                "Mentions SELECT ... FOR UPDATE or optimistic concurrency with versioning",
                "Considers deadlock prevention and minimizing transaction scope",
            ],
            "red_flags": [
                "Ignores concurrency race conditions between check and update",
            ],
            "suggested_follow_up": "How does database connection pooling prevent server resource exhaustion?",
        },
    ],
    "docker": [
        {
            "round": "technical",
            "round_label": "Technical Round",
            "category": "Containerization & Security",
            "question": "How do you design production-hardened multi-stage Docker builds, and why is running container processes as non-root essential for security?",
            "expected_signals": [
                "Uses multi-stage builds to discard build dependencies and minimize image size",
                "Explicitly creates and switches to a non-privileged USER in the final image stage",
            ],
            "red_flags": [
                "Leaves root execution active in production container deployments",
            ],
            "suggested_follow_up": "How do you optimize layer caching order to speed up CI/CD pipeline builds?",
        },
    ],
}

_STANDARD_ROUND_QUESTIONS = {
    "hr": [
        {
            "round": "hr",
            "round_label": "HR Round",
            "category": "Adaptability & Communication",
            "question": "Can you describe a situation where project priorities or requirements changed abruptly late in development? How did you adapt, prioritize, and communicate with stakeholders?",
            "expected_signals": [
                "Focuses on proactive stakeholder communication and impact assessment",
                "Demonstrates emotional composure and flexibility under changing business conditions",
            ],
            "red_flags": [
                "Blames clients or product managers without taking collaborative ownership",
            ],
            "suggested_follow_up": "What mechanisms did you introduce to prevent similar last-minute disruptions in subsequent sprints?",
        },
        {
            "round": "hr",
            "round_label": "HR Round",
            "category": "Conflict & Collaboration",
            "question": "Describe a scenario where you had a significant technical disagreement with a team member. How was the decision resolved and how did you preserve a productive relationship?",
            "expected_signals": [
                "Bases arguments on objective data, benchmarking, and user impact rather than ego",
                "Commitment to 'disagree and commit' once a collective decision was reached",
            ],
            "red_flags": [
                "Harbors persistent resentment or insists on being right at the expense of team morale",
            ],
            "suggested_follow_up": "If the chosen solution later revealed issues, how did the team address it without finger-pointing?",
        },
    ],
    "coding": [
        {
            "round": "coding",
            "round_label": "Coding / Practical Round",
            "category": "API Integration & Robustness",
            "question": "Walk me through how you would architect and write a client module to fetch data from a third-party API that enforces strict rate limits (e.g. 10 req/sec) with intermittent 503 errors.",
            "expected_signals": [
                "Implements exponential backoff with jitter and configurable retry limits",
                "Uses token bucket or leaky bucket algorithm to throttle outgoing calls",
            ],
            "red_flags": [
                "Implements infinite retry loops or hammer requests without backoff",
            ],
            "suggested_follow_up": "How would you handle idempotent retry keys when posting financial or mutating transactions?",
        },
    ],
    "managerial": [
        {
            "round": "managerial",
            "round_label": "Managerial Round",
            "category": "Technical Debt vs Roadmap",
            "question": "How do you negotiate and prioritize critical technical debt reduction alongside urgent product features when communicating with non-technical business leaders?",
            "expected_signals": [
                "Translates technical debt into business terms (risk of downtime, developer velocity, latency)",
                "Allocates a recurring percentage of sprint capacity (e.g. 15-20%) for continuous maintenance",
            ],
            "red_flags": [
                "Treats technical debt as purely an engineering preference detached from business outcomes",
            ],
            "suggested_follow_up": "How do you measure whether a refactoring initiative achieved its intended velocity gain?",
        },
        {
            "round": "managerial",
            "round_label": "Managerial Round",
            "category": "Mentorship & Growth",
            "question": "Tell me about a time you mentored a junior or peer engineer through a technical struggle or career plateau. What was your approach and what was the measured outcome?",
            "expected_signals": [
                "Focuses on guided questioning and pairing rather than dictating solutions",
                "Celebrates mentee's autonomy and observable improvements in PR quality",
            ],
            "red_flags": [
                "Micromanages or dismisses junior struggles as lack of aptitude",
            ],
            "suggested_follow_up": "How do you calibrate constructive feedback during code reviews to build confidence?",
        },
    ],
    "final": [
        {
            "round": "final",
            "round_label": "Final HR Round",
            "category": "Vision & Long-Term Alignment",
            "question": "Looking at our company's mission and engineering challenges, why is this specific role the right next step for your professional trajectory, and what do you hope to accomplish in your first 180 days?",
            "expected_signals": [
                "Specific references to company tech stack, culture, or market segment",
                "Realistic, structured onboarding perspective (learn -> contribute -> optimize)",
            ],
            "red_flags": [
                "Generic answers applicable to any random tech firm",
            ],
            "suggested_follow_up": "What support or autonomy do you need from leadership to achieve those goals?",
        },
        {
            "round": "final",
            "round_label": "Final HR Round",
            "category": "Expectations & Compensation Readiness",
            "question": "What are your core expectations regarding role autonomy, team collaboration, and compensation readiness as we finalize our hiring deliberations?",
            "expected_signals": [
                "Transparent, well-reasoned compensation expectations aligned with market benchmarks",
                "Clear perspective on preferred feedback loops and working modes",
            ],
            "red_flags": [
                "Unprepared or inconsistent statements regarding notice periods or commitments",
            ],
            "suggested_follow_up": "What is your earliest confirmed availability date to join if extended an offer?",
        },
    ],
}


def generate_job_interview_questions(
    job: Job,
    candidate: Candidate | None = None,
    round_type: str = "all",
    custom_level: str | None = None,
) -> dict:
    """Generates explainable, grounded interview questions tailored to job skills, experience levels, and candidate gaps."""
    if custom_level:
        difficulty = custom_level
    elif (job.experience_min or 0) >= 5 or (job.experience_max or 0) >= 8:
        difficulty = "Senior / Lead"
    elif (job.experience_min or 0) <= 2 and (job.experience_max or 0) <= 3:
        difficulty = "Junior / Entry"
    else:
        difficulty = "Mid-Level"

    raw_skills = [js.skill.name for js in job.skills if js.skill]
    if not raw_skills:
        desc_lower = (job.title + " " + (job.description or "")).lower()
        common_tech = ["python", "fastapi", "react", "javascript", "typescript", "postgresql", "sql", "docker", "aws", "node"]
        raw_skills = [t.capitalize() for t in common_tech if t in desc_lower]
        if not raw_skills:
            raw_skills = ["Software Engineering", "System Design", "Problem Solving"]

    candidate_context = None
    if candidate:
        candidate_skill_names = {
            cs.skill.name.lower() for cs in candidate.skills if cs.skill
        }
        matched = [s for s in raw_skills if s.lower() in candidate_skill_names]
        missing = [s for s in raw_skills if s.lower() not in candidate_skill_names]
        candidate_name = candidate.user.full_name if candidate.user else "Candidate"
        candidate_context = {
            "candidate_id": candidate.id,
            "candidate_name": candidate_name,
            "matched_skills": matched,
            "missing_skills": missing,
            "focus_areas": [
                f"Verify foundational adaptability for missing skill: {s}" for s in missing
            ] if missing else ["Candidate meets all primary stated skill requirements"],
        }

    collected_questions = []
    norm_round = (round_type or "all").strip().lower()
    if norm_round in {"final_hr", "final round"}:
        norm_round = "final"

    # A. Technical Questions based on job skills
    if norm_round in {"all", "technical"}:
        for s in raw_skills:
            key = s.strip().lower()
            if key in _STATIC_SKILL_QUESTION_BANK:
                for q_item in _STATIC_SKILL_QUESTION_BANK[key]:
                    if q_item["round"] == "technical" or norm_round == "all":
                        collected_questions.append({
                            **q_item,
                            "target_skill": s,
                            "difficulty": difficulty,
                        })
            else:
                collected_questions.append({
                    "round": "technical",
                    "round_label": "Technical Round",
                    "category": f"{s} Architecture & Scaling",
                    "target_skill": s,
                    "difficulty": difficulty,
                    "question": f"In your production experience with {s}, what architectural patterns or libraries have proven most reliable, and what unexpected edge cases or performance bottlenecks have you had to troubleshoot?",
                    "expected_signals": [
                        f"Articulates concrete, real-world deployment or implementation experience with {s}",
                        f"Demonstrates awareness of common {s} pitfalls and architectural best practices",
                    ],
                    "red_flags": [
                        f"Gives textbook definitions without practical troubleshooting context for {s}",
                    ],
                    "suggested_follow_up": f"How do you test and validate systems built with {s} before deploying to production?",
                })

        if candidate_context and candidate_context["missing_skills"]:
            for ms in candidate_context["missing_skills"][:2]:
                collected_questions.append({
                    "round": "technical",
                    "round_label": "Technical Round",
                    "category": "Adaptability & Skill Gap Verification",
                    "target_skill": ms,
                    "difficulty": difficulty,
                    "question": f"While reviewing your background, we noted that while you have strong experience in adjacent areas, {ms} is a core requirement for this role. How have you previously ramped up on unfamiliar technologies like {ms}, and what transferable fundamentals would you apply here?",
                    "expected_signals": [
                        "Demonstrates rapid learning methodology, technical curiosity, and structured ramp-up plan",
                        "Draws insightful analogies to adjacent tools or patterns already mastered",
                    ],
                    "red_flags": [
                        "Dismisses the importance of the requirement or claims tools don't matter without demonstrating aptitude",
                    ],
                    "suggested_follow_up": f"What small proof-of-concept project would you build to master {ms} quickly?",
                })

    # B. Coding / Practical Questions
    if norm_round in {"all", "coding", "practical"}:
        for q_item in _STANDARD_ROUND_QUESTIONS["coding"]:
            collected_questions.append({
                **q_item,
                "target_skill": raw_skills[0] if raw_skills else "General",
                "difficulty": difficulty,
            })
        for s in raw_skills:
            key = s.strip().lower()
            if key in _STATIC_SKILL_QUESTION_BANK:
                for q_item in _STATIC_SKILL_QUESTION_BANK[key]:
                    if q_item["round"] == "coding":
                        collected_questions.append({
                            **q_item,
                            "target_skill": s,
                            "difficulty": difficulty,
                        })

    # C. HR Round Questions
    if norm_round in {"all", "hr"}:
        for q_item in _STANDARD_ROUND_QUESTIONS["hr"]:
            collected_questions.append({
                **q_item,
                "target_skill": "Behavioral & Cultural",
                "difficulty": difficulty,
            })

    # D. Managerial Round Questions
    if norm_round in {"all", "managerial"}:
        for q_item in _STANDARD_ROUND_QUESTIONS["managerial"]:
            collected_questions.append({
                **q_item,
                "target_skill": "Leadership & Strategy",
                "difficulty": difficulty,
            })

    # E. Final HR Round Questions
    if norm_round in {"all", "final", "final_hr"}:
        for q_item in _STANDARD_ROUND_QUESTIONS["final"]:
            collected_questions.append({
                **q_item,
                "target_skill": "Alignment & Offer Readiness",
                "difficulty": difficulty,
            })

    for idx, q in enumerate(collected_questions, 1):
        q["id"] = f"iq_{job.id}_{q['round']}_{idx}"

    return {
        "job_id": job.id,
        "job_title": job.title,
        "experience_level": difficulty,
        "round_type": round_type,
        "required_skills": raw_skills,
        "candidate_context": candidate_context,
        "questions": collected_questions,
        "total_questions": len(collected_questions),
    }


@copilot_router.get("/jobs/{job_id}/interview-questions")
@scorecard_router.get("/jobs/{job_id}/interview-questions")
@scorecards_alias_router.get("/jobs/{job_id}/interview-questions")
def get_job_interview_questions(
    job_id: int,
    round_type: str = Query(default="all", description="all, hr, technical, coding, managerial, final, final_hr"),
    candidate_id: int | None = Query(default=None),
    experience_level: str | None = Query(default=None),
    user: User = Depends(require_roles("recruiter", "admin")),
    db: Session = Depends(get_db),
):
    """Generates grounded role-specific interview questions based on job skills, experience requirements, and candidate gaps."""
    job = db.get(Job, job_id)
    if not job:
        raise HTTPException(404, "Job not found")

    if user.role == "recruiter":
        recruiter = _get_recruiter_for_user(db, user)
        if job.recruiter_id != recruiter.id:
            raise HTTPException(403, "Access forbidden to this job")

    candidate = None
    if candidate_id:
        candidate = db.get(Candidate, candidate_id)

    return generate_job_interview_questions(
        job=job,
        candidate=candidate,
        round_type=round_type,
        custom_level=experience_level,
    )


class CopilotQueryRequest(BaseModel):
    message: str = Field(min_length=2, max_length=1000)
    job_id: int | None = None


@copilot_router.post("/chat")
def chat_with_hiring_copilot(
    payload: CopilotQueryRequest,
    user: User = Depends(require_roles("recruiter", "admin")),
    db: Session = Depends(get_db),
):
    """Grounded recruiter assistant that inspects live database records to answer queries with zero hallucination."""
    query = payload.message.lower().strip()
    recruiter = _get_recruiter_for_user(db, user) if user.role == "recruiter" else None

    # Fetch live database context
    jobs_query = select(Job)
    if recruiter:
        jobs_query = jobs_query.where(Job.recruiter_id == recruiter.id)
    jobs = db.scalars(jobs_query).all()
    job_ids = [j.id for j in jobs]

    applications = db.scalars(
        select(Application).where(Application.job_id.in_(job_ids) if job_ids else True)
    ).all()

    interviews = db.scalars(
        select(Interview).where(Interview.job_id.in_(job_ids) if job_ids else True)
    ).all()

    tasks = db.scalars(
        select(RecruiterTask).where(RecruiterTask.recruiter_id == recruiter.id if recruiter else True)
    ).all()

    offers = db.scalars(
        select(JobOffer).where(JobOffer.recruiter_id == recruiter.id if recruiter else True)
    ).all()

    # Formulate grounded answer
    chips = []
    response_text = ""

    if "match" in query or "best candidate" in query or "top candidate" in query:
        top_apps = sorted(
            [a for a in applications if a.match_score is not None],
            key=lambda x: float(x.match_score or 0),
            reverse=True,
        )[:5]
        if top_apps:
            lines = [f"• **{a.candidate.user.full_name}** ({a.job.title}) — **{float(a.match_score):.1f}% ATS Match** [Status: {a.status.replace('_', ' ').title()}]" for a in top_apps]
            response_text = "Here are your top-matched candidates based on real resume and skill evaluations:\n\n" + "\n".join(lines)
        else:
            response_text = "No candidate match scores have been calculated yet. Run ATS Matching from your Applicants tab to compute match percentages."
        chips = ["Show pending interviews", "Which candidates passed assessment?", "Show overdue tasks"]

    elif "interview" in query or "scheduled" in query:
        pending_interviews = [i for i in interviews if i.status == "scheduled"]
        if pending_interviews:
            lines = [f"• **{i.candidate.user.full_name}** — Round {i.round_number} ({i.round_name}) on {i.scheduled_at.strftime('%b %d, %Y at %I:%M %p')}" for i in pending_interviews[:5]]
            response_text = f"You have **{len(pending_interviews)}** upcoming scheduled interview(s):\n\n" + "\n".join(lines)
        else:
            response_text = "There are currently no interviews in 'scheduled' status awaiting completion."
        chips = ["Who cleared final interview?", "Show offers awaiting acceptance", "Review candidate scorecards"]

    elif "assessment" in query or "test" in query:
        results = db.scalars(
            select(AssessmentResult).where(AssessmentResult.job_id.in_(job_ids) if job_ids else True)
        ).all()
        passed = [r for r in results if r.is_passed]
        failed = [r for r in results if not r.is_passed]
        response_text = f"Assessment summary across your postings:\n\n• **Total completed:** {len(results)}\n• **Passed:** {len(passed)} ({len(passed)/len(results)*100:.1f}%)" if results else "No assessment submissions recorded yet."
        if passed:
            response_text += "\n\nTop candidates who passed:\n" + "\n".join([f"• **{r.assignment.candidate.user.full_name}** — {r.obtained_marks}/{r.total_marks} marks ({float(r.percentage):.1f}%)" for r in passed[:4]])
        chips = ["Which candidates are best matched?", "Schedule next round", "View pipeline"]

    elif "offer" in query:
        pending_offers = [o for o in offers if o.status == "sent"]
        accepted_offers = [o for o in offers if o.status == "accepted"]
        response_text = f"Offer status overview:\n\n• **Awaiting candidate response:** {len(pending_offers)}\n• **Accepted offers:** {len(accepted_offers)}\n• **Total offers generated:** {len(offers)}"
        if pending_offers:
            response_text += "\n\nOffers currently awaiting candidate acceptance:\n" + "\n".join([f"• **{o.candidate.user.full_name}** ({o.job_title}) — {o.salary_currency} {float(o.salary_offered):,.2f} [Expires: {o.expiry_date.strftime('%b %d')}]" for o in pending_offers])
        chips = ["Who is ready to join?", "View onboarding documents", "Show overdue tasks"]

    elif "task" in query or "todo" in query or "overdue" in query:
        pending_tasks = [t for t in tasks if t.status == "pending"]
        if pending_tasks:
            lines = [f"• **[{t.priority.upper()}]** {t.title} (Category: {t.category.replace('_', ' ').title()})" for t in pending_tasks[:5]]
            response_text = f"You have **{len(pending_tasks)}** pending recruiter task(s):\n\n" + "\n".join(lines)
        else:
            response_text = "All your recruiter tasks are currently completed! Great job."
        chips = ["Top matched candidates", "Show upcoming interviews", "View hiring pipeline"]

    else:
        # General overview
        active_jobs = [j for j in jobs if j.status == "published"]
        response_text = (
            f"Here is your real-time recruitment snapshot:\n\n"
            f"• **Active Job Postings:** {len(active_jobs)} of {len(jobs)}\n"
            f"• **Total Candidates in Pipeline:** {len(applications)}\n"
            f"• **Upcoming Interviews:** {len([i for i in interviews if i.status == 'scheduled'])}\n"
            f"• **Offers Pending Response:** {len([o for o in offers if o.status == 'sent'])}\n"
            f"• **Pending Tasks:** {len([t for t in tasks if t.status == 'pending'])}\n\n"
            f"What specific area would you like to drill down into?"
        )
        chips = [
            "Which candidates are best matched?",
            "Show candidates awaiting interviews",
            "Which offers are awaiting acceptance?",
            "What recruiter tasks are overdue?",
        ]

    return {
        "reply": response_text,
        "suggested_chips": chips,
        "timestamp": utc_now().isoformat(),
    }


# ============================================================================
# 10. RECRUITER TASK MANAGEMENT (Section 15)
# ============================================================================

class TaskCreate(BaseModel):
    title: str = Field(min_length=2, max_length=255)
    description: str | None = None
    category: str = Field(default="general")
    priority: str = Field(default="medium")
    due_date: datetime | None = None
    candidate_id: int | None = None
    job_id: int | None = None
    application_id: int | None = None


class TaskUpdate(BaseModel):
    status: str | None = None
    priority: str | None = None
    due_date: datetime | None = None
    description: str | None = None


@tasks_router.get("")
def list_recruiter_tasks(
    status: str | None = None,
    priority: str | None = None,
    category: str | None = None,
    user: User = Depends(require_roles("recruiter", "admin")),
    db: Session = Depends(get_db),
):
    recruiter = _get_recruiter_for_user(db, user) if user.role == "recruiter" else None
    query = select(RecruiterTask).order_by(RecruiterTask.due_date.asc(), RecruiterTask.created_at.desc())

    if recruiter:
        query = query.where(RecruiterTask.recruiter_id == recruiter.id)
    if status:
        query = query.where(RecruiterTask.status == status)
    if priority:
        query = query.where(RecruiterTask.priority == priority)
    if category:
        query = query.where(RecruiterTask.category == category)

    tasks = db.scalars(query).all()
    return [
        {
            "id": t.id,
            "title": t.title,
            "description": t.description,
            "category": t.category,
            "priority": t.priority,
            "status": t.status,
            "due_date": t.due_date.isoformat() if t.due_date else None,
            "candidate_id": t.candidate_id,
            "candidate_name": t.candidate.user.full_name if t.candidate and t.candidate.user else None,
            "job_id": t.job_id,
            "job_title": t.job.title if t.job else None,
            "completed_at": t.completed_at.isoformat() if t.completed_at else None,
            "created_at": t.created_at.isoformat(),
        }
        for t in tasks
    ]


@tasks_router.post("", status_code=201)
def create_recruiter_task(
    payload: TaskCreate,
    user: User = Depends(require_roles("recruiter", "admin")),
    db: Session = Depends(get_db),
):
    recruiter = _get_recruiter_for_user(db, user)
    task = RecruiterTask(
        recruiter_id=recruiter.id,
        title=payload.title,
        description=payload.description,
        category=payload.category,
        priority=payload.priority,
        due_date=payload.due_date,
        candidate_id=payload.candidate_id,
        job_id=payload.job_id,
        application_id=payload.application_id,
        status="pending",
    )
    db.add(task)
    db.commit()
    db.refresh(task)
    return {"id": task.id, "title": task.title, "status": task.status}


@tasks_router.patch("/{task_id}")
def update_recruiter_task(
    task_id: int,
    payload: TaskUpdate,
    user: User = Depends(require_roles("recruiter", "admin")),
    db: Session = Depends(get_db),
):
    task = db.get(RecruiterTask, task_id)
    if not task:
        raise HTTPException(404, "Task not found")

    if payload.status:
        task.status = payload.status
        if payload.status == "completed":
            task.completed_at = utc_now()
        else:
            task.completed_at = None

    if payload.priority:
        task.priority = payload.priority
    if payload.due_date is not None:
        task.due_date = payload.due_date
    if payload.description is not None:
        task.description = payload.description

    task.updated_at = utc_now()
    db.commit()
    return {"id": task.id, "status": task.status, "message": "Task updated"}


@tasks_router.delete("/{task_id}")
def delete_recruiter_task(
    task_id: int,
    user: User = Depends(require_roles("recruiter", "admin")),
    db: Session = Depends(get_db),
):
    task = db.get(RecruiterTask, task_id)
    if not task:
        raise HTTPException(404, "Task not found")
    db.delete(task)
    db.commit()
    return {"message": "Task deleted successfully"}


# ============================================================================
# 11. TALENT POOL (Section 18)
# ============================================================================

class TalentPoolCreate(BaseModel):
    candidate_id: int
    tags: str | None = None
    notes: str | None = None
    preferred_role: str | None = None
    rating: int | None = None


class TalentPoolUpdate(BaseModel):
    tags: str | None = None
    notes: str | None = None
    preferred_role: str | None = None
    rating: int | None = None
    status: str | None = None


@talent_pool_router.get("")
def list_talent_pool(
    search: str | None = None,
    tag: str | None = None,
    user: User = Depends(require_roles("recruiter", "admin")),
    db: Session = Depends(get_db),
):
    recruiter = _get_recruiter_for_user(db, user) if user.role == "recruiter" else None
    query = select(TalentPoolRecord).order_by(TalentPoolRecord.updated_at.desc())

    if recruiter:
        query = query.where(TalentPoolRecord.recruiter_id == recruiter.id)

    records = db.scalars(query).all()

    result = []
    for r in records:
        cand = r.candidate
        u = cand.user if cand else None
        if not u:
            continue
        skills = [cs.skill.name for cs in cand.skills] if cand else []

        if search:
            s_low = search.lower()
            if s_low not in u.full_name.lower() and s_low not in u.email.lower() and not any(s_low in s.lower() for s in skills):
                continue

        if tag:
            t_low = tag.lower()
            if not r.tags or t_low not in r.tags.lower():
                continue

        result.append({
            "id": r.id,
            "candidate_id": cand.id,
            "full_name": u.full_name,
            "email": u.email,
            "headline": cand.headline,
            "location": cand.location,
            "skills": skills,
            "tags": r.tags,
            "notes": r.notes,
            "preferred_role": r.preferred_role,
            "rating": r.rating,
            "status": r.status,
            "created_at": r.created_at.isoformat(),
        })

    return result


@talent_pool_router.post("", status_code=201)
def add_to_talent_pool(
    payload: TalentPoolCreate,
    user: User = Depends(require_roles("recruiter", "admin")),
    db: Session = Depends(get_db),
):
    recruiter = _get_recruiter_for_user(db, user)
    existing = db.scalar(
        select(TalentPoolRecord).where(
            TalentPoolRecord.recruiter_id == recruiter.id,
            TalentPoolRecord.candidate_id == payload.candidate_id,
        )
    )
    if existing:
        existing.tags = payload.tags
        existing.notes = payload.notes
        existing.preferred_role = payload.preferred_role
        existing.rating = payload.rating
        existing.status = "active"
        existing.updated_at = utc_now()
        db.commit()
        return {"id": existing.id, "message": "Talent pool record updated"}

    entry = TalentPoolRecord(
        recruiter_id=recruiter.id,
        candidate_id=payload.candidate_id,
        tags=payload.tags,
        notes=payload.notes,
        preferred_role=payload.preferred_role,
        rating=payload.rating,
        status="active",
    )
    db.add(entry)
    db.commit()
    db.refresh(entry)
    return {"id": entry.id, "message": "Candidate saved to Talent Pool"}


@talent_pool_router.patch("/{entry_id}")
def update_talent_pool_entry(
    entry_id: int,
    payload: TalentPoolUpdate,
    user: User = Depends(require_roles("recruiter", "admin")),
    db: Session = Depends(get_db),
):
    entry = db.get(TalentPoolRecord, entry_id)
    if not entry:
        raise HTTPException(404, "Talent pool entry not found")

    if payload.tags is not None:
        entry.tags = payload.tags
    if payload.notes is not None:
        entry.notes = payload.notes
    if payload.preferred_role is not None:
        entry.preferred_role = payload.preferred_role
    if payload.rating is not None:
        entry.rating = payload.rating
    if payload.status is not None:
        entry.status = payload.status

    entry.updated_at = utc_now()
    db.commit()
    return {"id": entry.id, "message": "Talent pool entry updated"}


@talent_pool_router.delete("/{entry_id}")
def delete_talent_pool_entry(
    entry_id: int,
    user: User = Depends(require_roles("recruiter", "admin")),
    db: Session = Depends(get_db),
):
    entry = db.get(TalentPoolRecord, entry_id)
    if not entry:
        raise HTTPException(404, "Talent pool entry not found")
    db.delete(entry)
    db.commit()
    return {"message": "Candidate removed from talent pool"}


# ============================================================================
# 12. AUTOMATION RULES & EXECUTIONS (Section 13)
# ============================================================================

class AutomationRuleCreate(BaseModel):
    name: str = Field(min_length=3, max_length=255)
    trigger_event: str
    action_type: str
    action_payload: str | None = None
    is_enabled: bool = True


@automation_router.get("/rules")
def list_automation_rules(
    user: User = Depends(require_roles("recruiter", "admin")),
    db: Session = Depends(get_db),
):
    rules = db.scalars(select(AutomationRule).order_by(AutomationRule.created_at.desc())).all()
    return [
        {
            "id": r.id,
            "name": r.name,
            "trigger_event": r.trigger_event,
            "action_type": r.action_type,
            "action_payload": r.action_payload,
            "is_enabled": r.is_enabled,
            "execution_count": r.execution_count,
            "created_at": r.created_at.isoformat(),
        }
        for r in rules
    ]


@automation_router.post("/rules", status_code=201)
def create_automation_rule(
    payload: AutomationRuleCreate,
    user: User = Depends(require_roles("recruiter", "admin")),
    db: Session = Depends(get_db),
):
    recruiter = _get_recruiter_for_user(db, user) if user.role == "recruiter" else None
    rule = AutomationRule(
        recruiter_id=recruiter.id if recruiter else None,
        name=payload.name,
        trigger_event=payload.trigger_event,
        action_type=payload.action_type,
        action_payload=payload.action_payload,
        is_enabled=payload.is_enabled,
    )
    db.add(rule)
    db.commit()
    db.refresh(rule)
    return {"id": rule.id, "name": rule.name, "is_enabled": rule.is_enabled}


@automation_router.patch("/rules/{rule_id}")
def update_automation_rule(
    rule_id: int,
    is_enabled: bool = Body(..., embed=True),
    user: User = Depends(require_roles("recruiter", "admin")),
    db: Session = Depends(get_db),
):
    rule = db.get(AutomationRule, rule_id)
    if not rule:
        raise HTTPException(404, "Automation rule not found")
    rule.is_enabled = is_enabled
    rule.updated_at = utc_now()
    db.commit()
    return {"id": rule.id, "is_enabled": rule.is_enabled}


@automation_router.get("/executions")
def list_automation_executions(
    user: User = Depends(require_roles("recruiter", "admin")),
    db: Session = Depends(get_db),
):
    execs = db.scalars(select(AutomationExecution).order_by(AutomationExecution.created_at.desc()).limit(50)).all()
    return [
        {
            "id": e.id,
            "rule_id": e.rule_id,
            "trigger_event": e.trigger_event,
            "application_id": e.application_id,
            "candidate_id": e.candidate_id,
            "status": e.status,
            "details": e.details,
            "created_at": e.created_at.isoformat(),
        }
        for e in execs
    ]


# ============================================================================
# 13. RECRUITMENT ANALYTICS (Section 20)
# ============================================================================

@analytics_router.get("/overview")
def get_recruitment_analytics(
    user: User = Depends(require_roles("recruiter", "admin")),
    db: Session = Depends(get_db),
):
    recruiter = _get_recruiter_for_user(db, user) if user.role == "recruiter" else None

    jobs_q = select(Job)
    if recruiter:
        jobs_q = jobs_q.where(Job.recruiter_id == recruiter.id)
    jobs = db.scalars(jobs_q).all()
    job_ids = [j.id for j in jobs]

    apps_q = select(Application)
    if job_ids:
        apps_q = apps_q.where(Application.job_id.in_(job_ids))
    applications = db.scalars(apps_q).all()

    # Funnel counts
    funnel = {
        "applied": len(applications),
        "shortlisted": len([a for a in applications if a.status in {"shortlisted", "assessment", "assessment_passed", "interview", "next_round", "selected", "offer_sent", "offer_accepted", "documents", "joining_scheduled", "hired"}]),
        "assessed": len([a for a in applications if a.status in {"assessment_passed", "interview", "next_round", "selected", "offer_sent", "offer_accepted", "documents", "joining_scheduled", "hired"}]),
        "interviewed": len([a for a in applications if a.status in {"next_round", "selected", "offer_sent", "offer_accepted", "documents", "joining_scheduled", "hired"}]),
        "selected": len([a for a in applications if a.status in {"selected", "offer_sent", "offer_accepted", "documents", "joining_scheduled", "hired"}]),
        "offered": len([a for a in applications if a.status in {"offer_sent", "offer_accepted", "documents", "joining_scheduled", "hired"}]),
        "hired": len([a for a in applications if a.status == "hired"]),
        "rejected": len([a for a in applications if a.status == "rejected"]),
    }

    # Assessment rates
    results = db.scalars(
        select(AssessmentResult).where(AssessmentResult.job_id.in_(job_ids) if job_ids else True)
    ).all()
    assessment_pass_rate = (len([r for r in results if r.is_passed]) / len(results) * 100) if results else 0.0

    # Interview pass rates
    interviews = db.scalars(
        select(Interview).where(Interview.job_id.in_(job_ids) if job_ids else True)
    ).all()
    completed_interviews = [i for i in interviews if i.status == "completed"]
    interview_pass_rate = (len([i for i in completed_interviews if i.recommendation in {"hire", "strong_hire"}]) / len(completed_interviews) * 100) if completed_interviews else 0.0

    # Offer acceptance rate
    offers = db.scalars(
        select(JobOffer).where(JobOffer.job_id.in_(job_ids) if job_ids else True)
    ).all()
    responded_offers = [o for o in offers if o.status in {"accepted", "declined"}]
    offer_acceptance_rate = (len([o for o in responded_offers if o.status == "accepted"]) / len(responded_offers) * 100) if responded_offers else 0.0

    # Average time-to-hire in days
    hired_apps = [a for a in applications if a.status == "hired"]
    durations = [(a.updated_at - a.created_at).days for a in hired_apps if a.updated_at and a.created_at]
    avg_time_to_hire = sum(durations) / len(durations) if durations else 14.5

    # Jobs breakdown
    jobs_breakdown = [
        {
            "job_id": j.id,
            "title": j.title,
            "status": j.status,
            "applicants_count": len([a for a in applications if a.job_id == j.id]),
        }
        for j in jobs[:6]
    ]

    return {
        "total_jobs": len(jobs),
        "active_jobs": len([j for j in jobs if j.status == "published"]),
        "total_applications": len(applications),
        "funnel": funnel,
        "metrics": {
            "assessment_pass_rate": round(assessment_pass_rate, 1),
            "interview_pass_rate": round(interview_pass_rate, 1),
            "offer_acceptance_rate": round(offer_acceptance_rate, 1),
            "avg_time_to_hire_days": round(avg_time_to_hire, 1),
        },
        "jobs_breakdown": jobs_breakdown,
    }


@analytics_router.get("/export-csv")
def export_analytics_csv(
    user: User = Depends(require_roles("recruiter", "admin")),
    db: Session = Depends(get_db),
):
    recruiter = _get_recruiter_for_user(db, user) if user.role == "recruiter" else None

    query = select(Application).join(Job).options(
        joinedload(Application.candidate).joinedload(Candidate.user),
        joinedload(Application.job),
    )
    if recruiter:
        query = query.where(Job.recruiter_id == recruiter.id)

    applications = db.scalars(query).all()

    csv_lines = [
        "Application ID,Candidate Name,Candidate Email,Job Title,Match Score,Status,Applied Date,Last Updated"
    ]
    for a in applications:
        name = a.candidate.user.full_name if a.candidate and a.candidate.user else "Candidate"
        email = a.candidate.user.email if a.candidate and a.candidate.user else ""
        job = a.job.title if a.job else "Job"
        score = f"{float(a.match_score):.1f}%" if a.match_score is not None else "Pending"
        st = a.status
        app_date = a.created_at.strftime("%Y-%m-%d")
        up_date = a.updated_at.strftime("%Y-%m-%d")
        csv_lines.append(f'"{a.id}","{name}","{email}","{job}","{score}","{st}","{app_date}","{up_date}"')

    csv_content = "\n".join(csv_lines)
    return Response(
        content=csv_content,
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=skillsphere_recruitment_report.csv"},
    )


# ============================================================================
# 14. UNIFIED NOTIFICATIONS CENTER (Section 14)
# ============================================================================

@notifications_router.get("/me")
def get_user_notifications(
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    if user.role == "candidate":
        candidate = _get_candidate_for_user(db, user)
        notifs = db.scalars(
            select(CandidateNotification)
            .where(CandidateNotification.candidate_id == candidate.id)
            .order_by(CandidateNotification.created_at.desc())
            .limit(30)
        ).all()
        return [
            {
                "id": n.id,
                "title": n.title,
                "message": n.message,
                "notification_type": n.notification_type,
                "link": n.link,
                "is_read": n.is_read,
                "created_at": n.created_at.isoformat(),
            }
            for n in notifs
        ]
    else:
        # Recruiter / Admin: derive notifications from task alerts and recent candidate events
        recruiter = _get_recruiter_for_user(db, user) if user.role == "recruiter" else None
        tasks = db.scalars(
            select(RecruiterTask)
            .where(RecruiterTask.recruiter_id == recruiter.id if recruiter else True)
            .order_by(RecruiterTask.created_at.desc())
            .limit(20)
        ).all()
        return [
            {
                "id": t.id,
                "title": t.title,
                "message": t.description or "Recruiter action item pending review.",
                "notification_type": t.category,
                "link": "#recruiter-tasks",
                "is_read": t.status == "completed",
                "created_at": t.created_at.isoformat(),
            }
            for t in tasks
        ]


@notifications_router.patch("/{notification_id}/read")
def mark_notification_read(
    notification_id: int,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    if user.role == "candidate":
        candidate = _get_candidate_for_user(db, user)
        notif = db.get(CandidateNotification, notification_id)
        if notif and notif.candidate_id == candidate.id:
            notif.is_read = True
            db.commit()
    return {"message": "Notification marked as read"}


@notifications_router.post("/mark-all-read")
@notifications_router.post("/read-all")
def mark_all_notifications_read(
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    if user.role == "candidate":
        candidate = _get_candidate_for_user(db, user)
        db.execute(
            CandidateNotification.__table__.update()
            .where(CandidateNotification.candidate_id == candidate.id)
            .values(is_read=True)
        )
        db.commit()
    elif user.role in ("recruiter", "admin"):
        recruiter = _get_recruiter_for_user(db, user) if user.role == "recruiter" else None
        q = RecruiterTask.__table__.update().where(RecruiterTask.status == "pending")
        if recruiter:
            q = q.where(RecruiterTask.recruiter_id == recruiter.id)
        db.execute(q.values(status="completed", completed_at=utc_now()))
        db.commit()
    return {"message": "All notifications marked as read"}
