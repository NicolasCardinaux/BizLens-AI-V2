"""
app/repositories/file_repo.py — Repositorio de Archivos

Operaciones de DB para CargasHistorial y archivos almacenados.
"""

from datetime import date, datetime
from typing import List, Optional

from sqlalchemy.orm import Session

from .. import models

# ─── CargasHistorial ─────────────────────────────────────────────────────────

def get_historial(
    db: Session,
    tenant_id: int,
    skip: int = 0,
    limit: int = 20,
    estado: Optional[str] = None,
) -> List[models.CargasHistorial]:
    q = (
        db.query(models.CargasHistorial)
        .filter(models.CargasHistorial.tenant_id == tenant_id)
    )
    if estado:
        q = q.filter(models.CargasHistorial.estado == estado)
    return q.order_by(models.CargasHistorial.id_carga.desc()).offset(skip).limit(limit).all()


def get_carga_by_id(db: Session, id_carga: int, tenant_id: Optional[int] = None) -> Optional[models.CargasHistorial]:
    q = db.query(models.CargasHistorial).filter(models.CargasHistorial.id_carga == id_carga)
    if tenant_id is not None:
        q = q.filter(models.CargasHistorial.tenant_id == tenant_id)
    return q.first()


def get_carga_by_hash(db: Session, file_hash: str, tenant_id: int) -> Optional[models.CargasHistorial]:
    """Verifica duplicados por hash SHA-256 antes de procesar."""
    return (
        db.query(models.CargasHistorial)
        .filter(
            models.CargasHistorial.file_hash == file_hash,
            models.CargasHistorial.tenant_id == tenant_id,
        )
        .first()
    )


def count_historial(db: Session, tenant_id: int, estado: Optional[str] = None) -> int:
    q = db.query(models.CargasHistorial).filter(models.CargasHistorial.tenant_id == tenant_id)
    if estado:
        q = q.filter(models.CargasHistorial.estado == estado)
    return q.count()


def create_carga(
    db: Session,
    *,
    nombre_archivo: str,
    tenant_id: int,
    file_hash: Optional[str] = None,
    estado: str = "PROCESANDO",
) -> models.CargasHistorial:
    carga = models.CargasHistorial(
        nombre_archivo=nombre_archivo,
        fecha_carga=date.today(),
        estado=estado,
        registros_extraidos=0,
        tenant_id=tenant_id,
        file_hash=file_hash,
    )
    db.add(carga)
    db.commit()
    db.refresh(carga)
    return carga


def update_carga_estado(
    db: Session,
    carga: models.CargasHistorial,
    estado: str,
    mensaje: Optional[str] = None,
    registros_extraidos: Optional[int] = None,
) -> models.CargasHistorial:
    carga.estado = estado
    if mensaje is not None:
        carga.mensaje = mensaje
    if registros_extraidos is not None:
        carga.registros_extraidos = registros_extraidos
    db.commit()
    db.refresh(carga)
    return carga


def delete_carga(db: Session, carga: models.CargasHistorial) -> None:
    """Elimina el registro de historial y en cascada sus staging records."""
    db.delete(carga)
    db.commit()


# ─── Archivos Almacenados (StoredFile) ────────────────────────────────────────
# Si el modelo StoredFile existe en models.py, lo usamos. Si no, fallback a CargasHistorial.

def get_stored_files(
    db: Session,
    tenant_id: int,
    skip: int = 0,
    limit: int = 50,
) -> List:
    """Intenta usar StoredFile si existe, sino usa CargasHistorial."""
    try:
        return (
            db.query(models.StoredFile)
            .filter(models.StoredFile.tenant_id == tenant_id)
            .order_by(models.StoredFile.id.desc())
            .offset(skip)
            .limit(limit)
            .all()
        )
    except AttributeError:
        # StoredFile no definido: fallback a CargasHistorial
        return get_historial(db, tenant_id=tenant_id, skip=skip, limit=limit)


def get_stored_file_by_id(db: Session, file_id: int, tenant_id: Optional[int] = None):
    try:
        q = db.query(models.StoredFile).filter(models.StoredFile.id == file_id)
        if tenant_id is not None:
            q = q.filter(models.StoredFile.tenant_id == tenant_id)
        return q.first()
    except AttributeError:
        return None


def delete_stored_file(db: Session, stored_file) -> None:
    db.delete(stored_file)
    db.commit()
