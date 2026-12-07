"""enterprise_baseline_v1

Revision ID: 59644bee7165
Revises:
Create Date: 2026-07-02 02:24:43.811327

"""
from typing import Sequence, Union

import sqlalchemy as sa

from alembic import op
from app.models import Base

# revision identifiers, used by Alembic.
revision: str = '59644bee7165'
down_revision: Union[str, Sequence[str], None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _has_index(inspector, table_name: str, index_name: str) -> bool:
    if table_name not in inspector.get_table_names():
        return False
    return any(idx["name"] == index_name for idx in inspector.get_indexes(table_name))


def upgrade() -> None:
    """Upgrade schema (idempotente tanto en BD vacía como existente)."""
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = set(inspector.get_table_names())

    # En una BD PostgreSQL limpia (ej. CI), crear el esquema ORM base si aún no existe
    if "tenants" not in existing_tables:
        Base.metadata.create_all(bind=bind)
        inspector = sa.inspect(bind)

    if _has_index(inspector, "ai_usage", "idx_ai_usage_tenant_month"):
        op.drop_index("idx_ai_usage_tenant_month", table_name="ai_usage")
    if "ai_usage" in inspector.get_table_names() and not _has_index(inspector, "ai_usage", op.f("ix_ai_usage_id")):
        op.create_index(op.f("ix_ai_usage_id"), "ai_usage", ["id"], unique=False)
    if _has_index(inspector, "login_attempts", "ix_login_attempts_ip"):
        op.drop_index("ix_login_attempts_ip", table_name="login_attempts")
    if _has_index(inspector, "login_attempts", "ix_login_attempts_ts"):
        op.drop_index("ix_login_attempts_ts", table_name="login_attempts")
    if "tenants" in inspector.get_table_names() and not _has_index(inspector, "tenants", op.f("ix_tenants_id")):
        op.create_index(op.f("ix_tenants_id"), "tenants", ["id"], unique=False)
    if "user_tenants" in inspector.get_table_names():
        uqs = {uc["name"] for uc in inspector.get_unique_constraints("user_tenants")}
        if "user_tenants_user_id_tenant_id_key" in uqs:
            op.drop_constraint("user_tenants_user_id_tenant_id_key", "user_tenants", type_="unique")
        if not _has_index(inspector, "user_tenants", op.f("ix_user_tenants_id")):
            op.create_index(op.f("ix_user_tenants_id"), "user_tenants", ["id"], unique=False)


def downgrade() -> None:
    """Downgrade schema."""
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if _has_index(inspector, "user_tenants", op.f("ix_user_tenants_id")):
        op.drop_index(op.f("ix_user_tenants_id"), table_name="user_tenants")
    if _has_index(inspector, "tenants", op.f("ix_tenants_id")):
        op.drop_index(op.f("ix_tenants_id"), table_name="tenants")
    if _has_index(inspector, "ai_usage", op.f("ix_ai_usage_id")):
        op.drop_index(op.f("ix_ai_usage_id"), table_name="ai_usage")
