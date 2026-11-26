"""SkillSphere Demo & Test Data Management Service.

Provides secure marking, keeping, dependency inspection, soft-archive,
and safe deletion of demo/test records with strict protection for real user data.
"""
from __future__ import annotations

import json
from datetime import datetime
from typing import Any

from sqlalchemy import delete, func, or_, select
from sqlalchemy.orm import Session

from app.core.security import ensure_utc, isoformat_utc, utc_now
from app.models import (
    Application,
    ApplicationStatusHistory,
    Assessment,
    AssessmentAssignment,
    AssessmentRecording,
    AssessmentResult,
    Candidate,
    CandidateAnswer,
    CandidateNotification,
    CandidateSkill,
    DemoAuditLog,
    DemoRecordMetadata,
    Interview,
    InterviewRecording,
    InterviewScorecard,
    Job,
    JobOffer,
    JobSkill,
    JoiningRecord,
    OnboardingDocument,
    ProctoringEvent,
    ProctoringSnapshot,
    Resume,
    ResumeAnalysis,
    ResumeStudioArtifact,
    ResumeStudioDocument,
    ResumeStudioSuggestion,
    SavedJob,
    TalentPoolRecord,
    User,
)

# Immutable protected identifiers that can NEVER be deleted under any circumstances
PROTECTED_EMAILS = {
    "thakursahil9211@gmail.com",
    "anjalianjali03299@gmail.com",
    "vanshikagozra@gmail.com",
    "skillsphere2026@gmail.com",
    "anjaligozra4@gmail.com",
    "admin@skillsphere.com",
}
PROTECTED_USER_IDS = {1, 2, 4, 14, 15, 16, 18, 246}


def is_protected_user(user: User | None) -> bool:
    if not user:
        return False
    if user.id in PROTECTED_USER_IDS:
        return True
    if user.email and user.email.strip().lower() in PROTECTED_EMAILS:
        return True
    email_l = (user.email or "").lower()
    name_l = (getattr(user, "full_name", None) or getattr(user, "name", None) or "").lower()
    if "thakursahil" in email_l or "sahil" in name_l:
        return True
    if "vanshika" in email_l or "vanshika" in name_l or "vanshu" in name_l:
        return True
    if "anjali" in email_l or "anjali" in name_l:
        return True
    return False


def is_protected_candidate(candidate: Candidate | None) -> bool:
    if not candidate:
        return False
    return is_protected_user(candidate.user)


def log_audit(
    db: Session,
    action: str,
    entity_type: str,
    entity_id: int | None,
    performed_by_user_id: int | None,
    details: dict[str, Any] | str | None = None,
) -> DemoAuditLog:
    detail_str = json.dumps(details) if isinstance(details, dict) else details
    log_entry = DemoAuditLog(
        action=action,
        entity_type=entity_type,
        entity_id=entity_id,
        performed_by_user_id=performed_by_user_id,
        details=detail_str,
        created_at=utc_now(),
    )
    db.add(log_entry)
    db.flush()
    return log_entry


def get_entity_display_info(db: Session, entity_type: str, entity_id: int) -> dict[str, Any] | None:
    if entity_type == "job":
        job = db.get(Job, entity_id)
        if not job:
            return None
        return {
            "title": job.title,
            "subtitle": f"{job.location or 'Remote'} - {job.company.name if job.company else 'SkillSphere'}",
            "status": job.status,
            "created_at": isoformat_utc(job.created_at),
        }
    elif entity_type == "candidate":
        cand = db.get(Candidate, entity_id)
        if not cand:
            return None
        return {
            "title": cand.user.full_name if cand.user else "Candidate",
            "subtitle": cand.user.email if cand.user else "",
            "status": "Active" if not is_protected_candidate(cand) else "Protected",
            "created_at": isoformat_utc(cand.user.created_at if cand.user else None),
        }
    elif entity_type == "application":
        app = db.get(Application, entity_id)
        if not app:
            return None
        cand_name = app.candidate.user.full_name if app.candidate and app.candidate.user else "Candidate"
        job_title = app.job.title if app.job else "Job"
        return {
            "title": f"{cand_name} -> {job_title}",
            "subtitle": f"Status: {app.status}",
            "status": app.status,
            "created_at": isoformat_utc(app.created_at),
        }
    elif entity_type == "assessment":
        ass = db.get(Assessment, entity_id)
        if not ass:
            return None
        return {
            "title": ass.title,
            "subtitle": f"Job: {ass.job.title if ass.job else 'General'} â€¢ {ass.total_questions} questions",
            "status": ass.status,
            "created_at": isoformat_utc(ass.created_at),
        }
    elif entity_type == "interview":
        itv = db.get(Interview, entity_id)
        if not itv:
            return None
        cand_name = itv.candidate.user.full_name if itv.candidate and itv.candidate.user else "Candidate"
        job_title = itv.job.title if itv.job else "Job"
        return {
            "title": f"Interview: {cand_name} for {job_title}",
            "subtitle": f"Type: {itv.interview_type} â€¢ Status: {itv.status}",
            "status": itv.status,
            "created_at": isoformat_utc(itv.scheduled_at or itv.created_at),
        }
    return None


def inspect_entity_dependencies(db: Session, entity_type: str, entity_id: int) -> dict[str, Any]:
    deps: dict[str, Any] = {
        "entity_type": entity_type,
        "entity_id": entity_id,
        "is_protected": False,
        "can_delete": True,
        "block_reason": None,
        "warnings": [],
        "related_counts": {},
    }

    if entity_type == "job":
        job = db.get(Job, entity_id)
        if not job:
            deps["can_delete"] = False
            deps["block_reason"] = "Job not found."
            return deps
        app_count = db.scalar(select(func.count(Application.id)).where(Application.job_id == entity_id)) or 0
        ass_count = db.scalar(select(func.count(Assessment.id)).where(Assessment.job_id == entity_id)) or 0
        itv_count = db.scalar(select(func.count(Interview.id)).where(Interview.job_id == entity_id)) or 0
        deps["related_counts"] = {
            "applications": app_count,
            "assessments": ass_count,
            "interviews": itv_count,
        }
        if app_count > 0:
            deps["warnings"].append(f"Job has {app_count} related application(s). Archiving is strongly recommended.")
    elif entity_type == "candidate":
        cand = db.get(Candidate, entity_id)
        if not cand:
            deps["can_delete"] = False
            deps["block_reason"] = "Candidate not found."
            return deps
        if is_protected_candidate(cand):
            deps["is_protected"] = True
            deps["can_delete"] = False
            deps["block_reason"] = "This is an essential protected user record (Sahil / Anjali Demo Candidate) and cannot be deleted."
            return deps

        app_count = db.scalar(select(func.count(Application.id)).where(Application.candidate_id == entity_id)) or 0
        res_count = db.scalar(select(func.count(Resume.id)).where(Resume.candidate_id == entity_id)) or 0
        itv_count = db.scalar(select(func.count(Interview.id)).where(Interview.candidate_id == entity_id)) or 0
        ass_assign_count = db.scalar(select(func.count(AssessmentAssignment.id)).where(AssessmentAssignment.candidate_id == entity_id)) or 0
        deps["related_counts"] = {
            "applications": app_count,
            "resumes": res_count,
            "interviews": itv_count,
            "assessment_assignments": ass_assign_count,
        }
        if app_count > 0:
            deps["warnings"].append(f"Candidate has {app_count} application record(s).")
    elif entity_type == "application":
        app = db.get(Application, entity_id)
        if not app:
            deps["can_delete"] = False
            deps["block_reason"] = "Application not found."
            return deps
        if is_protected_candidate(app.candidate):
            deps["is_protected"] = True
            deps["can_delete"] = False
            deps["block_reason"] = "This application belongs to a protected candidate and cannot be deleted."
            return deps
        ass_assign_count = db.scalar(select(func.count(AssessmentAssignment.id)).where(AssessmentAssignment.application_id == entity_id)) or 0
        itv_count = db.scalar(select(func.count(Interview.id)).where(Interview.application_id == entity_id)) or 0
        offer_count = db.scalar(select(func.count(JobOffer.id)).where(JobOffer.application_id == entity_id)) or 0
        deps["related_counts"] = {
            "assessment_assignments": ass_assign_count,
            "interviews": itv_count,
            "offers": offer_count,
        }
    elif entity_type == "assessment":
        ass = db.get(Assessment, entity_id)
        if not ass:
            deps["can_delete"] = False
            deps["block_reason"] = "Assessment not found."
            return deps
        assign_count = db.scalar(select(func.count(AssessmentAssignment.id)).where(AssessmentAssignment.assessment_id == entity_id)) or 0
        result_count = db.scalar(select(func.count(AssessmentResult.id)).where(AssessmentResult.assessment_id == entity_id)) or 0
        deps["related_counts"] = {
            "assignments": assign_count,
            "results": result_count,
        }
        if assign_count > 0:
            deps["warnings"].append(f"Assessment has {assign_count} assignment(s) with candidate responses.")
    elif entity_type == "interview":
        itv = db.get(Interview, entity_id)
        if not itv:
            deps["can_delete"] = False
            deps["block_reason"] = "Interview not found."
            return deps
        if is_protected_candidate(itv.candidate):
            deps["is_protected"] = True
            deps["can_delete"] = False
            deps["block_reason"] = "This interview belongs to a protected candidate and cannot be deleted."
            return deps
        scorecard_count = db.scalar(select(func.count(InterviewScorecard.id)).where(InterviewScorecard.interview_id == entity_id)) or 0
        rec_count = db.scalar(select(func.count(InterviewRecording.id)).where(InterviewRecording.interview_id == entity_id)) or 0
        deps["related_counts"] = {
            "scorecards": scorecard_count,
            "recordings": rec_count,
        }

    return deps


def mark_entity(
    db: Session,
    entity_type: str,
    entity_id: int,
    tag: str,
    notes: str | None,
    user: User,
) -> DemoRecordMetadata:
    disp = get_entity_display_info(db, entity_type, entity_id)
    if not disp:
        raise ValueError(f"{entity_type.capitalize()} with ID {entity_id} does not exist.")

    if entity_type == "candidate":
        cand = db.get(Candidate, entity_id)
        if is_protected_user(cand.user if cand else None) and "sahil" in (cand.user.email if cand and cand.user else "").lower():
            raise ValueError("Sahil's primary real account cannot be marked as demo data.")

    meta = db.scalar(
        select(DemoRecordMetadata).where(
            DemoRecordMetadata.entity_type == entity_type,
            DemoRecordMetadata.entity_id == entity_id,
        )
    )
    if meta:
        meta.tag = tag
        if notes is not None:
            meta.notes = notes
        meta.updated_at = utc_now()
    else:
        meta = DemoRecordMetadata(
            entity_type=entity_type,
            entity_id=entity_id,
            tag=tag,
            is_kept=False,
            is_archived=False,
            notes=notes,
            marked_by_user_id=user.id,
            created_at=utc_now(),
            updated_at=utc_now(),
        )
        db.add(meta)

    db.flush()
    log_audit(db, "mark", entity_type, entity_id, user.id, {"tag": tag, "notes": notes})
    db.commit()
    db.refresh(meta)
    return meta


def unmark_entity(db: Session, meta_id: int, user: User) -> bool:
    meta = db.get(DemoRecordMetadata, meta_id)
    if not meta:
        raise ValueError("Demo record metadata not found.")

    entity_type = meta.entity_type
    entity_id = meta.entity_id
    db.delete(meta)
    db.flush()
    log_audit(db, "unmark", entity_type, entity_id, user.id, {"previous_tag": meta.tag})
    db.commit()
    return True


def toggle_keep(db: Session, meta_id: int, is_kept: bool, user: User) -> DemoRecordMetadata:
    meta = db.get(DemoRecordMetadata, meta_id)
    if not meta:
        raise ValueError("Demo record metadata not found.")
    meta.is_kept = is_kept
    meta.updated_at = utc_now()
    db.flush()
    log_audit(db, "keep" if is_kept else "unkeep", meta.entity_type, meta.entity_id, user.id, {"is_kept": is_kept})
    db.commit()
    db.refresh(meta)
    return meta


def toggle_archive(db: Session, meta_ids: list[int], archive: bool, user: User) -> list[int]:
    updated_ids = []
    for meta_id in meta_ids:
        meta = db.get(DemoRecordMetadata, meta_id)
        if not meta:
            continue
        meta.is_archived = archive
        meta.archived_at = utc_now() if archive else None
        meta.updated_at = utc_now()
        updated_ids.append(meta_id)
        log_audit(db, "archive" if archive else "restore", meta.entity_type, meta.entity_id, user.id, {"is_archived": archive})

    db.commit()
    return updated_ids


def safe_permanent_delete(db: Session, meta: DemoRecordMetadata, user: User) -> None:
    entity_type = meta.entity_type
    entity_id = meta.entity_id

    if meta.is_kept:
        raise ValueError(f"Cannot delete record '{entity_type} #{entity_id}' because it is marked as Kept. Remove Keep status first.")

    deps = inspect_entity_dependencies(db, entity_type, entity_id)
    if deps.get("is_protected") or not deps.get("can_delete"):
        raise ValueError(deps.get("block_reason") or "Cannot delete protected record.")

    if entity_type == "application":
        app = db.get(Application, entity_id)
        if app:
            db.execute(delete(AssessmentAssignment).where(AssessmentAssignment.application_id == entity_id))
            db.execute(delete(Interview).where(Interview.application_id == entity_id))
            db.execute(delete(JobOffer).where(JobOffer.application_id == entity_id))
            db.execute(delete(JoiningRecord).where(JoiningRecord.application_id == entity_id))
            db.execute(delete(OnboardingDocument).where(OnboardingDocument.application_id == entity_id))
            db.execute(delete(ApplicationStatusHistory).where(ApplicationStatusHistory.application_id == entity_id))
            db.execute(delete(ResumeAnalysis).where(ResumeAnalysis.application_id == entity_id))
            db.delete(app)

    elif entity_type == "candidate":
        cand = db.get(Candidate, entity_id)
        if cand:
            user_to_delete = cand.user
            app_ids = db.scalars(select(Application.id).where(Application.candidate_id == entity_id)).all()
            for aid in app_ids:
                db.execute(delete(AssessmentAssignment).where(AssessmentAssignment.application_id == aid))
                db.execute(delete(Interview).where(Interview.application_id == aid))
                db.execute(delete(JobOffer).where(JobOffer.application_id == aid))
                db.execute(delete(JoiningRecord).where(JoiningRecord.application_id == aid))
                db.execute(delete(OnboardingDocument).where(OnboardingDocument.application_id == aid))
                db.execute(delete(ApplicationStatusHistory).where(ApplicationStatusHistory.application_id == aid))
                db.execute(delete(ResumeAnalysis).where(ResumeAnalysis.application_id == aid))
            db.execute(delete(Application).where(Application.candidate_id == entity_id))
            db.execute(delete(CandidateSkill).where(CandidateSkill.candidate_id == entity_id))
            db.execute(delete(CandidateNotification).where(CandidateNotification.candidate_id == entity_id))
            db.execute(delete(TalentPoolRecord).where(TalentPoolRecord.candidate_id == entity_id))
            db.execute(delete(SavedJob).where(SavedJob.candidate_id == entity_id))
            db.execute(delete(Resume).where(Resume.candidate_id == entity_id))
            db.execute(delete(ResumeStudioDocument).where(ResumeStudioDocument.candidate_id == entity_id))
            db.delete(cand)
            if user_to_delete and not is_protected_user(user_to_delete):
                db.delete(user_to_delete)

    elif entity_type == "job":
        job = db.get(Job, entity_id)
        if job:
            app_ids = db.scalars(select(Application.id).where(Application.job_id == entity_id)).all()
            for aid in app_ids:
                db.execute(delete(AssessmentAssignment).where(AssessmentAssignment.application_id == aid))
                db.execute(delete(Interview).where(Interview.application_id == aid))
                db.execute(delete(JobOffer).where(JobOffer.application_id == aid))
                db.execute(delete(JoiningRecord).where(JoiningRecord.application_id == aid))
                db.execute(delete(OnboardingDocument).where(OnboardingDocument.application_id == aid))
                db.execute(delete(ApplicationStatusHistory).where(ApplicationStatusHistory.application_id == aid))
                db.execute(delete(ResumeAnalysis).where(ResumeAnalysis.application_id == aid))
            db.execute(delete(Application).where(Application.job_id == entity_id))
            db.execute(delete(Assessment).where(Assessment.job_id == entity_id))
            db.execute(delete(JobSkill).where(JobSkill.job_id == entity_id))
            db.execute(delete(SavedJob).where(SavedJob.job_id == entity_id))
            db.delete(job)

    elif entity_type == "assessment":
        ass = db.get(Assessment, entity_id)
        if ass:
            db.execute(delete(AssessmentAssignment).where(AssessmentAssignment.assessment_id == entity_id))
            db.delete(ass)

    elif entity_type == "interview":
        itv = db.get(Interview, entity_id)
        if itv:
            db.execute(delete(InterviewScorecard).where(InterviewScorecard.interview_id == entity_id))
            db.execute(delete(InterviewRecording).where(InterviewRecording.interview_id == entity_id))
            db.delete(itv)

    db.delete(meta)
    db.flush()
    log_audit(db, "delete", entity_type, entity_id, user.id, {"permanent": True})


def delete_records(
    db: Session,
    meta_ids: list[int],
    user: User,
    permanent: bool = False,
) -> dict[str, Any]:
    deleted_ids = []
    skipped_ids = []
    errors = []

    for meta_id in meta_ids:
        meta = db.get(DemoRecordMetadata, meta_id)
        if not meta:
            skipped_ids.append(meta_id)
            continue
        if meta.is_kept:
            skipped_ids.append(meta_id)
            errors.append(f"Record {meta.entity_type} #{meta.entity_id} was skipped because it is marked as Kept.")
            continue

        try:
            if not permanent:
                meta.is_archived = True
                meta.archived_at = utc_now()
                meta.updated_at = utc_now()
                log_audit(db, "archive", meta.entity_type, meta.entity_id, user.id, {"soft_deleted": True})
            else:
                safe_permanent_delete(db, meta, user)
            deleted_ids.append(meta_id)
        except Exception as exc:
            db.rollback()
            errors.append(f"Failed to delete {meta.entity_type} #{meta.entity_id}: {str(exc)}")
            continue

    db.commit()
    return {
        "deleted_count": len(deleted_ids),
        "deleted_ids": deleted_ids,
        "skipped_count": len(skipped_ids),
        "skipped_ids": skipped_ids,
        "errors": errors,
    }


def list_records(
    db: Session,
    entity_type: str | None = None,
    tag: str | None = None,
    is_archived: bool | None = None,
    is_kept: bool | None = None,
    search: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> list[dict[str, Any]]:
    query = select(DemoRecordMetadata).order_by(DemoRecordMetadata.created_at.desc())
    if entity_type:
        query = query.where(DemoRecordMetadata.entity_type == entity_type)
    if tag:
        query = query.where(DemoRecordMetadata.tag == tag)
    if is_archived is not None:
        query = query.where(DemoRecordMetadata.is_archived == is_archived)
    if is_kept is not None:
        query = query.where(DemoRecordMetadata.is_kept == is_kept)

    records = db.scalars(query.offset(offset).limit(limit)).all()
    results = []
    for r in records:
        disp = get_entity_display_info(db, r.entity_type, r.entity_id) or {
            "title": f"{r.entity_type.capitalize()} #{r.entity_id}",
            "subtitle": "Record details unavailable",
            "status": "Unknown",
            "created_at": isoformat_utc(r.created_at),
        }
        if search:
            s_low = search.lower()
            if s_low not in disp["title"].lower() and s_low not in disp["subtitle"].lower() and s_low not in (r.notes or "").lower():
                continue

        results.append({
            "id": r.id,
            "entity_type": r.entity_type,
            "entity_id": r.entity_id,
            "tag": r.tag,
            "is_kept": r.is_kept,
            "is_archived": r.is_archived,
            "archived_at": isoformat_utc(r.archived_at),
            "created_at": isoformat_utc(r.created_at),
            "updated_at": isoformat_utc(r.updated_at),
            "notes": r.notes,
            "marked_by": r.marked_by.full_name if r.marked_by else None,
            "display": disp,
        })
    return results


def search_available_entities(
    db: Session,
    entity_type: str,
    search: str | None = None,
    limit: int = 20,
) -> list[dict[str, Any]]:
    marked_ids = set(
        db.scalars(
            select(DemoRecordMetadata.entity_id).where(DemoRecordMetadata.entity_type == entity_type)
        ).all()
    )

    out = []
    if entity_type == "job":
        q = select(Job).order_by(Job.created_at.desc())
        if search:
            q = q.where(Job.title.ilike(f"%{search}%"))
        jobs = db.scalars(q.limit(limit)).all()
        for j in jobs:
            out.append({
                "entity_type": "job",
                "entity_id": j.id,
                "title": j.title,
                "subtitle": f"{j.location or 'Remote'} - {j.company.name if j.company else 'SkillSphere'}",
                "status": j.status,
                "is_already_marked": j.id in marked_ids,
                "is_protected": False,
            })
    elif entity_type == "candidate":
        q = select(Candidate).join(User).order_by(Candidate.id.desc())
        if search:
            q = q.where(or_(User.full_name.ilike(f"%{search}%"), User.email.ilike(f"%{search}%")))
        cands = db.scalars(q.limit(limit)).all()
        for c in cands:
            protected = is_protected_candidate(c)
            out.append({
                "entity_type": "candidate",
                "entity_id": c.id,
                "title": c.user.full_name if c.user else "Candidate",
                "subtitle": c.user.email if c.user else "",
                "status": "Protected" if protected else "Candidate",
                "is_already_marked": c.id in marked_ids,
                "is_protected": protected,
            })
    elif entity_type == "application":
        q = select(Application).join(Candidate).join(User).order_by(Application.id.desc())
        if search:
            q = q.where(or_(User.full_name.ilike(f"%{search}%"), User.email.ilike(f"%{search}%")))
        apps = db.scalars(q.limit(limit)).all()
        for a in apps:
            protected = is_protected_candidate(a.candidate)
            cand_name = a.candidate.user.full_name if a.candidate and a.candidate.user else "Candidate"
            job_title = a.job.title if a.job else "Job"
            out.append({
                "entity_type": "application",
                "entity_id": a.id,
                "title": f"{cand_name} â†’ {job_title}",
                "subtitle": f"Status: {a.status}",
                "status": a.status,
                "is_already_marked": a.id in marked_ids,
                "is_protected": protected,
            })
    elif entity_type == "assessment":
        q = select(Assessment).order_by(Assessment.created_at.desc())
        if search:
            q = q.where(Assessment.title.ilike(f"%{search}%"))
        assessments = db.scalars(q.limit(limit)).all()
        for a in assessments:
            out.append({
                "entity_type": "assessment",
                "entity_id": a.id,
                "title": a.title,
                "subtitle": f"{a.total_questions} questions â€¢ {a.duration_minutes}m",
                "status": a.status,
                "is_already_marked": a.id in marked_ids,
                "is_protected": False,
            })
    elif entity_type == "interview":
        q = select(Interview).order_by(Interview.id.desc())
        interviews = db.scalars(q.limit(limit)).all()
        for i in interviews:
            protected = is_protected_candidate(i.candidate)
            cand_name = i.candidate.user.full_name if i.candidate and i.candidate.user else "Candidate"
            job_title = i.job.title if i.job else "Job"
            out.append({
                "entity_type": "interview",
                "entity_id": i.id,
                "title": f"{cand_name} for {job_title}",
                "subtitle": f"{i.interview_type} â€¢ {i.status}",
                "status": i.status,
                "is_already_marked": i.id in marked_ids,
                "is_protected": protected,
            })

    return out
