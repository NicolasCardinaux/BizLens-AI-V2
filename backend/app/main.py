"""
main.py — BizLens AI Enterprise
Punto de entrada de la aplicación FastAPI.

Responsabilidades únicas de este archivo:
  - Crear la app FastAPI
  - Registrar middlewares (CORS, Rate Limiting, Tenant, Logging)
  - Registrar handlers de excepción globales
  - Incluir todos los routers
  - Startup event (seed inicial + queue worker)
  - Health endpoints (/health, /health/ready)
  - Fase 6: Structured logging (structlog), Prometheus metrics, Sentry (optional)

NO debe contener lógica de negocio ni endpoints inline.
"""
import asyncio
import os

# ── Fase 6: Structured logging — configurar ANTES de importar el resto ────────
from .core.logging_config import get_logger, setup_logging

setup_logging()
_log = get_logger("bizlens.main")

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text
from sqlalchemy.orm import Session

from . import etl_engine, models
from .database import _IS_SQLITE, Base, engine, get_db

# ── Inicialización de la BD ───────────────────────────────────────────────────
# CREATE EXTENSION solo aplica en PostgreSQL — SQLite (tests) no la soporta
if not _IS_SQLITE:
    try:
        with engine.connect() as conn:
            conn.execute(text("CREATE EXTENSION IF NOT EXISTS vector;"))
            conn.commit()
    except Exception:
        pass  # pgvector no instalado — la app funciona sin vectores

Base.metadata.create_all(bind=engine)

# ── Aplicación FastAPI ────────────────────────────────────────────────────────
app = FastAPI(
    title="BizLens AI API",
    description="API enterprise multi-tenant con IA, ETL, KPIs y reportes PDF/PPTX",
    version="2.0.0-enterprise",
)

# ── Fase 6: Prometheus metrics ────────────────────────────────────────────────
try:
    from prometheus_fastapi_instrumentator import Instrumentator
    Instrumentator(
        should_group_status_codes=True,
        should_ignore_untemplated=True,
        excluded_handlers=["/health", "/health/ready", "/metrics", "/docs", "/openapi.json"],
    ).instrument(app).expose(app, endpoint="/metrics", tags=["observability"])
except ImportError:
    _log.warning("prometheus_fastapi_instrumentator no instalado — /metrics no disponible")

# ── Fase 6: Sentry (no-op si no hay DSN configurado) ─────────────────────────
_sentry_dsn = os.getenv("SENTRY_DSN", "")
if _sentry_dsn:
    try:
        import sentry_sdk
        from sentry_sdk.integrations.fastapi import FastApiIntegration
        sentry_sdk.init(
            dsn=_sentry_dsn,
            integrations=[FastApiIntegration()],
            traces_sample_rate=0.1,
            environment=os.getenv("APP_ENV", "production"),
        )
        _log.info("sentry_inicializado", env=os.getenv("APP_ENV", "production"))
    except ImportError:
        _log.warning("sentry_sdk no instalado")
else:
    _log.debug("sentry_deshabilitado", reason="SENTRY_DSN no configurado")

from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from .schemas.responses import ErrorResponse


@app.exception_handler(Exception)
async def global_exception_handler(request, exc: Exception):
    return JSONResponse(
        status_code=500,
        content=ErrorResponse(success=False, error="Internal Server Error", detail=str(exc)).model_dump()
    )

@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request, exc: RequestValidationError):
    return JSONResponse(
        status_code=422,
        content=ErrorResponse(success=False, error="Validation Error", detail=str(exc)).model_dump()
    )


# Servir logos y archivos estáticos (solo en Docker/producción donde existe /app)
try:
    os.makedirs("/app/uploads/logos", exist_ok=True)
    app.mount("/uploads", StaticFiles(directory="/app/uploads"), name="uploads")
except Exception:
    pass  # En CI o desarrollo local el directorio /app no existe — ignorar

# ── Cola asíncrona para el ETL ────────────────────────────────────────────────
task_queue: asyncio.Queue = asyncio.Queue()


async def queue_worker():
    from .database import set_tenant_context
    while True:
        task = await task_queue.get()
        try:
            set_tenant_context(task.get("tenant_id"))
            await etl_engine.process_selected_sheets_async(
                task["temp_filename"],
                task["sheets"],
                task["sheet_column_mapping"],
                task["global_context"],
                task["id_carga"],
            )
        except Exception as e:
            _log.error("queue_worker_error", error=str(e), exc_info=True)
        finally:
            set_tenant_context(None)
            task_queue.task_done()


@app.on_event("startup")
async def startup_event():
    asyncio.create_task(queue_worker())

    # Seed inicial (tenant demo + admin)
    from .auth import get_password_hash
    from .database import SessionLocal
    from .models import Tenant, User, UserTenant

    db = SessionLocal()
    try:
        try:
            db.execute(__import__("sqlalchemy").text("SET LOCAL app.bypass_rls = 'on'"))
        except Exception:
            pass

        if not db.query(Tenant).filter(Tenant.id == 1).first():
            tenant = Tenant(
                id=1, nombre="BizLens Demo", slug="bizlens-demo",
                plan="business", ia_engine="cloud", activo=True,
            )
            db.add(tenant)
            db.commit()
            _log.info("seed_tenant_creado", tenant_id=1)

        if not db.query(User).first():
            admin = User(
                nombre="Administrador", email="admin@bizlens.com",
                hashed_password=get_password_hash("admin123"),
                role="gerente", empresa="BizLens Inc", tenant_id=1,
            )
            db.add(admin)
            db.commit()
            db.refresh(admin)

            existing_ut = db.query(UserTenant).filter(
                UserTenant.user_id == admin.id, UserTenant.tenant_id == 1
            ).first()
            if not existing_ut:
                ut = UserTenant(
                    user_id=admin.id, tenant_id=1,
                    role_en_tenant="gerente", es_primario=True, activo=True,
                )
                db.add(ut)
                db.commit()
            _log.info("seed_admin_creado")
        else:
            _log.debug("seed_omitido", reason="ya existen datos")

        # Limpieza de archivos que quedaron atascados en PROCESANDO por reinicios
        try:
            from .models import CargasHistorial
            stuck = db.query(CargasHistorial).filter(CargasHistorial.estado.in_(["PROCESANDO", "EN COLA"])).all()
            if stuck:
                for s in stuck:
                    s.estado = "CANCELADO"
                    s.mensaje = "Procesamiento interrumpido por reinicio del servidor. Puedes volver a procesarlo."
                db.commit()
                _log.info("startup_zombies_limpiados", cantidad=len(stuck))
        except Exception as e:
            _log.warning("startup_limpieza_zombies_fallo", error=str(e))
    except Exception as e:
        db.rollback()
        _log.warning("seed_fallo", error_type=type(e).__name__, detail=str(e))
    finally:
        db.close()


# ── Middlewares (orden: Rate Limit → Tenant → Logging → CORS como outermost) ─
from .middleware.rate_limiter import RateLimitMiddleware

app.add_middleware(RateLimitMiddleware)

from .middleware.tenant_middleware import TenantMiddleware

app.add_middleware(TenantMiddleware)

from .middleware.logging_middleware import RequestLoggingMiddleware

app.add_middleware(RequestLoggingMiddleware)

# ── CORS (outermost wrapper) ──────────────────────────────────────────────────
_allowed_origins = os.getenv(
    "ALLOWED_ORIGINS",
    "http://localhost:5173,http://localhost:3000,http://127.0.0.1:5173",
).split(",")

app.add_middleware(
    CORSMiddleware,
    allow_origins=_allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ── Global Exception Handlers ─────────────────────────────────────────────────
from .core.exceptions import register_exception_handlers

register_exception_handlers(app)

# ── Routers ───────────────────────────────────────────────────────────────────
from .routers import (
    admin_router,
    auth_router,
    chat_router,
    config_router,
    dashboard_router,
    data_router,
    dynamic_router,
    files_router,
    ingestion_router,
    kpi_router,
    logs_router,
    notifications_router,
    oauth_router,  # Fase 7.1 — SSO OAuth2
    onboarding_router,
    parametros_router,
    patterns_router,  # Motor de Memoria de Patrones Excel
    reports_router,
    rules_router,  # Fase 4.2 — Business Rules & KPI Engine
    security_router,
    staging_router,
    users_router,
    webhook_router,  # Fase 7.2 — Webhooks
)

app.include_router(auth_router.router)
app.include_router(users_router.router)
app.include_router(files_router.router)
app.include_router(data_router.router)
app.include_router(admin_router.router)
app.include_router(onboarding_router.router)
app.include_router(security_router.router)
app.include_router(dynamic_router.router)
app.include_router(parametros_router.router)
app.include_router(kpi_router.router)
app.include_router(chat_router.router)
app.include_router(config_router.router)
app.include_router(logs_router.router)
app.include_router(reports_router.router)
app.include_router(ingestion_router.router)
app.include_router(staging_router.router)
app.include_router(dashboard_router.router)
app.include_router(notifications_router.router)
app.include_router(rules_router.router)         # Fase 4.2 — Business Rules & KPI Engine
app.include_router(webhook_router.router)       # Fase 7.2 — Webhooks
app.include_router(oauth_router.router)         # Fase 7.1 — SSO OAuth2
app.include_router(patterns_router.router)      # Motor de Memoria de Patrones Excel


# ── Root & Health ─────────────────────────────────────────────────────────────

@app.get("/")
def read_root():
    return {"message": "Bienvenido a la API de BizLens AI", "version": "2.0.0-enterprise"}


@app.get("/api/v1", tags=["meta"], summary="Información de la API pública v1")
def api_v1_info():
    """
    Endpoint de descubrimiento de la API pública versionada BizLens AI v1.
    Retorna metadatos, versión, estado y catálogo de endpoints disponibles.
    """
    return {
        "name": "BizLens AI API",
        "version": "1.0.0",
        "status": "stable",
        "description": "API Enterprise para análisis de datos industriales con Inteligencia Artificial.",
        "contact": "soporte@bizlens.ai",
        "docs": "/docs",
        "openapi_schema": "/openapi.json",
        "endpoints": {
            "auth":          {"prefix": "/api/auth",          "description": "Autenticación JWT + SSO"},
            "users":         {"prefix": "/api/users",         "description": "Gestión de usuarios y roles"},
            "files":         {"prefix": "/api/files",         "description": "Carga y procesamiento de archivos Excel"},
            "kpi":           {"prefix": "/api/kpi",           "description": "Motor de KPIs industriales"},
            "chat":          {"prefix": "/api/chat",          "description": "Chat con IA (Gemini)"},
            "reports":       {"prefix": "/api/reports",       "description": "Reportes ejecutivos PDF/Excel"},
            "dashboard":     {"prefix": "/api/dashboard",     "description": "Métricas del panel principal"},
            "webhooks":      {"prefix": "/api/webhooks",      "description": "Webhooks salientes con firma HMAC-SHA256"},
            "notifications": {"prefix": "/api/notifications", "description": "Alertas y notificaciones"},
        },
        "sso_providers": {
            "google":    bool(__import__("os").getenv("GOOGLE_CLIENT_ID")),
            "microsoft": bool(__import__("os").getenv("MS_CLIENT_ID")),
        },
        "features": [
            "multi-tenant", "rbac", "etl-pipeline", "ai-chat",
            "kpi-engine", "webhooks", "sso-oauth2", "i18n",
            "server-side-pagination", "audit-logs", "prometheus-metrics",
        ],
    }


@app.get("/health")
def health_check(db: Session = Depends(get_db)):
    """
    Health check completo: verifica BD, Redis y Celery workers.
    Retorna 200 si todos los servicios críticos están OK, 503 si alguno falla.
    """
    from datetime import datetime

    from fastapi.responses import JSONResponse

    status = {
        "service":   "BizLens Backend",
        "version":   "2.0.0-enterprise",
        "timestamp": datetime.utcnow().isoformat() + "Z",
        "checks":    {},
    }
    all_ok = True

    # PostgreSQL
    try:
        db.execute(__import__("sqlalchemy").text("SELECT 1"))
        status["checks"]["postgresql"] = {"status": "ok"}
    except Exception as e:
        status["checks"]["postgresql"] = {"status": "error", "detail": str(e)}
        all_ok = False

    # Redis
    try:
        import redis as redis_client
        r = redis_client.from_url(
            os.getenv("REDIS_URL", "redis://localhost:6379/0"), socket_connect_timeout=2
        )
        r.ping()
        info = r.info("server")
        status["checks"]["redis"] = {"status": "ok", "version": info.get("redis_version", "?")}
    except Exception as e:
        status["checks"]["redis"] = {"status": "unavailable", "detail": str(e)}

    # Celery
    try:
        from .celery_app import celery_app
        inspect = celery_app.control.inspect(timeout=2)
        active = inspect.active()
        if active:
            status["checks"]["celery"] = {
                "status": "ok", "workers": len(active), "queues": list(active.keys())
            }
        else:
            status["checks"]["celery"] = {
                "status": "no_workers",
                "detail": "No hay workers Celery activos. El modo síncrono está disponible.",
            }
    except Exception as e:
        status["checks"]["celery"] = {"status": "unavailable", "detail": str(e)}

    status["overall"] = "ok" if all_ok else "degraded"
    return JSONResponse(content=status, status_code=200 if all_ok else 503)


@app.get("/health/ready", tags=["health"])
def readiness_check(db: Session = Depends(get_db)):
    """Readiness probe — verifica que la BD está accesible."""
    try:
        db.execute(text("SELECT 1"))
        return {"status": "ready", "db": "ok"}
    except Exception as e:
        from fastapi.responses import JSONResponse
        return JSONResponse(
            status_code=503,
            content={"status": "not_ready", "db": "unavailable", "detail": str(e)},
        )
