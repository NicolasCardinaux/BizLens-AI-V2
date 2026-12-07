"""
webhook_service.py — BizLens AI Fase 7.2
Despacha eventos a webhooks registrados por el tenant, con firma HMAC-SHA256.
"""
import hashlib
import hmac
import json
import time
from datetime import datetime
from typing import Any

import httpx
from sqlalchemy.orm import Session

from ..models import Webhook, WebhookDelivery

# Eventos soportados por BizLens AI
SUPPORTED_EVENTS = [
    "etl.completed",
    "etl.failed",
    "kpi.alert",
    "kpi.threshold_exceeded",
    "file.uploaded",
    "file.approved",
    "user.login",
    "user.created",
    "report.generated",
    "test.ping",
]

WEBHOOK_TIMEOUT_SECS = 10
MAX_FAILURES_BEFORE_DISABLE = 5


def _sign_payload(secret: str, payload_bytes: bytes) -> str:
    """Genera la firma HMAC-SHA256 del payload (igual que GitHub Webhooks)."""
    return "sha256=" + hmac.new(
        secret.encode("utf-8"),
        payload_bytes,
        hashlib.sha256,
    ).hexdigest()


def dispatch_event(db: Session, tenant_id: int, event: str, data: dict[str, Any]) -> int:
    """
    Despacha un evento a todos los webhooks activos del tenant que lo escuchan.
    Retorna el número de entregas exitosas.
    """
    if event not in SUPPORTED_EVENTS:
        return 0

    webhooks = db.query(Webhook).filter(
        Webhook.tenant_id == tenant_id,
        Webhook.is_active == True,  # noqa: E712
    ).all()

    successes = 0
    for wh in webhooks:
        events_list = wh.events or []
        if event in events_list or "*" in events_list:
            ok = _send_single(db, wh, event, data)
            if ok:
                successes += 1
    return successes


def _send_single(db: Session, wh: Webhook, event: str, data: dict[str, Any]) -> bool:
    """Envía HTTP POST al webhook y registra la entrega."""
    payload = {
        "event": event,
        "timestamp": datetime.utcnow().isoformat() + "Z",
        "tenant_id": wh.tenant_id,
        "data": data,
    }
    payload_bytes = json.dumps(payload, ensure_ascii=False).encode("utf-8")

    headers = {
        "Content-Type": "application/json",
        "User-Agent": "BizLens-AI-Webhooks/1.0",
        "X-BizLens-Event": event,
        "X-BizLens-Delivery": str(wh.id) + "-" + str(int(time.time())),
    }
    if wh.secret:
        headers["X-BizLens-Signature-256"] = _sign_payload(wh.secret, payload_bytes)

    start = time.perf_counter()
    status_code = None
    body = ""
    success = False
    error_msg = None

    try:
        resp = httpx.post(
            wh.url,
            content=payload_bytes,
            headers=headers,
            timeout=WEBHOOK_TIMEOUT_SECS,
            follow_redirects=True,
        )
        status_code = resp.status_code
        body = resp.text[:2000]  # truncar para no llenar la BD
        success = 200 <= status_code < 300
    except Exception as exc:  # noqa: BLE001
        error_msg = str(exc)[:500]

    duration_ms = int((time.perf_counter() - start) * 1000)

    delivery = WebhookDelivery(
        webhook_id=wh.id,
        event=event,
        payload=payload,
        response_status=status_code,
        response_body=body,
        duration_ms=duration_ms,
        success=success,
        error_message=error_msg,
    )
    db.add(delivery)

    # Actualizar contador de fallos
    if success:
        wh.failure_count = 0
    else:
        wh.failure_count = (wh.failure_count or 0) + 1
        if wh.failure_count >= MAX_FAILURES_BEFORE_DISABLE:
            wh.is_active = False  # auto-disable tras fallos consecutivos

    db.commit()
    return success
