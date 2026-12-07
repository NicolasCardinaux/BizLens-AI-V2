"""
ai/sql_agent_wrapper.py — BizLens AI Enterprise
Crea una instancia de SQLDatabase con conexión de solo lectura y
whitelist de tablas para el SQL Agent del chat.

Protecciones aplicadas:
  1. Conexión PostgreSQL con `default_transaction_read_only = on` — cualquier
     intento de escritura (INSERT, UPDATE, DELETE, DROP...) es rechazado por
     el servidor de BD.
  2. Whitelist de tablas — `SQLDatabase` solo "conoce" las tablas analíticas,
     por lo que el agente nunca intentará hacer queries sobre users, api_keys, etc.
  3. RLS del tenant — la conexión hereda el `app.current_tenant` del contexto,
     así que el agente solo ve filas del tenant activo.
"""
import logging
from typing import Optional

from sqlalchemy import create_engine, event, text
from sqlalchemy.orm import sessionmaker

logger = logging.getLogger(__name__)

# ── Tablas accesibles por el SQL Agent (debe coincidir con guardrails.py) ─────
AGENT_ALLOWED_TABLES = [
    "fact_produccion",
    "fact_finanzas",
    "staging_operaciones",
    "staging_finanzas",
    "staging_otros",
    "dim_tiempo",
    "dim_producto",
    "dim_linea",
    "dim_proveedor",
    "fact_dinamica",
    "kpi_snapshots",
    "parametros_empresa",
]

OPERARIO_FORBIDDEN_TABLES = {"fact_finanzas", "staging_finanzas"}
RESTRICTED_ROLES = {"operario", "viewer", "analista_it"}


def get_allowed_tables_for_role(user_role: Optional[str] = None) -> list[str]:
    """Devuelve las tablas permitidas para el SQL Agent según el rol del usuario."""
    role_norm = (user_role or "").strip().lower()
    if role_norm in RESTRICTED_ROLES:
        return [t for t in AGENT_ALLOWED_TABLES if t not in OPERARIO_FORBIDDEN_TABLES]
    return list(AGENT_ALLOWED_TABLES)


def _create_readonly_engine(database_url: str):
    """
    Crea un SQLAlchemy engine que abre todas las conexiones en modo
    read-only (PostgreSQL o SQLite). Esto impide cualquier escritura
    aunque el LLM genere un query DML.
    """
    # Normalizar la URL para SQLAlchemy (psycopg2)
    url = database_url
    if url.startswith("postgresql://") and "+psycopg2" not in url:
        url = url.replace("postgresql://", "postgresql+psycopg2://", 1)

    is_sqlite = url.startswith("sqlite")
    if is_sqlite:
        ro_engine = create_engine(
            url,
            connect_args={"check_same_thread": False},
        )
    else:
        ro_engine = create_engine(
            url,
            pool_size=2,          # Pool pequeño — solo para el agente
            max_overflow=2,
            pool_pre_ping=True,
            connect_args={"options": "-c default_transaction_read_only=on"},
        )

    # Doble seguridad: ejecutar SET/PRAGMA en cada nueva conexión del pool
    @event.listens_for(ro_engine, "connect")
    def set_readonly(dbapi_conn, connection_record):
        cursor = dbapi_conn.cursor()
        if is_sqlite:
            cursor.execute("PRAGMA query_only = ON;")
        else:
            cursor.execute("SET SESSION CHARACTERISTICS AS TRANSACTION READ ONLY;")
        cursor.close()

    # Propagar RLS app.current_tenant en cada transacción iniciada por el SQL Agent
    @event.listens_for(ro_engine, "begin")
    def set_tenant_on_ro_begin(conn):
        if conn.dialect.name == "sqlite":
            return
        from ..database import get_tenant_context
        tid = get_tenant_context()
        if tid is not None:
            conn.execute(text(f"SET LOCAL app.current_tenant = '{int(tid)}'"))

    logger.info("[SQLAgentWrapper] Read-only engine creado correctamente.")
    return ro_engine


_cached_ro_engine = None
_cached_sql_db_by_role: dict[str, object] = {}


def reset_agent_sql_cache():
    """Limpia el caché del engine y SQLDatabase (útil en tests multi-tenant)."""
    global _cached_ro_engine, _cached_sql_db_by_role
    if _cached_ro_engine is not None:
        try:
            _cached_ro_engine.dispose()
        except Exception:
            pass
    _cached_ro_engine = None
    _cached_sql_db_by_role.clear()


def get_agent_sql_db(database_url: Optional[str] = None, user_role: Optional[str] = None):
    """
    Devuelve un objeto SQLDatabase de LangChain configurado para:
      - Modo read-only en PostgreSQL
      - Whitelist de tablas analíticas filtrada por rol (excluye users, api_keys,
        y para roles restringidos 'operario'/'viewer'/'analista_it' excluye
        fact_finanzas y staging_finanzas).

    Usa caché por perfil de rol ('restricted' vs 'full') para evitar re-inspeccionar
    el catálogo de tablas en cada consulta.
    """
    global _cached_ro_engine, _cached_sql_db_by_role
    role_norm = (user_role or "").strip().lower()
    cache_key = "restricted" if role_norm in RESTRICTED_ROLES else "full"
    if cache_key in _cached_sql_db_by_role:
        return _cached_sql_db_by_role[cache_key]

    import os

    try:
        from langchain_community.utilities.sql_database import SQLDatabase

        url = database_url or os.getenv(
            "DATABASE_URL",
            "postgresql+psycopg2://postgres:password@db:5432/bizlens",
        )
        if _cached_ro_engine is None:
            _cached_ro_engine = _create_readonly_engine(url)

        with _cached_ro_engine.connect() as conn:
            existing_tables = set(_cached_ro_engine.dialect.get_table_names(conn))
        allowed_for_role = get_allowed_tables_for_role(user_role)
        valid_tables = [t for t in allowed_for_role if t in existing_tables]

        sql_db = SQLDatabase(
            engine=_cached_ro_engine,
            include_tables=valid_tables,   # whitelist estricta por rol
            sample_rows_in_table_info=2,   # Menos info expuesta en el prompt
            view_support=False,
        )
        _cached_sql_db_by_role[cache_key] = sql_db
        logger.info(
            f"[SQLAgentWrapper] SQLDatabase read-only listo ({cache_key}). "
            f"Tablas visibles: {', '.join(valid_tables)}"
        )
        return sql_db

    except Exception as e:
        logger.error(f"[SQLAgentWrapper] Error creando SQLDatabase read-only: {e}")
        return None
