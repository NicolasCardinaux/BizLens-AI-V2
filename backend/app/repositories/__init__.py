"""
app/repositories/__init__.py — Barrel de re-exportación de repositorios

Uso:
    from app.repositories import user_repo, file_repo, staging_repo
"""

from . import (
    file_repo,
    kpi_repo,
    staging_repo,
    tenant_repo,
    user_repo,
)

__all__ = [
    "user_repo",
    "file_repo",
    "staging_repo",
    "kpi_repo",
    "tenant_repo",
]
