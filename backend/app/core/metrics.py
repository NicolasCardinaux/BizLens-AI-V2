"""
metrics.py — BizLens AI Custom Prometheus Metrics (Fase 6)

Define contadores y gauges de negocio para observabilidad.
Los HTTP metrics genéricos los maneja prometheus-fastapi-instrumentator.

Uso:
    from app.core.metrics import METRICS
    METRICS.etl_files_total.inc()
    METRICS.etl_errors_total.inc()
    METRICS.ai_requests_total.labels(model="gemini-pro").inc()
"""

import os
from dataclasses import dataclass, field

from prometheus_client import Counter, Gauge, Histogram, Info


@dataclass
class BizLensMetrics:
    # ── ETL ──────────────────────────────────────────────────────────────────
    etl_files_total: Counter = field(default_factory=lambda: Counter(
        "bizlens_etl_files_processed_total",
        "Total de archivos ETL procesados exitosamente",
        ["module"],
    ))

    etl_errors_total: Counter = field(default_factory=lambda: Counter(
        "bizlens_etl_errors_total",
        "Total de errores durante el procesamiento ETL",
        ["error_type"],
    ))

    etl_rows_total: Counter = field(default_factory=lambda: Counter(
        "bizlens_etl_rows_processed_total",
        "Total de filas de datos procesadas por ETL",
        ["module"],
    ))

    etl_duration_seconds: Histogram = field(default_factory=lambda: Histogram(
        "bizlens_etl_duration_seconds",
        "Tiempo de procesamiento ETL en segundos",
        ["module"],
        buckets=[1, 5, 10, 30, 60, 120, 300],
    ))

    # ── AI / Gemini ───────────────────────────────────────────────────────────
    ai_requests_total: Counter = field(default_factory=lambda: Counter(
        "bizlens_ai_requests_total",
        "Total de requests a la API de IA (Gemini)",
        ["endpoint", "status"],
    ))

    ai_latency_seconds: Histogram = field(default_factory=lambda: Histogram(
        "bizlens_ai_latency_seconds",
        "Latencia de las llamadas a la IA en segundos",
        ["endpoint"],
        buckets=[0.5, 1, 2, 5, 10, 30, 60],
    ))

    # ── Tenants / Usuarios ────────────────────────────────────────────────────
    active_tenants: Gauge = field(default_factory=lambda: Gauge(
        "bizlens_active_tenants",
        "Número de tenants activos en el sistema",
    ))

    active_sessions: Gauge = field(default_factory=lambda: Gauge(
        "bizlens_active_sessions",
        "Número de sesiones de usuario activas (estimado por JWTs válidos recientes)",
    ))

    # ── Info ──────────────────────────────────────────────────────────────────
    app_info: Info = field(default_factory=lambda: Info(
        "bizlens_app",
        "Información de la aplicación BizLens",
    ))


# Singleton de métricas — importar desde cualquier módulo
METRICS = BizLensMetrics()

# Inicializar info de la app
METRICS.app_info.info({
    "version": os.getenv("APP_VERSION", "dev"),
    "env":     os.getenv("APP_ENV", "production"),
})
