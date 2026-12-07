"""
core/config.py — BizLens AI Enterprise
Configuración centralizada con pydantic-settings.
Lee variables de entorno y del archivo .env automáticamente.

SEGURIDAD: Ningún secreto debe tener valor por defecto en producción.
Ver .env.example para la lista completa de variables requeridas.
"""
import logging
from functools import lru_cache

from pydantic_settings import BaseSettings

logger = logging.getLogger(__name__)


class Settings(BaseSettings):
    # ── Base de Datos ──────────────────────────────────────────────────────────
    DATABASE_URL: str = "postgresql://bizlens_app:bizlens_app_pass@db:5432/bizlens"

    # ── Seguridad ──────────────────────────────────────────────────────────────
    # OBLIGATORIO: Generar con python -c "import secrets; print(secrets.token_hex(64))"
    JWT_SECRET_KEY: str = "insecure-dev-only-key-MUST-change-in-production"
    ENCRYPTION_KEY: str = ""           # Fernet key para encriptar API keys en BD
    ALLOWED_ORIGINS: str = "http://localhost:5173,http://localhost:3000"

    # ── IA / Gemini ────────────────────────────────────────────────────────────
    GEMINI_API_KEY: str = ""
    GEMINI_API_KEY2: str = ""

    # ── Redis / Celery ─────────────────────────────────────────────────────────
    REDIS_URL: str = "redis://redis:6379/0"
    CELERY_BROKER_URL: str = "redis://redis:6379/0"
    CELERY_RESULT_BACKEND: str = "redis://redis:6379/1"

    # ── App ────────────────────────────────────────────────────────────────────
    APP_ENV: str = "development"       # development | staging | production
    APP_VERSION: str = "2.0.0-enterprise"
    DEBUG: bool = True

    class Config:
        env_file = ".env"
        extra = "allow"               # Permite env vars adicionales sin error

    def validate_production_secrets(self) -> None:
        """Valida que los secretos críticos estén configurados en producción."""
        if self.APP_ENV == "production":
            insecure_defaults = [
                "insecure-dev-only-key-MUST-change-in-production",
                "super-secret-dev-key-change-in-production",
            ]
            if self.JWT_SECRET_KEY in insecure_defaults:
                raise ValueError(
                    "SEGURIDAD CRÍTICA: JWT_SECRET_KEY no puede usar el valor por "
                    "defecto en producción. Genera uno con: "
                    "python -c \"import secrets; print(secrets.token_hex(64))\""
                )
            if not self.GEMINI_API_KEY:
                logger.warning("GEMINI_API_KEY no configurada — funciones IA deshabilitadas.")


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    s = Settings()
    s.validate_production_secrets()
    return s


# Instancia singleton lista para importar en cualquier módulo:
#   from .core.config import settings
settings = get_settings()

