"""
logging_config.py — BizLens AI Structured Logging (Fase 6)

Configura structlog con:
- JSON en producción (APP_ENV=production)
- Pretty-print en desarrollo (APP_ENV=development)
- Campos estándar: timestamp, level, event, service, env
- Middleware de request logging integrable en FastAPI

Uso:
    from app.core.logging_config import setup_logging, get_logger
    setup_logging()
    logger = get_logger(__name__)
    logger.info("archivo_procesado", archivo="ventas.xlsx", filas=342, ms=1240)
"""

import logging
import os
import sys

import structlog
from structlog.typing import EventDict, WrappedLogger

APP_ENV = os.getenv("APP_ENV", "production")
LOG_LEVEL = os.getenv("LOG_LEVEL", "info").upper()


def _add_service_context(logger: WrappedLogger, method_name: str, event_dict: EventDict) -> EventDict:
    """Agrega campos estándar de contexto a todos los logs."""
    event_dict.setdefault("service", "bizlens-backend")
    event_dict.setdefault("env", APP_ENV)
    return event_dict


def _drop_color_message_key(logger: WrappedLogger, method_name: str, event_dict: EventDict) -> EventDict:
    """Elimina el campo interno de uvicorn que duplica el mensaje."""
    event_dict.pop("color_message", None)
    return event_dict


def setup_logging() -> None:
    """
    Configura structlog globalmente.
    Llamar una sola vez al inicio de la aplicación (en app/main.py).
    """
    shared_processors: list = [
        structlog.contextvars.merge_contextvars,
        structlog.stdlib.add_log_level,
        structlog.processors.TimeStamper(fmt="iso"),
        _add_service_context,
        _drop_color_message_key,
        structlog.processors.ExceptionRenderer(),
    ]

    if APP_ENV == "development":
        # ── Desarrollo: pretty-print con colores ─────────────────────────────
        renderer = structlog.dev.ConsoleRenderer(colors=True)
    else:
        # ── Producción: JSON sin colores para parseo automático ───────────────
        renderer = structlog.processors.JSONRenderer()

    structlog.configure(
        processors=shared_processors + [
            structlog.stdlib.ProcessorFormatter.wrap_for_formatter,
        ],
        wrapper_class=structlog.make_filtering_bound_logger(
            getattr(logging, LOG_LEVEL, logging.INFO)
        ),
        context_class=dict,
        logger_factory=structlog.stdlib.LoggerFactory(),
        cache_logger_on_first_use=True,
    )

    # ── Redirigir logging estándar de Python y uvicorn/gunicorn a structlog ──
    formatter = structlog.stdlib.ProcessorFormatter(
        foreign_pre_chain=shared_processors,
        processors=[
            structlog.stdlib.ProcessorFormatter.remove_processors_meta,
            renderer,
        ],
    )

    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(formatter)

    root_logger = logging.getLogger()
    root_logger.handlers.clear()
    root_logger.addHandler(handler)
    root_logger.setLevel(getattr(logging, LOG_LEVEL, logging.INFO))

    # Silenciar libs ruidosas en producción
    for noisy in ["passlib", "multipart", "sqlalchemy.engine"]:
        logging.getLogger(noisy).setLevel(logging.WARNING)


def get_logger(name: str = "bizlens") -> structlog.stdlib.BoundLogger:
    """Factory helper para obtener un logger estructurado."""
    return structlog.get_logger(name)
