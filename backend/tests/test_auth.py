"""
tests/test_auth.py — BizLens AI Enterprise
Tests de autenticación: login, refresh, logout (token blacklist), y casos de error.
"""
import os

import pytest

# ─────────────────────────────────────────────────────────────────────────────
# Login
# ─────────────────────────────────────────────────────────────────────────────

class TestLogin:
    def test_login_success(self, client, admin_user):
        """Login con credenciales correctas devuelve access_token y datos del usuario."""
        resp = client.post("/api/auth/login", json={
            "email": admin_user.email,
            "password": "testpass123",
        })
        assert resp.status_code == 200
        data = resp.json()
        assert "access_token" in data
        assert "refresh_token" in data
        assert data["token_type"] == "bearer"
        assert data["user"]["email"] == admin_user.email

    def test_login_wrong_password(self, client, admin_user):
        """Login con contraseña incorrecta retorna 401."""
        resp = client.post("/api/auth/login", json={
            "email": admin_user.email,
            "password": "wrong_password",
        })
        assert resp.status_code == 401

    def test_login_nonexistent_user(self, client):
        """Login con email inexistente retorna 401 (sin revelar si el email existe)."""
        resp = client.post("/api/auth/login", json={
            "email": "noexiste@example.com",
            "password": "cualquier_cosa",
        })
        assert resp.status_code == 401

    def test_login_inactive_user(self, client, db):
        """Usuario desactivado no puede loguearse."""
        from app.auth import get_password_hash
        from app.models import Tenant, User

        tenant = db.query(Tenant).filter(Tenant.id == 1).first()
        if not tenant:
            tenant = Tenant(
                id=1, nombre="T", slug="t", plan="trial", ia_engine="cloud", activo=True
            )
            db.add(tenant)
            db.commit()

        inactive = User(
            nombre="Inactivo",
            email="inactive@test.com",
            hashed_password=get_password_hash("testpass123"),
            role="operario",
            tenant_id=1,
            is_active=0,
        )
        db.add(inactive)
        db.commit()

        resp = client.post("/api/auth/login", json={
            "email": "inactive@test.com",
            "password": "testpass123",
        })
        assert resp.status_code == 400


# ─────────────────────────────────────────────────────────────────────────────
# /me — get current user
# ─────────────────────────────────────────────────────────────────────────────

class TestGetMe:
    def test_get_me_authenticated(self, client, auth_headers, admin_user):
        """El endpoint /me devuelve los datos del usuario autenticado."""
        resp = client.get("/api/auth/me", headers=auth_headers)
        assert resp.status_code == 200
        assert resp.json()["email"] == admin_user.email

    def test_get_me_unauthenticated(self, client):
        """Sin token, /me retorna 401."""
        resp = client.get("/api/auth/me")
        assert resp.status_code == 401


# ─────────────────────────────────────────────────────────────────────────────
# Refresh Token
# ─────────────────────────────────────────────────────────────────────────────

class TestRefreshToken:
    def test_refresh_valid_token(self, client, admin_user):
        """Un refresh_token válido genera un nuevo access_token."""
        login_resp = client.post("/api/auth/login", json={
            "email": admin_user.email,
            "password": "testpass123",
        })
        refresh_token = login_resp.json()["refresh_token"]

        resp = client.post("/api/auth/refresh", json={"refresh_token": refresh_token})
        assert resp.status_code == 200
        assert "access_token" in resp.json()

    def test_refresh_invalid_token(self, client):
        """Un refresh_token falso retorna 401."""
        resp = client.post("/api/auth/refresh", json={"refresh_token": "token.falso.aqui"})
        assert resp.status_code == 401


# ─────────────────────────────────────────────────────────────────────────────
# Logout + Token Blacklist
# ─────────────────────────────────────────────────────────────────────────────

class TestLogout:
    def test_logout_success(self, client, auth_headers):
        """El logout retorna 200 y marca el token como revocado."""
        resp = client.post("/api/auth/logout", headers=auth_headers)
        assert resp.status_code == 200
        assert resp.json()["status"] == "success"

    def test_token_after_logout_if_redis_available(self, client, admin_user):
        """
        Si Redis está disponible, el token queda revocado tras el logout
        y las llamadas posteriores retornan 401.

        Este test se marca como SKIP si Redis no está disponible en el entorno
        de tests (comportamiento esperado en CI sin Redis).
        """
        import redis

        from app.core import cache as cache_mod

        redis_url = os.getenv("REDIS_URL", "redis://localhost:6379/0")
        cache_mod._redis_client = None
        cache_mod._redis_available = False
        try:
            r = redis.from_url(redis_url, socket_connect_timeout=2)
            r.ping()
        except Exception:
            pytest.skip("Redis no disponible en este entorno de tests")

        # Login fresco
        login_resp = client.post("/api/auth/login", json={
            "email": admin_user.email,
            "password": "testpass123",
        })
        token = login_resp.json()["access_token"]
        headers = {"Authorization": f"Bearer {token}"}

        # Verificar que el token funciona
        assert client.get("/api/auth/me", headers=headers).status_code == 200

        # Logout — revoca el token en Redis
        logout_resp = client.post("/api/auth/logout", headers=headers)
        assert logout_resp.status_code == 200

        # El token ya no debe funcionar
        after_resp = client.get("/api/auth/me", headers=headers)
        assert after_resp.status_code == 401


# ─────────────────────────────────────────────────────────────────────────────
# Change Password
# ─────────────────────────────────────────────────────────────────────────────

class TestChangePassword:
    def test_change_password_success(self, client, auth_headers, admin_user, db):
        """Un usuario puede cambiar su contraseña con la contraseña actual correcta."""
        resp = client.post(
            "/api/auth/change-password",
            json={"old_password": "testpass123", "new_password": "nuevapass456"},
            headers=auth_headers,
        )
        assert resp.status_code == 200

        # Restaurar para no romper otros tests
        from app.auth import get_password_hash
        from app.models import User
        db.query(User).filter(User.email == admin_user.email).update(
            {"hashed_password": get_password_hash("testpass123")}
        )
        db.commit()

    def test_change_password_wrong_old(self, client, auth_headers):
        """Contraseña actual incorrecta retorna 400."""
        resp = client.post(
            "/api/auth/change-password",
            json={"old_password": "wrong_old", "new_password": "nuevapass456"},
            headers=auth_headers,
        )
        assert resp.status_code == 400
