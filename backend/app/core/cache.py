"""
core/cache.py — BizLens AI Enterprise
Redis cache layer with graceful fallback when Redis is unavailable.
"""
import json
import logging
import os
from typing import Any, Optional

logger = logging.getLogger(__name__)

_redis_client = None
_redis_available = False


def _get_redis():
    """Return the Redis client if available, else None."""
    global _redis_client, _redis_available
    if _redis_client is None:
        try:
            import redis
            redis_url = os.getenv("REDIS_URL", "redis://redis:6379/0")
            _redis_client = redis.from_url(
                redis_url,
                socket_connect_timeout=2,
                socket_timeout=2,
            )
            _redis_client.ping()
            _redis_available = True
            logger.info("[Cache] Redis connected successfully")
        except Exception as e:
            _redis_available = False
            logger.warning(f"[Cache] Redis not available, running without cache: {e}")
    return _redis_client if _redis_available else None


def cache_get(key: str) -> Optional[Any]:
    """Get a value from cache. Returns None on miss or Redis unavailable."""
    try:
        r = _get_redis()
        if r is None:
            return None
        raw = r.get(key)
        if raw is None:
            return None
        return json.loads(raw)
    except Exception as e:
        logger.warning(f"[Cache] GET error for key={key}: {e}")
        return None


def cache_set(key: str, value: Any, ttl: int = 300) -> bool:
    """Set a value in cache with TTL in seconds. Returns True on success."""
    try:
        r = _get_redis()
        if r is None:
            return False
        r.setex(key, ttl, json.dumps(value, default=str))
        return True
    except Exception as e:
        logger.warning(f"[Cache] SET error for key={key}: {e}")
        return False


def cache_delete(key: str) -> bool:
    """Delete a key from cache."""
    try:
        r = _get_redis()
        if r is None:
            return False
        r.delete(key)
        return True
    except Exception as e:
        logger.warning(f"[Cache] DELETE error for key={key}: {e}")
        return False


def cache_invalidate_pattern(pattern: str) -> int:
    """Delete all keys matching a pattern. Returns count deleted."""
    try:
        r = _get_redis()
        if r is None:
            return 0
        keys = r.keys(pattern)
        if keys:
            return r.delete(*keys)
        return 0
    except Exception as e:
        logger.warning(f"[Cache] INVALIDATE error for pattern={pattern}: {e}")
        return 0


def blacklist_token(jti: str, ttl_seconds: int) -> bool:
    """Add a JWT to the revocation blacklist."""
    return cache_set(f"blacklist:token:{jti}", True, ttl=ttl_seconds)


def is_token_blacklisted(jti: str) -> bool:
    """Check if a JWT has been revoked."""
    return cache_get(f"blacklist:token:{jti}") is not None


def kpi_cache_key(tenant_id: int, mes: int, anio: int) -> str:
    """Build a deterministic cache key for the KPI result of a tenant/period."""
    return f"kpis:t{tenant_id}:m{mes}:y{anio}"


def invalidate_tenant_kpis(tenant_id: int) -> int:
    """Invalida todos los KPIs cacheados de un tenant. Útil tras subir nuevo archivo."""
    deleted = cache_invalidate_pattern(f"kpis:t{tenant_id}:*")
    if deleted:
        logger.info(f"[Cache] Invalidados {deleted} KPI entries para tenant={tenant_id}")
    return deleted
