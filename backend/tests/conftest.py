"""
tests/conftest.py — BizLens AI Enterprise
Fixtures compartidas para todos los tests: DB en SQLite, cliente httpx,
y helpers de autenticación.

Uso:
    pytest tests/ -v --tb=short
"""
import os

import pytest

# ── CRITICAL: Patch JSONB → JSON ANTES de cualquier import de SQLAlchemy ─────
# Esto es necesario para que los tests unitarios funcionen con SQLite en lugar de
# PostgreSQL. JSONB no es compatible con SQLite pero JSON estándar sí lo es.
os.environ.setdefault("DATABASE_URL", "sqlite:///./test_bizlens.db")
os.environ.setdefault("SECRET_KEY", "test-secret-key-for-unit-tests-only!")
os.environ.setdefault("ENCRYPTION_KEY", "T3st_K3y_F0r_T3st1ng_32bytes_!!!")
os.environ.setdefault("GEMINI_API_KEY", "test-key")

try:
    from sqlalchemy import JSON
    from sqlalchemy.dialects import postgresql as pg
    # Reemplazar JSONB con JSON para compatibilidad con SQLite
    pg.JSONB = JSON
    pg.ARRAY = lambda x: JSON  # Simplificación para tests
except Exception:
    pass

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event, text
from sqlalchemy.orm import sessionmaker

from app.database import Base, get_db
from app.main import app

# ── Test DB (SQLite en memoria) ───────────────────────────────────────────────
SQLALCHEMY_TEST_URL = "sqlite:///./test_bizlens.db"

test_engine = create_engine(
    SQLALCHEMY_TEST_URL,
    connect_args={"check_same_thread": False},
)
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)


# ── Fixtures ──────────────────────────────────────────────────────────────────

@pytest.fixture(scope="session", autouse=True)
def create_tables():
    """Crea todas las tablas antes de la sesión de tests y las elimina al final."""
    Base.metadata.create_all(bind=test_engine)
    yield
    Base.metadata.drop_all(bind=test_engine)


@pytest.fixture()
def db():
    """Sesión de BD aislada por test (rollback al finalizar)."""
    connection = test_engine.connect()
    transaction = connection.begin()
    session = TestingSessionLocal(bind=connection)
    yield session
    session.close()
    transaction.rollback()
    connection.close()


@pytest.fixture()
def client(db):
    """Cliente HTTP de prueba con override de la BD."""
    def override_get_db():
        try:
            yield db
        finally:
            pass

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


@pytest.fixture()
def admin_user(db):
    """Crea y devuelve un usuario administrador para tests."""
    from app.auth import get_password_hash
    from app.models import Tenant, User, UserTenant

    # Crear tenant si no existe
    tenant = db.query(Tenant).filter(Tenant.id == 1).first()
    if not tenant:
        tenant = Tenant(
            id=1, nombre="Test Tenant", slug="test-tenant",
            plan="business", ia_engine="cloud", activo=True,
        )
        db.add(tenant)
        db.commit()

    user = User(
        nombre="Admin Test",
        email="admin@test.com",
        hashed_password=get_password_hash("testpass123"),
        role="gerente",
        empresa="Test Corp",
        tenant_id=1,
        is_active=1,
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    ut = UserTenant(
        user_id=user.id, tenant_id=1,
        role_en_tenant="gerente", es_primario=True, activo=True,
    )
    db.add(ut)
    db.commit()
    return user


@pytest.fixture()
def operario_user(db):
    """Crea y devuelve un usuario operario para tests de permisos."""
    from app.auth import get_password_hash
    from app.models import Tenant, User, UserTenant

    tenant = db.query(Tenant).filter(Tenant.id == 1).first()
    if not tenant:
        tenant = Tenant(
            id=1, nombre="Test Tenant", slug="test-tenant",
            plan="business", ia_engine="cloud", activo=True,
        )
        db.add(tenant)
        db.commit()

    user = User(
        nombre="Operario Test",
        email="operario@test.com",
        hashed_password=get_password_hash("testpass123"),
        role="operario",
        empresa="Test Corp",
        tenant_id=1,
        is_active=1,
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    ut = UserTenant(
        user_id=user.id, tenant_id=1,
        role_en_tenant="operario", es_primario=True, activo=True,
    )
    db.add(ut)
    db.commit()
    return user


@pytest.fixture()
def auth_headers(client, admin_user):
    """Devuelve headers de autenticación para el usuario admin."""
    resp = client.post("/api/auth/login", json={
        "email": admin_user.email,
        "password": "testpass123",
    })
    assert resp.status_code == 200, f"Login falló: {resp.json()}"
    token = resp.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture()
def operario_headers(client, operario_user):
    """Devuelve headers de autenticación para el usuario operario."""
    resp = client.post("/api/auth/login", json={
        "email": operario_user.email,
        "password": "testpass123",
    })
    assert resp.status_code == 200, f"Login operario falló: {resp.json()}"
    token = resp.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}
