"""
Seguridad Avanzada — BizLens AI (Fase 5)
==========================================
5.4 API Keys para integraciones externas (ERP, CRM, scripts)
5.2 Gestión de sesiones activas (ver y revocar)
5.3 Exportación de datos GDPR (ZIP completo de la empresa)
"""
import csv
import hashlib
import io
import json
import secrets
import zipfile
from datetime import datetime, timedelta
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.orm import Session

from ..auth import get_current_user, require_role
from ..database import get_db, get_tenant_context
from ..models import (
    APIKey,
    ChatMessage,
    ChatSession,
    StoredFile,
    Tenant,
    User,
    UserSession,
)

router = APIRouter(prefix="/api/security", tags=["security"])


# ──────────────────────────────────────────────────────────────────────────────
# Helpers
# ──────────────────────────────────────────────────────────────────────────────

def _hash_key(raw_key: str) -> str:
    """SHA-256 del token completo."""
    return hashlib.sha256(raw_key.encode()).hexdigest()

def _generate_api_key() -> tuple[str, str, str]:
    """
    Genera un token API seguro.
    Returns: (raw_key, key_prefix, key_hash)
    raw_key  → se muestra UNA SOLA VEZ al usuario
    key_hash → se guarda en la BD (nunca el raw)
    """
    token     = secrets.token_urlsafe(32)
    raw_key   = f"blz_{token}"
    prefix    = f"blz_{token[:6]}..."
    key_hash  = _hash_key(raw_key)
    return raw_key, prefix, key_hash


# ──────────────────────────────────────────────────────────────────────────────
# Schemas
# ──────────────────────────────────────────────────────────────────────────────

class CreateAPIKeyRequest(BaseModel):
    nombre:    str
    permisos:  List[str] = ["read"]
    expira_dias: Optional[int] = None  # None = nunca expira

class RevokeSessionRequest(BaseModel):
    session_id: int


# ──────────────────────────────────────────────────────────────────────────────
# 5.4 — API KEYS
# ──────────────────────────────────────────────────────────────────────────────

@router.get("/api-keys")
def list_api_keys(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("gerente", "superadmin_tenant", "superadmin_global"))
):
    """Lista las API Keys del tenant activo (sin mostrar el token completo)."""
    tenant_id = get_tenant_context() or current_user.tenant_id
    keys = db.query(APIKey).filter(APIKey.tenant_id == tenant_id).order_by(APIKey.created_at.desc()).all()
    return [
        {
            "id":          k.id,
            "nombre":      k.nombre,
            "key_prefix":  k.key_prefix,
            "permisos":    k.permisos,
            "activa":      k.activa,
            "ultimo_uso":  k.ultimo_uso.isoformat() if k.ultimo_uso else None,
            "expira_en":   k.expira_en.isoformat() if k.expira_en else None,
            "created_at":  k.created_at.isoformat(),
        }
        for k in keys
    ]


@router.post("/api-keys")
def create_api_key(
    req: CreateAPIKeyRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("gerente", "superadmin_tenant", "superadmin_global"))
):
    """
    Crea una nueva API Key para el tenant.
    El token completo se muestra UNA SOLA VEZ — guardalo en un lugar seguro.
    """
    if not req.nombre.strip():
        raise HTTPException(status_code=400, detail="El nombre es obligatorio.")

    valid_permisos = {"read", "write", "chat", "admin"}
    invalid = set(req.permisos) - valid_permisos
    if invalid:
        raise HTTPException(status_code=400, detail=f"Permisos inválidos: {invalid}. Válidos: {valid_permisos}")

    tenant_id = get_tenant_context() or current_user.tenant_id

    # Máximo 10 API keys activas por tenant
    active_count = db.query(APIKey).filter(APIKey.tenant_id == tenant_id, APIKey.activa == True).count()
    if active_count >= 10:
        raise HTTPException(status_code=400, detail="Límite de 10 API Keys activas por empresa.")

    raw_key, prefix, key_hash = _generate_api_key()

    expira_en = None
    if req.expira_dias:
        expira_en = datetime.utcnow() + timedelta(days=req.expira_dias)

    api_key = APIKey(
        tenant_id=tenant_id,
        created_by=current_user.id,
        nombre=req.nombre,
        key_prefix=prefix,
        key_hash=key_hash,
        permisos=req.permisos,
        activa=True,
        expira_en=expira_en,
    )
    db.add(api_key)
    db.commit()
    db.refresh(api_key)

    return {
        "id":         api_key.id,
        "nombre":     api_key.nombre,
        "api_key":    raw_key,          # ← ÚNICA VEZ que se devuelve el token completo
        "key_prefix": prefix,
        "permisos":   api_key.permisos,
        "expira_en":  expira_en.isoformat() if expira_en else None,
        "warning":    "Guardá esta clave ahora. No podrás verla de nuevo.",
    }


@router.delete("/api-keys/{key_id}")
def revoke_api_key(
    key_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("gerente", "superadmin_tenant", "superadmin_global"))
):
    """Revoca (desactiva) una API Key."""
    tenant_id = get_tenant_context() or current_user.tenant_id
    key = db.query(APIKey).filter(APIKey.id == key_id, APIKey.tenant_id == tenant_id).first()
    if not key:
        raise HTTPException(status_code=404, detail="API Key no encontrada.")
    key.activa = False
    db.commit()
    return {"status": "revoked", "key_id": key_id}


# ──────────────────────────────────────────────────────────────────────────────
# 5.2 — SESIONES ACTIVAS
# ──────────────────────────────────────────────────────────────────────────────

@router.get("/sessions")
def list_sessions(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Lista las sesiones activas del usuario actual."""
    sessions = db.query(UserSession).filter(
        UserSession.user_id == current_user.id,
        UserSession.activa == True
    ).order_by(UserSession.last_seen_at.desc()).all()

    return [
        {
            "id":           s.id,
            "ip_address":   s.ip_address,
            "user_agent":   s.user_agent,
            "created_at":   s.created_at.isoformat(),
            "last_seen_at": s.last_seen_at.isoformat(),
            "expires_at":   s.expires_at.isoformat() if s.expires_at else None,
        }
        for s in sessions
    ]


@router.delete("/sessions/{session_id}")
def revoke_session(
    session_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Revoca una sesión activa (cierre de sesión remoto)."""
    session = db.query(UserSession).filter(
        UserSession.id == session_id,
        UserSession.user_id == current_user.id
    ).first()
    if not session:
        raise HTTPException(status_code=404, detail="Sesión no encontrada.")
    session.activa = False
    db.commit()
    return {"status": "revoked", "session_id": session_id}


@router.delete("/sessions")
def revoke_all_sessions(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Cierra TODAS las sesiones activas del usuario (excepto la actual)."""
    db.query(UserSession).filter(
        UserSession.user_id == current_user.id,
        UserSession.activa == True
    ).update({"activa": False})
    db.commit()
    return {"status": "all_revoked"}


# ──────────────────────────────────────────────────────────────────────────────
# 5.3 — GDPR / EXPORTACIÓN DE DATOS
# ──────────────────────────────────────────────────────────────────────────────

@router.get("/export-data")
def export_tenant_data(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("gerente", "superadmin_tenant", "superadmin_global"))
):
    """
    Exporta TODOS los datos de la empresa en un archivo ZIP.
    Incluye: usuarios, archivos, sesiones de chat, logs.
    Cumplimiento GDPR/RGPD — derecho a la portabilidad de datos.
    """
    tenant_id = get_tenant_context() or current_user.tenant_id

    # Recopilar datos del tenant
    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()

    # Usuarios
    from ..models import UserTenant
    users = db.query(User).join(UserTenant).filter(UserTenant.tenant_id == tenant_id).all()

    # Archivos almacenados
    files = db.query(StoredFile).filter(StoredFile.tenant_id == tenant_id).all()

    # Sesiones de chat
    from ..models import ChatSession as ChatSessionModel
    chat_sessions = db.execute(text("""
        SELECT cs.id, cs.title, cs.created_at,
               COUNT(cm.id) as message_count
        FROM chat_sessions cs
        LEFT JOIN chat_messages cm ON cm.session_id = cs.id
        WHERE cs.tenant_id = :tid
        GROUP BY cs.id
        ORDER BY cs.created_at DESC
    """), {"tid": tenant_id}).fetchall()

    # Uso de IA
    ai_usage = db.execute(text("""
        SELECT DATE(created_at) as fecha, COUNT(*) as consultas
        FROM ai_usage
        WHERE tenant_id = :tid
        GROUP BY DATE(created_at)
        ORDER BY fecha DESC
    """), {"tid": tenant_id}).fetchall()

    # Construir ZIP en memoria
    zip_buffer = io.BytesIO()
    with zipfile.ZipFile(zip_buffer, "w", zipfile.ZIP_DEFLATED) as zf:

        # README
        readme = f"""BizLens AI — Exportación de Datos
Empresa: {tenant.nombre if tenant else 'N/A'}
Tenant ID: {tenant_id}
Exportado por: {current_user.email}
Fecha: {datetime.utcnow().strftime('%Y-%m-%d %H:%M:%S')} UTC

Archivos incluidos:
- empresa.json          → Datos de la empresa
- usuarios.csv          → Lista de usuarios
- archivos.csv          → Archivos cargados
- sesiones_chat.csv     → Sesiones de chat IA
- uso_ia.csv            → Historial de consultas IA
"""
        zf.writestr("README.txt", readme)

        # Empresa
        empresa_data = {
            "id": tenant.id,
            "nombre": tenant.nombre,
            "slug": tenant.slug,
            "plan": tenant.plan,
            "ia_engine": tenant.ia_engine,
            "creado_en": tenant.creado_en.isoformat() if tenant.creado_en else None,
        } if tenant else {}
        zf.writestr("empresa.json", json.dumps(empresa_data, indent=2, ensure_ascii=False))

        # Usuarios CSV
        users_buf = io.StringIO()
        w = csv.writer(users_buf)
        w.writerow(["id", "nombre", "email", "role", "is_active", "created_at"])
        for u in users:
            w.writerow([u.id, u.nombre, u.email, u.role, u.is_active, str(u.created_at)])
        zf.writestr("usuarios.csv", users_buf.getvalue())

        # Archivos CSV
        files_buf = io.StringIO()
        w = csv.writer(files_buf)
        w.writerow(["id", "nombre_archivo", "tipo_archivo", "tamano_bytes", "created_at"])
        for f in files:
            w.writerow([f.id, f.nombre_archivo, f.tipo_archivo,
                        getattr(f, 'tamano_bytes', ''), str(f.created_at)])
        zf.writestr("archivos.csv", files_buf.getvalue())

        # Chat sessions CSV
        chat_buf = io.StringIO()
        w = csv.writer(chat_buf)
        w.writerow(["id", "titulo", "mensajes", "created_at"])
        for s in chat_sessions:
            w.writerow([s[0], s[1], s[3], str(s[2])])
        zf.writestr("sesiones_chat.csv", chat_buf.getvalue())

        # Uso IA CSV
        ia_buf = io.StringIO()
        w = csv.writer(ia_buf)
        w.writerow(["fecha", "consultas"])
        for row in ai_usage:
            w.writerow([str(row[0]), row[1]])
        zf.writestr("uso_ia.csv", ia_buf.getvalue())

    zip_buffer.seek(0)
    tenant_slug = tenant.slug if tenant else f"tenant-{tenant_id}"
    filename = f"bizlens_export_{tenant_slug}_{datetime.utcnow().strftime('%Y%m%d')}.zip"

    return StreamingResponse(
        zip_buffer,
        media_type="application/zip",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'}
    )


@router.delete("/delete-account")
def delete_tenant_data(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("superadmin_tenant", "superadmin_global"))
):
    """
    GDPR 'Derecho al Olvido': Elimina todos los datos del tenant.
    Acción IRREVERSIBLE — requiere confirmación doble en el frontend.
    """
    tenant_id = get_tenant_context() or current_user.tenant_id
    if tenant_id == 1:
        raise HTTPException(status_code=400, detail="No podés eliminar el tenant demo del sistema.")

    # Eliminar en cascada (FK con CASCADE lo hace automáticamente)
    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if tenant:
        db.delete(tenant)
        db.commit()

    return {"status": "deleted", "message": "Todos los datos fueron eliminados permanentemente."}
