"""
Middleware de Tenant para FastAPI.

Intercepta cada request, decodifica el JWT, extrae el tenant_id activo
y lo setea en el ContextVar de database.py.

Luego, get_db() ejecuta automáticamente:
    SET LOCAL app.current_tenant = {tenant_id}
en la sesión de PostgreSQL, activando las políticas RLS sin tocar cada endpoint.
"""
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import Response

# Rutas que NO requieren tenant (login, health, registro, etc.)
TENANT_FREE_PATHS = {
    "/",
    "/health",
    "/api/auth/login",
    "/api/auth/register",
    "/api/auth/refresh",
    "/api/auth/switch-tenant",
    "/docs",
    "/openapi.json",
    "/redoc",
}

# Prefijos de ruta donde el superadmin opera GLOBALMENTE (sin filtro RLS)
ADMIN_PATH_PREFIXES = ("/api/admin",)


class TenantMiddleware(BaseHTTPMiddleware):
    """
    Middleware que extrae el tenant_id del JWT en cada request autenticado
    y lo inyecta en el ContextVar de la base de datos (database._tenant_id_ctx).

    Esto activa el SET LOCAL app.current_tenant en PostgreSQL automáticamente,
    lo que a su vez activa las políticas RLS sin necesidad de tocar cada endpoint.
    """

    async def dispatch(self, request: Request, call_next) -> Response:
        from ..auth import ALGORITHM, SECRET_KEY
        from ..database import set_tenant_context

        # Por defecto, sin tenant (para rutas públicas)
        set_tenant_context(None)

        path = request.url.path

        # Las rutas de admin son globales — el superadmin no tiene un tenant específico
        is_admin_route = any(path.startswith(p) for p in ADMIN_PATH_PREFIXES)

        if not is_admin_route and path not in TENANT_FREE_PATHS and not path.startswith("/docs"):
            auth_header = request.headers.get("authorization", "")
            if auth_header.startswith("Bearer "):
                token = auth_header[7:]
                try:
                    from jose import jwt as jose_jwt
                    payload = jose_jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
                    tenant_id = payload.get("tenant_id")
                    if tenant_id:
                        set_tenant_context(int(tenant_id))
                        request.state.tenant_id = int(tenant_id)
                except Exception:
                    pass

        response = await call_next(request)
        return response
