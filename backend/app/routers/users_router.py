from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..auth import get_current_user, get_password_hash, require_role
from ..database import get_db
from ..models import ChatSession, StoredFile, SystemLog, User
from ..schemas import UserCreate, UserResponse, UserUpdate

router = APIRouter(prefix="/api/users", tags=["users"])

@router.get("", response_model=List[UserResponse])
def get_users(
    q: Optional[str] = None,
    role: Optional[str] = None,
    skip: int = 0,
    limit: int = 100,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("gerente", "operario", "analista_it", "superadmin_tenant", "superadmin_global"))
):
    from ..database import get_tenant_context
    target_tenant_id = get_tenant_context() or current_user.tenant_id
    query = db.query(User)
    if target_tenant_id:
        query = query.filter(User.tenant_id == target_tenant_id)
    if q:
        query = query.filter(User.nombre.ilike(f"%{q}%") | User.email.ilike(f"%{q}%"))
    if role:
        query = query.filter(User.role == role)
    return query.offset(skip).limit(limit).all()

@router.post("", response_model=UserResponse)
def create_user(user: UserCreate, db: Session = Depends(get_db), current_user: User = Depends(require_role("gerente", "superadmin_tenant", "superadmin_global"))):
    db_user = db.query(User).filter(User.email == user.email).first()
    if db_user:
        raise HTTPException(status_code=400, detail="Email ya registrado")

    from ..database import get_tenant_context
    target_tenant_id = get_tenant_context() or current_user.tenant_id or 1

    hashed_password = get_password_hash(user.password)
    new_user = User(
        nombre=user.nombre,
        email=user.email,
        hashed_password=hashed_password,
        role=user.role,
        empresa=user.empresa,
        tenant_id=target_tenant_id,  # heredar tenant del creador
        is_active=1,
    )
    db.add(new_user)
    db.commit()
    db.refresh(new_user)

    # Crear relación user_tenants
    from ..models import UserTenant
    existing_ut = db.query(UserTenant).filter(
        UserTenant.user_id == new_user.id,
        UserTenant.tenant_id == target_tenant_id
    ).first()
    if not existing_ut:
        ut = UserTenant(
            user_id=new_user.id,
            tenant_id=target_tenant_id,
            role_en_tenant=user.role,
            es_primario=True,
            activo=True,
        )
        db.add(ut)
        db.commit()

    return new_user

@router.put("/{user_id}", response_model=UserResponse)
def update_user(user_id: int, user_update: UserUpdate, db: Session = Depends(get_db), current_user: User = Depends(require_role("gerente"))):
    db_user = db.query(User).filter(User.id == user_id).first()
    if not db_user:
        raise HTTPException(status_code=404, detail="Usuario no encontrado")

    if current_user.id == user_id and user_update.is_active == 0:
        raise HTTPException(status_code=400, detail="No puedes desactivar tu propia cuenta.")

    update_data = user_update.model_dump(exclude_unset=True)

    if 'password' in update_data:
        pwd = update_data.pop('password')
        if pwd:
            db_user.hashed_password = get_password_hash(pwd)

    for key, value in update_data.items():
        setattr(db_user, key, value)

    db.commit()
    db.refresh(db_user)
    return db_user

@router.delete("/{user_id}")
def delete_user(user_id: int, db: Session = Depends(get_db), current_user: User = Depends(require_role("gerente"))):
    if current_user.id == user_id:
        raise HTTPException(status_code=400, detail="No puedes eliminar tu propia cuenta.")

    db_user = db.query(User).filter(User.id == user_id).first()
    if not db_user:
        raise HTTPException(status_code=404, detail="Usuario no encontrado")

    # Desvincular registros dependientes para evitar errores de integridad (ForeignKeyViolation)
    db.query(SystemLog).filter(SystemLog.user_id == user_id).update({"user_id": None})
    db.query(StoredFile).filter(StoredFile.uploaded_by == user_id).update({"uploaded_by": None})
    db.query(ChatSession).filter(ChatSession.user_id == user_id).update({"user_id": None})

    db.delete(db_user)
    db.commit()
    return {"status": "success", "message": "Usuario eliminado"}

@router.put("/{user_id}/suspend")
def suspend_user(user_id: int, db: Session = Depends(get_db), current_user: User = Depends(require_role("gerente"))):
    if current_user.id == user_id:
        raise HTTPException(status_code=400, detail="No puedes suspender tu propia cuenta.")

    db_user = db.query(User).filter(User.id == user_id).first()
    if not db_user:
        raise HTTPException(status_code=404, detail="Usuario no encontrado")

    db_user.is_active = 0
    db.commit()
    return {"status": "success", "message": "Usuario desactivado"}

@router.put("/{user_id}/restore")
def restore_user(user_id: int, db: Session = Depends(get_db), current_user: User = Depends(require_role("gerente"))):
    db_user = db.query(User).filter(User.id == user_id).first()
    if not db_user:
        raise HTTPException(status_code=404, detail="Usuario no encontrado")

    db_user.is_active = 1
    db.commit()
    return {"status": "success", "message": "Usuario reactivado"}

@router.get("/stats")
def get_users_stats(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("gerente"))
):
    """Estadísticas de usuarios del tenant activo."""
    from sqlalchemy import func

    # Asumiendo que el User tiene tenant_id o que el RLS filtra los usuarios automáticamente.
    # En nuestro modelo, todos los queries ya están scopeados por tenant_id vía el middleware RLS o explícitamente.
    # Filtramos por tenant_id por seguridad adicional.
    total = db.query(User).filter(User.tenant_id == current_user.tenant_id).count()
    activos = db.query(User).filter(User.tenant_id == current_user.tenant_id, User.is_active == 1).count()

    por_rol = db.query(User.role, func.count(User.id)).filter(
        User.tenant_id == current_user.tenant_id
    ).group_by(User.role).all()

    return {
        "total": total,
        "activos": activos,
        "inactivos": total - activos,
        "por_rol": {rol: count for rol, count in por_rol},
    }

class ResetPasswordRequest(BaseModel):
    new_password: str

@router.post("/{user_id}/reset-password")
def reset_user_password(
    user_id: int,
    req: ResetPasswordRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("gerente"))
):
    """Permite a un gerente resetear la contraseña de un usuario del mismo tenant."""
    if len(req.new_password) < 8:
        raise HTTPException(400, "La contraseña debe tener al menos 8 caracteres")

    user = db.query(User).filter(
        User.id == user_id,
        User.tenant_id == current_user.tenant_id
    ).first()

    if not user:
        raise HTTPException(404, "Usuario no encontrado")
    if user.id == current_user.id:
        raise HTTPException(400, "No podés resetear tu propia contraseña desde este endpoint")

    user.hashed_password = get_password_hash(req.new_password)
    db.commit()

    return {"status": "success", "message": f"Contraseña de {user.email} actualizada exitosamente"}


# ──────────────────────────────────────────────────────────────────────────────
# Enterprise User Management — Fase 4.3
# ──────────────────────────────────────────────────────────────────────────────

class RoleChangeRequest(BaseModel):
    role: str

class StatusChangeRequest(BaseModel):
    status: str   # 'active' | 'suspended'

class BulkActionRequest(BaseModel):
    user_ids: List[int]
    action: str   # 'activate' | 'suspend'


VALID_ROLES = {"gerente", "analista_it", "operario", "viewer"}
VALID_STATUSES = {"active", "suspended"}


@router.put("/{user_id}/role")
def change_user_role(
    user_id: int,
    body: RoleChangeRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("gerente")),
):
    """Cambia el rol de un usuario dentro del mismo tenant."""
    if body.role not in VALID_ROLES:
        raise HTTPException(status_code=400, detail=f"Rol inválido. Permitidos: {', '.join(VALID_ROLES)}")

    target = db.query(User).filter(
        User.id == user_id,
        User.tenant_id == current_user.tenant_id,
    ).first()
    if not target:
        raise HTTPException(status_code=404, detail="Usuario no encontrado.")
    if target.id == current_user.id:
        raise HTTPException(status_code=400, detail="No podés cambiar tu propio rol.")

    old_role = target.role
    target.role = body.role
    db.commit()

    return {"status": "success", "user_id": user_id, "old_role": old_role, "new_role": body.role}


@router.put("/{user_id}/status")
def change_user_status(
    user_id: int,
    body: StatusChangeRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("gerente")),
):
    """Activa o suspende un usuario del tenant."""
    if body.status not in VALID_STATUSES:
        raise HTTPException(status_code=400, detail="status debe ser 'active' o 'suspended'")

    target = db.query(User).filter(
        User.id == user_id,
        User.tenant_id == current_user.tenant_id,
    ).first()
    if not target:
        raise HTTPException(status_code=404, detail="Usuario no encontrado.")
    if target.id == current_user.id and body.status == "suspended":
        raise HTTPException(status_code=400, detail="No podés suspender tu propia cuenta.")

    target.is_active = 1 if body.status == "active" else 0
    db.commit()

    return {"status": "success", "user_id": user_id, "new_status": body.status}


@router.get("/{user_id}/audit")
def get_user_audit(
    user_id: int,
    limit: int = 50,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("gerente", "operario")),
):
    """Historial de accesos y eventos del sistema para un usuario específico."""
    # Solo gerentes o el propio usuario pueden ver el historial
    if current_user.id != user_id and current_user.role not in ("gerente", "superadmin_global"):
        raise HTTPException(status_code=403, detail="Acceso denegado.")

    logs = (
        db.query(SystemLog)
        .filter(SystemLog.user_id == user_id)
        .order_by(SystemLog.timestamp.desc())
        .limit(limit)
        .all()
    )
    return [
        {
            "id": log.id,
            "action": log.action,
            "endpoint": log.endpoint,
            "method": log.method,
            "status_code": log.status_code,
            "ip_address": log.ip_address,
            "timestamp": log.timestamp.isoformat() if log.timestamp else None,
        }
        for log in logs
    ]


@router.get("/stats")
def get_user_stats(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("gerente")),
):
    """Estadísticas de usuarios del tenant: totales, activos, por rol."""
    tenant_id = current_user.tenant_id
    users = db.query(User).filter(User.tenant_id == tenant_id).all()

    total = len(users)
    activos = sum(1 for u in users if u.is_active)
    suspendidos = total - activos

    by_role = {}
    for u in users:
        by_role[u.role] = by_role.get(u.role, 0) + 1

    con_2fa = sum(1 for u in users if getattr(u, "is_2fa_enabled", False))

    return {
        "total": total,
        "activos": activos,
        "suspendidos": suspendidos,
        "por_rol": by_role,
        "con_2fa": con_2fa,
        "porcentaje_2fa": round(con_2fa / max(total, 1) * 100, 1),
    }


@router.post("/bulk-action")
def bulk_user_action(
    body: BulkActionRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("gerente")),
):
    """Aplica una acción (activate/suspend) a una lista de usuarios del tenant."""
    if body.action not in ("activate", "suspend"):
        raise HTTPException(status_code=400, detail="action debe ser 'activate' o 'suspend'")
    if not body.user_ids:
        raise HTTPException(status_code=400, detail="user_ids no puede estar vacío.")

    new_status = 1 if body.action == "activate" else 0
    affected = 0

    for uid in body.user_ids:
        if uid == current_user.id:
            continue   # No permitir auto-suspensión
        user = db.query(User).filter(
            User.id == uid,
            User.tenant_id == current_user.tenant_id,
        ).first()
        if user:
            user.is_active = new_status
            affected += 1

    db.commit()
    return {"status": "success", "action": body.action, "affected": affected}
