"""
app/models/mixins.py — Mixins reutilizables para modelos SQLAlchemy

Uso:
    from app.models.mixins import TimestampMixin, AuditMixin, SoftDeleteMixin, TenantMixin

    class MiModelo(TimestampMixin, AuditMixin, TenantMixin, Base):
        __tablename__ = "mi_tabla"
        id = Column(Integer, primary_key=True)
        ...

NOTA: Los mixins NO usan ForeignKey() de forma automática porque SQLAlchemy
requiere que la tabla referenciada exista antes. La clave tenant_id se
declara con Integer sin FK explícita para maximizar portabilidad.
Si querés FK real, agregá el constraint en la migración de Alembic.
"""

from datetime import datetime

from sqlalchemy import Boolean, Column, DateTime, Integer, String
from sqlalchemy.ext.declarative import declared_attr

# ─── Timestamp ────────────────────────────────────────────────────────────────

class TimestampMixin:
    """Agrega created_at y updated_at con actualización automática."""

    created_at = Column(
        DateTime,
        default=datetime.utcnow,
        nullable=False,
        comment="Fecha/hora de creación (UTC)",
    )
    updated_at = Column(
        DateTime,
        default=datetime.utcnow,
        onupdate=datetime.utcnow,
        nullable=False,
        comment="Fecha/hora de última actualización (UTC)",
    )


# ─── Audit ────────────────────────────────────────────────────────────────────

class AuditMixin(TimestampMixin):
    """
    Extiende TimestampMixin con campos de auditoría de usuario.
    created_by y updated_by almacenan el user_id del actor.
    Se rellenan en los routers/servicios antes de hacer commit.
    """

    created_by = Column(
        Integer,
        nullable=True,
        comment="ID del usuario que creó el registro",
    )
    updated_by = Column(
        Integer,
        nullable=True,
        comment="ID del usuario que hizo la última modificación",
    )


# ─── Soft Delete ──────────────────────────────────────────────────────────────

class SoftDeleteMixin:
    """
    Borrado lógico: en vez de DELETE, setea deleted_at y is_deleted.
    Los repositorios deben filtrar `.filter(Model.is_deleted == False)`.
    """

    deleted_at = Column(
        DateTime,
        nullable=True,
        default=None,
        comment="Fecha de borrado lógico. NULL = activo",
    )
    is_deleted = Column(
        Boolean,
        default=False,
        nullable=False,
        index=True,  # importante para performance de filtros
        comment="True si el registro fue borrado lógicamente",
    )

    def soft_delete(self) -> None:
        """Marca el registro como borrado. Llamar antes de commit."""
        self.deleted_at = datetime.utcnow()
        self.is_deleted = True

    def restore(self) -> None:
        """Restaura un registro borrado lógicamente."""
        self.deleted_at = None
        self.is_deleted = False


# ─── Tenant ───────────────────────────────────────────────────────────────────

class TenantMixin:
    """
    Aislamiento multi-tenant: agrega tenant_id a cualquier modelo.
    Los repositorios SIEMPRE deben filtrar por tenant_id para garantizar
    el aislamiento entre empresas.
    """

    tenant_id = Column(
        Integer,
        nullable=True,
        index=True,
        comment="ID del tenant al que pertenece este registro",
    )


# ─── Combinado Enterprise ─────────────────────────────────────────────────────

class EnterpriseMixin(TenantMixin, AuditMixin, SoftDeleteMixin):
    """
    Mixin completo para modelos enterprise:
    tenant_id + created_at + updated_at + created_by + updated_by + soft_delete.

    Uso:
        class Departamento(EnterpriseMixin, Base):
            __tablename__ = "departamentos"
            id = Column(Integer, primary_key=True)
            nombre = Column(String(100))
    """
    pass
