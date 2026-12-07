"""
app/models/__init__.py

Proxy transparente: carga app/models.py (shadoweado por este directorio)
usando __package__ = "app" para que las imports relativas dentro de models.py funcionen.
También re-exporta los mixins de app/models/mixins.py.
"""
import importlib.util
import os
import sys

# ─── Cargar models.py con contexto de package correcto ────────────────────────
_models_py_path = os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
    "models.py",
)

if os.path.exists(_models_py_path) and "app._models_raw" not in sys.modules:
    _spec = importlib.util.spec_from_file_location(
        "app._models_raw",
        _models_py_path,
    )
    _proxy_mod = importlib.util.module_from_spec(_spec)
    # Establecer __package__ = "app" para que `from .database import Base` funcione
    _proxy_mod.__package__ = "app"
    _proxy_mod.__name__ = "app._models_raw"
    sys.modules["app._models_raw"] = _proxy_mod
    _spec.loader.exec_module(_proxy_mod)

    # Copiar todos los nombres al package actual (app.models)
    _this = sys.modules[__name__]
    for _attr in dir(_proxy_mod):
        if not _attr.startswith("__"):
            try:
                setattr(_this, _attr, getattr(_proxy_mod, _attr))
            except (AttributeError, TypeError):
                pass

elif "app._models_raw" in sys.modules:
    # Ya cargado — copiar desde el cache
    _proxy_mod = sys.modules["app._models_raw"]
    _this = sys.modules[__name__]
    for _attr in dir(_proxy_mod):
        if not _attr.startswith("__"):
            try:
                setattr(_this, _attr, getattr(_proxy_mod, _attr))
            except (AttributeError, TypeError):
                pass

# ─── Re-exportar Mixins ───────────────────────────────────────────────────────
from .mixins import (  # noqa: E402
    AuditMixin,
    EnterpriseMixin,
    SoftDeleteMixin,
    TenantMixin,
    TimestampMixin,
)
