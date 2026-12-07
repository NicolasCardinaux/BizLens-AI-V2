import os
from contextvars import ContextVar

from sqlalchemy import create_engine, text
from sqlalchemy.orm import declarative_base, sessionmaker


def _normalize_db_url(url: str) -> str:
    if url.startswith("postgresql://") and "+psycopg2" not in url:
        return url.replace("postgresql://", "postgresql+psycopg2://", 1)
    return url


# Obtener URL de base de datos desde variables de entorno
DATABASE_URL = _normalize_db_url(
    os.getenv("DATABASE_URL", "postgresql://postgres:password@localhost:5432/bizlens")
)

# Detectar si estamos en SQLite (tests) o PostgreSQL (producción)
_IS_SQLITE = DATABASE_URL.startswith("sqlite")

if _IS_SQLITE:
    engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False})
else:
    engine = create_engine(DATABASE_URL)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()

# ──────────────────────────────────────────────────────────────────────────────
# Context Variable para el tenant activo del request actual
# El Middleware de Tenant lo setea antes de que el endpoint maneje el request
# ──────────────────────────────────────────────────────────────────────────────
_tenant_id_ctx: ContextVar[int | None] = ContextVar("tenant_id_ctx", default=None)

def set_tenant_context(tenant_id: int | None):
    """Llamado por el TenantMiddleware para setear el tenant del request actual."""
    _tenant_id_ctx.set(tenant_id)

def get_tenant_context() -> int | None:
    """Devuelve el tenant_id activo en el contexto del request actual."""
    return _tenant_id_ctx.get()


from sqlalchemy import event


def get_db():
    """
    Generador de sesión de base de datos.
    """
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

@event.listens_for(SessionLocal, "after_begin")
def set_tenant_on_transaction_begin(session, transaction, connection):
    """
    Evento que se ejecuta automáticamente cada vez que SQLAlchemy inicia una
    nueva transacción. Aplica RLS en PostgreSQL; no-op en SQLite (tests).
    """
    if _IS_SQLITE:
        return  # SQLite no soporta SET LOCAL ni RLS
    tenant_id = _tenant_id_ctx.get()
    if tenant_id is not None:
        connection.execute(text(f"SET LOCAL app.current_tenant = '{tenant_id}'"))


# ──────────────────────────────────────────────────────────────────────────────
# Admin Database Session (Bypasses RLS by connecting as superuser)
# ──────────────────────────────────────────────────────────────────────────────
ADMIN_DATABASE_URL = _normalize_db_url(
    os.getenv("ADMIN_DATABASE_URL", DATABASE_URL.replace("bizlens_app:bizlens_app_pass", "postgres:password"))
)
admin_engine = create_engine(ADMIN_DATABASE_URL)
AdminSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=admin_engine)

def get_admin_db():
    """Generador de sesión que conecta como superuser para bypass de RLS en panel admin."""
    db = AdminSessionLocal()
    try:
        yield db
    finally:
        db.close()
