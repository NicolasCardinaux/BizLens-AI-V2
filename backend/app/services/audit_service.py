"""
app/services/audit_service.py — Servicio de Auditoría y Logs del Sistema

Persiste y consulta eventos de auditoría (SystemLog) del backend.
"""
import logging
from datetime import datetime
from typing import List, Optional

from sqlalchemy import desc
from sqlalchemy.orm import Session

from .. import models

logger = logging.getLogger(__name__)


def log_event(
    db: Session,
    *,
    action: str,
    user_id: Optional[int] = None,
    user_email: Optional[str] = None,
    tenant_id: Optional[int] = None,
    endpoint: Optional[str] = None,
    method: Optional[str] = None,
    status_code: Optional[int] = None,
    ip_address: Optional[str] = None,
    details: Optional[str] = None,
) -> models.SystemLog:
    """Persiste un evento de auditoría en la tabla system_logs."""
    try:
        log = models.SystemLog(
            action=action,
            user_id=user_id,
            user_email=user_email,
            tenant_id=tenant_id,
            endpoint=endpoint,
            method=method,
            status_code=status_code,
            ip_address=ip_address,
            details=details[:2000] if details else None,
            timestamp=datetime.utcnow(),
        )
        db.add(log)
        db.commit()
        db.refresh(log)
        return log
    except Exception as e:
        logger.error(f"audit_service.log_event error: {e}")
        db.rollback()
        raise


def get_logs(
    db: Session,
    tenant_id: Optional[int] = None,
    user_id: Optional[int] = None,
    action: Optional[str] = None,
    skip: int = 0,
    limit: int = 50,
) -> List[models.SystemLog]:
    """Consulta logs de auditoría con filtros opcionales."""
    q = db.query(models.SystemLog)
    if tenant_id is not None:
        q = q.filter(models.SystemLog.tenant_id == tenant_id)
    if user_id is not None:
        q = q.filter(models.SystemLog.user_id == user_id)
    if action:
        q = q.filter(models.SystemLog.action.ilike(f"%{action}%"))
    return q.order_by(desc(models.SystemLog.timestamp)).offset(skip).limit(limit).all()


def count_logs(
    db: Session,
    tenant_id: Optional[int] = None,
    action: Optional[str] = None,
) -> int:
    q = db.query(models.SystemLog)
    if tenant_id is not None:
        q = q.filter(models.SystemLog.tenant_id == tenant_id)
    if action:
        q = q.filter(models.SystemLog.action.ilike(f"%{action}%"))
    return q.count()


def get_recent_events(
    db: Session,
    tenant_id: int,
    limit: int = 10,
) -> List[models.SystemLog]:
    """Obtiene los últimos eventos para el dashboard de actividad reciente."""
    return (
        db.query(models.SystemLog)
        .filter(models.SystemLog.tenant_id == tenant_id)
        .order_by(desc(models.SystemLog.timestamp))
        .limit(limit)
        .all()
    )
