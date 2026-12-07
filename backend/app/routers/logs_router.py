"""
app/routers/logs_router.py — Audit & Observability Dashboard (Fase 4.4)

Endpoints enterprise para monitoreo en tiempo real del sistema:
- GET  /api/logs            — Timeline paginado con filtros avanzados
- GET  /api/logs/metrics    — Métricas de observabilidad (KPIs de sistema)
- GET  /api/logs/export     — Exportar logs a CSV (StreamingResponse)
- GET  /api/logs/etl        — Logs específicos del pipeline ETL
- WS   /api/logs/live       — Stream WebSocket en tiempo real
"""
import asyncio
import csv
import io
import json
from datetime import datetime, timedelta
from typing import List, Optional

from fastapi import APIRouter, Depends, Query, WebSocket, WebSocketDisconnect
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, ConfigDict
from sqlalchemy import and_, desc, func
from sqlalchemy.orm import Session

from ..auth import get_current_user, require_role
from ..database import get_db, get_tenant_context
from ..models import AIUsage, CargasHistorial, ETLAuditLog, SystemLog, User

router = APIRouter(prefix="/api/logs", tags=["logs"])


# ──────────────────────────────────────────────────────────────────────────────
# Schemas
# ──────────────────────────────────────────────────────────────────────────────

class SystemLogResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_email: Optional[str] = None
    action: str
    endpoint: Optional[str] = None
    method: Optional[str] = None
    status_code: Optional[int] = None
    ip_address: Optional[str] = None
    details: Optional[str] = None
    timestamp: datetime
    tenant_id: Optional[int] = None

class PaginatedLogsResponse(BaseModel):
    items: List[SystemLogResponse]
    total: int
    page: int
    pages: int
    limit: int


# ──────────────────────────────────────────────────────────────────────────────
# Helpers
# ──────────────────────────────────────────────────────────────────────────────

def _build_log_query(db: Session, tenant_id: Optional[int], action: Optional[str],
                     user_email: Optional[str], start_date: Optional[str],
                     end_date: Optional[str], severity: Optional[str]):
    q = db.query(SystemLog)
    if tenant_id:
        q = q.filter(SystemLog.tenant_id == tenant_id)
    if action:
        q = q.filter(SystemLog.action.ilike(f"%{action}%"))
    if user_email:
        q = q.filter(SystemLog.user_email.ilike(f"%{user_email}%"))
    if start_date:
        try:
            q = q.filter(SystemLog.timestamp >= datetime.fromisoformat(start_date))
        except ValueError:
            pass
    if end_date:
        try:
            q = q.filter(SystemLog.timestamp <= datetime.fromisoformat(end_date))
        except ValueError:
            pass
    if severity == "error":
        q = q.filter(SystemLog.status_code >= 400)
    elif severity == "warning":
        q = q.filter(SystemLog.status_code.between(300, 399))
    elif severity == "info":
        q = q.filter(SystemLog.status_code < 300)
    return q


# ──────────────────────────────────────────────────────────────────────────────
# GET /api/logs — Timeline paginado
# ──────────────────────────────────────────────────────────────────────────────

@router.get("", response_model=PaginatedLogsResponse)
def get_logs(
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=500),
    action: Optional[str] = None,
    user_email: Optional[str] = None,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    severity: Optional[str] = None,        # info | warning | error
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("gerente", "superadmin_global")),
):
    """
    Timeline paginado de eventos del sistema con filtros avanzados.
    - superadmin_global: ve todos los tenants
    - gerente: solo su tenant
    """
    tenant_id = None
    if current_user.role != "superadmin_global":
        tenant_id = get_tenant_context() or current_user.tenant_id

    q = _build_log_query(db, tenant_id, action, user_email, start_date, end_date, severity)
    total = q.count()
    items = q.order_by(desc(SystemLog.timestamp)).offset(skip).limit(limit).all()
    page = (skip // limit) + 1
    pages = max(1, (total + limit - 1) // limit)

    return PaginatedLogsResponse(items=items, total=total, page=page, pages=pages, limit=limit)


# ──────────────────────────────────────────────────────────────────────────────
# GET /api/logs/metrics — KPIs de observabilidad
# ──────────────────────────────────────────────────────────────────────────────

@router.get("/metrics")
def get_metrics(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("gerente", "superadmin_global")),
):
    """Métricas de sistema: eventos, errores, ETL jobs, success rate, actividad por hora."""
    tenant_id = get_tenant_context() or current_user.tenant_id
    since_24h = datetime.utcnow() - timedelta(hours=24)
    today_start = datetime.utcnow().replace(hour=0, minute=0, second=0, microsecond=0)

    base_q = db.query(SystemLog)
    if tenant_id and current_user.role != "superadmin_global":
        base_q = base_q.filter(SystemLog.tenant_id == tenant_id)

    total_24h = base_q.filter(SystemLog.timestamp >= since_24h).count()
    errors_24h = base_q.filter(
        SystemLog.timestamp >= since_24h,
        SystemLog.status_code >= 400,
    ).count()

    # ETL jobs hoy
    etl_q = db.query(ETLAuditLog)
    if tenant_id and current_user.role != "superadmin_global":
        etl_q = etl_q.filter(ETLAuditLog.tenant_id == tenant_id)
    etl_today = etl_q.filter(ETLAuditLog.created_at >= today_start).count()

    # Archivos procesados total
    arch_q = db.query(CargasHistorial)
    if tenant_id and current_user.role != "superadmin_global":
        arch_q = arch_q.filter(CargasHistorial.tenant_id == tenant_id)
    archivos_total = arch_q.count()

    # Actividad por hora — últimas 24h
    events_by_hour = []
    for i in range(24):
        hour_start = since_24h + timedelta(hours=i)
        hour_end = hour_start + timedelta(hours=1)
        count = base_q.filter(
            SystemLog.timestamp >= hour_start,
            SystemLog.timestamp < hour_end,
        ).count()
        events_by_hour.append({"hour": hour_start.strftime("%H:00"), "events": count})

    success_rate = round((1 - errors_24h / max(total_24h, 1)) * 100, 1)

    return {
        "total_events_24h": total_24h,
        "total_errors_24h": errors_24h,
        "etl_jobs_today": etl_today,
        "success_rate_pct": success_rate,
        "archivos_procesados_total": archivos_total,
        "events_by_hour": events_by_hour,
    }


# ──────────────────────────────────────────────────────────────────────────────
# GET /api/logs/export — Exportar CSV
# ──────────────────────────────────────────────────────────────────────────────

@router.get("/export")
def export_logs(
    action: Optional[str] = None,
    user_email: Optional[str] = None,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    severity: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("gerente", "superadmin_global")),
):
    """Exporta los logs filtrados como archivo CSV descargable."""
    tenant_id = None
    if current_user.role != "superadmin_global":
        tenant_id = get_tenant_context() or current_user.tenant_id

    q = _build_log_query(db, tenant_id, action, user_email, start_date, end_date, severity)
    logs = q.order_by(desc(SystemLog.timestamp)).limit(5000).all()

    def generate():
        output = io.StringIO()
        writer = csv.writer(output)
        writer.writerow(["ID", "Timestamp", "Acción", "Usuario", "Endpoint",
                         "Método", "Código HTTP", "IP", "Detalles"])
        for log in logs:
            writer.writerow([
                log.id,
                log.timestamp.isoformat() if log.timestamp else "",
                log.action,
                log.user_email or "",
                log.endpoint or "",
                log.method or "",
                log.status_code or "",
                log.ip_address or "",
                (log.details or "")[:200],
            ])
        yield output.getvalue()

    filename = f"audit_log_{datetime.now().strftime('%Y%m%d_%H%M%S')}.csv"
    return StreamingResponse(
        generate(),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


# ──────────────────────────────────────────────────────────────────────────────
# GET /api/logs/etl — Logs del pipeline ETL
# ──────────────────────────────────────────────────────────────────────────────

@router.get("/etl")
def get_etl_logs(
    id_carga: Optional[int] = None,
    sheet_name: Optional[str] = None,
    status: Optional[str] = None,
    skip: int = 0,
    limit: int = 100,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("gerente", "superadmin_global")),
):
    """Logs del pipeline ETL con trazabilidad por fase."""
    tenant_id = get_tenant_context() or current_user.tenant_id
    q = db.query(ETLAuditLog)
    if current_user.role != "superadmin_global" and tenant_id:
        q = q.filter(ETLAuditLog.tenant_id == tenant_id)
    if id_carga:
        q = q.filter(ETLAuditLog.id_carga == id_carga)
    if sheet_name:
        q = q.filter(ETLAuditLog.sheet_name.ilike(f"%{sheet_name}%"))
    if status:
        q = q.filter(ETLAuditLog.status == status.upper())

    total = q.count()
    items = q.order_by(desc(ETLAuditLog.created_at)).offset(skip).limit(limit).all()

    return {
        "total": total,
        "items": [
            {
                "id": r.id,
                "id_carga": r.id_carga,
                "sheet_name": r.sheet_name,
                "fase": r.fase,
                "status": r.status,
                "registros_extraidos": r.registros_extraidos,
                "registros_descartados": r.registros_descartados,
                "duracion_segundos": float(r.duracion_segundos) if r.duracion_segundos else None,
                "warnings": r.warnings,
                "errores": r.errores,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in items
        ],
    }


# ──────────────────────────────────────────────────────────────────────────────
# WebSocket /api/logs/live — Stream en tiempo real
# ──────────────────────────────────────────────────────────────────────────────

@router.websocket("/live")
async def logs_live(websocket: WebSocket, db: Session = Depends(get_db)):
    """
    WebSocket que envía los últimos 20 eventos al conectar,
    luego hace polling cada 3s y envía solo los nuevos eventos.
    """
    await websocket.accept()
    try:
        # Enviar los últimos 20 eventos al conectar
        recent = (
            db.query(SystemLog)
            .order_by(desc(SystemLog.timestamp))
            .limit(20)
            .all()
        )
        for log in reversed(recent):
            await websocket.send_text(json.dumps({
                "type": "event",
                "data": {
                    "id": log.id,
                    "action": log.action,
                    "user_email": log.user_email,
                    "endpoint": log.endpoint,
                    "status_code": log.status_code,
                    "timestamp": log.timestamp.isoformat() if log.timestamp else None,
                    "details": log.details,
                }
            }))

        last_id = recent[0].id if recent else 0

        while True:
            await asyncio.sleep(3)
            new_logs = (
                db.query(SystemLog)
                .filter(SystemLog.id > last_id)
                .order_by(SystemLog.id.asc())
                .limit(50)
                .all()
            )
            for log in new_logs:
                await websocket.send_text(json.dumps({
                    "type": "event",
                    "data": {
                        "id": log.id,
                        "action": log.action,
                        "user_email": log.user_email,
                        "endpoint": log.endpoint,
                        "status_code": log.status_code,
                        "timestamp": log.timestamp.isoformat() if log.timestamp else None,
                        "details": log.details,
                    }
                }))
                last_id = log.id

            await websocket.send_text(json.dumps({"type": "ping"}))

    except WebSocketDisconnect:
        pass
    except Exception:
        try:
            await websocket.close()
        except Exception:
            pass
