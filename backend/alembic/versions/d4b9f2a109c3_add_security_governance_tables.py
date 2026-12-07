"""add security governance and token revocation tables

Revision ID: d4b9f2a109c3
Revises: c2a7e4f812b1
Create Date: 2026-12-07 18:52:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa


revision: str = 'd4b9f2a109c3'
down_revision: Union[str, None] = 'c2a7e4f812b1'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('users', sa.Column('failed_login_attempts', sa.Integer(), nullable=False, server_default='0'))
    op.add_column('users', sa.Column('locked_until', sa.DateTime(), nullable=True))
    op.add_column('audit_logs', sa.Column('prev_hash', sa.String(length=64), nullable=True))
    op.add_column('audit_logs', sa.Column('hash', sa.String(length=64), nullable=True))

    op.create_table(
        'revoked_tokens',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('jti', sa.String(length=64), nullable=False),
        sa.Column('expires_at', sa.DateTime(), nullable=False),
        sa.Column('revoked_at', sa.DateTime(), nullable=False),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(op.f('ix_revoked_tokens_jti'), 'revoked_tokens', ['jti'], unique=True)

    op.create_table(
        'used_slack_nonces',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('nonce', sa.String(length=128), nullable=False),
        sa.Column('action_id', sa.Integer(), nullable=False),
        sa.Column('approved_by_email', sa.String(length=120), nullable=False),
        sa.Column('used_at', sa.DateTime(), nullable=False),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(op.f('ix_used_slack_nonces_nonce'), 'used_slack_nonces', ['nonce'], unique=True)

    op.create_table(
        'system_operational_state',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('emergency_freeze_active', sa.Boolean(), nullable=False, server_default=sa.text('0')),
        sa.Column('frozen_by', sa.String(length=120), nullable=True),
        sa.Column('frozen_at', sa.DateTime(), nullable=True),
        sa.Column('freeze_reason', sa.Text(), nullable=True),
        sa.Column('updated_at', sa.DateTime(), nullable=False),
        sa.PrimaryKeyConstraint('id'),
    )


def downgrade() -> None:
    op.drop_table('system_operational_state')
    op.drop_index(op.f('ix_used_slack_nonces_nonce'), table_name='used_slack_nonces')
    op.drop_table('used_slack_nonces')
    op.drop_index(op.f('ix_revoked_tokens_jti'), table_name='revoked_tokens')
    op.drop_table('revoked_tokens')
    op.drop_column('audit_logs', 'hash')
    op.drop_column('audit_logs', 'prev_hash')
    op.drop_column('users', 'locked_until')
    op.drop_column('users', 'failed_login_attempts')
