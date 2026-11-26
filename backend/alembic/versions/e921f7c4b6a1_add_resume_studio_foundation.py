"""Add the AI Resume Studio database foundation.

Revision ID: e921f7c4b6a1
Revises: d4a8e3f12c09
Create Date: 2026-11-20 15:30:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "e921f7c4b6a1"
down_revision: Union[str, None] = "d4a8e3f12c09"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "resume_studio_documents",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("candidate_id", sa.Integer(), nullable=False),
        sa.Column("title", sa.String(length=255), nullable=False),
        sa.Column("content", sa.JSON(), nullable=False),
        sa.Column("selected_template", sa.String(length=80), server_default="classic", nullable=False),
        sa.Column("source_resume_id", sa.Integer(), nullable=True),
        sa.Column("current_version", sa.Integer(), server_default="1", nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.CheckConstraint("current_version >= 1", name="ck_rs_document_current_version_positive"),
        sa.ForeignKeyConstraint(["candidate_id"], ["candidates.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["source_resume_id"], ["resumes.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("id", "candidate_id", name="uq_rs_document_id_candidate"),
    )
    op.create_index(
        "ix_resume_studio_documents_candidate_id",
        "resume_studio_documents",
        ["candidate_id"],
    )
    op.create_index(
        "ix_resume_studio_documents_source_resume_id",
        "resume_studio_documents",
        ["source_resume_id"],
    )
    op.create_index(
        "ix_rs_documents_candidate_updated",
        "resume_studio_documents",
        ["candidate_id", "updated_at"],
    )

    op.create_table(
        "resume_studio_suggestions",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("document_id", sa.Integer(), nullable=False),
        sa.Column("candidate_id", sa.Integer(), nullable=False),
        sa.Column("section", sa.String(length=80), nullable=False),
        sa.Column("original_text", sa.Text(), nullable=False),
        sa.Column("suggested_text", sa.Text(), nullable=False),
        sa.Column("explanation", sa.Text(), nullable=False),
        sa.Column("status", sa.String(length=20), server_default="pending", nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.CheckConstraint(
            "status IN ('pending', 'accepted', 'rejected')",
            name="ck_rs_suggestion_status",
        ),
        sa.ForeignKeyConstraint(
            ["candidate_id"], ["candidates.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["document_id"], ["resume_studio_documents.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["document_id", "candidate_id"],
            ["resume_studio_documents.id", "resume_studio_documents.candidate_id"],
            name="fk_rs_suggestion_document_owner",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_resume_studio_suggestions_document_id",
        "resume_studio_suggestions",
        ["document_id"],
    )
    op.create_index(
        "ix_resume_studio_suggestions_candidate_id",
        "resume_studio_suggestions",
        ["candidate_id"],
    )
    op.create_index(
        "ix_resume_studio_suggestions_status",
        "resume_studio_suggestions",
        ["status"],
    )
    op.create_index(
        "ix_rs_suggestions_document_candidate",
        "resume_studio_suggestions",
        ["document_id", "candidate_id"],
    )
    op.create_index(
        "ix_rs_suggestions_candidate_status",
        "resume_studio_suggestions",
        ["candidate_id", "status"],
    )

    op.create_table(
        "resume_studio_artifacts",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("document_id", sa.Integer(), nullable=False),
        sa.Column("candidate_id", sa.Integer(), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("template", sa.String(length=80), nullable=False),
        sa.Column("output_format", sa.String(length=20), nullable=False),
        sa.Column("storage_key", sa.String(length=512), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.CheckConstraint("version >= 1", name="ck_rs_artifact_version_positive"),
        sa.ForeignKeyConstraint(
            ["candidate_id"], ["candidates.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["document_id"], ["resume_studio_documents.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["document_id", "candidate_id"],
            ["resume_studio_documents.id", "resume_studio_documents.candidate_id"],
            name="fk_rs_artifact_document_owner",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("storage_key", name="uq_rs_artifact_storage_key"),
    )
    op.create_index(
        "ix_resume_studio_artifacts_document_id",
        "resume_studio_artifacts",
        ["document_id"],
    )
    op.create_index(
        "ix_resume_studio_artifacts_candidate_id",
        "resume_studio_artifacts",
        ["candidate_id"],
    )
    op.create_index(
        "ix_rs_artifacts_document_candidate",
        "resume_studio_artifacts",
        ["document_id", "candidate_id"],
    )
    op.create_index(
        "ix_rs_artifacts_candidate_created",
        "resume_studio_artifacts",
        ["candidate_id", "created_at"],
    )


def downgrade() -> None:
    op.drop_index("ix_rs_artifacts_candidate_created", table_name="resume_studio_artifacts")
    op.drop_index("ix_rs_artifacts_document_candidate", table_name="resume_studio_artifacts")
    op.drop_index("ix_resume_studio_artifacts_candidate_id", table_name="resume_studio_artifacts")
    op.drop_index("ix_resume_studio_artifacts_document_id", table_name="resume_studio_artifacts")
    op.drop_table("resume_studio_artifacts")

    op.drop_index("ix_rs_suggestions_candidate_status", table_name="resume_studio_suggestions")
    op.drop_index("ix_rs_suggestions_document_candidate", table_name="resume_studio_suggestions")
    op.drop_index("ix_resume_studio_suggestions_status", table_name="resume_studio_suggestions")
    op.drop_index("ix_resume_studio_suggestions_candidate_id", table_name="resume_studio_suggestions")
    op.drop_index("ix_resume_studio_suggestions_document_id", table_name="resume_studio_suggestions")
    op.drop_table("resume_studio_suggestions")

    op.drop_index("ix_rs_documents_candidate_updated", table_name="resume_studio_documents")
    op.drop_index("ix_resume_studio_documents_source_resume_id", table_name="resume_studio_documents")
    op.drop_index("ix_resume_studio_documents_candidate_id", table_name="resume_studio_documents")
    op.drop_table("resume_studio_documents")
