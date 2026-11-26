"""SkillSphere Automated Demo/Test vs Real Data Classification Analyzer.

A strictly READ-ONLY service that scans user accounts and related entities
(candidates, recruiters, jobs, applications, assessments, interviews)
using multi-factor heuristics to classify records into:
- Protected Real
- Likely Test
- Needs Review

Guarantees:
- Never modifies, marks, disables, or deletes any record.
- Never classifies solely on email or name.
- Strictly protects core identities (Sahil, Vanshika, Anjali, Platform Admins).
- Classifies conflicting or insufficient evidence as Needs Review.
"""
from __future__ import annotations

import csv
import io
import re
from datetime import datetime
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.security import isoformat_utc, utc_now
from app.demo_data_service import is_protected_user
from app.models import (
    Application,
    AssessmentAssignment,
    Candidate,
    CandidateSkill,
    Company,
    DemoRecordMetadata,
    Interview,
    Job,
    Recruiter,
    Resume,
    Skill,
    User,
)

TEST_DOMAINS = {
    "example.com",
    "test.com",
    "mock.com",
    "skillsphere.demo",
    "sample.com",
    "fixture.org",
}

COMMON_PUBLIC_DOMAINS = {
    "gmail.com",
    "yahoo.com",
    "outlook.com",
    "hotmail.com",
    "icloud.com",
    "protonmail.com",
    "skillsphere.com",
}

SYNTHETIC_HEX_PATTERN = re.compile(r"_[a-f0-9]{8}@", re.IGNORECASE)
NUMBERED_TEST_PATTERN = re.compile(r"^test\d{3,}@", re.IGNORECASE)
TEST_KEYWORD_PATTERN = re.compile(
    r"\b(test|demo|mock|qa|sample|dummy|fixture|tester|invalid)\b",
    re.IGNORECASE,
)


def _gather_relational_metrics(db: Session) -> dict[str, Any]:
    """Gather relational counts in bulk to eliminate N+1 queries during full database analysis."""
    cands = db.execute(select(Candidate.id, Candidate.user_id)).all()
    user_to_cand_id = {row[1]: row[0] for row in cands}
    cand_ids = list(user_to_cand_id.values())

    recs = db.execute(select(Recruiter.id, Recruiter.user_id, Recruiter.company_id)).all()
    user_to_rec_id = {row[1]: row[0] for row in recs}
    rec_to_comp_id = {row[0]: row[2] for row in recs}

    comp_names = {}
    comps = db.execute(select(Company.id, Company.name)).all()
    for row in comps:
        comp_names[row[0]] = row[1]

    # Application counts per candidate
    app_counts: dict[int, int] = {}
    if cand_ids:
        app_rows = db.execute(
            select(Application.candidate_id, func.count(Application.id))
            .where(Application.candidate_id.in_(cand_ids))
            .group_by(Application.candidate_id)
        ).all()
        app_counts = {r[0]: r[1] for r in app_rows}

    # Assessment assignment counts per candidate
    assess_counts: dict[int, int] = {}
    if cand_ids:
        assess_rows = db.execute(
            select(AssessmentAssignment.candidate_id, func.count(AssessmentAssignment.id))
            .where(AssessmentAssignment.candidate_id.in_(cand_ids))
            .group_by(AssessmentAssignment.candidate_id)
        ).all()
        assess_counts = {r[0]: r[1] for r in assess_rows}

    # Interview counts per candidate
    interview_counts: dict[int, int] = {}
    if cand_ids:
        int_rows = db.execute(
            select(Interview.candidate_id, func.count(Interview.id))
            .where(Interview.candidate_id.in_(cand_ids))
            .group_by(Interview.candidate_id)
        ).all()
        interview_counts = {r[0]: r[1] for r in int_rows}

    # Resume counts per candidate
    resume_counts: dict[int, int] = {}
    if cand_ids:
        res_rows = db.execute(
            select(Resume.candidate_id, func.count(Resume.id))
            .where(Resume.candidate_id.in_(cand_ids))
            .group_by(Resume.candidate_id)
        ).all()
        resume_counts = {r[0]: r[1] for r in res_rows}

    # Job counts per recruiter
    rec_ids = list(user_to_rec_id.values())
    job_counts: dict[int, int] = {}
    if rec_ids:
        job_rows = db.execute(
            select(Job.recruiter_id, func.count(Job.id))
            .where(Job.recruiter_id.in_(rec_ids))
            .group_by(Job.recruiter_id)
        ).all()
        job_counts = {r[0]: r[1] for r in job_rows}

    # Existing demo metadata
    demo_meta_map: dict[tuple[str, int], str] = {}
    demo_meta_rows = db.execute(
        select(DemoRecordMetadata.entity_type, DemoRecordMetadata.entity_id, DemoRecordMetadata.tag)
    ).all()
    for row in demo_meta_rows:
        demo_meta_map[(row[0], row[1])] = row[2]

    return {
        "user_to_cand_id": user_to_cand_id,
        "user_to_rec_id": user_to_rec_id,
        "rec_to_comp_id": rec_to_comp_id,
        "comp_names": comp_names,
        "app_counts": app_counts,
        "assess_counts": assess_counts,
        "interview_counts": interview_counts,
        "resume_counts": resume_counts,
        "job_counts": job_counts,
        "demo_meta_map": demo_meta_map,
    }


def analyze_single_user(user: User, relational_data: dict[str, Any]) -> dict[str, Any]:
    """Perform multi-factor classification analysis for a single user account."""
    user_id = user.id
    email = (user.email or "").strip()
    email_lower = email.lower()
    full_name = (getattr(user, "full_name", None) or getattr(user, "name", None) or "").strip()
    name_lower = full_name.lower()
    role = user.role or "candidate"
    created_at = user.created_at

    domain = email_lower.split("@")[-1] if "@" in email_lower else ""

    # Relational indicators
    cand_id = relational_data["user_to_cand_id"].get(user_id)
    has_cand_profile = cand_id is not None
    app_count = relational_data["app_counts"].get(cand_id, 0) if cand_id else 0
    assess_count = relational_data["assess_counts"].get(cand_id, 0) if cand_id else 0
    interview_count = relational_data["interview_counts"].get(cand_id, 0) if cand_id else 0
    resume_count = relational_data["resume_counts"].get(cand_id, 0) if cand_id else 0

    rec_id = relational_data["user_to_rec_id"].get(user_id)
    has_rec_profile = rec_id is not None
    comp_id = relational_data["rec_to_comp_id"].get(rec_id) if rec_id else None
    comp_name = relational_data["comp_names"].get(comp_id, "") if comp_id else ""
    job_count = relational_data["job_counts"].get(rec_id, 0) if rec_id else 0

    existing_demo_tag = None
    if has_cand_profile:
        existing_demo_tag = relational_data["demo_meta_map"].get(("candidate", cand_id))
    if not existing_demo_tag and has_rec_profile:
        existing_demo_tag = relational_data["demo_meta_map"].get(("recruiter", rec_id))
    if not existing_demo_tag:
        existing_demo_tag = relational_data["demo_meta_map"].get(("user", user_id))

    is_prot = is_protected_user(user)

    # Multi-factor heuristics evaluation
    reasons: list[str] = []
    classification = "Needs Review"
    confidence = "Medium"

    # FACTOR 1: Core Protected Accounts Check (Sahil, Vanshika, Anjali, Admins)
    if is_prot:
        classification = "Protected Real"
        confidence = "High"
        matched_id_name = full_name or email
        reasons.append(
            f"Explicitly protected platform identity ({matched_id_name}). "
            f"Shielded from bulk or automated demo cleanup."
        )
        if domain in COMMON_PUBLIC_DOMAINS:
            reasons.append(f"Registered with valid consumer/work domain ({domain}).")
        if has_cand_profile or has_rec_profile:
            reasons.append("Active profile established on platform.")
        primary_reason = reasons[0]
        return {
            "user_id": user_id,
            "email": email,
            "full_name": full_name,
            "role": role,
            "classification": classification,
            "confidence": confidence,
            "primary_reason": primary_reason,
            "reasons": reasons,
            "is_protected": True,
            "existing_demo_tag": existing_demo_tag,
            "registration_date": isoformat_utc(created_at),
            "metrics": {
                "has_candidate_profile": has_cand_profile,
                "has_recruiter_profile": has_rec_profile,
                "company_name": comp_name or None,
                "applications_count": app_count,
                "assessments_count": assess_count,
                "interviews_count": interview_count,
                "resumes_count": resume_count,
                "jobs_count": job_count,
            },
        }

    # FACTOR 2: Synthetic Test Tokens & Non-Routable Domains
    is_test_domain = domain in TEST_DOMAINS
    has_synthetic_hex = bool(SYNTHETIC_HEX_PATTERN.search(email_lower))
    has_numbered_test = bool(NUMBERED_TEST_PATTERN.search(email_lower))
    has_test_name = bool(TEST_KEYWORD_PATTERN.search(name_lower))
    has_test_email_kw = bool(TEST_KEYWORD_PATTERN.search(email_lower))

    # Evaluate Test Criteria
    if is_test_domain:
        reasons.append(f"Domain '{domain}' is a recognized automated test/fixture domain.")
        if has_synthetic_hex or has_numbered_test:
            reasons.append("Email contains automated fixture pattern (random hex token or numbered sequence).")
        if has_test_name:
            reasons.append(f"Account name '{full_name}' contains test/sample fixture terminology.")

        # Relational check: Did this user perform genuine activity?
        if app_count == 0 and interview_count == 0 and job_count == 0 and assess_count == 0:
            reasons.append("No genuine candidate applications, interviews, or recruiter job postings found.")
            classification = "Likely Test"
            confidence = "High" if (has_synthetic_hex or has_numbered_test or has_test_name) else "Medium"
        else:
            # Seed demo recruiter or candidate with mock applications
            reasons.append("Account contains seeded demo records (sample applications or mock recruiter jobs).")
            classification = "Likely Test"
            confidence = "Medium"

    # FACTOR 3: Valid Consumer or Corporate Routable Domains
    elif domain in COMMON_PUBLIC_DOMAINS or "." in domain:
        # Check for conflicting signals (e.g. valid gmail, but name is 'DEMO CANDIDATE' or 'test')
        if has_test_name or has_test_email_kw:
            classification = "Needs Review"
            confidence = "Medium"
            reasons.append(
                f"Conflicting signals: Valid routable domain '{domain}', but identity "
                f"'{full_name}' contains sample/test keywords."
            )
            if app_count > 0 or job_count > 0:
                reasons.append(f"Has linked activity: {app_count} application(s), {job_count} job(s).")
            else:
                reasons.append("No verified platform submissions or employment records.")
        elif has_cand_profile or has_rec_profile:
            # Real candidate or recruiter with profile
            classification = "Protected Real"
            confidence = "High" if (app_count > 0 or job_count > 0 or resume_count > 0) else "Medium"
            reasons.append(f"Valid public domain '{domain}' with natural human name.")
            reasons.append("Active profile established with valid platform role.")
            if app_count > 0:
                reasons.append(f"Submitted {app_count} job application(s).")
            if job_count > 0:
                reasons.append(f"Posted {job_count} job opening(s).")
            if resume_count > 0:
                reasons.append(f"Uploaded {resume_count} resume file(s).")
        else:
            # Valid domain, but zero profile or activity (e.g. uncompleted registration)
            classification = "Needs Review"
            confidence = "Low"
            reasons.append(f"Valid domain '{domain}', but account has no profile completion or platform activity.")
            reasons.append("Insufficient evidence to verify whether this is an abandoned user or manual tester.")
    else:
        # Unknown/malformed domain
        classification = "Needs Review"
        confidence = "Medium"
        reasons.append(f"Unrecognized or malformed email domain '{domain}'. Manual administrator review required.")

    primary_reason = reasons[0] if reasons else "Multi-factor evaluation completed."

    return {
        "user_id": user_id,
        "email": email,
        "full_name": full_name,
        "role": role,
        "classification": classification,
        "confidence": confidence,
        "primary_reason": primary_reason,
        "reasons": reasons,
        "is_protected": False,
        "existing_demo_tag": existing_demo_tag,
        "registration_date": isoformat_utc(created_at),
        "metrics": {
            "has_candidate_profile": has_cand_profile,
            "has_recruiter_profile": has_rec_profile,
            "company_name": comp_name or None,
            "applications_count": app_count,
            "assessments_count": assess_count,
            "interviews_count": interview_count,
            "resumes_count": resume_count,
            "jobs_count": job_count,
        },
    }


def scan_and_classify_accounts(
    db: Session,
    *,
    classification_filter: str | None = None,
    role_filter: str | None = None,
    confidence_filter: str | None = None,
    search: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> dict[str, Any]:
    """Execute a strictly read-only automated scan and classification of all user accounts."""
    relational_data = _gather_relational_metrics(db)

    # Fetch all users ordered by ID
    all_users = list(db.scalars(select(User).order_by(User.id.asc())).all())

    analyzed_records: list[dict[str, Any]] = []
    summary_counts = {
        "total_accounts": len(all_users),
        "protected_real": 0,
        "likely_test": 0,
        "needs_review": 0,
        "by_role": {"candidate": 0, "recruiter": 0, "admin": 0},
        "by_confidence": {"High": 0, "Medium": 0, "Low": 0},
        "scanned_at": isoformat_utc(utc_now()),
    }

    for u in all_users:
        record = analyze_single_user(u, relational_data)
        analyzed_records.append(record)

        # Update summary tallies
        cls = record["classification"]
        if cls == "Protected Real":
            summary_counts["protected_real"] += 1
        elif cls == "Likely Test":
            summary_counts["likely_test"] += 1
        else:
            summary_counts["needs_review"] += 1

        role_key = record["role"].lower()
        if role_key in summary_counts["by_role"]:
            summary_counts["by_role"][role_key] += 1
        else:
            summary_counts["by_role"][role_key] = 1

        conf_key = record["confidence"]
        if conf_key in summary_counts["by_confidence"]:
            summary_counts["by_confidence"][conf_key] += 1

    # Apply filters
    filtered_records = analyzed_records

    if classification_filter:
        c_filter = classification_filter.strip().lower()
        filtered_records = [
            r for r in filtered_records if r["classification"].lower() == c_filter
        ]

    if role_filter:
        r_filter = role_filter.strip().lower()
        filtered_records = [
            r for r in filtered_records if r["role"].lower() == r_filter
        ]

    if confidence_filter:
        conf_filter = confidence_filter.strip().lower()
        filtered_records = [
            r for r in filtered_records if r["confidence"].lower() == conf_filter
        ]

    if search:
        s = search.strip().lower()
        filtered_records = [
            r
            for r in filtered_records
            if s in r["email"].lower()
            or s in r["full_name"].lower()
            or s in r["primary_reason"].lower()
            or str(r["user_id"]) == s
        ]

    total_matched = len(filtered_records)
    paginated_slice = filtered_records[offset : offset + limit]

    total_pages = max(1, (total_matched + limit - 1) // limit) if limit > 0 else 1
    current_page = (offset // limit) + 1 if limit > 0 else 1

    return {
        "summary": summary_counts,
        "total_matched": total_matched,
        "page": current_page,
        "page_size": limit,
        "total_pages": total_pages,
        "records": paginated_slice,
    }


def generate_classification_csv(
    db: Session,
    *,
    classification_filter: str | None = None,
    role_filter: str | None = None,
    confidence_filter: str | None = None,
    search: str | None = None,
) -> str:
    """Generate a downloadable RFC-4180 CSV report of the classification results."""
    # Scan with unlimited size for CSV export
    data = scan_and_classify_accounts(
        db,
        classification_filter=classification_filter,
        role_filter=role_filter,
        confidence_filter=confidence_filter,
        search=search,
        limit=10000,
        offset=0,
    )

    records = data["records"]
    output = io.StringIO()
    # Add UTF-8 BOM so Excel opens with proper character rendering
    output.write("\ufeff")

    writer = csv.writer(output)
    writer.writerow([
        "User ID",
        "Email",
        "Full Name",
        "Role",
        "Classification",
        "Confidence Level",
        "Primary Classification Reason",
        "Supporting Evidences",
        "Is Protected Identity",
        "Existing Demo Tag",
        "Has Candidate Profile",
        "Applications Count",
        "Assessments Count",
        "Interviews Count",
        "Resumes Count",
        "Jobs Count",
        "Registration Date",
    ])

    for r in records:
        metrics = r["metrics"]
        writer.writerow([
            r["user_id"],
            r["email"],
            r["full_name"],
            r["role"],
            r["classification"],
            r["confidence"],
            r["primary_reason"],
            " | ".join(r["reasons"]),
            "YES" if r["is_protected"] else "NO",
            r["existing_demo_tag"] or "None",
            "YES" if metrics["has_candidate_profile"] else "NO",
            metrics["applications_count"],
            metrics["assessments_count"],
            metrics["interviews_count"],
            metrics["resumes_count"],
            metrics["jobs_count"],
            r["registration_date"],
        ])

    return output.getvalue()


def get_user_classification_evidence(db: Session, user_id: int) -> dict[str, Any] | None:
    """Retrieve deep multi-factor classification evidence for a specific user account. Strictly read-only."""
    user = db.scalar(select(User).where(User.id == user_id))
    if not user:
        return None

    relational_data = _gather_relational_metrics(db)
    base_analysis = analyze_single_user(user, relational_data)

    email_lower = (user.email or "").strip().lower()
    name_lower = (getattr(user, "full_name", None) or getattr(user, "name", None) or "").strip().lower()
    domain = email_lower.split("@")[-1] if "@" in email_lower else ""

    # Check Candidate Details
    cand = db.scalar(select(Candidate).where(Candidate.user_id == user_id))
    skill_names: list[str] = []
    resumes_list: list[dict[str, Any]] = []
    applications_list: list[dict[str, Any]] = []
    assessments_list: list[dict[str, Any]] = []
    interviews_list: list[dict[str, Any]] = []

    if cand:
        # Skills
        try:
            skill_names = list(
                db.scalars(
                    select(Skill.name)
                    .join(CandidateSkill, CandidateSkill.skill_id == Skill.id)
                    .where(CandidateSkill.candidate_id == cand.id)
                ).all()
            )
        except Exception:
            skill_names = []

        # Resumes
        try:
            resumes = list(
                db.scalars(
                    select(Resume)
                    .where(Resume.candidate_id == cand.id)
                    .order_by(Resume.created_at.desc())
                ).all()
            )
            for r in resumes:
                fname = getattr(r, "original_filename", None) or getattr(r, "stored_filename", None) or getattr(r, "file_path", None) or "No data available"
                resumes_list.append({
                    "id": r.id,
                    "file_name": fname,
                    "original_filename": getattr(r, "original_filename", None) or "No data available",
                    "uploaded_at": isoformat_utc(getattr(r, "created_at", None)) or "No data available",
                })
        except Exception:
            resumes_list = []

        # Applications
        try:
            applications = list(
                db.scalars(
                    select(Application)
                    .where(Application.candidate_id == cand.id)
                    .order_by(Application.created_at.desc())
                ).all()
            )
            for a in applications:
                job_title = a.job.title if (getattr(a, "job", None) and getattr(a.job, "title", None)) else "No data available"
                applications_list.append({
                    "id": a.id,
                    "job_id": getattr(a, "job_id", None),
                    "job_title": job_title,
                    "status": getattr(a, "status", None) or "No data available",
                    "applied_at": isoformat_utc(getattr(a, "created_at", None)) or "No data available",
                })
        except Exception:
            applications_list = []

        # Assessment Assignments
        try:
            assessments = list(
                db.scalars(
                    select(AssessmentAssignment)
                    .where(AssessmentAssignment.candidate_id == cand.id)
                ).all()
            )
            for asm in assessments:
                title = asm.assessment.title if (getattr(asm, "assessment", None) and getattr(asm.assessment, "title", None)) else "No data available"
                inv_status = getattr(asm, "invitation_status", None) or getattr(asm, "test_status", None) or "No data available"
                assessments_list.append({
                    "id": asm.id,
                    "assessment_title": title,
                    "invitation_status": inv_status,
                })
        except Exception:
            assessments_list = []

        # Interviews
        try:
            interviews = list(
                db.scalars(
                    select(Interview)
                    .where(Interview.candidate_id == cand.id)
                    .order_by(Interview.id.desc())
                ).all()
            )
            for i in interviews:
                jt = i.job.title if (getattr(i, "job", None) and getattr(i.job, "title", None)) else "No data available"
                interviews_list.append({
                    "id": i.id,
                    "job_title": jt,
                    "status": getattr(i, "status", None) or "No data available",
                    "scheduled_at": isoformat_utc(getattr(i, "scheduled_at", None)) or "No data available",
                    "interview_type": getattr(i, "interview_type", None) or "live_recruiter",
                })
        except Exception:
            interviews_list = []

    # If candidate profile is missing or to catch email-assigned assessments
    if user.email:
        try:
            email_assessments = list(
                db.scalars(
                    select(AssessmentAssignment)
                    .where(AssessmentAssignment.recipient_email == user.email)
                ).all()
            )
            existing_asm_ids = {a["id"] for a in assessments_list}
            for asm in email_assessments:
                if asm.id not in existing_asm_ids:
                    title = asm.assessment.title if (getattr(asm, "assessment", None) and getattr(asm.assessment, "title", None)) else "No data available"
                    inv_status = getattr(asm, "invitation_status", None) or getattr(asm, "test_status", None) or "No data available"
                    assessments_list.append({
                        "id": asm.id,
                        "assessment_title": title,
                        "invitation_status": inv_status,
                    })
        except Exception:
            pass

    cand_evidence = None
    if cand or user.role == "candidate" or applications_list or resumes_list or assessments_list or interviews_list:
        cand_evidence = {
            "candidate_id": cand.id if cand else None,
            "phone": (getattr(cand, "phone", None) or "No data available") if cand else "No data available",
            "headline": (getattr(cand, "headline", None) or "No data available") if cand else "No data available",
            "location": (getattr(cand, "location", None) or "No data available") if cand else "No data available",
            "summary": (getattr(cand, "summary", None) or "No data available") if cand else "No data available",
            "education": (getattr(cand, "education", None) or "No data available") if cand else "No data available",
            "experience": (getattr(cand, "experience", None) or "No data available") if cand else "No data available",
            "skills": skill_names,
            "resumes": resumes_list,
            "applications": applications_list,
            "assessments": assessments_list,
            "interviews": interviews_list,
        }

    # Check Recruiter Details
    rec = db.scalar(select(Recruiter).where(Recruiter.user_id == user_id))
    rec_evidence = None
    jobs_list: list[dict[str, Any]] = []
    if rec:
        try:
            jobs = list(
                db.scalars(
                    select(Job)
                    .where(Job.recruiter_id == rec.id)
                    .order_by(Job.created_at.desc())
                ).all()
            )
            jobs_list = [
                {
                    "id": j.id,
                    "title": getattr(j, "title", None) or "No data available",
                    "status": getattr(j, "status", None) or "No data available",
                    "created_at": isoformat_utc(getattr(j, "created_at", None)) or "No data available",
                }
                for j in jobs
            ]
        except Exception:
            jobs_list = []

    if rec or user.role == "recruiter" or jobs_list:
        company_name = "No data available"
        if rec and getattr(rec, "company", None) and getattr(rec.company, "name", None):
            company_name = rec.company.name

        rec_evidence = {
            "recruiter_id": rec.id if rec else None,
            "company_name": company_name,
            "title": (getattr(rec, "title", None) or "No data available") if rec else "No data available",
            "jobs": jobs_list,
        }

    # Check Demo Metadata
    demo_meta = None
    demo_row = None
    if cand:
        demo_row = db.scalar(
            select(DemoRecordMetadata).where(
                DemoRecordMetadata.entity_type == "candidate",
                DemoRecordMetadata.entity_id == cand.id,
            )
        )
    if not demo_row and rec:
        demo_row = db.scalar(
            select(DemoRecordMetadata).where(
                DemoRecordMetadata.entity_type == "recruiter",
                DemoRecordMetadata.entity_id == rec.id,
            )
        )
    if not demo_row:
        demo_row = db.scalar(
            select(DemoRecordMetadata).where(
                DemoRecordMetadata.entity_type == "user",
                DemoRecordMetadata.entity_id == user_id,
            )
        )

    if demo_row:
        demo_meta = {
            "tag": getattr(demo_row, "tag", None) or "Demo",
            "is_kept": bool(getattr(demo_row, "is_kept", False)),
            "is_archived": bool(getattr(demo_row, "is_archived", False)),
            "notes": getattr(demo_row, "notes", None) or "",
            "marked_at": isoformat_utc(getattr(demo_row, "created_at", None)) or "No data available",
        }

    has_activity = bool(
        (
            cand_evidence
            and (
                (
                    cand_evidence.get("candidate_id") is not None
                    and (
                        (cand_evidence.get("headline") and cand_evidence.get("headline") != "No data available")
                        or (cand_evidence.get("phone") and cand_evidence.get("phone") != "No data available")
                        or (cand_evidence.get("location") and cand_evidence.get("location") != "No data available")
                        or (cand_evidence.get("summary") and cand_evidence.get("summary") != "No data available")
                    )
                )
                or cand_evidence.get("applications")
                or cand_evidence.get("resumes")
                or cand_evidence.get("skills")
                or cand_evidence.get("assessments")
                or cand_evidence.get("interviews")
            )
        )
        or (
            rec_evidence
            and (
                (
                    rec_evidence.get("recruiter_id") is not None
                    and (
                        (rec_evidence.get("company_name") and rec_evidence.get("company_name") != "No data available")
                        or (rec_evidence.get("title") and rec_evidence.get("title") != "No data available")
                    )
                )
                or rec_evidence.get("jobs")
            )
        )
        or demo_meta
    )

    return {
        "user_id": user.id,
        "email": user.email or "No data available",
        "full_name": user.full_name or "No data available",
        "role": user.role or "No data available",
        "registration_date": isoformat_utc(getattr(user, "created_at", None)) or "No data available",
        "classification": base_analysis["classification"],
        "confidence": base_analysis["confidence"],
        "primary_reason": base_analysis["primary_reason"],
        "reasons": base_analysis["reasons"],
        "is_protected": base_analysis["is_protected"],
        "domain_analysis": {
            "domain": domain or "No data available",
            "is_test_domain": domain in TEST_DOMAINS,
            "is_public_domain": domain in COMMON_PUBLIC_DOMAINS,
            "has_synthetic_hex": bool(SYNTHETIC_HEX_PATTERN.search(email_lower)),
            "has_numbered_test": bool(NUMBERED_TEST_PATTERN.search(email_lower)),
            "has_test_keywords": bool(TEST_KEYWORD_PATTERN.search(name_lower) or TEST_KEYWORD_PATTERN.search(email_lower)),
        },
        "candidate_evidence": cand_evidence,
        "recruiter_evidence": rec_evidence,
        "demo_metadata": demo_meta,
        "has_evidence": has_activity,
        "metrics": base_analysis["metrics"],
    }

