"""
Panel Master Admin — BizLens AI
================================
Endpoints exclusivos del rol superadmin_global.
Permite ver y gestionar TODAS las empresas (tenants), usuarios y métricas del sistema.
El RLS NO aplica aquí — estas queries son globales y deliberadamente cross-tenant.
"""
from datetime import date, datetime, timedelta
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import extract, func, text
from sqlalchemy.orm import Session

from ..auth import get_current_user
from ..database import get_admin_db
from ..models import (
    AIUsage,
    CargasHistorial,
    StoredFile,
    SystemLog,
    Tenant,
    User,
    UserTenant,
)

router = APIRouter(prefix="/api/admin", tags=["admin"])


# ──────────────────────────────────────────────────────────────────────────────
# Guard: Solo superadmin_global puede acceder
# ──────────────────────────────────────────────────────────────────────────────
def require_superadmin(current_user: User = Depends(get_current_user)):
    if current_user.role != "superadmin_global":
        raise HTTPException(status_code=403, detail="Acceso denegado. Se requiere rol superadmin_global.")
    return current_user


# ──────────────────────────────────────────────────────────────────────────────
# Schemas
# ──────────────────────────────────────────────────────────────────────────────
class TenantUpdateRequest(BaseModel):
    plan:         Optional[str]  = None
    activo:       Optional[bool] = None
    trial_hasta:  Optional[str]  = None  # ISO date string
    nombre:       Optional[str]  = None
    ia_engine:    Optional[str]  = None
    color_marca:  Optional[str]  = None

class GlobalNotificationRequest(BaseModel):
    titulo:   str
    mensaje:  str
    tipo:     str = "info"   # info / warning / success
    plan_filter: Optional[str] = None  # None = todos, "trial" = solo trials, etc.


# ──────────────────────────────────────────────────────────────────────────────
# 4.1 — Dashboard Global: Métricas de Negocio e Infraestructura
# ──────────────────────────────────────────────────────────────────────────────
@router.get("/metrics")
def get_global_metrics(
    db: Session = Depends(get_admin_db),
    _: User = Depends(require_superadmin)
):
    """Métricas globales del sistema para el panel master admin."""
    now = datetime.utcnow()

    # ── Tenants ──────────────────────────────────────────────────────────────
    total_tenants  = db.query(func.count(Tenant.id)).scalar() or 0
    active_tenants = db.query(func.count(Tenant.id)).filter(Tenant.activo == True).scalar() or 0
    trial_tenants  = db.query(func.count(Tenant.id)).filter(Tenant.plan == "trial", Tenant.activo == True).scalar() or 0

    # Trials que vencen en los próximos 7 días
    in_7_days = now + timedelta(days=7)
    trials_expiring = db.query(func.count(Tenant.id)).filter(
        Tenant.plan == "trial",
        Tenant.trial_hasta != None,
        Tenant.trial_hasta <= in_7_days,
        Tenant.activo == True
    ).scalar() or 0

    # Distribución por plan
    plan_dist_rows = db.query(Tenant.plan, func.count(Tenant.id)).group_by(Tenant.plan).all()
    plan_distribution = {row[0]: row[1] for row in plan_dist_rows}

    # ── Usuarios ─────────────────────────────────────────────────────────────
    total_users  = db.query(func.count(User.id)).scalar() or 0
    active_users = db.query(func.count(User.id)).filter(User.is_active == 1).scalar() or 0

    # ── IA Usage ─────────────────────────────────────────────────────────────
    queries_today = db.query(func.count(AIUsage.id)).filter(
        func.date(AIUsage.created_at) == now.date()
    ).scalar() or 0

    queries_month = db.query(func.count(AIUsage.id)).filter(
        extract('year',  AIUsage.created_at) == now.year,
        extract('month', AIUsage.created_at) == now.month,
    ).scalar() or 0

    # IA Engine distribution
    cloud_count = db.query(func.count(Tenant.id)).filter(Tenant.ia_engine == "cloud").scalar() or 0
    local_count = db.query(func.count(Tenant.id)).filter(Tenant.ia_engine == "local").scalar() or 0

    # ── Archivos ─────────────────────────────────────────────────────────────
    total_files = db.query(func.count(StoredFile.id)).scalar() or 0
    total_size_bytes = db.execute(text("SELECT COALESCE(SUM(tamano_bytes), 0) FROM stored_files")).scalar() or 0

    # ── Logs: Errores Recientes (últimas 24h) ─────────────────────────────────
    recent_errors = db.query(func.count(SystemLog.id)).filter(
        SystemLog.status_code >= 400,
        SystemLog.timestamp >= (now - timedelta(days=1)).date()
    ).scalar() or 0

    # ── Top tenants por uso de IA este mes ───────────────────────────────────
    top_tenants_rows = db.execute(text("""
        SELECT t.nombre, COUNT(au.id) as queries
        FROM ai_usage au
        JOIN tenants t ON t.id = au.tenant_id
        WHERE EXTRACT(YEAR FROM au.created_at) = :year
          AND EXTRACT(MONTH FROM au.created_at) = :month
        GROUP BY t.id, t.nombre
        ORDER BY queries DESC
        LIMIT 5
    """), {"year": now.year, "month": now.month}).fetchall()
    top_tenants = [{"nombre": r[0], "queries": r[1]} for r in top_tenants_rows]

    # ── Cargas de archivos en los últimos 7 días ─────────────────────────────
    uploads_week_rows = db.execute(text("""
        SELECT fecha_carga::text, COUNT(*) as cnt
        FROM cargas_historial
        WHERE fecha_carga >= CURRENT_DATE - INTERVAL '7 days'
        GROUP BY fecha_carga
        ORDER BY fecha_carga
    """)).fetchall()
    uploads_week = [{"fecha": r[0], "cantidad": r[1]} for r in uploads_week_rows]

    return {
        "tenants": {
            "total":    total_tenants,
            "activos":  active_tenants,
            "trial":    trial_tenants,
            "trials_expirando_7d": trials_expiring,
            "por_plan": plan_distribution,
        },
        "usuarios": {
            "total":   total_users,
            "activos": active_users,
        },
        "ia": {
            "queries_hoy":  queries_today,
            "queries_mes":  queries_month,
            "cloud_tenants": cloud_count,
            "local_tenants": local_count,
            "top_tenants":  top_tenants,
        },
        "archivos": {
            "total":          total_files,
            "total_gb":       round(total_size_bytes / (1024 ** 3), 2),
            "uploads_semana": uploads_week,
        },
        "sistema": {
            "errores_24h": recent_errors,
        }
    }


# ──────────────────────────────────────────────────────────────────────────────
# 4.2 — Gestión de Tenants (CRUD Global)
# ──────────────────────────────────────────────────────────────────────────────
@router.get("/tenants")
def list_all_tenants(
    skip: int = 0,
    limit: int = 50,
    plan: Optional[str] = None,
    activo: Optional[bool] = None,
    db: Session = Depends(get_admin_db),
    _: User = Depends(require_superadmin)
):
    """Lista todas las empresas registradas con sus métricas."""
    q = db.query(Tenant)
    if plan:
        q = q.filter(Tenant.plan == plan)
    if activo is not None:
        q = q.filter(Tenant.activo == activo)

    tenants = q.offset(skip).limit(limit).all()
    now = datetime.utcnow()

    result = []
    for t in tenants:
        user_count = db.query(func.count(UserTenant.id)).filter(UserTenant.tenant_id == t.id).scalar() or 0
        file_count = db.query(func.count(StoredFile.id)).filter(StoredFile.tenant_id == t.id).scalar() or 0
        queries_month = db.query(func.count(AIUsage.id)).filter(
            AIUsage.tenant_id == t.id,
            extract('year', AIUsage.created_at) == now.year,
            extract('month', AIUsage.created_at) == now.month,
        ).scalar() or 0

        result.append({
            "id":           t.id,
            "nombre":       t.nombre,
            "slug":         t.slug,
            "plan":         t.plan,
            "ia_engine":    t.ia_engine,
            "activo":       t.activo,
            "logo_url":     t.logo_url,
            "color_marca":  t.color_marca,
            "creado_en":    t.creado_en.isoformat() if t.creado_en else None,
            "trial_hasta":  t.trial_hasta.isoformat() if t.trial_hasta else None,
            "usuarios":     user_count,
            "archivos":     file_count,
            "queries_mes":  queries_month,
        })
    return result


@router.get("/tenants/{tenant_id}")
def get_tenant_detail(
    tenant_id: int,
    db: Session = Depends(get_admin_db),
    _: User = Depends(require_superadmin)
):
    """Detalle completo de un tenant, incluyendo sus usuarios."""
    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not tenant:
        raise HTTPException(status_code=404, detail="Empresa no encontrada.")

    users = db.query(User, UserTenant).join(
        UserTenant, UserTenant.user_id == User.id
    ).filter(UserTenant.tenant_id == tenant_id).all()

    files = db.query(StoredFile).filter(StoredFile.tenant_id == tenant_id).limit(20).all()

    return {
        "tenant": {
            "id": tenant.id, "nombre": tenant.nombre, "slug": tenant.slug,
            "plan": tenant.plan, "ia_engine": tenant.ia_engine, "activo": tenant.activo,
            "creado_en": tenant.creado_en.isoformat() if tenant.creado_en else None,
            "trial_hasta": tenant.trial_hasta.isoformat() if tenant.trial_hasta else None,
            "color_marca": tenant.color_marca, "logo_url": tenant.logo_url,
        },
        "usuarios": [
            {
                "id": u.id, "nombre": u.nombre, "email": u.email,
                "role": ut.role_en_tenant, "activo": u.is_active == 1,
            }
            for u, ut in users
        ],
        "archivos_recientes": [
            {"nombre": f.nombre_archivo, "tipo": f.tipo_archivo, "fecha": str(f.created_at)}
            for f in files
        ],
    }


@router.put("/tenants/{tenant_id}")
def update_tenant(
    tenant_id: int,
    req: TenantUpdateRequest,
    db: Session = Depends(get_admin_db),
    _: User = Depends(require_superadmin)
):
    """Actualiza un tenant: plan, estado, trial, branding."""
    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not tenant:
        raise HTTPException(status_code=404, detail="Empresa no encontrada.")

    if req.plan is not None:
        tenant.plan = req.plan
    if req.activo is not None:
        tenant.activo = req.activo
    if req.nombre is not None:
        tenant.nombre = req.nombre
    if req.ia_engine is not None:
        tenant.ia_engine = req.ia_engine
    if req.color_marca is not None:
        tenant.color_marca = req.color_marca
    if req.trial_hasta is not None:
        try:
            tenant.trial_hasta = datetime.fromisoformat(req.trial_hasta)
        except ValueError:
            raise HTTPException(status_code=400, detail="Formato de fecha inválido. Use ISO 8601.")

    db.commit()
    db.refresh(tenant)
    return {"status": "ok", "tenant_id": tenant.id, "plan": tenant.plan, "activo": tenant.activo}


@router.post("/tenants/{tenant_id}/extend-trial")
def extend_trial(
    tenant_id: int,
    db: Session = Depends(get_admin_db),
    _: User = Depends(require_superadmin)
):
    """Extiende el trial de un tenant por 7 días desde hoy."""
    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not tenant:
        raise HTTPException(status_code=404, detail="Empresa no encontrada.")

    base = max(tenant.trial_hasta or datetime.utcnow(), datetime.utcnow())
    tenant.trial_hasta = base + timedelta(days=7)
    tenant.plan = "trial"
    tenant.activo = True
    db.commit()
    return {"status": "ok", "trial_hasta": tenant.trial_hasta.isoformat()}


@router.post("/tenants/{tenant_id}/suspend")
def suspend_tenant(
    tenant_id: int,
    db: Session = Depends(get_admin_db),
    _: User = Depends(require_superadmin)
):
    """Suspende instantáneamente una empresa (bloquea todos sus usuarios)."""
    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not tenant:
        raise HTTPException(status_code=404, detail="Empresa no encontrada.")
    if tenant_id == 1:
        raise HTTPException(status_code=400, detail="No podés suspender el tenant inicial.")

    tenant.activo = False
    db.commit()
    return {"status": "suspended", "tenant_id": tenant_id}


@router.post("/tenants/{tenant_id}/activate")
def activate_tenant(
    tenant_id: int,
    db: Session = Depends(get_admin_db),
    _: User = Depends(require_superadmin)
):
    """Reactiva una empresa suspendida."""
    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not tenant:
        raise HTTPException(status_code=404, detail="Empresa no encontrada.")
    tenant.activo = True
    db.commit()
    return {"status": "active", "tenant_id": tenant_id}


@router.delete("/tenants/{tenant_id}")
def delete_tenant(
    tenant_id: int,
    db: Session = Depends(get_admin_db),
    _: User = Depends(require_superadmin)
):
    """Elimina permanentemente un tenant y todos sus datos."""
    if tenant_id == 1:
        raise HTTPException(status_code=400, detail="No podés eliminar el tenant inicial.")
    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not tenant:
        raise HTTPException(status_code=404, detail="Empresa no encontrada.")
    db.delete(tenant)
    db.commit()
    return {"status": "deleted", "tenant_id": tenant_id}


# ──────────────────────────────────────────────────────────────────────────────
# 4.3 — Auditoría Global (Logs unificados de TODOS los tenants)
# ──────────────────────────────────────────────────────────────────────────────
@router.get("/logs")
def get_global_logs(
    skip: int = 0,
    limit: int = 100,
    tenant_id: Optional[int] = None,
    status_min: Optional[int] = None,
    db: Session = Depends(get_admin_db),
    _: User = Depends(require_superadmin)
):
    """Logs de auditoría global de todos los tenants."""
    q = db.query(SystemLog).order_by(SystemLog.id.desc())
    if tenant_id:
        q = q.filter(SystemLog.tenant_id == tenant_id)
    if status_min:
        q = q.filter(SystemLog.status_code >= status_min)

    logs = q.offset(skip).limit(limit).all()
    return [
        {
            "id": l.id, "user_email": l.user_email, "action": l.action,
            "endpoint": l.endpoint, "method": l.method, "status_code": l.status_code,
            "ip_address": l.ip_address, "details": l.details,
            "timestamp": str(l.timestamp), "tenant_id": l.tenant_id,
        }
        for l in logs
    ]


# ──────────────────────────────────────────────────────────────────────────────
# 4.4 — Crear nuevo Tenant (registro corporativo por Admin)
# ──────────────────────────────────────────────────────────────────────────────
@router.post("/tenants")
def create_tenant(
    req: dict,
    db: Session = Depends(get_admin_db),
    _: User = Depends(require_superadmin)
):
    """Crea una nueva empresa manualmente desde el panel admin."""
    nombre = req.get("nombre", "").strip()
    if not nombre:
        raise HTTPException(status_code=400, detail="El nombre de la empresa es obligatorio.")

    slug = req.get("slug") or nombre.lower().replace(" ", "-")
    plan = req.get("plan", "trial")
    trial_days = req.get("trial_days", 14)

    existing = db.query(Tenant).filter(Tenant.slug == slug).first()
    if existing:
        raise HTTPException(status_code=409, detail=f"Ya existe una empresa con slug '{slug}'.")

    trial_hasta = datetime.utcnow() + timedelta(days=trial_days) if plan == "trial" else None

    tenant = Tenant(
        nombre=nombre,
        slug=slug,
        plan=plan,
        ia_engine=req.get("ia_engine", "cloud"),
        activo=True,
        color_marca=req.get("color_marca"),
        trial_hasta=trial_hasta,
    )
    db.add(tenant)
    db.commit()
    db.refresh(tenant)
    return {"status": "created", "tenant": {"id": tenant.id, "nombre": tenant.nombre, "plan": tenant.plan}}


# ──────────────────────────────────────────────────────────────────────────────
# Promote user to superadmin_global
# ──────────────────────────────────────────────────────────────────────────────
@router.post("/users/{user_id}/promote")
def promote_to_superadmin(
    user_id: int,
    db: Session = Depends(get_admin_db),
    current_user: User = Depends(require_superadmin)
):
    """Promueve a un usuario al rol superadmin_global."""
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="Usuario no encontrado.")
    user.role = "superadmin_global"
    db.commit()
    return {"status": "promoted", "user_id": user_id, "new_role": "superadmin_global"}
