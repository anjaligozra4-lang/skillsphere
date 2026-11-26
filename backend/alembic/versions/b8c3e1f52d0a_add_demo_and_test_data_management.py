"""add demo and test data management

Revision ID: b8c3e1f52d0a
Revises: a7b2d9e4136f
Create Date: 2026-11-25 10:48:00.000000

"""
from alembic import op
import sqlalchemy as sa


revision = 'b8c3e1f52d0a'
down_revision = 'a7b2d9e4136f'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        'demo_record_metadata',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('entity_type', sa.String(length=50), nullable=False),
        sa.Column('entity_id', sa.Integer(), nullable=False),
        sa.Column('tag', sa.String(length=30), server_default='demo', nullable=False),
        sa.Column('is_kept', sa.Boolean(), server_default=sa.text('0'), nullable=False),
        sa.Column('is_archived', sa.Boolean(), server_default=sa.text('0'), nullable=False),
        sa.Column('archived_at', sa.DateTime(), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.Column('updated_at', sa.DateTime(), nullable=False),
        sa.Column('marked_by_user_id', sa.Integer(), nullable=True),
        sa.Column('notes', sa.Text(), nullable=True),
        sa.ForeignKeyConstraint(['marked_by_user_id'], ['users.id'], ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('entity_type', 'entity_id', name='uq_demo_record_entity'),
    )
    op.create_index(op.f('ix_demo_record_metadata_entity_type'), 'demo_record_metadata', ['entity_type'], unique=False)
    op.create_index(op.f('ix_demo_record_metadata_entity_id'), 'demo_record_metadata', ['entity_id'], unique=False)

    op.create_table(
        'demo_audit_logs',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('action', sa.String(length=50), nullable=False),
        sa.Column('entity_type', sa.String(length=50), nullable=False),
        sa.Column('entity_id', sa.Integer(), nullable=True),
        sa.Column('details', sa.Text(), nullable=True),
        sa.Column('performed_by_user_id', sa.Integer(), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['performed_by_user_id'], ['users.id'], ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(op.f('ix_demo_audit_logs_action'), 'demo_audit_logs', ['action'], unique=False)
    op.create_index(op.f('ix_demo_audit_logs_entity_type'), 'demo_audit_logs', ['entity_type'], unique=False)


def downgrade() -> None:
    op.drop_index(op.f('ix_demo_audit_logs_entity_type'), table_name='demo_audit_logs')
    op.drop_index(op.f('ix_demo_audit_logs_action'), table_name='demo_audit_logs')
    op.drop_table('demo_audit_logs')

    op.drop_index(op.f('ix_demo_record_metadata_entity_id'), table_name='demo_record_metadata')
    op.drop_index(op.f('ix_demo_record_metadata_entity_type'), table_name='demo_record_metadata')
    op.drop_table('demo_record_metadata')
