"""enable_rls_policies

Revision ID: c9d4e7f2a1b3
Revises: 209b86dcb6b5
Create Date: 2026-12-07 19:35:00.000000

"""
from typing import Sequence, Union

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "c9d4e7f2a1b3"
down_revision: Union[str, Sequence[str], None] = "209b86dcb6b5"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

TENANT_RLS_TABLES = (
    ("tenant_isolation_stored_files", "stored_files"),
    ("tenant_isolation_chat_sessions", "chat_sessions"),
    ("tenant_isolation_cargas", "cargas_historial"),
    ("tenant_isolation_staging_finanzas", "staging_finanzas"),
    ("tenant_isolation_staging_operaciones", "staging_operaciones"),
    ("tenant_isolation_staging_otros", "staging_otros"),
    ("tenant_isolation_fact_produccion", "fact_produccion"),
    ("tenant_isolation_fact_finanzas", "fact_finanzas"),
    ("tenant_isolation_documentos", "documentos_vectorizados"),
    ("tenant_isolation_system_logs", "system_logs"),
    ("tenant_isolation_ia_config", "ia_config"),
    ("tenant_isolation_parametros", "parametros_empresa"),
    ("tenant_isolation_excel_patterns", "excel_patterns"),
)


def upgrade() -> None:
    """Habilita y fuerza Row Level Security (FORCE ROW LEVEL SECURITY) en PostgreSQL."""
    bind = op.get_bind()
    if bind.dialect.name != "postgresql":
        return

    for policy_name, table_name in TENANT_RLS_TABLES:
        op.execute(f"ALTER TABLE {table_name} ENABLE ROW LEVEL SECURITY;")
        op.execute(f"ALTER TABLE {table_name} FORCE ROW LEVEL SECURITY;")
        op.execute(f"DROP POLICY IF EXISTS {policy_name} ON {table_name};")
        op.execute(
            f"CREATE POLICY {policy_name} ON {table_name} "
            "USING (tenant_id IS NULL OR tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::integer);"
        )

    # chat_messages hereda aislamiento a través de chat_sessions.tenant_id
    op.execute("ALTER TABLE chat_messages ENABLE ROW LEVEL SECURITY;")
    op.execute("ALTER TABLE chat_messages FORCE ROW LEVEL SECURITY;")
    op.execute("DROP POLICY IF EXISTS tenant_isolation_chat_messages ON chat_messages;")
    op.execute(
        "CREATE POLICY tenant_isolation_chat_messages ON chat_messages "
        "USING (EXISTS ("
        "SELECT 1 FROM chat_sessions cs "
        "WHERE cs.id = chat_messages.session_id "
        "AND (cs.tenant_id IS NULL OR cs.tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::integer)"
        "));"
    )

    op.execute(
        """
        DO $$
        BEGIN
          IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'bizlens_app') THEN
            EXECUTE 'GRANT USAGE ON SCHEMA public TO bizlens_app';
            EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO bizlens_app';
            EXECUTE 'GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO bizlens_app';
          END IF;
        END
        $$;
        """
    )


def downgrade() -> None:
    """Revierte políticas RLS creadas por esta revisión."""
    bind = op.get_bind()
    if bind.dialect.name != "postgresql":
        return

    op.execute("DROP POLICY IF EXISTS tenant_isolation_chat_messages ON chat_messages;")
    op.execute("ALTER TABLE chat_messages NO FORCE ROW LEVEL SECURITY;")
    op.execute("ALTER TABLE chat_messages DISABLE ROW LEVEL SECURITY;")

    for policy_name, table_name in TENANT_RLS_TABLES:
        op.execute(f"DROP POLICY IF EXISTS {policy_name} ON {table_name};")
        op.execute(f"ALTER TABLE {table_name} NO FORCE ROW LEVEL SECURITY;")
        op.execute(f"ALTER TABLE {table_name} DISABLE ROW LEVEL SECURITY;")
