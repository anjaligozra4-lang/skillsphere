"""add_complete_recruitment_lifecycle_and_features

Revision ID: f56ac86cddc1
Revises: e921f7c4b6a1
Create Date: 2026-11-22 20:21:11.969494
"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa
from sqlalchemy.engine.reflection import Inspector


revision: str = 'f56ac86cddc1'
down_revision: Union[str, None] = 'e921f7c4b6a1'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = Inspector.from_engine(bind)
    existing_tables = set(inspector.get_table_names())

    if "interview_scorecards" not in existing_tables:
        op.create_table(
            "interview_scorecards",
            sa.Column("id", sa.Integer(), nullable=False),
            sa.Column("interview_id", sa.Integer(), nullable=False),
            sa.Column("application_id", sa.Integer(), nullable=False),
            sa.Column("candidate_id", sa.Integer(), nullable=False),
            sa.Column("interviewer_id", sa.Integer(), nullable=True),
            sa.Column("interviewer_name", sa.String(length=150), nullable=True),
            sa.Column("technical_score", sa.Integer(), server_default="3", nullable=False),
            sa.Column("problem_solving_score", sa.Integer(), server_default="3", nullable=False),
            sa.Column("communication_score", sa.Integer(), server_default="3", nullable=False),
            sa.Column("experience_fit_score", sa.Integer(), server_default="3", nullable=False),
            sa.Column("overall_score", sa.Numeric(precision=4, scale=2), server_default="3.0", nullable=False),
            sa.Column("strengths", sa.Text(), nullable=True),
            sa.Column("areas_for_evidence", sa.Text(), nullable=True),
            sa.Column("detailed_feedback", sa.Text(), nullable=True),
            sa.Column("recommendation", sa.String(length=30), server_default="hire", nullable=False),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), nullable=False),
            sa.ForeignKeyConstraint(["interview_id"], ["interviews.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["application_id"], ["applications.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["candidate_id"], ["candidates.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["interviewer_id"], ["users.id"], ondelete="SET NULL"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_interview_scorecards_interview_id", "interview_scorecards", ["interview_id"])
        op.create_index("ix_interview_scorecards_application_id", "interview_scorecards", ["application_id"])
        op.create_index("ix_interview_scorecards_candidate_id", "interview_scorecards", ["candidate_id"])

    if "job_offers" not in existing_tables:
        op.create_table(
            "job_offers",
            sa.Column("id", sa.Integer(), nullable=False),
            sa.Column("application_id", sa.Integer(), nullable=False),
            sa.Column("candidate_id", sa.Integer(), nullable=False),
            sa.Column("job_id", sa.Integer(), nullable=False),
            sa.Column("recruiter_id", sa.Integer(), nullable=False),
            sa.Column("company_id", sa.Integer(), nullable=True),
            sa.Column("job_title", sa.String(length=255), nullable=False),
            sa.Column("salary_offered", sa.Numeric(precision=12, scale=2), nullable=False),
            sa.Column("salary_currency", sa.String(length=10), server_default="USD", nullable=False),
            sa.Column("offer_date", sa.DateTime(), nullable=False),
            sa.Column("joining_date", sa.DateTime(), nullable=False),
            sa.Column("expiry_date", sa.DateTime(), nullable=False),
            sa.Column("terms", sa.Text(), nullable=True),
            sa.Column("benefits", sa.Text(), nullable=True),
            sa.Column("notes", sa.Text(), nullable=True),
            sa.Column("status", sa.String(length=30), server_default="draft", nullable=False),
            sa.Column("sent_at", sa.DateTime(), nullable=True),
            sa.Column("viewed_at", sa.DateTime(), nullable=True),
            sa.Column("candidate_response_at", sa.DateTime(), nullable=True),
            sa.Column("candidate_decline_reason", sa.Text(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), nullable=False),
            sa.ForeignKeyConstraint(["application_id"], ["applications.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["candidate_id"], ["candidates.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["job_id"], ["jobs.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["recruiter_id"], ["recruiters.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["company_id"], ["companies.id"], ondelete="SET NULL"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_job_offers_application_id", "job_offers", ["application_id"])
        op.create_index("ix_job_offers_candidate_id", "job_offers", ["candidate_id"])
        op.create_index("ix_job_offers_job_id", "job_offers", ["job_id"])
        op.create_index("ix_job_offers_recruiter_id", "job_offers", ["recruiter_id"])

    if "onboarding_documents" not in existing_tables:
        op.create_table(
            "onboarding_documents",
            sa.Column("id", sa.Integer(), nullable=False),
            sa.Column("application_id", sa.Integer(), nullable=False),
            sa.Column("candidate_id", sa.Integer(), nullable=False),
            sa.Column("document_type", sa.String(length=100), nullable=False),
            sa.Column("document_name", sa.String(length=255), nullable=False),
            sa.Column("is_mandatory", sa.Boolean(), server_default="1", nullable=False),
            sa.Column("status", sa.String(length=30), server_default="required", nullable=False),
            sa.Column("file_path", sa.String(length=500), nullable=True),
            sa.Column("original_filename", sa.String(length=255), nullable=True),
            sa.Column("stored_filename", sa.String(length=255), nullable=True),
            sa.Column("mime_type", sa.String(length=100), nullable=True),
            sa.Column("file_size_bytes", sa.Integer(), nullable=True),
            sa.Column("uploaded_at", sa.DateTime(), nullable=True),
            sa.Column("reviewed_at", sa.DateTime(), nullable=True),
            sa.Column("reviewed_by_user_id", sa.Integer(), nullable=True),
            sa.Column("reviewer_notes", sa.Text(), nullable=True),
            sa.Column("rejection_reason", sa.Text(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), nullable=False),
            sa.ForeignKeyConstraint(["application_id"], ["applications.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["candidate_id"], ["candidates.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["reviewed_by_user_id"], ["users.id"], ondelete="SET NULL"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_onboarding_documents_application_id", "onboarding_documents", ["application_id"])
        op.create_index("ix_onboarding_documents_candidate_id", "onboarding_documents", ["candidate_id"])

    if "joining_records" not in existing_tables:
        op.create_table(
            "joining_records",
            sa.Column("id", sa.Integer(), nullable=False),
            sa.Column("application_id", sa.Integer(), nullable=False),
            sa.Column("candidate_id", sa.Integer(), nullable=False),
            sa.Column("job_id", sa.Integer(), nullable=False),
            sa.Column("scheduled_joining_date", sa.DateTime(), nullable=False),
            sa.Column("actual_joining_date", sa.DateTime(), nullable=True),
            sa.Column("status", sa.String(length=40), server_default="joining_scheduled", nullable=False),
            sa.Column("reporting_manager", sa.String(length=150), nullable=True),
            sa.Column("work_location", sa.String(length=255), nullable=True),
            sa.Column("onboarding_notes", sa.Text(), nullable=True),
            sa.Column("confirmed_by_user_id", sa.Integer(), nullable=True),
            sa.Column("confirmed_at", sa.DateTime(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), nullable=False),
            sa.ForeignKeyConstraint(["application_id"], ["applications.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["candidate_id"], ["candidates.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["job_id"], ["jobs.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["confirmed_by_user_id"], ["users.id"], ondelete="SET NULL"),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("application_id", name="uq_joining_record_application"),
        )
        op.create_index("ix_joining_records_application_id", "joining_records", ["application_id"])
        op.create_index("ix_joining_records_candidate_id", "joining_records", ["candidate_id"])
        op.create_index("ix_joining_records_job_id", "joining_records", ["job_id"])

    if "proctoring_snapshots" not in existing_tables:
        op.create_table(
            "proctoring_snapshots",
            sa.Column("id", sa.Integer(), nullable=False),
            sa.Column("assignment_id", sa.Integer(), nullable=True),
            sa.Column("interview_id", sa.Integer(), nullable=True),
            sa.Column("candidate_id", sa.Integer(), nullable=False),
            sa.Column("event_type", sa.String(length=60), nullable=False),
            sa.Column("snapshot_data_url", sa.Text(), nullable=True),
            sa.Column("snapshot_file_path", sa.String(length=500), nullable=True),
            sa.Column("review_status", sa.String(length=30), server_default="pending", nullable=False),
            sa.Column("recruiter_notes", sa.Text(), nullable=True),
            sa.Column("reviewed_by_user_id", sa.Integer(), nullable=True),
            sa.Column("reviewed_at", sa.DateTime(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.ForeignKeyConstraint(["assignment_id"], ["assessment_assignments.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["interview_id"], ["interviews.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["candidate_id"], ["candidates.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["reviewed_by_user_id"], ["users.id"], ondelete="SET NULL"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_proctoring_snapshots_assignment_id", "proctoring_snapshots", ["assignment_id"])
        op.create_index("ix_proctoring_snapshots_interview_id", "proctoring_snapshots", ["interview_id"])
        op.create_index("ix_proctoring_snapshots_candidate_id", "proctoring_snapshots", ["candidate_id"])

    if "recruiter_tasks" not in existing_tables:
        op.create_table(
            "recruiter_tasks",
            sa.Column("id", sa.Integer(), nullable=False),
            sa.Column("recruiter_id", sa.Integer(), nullable=False),
            sa.Column("assigned_user_id", sa.Integer(), nullable=True),
            sa.Column("candidate_id", sa.Integer(), nullable=True),
            sa.Column("job_id", sa.Integer(), nullable=True),
            sa.Column("application_id", sa.Integer(), nullable=True),
            sa.Column("title", sa.String(length=255), nullable=False),
            sa.Column("description", sa.Text(), nullable=True),
            sa.Column("category", sa.String(length=50), server_default="general", nullable=False),
            sa.Column("priority", sa.String(length=20), server_default="medium", nullable=False),
            sa.Column("status", sa.String(length=30), server_default="pending", nullable=False),
            sa.Column("due_date", sa.DateTime(), nullable=True),
            sa.Column("completed_at", sa.DateTime(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), nullable=False),
            sa.ForeignKeyConstraint(["recruiter_id"], ["recruiters.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["assigned_user_id"], ["users.id"], ondelete="SET NULL"),
            sa.ForeignKeyConstraint(["candidate_id"], ["candidates.id"], ondelete="SET NULL"),
            sa.ForeignKeyConstraint(["job_id"], ["jobs.id"], ondelete="SET NULL"),
            sa.ForeignKeyConstraint(["application_id"], ["applications.id"], ondelete="SET NULL"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_recruiter_tasks_recruiter_id", "recruiter_tasks", ["recruiter_id"])

    if "talent_pool_records" not in existing_tables:
        op.create_table(
            "talent_pool_records",
            sa.Column("id", sa.Integer(), nullable=False),
            sa.Column("recruiter_id", sa.Integer(), nullable=False),
            sa.Column("candidate_id", sa.Integer(), nullable=False),
            sa.Column("tags", sa.Text(), nullable=True),
            sa.Column("notes", sa.Text(), nullable=True),
            sa.Column("preferred_role", sa.String(length=255), nullable=True),
            sa.Column("rating", sa.Integer(), nullable=True),
            sa.Column("status", sa.String(length=30), server_default="active", nullable=False),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), nullable=False),
            sa.ForeignKeyConstraint(["recruiter_id"], ["recruiters.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["candidate_id"], ["candidates.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("recruiter_id", "candidate_id", name="uq_recruiter_candidate_talent_pool"),
        )
        op.create_index("ix_talent_pool_records_recruiter_id", "talent_pool_records", ["recruiter_id"])
        op.create_index("ix_talent_pool_records_candidate_id", "talent_pool_records", ["candidate_id"])

    if "automation_rules" not in existing_tables:
        op.create_table(
            "automation_rules",
            sa.Column("id", sa.Integer(), nullable=False),
            sa.Column("company_id", sa.Integer(), nullable=True),
            sa.Column("recruiter_id", sa.Integer(), nullable=True),
            sa.Column("name", sa.String(length=255), nullable=False),
            sa.Column("trigger_event", sa.String(length=60), nullable=False),
            sa.Column("action_type", sa.String(length=60), nullable=False),
            sa.Column("action_payload", sa.Text(), nullable=True),
            sa.Column("is_enabled", sa.Boolean(), server_default="1", nullable=False),
            sa.Column("execution_count", sa.Integer(), server_default="0", nullable=False),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), nullable=False),
            sa.ForeignKeyConstraint(["company_id"], ["companies.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["recruiter_id"], ["recruiters.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
        )

    if "automation_executions" not in existing_tables:
        op.create_table(
            "automation_executions",
            sa.Column("id", sa.Integer(), nullable=False),
            sa.Column("rule_id", sa.Integer(), nullable=False),
            sa.Column("trigger_event", sa.String(length=60), nullable=False),
            sa.Column("application_id", sa.Integer(), nullable=True),
            sa.Column("candidate_id", sa.Integer(), nullable=True),
            sa.Column("status", sa.String(length=20), server_default="success", nullable=False),
            sa.Column("details", sa.Text(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.ForeignKeyConstraint(["rule_id"], ["automation_rules.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["application_id"], ["applications.id"], ondelete="SET NULL"),
            sa.ForeignKeyConstraint(["candidate_id"], ["candidates.id"], ondelete="SET NULL"),
            sa.PrimaryKeyConstraint("id"),
        )


def downgrade() -> None:
    op.drop_table("automation_executions")
    op.drop_table("automation_rules")
    op.drop_table("talent_pool_records")
    op.drop_table("recruiter_tasks")
    op.drop_table("proctoring_snapshots")
    op.drop_table("joining_records")
    op.drop_table("onboarding_documents")
    op.drop_table("job_offers")
    op.drop_table("interview_scorecards")
