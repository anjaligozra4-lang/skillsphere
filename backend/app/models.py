from datetime import datetime, timezone
from enum import Enum

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    Integer,
    JSON,
    Numeric,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class UserRole(str, Enum):
    candidate = "candidate"
    recruiter = "recruiter"
    admin = "admin"


class ApplicationStatus(str, Enum):
    applied = "applied"
    under_review = "under_review"
    screening = "screening"
    shortlisted = "shortlisted"
    assessment = "assessment"
    assessment_passed = "assessment_passed"
    interview = "interview"
    interview_passed = "interview_passed"
    next_round = "next_round"
    selected = "selected"
    offer_sent = "offer_sent"
    offer_accepted = "offer_accepted"
    documents = "documents"
    joining_scheduled = "joining_scheduled"
    accepted = "accepted"
    hired = "hired"
    rejected = "rejected"
    withdrawn = "withdrawn"


VALID_APPLICATION_STATUSES = {status.value for status in ApplicationStatus}
RECRUITER_SETTABLE_STATUSES = {
    "applied",
    "under_review",
    "screening",
    "shortlisted",
    "assessment",
    "assessment_passed",
    "interview",
    "interview_passed",
    "next_round",
    "selected",
    "offer_sent",
    "offer_accepted",
    "documents",
    "joining_scheduled",
    "accepted",
    "hired",
    "rejected",
}
VALID_DIFFICULTIES = {"Easy", "Medium", "Hard"}
VALID_INTERVIEW_MODES = {"online", "in_person", "phone"}
VALID_INTERVIEW_STATUSES = {"scheduled", "rescheduled", "in_progress", "completed", "cancelled", "no_show"}
VALID_INTERVIEW_RECOMMENDATIONS = {"strong_hire", "hire", "hold", "no_hire"}
VALID_NOTIFICATION_STATUSES = {"pending", "sent", "failed"}


class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    role: Mapped[str] = mapped_column(String(20), index=True)
    full_name: Mapped[str] = mapped_column(String(150))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, onupdate=utc_now)

    candidate: Mapped["Candidate | None"] = relationship(back_populates="user", uselist=False)
    recruiter: Mapped["Recruiter | None"] = relationship(back_populates="user", uselist=False)
    support_tickets: Mapped[list["SupportTicket"]] = relationship(
        back_populates="user",
        foreign_keys="SupportTicket.user_id",
        cascade="all, delete-orphan",
    )


class Candidate(Base):
    __tablename__ = "candidates"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), unique=True)
    contact_email: Mapped[str | None] = mapped_column(String(255))
    phone: Mapped[str | None] = mapped_column(String(30))
    headline: Mapped[str | None] = mapped_column(String(255))
    education: Mapped[str | None] = mapped_column(Text)
    experience: Mapped[str | None] = mapped_column(Text)
    projects: Mapped[str | None] = mapped_column(Text)
    certifications: Mapped[str | None] = mapped_column(Text)
    location: Mapped[str | None] = mapped_column(String(150))
    summary: Mapped[str | None] = mapped_column(Text)
    languages: Mapped[str | None] = mapped_column(Text)
    linkedin_url: Mapped[str | None] = mapped_column(String(500))
    portfolio_url: Mapped[str | None] = mapped_column(String(500))
    resume_synced_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    last_resume_sync_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, onupdate=utc_now)

    user: Mapped["User"] = relationship(back_populates="candidate")
    skills: Mapped[list["CandidateSkill"]] = relationship(back_populates="candidate", cascade="all, delete-orphan")
    resumes: Mapped[list["Resume"]] = relationship(back_populates="candidate", cascade="all, delete-orphan")
    resume_studio_documents: Mapped[list["ResumeStudioDocument"]] = relationship(
        back_populates="candidate",
        cascade="all, delete-orphan",
        order_by="ResumeStudioDocument.updated_at.desc(), ResumeStudioDocument.id.desc()",
    )
    resume_studio_suggestions: Mapped[list["ResumeStudioSuggestion"]] = relationship(
        back_populates="candidate",
        cascade="all, delete-orphan",
        order_by="ResumeStudioSuggestion.created_at.desc(), ResumeStudioSuggestion.id.desc()",
    )
    resume_studio_artifacts: Mapped[list["ResumeStudioArtifact"]] = relationship(
        back_populates="candidate",
        cascade="all, delete-orphan",
        order_by="ResumeStudioArtifact.created_at.desc(), ResumeStudioArtifact.id.desc()",
    )
    applications: Mapped[list["Application"]] = relationship(back_populates="candidate")
    notifications: Mapped[list["CandidateNotification"]] = relationship(
        back_populates="candidate",
        cascade="all, delete-orphan",
        order_by="CandidateNotification.created_at.desc(), CandidateNotification.id.desc()",
    )
    chat_messages: Mapped[list["CandidateChatMessage"]] = relationship(
        back_populates="candidate",
        cascade="all, delete-orphan",
        order_by="CandidateChatMessage.created_at.asc(), CandidateChatMessage.id.asc()",
    )
    offers: Mapped[list["JobOffer"]] = relationship(
        back_populates="candidate",
        cascade="all, delete-orphan",
        order_by="JobOffer.created_at.desc(), JobOffer.id.desc()",
    )
    onboarding_documents: Mapped[list["OnboardingDocument"]] = relationship(
        back_populates="candidate",
        cascade="all, delete-orphan",
        order_by="OnboardingDocument.created_at.desc(), OnboardingDocument.id.desc()",
    )
    joining_records: Mapped[list["JoiningRecord"]] = relationship(
        back_populates="candidate",
        cascade="all, delete-orphan",
    )
    talent_pool_entries: Mapped[list["TalentPoolRecord"]] = relationship(
        back_populates="candidate",
        cascade="all, delete-orphan",
    )


class Recruiter(Base):
    __tablename__ = "recruiters"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), unique=True)
    company_id: Mapped[int | None] = mapped_column(ForeignKey("companies.id", ondelete="SET NULL"))
    title: Mapped[str | None] = mapped_column(String(150))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, onupdate=utc_now)
    user: Mapped["User"] = relationship(back_populates="recruiter")
    company: Mapped["Company | None"] = relationship(back_populates="recruiters")
    jobs: Mapped[list["Job"]] = relationship(back_populates="recruiter")
    offers: Mapped[list["JobOffer"]] = relationship(back_populates="recruiter")
    tasks: Mapped[list["RecruiterTask"]] = relationship(back_populates="recruiter", cascade="all, delete-orphan")
    talent_pool_entries: Mapped[list["TalentPoolRecord"]] = relationship(back_populates="recruiter", cascade="all, delete-orphan")


class Company(Base):
    __tablename__ = "companies"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    description: Mapped[str | None] = mapped_column(Text)
    website: Mapped[str | None] = mapped_column(String(255))
    location: Mapped[str | None] = mapped_column(String(150))
    is_approved: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, onupdate=utc_now)
    recruiters: Mapped[list["Recruiter"]] = relationship(back_populates="company")
    jobs: Mapped[list["Job"]] = relationship(back_populates="company")


class Skill(Base):
    __tablename__ = "skills"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(100), unique=True, index=True)
    normalized_name: Mapped[str] = mapped_column(String(100), unique=True, index=True)


class CandidateSkill(Base):
    __tablename__ = "candidate_skills"
    __table_args__ = (UniqueConstraint("candidate_id", "skill_id", name="uq_candidate_skill"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    candidate_id: Mapped[int] = mapped_column(ForeignKey("candidates.id", ondelete="CASCADE"))
    skill_id: Mapped[int] = mapped_column(ForeignKey("skills.id", ondelete="CASCADE"))
    candidate: Mapped["Candidate"] = relationship(back_populates="skills")
    skill: Mapped["Skill"] = relationship()


class Resume(Base):
    __tablename__ = "resumes"
    id: Mapped[int] = mapped_column(primary_key=True)
    candidate_id: Mapped[int] = mapped_column(ForeignKey("candidates.id", ondelete="CASCADE"))
    original_filename: Mapped[str] = mapped_column(String(255))
    stored_filename: Mapped[str] = mapped_column(String(255))
    file_path: Mapped[str] = mapped_column(String(500))
    mime_type: Mapped[str] = mapped_column(String(100))
    extracted_text: Mapped[str | None] = mapped_column(Text)
    page_text: Mapped[str | None] = mapped_column(Text)
    extracted_data: Mapped[str | None] = mapped_column(Text)
    processing_status: Mapped[str] = mapped_column(String(20), default="processed")
    processing_error: Mapped[str | None] = mapped_column(Text)
    is_reviewed: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, onupdate=utc_now)
    candidate: Mapped["Candidate"] = relationship(back_populates="resumes")
    studio_documents: Mapped[list["ResumeStudioDocument"]] = relationship(
        back_populates="source_resume",
        foreign_keys="ResumeStudioDocument.source_resume_id",
    )


class ResumeStudioDocument(Base):
    __tablename__ = "resume_studio_documents"
    __table_args__ = (
        UniqueConstraint("id", "candidate_id", name="uq_rs_document_id_candidate"),
        CheckConstraint("current_version >= 1", name="ck_rs_document_current_version_positive"),
        Index("ix_rs_documents_candidate_updated", "candidate_id", "updated_at"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    candidate_id: Mapped[int] = mapped_column(
        ForeignKey("candidates.id", ondelete="CASCADE"), index=True
    )
    title: Mapped[str] = mapped_column(String(255))
    content: Mapped[dict] = mapped_column(JSON, default=dict)
    selected_template: Mapped[str] = mapped_column(String(80), default="classic")
    source_resume_id: Mapped[int | None] = mapped_column(
        ForeignKey("resumes.id", ondelete="SET NULL"), nullable=True, index=True
    )
    current_version: Mapped[int] = mapped_column(Integer, default=1, server_default="1")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, onupdate=utc_now)

    candidate: Mapped["Candidate"] = relationship(back_populates="resume_studio_documents")
    source_resume: Mapped["Resume | None"] = relationship(
        back_populates="studio_documents",
        foreign_keys=[source_resume_id],
    )
    suggestions: Mapped[list["ResumeStudioSuggestion"]] = relationship(
        back_populates="document",
        cascade="all, delete-orphan",
        foreign_keys="ResumeStudioSuggestion.document_id",
        order_by="ResumeStudioSuggestion.created_at.asc(), ResumeStudioSuggestion.id.asc()",
    )
    artifacts: Mapped[list["ResumeStudioArtifact"]] = relationship(
        back_populates="document",
        cascade="all, delete-orphan",
        foreign_keys="ResumeStudioArtifact.document_id",
        order_by="ResumeStudioArtifact.version.desc(), ResumeStudioArtifact.id.desc()",
    )


class ResumeStudioSuggestion(Base):
    __tablename__ = "resume_studio_suggestions"
    __table_args__ = (
        ForeignKeyConstraint(
            ["document_id", "candidate_id"],
            ["resume_studio_documents.id", "resume_studio_documents.candidate_id"],
            name="fk_rs_suggestion_document_owner",
            ondelete="CASCADE",
        ),
        CheckConstraint(
            "status IN ('pending', 'accepted', 'rejected')",
            name="ck_rs_suggestion_status",
        ),
        Index("ix_rs_suggestions_document_candidate", "document_id", "candidate_id"),
        Index("ix_rs_suggestions_candidate_status", "candidate_id", "status"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    document_id: Mapped[int] = mapped_column(
        ForeignKey("resume_studio_documents.id", ondelete="CASCADE"), index=True
    )
    candidate_id: Mapped[int] = mapped_column(
        ForeignKey("candidates.id", ondelete="CASCADE"), index=True
    )
    section: Mapped[str] = mapped_column(String(80))
    original_text: Mapped[str] = mapped_column(Text)
    suggested_text: Mapped[str] = mapped_column(Text)
    explanation: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(20), default="pending", server_default="pending", index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, onupdate=utc_now)

    document: Mapped["ResumeStudioDocument"] = relationship(
        back_populates="suggestions",
        foreign_keys=[document_id],
        overlaps="candidate,resume_studio_suggestions",
    )
    candidate: Mapped["Candidate"] = relationship(
        back_populates="resume_studio_suggestions",
        foreign_keys=[candidate_id],
        overlaps="document,suggestions",
    )


class ResumeStudioArtifact(Base):
    __tablename__ = "resume_studio_artifacts"
    __table_args__ = (
        ForeignKeyConstraint(
            ["document_id", "candidate_id"],
            ["resume_studio_documents.id", "resume_studio_documents.candidate_id"],
            name="fk_rs_artifact_document_owner",
            ondelete="CASCADE",
        ),
        CheckConstraint("version >= 1", name="ck_rs_artifact_version_positive"),
        UniqueConstraint("storage_key", name="uq_rs_artifact_storage_key"),
        Index("ix_rs_artifacts_document_candidate", "document_id", "candidate_id"),
        Index("ix_rs_artifacts_candidate_created", "candidate_id", "created_at"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    document_id: Mapped[int] = mapped_column(
        ForeignKey("resume_studio_documents.id", ondelete="CASCADE"), index=True
    )
    candidate_id: Mapped[int] = mapped_column(
        ForeignKey("candidates.id", ondelete="CASCADE"), index=True
    )
    version: Mapped[int] = mapped_column(Integer)
    template: Mapped[str] = mapped_column(String(80))
    output_format: Mapped[str] = mapped_column(String(20))
    storage_key: Mapped[str] = mapped_column(String(512))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now)

    document: Mapped["ResumeStudioDocument"] = relationship(
        back_populates="artifacts",
        foreign_keys=[document_id],
        overlaps="candidate,resume_studio_artifacts",
    )
    candidate: Mapped["Candidate"] = relationship(
        back_populates="resume_studio_artifacts",
        foreign_keys=[candidate_id],
        overlaps="document,artifacts",
    )


class Job(Base):
    __tablename__ = "jobs"
    id: Mapped[int] = mapped_column(primary_key=True)
    recruiter_id: Mapped[int] = mapped_column(ForeignKey("recruiters.id", ondelete="CASCADE"))
    company_id: Mapped[int] = mapped_column(ForeignKey("companies.id", ondelete="CASCADE"))
    title: Mapped[str] = mapped_column(String(255), index=True)
    description: Mapped[str] = mapped_column(Text)
    location: Mapped[str | None] = mapped_column(String(150))
    employment_type: Mapped[str] = mapped_column(String(50), default="full_time")
    experience_min: Mapped[int | None] = mapped_column(Integer)
    experience_max: Mapped[int | None] = mapped_column(Integer)
    salary_min: Mapped[float | None] = mapped_column(Numeric(12, 2))
    salary_max: Mapped[float | None] = mapped_column(Numeric(12, 2))
    salary_currency: Mapped[str | None] = mapped_column(String(3))
    status: Mapped[str] = mapped_column(String(30), default="draft", index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, onupdate=utc_now)
    recruiter: Mapped["Recruiter"] = relationship(back_populates="jobs")
    company: Mapped["Company"] = relationship(back_populates="jobs")
    skills: Mapped[list["JobSkill"]] = relationship(back_populates="job", cascade="all, delete-orphan")
    applications: Mapped[list["Application"]] = relationship(back_populates="job")


class JobSkill(Base):
    __tablename__ = "job_skills"
    __table_args__ = (UniqueConstraint("job_id", "skill_id", name="uq_job_skill"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    job_id: Mapped[int] = mapped_column(ForeignKey("jobs.id", ondelete="CASCADE"))
    skill_id: Mapped[int] = mapped_column(ForeignKey("skills.id", ondelete="CASCADE"))
    is_required: Mapped[bool] = mapped_column(Boolean, default=True)
    job: Mapped["Job"] = relationship(back_populates="skills")
    skill: Mapped["Skill"] = relationship()


class Application(Base):
    __tablename__ = "applications"
    __table_args__ = (UniqueConstraint("candidate_id", "job_id", name="uq_candidate_job_application"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    candidate_id: Mapped[int] = mapped_column(ForeignKey("candidates.id", ondelete="CASCADE"))
    job_id: Mapped[int] = mapped_column(ForeignKey("jobs.id", ondelete="CASCADE"))
    resume_id: Mapped[int | None] = mapped_column(ForeignKey("resumes.id", ondelete="SET NULL"))
    status: Mapped[str] = mapped_column(String(30), default="applied", index=True)
    match_score: Mapped[float | None] = mapped_column(Numeric(5, 2), nullable=True)
    shortlist_source: Mapped[str | None] = mapped_column(String(30), nullable=True)
    auto_shortlisted_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    manual_status_override: Mapped[bool] = mapped_column(Boolean, default=False)
    decision_reason: Mapped[str | None] = mapped_column(String(255), nullable=True)
    decision_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    decided_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True, index=True)
    decided_by_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, onupdate=utc_now)

    candidate: Mapped["Candidate"] = relationship(back_populates="applications")
    job: Mapped["Job"] = relationship(back_populates="applications")
    resume: Mapped["Resume | None"] = relationship()
    decided_by_user: Mapped["User | None"] = relationship(foreign_keys=[decided_by_user_id])
    status_history: Mapped[list["ApplicationStatusHistory"]] = relationship(
        back_populates="application",
        cascade="all, delete-orphan",
        order_by="ApplicationStatusHistory.created_at.desc(), ApplicationStatusHistory.id.desc()",
    )
    assessment_assignments: Mapped[list["AssessmentAssignment"]] = relationship(
        back_populates="application",
        cascade="all, delete-orphan",
        order_by="AssessmentAssignment.assigned_at.desc(), AssessmentAssignment.id.desc()",
    )
    interviews: Mapped[list["Interview"]] = relationship(
        back_populates="application",
        cascade="all, delete-orphan",
        order_by="Interview.round_number.asc(), Interview.scheduled_at.asc(), Interview.id.asc()",
    )
    email_notifications: Mapped[list["EmailNotification"]] = relationship(
        back_populates="application",
        cascade="all, delete-orphan",
        order_by="EmailNotification.created_at.desc(), EmailNotification.id.desc()",
    )
    offers: Mapped[list["JobOffer"]] = relationship(
        back_populates="application",
        cascade="all, delete-orphan",
        order_by="JobOffer.created_at.desc(), JobOffer.id.desc()",
    )
    onboarding_documents: Mapped[list["OnboardingDocument"]] = relationship(
        back_populates="application",
        cascade="all, delete-orphan",
        order_by="OnboardingDocument.created_at.desc(), OnboardingDocument.id.desc()",
    )
    joining_record: Mapped["JoiningRecord | None"] = relationship(
        back_populates="application",
        uselist=False,
        cascade="all, delete-orphan",
    )
    interview_scorecards: Mapped[list["InterviewScorecard"]] = relationship(
        back_populates="application",
        cascade="all, delete-orphan",
        order_by="InterviewScorecard.created_at.desc(), InterviewScorecard.id.desc()",
    )


class ApplicationStatusHistory(Base):
    __tablename__ = "application_status_history"
    id: Mapped[int] = mapped_column(primary_key=True)
    application_id: Mapped[int] = mapped_column(ForeignKey("applications.id", ondelete="CASCADE"), index=True)
    previous_status: Mapped[str | None] = mapped_column(String(30), nullable=True)
    new_status: Mapped[str] = mapped_column(String(30))
    changed_by_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    actor_name: Mapped[str] = mapped_column(String(150))
    actor_role: Mapped[str] = mapped_column(String(30))
    source: Mapped[str] = mapped_column(String(30), default="manual")
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, index=True)

    application: Mapped["Application"] = relationship(back_populates="status_history")


class ResumeAnalysis(Base):
    __tablename__ = "resume_analysis"
    id: Mapped[int] = mapped_column(primary_key=True)
    resume_id: Mapped[int | None] = mapped_column(ForeignKey("resumes.id", ondelete="CASCADE"), nullable=True)
    job_id: Mapped[int] = mapped_column(ForeignKey("jobs.id", ondelete="CASCADE"))
    application_id: Mapped[int | None] = mapped_column(ForeignKey("applications.id", ondelete="CASCADE"), nullable=True, index=True)
    candidate_id: Mapped[int | None] = mapped_column(ForeignKey("candidates.id", ondelete="CASCADE"), nullable=True, index=True)
    match_percentage: Mapped[float] = mapped_column(Numeric(5, 2))
    matched_skills: Mapped[str] = mapped_column(Text, default="[]")
    missing_skills: Mapped[str] = mapped_column(Text, default="[]")
    preferred_matched_skills: Mapped[str | None] = mapped_column(Text, default="[]")
    preferred_missing_skills: Mapped[str | None] = mapped_column(Text, default="[]")
    relevant_experience: Mapped[str | None] = mapped_column(Text, nullable=True)
    strengths: Mapped[str | None] = mapped_column(Text, default="[]")
    weaknesses: Mapped[str | None] = mapped_column(Text, default="[]")
    matching_explanation: Mapped[str | None] = mapped_column(Text, nullable=True)
    score_breakdown: Mapped[str | None] = mapped_column(Text, default="{}")
    recommendations: Mapped[str] = mapped_column(Text, default="[]")
    input_fingerprint: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, onupdate=utc_now)


class SavedJob(Base):
    __tablename__ = "saved_jobs"
    __table_args__ = (UniqueConstraint("candidate_id", "job_id", name="uq_candidate_saved_job"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    candidate_id: Mapped[int] = mapped_column(ForeignKey("candidates.id", ondelete="CASCADE"), index=True)
    job_id: Mapped[int] = mapped_column(ForeignKey("jobs.id", ondelete="CASCADE"), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now)
    job: Mapped["Job"] = relationship()


class LoginOtpChallenge(Base):
    __tablename__ = "login_otp_challenges"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    challenge_token: Mapped[str] = mapped_column(String(128), unique=True, index=True)
    otp_salt: Mapped[str] = mapped_column(String(64))
    otp_hash: Mapped[str] = mapped_column(String(128))
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    max_attempts: Mapped[int] = mapped_column(Integer, default=5)
    resend_count: Mapped[int] = mapped_column(Integer, default=0)
    last_sent_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now)
    expires_at: Mapped[datetime] = mapped_column(DateTime, index=True)
    consumed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    locked_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    ip_address: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now)

    user: Mapped["User"] = relationship()


class RefreshToken(Base):
    __tablename__ = "refresh_tokens"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    token_hash: Mapped[str] = mapped_column(String(128), unique=True, index=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime, index=True)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now)

    user: Mapped["User"] = relationship()


class AuthRateLimit(Base):
    __tablename__ = "auth_rate_limits"
    __table_args__ = (UniqueConstraint("scope", "identifier", name="uq_auth_rate_limit"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    scope: Mapped[str] = mapped_column(String(50), index=True)
    identifier: Mapped[str] = mapped_column(String(255), index=True)
    window_start: Mapped[datetime] = mapped_column(DateTime)
    attempt_count: Mapped[int] = mapped_column(Integer, default=1)


class PlatformSetting(Base):
    __tablename__ = "platform_settings"
    id: Mapped[int] = mapped_column(primary_key=True)
    setting_key: Mapped[str] = mapped_column(String(100), unique=True, index=True)
    setting_value: Mapped[str] = mapped_column(String(255))
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, onupdate=utc_now)


class QuestionBank(Base):
    __tablename__ = "question_bank"
    id: Mapped[int] = mapped_column(primary_key=True)
    question_type: Mapped[str] = mapped_column(String(20), default="mcq")
    skill: Mapped[str] = mapped_column(String(100), index=True)
    category: Mapped[str] = mapped_column(String(100), index=True)
    difficulty: Mapped[str] = mapped_column(String(20), index=True)  # Easy, Medium, Hard
    question_text: Mapped[str] = mapped_column(Text)
    options_json: Mapped[str] = mapped_column(Text)  # JSON array of 4 strings
    correct_option_index: Mapped[int] = mapped_column(Integer)  # 0..3
    marks: Mapped[int] = mapped_column(Integer, default=1)
    explanation: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, index=True)
    created_by_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, onupdate=utc_now)


class Assessment(Base):
    __tablename__ = "assessments"
    id: Mapped[int] = mapped_column(primary_key=True)
    recruiter_id: Mapped[int] = mapped_column(ForeignKey("recruiters.id", ondelete="CASCADE"), index=True)
    job_id: Mapped[int] = mapped_column(ForeignKey("jobs.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(255))
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    instructions: Mapped[str] = mapped_column(Text)
    duration_minutes: Mapped[int] = mapped_column(Integer, default=30)
    passing_marks: Mapped[int] = mapped_column(Integer, default=0)
    total_questions: Mapped[int] = mapped_column(Integer, default=0)
    total_marks: Mapped[int] = mapped_column(Integer, default=0)
    status: Mapped[str] = mapped_column(String(20), default="draft", index=True)  # draft, published, archived
    assessment_type: Mapped[str] = mapped_column(String(30), default="mcq", index=True)  # mcq, video
    prep_time_seconds: Mapped[int] = mapped_column(Integer, default=30)
    response_time_seconds: Mapped[int] = mapped_column(Integer, default=120)
    allow_review: Mapped[bool] = mapped_column(Boolean, default=True)
    max_recordings_per_question: Mapped[int] = mapped_column(Integer, default=1)
    expires_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, onupdate=utc_now)

    recruiter: Mapped["Recruiter"] = relationship()
    job: Mapped["Job"] = relationship()
    questions: Mapped[list["AssessmentQuestion"]] = relationship(
        back_populates="assessment",
        cascade="all, delete-orphan",
        order_by="AssessmentQuestion.order_index",
    )
    assignments: Mapped[list["AssessmentAssignment"]] = relationship(
        back_populates="assessment",
        cascade="all, delete-orphan",
        order_by="AssessmentAssignment.assigned_at.desc(), AssessmentAssignment.id.desc()",
    )


class AssessmentQuestion(Base):
    __tablename__ = "assessment_questions"
    __table_args__ = (
        UniqueConstraint("assessment_id", "order_index", name="uq_assessment_question_order"),
    )
    id: Mapped[int] = mapped_column(primary_key=True)
    assessment_id: Mapped[int] = mapped_column(ForeignKey("assessments.id", ondelete="CASCADE"), index=True)
    question_bank_id: Mapped[int | None] = mapped_column(ForeignKey("question_bank.id", ondelete="SET NULL"), nullable=True, index=True)
    order_index: Mapped[int] = mapped_column(Integer)
    question_type: Mapped[str] = mapped_column(String(30), default="mcq")  # mcq, video
    skill: Mapped[str] = mapped_column(String(100))
    category: Mapped[str] = mapped_column(String(100))
    difficulty: Mapped[str] = mapped_column(String(20))
    question_text: Mapped[str] = mapped_column(Text)
    instructions: Mapped[str | None] = mapped_column(Text, nullable=True)
    prep_time_seconds: Mapped[int | None] = mapped_column(Integer, nullable=True)
    response_time_seconds: Mapped[int | None] = mapped_column(Integer, nullable=True)
    options_json: Mapped[str] = mapped_column(Text, default="[]")
    correct_option_index: Mapped[int | None] = mapped_column(Integer, nullable=True, default=0)
    marks: Mapped[int] = mapped_column(Integer, default=1)
    explanation: Mapped[str | None] = mapped_column(Text, nullable=True)

    assessment: Mapped["Assessment"] = relationship(back_populates="questions")
    question_bank_item: Mapped["QuestionBank | None"] = relationship()


class AssessmentAssignment(Base):
    __tablename__ = "assessment_assignments"
    __table_args__ = (
        UniqueConstraint("assessment_id", "application_id", name="uq_assessment_application_assignment"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    assessment_id: Mapped[int] = mapped_column(ForeignKey("assessments.id", ondelete="CASCADE"), index=True)
    application_id: Mapped[int] = mapped_column(ForeignKey("applications.id", ondelete="CASCADE"), index=True)
    candidate_id: Mapped[int] = mapped_column(ForeignKey("candidates.id", ondelete="CASCADE"), index=True)
    job_id: Mapped[int] = mapped_column(ForeignKey("jobs.id", ondelete="CASCADE"), index=True)
    assigned_by_recruiter_id: Mapped[int | None] = mapped_column(ForeignKey("recruiters.id", ondelete="SET NULL"), nullable=True)
    token_hash: Mapped[str] = mapped_column(String(128), unique=True, index=True)
    recipient_email: Mapped[str] = mapped_column(String(255))
    invitation_status: Mapped[str] = mapped_column(String(20), default="pending", index=True)
    invitation_error: Mapped[str | None] = mapped_column(Text, nullable=True)
    sent_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    test_status: Mapped[str] = mapped_column(String(20), default="assigned", index=True)
    assigned_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, index=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime, index=True)
    started_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    deadline_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    submitted_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    submitted_automatically: Mapped[bool] = mapped_column(Boolean, default=False)

    assessment: Mapped["Assessment"] = relationship(back_populates="assignments")
    application: Mapped["Application"] = relationship(back_populates="assessment_assignments")
    candidate: Mapped["Candidate"] = relationship()
    job: Mapped["Job"] = relationship()

    answers: Mapped[list["CandidateAnswer"]] = relationship(
        back_populates="assignment",
        cascade="all, delete-orphan",
    )
    result: Mapped["AssessmentResult | None"] = relationship(
        back_populates="assignment",
        uselist=False,
        cascade="all, delete-orphan",
    )
    recordings: Mapped[list["AssessmentRecording"]] = relationship(
        back_populates="assignment",
        cascade="all, delete-orphan",
    )
    proctoring_events: Mapped[list["ProctoringEvent"]] = relationship(
        cascade="all, delete-orphan",
    )
    proctoring_snapshots: Mapped[list["ProctoringSnapshot"]] = relationship(
        back_populates="assignment",
        cascade="all, delete-orphan",
        order_by="ProctoringSnapshot.created_at.desc(), ProctoringSnapshot.id.desc()",
    )


class ProctoringEvent(Base):
    __tablename__ = "proctoring_events"

    id: Mapped[int] = mapped_column(primary_key=True)
    assignment_id: Mapped[int] = mapped_column(
        ForeignKey("assessment_assignments.id", ondelete="CASCADE"),
        index=True,
    )
    event_type: Mapped[str] = mapped_column(String(50), index=True)
    details: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, index=True)


class AssessmentRecording(Base):
    __tablename__ = "assessment_recordings"

    id: Mapped[int] = mapped_column(primary_key=True)
    assignment_id: Mapped[int] = mapped_column(
        ForeignKey("assessment_assignments.id", ondelete="CASCADE"),
        index=True,
    )
    assessment_id: Mapped[int | None] = mapped_column(
        ForeignKey("assessments.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )
    application_id: Mapped[int | None] = mapped_column(
        ForeignKey("applications.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )
    candidate_id: Mapped[int | None] = mapped_column(
        ForeignKey("candidates.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )
    question_id: Mapped[int | None] = mapped_column(
        ForeignKey("assessment_questions.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    cloudinary_url: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    cloudinary_secure_url: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    cloudinary_public_id: Mapped[str | None] = mapped_column(String(255), nullable=True)
    video_format: Mapped[str | None] = mapped_column(String(20), nullable=True)
    format: Mapped[str | None] = mapped_column(String(20), nullable=True)
    duration_seconds: Mapped[int | None] = mapped_column(Integer, nullable=True)
    duration: Mapped[int | None] = mapped_column(Integer, nullable=True)
    file_size_bytes: Mapped[int | None] = mapped_column(Integer, nullable=True)
    file_size: Mapped[int | None] = mapped_column(Integer, nullable=True)
    status: Mapped[str] = mapped_column(String(30), default="pending", index=True)
    upload_status: Mapped[str] = mapped_column(String(30), default="pending", index=True)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    consent_given: Mapped[bool] = mapped_column(Boolean, default=False)
    consent_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, index=True)
    uploaded_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    assignment: Mapped["AssessmentAssignment"] = relationship(
        back_populates="recordings"
    )
    assessment: Mapped["Assessment | None"] = relationship()
    application: Mapped["Application | None"] = relationship()
    candidate: Mapped["Candidate | None"] = relationship()
    question: Mapped["AssessmentQuestion | None"] = relationship()


class CandidateAnswer(Base):
    __tablename__ = "candidate_answers"
    __table_args__ = (
        UniqueConstraint("assignment_id", "assessment_question_id", name="uq_assignment_question_answer"),
    )
    id: Mapped[int] = mapped_column(primary_key=True)
    assignment_id: Mapped[int] = mapped_column(ForeignKey("assessment_assignments.id", ondelete="CASCADE"), index=True)
    assessment_question_id: Mapped[int] = mapped_column(ForeignKey("assessment_questions.id", ondelete="CASCADE"), index=True)
    selected_option_index: Mapped[int | None] = mapped_column(Integer, nullable=True)
    is_correct: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    marks_awarded: Mapped[int] = mapped_column(Integer, default=0)
    answered_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    assignment: Mapped["AssessmentAssignment"] = relationship(back_populates="answers")
    question: Mapped["AssessmentQuestion"] = relationship()


class AssessmentResult(Base):
    __tablename__ = "assessment_results"
    id: Mapped[int] = mapped_column(primary_key=True)
    assignment_id: Mapped[int] = mapped_column(ForeignKey("assessment_assignments.id", ondelete="CASCADE"), unique=True)
    assessment_id: Mapped[int] = mapped_column(ForeignKey("assessments.id", ondelete="CASCADE"), index=True)
    application_id: Mapped[int] = mapped_column(ForeignKey("applications.id", ondelete="CASCADE"), index=True)
    candidate_id: Mapped[int] = mapped_column(ForeignKey("candidates.id", ondelete="CASCADE"), index=True)
    job_id: Mapped[int] = mapped_column(ForeignKey("jobs.id", ondelete="CASCADE"), index=True)
    obtained_marks: Mapped[int] = mapped_column(Integer)
    total_marks: Mapped[int] = mapped_column(Integer)
    passing_marks: Mapped[int] = mapped_column(Integer)
    percentage: Mapped[float] = mapped_column(Numeric(5, 2))
    is_passed: Mapped[bool] = mapped_column(Boolean)
    result_status: Mapped[str] = mapped_column(String(40))
    result_message: Mapped[str] = mapped_column(String(255))
    submitted_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, index=True)
    submitted_automatically: Mapped[bool] = mapped_column(Boolean, default=False)
    summary_json: Mapped[str | None] = mapped_column(Text, nullable=True)

    assignment: Mapped["AssessmentAssignment"] = relationship(back_populates="result")


class Interview(Base):
    __tablename__ = "interviews"
    id: Mapped[int] = mapped_column(primary_key=True)
    application_id: Mapped[int] = mapped_column(ForeignKey("applications.id", ondelete="CASCADE"), index=True)
    job_id: Mapped[int] = mapped_column(ForeignKey("jobs.id", ondelete="CASCADE"), index=True)
    candidate_id: Mapped[int] = mapped_column(ForeignKey("candidates.id", ondelete="CASCADE"), index=True)
    recruiter_id: Mapped[int | None] = mapped_column(ForeignKey("recruiters.id", ondelete="SET NULL"), nullable=True, index=True)
    scheduled_by_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    round_number: Mapped[int] = mapped_column(Integer, default=1)
    round_name: Mapped[str] = mapped_column(String(120), default="Interview Round 1")
    interview_mode: Mapped[str] = mapped_column(String(30), default="online")  # online, in_person, phone
    interview_type: Mapped[str | None] = mapped_column(String(50), nullable=True)  # live_recruiter, technical, hr
    livekit_room_name: Mapped[str | None] = mapped_column(String(255), nullable=True, index=True)
    scheduled_at: Mapped[datetime] = mapped_column(DateTime, index=True)
    started_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    ended_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    candidate_joined_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    recruiter_joined_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    is_waiting_room_enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    duration_minutes: Mapped[int] = mapped_column(Integer, default=45)
    timezone: Mapped[str] = mapped_column(String(64), default="UTC")
    meeting_link: Mapped[str | None] = mapped_column(String(500), nullable=True)
    location: Mapped[str | None] = mapped_column(String(255), nullable=True)
    interviewer_name: Mapped[str | None] = mapped_column(String(150), nullable=True)
    interviewer_email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    notes_for_candidate: Mapped[str | None] = mapped_column(Text, nullable=True)
    internal_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(30), default="scheduled", index=True)  # scheduled, rescheduled, completed, cancelled, no_show
    feedback: Mapped[str | None] = mapped_column(Text, nullable=True)
    rating: Mapped[int | None] = mapped_column(Integer, nullable=True)
    recommendation: Mapped[str | None] = mapped_column(String(30), nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    cancelled_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    cancellation_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, onupdate=utc_now)

    application: Mapped["Application"] = relationship(back_populates="interviews")
    job: Mapped["Job"] = relationship()
    candidate: Mapped["Candidate"] = relationship()
    recruiter: Mapped["Recruiter | None"] = relationship()
    scheduled_by_user: Mapped["User | None"] = relationship(foreign_keys=[scheduled_by_user_id])
    notifications: Mapped[list["EmailNotification"]] = relationship(
        back_populates="interview",
        order_by="EmailNotification.created_at.desc(), EmailNotification.id.desc()",
    )
    recordings: Mapped[list["InterviewRecording"]] = relationship(
        back_populates="interview",
        cascade="all, delete-orphan",
        order_by="InterviewRecording.created_at.desc(), InterviewRecording.id.desc()",
    )
    scorecards: Mapped[list["InterviewScorecard"]] = relationship(
        back_populates="interview",
        cascade="all, delete-orphan",
        order_by="InterviewScorecard.created_at.desc(), InterviewScorecard.id.desc()",
    )
    proctoring_snapshots: Mapped[list["ProctoringSnapshot"]] = relationship(
        back_populates="interview",
        cascade="all, delete-orphan",
        order_by="ProctoringSnapshot.created_at.desc(), ProctoringSnapshot.id.desc()",
    )


class EmailNotification(Base):
    __tablename__ = "email_notifications"
    id: Mapped[int] = mapped_column(primary_key=True)
    application_id: Mapped[int | None] = mapped_column(ForeignKey("applications.id", ondelete="CASCADE"), nullable=True, index=True)
    interview_id: Mapped[int | None] = mapped_column(ForeignKey("interviews.id", ondelete="SET NULL"), nullable=True, index=True)
    candidate_id: Mapped[int | None] = mapped_column(ForeignKey("candidates.id", ondelete="CASCADE"), nullable=True, index=True)
    job_id: Mapped[int | None] = mapped_column(ForeignKey("jobs.id", ondelete="CASCADE"), nullable=True, index=True)
    triggered_by_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    notification_type: Mapped[str] = mapped_column(String(50), index=True)
    recipient_email: Mapped[str] = mapped_column(String(255), index=True)
    recipient_name: Mapped[str | None] = mapped_column(String(150), nullable=True)
    subject: Mapped[str] = mapped_column(String(255))
    body_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    body_html: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(20), default="pending", index=True)  # pending, sent, failed
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    retry_count: Mapped[int] = mapped_column(Integer, default=0)
    sent_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, index=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, onupdate=utc_now)

    application: Mapped["Application | None"] = relationship(back_populates="email_notifications")
    interview: Mapped["Interview | None"] = relationship(back_populates="notifications")
    candidate: Mapped["Candidate | None"] = relationship()
    job: Mapped["Job | None"] = relationship()
    triggered_by_user: Mapped["User | None"] = relationship(foreign_keys=[triggered_by_user_id])


class InterviewRecording(Base):
    __tablename__ = "interview_recordings"

    id: Mapped[int] = mapped_column(primary_key=True)
    interview_id: Mapped[int] = mapped_column(
        ForeignKey("interviews.id", ondelete="CASCADE"),
        index=True,
    )
    candidate_id: Mapped[int] = mapped_column(
        ForeignKey("candidates.id", ondelete="CASCADE"),
        index=True,
    )
    cloudinary_public_id: Mapped[str | None] = mapped_column(String(255), nullable=True, index=True)
    cloudinary_secure_url: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    duration: Mapped[int | None] = mapped_column(Integer, nullable=True)
    format: Mapped[str | None] = mapped_column(String(20), nullable=True)
    file_size: Mapped[int | None] = mapped_column(Integer, nullable=True)
    upload_status: Mapped[str] = mapped_column(String(30), default="pending", index=True)  # pending, uploading, completed, failed
    egress_id: Mapped[str | None] = mapped_column(String(255), nullable=True, index=True)
    local_temp_path: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, index=True)
    uploaded_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    interview: Mapped["Interview"] = relationship(back_populates="recordings")
    candidate: Mapped["Candidate"] = relationship()


class CandidateNotification(Base):
    __tablename__ = "candidate_notifications"

    id: Mapped[int] = mapped_column(primary_key=True)
    candidate_id: Mapped[int] = mapped_column(ForeignKey("candidates.id", ondelete="CASCADE"), index=True)
    application_id: Mapped[int | None] = mapped_column(ForeignKey("applications.id", ondelete="CASCADE"), nullable=True, index=True)
    title: Mapped[str] = mapped_column(String(255))
    message: Mapped[str] = mapped_column(Text)
    notification_type: Mapped[str] = mapped_column(String(50), default="general", index=True)
    link: Mapped[str | None] = mapped_column(String(255), nullable=True)
    is_read: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, index=True)

    candidate: Mapped["Candidate"] = relationship(back_populates="notifications")
    application: Mapped["Application | None"] = relationship()


class CandidateChatMessage(Base):
    __tablename__ = "candidate_chat_messages"

    id: Mapped[int] = mapped_column(primary_key=True)
    candidate_id: Mapped[int] = mapped_column(ForeignKey("candidates.id", ondelete="CASCADE"), index=True)
    role: Mapped[str] = mapped_column(String(20))  # "user" or "assistant"
    content: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, index=True)

    candidate: Mapped["Candidate"] = relationship(back_populates="chat_messages")


VALID_SUPPORT_CATEGORIES = (
    "Account & Login",
    "Profile",
    "Jobs",
    "Job Applications",
    "Resume",
    "Recruiter",
    "Assessments",
    "Interview",
    "Chatbot / AI",
    "Technical Issue",
    "Other",
)
VALID_SUPPORT_PRIORITIES = {"low", "medium", "high", "urgent"}
VALID_SUPPORT_STATUSES = {"open", "in_progress", "resolved", "closed"}


class SupportTicket(Base):
    __tablename__ = "support_tickets"

    id: Mapped[int] = mapped_column(primary_key=True)
    ticket_number: Mapped[str] = mapped_column(String(32), unique=True, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    user_role: Mapped[str] = mapped_column(String(32), index=True)
    subject: Mapped[str] = mapped_column(String(255))
    category: Mapped[str] = mapped_column(String(64), index=True)
    description: Mapped[str] = mapped_column(Text)
    priority: Mapped[str] = mapped_column(String(32), default="medium", index=True)
    status: Mapped[str] = mapped_column(String(32), default="open", index=True)
    assigned_admin_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    attachment_url: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    attachment_filename: Mapped[str | None] = mapped_column(String(255), nullable=True)
    attachment_stored_filename: Mapped[str | None] = mapped_column(String(255), nullable=True)
    attachment_mime_type: Mapped[str | None] = mapped_column(String(100), nullable=True)
    attachment_file_size: Mapped[int | None] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, index=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, onupdate=utc_now)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    closed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    user: Mapped["User"] = relationship(foreign_keys=[user_id], back_populates="support_tickets")
    assigned_admin: Mapped["User | None"] = relationship(foreign_keys=[assigned_admin_id])
    messages: Mapped[list["SupportTicketMessage"]] = relationship(
        back_populates="ticket",
        cascade="all, delete-orphan",
        order_by="SupportTicketMessage.created_at.asc(), SupportTicketMessage.id.asc()",
    )


class SupportTicketMessage(Base):
    __tablename__ = "support_ticket_messages"

    id: Mapped[int] = mapped_column(primary_key=True)
    ticket_id: Mapped[int] = mapped_column(ForeignKey("support_tickets.id", ondelete="CASCADE"), index=True)
    sender_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    sender_role: Mapped[str] = mapped_column(String(32), index=True)
    message: Mapped[str] = mapped_column(Text)
    attachment_url: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    attachment_filename: Mapped[str | None] = mapped_column(String(255), nullable=True)
    attachment_stored_filename: Mapped[str | None] = mapped_column(String(255), nullable=True)
    attachment_mime_type: Mapped[str | None] = mapped_column(String(100), nullable=True)
    attachment_file_size: Mapped[int | None] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, index=True)

    ticket: Mapped["SupportTicket"] = relationship(back_populates="messages")
    sender: Mapped["User"] = relationship(foreign_keys=[sender_id])


class InterviewScorecard(Base):
    __tablename__ = "interview_scorecards"

    id: Mapped[int] = mapped_column(primary_key=True)
    interview_id: Mapped[int] = mapped_column(ForeignKey("interviews.id", ondelete="CASCADE"), index=True)
    application_id: Mapped[int] = mapped_column(ForeignKey("applications.id", ondelete="CASCADE"), index=True)
    candidate_id: Mapped[int] = mapped_column(ForeignKey("candidates.id", ondelete="CASCADE"), index=True)
    interviewer_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    interviewer_name: Mapped[str | None] = mapped_column(String(150), nullable=True)
    technical_score: Mapped[int] = mapped_column(Integer, default=3)
    problem_solving_score: Mapped[int] = mapped_column(Integer, default=3)
    communication_score: Mapped[int] = mapped_column(Integer, default=3)
    experience_fit_score: Mapped[int] = mapped_column(Integer, default=3)
    overall_score: Mapped[float] = mapped_column(Numeric(4, 2), default=3.0)
    strengths: Mapped[str | None] = mapped_column(Text, nullable=True)
    areas_for_evidence: Mapped[str | None] = mapped_column(Text, nullable=True)
    detailed_feedback: Mapped[str | None] = mapped_column(Text, nullable=True)
    recommendation: Mapped[str] = mapped_column(String(30), default="hire")  # strong_hire, hire, hold, no_hire
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, index=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, onupdate=utc_now)

    interview: Mapped["Interview"] = relationship(back_populates="scorecards")
    application: Mapped["Application"] = relationship(back_populates="interview_scorecards")
    candidate: Mapped["Candidate"] = relationship()
    interviewer: Mapped["User | None"] = relationship()


class JobOffer(Base):
    __tablename__ = "job_offers"

    id: Mapped[int] = mapped_column(primary_key=True)
    application_id: Mapped[int] = mapped_column(ForeignKey("applications.id", ondelete="CASCADE"), index=True)
    candidate_id: Mapped[int] = mapped_column(ForeignKey("candidates.id", ondelete="CASCADE"), index=True)
    job_id: Mapped[int] = mapped_column(ForeignKey("jobs.id", ondelete="CASCADE"), index=True)
    recruiter_id: Mapped[int] = mapped_column(ForeignKey("recruiters.id", ondelete="CASCADE"), index=True)
    company_id: Mapped[int | None] = mapped_column(ForeignKey("companies.id", ondelete="SET NULL"), nullable=True)
    job_title: Mapped[str] = mapped_column(String(255))
    salary_offered: Mapped[float] = mapped_column(Numeric(12, 2))
    salary_currency: Mapped[str] = mapped_column(String(10), default="USD")
    offer_date: Mapped[datetime] = mapped_column(DateTime, default=utc_now)
    joining_date: Mapped[datetime] = mapped_column(DateTime)
    expiry_date: Mapped[datetime] = mapped_column(DateTime)
    terms: Mapped[str | None] = mapped_column(Text, nullable=True)
    benefits: Mapped[str | None] = mapped_column(Text, nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(30), default="draft", index=True)  # draft, sent, viewed, accepted, declined, expired, withdrawn
    sent_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    viewed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    candidate_response_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    candidate_decline_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, index=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, onupdate=utc_now)

    application: Mapped["Application"] = relationship(back_populates="offers")
    candidate: Mapped["Candidate"] = relationship(back_populates="offers")
    job: Mapped["Job"] = relationship()
    recruiter: Mapped["Recruiter"] = relationship(back_populates="offers")
    company: Mapped["Company | None"] = relationship()


class OnboardingDocument(Base):
    __tablename__ = "onboarding_documents"

    id: Mapped[int] = mapped_column(primary_key=True)
    application_id: Mapped[int] = mapped_column(ForeignKey("applications.id", ondelete="CASCADE"), index=True)
    candidate_id: Mapped[int] = mapped_column(ForeignKey("candidates.id", ondelete="CASCADE"), index=True)
    document_type: Mapped[str] = mapped_column(String(100), index=True)  # Identity Proof, Education Certificate, Experience Letter, Address Proof, Tax Identification
    document_name: Mapped[str] = mapped_column(String(255))
    is_mandatory: Mapped[bool] = mapped_column(Boolean, default=True)
    status: Mapped[str] = mapped_column(String(30), default="required", index=True)  # required, pending, uploaded, under_review, approved, rejected, resubmission_required
    file_path: Mapped[str | None] = mapped_column(String(500), nullable=True)
    original_filename: Mapped[str | None] = mapped_column(String(255), nullable=True)
    stored_filename: Mapped[str | None] = mapped_column(String(255), nullable=True)
    mime_type: Mapped[str | None] = mapped_column(String(100), nullable=True)
    file_size_bytes: Mapped[int | None] = mapped_column(Integer, nullable=True)
    uploaded_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    reviewed_by_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    reviewer_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    rejection_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, index=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, onupdate=utc_now)

    application: Mapped["Application"] = relationship(back_populates="onboarding_documents")
    candidate: Mapped["Candidate"] = relationship(back_populates="onboarding_documents")
    reviewed_by_user: Mapped["User | None"] = relationship(foreign_keys=[reviewed_by_user_id])


class JoiningRecord(Base):
    __tablename__ = "joining_records"

    id: Mapped[int] = mapped_column(primary_key=True)
    application_id: Mapped[int] = mapped_column(ForeignKey("applications.id", ondelete="CASCADE"), unique=True, index=True)
    candidate_id: Mapped[int] = mapped_column(ForeignKey("candidates.id", ondelete="CASCADE"), index=True)
    job_id: Mapped[int] = mapped_column(ForeignKey("jobs.id", ondelete="CASCADE"), index=True)
    scheduled_joining_date: Mapped[datetime] = mapped_column(DateTime)
    actual_joining_date: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    status: Mapped[str] = mapped_column(String(40), default="joining_scheduled", index=True)  # joining_pending, joining_scheduled, documents_pending, documents_verified, ready_to_join, joined, joining_cancelled
    reporting_manager: Mapped[str | None] = mapped_column(String(150), nullable=True)
    work_location: Mapped[str | None] = mapped_column(String(255), nullable=True)
    onboarding_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    confirmed_by_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    confirmed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, index=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, onupdate=utc_now)

    application: Mapped["Application"] = relationship(back_populates="joining_record")
    candidate: Mapped["Candidate"] = relationship(back_populates="joining_records")
    job: Mapped["Job"] = relationship()
    confirmed_by_user: Mapped["User | None"] = relationship(foreign_keys=[confirmed_by_user_id])


class ProctoringSnapshot(Base):
    __tablename__ = "proctoring_snapshots"

    id: Mapped[int] = mapped_column(primary_key=True)
    assignment_id: Mapped[int | None] = mapped_column(ForeignKey("assessment_assignments.id", ondelete="CASCADE"), nullable=True, index=True)
    interview_id: Mapped[int | None] = mapped_column(ForeignKey("interviews.id", ondelete="CASCADE"), nullable=True, index=True)
    candidate_id: Mapped[int] = mapped_column(ForeignKey("candidates.id", ondelete="CASCADE"), index=True)
    event_type: Mapped[str] = mapped_column(String(60), index=True)  # tab_switch, fullscreen_exit, camera_disconnected, window_blur, face_missing
    snapshot_data_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    snapshot_file_path: Mapped[str | None] = mapped_column(String(500), nullable=True)
    review_status: Mapped[str] = mapped_column(String(30), default="pending", index=True)  # pending, reviewed, dismissed, flagged
    recruiter_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    reviewed_by_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, index=True)

    assignment: Mapped["AssessmentAssignment | None"] = relationship(back_populates="proctoring_snapshots")
    interview: Mapped["Interview | None"] = relationship(back_populates="proctoring_snapshots")
    candidate: Mapped["Candidate"] = relationship()
    reviewed_by_user: Mapped["User | None"] = relationship(foreign_keys=[reviewed_by_user_id])


class RecruiterTask(Base):
    __tablename__ = "recruiter_tasks"

    id: Mapped[int] = mapped_column(primary_key=True)
    recruiter_id: Mapped[int] = mapped_column(ForeignKey("recruiters.id", ondelete="CASCADE"), index=True)
    assigned_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    candidate_id: Mapped[int | None] = mapped_column(ForeignKey("candidates.id", ondelete="SET NULL"), nullable=True, index=True)
    job_id: Mapped[int | None] = mapped_column(ForeignKey("jobs.id", ondelete="SET NULL"), nullable=True, index=True)
    application_id: Mapped[int | None] = mapped_column(ForeignKey("applications.id", ondelete="SET NULL"), nullable=True, index=True)
    title: Mapped[str] = mapped_column(String(255))
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    category: Mapped[str] = mapped_column(String(50), default="general", index=True)  # resume_review, assessment_eval, interview_schedule, feedback_submission, offer_review, document_verify, joining_confirm, general
    priority: Mapped[str] = mapped_column(String(20), default="medium", index=True)  # low, medium, high, urgent
    status: Mapped[str] = mapped_column(String(30), default="pending", index=True)  # pending, in_progress, completed, cancelled
    due_date: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, index=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, onupdate=utc_now)

    recruiter: Mapped["Recruiter"] = relationship(back_populates="tasks")
    assigned_user: Mapped["User | None"] = relationship(foreign_keys=[assigned_user_id])
    candidate: Mapped["Candidate | None"] = relationship()
    job: Mapped["Job | None"] = relationship()
    application: Mapped["Application | None"] = relationship()


class TalentPoolRecord(Base):
    __tablename__ = "talent_pool_records"
    __table_args__ = (
        UniqueConstraint("recruiter_id", "candidate_id", name="uq_recruiter_candidate_talent_pool"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    recruiter_id: Mapped[int] = mapped_column(ForeignKey("recruiters.id", ondelete="CASCADE"), index=True)
    candidate_id: Mapped[int] = mapped_column(ForeignKey("candidates.id", ondelete="CASCADE"), index=True)
    tags: Mapped[str | None] = mapped_column(Text, nullable=True)  # comma separated or json
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    preferred_role: Mapped[str | None] = mapped_column(String(255), nullable=True)
    rating: Mapped[int | None] = mapped_column(Integer, nullable=True)
    status: Mapped[str] = mapped_column(String(30), default="active", index=True)  # active, contacted, archived
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, index=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, onupdate=utc_now)

    recruiter: Mapped["Recruiter"] = relationship(back_populates="talent_pool_entries")
    candidate: Mapped["Candidate"] = relationship(back_populates="talent_pool_entries")


class AutomationRule(Base):
    __tablename__ = "automation_rules"

    id: Mapped[int] = mapped_column(primary_key=True)
    company_id: Mapped[int | None] = mapped_column(ForeignKey("companies.id", ondelete="CASCADE"), nullable=True, index=True)
    recruiter_id: Mapped[int | None] = mapped_column(ForeignKey("recruiters.id", ondelete="CASCADE"), nullable=True, index=True)
    name: Mapped[str] = mapped_column(String(255))
    trigger_event: Mapped[str] = mapped_column(String(60), index=True)  # assessment_passed, interview_passed, final_interview_passed, offer_accepted, documents_approved, candidate_joined
    action_type: Mapped[str] = mapped_column(String(60), index=True)  # advance_stage, create_task, send_notification, initiate_offer, create_document_checklist
    action_payload: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_enabled: Mapped[bool] = mapped_column(Boolean, default=True, index=True)
    execution_count: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, index=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, onupdate=utc_now)

    executions: Mapped[list["AutomationExecution"]] = relationship(
        back_populates="rule",
        cascade="all, delete-orphan",
        order_by="AutomationExecution.created_at.desc(), AutomationExecution.id.desc()",
    )


class AutomationExecution(Base):
    __tablename__ = "automation_executions"

    id: Mapped[int] = mapped_column(primary_key=True)
    rule_id: Mapped[int] = mapped_column(ForeignKey("automation_rules.id", ondelete="CASCADE"), index=True)
    trigger_event: Mapped[str] = mapped_column(String(60), index=True)
    application_id: Mapped[int | None] = mapped_column(ForeignKey("applications.id", ondelete="SET NULL"), nullable=True)
    candidate_id: Mapped[int | None] = mapped_column(ForeignKey("candidates.id", ondelete="SET NULL"), nullable=True)
    status: Mapped[str] = mapped_column(String(20), default="success", index=True)  # success, failed, skipped
    details: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, index=True)

    rule: Mapped["AutomationRule"] = relationship(back_populates="executions")


class DemoRecordMetadata(Base):
    __tablename__ = "demo_record_metadata"

    id: Mapped[int] = mapped_column(primary_key=True)
    entity_type: Mapped[str] = mapped_column(String(50), index=True)
    entity_id: Mapped[int] = mapped_column(Integer, index=True)
    tag: Mapped[str] = mapped_column(String(30), default="demo")  # demo, sample, qa
    is_kept: Mapped[bool] = mapped_column(Boolean, default=False)
    is_archived: Mapped[bool] = mapped_column(Boolean, default=False)
    archived_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, onupdate=utc_now)
    marked_by_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    marked_by: Mapped["User | None"] = relationship()


class DemoAuditLog(Base):
    __tablename__ = "demo_audit_logs"

    id: Mapped[int] = mapped_column(primary_key=True)
    action: Mapped[str] = mapped_column(String(50), index=True)  # mark, unmark, keep, unkeep, archive, restore, delete, bulk_delete
    entity_type: Mapped[str] = mapped_column(String(50), index=True)
    entity_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    details: Mapped[str | None] = mapped_column(Text, nullable=True)
    performed_by_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now)

    performed_by: Mapped["User | None"] = relationship()


class QARecording(Base):
    __tablename__ = "qa_recordings"

    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(String(150), index=True)
    session_name: Mapped[str] = mapped_column(String(150), index=True)
    module_name: Mapped[str] = mapped_column(String(120), index=True)
    test_date: Mapped[datetime] = mapped_column(DateTime, default=utc_now, index=True)
    test_result: Mapped[str] = mapped_column(String(30), default="Pass", index=True)
    duration_seconds: Mapped[int] = mapped_column(Integer, default=0)
    file_path: Mapped[str | None] = mapped_column(String(300), nullable=True)
    file_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    file_size_bytes: Mapped[int] = mapped_column(Integer, default=0)
    mime_type: Mapped[str] = mapped_column(String(100), default="video/webm")
    storage_type: Mapped[str] = mapped_column(String(30), default="server")
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_by_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, onupdate=utc_now)

    created_by: Mapped["User | None"] = relationship()




