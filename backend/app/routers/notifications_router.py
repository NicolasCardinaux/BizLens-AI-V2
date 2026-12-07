"""
notifications_router.py — BizLens AI Enterprise
Centro de notificaciones del sistema. Alimentado por el ETL, KPIs y validaciones.
"""
from datetime import datetime
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..auth import get_current_user
from ..database import get_db
from ..models import Notification, User

router = APIRouter(prefix="/api/notifications", tags=["notifications"])


class NotificationOut(BaseModel):
    id: int
    tipo: str
    titulo: str
    mensaje: Optional[str] = None
    meta_data: Optional[dict] = None
    leida: bool
    created_at: datetime

    class Config:
        from_attributes = True


@router.get("", response_model=List[NotificationOut])
def get_notifications(
    skip: int = 0,
    limit: int = 30,
    solo_no_leidas: bool = False,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Lista las notificaciones del usuario actual, ordenadas por fecha desc."""
    q = db.query(Notification).filter(
        Notification.tenant_id == current_user.tenant_id
    )
    if solo_no_leidas:
        q = q.filter(Notification.leida == False)
    return q.order_by(Notification.created_at.desc()).offset(skip).limit(limit).all()


@router.get("/unread-count")
def get_unread_count(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Retorna el conteo de notificaciones no leídas (para el badge de la campana)."""
    count = db.query(Notification).filter(
        Notification.tenant_id == current_user.tenant_id,
        Notification.leida == False,
    ).count()
    return {"count": count}


@router.post("/{notification_id}/read")
def mark_as_read(
    notification_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Marca una notificación específica como leída."""
    notif = db.query(Notification).filter(
        Notification.id == notification_id,
        Notification.tenant_id == current_user.tenant_id,
    ).first()
    if not notif:
        raise HTTPException(status_code=404, detail="Notificación no encontrada")
    notif.leida = True
    db.commit()
    return {"status": "ok"}


@router.post("/read-all")
def mark_all_as_read(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Marca todas las notificaciones del tenant como leídas."""
    db.query(Notification).filter(
        Notification.tenant_id == current_user.tenant_id,
        Notification.leida == False,
    ).update({"leida": True})
    db.commit()
    return {"status": "ok", "message": "Todas las notificaciones marcadas como leídas"}


@router.delete("/{notification_id}")
def delete_notification(
    notification_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Elimina una notificación por ID."""
    notif = db.query(Notification).filter(
        Notification.id == notification_id,
        Notification.tenant_id == current_user.tenant_id,
    ).first()
    if not notif:
        raise HTTPException(status_code=404, detail="Notificación no encontrada")
    db.delete(notif)
    db.commit()
    return {"status": "ok"}


@router.delete("")
def delete_all_read(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Elimina todas las notificaciones ya leídas del tenant."""
    db.query(Notification).filter(
        Notification.tenant_id == current_user.tenant_id,
        Notification.leida == True,
    ).delete()
    db.commit()
    return {"status": "ok", "message": "Notificaciones leídas eliminadas"}


@router.delete("/all")
def delete_all_notifications(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Elimina TODAS las notificaciones del tenant (leídas y no leídas)."""
    db.query(Notification).filter(
        Notification.tenant_id == current_user.tenant_id,
    ).delete()
    db.commit()
    return {"status": "ok", "message": "Todas las notificaciones eliminadas"}


# ── Helper interno para crear notificaciones desde otros módulos ──────────────

def crear_notificacion(
    db: Session,
    tenant_id: int,
    tipo: str,
    titulo: str,
    mensaje: str = "",
    metadata: dict = None,
    user_id: int = None,
):
    """
    Helper para crear notificaciones desde el ETL, KPI engine y otros módulos.
    No requiere autenticación — se llama internamente desde workers y routers.

    Tipos disponibles:
    - etl_inicio: Archivo enviado a procesar
    - etl_completado: Procesamiento exitoso
    - etl_error: Error durante el procesamiento
    - etl_warning: Completado con advertencias
    - etl_timeout: Timeout de procesamiento
    - validacion_pendiente: Registros AMBIGUOUS esperando revisión
    - alerta_kpi: KPI cruzó umbral crítico
    """
    try:
        notif = Notification(
            tenant_id=tenant_id,
            user_id=user_id,
            tipo=tipo,
            titulo=titulo,
            mensaje=mensaje,
            meta_data=metadata or {},
            leida=False,
        )
        db.add(notif)
        db.commit()
        print(f"[Notifications] ✓ Notificación creada: [{tipo}] {titulo}", flush=True)
    except Exception as e:
        print(f"[Notifications] Error creando notificación: {e}", flush=True)
        try:
            db.rollback()
        except Exception:
            pass
