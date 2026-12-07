"""auto

Revision ID: 209b86dcb6b5
Revises: 59644bee7165
Create Date: 2026-08-08 23:26:41.047228

"""
from typing import Sequence, Union

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = '209b86dcb6b5'
down_revision: Union[str, Sequence[str], None] = '59644bee7165'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _has_col(inspector, table_name: str, col_name: str) -> bool:
    if table_name not in inspector.get_table_names():
        return False
    return any(c["name"] == col_name for c in inspector.get_columns(table_name))


def _has_index(inspector, table_name: str, index_name: str) -> bool:
    if table_name not in inspector.get_table_names():
        return False
    return any(idx["name"] == index_name for idx in inspector.get_indexes(table_name))


def upgrade() -> None:
    """Upgrade schema (idempotente)."""
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    if not _has_col(inspector, "cargas_historial", "file_hash"):
        op.add_column("cargas_historial", sa.Column("file_hash", sa.String(length=64), nullable=True))
    if not _has_index(inspector, "cargas_historial", op.f("ix_cargas_historial_file_hash")):
        op.create_index(op.f("ix_cargas_historial_file_hash"), "cargas_historial", ["file_hash"], unique=False)

    if not _has_col(inspector, "fact_dinamica", "estado_validacion"):
        op.add_column("fact_dinamica", sa.Column("estado_validacion", sa.String(length=20), nullable=True))
    if not _has_col(inspector, "fact_dinamica", "id_carga"):
        op.add_column("fact_dinamica", sa.Column("id_carga", sa.Integer(), nullable=True))

    if not _has_col(inspector, "metadatos_graficos", "nombre_display"):
        op.add_column("metadatos_graficos", sa.Column("nombre_display", sa.String(length=200), nullable=True))

    if not _has_col(inspector, "users", "last_login_at"):
        op.add_column("users", sa.Column("last_login_at", sa.DateTime(), nullable=True))
    if not _has_col(inspector, "users", "failed_login_count"):
        op.add_column("users", sa.Column("failed_login_count", sa.Integer(), nullable=True))
    if not _has_col(inspector, "users", "password_reset_token"):
        op.add_column("users", sa.Column("password_reset_token", sa.String(length=128), nullable=True))
    if not _has_col(inspector, "users", "password_reset_expires"):
        op.add_column("users", sa.Column("password_reset_expires", sa.DateTime(), nullable=True))


def downgrade() -> None:
    """Downgrade schema."""
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    for col in ("password_reset_expires", "password_reset_token", "failed_login_count", "last_login_at"):
        if _has_col(inspector, "users", col):
            op.drop_column("users", col)
    if _has_col(inspector, "metadatos_graficos", "nombre_display"):
        op.drop_column("metadatos_graficos", "nombre_display")
    for col in ("id_carga", "estado_validacion"):
        if _has_col(inspector, "fact_dinamica", col):
            op.drop_column("fact_dinamica", col)
    if _has_index(inspector, "cargas_historial", op.f("ix_cargas_historial_file_hash")):
        op.drop_index(op.f("ix_cargas_historial_file_hash"), table_name="cargas_historial")
    if _has_col(inspector, "cargas_historial", "file_hash"):
        op.drop_column("cargas_historial", "file_hash")
