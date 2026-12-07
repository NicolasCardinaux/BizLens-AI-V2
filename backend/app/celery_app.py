"""
celery_app.py — BizLens AI Enterprise
Configuración de Celery + tareas asíncronas para procesamiento pesado.

Colas:
  - default   : Tareas generales
  - reports   : Generación de PPT/PDF (puede tardar 30-60s con IA)
  - etl       : Procesamiento masivo de Excels, validación, ingesta

Broker/Backend: Redis (configurado via CELERY_BROKER_URL / CELERY_RESULT_BACKEND)
"""
import os

from celery import Celery
from celery.schedules import crontab

# ── Configuración del broker ──────────────────────────────────────────────────
BROKER_URL    = os.getenv("CELERY_BROKER_URL",   "redis://localhost:6379/0")
BACKEND_URL   = os.getenv("CELERY_RESULT_BACKEND","redis://localhost:6379/1")

celery_app = Celery(
    "bizlens",
    broker=BROKER_URL,
    backend=BACKEND_URL,
    include=[
        "app.tasks.report_tasks",
        "app.tasks.etl_tasks",
        "app.tasks.kpi_tasks",
    ],
)

# ── Configuración avanzada ────────────────────────────────────────────────────
celery_app.conf.update(
    # Serialización
    task_serializer      = "json",
    accept_content       = ["json"],
    result_serializer    = "json",
    timezone             = "America/Argentina/Buenos_Aires",
    enable_utc           = True,

    # Routing de colas
    task_routes = {
        "app.tasks.report_tasks.*": {"queue": "reports"},
        "app.tasks.etl_tasks.*":    {"queue": "etl"},
        "app.tasks.kpi_tasks.*":    {"queue": "default"},
    },

    # Timeouts y retries
    task_soft_time_limit = 300,     # 5 min: lanza SoftTimeLimitExceeded
    task_time_limit      = 360,     # 6 min: kill del proceso
    task_max_retries     = 3,
    task_acks_late       = True,    # ACK después de ejecutar (más seguro ante crashes)

    # Resultados
    result_expires       = 3600,    # Los resultados expiran en 1 hora

    # Beat schedule — tareas periódicas
    beat_schedule = {
        # KPI snapshot cada día a las 00:30 para todos los tenants activos
        "kpi-daily-snapshot": {
            "task": "app.tasks.kpi_tasks.take_daily_kpi_snapshot",
            "schedule": crontab(hour=0, minute=30),
        },
        # Limpieza de archivos temporales cada 6 horas
        "cleanup-temp-files": {
            "task": "app.tasks.etl_tasks.cleanup_temp_files",
            "schedule": crontab(minute=0, hour="*/6"),
        },
    },
)
