"""
middleware/logging_middleware.py — BizLens AI Enterprise
Request logging estructurado con persistencia en DB.
"""
import json
import logging
import sys
import time
import uuid
from datetime import datetime

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import Response

logger = logging.getLogger("bizlens.access")

# Rutas excluidas del log
_SKIP_PATHS = {"health", "/health/ready", "/", "/docs", "/openapi.json", "/redoc", "/favicon.ico"}

# Solo loguear estos métodos en DB (evitar GET de polling constante)
_LOG_METHODS_DB = {"POST", "PUT", "PATCH", "DELETE"}
# Prefijos de rutas que SÍ se loguean en DB aunque sean GET
_LOG_PATHS_DB = {"/api/auth", "/api/ingestion", "/api/staging", "/api/users"}


class RequestLoggingMiddleware(BaseHTTPMiddleware):
    """
    Middleware de logging:
    - stdout: todos los requests relevantes (JSON estructurado)
    - DB (system_logs): POST/PUT/PATCH/DELETE + auth/ingestion/staging/users
    """

    async def dispatch(self, request: Request, call_next) -> Response:
        request_id = request.headers.get("X-Request-ID") or str(uuid.uuid4())
        request.state.request_id = request_id
        start_time = time.perf_counter()

        try:
            response = await call_next(request)
        except Exception as exc:
            duration_ms = round((time.perf_counter() - start_time) * 1000, 2)
            self._log_stdout(request, request_id, 500, duration_ms, error=str(exc))
            self._persist_db(request, 500, error=str(exc))
            raise

        duration_ms = round((time.perf_counter() - start_time) * 1000, 2)
        response.headers["X-Request-ID"] = request_id

        path = request.url.path
        if path not in _SKIP_PATHS:
            self._log_stdout(request, request_id, response.status_code, duration_ms)
            self._persist_db(request, response.status_code)

        return response

    def _log_stdout(self, request, request_id, status_code, duration_ms, error=None):
        level = logging.ERROR if status_code >= 500 else (logging.WARNING if status_code >= 400 else logging.INFO)
        data = {
            "ts": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            "method": request.method,
            "path": request.url.path,
            "status": status_code,
            "ms": duration_ms,
            "ip": request.client.host if request.client else None,
        }
        if error:
            data["error"] = error
        logger.log(level, json.dumps(data, ensure_ascii=False))

    def _persist_db(self, request: Request, status_code: int, error: str = None):
        """Persiste en system_logs si es una acción relevante."""
        path = request.url.path
        method = request.method

        # Decidir si persiste en DB
        should_log = (
            status_code >= 400  # siempre loguear errores
            or method in _LOG_METHODS_DB
            or any(path.startswith(p) for p in _LOG_PATHS_DB)
        )
        if not should_log:
            return

        try:
            from ..database import SessionLocal
            from ..models import SystemLog

            # Extraer info del usuario del token si existe
            user_id = None
            user_email = None
            tenant_id = None

            # Intentar obtener info del estado del request (seteado por auth)
            user = getattr(request.state, "user", None)
            if user:
                user_id = getattr(user, "id", None)
                user_email = getattr(user, "email", None)
                tenant_id = getattr(user, "tenant_id", None)

            # Determinar acción legible
            parts = path.strip("/").split("/")
            action = " ".join(parts[1:3]).upper() if len(parts) >= 2 else path.upper()

            details = error or f"{method} {path}"

            db = SessionLocal()
            try:
                log_entry = SystemLog(
                    user_id=user_id,
                    user_email=user_email,
                    action=action[:50],
                    endpoint=path[:200],
                    method=method[:10],
                    status_code=status_code,
                    ip_address=(request.client.host if request.client else None),
                    details=details[:500],
                    timestamp=datetime.utcnow(),
                    tenant_id=tenant_id,
                )
                db.add(log_entry)
                db.commit()
            except Exception:
                db.rollback()
            finally:
                db.close()
        except Exception:
            pass  # El logging NUNCA debe interrumpir el request
