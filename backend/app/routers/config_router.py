import os
from datetime import date, datetime
from typing import Optional

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..agent import PLAN_LIMITS, get_monthly_usage
from ..auth import get_current_user, require_role
from ..database import get_db, get_tenant_context
from ..models import AIPromptOverride, IAConfig, Tenant, User

router = APIRouter(prefix="/api/config-ia", tags=["config-ia"])


# ──────────────────────────────────────────────────────────────────────────────
# Schemas
# ──────────────────────────────────────────────────────────────────────────────

class IAConfigRequest(BaseModel):
    modelo_activo: str
    temperatura: float
    chunk_size: int
    chunk_overlap: int
    embedding_dimensions: int
    system_prompt: Optional[str] = None
    custom_instructions: Optional[str] = None
    use_local_model: int = 0
    api_key_encrypted: Optional[str] = None
    # Campos Ollama (motor local)
    ollama_url:   Optional[str] = None
    ollama_model: Optional[str] = None

class IAConfigResponse(BaseModel):
    id: int
    modelo_activo: str
    temperatura: float
    chunk_size: int
    chunk_overlap: int
    embedding_dimensions: int
    system_prompt: Optional[str] = None
    custom_instructions: Optional[str] = None
    use_local_model: int
    ollama_url:   Optional[str] = None
    ollama_model: Optional[str] = None
    updated_at: date
    has_api_key: bool
    # Cuotas de uso
    uso_mensual:  int = 0
    limite_plan:  Optional[int] = None
    plan_actual:  str = "trial"
    porcentaje_uso: float = 0.0

    class Config:
        from_attributes = True


# ──────────────────────────────────────────────────────────────────────────────
# Helpers
# ──────────────────────────────────────────────────────────────────────────────

def _get_cipher():
    """Returns a Fernet cipher using the ENCRYPTION_KEY env var."""
    from cryptography.fernet import Fernet
    key = os.environ.get('ENCRYPTION_KEY', '')
    if not key:
        raise HTTPException(status_code=503, detail='ENCRYPTION_KEY not configured')
    return Fernet(key.encode() if isinstance(key, str) else key)


def encrypt_api_key(plain: str) -> str:
    """Encrypts a plain-text API key using Fernet symmetric encryption."""
    return _get_cipher().encrypt(plain.encode()).decode()


def decrypt_api_key(encrypted: str) -> str:
    """
    Decrypts a Fernet-encrypted API key.
    Falls back to returning the value as-is (legacy plain-text) if decryption fails
    or ENCRYPTION_KEY is not set.
    """
    try:
        return _get_cipher().decrypt(encrypted.encode()).decode()
    except Exception:
        return encrypted  # Legacy plain-text fallback


def get_or_create_config(db: Session, tenant_id: int | None = None):
    """Obtiene o crea la configuración de IA del tenant activo."""
    tid = tenant_id if tenant_id is not None else get_tenant_context()
    if tid is not None:
        config = db.query(IAConfig).filter(IAConfig.tenant_id == tid).first()
    else:
        config = db.query(IAConfig).filter(IAConfig.tenant_id.is_(None)).first()
    if not config:
        config = IAConfig(tenant_id=tid)
        db.add(config)
        db.commit()
        db.refresh(config)
    return config

def _build_response(config: IAConfig, db: Session) -> dict:
    """Construye el response incluyendo cuotas de uso del tenant."""
    tenant_id = get_tenant_context()
    plan = "trial"
    uso_mensual = 0

    if tenant_id:
        tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
        if tenant:
            plan = tenant.plan
        uso_mensual = get_monthly_usage(db, tenant_id)

    limite = PLAN_LIMITS.get(plan)
    porcentaje = round((uso_mensual / limite) * 100, 1) if limite and limite > 0 else 0.0

    return {
        "id":                  config.id,
        "modelo_activo":       config.modelo_activo,
        "temperatura":         config.temperatura,
        "chunk_size":          config.chunk_size,
        "chunk_overlap":       config.chunk_overlap,
        "embedding_dimensions": config.embedding_dimensions,
        "system_prompt":       config.system_prompt,
        "custom_instructions": config.custom_instructions,
        "use_local_model":     config.use_local_model,
        "ollama_url":          getattr(config, 'ollama_url',   None),
        "ollama_model":        getattr(config, 'ollama_model', None),
        "updated_at":          config.updated_at,
        "has_api_key":         bool(config.api_key_encrypted),
        "uso_mensual":         uso_mensual,
        "limite_plan":         limite,
        "plan_actual":         plan,
        "porcentaje_uso":      porcentaje,
    }


# ──────────────────────────────────────────────────────────────────────────────
# Endpoints
# ──────────────────────────────────────────────────────────────────────────────

@router.get("", response_model=IAConfigResponse)
def get_config(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("gerente", "operario"))
):
    tid = get_tenant_context() or current_user.tenant_id
    config = get_or_create_config(db, tenant_id=tid)
    return _build_response(config, db)


@router.put("", response_model=IAConfigResponse)
def update_config(
    req: IAConfigRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("gerente"))
):
    tid = get_tenant_context() or current_user.tenant_id
    config = get_or_create_config(db, tenant_id=tid)

    config.modelo_activo       = req.modelo_activo
    config.temperatura         = req.temperatura
    config.chunk_size          = req.chunk_size
    config.chunk_overlap       = req.chunk_overlap
    config.embedding_dimensions = req.embedding_dimensions
    config.system_prompt       = req.system_prompt
    config.custom_instructions = req.custom_instructions
    config.use_local_model     = req.use_local_model
    config.updated_at          = date.today()

    # Campos Ollama (motor local)
    if req.ollama_url is not None:
        config.ollama_url   = req.ollama_url
    if req.ollama_model is not None:
        config.ollama_model = req.ollama_model

    if req.api_key_encrypted and req.api_key_encrypted.strip() not in ("", "pega_tu_clave_aqui"):
        # Encrypt the API key before storing it
        try:
            config.api_key_encrypted = encrypt_api_key(req.api_key_encrypted.strip())
        except HTTPException:
            # ENCRYPTION_KEY not set — store as plain text with a warning
            config.api_key_encrypted = req.api_key_encrypted.strip()

    db.commit()
    db.refresh(config)
    return _build_response(config, db)


@router.post("/test-ollama")
def test_ollama_connection(
    req: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("gerente"))
):
    """
    Verifica que el servidor Ollama esté alcanzable y que el modelo exista.
    Devuelve la lista de modelos disponibles.
    """
    ollama_url = req.get("ollama_url", "http://host.docker.internal:11434")

    # Asegurar que desde el contenedor apunte a host.docker.internal si dice localhost
    if "localhost" in ollama_url or "127.0.0.1" in ollama_url:
        ollama_url = ollama_url.replace("localhost", "host.docker.internal").replace("127.0.0.1", "host.docker.internal")

    try:
        import json
        import urllib.request

        # Verificar que el servidor responde
        with urllib.request.urlopen(f"{ollama_url}/api/tags", timeout=5) as r:
            data = json.loads(r.read())

        models = [m["name"] for m in data.get("models", [])]
        return {
            "status": "ok",
            "message": f"Servidor Ollama alcanzable en {ollama_url}",
            "models": models,
        }
    except Exception as e:
        raise HTTPException(
            status_code=503,
            detail=f"No se puede conectar a Ollama en {ollama_url}: {str(e)}. Verificá que Ollama esté corriendo."
        )


@router.get("/usage")
def get_usage_stats(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("gerente", "operario"))
):
    """Devuelve estadísticas de uso de IA del mes actual para el tenant activo."""
    tenant_id = get_tenant_context()
    if not tenant_id:
        return {"uso_mensual": 0, "limite_plan": None, "plan_actual": "trial", "porcentaje_uso": 0}

    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    plan = tenant.plan if tenant else "trial"
    uso = get_monthly_usage(db, tenant_id)
    limite = PLAN_LIMITS.get(plan)
    porcentaje = round((uso / limite) * 100, 1) if limite and limite > 0 else 0.0

    return {
        "uso_mensual":  uso,
        "limite_plan":  limite,
        "plan_actual":  plan,
        "porcentaje_uso": porcentaje,
        "alerta_80":    porcentaje >= 80,
    }





# ──────────────────────────────────────────────────────────────────────────────
# AI Control Center — Fase 4.1
# ──────────────────────────────────────────────────────────────────────────────

import time

from sqlalchemy import desc as sa_desc
from sqlalchemy import func as sa_func

from ..models import AIInteractionLog, AIUsage


@router.get("/usage-stats")
def get_ai_usage_stats(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("gerente", "operario")),
):
    """
    Estadísticas de consumo de tokens LLM del tenant.
    Agrupado por día (últimos 30 días) + totales del mes.
    """
    from datetime import timedelta
    tenant_id = get_tenant_context() or current_user.tenant_id
    now = datetime.utcnow()
    month_start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    since_30d = now - timedelta(days=30)
    today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)

    q = db.query(AIUsage).filter(AIUsage.tenant_id == tenant_id)

    total_tokens_month = db.query(
        sa_func.coalesce(sa_func.sum(AIUsage.tokens_input + AIUsage.tokens_output), 0)
    ).filter(AIUsage.tenant_id == tenant_id, AIUsage.created_at >= month_start).scalar() or 0

    total_cost_month = db.query(
        sa_func.coalesce(sa_func.sum(AIUsage.cost_usd), 0.0)
    ).filter(AIUsage.tenant_id == tenant_id, AIUsage.created_at >= month_start).scalar() or 0.0

    calls_today = q.filter(AIUsage.created_at >= today_start).count()

    all_calls = q.filter(AIUsage.created_at >= month_start).all()
    avg_tokens = (
        sum((r.tokens_input or 0) + (r.tokens_output or 0) for r in all_calls) // max(len(all_calls), 1)
    )

    # Actividad diaria — últimos 30 días
    daily: dict = {}
    for rec in q.filter(AIUsage.created_at >= since_30d).all():
        day_key = rec.created_at.strftime("%Y-%m-%d") if rec.created_at else "unknown"
        if day_key not in daily:
            daily[day_key] = {"date": day_key, "tokens_in": 0, "tokens_out": 0, "cost": 0.0, "calls": 0}
        daily[day_key]["tokens_in"]  += rec.tokens_input or 0
        daily[day_key]["tokens_out"] += rec.tokens_output or 0
        daily[day_key]["cost"]       += float(rec.cost_usd or 0)
        daily[day_key]["calls"]      += 1

    daily_list = sorted(daily.values(), key=lambda x: x["date"])

    return {
        "total_tokens_month": int(total_tokens_month),
        "total_cost_month": round(float(total_cost_month), 4),
        "avg_tokens_per_call": int(avg_tokens),
        "calls_today": calls_today,
        "daily": daily_list,
    }


@router.get("/interactions")
def get_ai_interactions(
    limit: int = 50,
    model_name: Optional[str] = None,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("gerente", "operario")),
):
    """Lista paginada de interacciones LLM del tenant desde AIUsage."""
    tenant_id = get_tenant_context() or current_user.tenant_id
    q = db.query(AIUsage).filter(AIUsage.tenant_id == tenant_id)
    if model_name:
        q = q.filter(AIUsage.model_name.ilike(f"%{model_name}%"))
    if start_date:
        try:
            q = q.filter(AIUsage.created_at >= datetime.fromisoformat(start_date))
        except ValueError:
            pass
    if end_date:
        try:
            q = q.filter(AIUsage.created_at <= datetime.fromisoformat(end_date))
        except ValueError:
            pass
    total = q.count()
    items = q.order_by(sa_desc(AIUsage.created_at)).limit(limit).all()
    return {
        "total": total,
        "items": [
            {
                "id": r.id,
                "model_name": r.model_name,
                "tokens_input": r.tokens_input,
                "tokens_output": r.tokens_output,
                "cost_usd": float(r.cost_usd or 0),
                "endpoint": r.endpoint,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in items
        ],
    }


class TestPromptRequest(BaseModel):
    prompt: str
    model: Optional[str] = None


@router.post("/test-prompt")
def test_prompt(
    body: TestPromptRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("gerente")),
):
    """
    Prueba un prompt en vivo contra el LLM configurado.
    Registra el consumo en AIInteractionLog.
    """
    import hashlib
    tenant_id = get_tenant_context() or current_user.tenant_id
    config = get_or_create_config(db)
    t_start = time.time()
    response_text = ""
    tokens_used = 0
    model_used = body.model or config.modelo_activo
    success = True
    error_msg = None

    try:
        from ..agent import get_agent_response
        response_text = get_agent_response(
            prompt=body.prompt,
            db=db,
            tenant_id=tenant_id,
        )
        tokens_used = len(body.prompt.split()) + len(response_text.split())
    except Exception as e:
        success = False
        error_msg = str(e)
        response_text = f"Error al ejecutar el prompt: {error_msg}"

    latency_ms = int((time.time() - t_start) * 1000)

    # Registrar en AIInteractionLog
    try:
        prompt_hash = hashlib.sha256(body.prompt.encode()).hexdigest()
        log_entry = AIInteractionLog(
            tenant_id=tenant_id,
            user_id=current_user.id,
            router="test",
            prompt_hash=prompt_hash,
            tokens_in=len(body.prompt.split()),
            tokens_out=len(response_text.split()),
            latency_ms=latency_ms,
            model_used=model_used,
            success=success,
        )
        db.add(log_entry)
        db.commit()
    except Exception:
        db.rollback()

    return {
        "response": response_text,
        "tokens_used": tokens_used,
        "latency_ms": latency_ms,
        "model_used": model_used,
        "success": success,
    }


@router.get("/prompts")
def list_system_prompts(
    current_user: User = Depends(require_role("gerente")),
):
    """
    Lista los prompts del sistema disponibles para inspección.
    Hardcodeado para evitar importaciones circulares.
    """
    return [
        {"name": "etl_structure_prompt",    "module": "ETL", "editable": False, "description": "Detecta estructura jerárquica de hojas Excel"},
        {"name": "etl_extraction_prompt",   "module": "ETL", "editable": False, "description": "Extrae datos según estructura detectada"},
        {"name": "etl_supervisor_prompt",   "module": "ETL", "editable": False, "description": "Supervisa y corrige ambigüedades del ETL"},
        {"name": "chat_system_prompt",      "module": "Chat", "editable": True,  "description": "Instrucciones generales del asistente de chat"},
        {"name": "kpi_analysis_prompt",     "module": "KPI", "editable": False, "description": "Genera análisis ejecutivo de KPIs"},
        {"name": "intelligence_prompt",     "module": "Intelligence", "editable": False, "description": "Motor de diagnóstico y recomendaciones"},
    ]


# ──────────────────────────────────────────────────────────────────────────────
# Prompts — lectura y edición individual
# ──────────────────────────────────────────────────────────────────────────────

class PromptUpdateRequest(BaseModel):
    prompt_text: str


@router.get("/prompts/{name}")
def get_prompt(
    name: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("gerente")),
):
    """Devuelve el texto actual de un prompt (override o placeholder)."""
    tenant_id = current_user.tenant_id
    override = (
        db.query(AIPromptOverride)
        .filter(
            AIPromptOverride.prompt_name == name,
            AIPromptOverride.tenant_id == tenant_id,
        )
        .first()
    )
    if override:
        return {"name": name, "prompt_text": override.prompt_text, "overridden": True}

    # Defaults por nombre (sin importar módulo de agente)
    defaults: dict[str, str] = {
        "chat_system_prompt": (
            "Eres BizLens, un asistente analítico experto en inteligencia de negocios.\n"
            "Responde siempre en el idioma del usuario, de forma precisa y ejecutiva.\n"
            "Cuando no dispongas de datos suficientes, indícalo claramente."
        ),
        "kpi_analysis_prompt": (
            "Analiza los KPIs proporcionados e identifica tendencias, anomalías y \n"
            "oportunidades de mejora. Estructura tu respuesta con: Resumen ejecutivo, \n"
            "Hallazgos clave, Recomendaciones accionables."
        ),
        "intelligence_prompt": (
            "Eres el motor de diagnóstico empresarial de BizLens. \n"
            "Evalúa los datos y genera recomendaciones estratégicas priorizadas."
        ),
        "etl_structure_prompt": (
            "Analiza la estructura del archivo Excel y detecta jerarquías, \n"
            "encabezados compuestos y grupos de datos relacionados."
        ),
        "etl_extraction_prompt": (
            "Extrae los datos según la estructura detectada, normalizando \n"
            "formatos de fechas, monedas y valores nulos."
        ),
        "etl_supervisor_prompt": (
            "Supervisa el proceso ETL y resuelve ambigüedades. Si un valor \n"
            "es ambiguo, elige la interpretación más conservadora."
        ),
    }
    default_text = defaults.get(name, f"# Prompt: {name}\n")
    return {"name": name, "prompt_text": default_text, "overridden": False}


@router.put("/prompts/{name}")
def update_prompt(
    name: str,
    body: PromptUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("gerente")),
):
    """Guarda (upsert) un override de prompt para el tenant activo."""
    tenant_id = current_user.tenant_id
    override = (
        db.query(AIPromptOverride)
        .filter(
            AIPromptOverride.prompt_name == name,
            AIPromptOverride.tenant_id == tenant_id,
        )
        .first()
    )
    if override:
        override.prompt_text = body.prompt_text
        override.updated_by = current_user.id
        override.updated_at = datetime.utcnow()
    else:
        override = AIPromptOverride(
            prompt_name=name,
            prompt_text=body.prompt_text,
            updated_by=current_user.id,
            tenant_id=tenant_id,
        )
        db.add(override)
    db.commit()
    return {"ok": True, "name": name, "updated_at": override.updated_at.isoformat()}
