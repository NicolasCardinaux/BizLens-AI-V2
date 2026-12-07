"""
tests/test_users.py — BizLens AI Enterprise
Tests de gestión de usuarios: CRUD, permisos por rol, estadísticas, reset de contraseña.
"""
import pytest


class TestGetUsers:
    def test_list_users_as_gerente(self, client, auth_headers, admin_user):
        """Un gerente puede listar usuarios."""
        resp = client.get("/api/users", headers=auth_headers)
        assert resp.status_code == 200
        assert isinstance(resp.json(), list)

    def test_list_users_as_operario(self, client, operario_headers):
        """Un operario también puede listar usuarios (lectura permitida)."""
        resp = client.get("/api/users", headers=operario_headers)
        assert resp.status_code == 200

    def test_list_users_unauthenticated(self, client):
        """Sin autenticación, listar usuarios retorna 401."""
        resp = client.get("/api/users")
        assert resp.status_code == 401

    def test_list_users_filter_by_role(self, client, auth_headers):
        """Filtro por rol devuelve solo usuarios de ese rol."""
        resp = client.get("/api/users?role=gerente", headers=auth_headers)
        assert resp.status_code == 200
        for user in resp.json():
            assert user["role"] == "gerente"


class TestCreateUser:
    def test_create_user_as_gerente(self, client, auth_headers, db):
        """Un gerente puede crear un nuevo usuario."""
        resp = client.post("/api/users", json={
            "nombre": "Nuevo Usuario",
            "email": "nuevo@test.com",
            "password": "password123",
            "role": "operario",
            "empresa": "Test Corp",
        }, headers=auth_headers)
        assert resp.status_code == 200
        assert resp.json()["email"] == "nuevo@test.com"

    def test_create_user_as_operario_forbidden(self, client, operario_headers):
        """Un operario NO puede crear usuarios (solo gerente)."""
        resp = client.post("/api/users", json={
            "nombre": "Test",
            "email": "test2@test.com",
            "password": "password123",
            "role": "operario",
        }, headers=operario_headers)
        assert resp.status_code == 403

    def test_create_duplicate_email(self, client, auth_headers, admin_user):
        """No se puede crear un usuario con email duplicado."""
        resp = client.post("/api/users", json={
            "nombre": "Duplicado",
            "email": admin_user.email,
            "password": "password123",
            "role": "operario",
        }, headers=auth_headers)
        assert resp.status_code == 400


class TestUpdateUser:
    def test_update_user_name(self, client, auth_headers, operario_user):
        """Un gerente puede actualizar el nombre de un usuario."""
        resp = client.put(f"/api/users/{operario_user.id}", json={
            "nombre": "Nombre Actualizado",
        }, headers=auth_headers)
        assert resp.status_code == 200
        assert resp.json()["nombre"] == "Nombre Actualizado"

    def test_cannot_deactivate_own_account(self, client, auth_headers, admin_user):
        """Un gerente no puede desactivar su propia cuenta."""
        resp = client.put(f"/api/users/{admin_user.id}", json={
            "is_active": 0,
        }, headers=auth_headers)
        assert resp.status_code == 400


class TestSuspendUser:
    def test_suspend_user(self, client, auth_headers, operario_user, db):
        """Un gerente puede suspender a otro usuario."""
        resp = client.put(f"/api/users/{operario_user.id}/suspend", headers=auth_headers)
        assert resp.status_code == 200

        # Verificar en BD
        from app.models import User
        db.refresh(operario_user)
        assert operario_user.is_active == 0

    def test_restore_user(self, client, auth_headers, operario_user, db):
        """Un gerente puede restaurar un usuario suspendido."""
        # Primero suspender
        client.put(f"/api/users/{operario_user.id}/suspend", headers=auth_headers)

        # Luego restaurar
        resp = client.put(f"/api/users/{operario_user.id}/restore", headers=auth_headers)
        assert resp.status_code == 200

        from app.models import User
        db.refresh(operario_user)
        assert operario_user.is_active == 1


class TestUsersStats:
    def test_get_stats_as_gerente(self, client, auth_headers, admin_user):
        """Un gerente puede ver estadísticas de usuarios."""
        resp = client.get("/api/users/stats", headers=auth_headers)
        assert resp.status_code == 200
        data = resp.json()
        assert "total" in data
        assert "activos" in data
        assert "inactivos" in data
        assert "por_rol" in data
        assert data["total"] >= 1

    def test_get_stats_as_operario_forbidden(self, client, operario_headers):
        """Un operario NO puede ver estadísticas (solo gerente)."""
        resp = client.get("/api/users/stats", headers=operario_headers)
        assert resp.status_code == 403


class TestResetPassword:
    def test_reset_password_success(self, client, auth_headers, operario_user):
        """Un gerente puede resetear la contraseña de otro usuario."""
        resp = client.post(f"/api/users/{operario_user.id}/reset-password", json={
            "new_password": "nuevapass789",
        }, headers=auth_headers)
        assert resp.status_code == 200
        assert "exitosamente" in resp.json()["message"]

    def test_reset_password_too_short(self, client, auth_headers, operario_user):
        """Contraseña menor a 8 caracteres retorna 400."""
        resp = client.post(f"/api/users/{operario_user.id}/reset-password", json={
            "new_password": "abc",
        }, headers=auth_headers)
        assert resp.status_code == 400

    def test_reset_own_password_forbidden(self, client, auth_headers, admin_user):
        """Un gerente no puede resetear su propia contraseña via este endpoint."""
        resp = client.post(f"/api/users/{admin_user.id}/reset-password", json={
            "new_password": "nuevapass789",
        }, headers=auth_headers)
        assert resp.status_code == 400
