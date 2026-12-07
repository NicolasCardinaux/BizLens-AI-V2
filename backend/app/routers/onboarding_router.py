"""
Onboarding B2B — BizLens AI (Fase 3)
=======================================
Registro corporativo self-service:
- Una empresa se registra → se crea automáticamente su Tenant aislado
- 14 días de trial gratuito
- El primer usuario queda como superadmin_tenant de esa empresa
- Invitaciones por email (generación de token, sin SMTP por ahora)
"""
import re
import secrets
from datetime import datetime, timedelta
from typing import Optional

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from pydantic import BaseModel, EmailStr
from sqlalchemy.orm import Session

from ..auth import create_access_token, get_current_user, get_password_hash
from ..database import get_db
from ..models import Tenant, User, UserTenant

router = APIRouter(prefix="/api/onboarding", tags=["onboarding"])


# ──────────────────────────────────────────────────────────────────────────────
# Schemas
# ──────────────────────────────────────────────────────────────────────────────

class CorporateRegisterRequest(BaseModel):
    nombre_empresa:  str
    email:           str
    password:        str
    nombre_usuario:  str
    plan:            Optional[str] = "trial"
    color_marca:     Optional[str] = "#4F46E5"

class InviteRequest(BaseModel):
    email:       str
    role:        Optional[str] = "operario"
    tenant_id:   int

class AcceptInviteRequest(BaseModel):
    token:    str
    password: str
    nombre:   str


# ── In-memory token store (en producción usar Redis o tabla DB) ───────────────
_invite_tokens: dict[str, dict] = {}


def _slugify(text: str) -> str:
    """Convierte texto a slug URL-friendly."""
    text = text.lower().strip()
    text = re.sub(r'[^\w\s-]', '', text)
    text = re.sub(r'[\s_-]+', '-', text)
    return text[:60]


# ──────────────────────────────────────────────────────────────────────────────
# 3.1 — Registro Corporativo Self-Service
# ──────────────────────────────────────────────────────────────────────────────

@router.post("/register-company")
def register_company(req: CorporateRegisterRequest, db: Session = Depends(get_db)):
    """
    Registro público de una nueva empresa.
    Crea automáticamente:
    - Un Tenant con 14 días de trial
    - El primer usuario con rol superadmin_tenant
    - Lo asocia al tenant vía UserTenant
    """
    # Validar email único
    existing_user = db.query(User).filter(User.email == req.email).first()
    if existing_user:
        raise HTTPException(status_code=409, detail="Ya existe una cuenta con ese email.")

    # Validar contraseña mínima
    if len(req.password) < 8:
        raise HTTPException(status_code=400, detail="La contraseña debe tener al menos 8 caracteres.")

    # Crear slug único para la empresa
    base_slug = _slugify(req.nombre_empresa)
    slug = base_slug
    counter = 1
    while db.query(Tenant).filter(Tenant.slug == slug).first():
        slug = f"{base_slug}-{counter}"
        counter += 1

    # Crear tenant con 14 días de trial
    trial_hasta = datetime.utcnow() + timedelta(days=14)
    tenant = Tenant(
        nombre=req.nombre_empresa,
        slug=slug,
        plan=req.plan if req.plan in ("trial", "starter", "business", "enterprise") else "trial",
        ia_engine="cloud",
        activo=True,
        color_marca=req.color_marca,
        trial_hasta=trial_hasta,
    )
    db.add(tenant)
    db.flush()  # Para obtener el tenant.id sin commitear aún

    # Crear usuario superadmin_tenant
    user = User(
        nombre=req.nombre_usuario,
        email=req.email,
        hashed_password=get_password_hash(req.password),
        role="superadmin_tenant",
        empresa=req.nombre_empresa,
        is_active=1,
        tenant_id=tenant.id,
    )
    db.add(user)
    db.flush()

    # Vincular usuario al tenant
    user_tenant = UserTenant(
        user_id=user.id,
        tenant_id=tenant.id,
        role_en_tenant="superadmin_tenant",
        es_primario=True,
        activo=True,
    )
    db.add(user_tenant)
    db.commit()
    db.refresh(tenant)
    db.refresh(user)

    # Generar token de acceso inmediato
    access_token = create_access_token(data={
        "sub":       str(user.id),
        "role":      user.role,
        "tenant_id": tenant.id,
    })

    return {
        "status":       "created",
        "message":      f"¡Empresa '{tenant.nombre}' registrada! Tenés 14 días de trial gratuito.",
        "access_token": access_token,
        "token_type":   "bearer",
        "tenant": {
            "id":         tenant.id,
            "nombre":     tenant.nombre,
            "slug":       tenant.slug,
            "plan":       tenant.plan,
            "trial_hasta": trial_hasta.isoformat(),
        },
        "user": {
            "id":    user.id,
            "email": user.email,
            "role":  user.role,
        }
    }


# ──────────────────────────────────────────────────────────────────────────────
# 3.2 — Sistema de Invitaciones por Email
# ──────────────────────────────────────────────────────────────────────────────

@router.post("/invite")
def invite_employee(
    req: InviteRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    El superadmin_tenant invita a un empleado por email.
    Genera un token de invitación que expira en 48 horas.
    """
    # Verificar que el usuario que invita tiene permisos sobre ese tenant
    allowed_roles = ("superadmin_tenant", "superadmin_global", "gerente")
    if current_user.role not in allowed_roles:
        raise HTTPException(status_code=403, detail="No tenés permisos para invitar usuarios.")

    # Verificar que el tenant existe
    tenant = db.query(Tenant).filter(Tenant.id == req.tenant_id).first()
    if not tenant:
        raise HTTPException(status_code=404, detail="Empresa no encontrada.")

    # Verificar que el email no está ya registrado en este tenant
    existing = db.query(User).filter(User.email == req.email).first()
    if existing:
        already_in = db.query(UserTenant).filter(
            UserTenant.user_id == existing.id,
            UserTenant.tenant_id == req.tenant_id
        ).first()
        if already_in:
            raise HTTPException(status_code=409, detail="Ese email ya pertenece a esta empresa.")

    # Generar token seguro (48h de validez)
    token = secrets.token_urlsafe(32)
    expires_at = datetime.utcnow() + timedelta(hours=48)
    _invite_tokens[token] = {
        "email":      req.email,
        "tenant_id":  req.tenant_id,
        "role":       req.role or "operario",
        "expires_at": expires_at,
        "invited_by": current_user.email,
    }

    # En producción, aquí se enviaría un email con el link de invitación
    # Por ahora devolvemos el token para que el admin lo comparta manualmente
    invite_link = f"http://localhost:5173/aceptar-invitacion?token={token}"

    return {
        "status":      "invited",
        "message":     f"Invitación generada para {req.email}. Expira en 48 horas.",
        "invite_link": invite_link,
        "token":       token,
        "expires_at":  expires_at.isoformat(),
    }


@router.post("/accept-invite")
def accept_invite(req: AcceptInviteRequest, db: Session = Depends(get_db)):
    """
    El empleado acepta la invitación, crea su contraseña y queda registrado.
    """
    invite = _invite_tokens.get(req.token)
    if not invite:
        raise HTTPException(status_code=404, detail="Token de invitación inválido o expirado.")

    if datetime.utcnow() > invite["expires_at"]:
        del _invite_tokens[req.token]
        raise HTTPException(status_code=410, detail="El token de invitación expiró. Pedí una nueva invitación.")

    if len(req.password) < 8:
        raise HTTPException(status_code=400, detail="La contraseña debe tener al menos 8 caracteres.")

    tenant_id = invite["tenant_id"]
    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not tenant or not tenant.activo:
        raise HTTPException(status_code=400, detail="La empresa ya no está activa.")

    # Verificar si ya existe el usuario
    existing = db.query(User).filter(User.email == invite["email"]).first()
    if existing:
        user = existing
    else:
        user = User(
            nombre=req.nombre,
            email=invite["email"],
            hashed_password=get_password_hash(req.password),
            role=invite["role"],
            empresa=tenant.nombre,
            is_active=1,
            tenant_id=tenant_id,
        )
        db.add(user)
        db.flush()

    # Vincular al tenant
    already_linked = db.query(UserTenant).filter(
        UserTenant.user_id == user.id,
        UserTenant.tenant_id == tenant_id
    ).first()
    if not already_linked:
        ut = UserTenant(
            user_id=user.id,
            tenant_id=tenant_id,
            role_en_tenant=invite["role"],
            es_primario=True,
            activo=True,
        )
        db.add(ut)

    db.commit()
    del _invite_tokens[req.token]

    # Login inmediato
    access_token = create_access_token(data={
        "sub":       str(user.id),
        "role":      user.role,
        "tenant_id": tenant_id,
    })

    return {
        "status":       "accepted",
        "message":      f"¡Bienvenido a {tenant.nombre}!",
        "access_token": access_token,
        "token_type":   "bearer",
    }


@router.get("/invite-info/{token}")
def get_invite_info(token: str):
    """Devuelve info pública de la invitación para mostrar en la página de aceptar."""
    invite = _invite_tokens.get(token)
    if not invite:
        raise HTTPException(status_code=404, detail="Invitación inválida o expirada.")
    if datetime.utcnow() > invite["expires_at"]:
        raise HTTPException(status_code=410, detail="La invitación expiró.")
    return {
        "email":      invite["email"],
        "role":       invite["role"],
        "expires_at": invite["expires_at"].isoformat(),
    }


# ──────────────────────────────────────────────────────────────────────────────
# 3.4 — Crear Workspace adicional (usuario ya logueado crea nueva empresa)
# ──────────────────────────────────────────────────────────────────────────────

@router.post("/create-workspace")
def create_workspace(
    req: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Usuario ya logueado crea un nuevo workspace (empresa) sin necesidad de
    registrarse de nuevo. Se convierte en superadmin_tenant del nuevo tenant.
    Estilo Slack/Notion — múltiples espacios de trabajo con el mismo email.
    """
    nombre = req.get("nombre", "").strip()
    if not nombre:
        raise HTTPException(status_code=400, detail="El nombre de la empresa es obligatorio.")

    base_slug = _slugify(nombre)
    slug = base_slug
    counter = 1
    while db.query(Tenant).filter(Tenant.slug == slug).first():
        slug = f"{base_slug}-{counter}"
        counter += 1

    trial_hasta = datetime.utcnow() + timedelta(days=14)
    tenant = Tenant(
        nombre=nombre,
        slug=slug,
        plan=req.get("plan", "trial"),
        ia_engine="cloud",
        activo=True,
        color_marca=req.get("color_marca", "#4F46E5"),
        trial_hasta=trial_hasta,
    )
    db.add(tenant)
    db.flush()

    # Vincular el usuario actual al nuevo tenant como gerente
    user_tenant = UserTenant(
        user_id=current_user.id,
        tenant_id=tenant.id,
        role_en_tenant="gerente",
        es_primario=False,
        activo=True,
    )
    db.add(user_tenant)
    db.commit()
    db.refresh(tenant)

    # Generar nuevo token para el nuevo tenant
    access_token = create_access_token(data={
        "sub":       str(current_user.id),
        "role":      current_user.role,
        "tenant_id": tenant.id,
    })

    return {
        "status":       "created",
        "message":      f"Workspace '{nombre}' creado exitosamente.",
        "access_token": access_token,
        "token_type":   "bearer",
        "tenant": {
            "id":        tenant.id,
            "nombre":    tenant.nombre,
            "slug":      tenant.slug,
            "plan":      tenant.plan,
        }
    }


@router.delete("/workspace/{tenant_id}")
def delete_workspace(
    tenant_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Elimina permanentemente una empresa (tenant) y todos sus datos asociados.
    Solo permitido si el usuario es superadmin_tenant de esa empresa o gerente general.
    """
    from ..models import (
        CargasHistorial,
        DocumentoVectorizado,
        FactFinanzas,
        FactProduccion,
        ParametrosEmpresa,
        StagingFinanzas,
        StagingOperaciones,
        StagingOtros,
        Tenant,
        UserTenant,
    )

    # 1. Validar permisos
    ut = db.query(UserTenant).filter(
        UserTenant.user_id == current_user.id,
        UserTenant.tenant_id == tenant_id
    ).first()

    if not ut or ut.role_en_tenant not in ["superadmin_tenant", "gerente"]:
        raise HTTPException(status_code=403, detail="No tienes permisos para eliminar esta empresa.")

    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not tenant:
        raise HTTPException(status_code=404, detail="Empresa no encontrada.")

    # 2. Borrar datos asociados (Manual cascade para evitar problemas de FK constraints si no tienen CASCADE)
    db.query(FactProduccion).filter(FactProduccion.tenant_id == tenant_id).delete(synchronize_session=False)
    db.query(FactFinanzas).filter(FactFinanzas.tenant_id == tenant_id).delete(synchronize_session=False)
    db.query(StagingOperaciones).filter(StagingOperaciones.tenant_id == tenant_id).delete(synchronize_session=False)
    db.query(StagingFinanzas).filter(StagingFinanzas.tenant_id == tenant_id).delete(synchronize_session=False)
    db.query(StagingOtros).filter(StagingOtros.tenant_id == tenant_id).delete(synchronize_session=False)
    db.query(DocumentoVectorizado).filter(DocumentoVectorizado.tenant_id == tenant_id).delete(synchronize_session=False)
    db.query(ParametrosEmpresa).filter(ParametrosEmpresa.tenant_id == tenant_id).delete(synchronize_session=False)
    db.query(CargasHistorial).filter(CargasHistorial.tenant_id == tenant_id).delete(synchronize_session=False)

    # UserTenant ya tiene cascade en el modelo, pero por las dudas:
    db.query(UserTenant).filter(UserTenant.tenant_id == tenant_id).delete(synchronize_session=False)

    # 3. Borrar el Tenant
    db.delete(tenant)
    db.commit()

    return {"status": "deleted", "message": f"Empresa '{tenant.nombre}' eliminada permanentemente."}


@router.put("/workspace/{tenant_id}")
def update_workspace(
    tenant_id: int,
    data: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Actualiza el nombre de una empresa (tenant).
    Solo permitido si el usuario es superadmin_tenant o gerente.
    """
    from ..models import Tenant, UserTenant

    nuevo_nombre = data.get("nombre", "").strip()
    if not nuevo_nombre:
        raise HTTPException(status_code=400, detail="El nombre de la empresa no puede estar vacío.")

    ut = db.query(UserTenant).filter(
        UserTenant.user_id == current_user.id,
        UserTenant.tenant_id == tenant_id
    ).first()

    if not ut or ut.role_en_tenant not in ["superadmin_tenant", "gerente"]:
        raise HTTPException(status_code=403, detail="No tienes permisos para modificar esta empresa.")

    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not tenant:
        raise HTTPException(status_code=404, detail="Empresa no encontrada.")

    tenant.nombre = nuevo_nombre
    # Generar un nuevo slug si es necesario (opcional)
    # tenant.slug = nuevo_nombre.lower().replace(" ", "-")

    db.commit()

    return {
        "status": "updated",
        "message": f"Empresa renombrada a '{tenant.nombre}'.",
        "tenant": {
            "id": tenant.id,
            "nombre": tenant.nombre,
            "slug": tenant.slug,
            "plan": tenant.plan
        }
    }


# ──────────────────────────────────────────────────────────────────────────────
# 3.3 — Panel de Planes (info pública)
# ──────────────────────────────────────────────────────────────────────────────

@router.get("/plans")
def get_plans():
    """Devuelve los planes disponibles con sus límites y precios."""
    return {
        "plans": [
            {
                "id":          "trial",
                "nombre":      "Trial Gratuito",
                "precio":      "$0",
                "duracion":    "14 días",
                "consultas_ia": 100,
                "usuarios":    3,
                "archivos_gb": 1,
                "features":    ["Dashboard básico", "Chat IA", "Ingesta de datos", "Soporte por email"],
                "cta":         "Empezar gratis",
            },
            {
                "id":          "starter",
                "nombre":      "Starter",
                "precio":      "$49 USD/mes",
                "duracion":    "Mensual",
                "consultas_ia": 1000,
                "usuarios":    10,
                "archivos_gb": 10,
                "features":    ["Todo Trial", "Reportes avanzados", "Alertas automáticas", "RAG completo"],
                "cta":         "Elegir Starter",
                "popular":     False,
            },
            {
                "id":          "business",
                "nombre":      "Business",
                "precio":      "$149 USD/mes",
                "duracion":    "Mensual",
                "consultas_ia": 5000,
                "usuarios":    50,
                "archivos_gb": 100,
                "features":    ["Todo Starter", "White-labeling", "Multi-empresa", "Soporte prioritario", "API Keys"],
                "cta":         "Elegir Business",
                "popular":     True,
            },
            {
                "id":          "enterprise",
                "nombre":      "Enterprise",
                "precio":      "Consultar",
                "duracion":    "Anual",
                "consultas_ia": None,
                "usuarios":    None,
                "archivos_gb": None,
                "features":    ["Todo Business", "IA Local (On-Premise)", "SLA garantizado", "Onboarding dedicado", "Contrato personalizado"],
                "cta":         "Contactar ventas",
                "popular":     False,
            },
        ]
    }
