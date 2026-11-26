"""Add candidate resume sync profile fields.

Revision ID: a7b2d9e4136f
Revises: f56ac86cddc1
Create Date: 2026-11-24
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "a7b2d9e4136f"
down_revision: Union[str, None] = "f56ac86cddc1"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("candidates", sa.Column("languages", sa.Text(), nullable=True))
    op.add_column("candidates", sa.Column("linkedin_url", sa.String(length=500), nullable=True))
    op.add_column("candidates", sa.Column("portfolio_url", sa.String(length=500), nullable=True))
    op.add_column("candidates", sa.Column("resume_synced_at", sa.DateTime(), nullable=True))
    op.add_column("candidates", sa.Column("last_resume_sync_hash", sa.String(length=64), nullable=True))


def downgrade() -> None:
    op.drop_column("candidates", "last_resume_sync_hash")
    op.drop_column("candidates", "resume_synced_at")
    op.drop_column("candidates", "portfolio_url")
    op.drop_column("candidates", "linkedin_url")
    op.drop_column("candidates", "languages")
