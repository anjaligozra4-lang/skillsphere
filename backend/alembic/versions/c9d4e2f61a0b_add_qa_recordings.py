"""add qa recordings table

Revision ID: c9d4e2f61a0b
Revises: b8c3e1f52d0a
Create Date: 2026-11-25 11:10:00.000000

"""
from alembic import op
import sqlalchemy as sa


revision = 'c9d4e2f61a0b'
down_revision = 'b8c3e1f52d0a'
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    insp = sa.inspect(bind)
    tables = insp.get_table_names()
    if 'qa_recordings' not in tables:
        op.create_table(
            'qa_recordings',
            sa.Column('id', sa.Integer(), nullable=False),
            sa.Column('title', sa.String(length=150), nullable=False),
            sa.Column('session_name', sa.String(length=150), nullable=False),
            sa.Column('module_name', sa.String(length=120), nullable=False),
            sa.Column('test_date', sa.DateTime(), nullable=False),
            sa.Column('test_result', sa.String(length=30), server_default='Pass', nullable=False),
            sa.Column('duration_seconds', sa.Integer(), server_default='0', nullable=False),
            sa.Column('file_path', sa.String(length=300), nullable=True),
            sa.Column('file_name', sa.String(length=255), nullable=True),
            sa.Column('file_size_bytes', sa.Integer(), server_default='0', nullable=False),
            sa.Column('mime_type', sa.String(length=100), server_default='video/webm', nullable=False),
            sa.Column('storage_type', sa.String(length=30), server_default='server', nullable=False),
            sa.Column('notes', sa.Text(), nullable=True),
            sa.Column('created_by_user_id', sa.Integer(), nullable=True),
            sa.Column('created_at', sa.DateTime(), nullable=False),
            sa.Column('updated_at', sa.DateTime(), nullable=False),
            sa.ForeignKeyConstraint(['created_by_user_id'], ['users.id'], ondelete='SET NULL'),
            sa.PrimaryKeyConstraint('id'),
        )
        op.create_index(op.f('ix_qa_recordings_title'), 'qa_recordings', ['title'], unique=False)
        op.create_index(op.f('ix_qa_recordings_session_name'), 'qa_recordings', ['session_name'], unique=False)
        op.create_index(op.f('ix_qa_recordings_module_name'), 'qa_recordings', ['module_name'], unique=False)
        op.create_index(op.f('ix_qa_recordings_test_date'), 'qa_recordings', ['test_date'], unique=False)
        op.create_index(op.f('ix_qa_recordings_test_result'), 'qa_recordings', ['test_result'], unique=False)


def downgrade() -> None:
    op.drop_index(op.f('ix_qa_recordings_test_result'), table_name='qa_recordings')
    op.drop_index(op.f('ix_qa_recordings_test_date'), table_name='qa_recordings')
    op.drop_index(op.f('ix_qa_recordings_module_name'), table_name='qa_recordings')
    op.drop_index(op.f('ix_qa_recordings_session_name'), table_name='qa_recordings')
    op.drop_index(op.f('ix_qa_recordings_title'), table_name='qa_recordings')
    op.drop_table('qa_recordings')
