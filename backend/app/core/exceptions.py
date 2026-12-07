"""
core/exceptions.py — BizLens AI Enterprise
Handlers globales de excepciones con formato de error consistente.

Formato de respuesta de error:
  {
    "error": "tipo_de_error",
    "detail": "descripción del error",
    "request_id": "uuid-del-request"
  }
"""
import logging
import os
import uuid

from fastapi import Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

logger = logging.getLogger(__name__)


def _error_response(
    status_code: int,
    error_type: str,
    detail: str,
    request_id: str = None,
) -> JSONResponse:
    return JSONResponse(
        status_code=status_code,
        content={
            "error": error_type,
            "detail": detail,
            "request_id": request_id or str(uuid.uuid4()),
        },
    )


async def http_exception_handler(request: Request, exc: StarletteHTTPException):
    request_id = getattr(request.state, "request_id", str(uuid.uuid4()))
    return _error_response(exc.status_code, "http_error", str(exc.detail), request_id)


async def validation_exception_handler(request: Request, exc: RequestValidationError):
    request_id = getattr(request.state, "request_id", str(uuid.uuid4()))
    errors = [
        {"field": ".".join(str(l) for l in e["loc"]), "msg": e["msg"]}
        for e in exc.errors()
    ]
    return _error_response(422, "validation_error", str(errors), request_id)


async def unhandled_exception_handler(request: Request, exc: Exception):
    request_id = getattr(request.state, "request_id", str(uuid.uuid4()))
    logger.error(f"[{request_id}] Unhandled exception: {exc}", exc_info=True)

    # En producción no exponemos el stack trace
    is_dev = os.getenv("APP_ENV", "development") == "development"
    detail = str(exc) if is_dev else "Error interno del servidor"
    return _error_response(500, "internal_error", detail, request_id)


def register_exception_handlers(app) -> None:
    """Registra todos los handlers de excepciones en la app FastAPI."""
    app.add_exception_handler(StarletteHTTPException, http_exception_handler)
    app.add_exception_handler(RequestValidationError, validation_exception_handler)
    app.add_exception_handler(Exception, unhandled_exception_handler)
