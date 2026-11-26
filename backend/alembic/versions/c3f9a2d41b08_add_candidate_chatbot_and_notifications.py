"""add candidate chatbot and notifications

Revision ID: c3f9a2d41b08
Revises: b2e8a1c93f07
Create Date: 2026-11-19 16:00:00.000000
"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa


revision: str = 'c3f9a2d41b08'
down_revision: Union[str, None] = 'b2e8a1c93f07'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'candidate_notifications',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('candidate_id', sa.Integer(), nullable=False),
        sa.Column('application_id', sa.Integer(), nullable=True),
        sa.Column('title', sa.String(length=255), nullable=False),
        sa.Column('message', sa.Text(), nullable=False),
        sa.Column('notification_type', sa.String(length=50), server_default='general', nullable=False),
        sa.Column('link', sa.String(length=255), nullable=True),
        sa.Column('is_read', sa.Boolean(), server_default='0', nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['application_id'], ['applications.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['candidate_id'], ['candidates.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(op.f('ix_candidate_notifications_application_id'), 'candidate_notifications', ['application_id'], unique=False)
    op.create_index(op.f('ix_candidate_notifications_candidate_id'), 'candidate_notifications', ['candidate_id'], unique=False)
    op.create_index(op.f('ix_candidate_notifications_created_at'), 'candidate_notifications', ['created_at'], unique=False)
    op.create_index(op.f('ix_candidate_notifications_is_read'), 'candidate_notifications', ['is_read'], unique=False)
    op.create_index(op.f('ix_candidate_notifications_notification_type'), 'candidate_notifications', ['notification_type'], unique=False)

    op.create_table(
        'candidate_chat_messages',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('candidate_id', sa.Integer(), nullable=False),
        sa.Column('role', sa.String(length=20), nullable=False),
        sa.Column('content', sa.Text(), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['candidate_id'], ['candidates.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(op.f('ix_candidate_chat_messages_candidate_id'), 'candidate_chat_messages', ['candidate_id'], unique=False)
    op.create_index(op.f('ix_candidate_chat_messages_created_at'), 'candidate_chat_messages', ['created_at'], unique=False)


def downgrade() -> None:
    op.drop_index(op.f('ix_candidate_chat_messages_created_at'), table_name='candidate_chat_messages')
    op.drop_index(op.f('ix_candidate_chat_messages_candidate_id'), table_name='candidate_chat_messages')
    op.drop_table('candidate_chat_messages')

    op.drop_index(op.f('ix_candidate_notifications_notification_type'), table_name='candidate_notifications')
    op.drop_index(op.f('ix_candidate_notifications_is_read'), table_name='candidate_notifications')
    op.drop_index(op.f('ix_candidate_notifications_created_at'), table_name='candidate_notifications')
    op.drop_index(op.f('ix_candidate_notifications_candidate_id'), table_name='candidate_notifications')
    op.drop_index(op.f('ix_candidate_notifications_application_id'), table_name='candidate_notifications')
    op.drop_table('candidate_notifications')
