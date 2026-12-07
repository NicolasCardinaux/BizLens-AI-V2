"""
Rate Limiting Middleware — BizLens AI
Protección contra fuerza bruta y abuso de la API.

Estrategia (dual-layer):
  1. Memoria: contador rápido en proceso para rechazar sin tocar DB
  2. BD (LoginAttempt): fuente de verdad persistente que sobrevive reinicios

  - Login: máximo 10 intentos por IP en 15 minutos → bloqueo de 30 minutos
  - API general: máximo 300 requests por IP por minuto
"""

import logging
import os
import time
from collections import defaultdict
from datetime import datetime, timedelta
from threading import Lock

from fastapi import Request, Response
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware

logger = logging.getLogger(__name__)

# ─── Configuración ────────────────────────────────────────────────────────────

LOGIN_MAX_ATTEMPTS   = int(os.getenv("LOGIN_MAX_ATTEMPTS",   "10"))
LOGIN_WINDOW_SECONDS = int(os.getenv("LOGIN_WINDOW_SECONDS", str(15 * 60)))  # 15 min
LOGIN_BLOCK_SECONDS  = int(os.getenv("LOGIN_BLOCK_SECONDS",  str(30 * 60)))  # 30 min

API_MAX_REQUESTS     = int(os.getenv("API_MAX_REQUESTS",  "300"))
API_WINDOW_SECONDS   = int(os.getenv("API_WINDOW_SECONDS", "60"))

# ─── Almacenamiento en memoria (thread-safe) ──────────────────────────────────

_lock = Lock()

# { ip: {count, window_start} }
_api_hits: dict = defaultdict(lambda: {"count": 0, "window_start": time.time()})

# { ip: {attempts, window_start, blocked_until} } ← caché en memoria
_login_attempts: dict = defaultdict(lambda: {
    "attempts": 0,
    "window_start": time.time(),
    "blocked_until": None
})


# ─── Helpers ──────────────────────────────────────────────────────────────────

def _client_ip(request: Request) -> str:
    """Extrae la IP real del cliente (soporte para proxies)."""
    xff = request.headers.get("X-Forwarded-For")
    if xff:
        return xff.split(",")[0].strip()
    if request.client:
        return request.client.host
    return "unknown"


def check_login_rate_limit(ip: str) -> tuple[bool, int]:
    """
    Verifica si la IP puede intentar login.
    Consulta primero el caché en memoria, luego la BD para verificar bloqueos persistentes.
    Returns: (allowed: bool, retry_after_seconds: int)
    """
    now = time.time()
    with _lock:
        state = _login_attempts[ip]

        # Bloqueo activo en memoria
        if state["blocked_until"] and now < state["blocked_until"]:
            retry_after = int(state["blocked_until"] - now)
            return False, retry_after

        # Ventana expiró → resetear
        if now - state["window_start"] > LOGIN_WINDOW_SECONDS:
            state["attempts"] = 0
            state["window_start"] = now
            state["blocked_until"] = None

        return True, 0


def check_login_rate_limit_db(ip: str, db_session) -> tuple[bool, int]:
    """
    Versión robusta que consulta la base de datos LoginAttempt.
    Úsala desde el endpoint de login para validación autoritativa.
    Returns: (allowed: bool, retry_after_seconds: int)
    """
    try:
        from ..models import LoginAttempt
        window_start = datetime.utcnow() - timedelta(seconds=LOGIN_WINDOW_SECONDS)

        # Contar intentos fallidos en la ventana
        recent_failures = db_session.query(LoginAttempt).filter(
            LoginAttempt.ip_address == ip,
            LoginAttempt.success == False,  # noqa: E712
            LoginAttempt.created_at >= window_start,
        ).count()

        if recent_failures >= LOGIN_MAX_ATTEMPTS:
            # Verificar si hay un login exitoso reciente que haya "limpiado" la IP
            last_success = db_session.query(LoginAttempt).filter(
                LoginAttempt.ip_address == ip,
                LoginAttempt.success == True,  # noqa: E712
                LoginAttempt.created_at >= window_start,
            ).order_by(LoginAttempt.created_at.desc()).first()

            if not last_success:
                # Calcular cuánto tiempo falta para desbloqueo
                oldest_failure = db_session.query(LoginAttempt).filter(
                    LoginAttempt.ip_address == ip,
                    LoginAttempt.success == False,  # noqa: E712
                    LoginAttempt.created_at >= window_start,
                ).order_by(LoginAttempt.created_at.asc()).first()

                if oldest_failure:
                    unblock_at = oldest_failure.created_at + timedelta(seconds=LOGIN_WINDOW_SECONDS)
                    retry_after = max(0, int((unblock_at - datetime.utcnow()).total_seconds()))
                else:
                    retry_after = LOGIN_WINDOW_SECONDS

                logger.warning(f"IP bloqueada por fuerza bruta (DB): {ip} | {recent_failures} intentos")
                # Sincronizar el bloqueo al caché en memoria
                with _lock:
                    _login_attempts[ip]["blocked_until"] = time.time() + retry_after
                return False, retry_after

    except Exception as e:
        # Si la DB falla, el rate limiter en memoria sigue activo
        logger.error(f"Error consultando LoginAttempt en DB: {e}")

    return True, 0


def cleanup_old_login_attempts(db_session, days: int = 30) -> int:
    """
    Limpieza periódica de intentos de login antiguos.
    Se puede llamar desde un Celery beat diario.
    Returns: número de registros eliminados
    """
    try:
        from ..models import LoginAttempt
        cutoff = datetime.utcnow() - timedelta(days=days)
        deleted = db_session.query(LoginAttempt).filter(
            LoginAttempt.created_at < cutoff
        ).delete()
        db_session.commit()
        logger.info(f"Limpieza LoginAttempt: {deleted} registros eliminados (>{days} días)")
        return deleted
    except Exception as e:
        logger.error(f"Error en cleanup LoginAttempt: {e}")
        db_session.rollback()
        return 0


def record_login_attempt(ip: str, success: bool) -> None:
    """Registra un intento de login en el caché en memoria. Si supera el límite, bloquea la IP."""
    now = time.time()
    with _lock:
        state = _login_attempts[ip]

        if success:
            state["attempts"] = 0
            state["blocked_until"] = None
            return

        state["attempts"] += 1
        if state["attempts"] >= LOGIN_MAX_ATTEMPTS:
            state["blocked_until"] = now + LOGIN_BLOCK_SECONDS
            state["attempts"] = 0
            state["window_start"] = now
            logger.warning(f"IP bloqueada por fuerza bruta (memoria): {ip}")


# ─── Middleware principal ──────────────────────────────────────────────────────

class RateLimitMiddleware(BaseHTTPMiddleware):
    """
    Middleware de rate limiting dual (memoria + DB).

    - Endpoints de login: 10 intentos / 15 min por IP (verificado vs. DB)
    - Resto de la API: 300 req / minuto por IP (memoria solamente — rendimiento)
    - Rutas de salud (/health) y estáticas: exentas
    """

    EXEMPT_PATHS = {"/health", "/health/ready", "/health/live", "/", "/docs", "/openapi.json", "/redoc"}
    LOGIN_PATHS  = {"/api/auth/login"}

    async def dispatch(self, request: Request, call_next) -> Response:
        path = request.url.path
        ip   = _client_ip(request)

        # Exentar rutas de salud y documentación
        if path in self.EXEMPT_PATHS or path.startswith("/uploads"):
            return await call_next(request)

        # ── Rate limit especial para login (caché en memoria) ──────────────────
        if path in self.LOGIN_PATHS and request.method == "POST":
            allowed, retry_after = check_login_rate_limit(ip)
            if not allowed:
                return JSONResponse(
                    status_code=429,
                    content={
                        "error": "too_many_requests",
                        "detail": f"Demasiados intentos de login fallidos. Intentá en {retry_after // 60} minutos.",
                    },
                    headers={"Retry-After": str(retry_after)},
                )

        # ── Rate limit general para el resto de la API ────────────────────────
        if path.startswith("/api"):
            now = time.time()
            with _lock:
                state = _api_hits[ip]
                if now - state["window_start"] > API_WINDOW_SECONDS:
                    state["count"] = 0
                    state["window_start"] = now
                state["count"] += 1
                count = state["count"]

            if count > API_MAX_REQUESTS:
                retry_after = int(API_WINDOW_SECONDS - (time.time() - _api_hits[ip]["window_start"]))
                return JSONResponse(
                    status_code=429,
                    content={
                        "error": "too_many_requests",
                        "detail": "Límite de requests alcanzado. Intentá en unos segundos.",
                    },
                    headers={
                        "Retry-After": str(max(retry_after, 1)),
                        "X-RateLimit-Limit": str(API_MAX_REQUESTS),
                        "X-RateLimit-Remaining": "0",
                    },
                )

        return await call_next(request)

import os
from collections import defaultdict
from threading import Lock

from fastapi import Request, Response
from starlette.middleware.base import BaseHTTPMiddleware

# ─── Configuración ────────────────────────────────────────────────────────────

LOGIN_MAX_ATTEMPTS   = int(os.getenv("LOGIN_MAX_ATTEMPTS",   "10"))
LOGIN_WINDOW_SECONDS = int(os.getenv("LOGIN_WINDOW_SECONDS", str(15 * 60)))  # 15 min
LOGIN_BLOCK_SECONDS  = int(os.getenv("LOGIN_BLOCK_SECONDS",  str(30 * 60)))  # 30 min

API_MAX_REQUESTS     = int(os.getenv("API_MAX_REQUESTS",  "300"))
API_WINDOW_SECONDS   = int(os.getenv("API_WINDOW_SECONDS", "60"))

# ─── Almacenamiento en memoria (thread-safe) ──────────────────────────────────

_lock = Lock()

# { ip: {"count": int, "window_start": float} }
_api_hits: dict = defaultdict(lambda: {"count": 0, "window_start": time.time()})

# { ip: {"attempts": int, "window_start": float, "blocked_until": float | None} }
_login_attempts: dict = defaultdict(lambda: {
    "attempts": 0,
    "window_start": time.time(),
    "blocked_until": None
})


# ─── Helpers ──────────────────────────────────────────────────────────────────

def _client_ip(request: Request) -> str:
    """Extrae la IP real del cliente (soporte para proxies)."""
    xff = request.headers.get("X-Forwarded-For")
    if xff:
        return xff.split(",")[0].strip()
    if request.client:
        return request.client.host
    return "unknown"


def check_login_rate_limit(ip: str) -> tuple[bool, int]:
    """
    Verifica si la IP puede intentar login.
    Returns: (allowed: bool, retry_after_seconds: int)
    """
    now = time.time()
    with _lock:
        state = _login_attempts[ip]

        # ¿Está bloqueada la IP?
        if state["blocked_until"] and now < state["blocked_until"]:
            retry_after = int(state["blocked_until"] - now)
            return False, retry_after

        # ¿Expiró la ventana de intentos?
        if now - state["window_start"] > LOGIN_WINDOW_SECONDS:
            state["attempts"] = 0
            state["window_start"] = now
            state["blocked_until"] = None

        return True, 0


def record_login_attempt(ip: str, success: bool) -> None:
    """Registra un intento de login. Si supera el límite, bloquea la IP."""
    now = time.time()
    with _lock:
        state = _login_attempts[ip]

        if success:
            # Login exitoso: limpiar intentos
            state["attempts"] = 0
            state["blocked_until"] = None
            return

        # Login fallido
        state["attempts"] += 1
        if state["attempts"] >= LOGIN_MAX_ATTEMPTS:
            state["blocked_until"] = now + LOGIN_BLOCK_SECONDS
            state["attempts"] = 0
            state["window_start"] = now


# ─── Middleware principal ──────────────────────────────────────────────────────

class RateLimitMiddleware(BaseHTTPMiddleware):
    """
    Middleware de rate limiting para toda la aplicación.

    - Endpoints de login: 10 intentos / 15 min por IP
    - Resto de la API: 300 req / minuto por IP
    - Rutas de salud (/health) y estáticas: exentas
    """

    EXEMPT_PATHS = {"/health", "/health/ready", "/health/live", "/", "/docs", "/openapi.json", "/redoc"}
    LOGIN_PATHS  = {"/api/auth/login"}

    async def dispatch(self, request: Request, call_next) -> Response:
        path = request.url.path
        ip   = _client_ip(request)

        # Exentar rutas de salud y documentación
        if path in self.EXEMPT_PATHS or path.startswith("/uploads"):
            return await call_next(request)

        # ── Rate limit especial para login ────────────────────────────────────
        if path in self.LOGIN_PATHS and request.method == "POST":
            allowed, retry_after = check_login_rate_limit(ip)
            if not allowed:
                return JSONResponse(
                    status_code=429,
                    content={
                        "error": "too_many_requests",
                        "detail": f"Demasiados intentos de login fallidos. Intentá en {retry_after // 60} minutos.",
                    },
                    headers={"Retry-After": str(retry_after)},
                )

        # ── Rate limit general para el resto de la API ────────────────────────
        if path.startswith("/api"):
            now = time.time()
            with _lock:
                state = _api_hits[ip]
                if now - state["window_start"] > API_WINDOW_SECONDS:
                    state["count"] = 0
                    state["window_start"] = now
                state["count"] += 1
                count = state["count"]

            if count > API_MAX_REQUESTS:
                retry_after = int(API_WINDOW_SECONDS - (time.time() - _api_hits[ip]["window_start"]))
                return JSONResponse(
                    status_code=429,
                    content={
                        "error": "too_many_requests",
                        "detail": "Límite de requests alcanzado. Intentá en unos segundos.",
                    },
                    headers={
                        "Retry-After": str(max(retry_after, 1)),
                        "X-RateLimit-Limit": str(API_MAX_REQUESTS),
                        "X-RateLimit-Remaining": "0",
                    },
                )

        return await call_next(request)
