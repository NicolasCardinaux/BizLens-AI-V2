"""
webhook_router.py — BizLens AI Fase 7.2
CRUD de webhooks + historial de entregas + endpoint de prueba.
"""
import secrets
from typing import Any, List, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, HttpUrl
from sqlalchemy.orm import Session

from ..auth import get_current_user
from ..database import get_db
from ..models import User, Webhook, WebhookDelivery
from ..services.webhook_service import SUPPORTED_EVENTS, dispatch_event

router = APIRouter(prefix="/api/webhooks", tags=["webhooks"])


# ── Schemas ────────────────────────────────────────────────────────────────────

class WebhookCreate(BaseModel):
    name: str
    url: str          # usamos str en vez de HttpUrl para mayor flexibilidad
    events: List[str]
    secret: Optional[str] = None


class WebhookOut(BaseModel):
    id: int
    name: str
    url: str
    events: List[str]
    is_active: bool
    failure_count: int
    has_secret: bool

    class Config:
        from_attributes = True


class WebhookDeliveryOut(BaseModel):
    id: int
    event: str
    response_status: Optional[int]
    duration_ms: Optional[int]
    success: bool
    error_message: Optional[str]
    created_at: Any

    class Config:
        from_attributes = True


# ── Endpoints ──────────────────────────────────────────────────────────────────

@router.get("/events", summary="Listar eventos soportados")
def list_events():
    """Devuelve los eventos que pueden disparar webhooks en BizLens AI."""
    return {"events": SUPPORTED_EVENTS}


@router.post("/", status_code=status.HTTP_201_CREATED, summary="Crear webhook")
def create_webhook(
    body: WebhookCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    # Validar eventos
    invalid = [e for e in body.events if e not in SUPPORTED_EVENTS and e != "*"]
    if invalid:
        raise HTTPException(400, detail=f"Eventos inválidos: {invalid}. Ver GET /api/webhooks/events")

    tenant_id = getattr(current_user, "active_tenant_id", None) or current_user.tenant_id
    if not tenant_id:
        raise HTTPException(400, detail="Usuario sin tenant activo")

    # Generar secret si no se proveyó
    secret = body.secret or secrets.token_hex(32)

    wh = Webhook(
        tenant_id=tenant_id,
        name=body.name,
        url=body.url,
        secret=secret,
        events=body.events,
        is_active=True,
        failure_count=0,
    )
    db.add(wh)
    db.commit()
    db.refresh(wh)

    return {
        "id": wh.id,
        "name": wh.name,
        "url": wh.url,
        "events": wh.events,
        "is_active": wh.is_active,
        "failure_count": 0,
        "has_secret": True,
        "secret": secret,   # devuelto UNA vez en la creación
        "message": "Webhook creado. Guardá el secret — no se mostrará de nuevo.",
    }


@router.get("/", summary="Listar webhooks del tenant")
def list_webhooks(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    tenant_id = getattr(current_user, "active_tenant_id", None) or current_user.tenant_id
    webhooks = db.query(Webhook).filter(Webhook.tenant_id == tenant_id).all()
    return [
        {
            "id": w.id,
            "name": w.name,
            "url": w.url,
            "events": w.events or [],
            "is_active": w.is_active,
            "failure_count": w.failure_count or 0,
            "has_secret": bool(w.secret),
        }
        for w in webhooks
    ]


@router.delete("/{webhook_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Eliminar webhook")
def delete_webhook(
    webhook_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    tenant_id = getattr(current_user, "active_tenant_id", None) or current_user.tenant_id
    wh = db.query(Webhook).filter(Webhook.id == webhook_id, Webhook.tenant_id == tenant_id).first()
    if not wh:
        raise HTTPException(404, detail="Webhook no encontrado")
    db.delete(wh)
    db.commit()


@router.patch("/{webhook_id}", summary="Actualizar estado de webhook")
@router.patch("/{webhook_id}/toggle", summary="Activar / desactivar webhook")
def toggle_webhook(
    webhook_id: int,
    body: Optional[dict] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    tenant_id = getattr(current_user, "active_tenant_id", None) or current_user.tenant_id
    wh = db.query(Webhook).filter(Webhook.id == webhook_id, Webhook.tenant_id == tenant_id).first()
    if not wh:
        raise HTTPException(404, detail="Webhook no encontrado")
    if body and "is_active" in body:
        wh.is_active = bool(body["is_active"])
    else:
        wh.is_active = not wh.is_active
    wh.failure_count = 0  # resetear fallos al reactivar
    db.commit()
    return {"id": wh.id, "is_active": wh.is_active}


@router.post("/{webhook_id}/test", summary="Enviar payload de prueba")
def test_webhook(
    webhook_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    tenant_id = getattr(current_user, "active_tenant_id", None) or current_user.tenant_id
    wh = db.query(Webhook).filter(Webhook.id == webhook_id, Webhook.tenant_id == tenant_id).first()
    if not wh:
        raise HTTPException(404, detail="Webhook no encontrado")

    from ..services.webhook_service import _send_single
    ok = _send_single(db, wh, "test.ping", {
        "message": "¡Conexión exitosa! Mensaje de prueba en tiempo real desde BizLens AI.",
        "webhook_id": webhook_id,
        "webhook_name": wh.name,
        "triggered_by": current_user.email,
    })
    return {"success": ok, "message": "Ping enviado con éxito" if ok else "Entrega fallida"}


@router.get("/{webhook_id}/deliveries", summary="Historial de entregas")
def list_deliveries(
    webhook_id: int,
    limit: int = 50,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    tenant_id = getattr(current_user, "active_tenant_id", None) or current_user.tenant_id
    wh = db.query(Webhook).filter(Webhook.id == webhook_id, Webhook.tenant_id == tenant_id).first()
    if not wh:
        raise HTTPException(404, detail="Webhook no encontrado")

    deliveries = (
        db.query(WebhookDelivery)
        .filter(WebhookDelivery.webhook_id == webhook_id)
        .order_by(WebhookDelivery.created_at.desc())
        .limit(limit)
        .all()
    )
    return [
        {
            "id": d.id,
            "event": d.event,
            "response_status": d.response_status,
            "duration_ms": d.duration_ms,
            "success": d.success,
            "error_message": d.error_message,
            "created_at": d.created_at.isoformat() if d.created_at else None,
        }
        for d in deliveries
    ]
