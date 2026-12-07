"""
app/schemas/responses.py — Envelopes de respuesta API estandarizados

Todas las respuestas de la API deben usar estos modelos para garantizar
consistencia en el frontend.

Formato estándar:
  {
    "success": true,
    "data": <T>,
    "message": "...",
    "meta": { "page": 1, "total": 100, "per_page": 20, "pages": 5 }
  }

Uso en routers:
  from app.schemas.responses import ok, paginate, err, APIResponse

  @router.get("/users", response_model=APIResponse[list[UserResponse]])
  def get_users():
      users = user_repo.get_all(db)
      return ok(data=users)
"""

from typing import Any, Generic, List, Optional, TypeVar

from pydantic import BaseModel

T = TypeVar("T")


# ─── Meta de paginación ───────────────────────────────────────────────────────

class PaginationMeta(BaseModel):
    page: int
    per_page: int
    total: int
    pages: int


# ─── Envelopes principales ────────────────────────────────────────────────────

class APIResponse(BaseModel, Generic[T]):
    """Envelope estándar para respuestas exitosas."""
    success: bool = True
    data: Optional[T] = None
    message: Optional[str] = None
    meta: Optional[PaginationMeta] = None


class PaginatedResponse(BaseModel, Generic[T]):
    """Envelope para respuestas paginadas."""
    success: bool = True
    data: List[T]
    message: Optional[str] = None
    meta: PaginationMeta


class ErrorResponse(BaseModel):
    """Envelope para errores de la API."""
    success: bool = False
    error: str
    detail: Optional[str] = None
    code: Optional[str] = None   # Código de error interno (ej: "NOT_FOUND", "VALIDATION_ERROR")


# ─── Helpers para construir respuestas ───────────────────────────────────────

def ok(
    data: Any = None,
    message: Optional[str] = None,
) -> APIResponse:
    """Respuesta 200 exitosa."""
    return APIResponse(success=True, data=data, message=message)


def paginate(
    data: list,
    total: int,
    page: int = 1,
    per_page: int = 20,
    message: Optional[str] = None,
) -> PaginatedResponse:
    """Respuesta paginada."""
    pages = max(1, -(-total // per_page))  # ceil division
    return PaginatedResponse(
        success=True,
        data=data,
        message=message,
        meta=PaginationMeta(page=page, per_page=per_page, total=total, pages=pages),
    )


def err(
    error: str,
    detail: Optional[str] = None,
    code: Optional[str] = None,
) -> ErrorResponse:
    """Respuesta de error."""
    return ErrorResponse(success=False, error=error, detail=detail, code=code)


# ─── Exception handlers globales (para registrar en FastAPI) ──────────────────

from fastapi import Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException


async def http_exception_handler(request: Request, exc: StarletteHTTPException) -> JSONResponse:
    """Handler para HTTPException — devuelve envelope ErrorResponse."""
    return JSONResponse(
        status_code=exc.status_code,
        content=ErrorResponse(
            success=False,
            error=str(exc.detail),
            code=f"HTTP_{exc.status_code}",
        ).model_dump(),
    )


async def validation_exception_handler(request: Request, exc: RequestValidationError) -> JSONResponse:
    """Handler para errores de validación de Pydantic — devuelve envelope ErrorResponse."""
    errors = exc.errors()
    detail = "; ".join(
        f"{'.'.join(str(loc) for loc in e['loc'])}: {e['msg']}"
        for e in errors
    )
    return JSONResponse(
        status_code=422,
        content=ErrorResponse(
            success=False,
            error="Error de validación en los datos enviados",
            detail=detail,
            code="VALIDATION_ERROR",
        ).model_dump(),
    )


async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    """Handler de último recurso para excepciones no manejadas."""
    import logging
    import traceback
    logging.getLogger("bizlens").exception(f"Unhandled error in {request.url}: {exc}")
    return JSONResponse(
        status_code=500,
        content=ErrorResponse(
            success=False,
            error="Error interno del servidor",
            detail=str(exc)[:200],
            code="INTERNAL_ERROR",
        ).model_dump(),
    )


def register_exception_handlers(app) -> None:
    """
    Registrar todos los exception handlers en la app FastAPI.
    Llamar desde main.py:
        from app.schemas.responses import register_exception_handlers
        register_exception_handlers(app)
    """
    from starlette.exceptions import HTTPException as StarletteHTTPException
    app.add_exception_handler(StarletteHTTPException, http_exception_handler)
    app.add_exception_handler(RequestValidationError, validation_exception_handler)
    app.add_exception_handler(Exception, unhandled_exception_handler)
