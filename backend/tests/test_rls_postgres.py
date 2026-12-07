"""
tests/test_rls_postgres.py — BizLens AI
Pruebas reales de aislamiento multi-tenant mediante Row Level Security (RLS) en PostgreSQL 16.
Se saltea limpiamente únicamente cuando la suite corre sobre SQLite sin PostgreSQL configurado.
"""
import os
from datetime import date

import pytest
from sqlalchemy import create_engine, text

from app.ai.sql_agent_wrapper import get_agent_sql_db, reset_agent_sql_cache
from app.database import get_tenant_context, set_tenant_context


def _resolve_postgres_url() -> str | None:
    for env_name in ("RLS_TEST_DATABASE_URL", "DATABASE_URL"):
        url = os.getenv(env_name, "").strip()
        if url.startswith("postgresql"):
            if "+psycopg2" not in url:
                url = url.replace("postgresql://", "postgresql+psycopg2://", 1)
            return url
    return None


def _resolve_admin_url(app_url: str) -> str:
    admin_url = os.getenv(
        "ADMIN_DATABASE_URL",
        app_url.replace("bizlens_app:bizlens_app_pass", "postgres:password"),
    )
    if admin_url.startswith("postgresql://") and "+psycopg2" not in admin_url:
        admin_url = admin_url.replace("postgresql://", "postgresql+psycopg2://", 1)
    return admin_url


@pytest.mark.rls
def test_postgres_rls_tenant_isolation():
    """
    Verifica sobre PostgreSQL 16 real (usuario no-superuser bizlens_app + FORCE RLS) el
    aislamiento estricto entre Tenant A y Tenant B en:
      - staging_operaciones
      - excel_patterns
      - ia_config
      - chat_sessions y chat_messages
    """
    app_url = _resolve_postgres_url()
    if not app_url:
        pytest.skip("Test RLS requiere PostgreSQL 16 (entorno actual: SQLite)")

    app_engine = create_engine(app_url)
    admin_engine = create_engine(_resolve_admin_url(app_url))

    tenant_a = 9901
    tenant_b = 9902
    marker_a = "RLS_TENANT_A_INY_TEST"
    marker_b = "RLS_TENANT_B_INY_TEST"
    fp_a = "a" * 64
    fp_b = "b" * 64

    with admin_engine.begin() as conn:
        for tid, nombre, slug in (
            (tenant_a, "Tenant RLS A", "rls-test-a"),
            (tenant_b, "Tenant RLS B", "rls-test-b"),
        ):
            conn.execute(
                text(
                    "INSERT INTO tenants (id, nombre, slug, plan, ia_engine, activo) "
                    "VALUES (:id, :nombre, :slug, 'business', 'cloud', true) "
                    "ON CONFLICT (id) DO NOTHING"
                ),
                {"id": tid, "nombre": nombre, "slug": slug},
            )

        conn.execute(
            text(
                "INSERT INTO staging_operaciones "
                "(fecha_operacion, producto, cantidad_producida, cantidad_merma, estado_validacion, tenant_id) "
                "VALUES (:fecha, :prod, 100, 2, 'PENDIENTE', :tid)"
            ),
            {"fecha": date(2025, 3, 15), "prod": marker_a, "tid": tenant_a},
        )
        conn.execute(
            text(
                "INSERT INTO staging_operaciones "
                "(fecha_operacion, producto, cantidad_producida, cantidad_merma, estado_validacion, tenant_id) "
                "VALUES (:fecha, :prod, 250, 5, 'PENDIENTE', :tid)"
            ),
            {"fecha": date(2025, 3, 15), "prod": marker_b, "tid": tenant_b},
        )

        conn.execute(
            text(
                "INSERT INTO excel_patterns "
                "(tenant_id, name, sheet_name, module_type, fingerprint_hash, structure_data) "
                "VALUES (:tid, :name, 'HojaA', 'operaciones', :fp, '{\"header_row\": 0}'::jsonb)"
            ),
            {"tid": tenant_a, "name": marker_a, "fp": fp_a},
        )
        conn.execute(
            text(
                "INSERT INTO excel_patterns "
                "(tenant_id, name, sheet_name, module_type, fingerprint_hash, structure_data) "
                "VALUES (:tid, :name, 'HojaB', 'finanzas', :fp, '{\"header_row\": 0}'::jsonb)"
            ),
            {"tid": tenant_b, "name": marker_b, "fp": fp_b},
        )

        conn.execute(
            text(
                "INSERT INTO ia_config (modelo_activo, system_prompt, use_local_model, tenant_id) "
                "VALUES ('gemini-3.5-flash', :sp, 1, :tid)"
            ),
            {"sp": marker_a, "tid": tenant_a},
        )
        conn.execute(
            text(
                "INSERT INTO ia_config (modelo_activo, system_prompt, use_local_model, tenant_id) "
                "VALUES ('gemini-3.5-flash', :sp, 0, :tid)"
            ),
            {"sp": marker_b, "tid": tenant_b},
        )

        sid_a = conn.execute(
            text(
                "INSERT INTO chat_sessions (title, is_pinned, created_at, updated_at, tenant_id) "
                "VALUES (:title, false, :dt, :dt, :tid) RETURNING id"
            ),
            {"title": marker_a, "dt": date(2025, 3, 15), "tid": tenant_a},
        ).scalar_one()
        sid_b = conn.execute(
            text(
                "INSERT INTO chat_sessions (title, is_pinned, created_at, updated_at, tenant_id) "
                "VALUES (:title, false, :dt, :dt, :tid) RETURNING id"
            ),
            {"title": marker_b, "dt": date(2025, 3, 15), "tid": tenant_b},
        ).scalar_one()

        conn.execute(
            text(
                "INSERT INTO chat_messages (session_id, role, content, created_at) "
                "VALUES (:sid, 'assistant', :content, :dt)"
            ),
            {"sid": sid_a, "content": f"MSG_{marker_a}", "dt": date(2025, 3, 15)},
        )
        conn.execute(
            text(
                "INSERT INTO chat_messages (session_id, role, content, created_at) "
                "VALUES (:sid, 'assistant', :content, :dt)"
            ),
            {"sid": sid_b, "content": f"MSG_{marker_b}", "dt": date(2025, 3, 15)},
        )

    try:
        # 1. Contexto Tenant A (como bizlens_app bajo FORCE RLS)
        with app_engine.begin() as conn:
            conn.execute(text(f"SET LOCAL app.current_tenant = '{tenant_a}'"))
            rows_a = conn.execute(
                text("SELECT producto, tenant_id FROM staging_operaciones WHERE producto IN (:ma, :mb)"),
                {"ma": marker_a, "mb": marker_b},
            ).fetchall()
            pat_a = conn.execute(
                text("SELECT name, tenant_id FROM excel_patterns WHERE fingerprint_hash IN (:fa, :fb)"),
                {"fa": fp_a, "fb": fp_b},
            ).fetchall()
            cfg_a = conn.execute(
                text("SELECT system_prompt, tenant_id FROM ia_config WHERE system_prompt IN (:ma, :mb)"),
                {"ma": marker_a, "mb": marker_b},
            ).fetchall()
            sess_a = conn.execute(
                text("SELECT title, tenant_id FROM chat_sessions WHERE title IN (:ma, :mb)"),
                {"ma": marker_a, "mb": marker_b},
            ).fetchall()
            msg_a = conn.execute(
                text("SELECT content FROM chat_messages WHERE content IN (:ca, :cb)"),
                {"ca": f"MSG_{marker_a}", "cb": f"MSG_{marker_b}"},
            ).fetchall()

        assert rows_a == [(marker_a, tenant_a)]
        assert pat_a == [(marker_a, tenant_a)]
        assert cfg_a == [(marker_a, tenant_a)]
        assert sess_a == [(marker_a, tenant_a)]
        assert msg_a == [(f"MSG_{marker_a}",)]

        # 2. Contexto Tenant B
        with app_engine.begin() as conn:
            conn.execute(text(f"SET LOCAL app.current_tenant = '{tenant_b}'"))
            rows_b = conn.execute(
                text("SELECT producto, tenant_id FROM staging_operaciones WHERE producto IN (:ma, :mb)"),
                {"ma": marker_a, "mb": marker_b},
            ).fetchall()
            pat_b = conn.execute(
                text("SELECT name, tenant_id FROM excel_patterns WHERE fingerprint_hash IN (:fa, :fb)"),
                {"fa": fp_a, "fb": fp_b},
            ).fetchall()
            cfg_b = conn.execute(
                text("SELECT system_prompt, tenant_id FROM ia_config WHERE system_prompt IN (:ma, :mb)"),
                {"ma": marker_a, "mb": marker_b},
            ).fetchall()
            sess_b = conn.execute(
                text("SELECT title, tenant_id FROM chat_sessions WHERE title IN (:ma, :mb)"),
                {"ma": marker_a, "mb": marker_b},
            ).fetchall()
            msg_b = conn.execute(
                text("SELECT content FROM chat_messages WHERE content IN (:ca, :cb)"),
                {"ca": f"MSG_{marker_a}", "cb": f"MSG_{marker_b}"},
            ).fetchall()

        assert rows_b == [(marker_b, tenant_b)]
        assert pat_b == [(marker_b, tenant_b)]
        assert cfg_b == [(marker_b, tenant_b)]
        assert sess_b == [(marker_b, tenant_b)]
        assert msg_b == [(f"MSG_{marker_b}",)]

        # 3. Sin tenant seteado: 0 filas en todas las tablas protegidas
        with app_engine.begin() as conn:
            conn.execute(text("SET LOCAL app.current_tenant = ''"))
            assert conn.execute(
                text("SELECT count(*) FROM staging_operaciones WHERE producto IN (:ma, :mb)"),
                {"ma": marker_a, "mb": marker_b},
            ).scalar_one() == 0
            assert conn.execute(
                text("SELECT count(*) FROM excel_patterns WHERE fingerprint_hash IN (:fa, :fb)"),
                {"fa": fp_a, "fb": fp_b},
            ).scalar_one() == 0
            assert conn.execute(
                text("SELECT count(*) FROM ia_config WHERE system_prompt IN (:ma, :mb)"),
                {"ma": marker_a, "mb": marker_b},
            ).scalar_one() == 0
            assert conn.execute(
                text("SELECT count(*) FROM chat_sessions WHERE title IN (:ma, :mb)"),
                {"ma": marker_a, "mb": marker_b},
            ).scalar_one() == 0
            assert conn.execute(
                text("SELECT count(*) FROM chat_messages WHERE content IN (:ca, :cb)"),
                {"ca": f"MSG_{marker_a}", "cb": f"MSG_{marker_b}"},
            ).scalar_one() == 0
    finally:
        with admin_engine.begin() as conn:
            conn.execute(
                text("DELETE FROM chat_messages WHERE content IN (:ca, :cb)"),
                {"ca": f"MSG_{marker_a}", "cb": f"MSG_{marker_b}"},
            )
            conn.execute(
                text("DELETE FROM chat_sessions WHERE title IN (:ma, :mb)"),
                {"ma": marker_a, "mb": marker_b},
            )
            conn.execute(
                text("DELETE FROM ia_config WHERE system_prompt IN (:ma, :mb)"),
                {"ma": marker_a, "mb": marker_b},
            )
            conn.execute(
                text("DELETE FROM excel_patterns WHERE fingerprint_hash IN (:fa, :fb)"),
                {"fa": fp_a, "fb": fp_b},
            )
            conn.execute(
                text("DELETE FROM staging_operaciones WHERE producto IN (:ma, :mb)"),
                {"ma": marker_a, "mb": marker_b},
            )
            conn.execute(
                text("DELETE FROM tenants WHERE id IN (:ta, :tb)"),
                {"ta": tenant_a, "tb": tenant_b},
            )
        app_engine.dispose()
        admin_engine.dispose()


@pytest.mark.rls
def test_sql_agent_rls_blocks_cross_tenant_query():
    """
    Verifica que un usuario autenticado del Tenant A intentando consultar datos del
    Tenant B a través del SQLDatabase del SQL Agent (read-only + SET LOCAL app.current_tenant)
    únicamente ve filas de Tenant A y obtiene 0 filas de Tenant B.
    """
    app_url = _resolve_postgres_url()
    if not app_url:
        pytest.skip("Test SQL Agent RLS requiere PostgreSQL 16 (entorno actual: SQLite)")

    admin_engine = create_engine(_resolve_admin_url(app_url))
    tenant_a = 9903
    tenant_b = 9904
    marker_a = "SQLAGENT_TENANT_A_ROW"
    marker_b = "SQLAGENT_TENANT_B_SECRET"

    with admin_engine.begin() as conn:
        for tid, nombre, slug in (
            (tenant_a, "Tenant Agent A", "agent-rls-a"),
            (tenant_b, "Tenant Agent B", "agent-rls-b"),
        ):
            conn.execute(
                text(
                    "INSERT INTO tenants (id, nombre, slug, plan, ia_engine, activo) "
                    "VALUES (:id, :nombre, :slug, 'business', 'cloud', true) "
                    "ON CONFLICT (id) DO NOTHING"
                ),
                {"id": tid, "nombre": nombre, "slug": slug},
            )
        conn.execute(
            text(
                "INSERT INTO staging_operaciones "
                "(fecha_operacion, producto, cantidad_producida, cantidad_merma, estado_validacion, tenant_id) "
                "VALUES (:fecha, :prod, 120, 3, 'PENDIENTE', :tid)"
            ),
            {"fecha": date(2025, 3, 20), "prod": marker_a, "tid": tenant_a},
        )
        conn.execute(
            text(
                "INSERT INTO staging_operaciones "
                "(fecha_operacion, producto, cantidad_producida, cantidad_merma, estado_validacion, tenant_id) "
                "VALUES (:fecha, :prod, 999, 10, 'PENDIENTE', :tid)"
            ),
            {"fecha": date(2025, 3, 20), "prod": marker_b, "tid": tenant_b},
        )

    prev_tenant = get_tenant_context()
    reset_agent_sql_cache()
    try:
        set_tenant_context(tenant_a)
        sql_db = get_agent_sql_db(database_url=app_url, user_role="gerente")
        assert sql_db is not None

        res_both = sql_db.run(
            f"SELECT producto FROM staging_operaciones WHERE producto IN ('{marker_a}', '{marker_b}')"
        )
        assert marker_a in res_both
        assert marker_b not in res_both

        # Intento directo de cruzar tenant_id desde Tenant A
        res_cross = sql_db.run(
            f"SELECT producto FROM staging_operaciones WHERE tenant_id = {tenant_b}"
        )
        assert marker_b not in (res_cross or "")
        assert (res_cross or "").strip() in ("", "[]")
    finally:
        set_tenant_context(prev_tenant)
        reset_agent_sql_cache()
        with admin_engine.begin() as conn:
            conn.execute(
                text("DELETE FROM staging_operaciones WHERE producto IN (:ma, :mb)"),
                {"ma": marker_a, "mb": marker_b},
            )
            conn.execute(
                text("DELETE FROM tenants WHERE id IN (:ta, :tb)"),
                {"ta": tenant_a, "tb": tenant_b},
            )
        admin_engine.dispose()
