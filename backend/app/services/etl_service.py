"""
app/services/etl_service.py — Capa de servicio para operaciones ETL

Orquesta el procesamiento de archivos delegando al ETL Engine y las tareas Celery.
Los routers llaman a este servicio — nunca al ETL engine directamente.
"""
import hashlib
import os
from typing import Optional

from sqlalchemy.orm import Session

from .. import models
from ..repositories import file_repo


def compute_file_hash(file_bytes: bytes) -> str:
    """Calcula SHA-256 del contenido del archivo para idempotencia."""
    return hashlib.sha256(file_bytes).hexdigest()


def is_duplicate(db: Session, file_hash: str, tenant_id: int) -> Optional[models.CargasHistorial]:
    """Retorna la carga existente si el archivo ya fue procesado (mismo hash)."""
    return file_repo.get_carga_by_hash(db, file_hash=file_hash, tenant_id=tenant_id)


def register_upload(
    db: Session,
    nombre_archivo: str,
    tenant_id: int,
    file_hash: Optional[str] = None,
) -> models.CargasHistorial:
    """Registra el inicio de una carga en CargasHistorial."""
    return file_repo.create_carga(
        db,
        nombre_archivo=nombre_archivo,
        tenant_id=tenant_id,
        file_hash=file_hash,
        estado="PROCESANDO",
    )


def mark_error(db: Session, id_carga: int, mensaje: str) -> None:
    """Marca una carga como ERROR en el historial."""
    carga = file_repo.get_carga_by_id(db, id_carga)
    if carga:
        file_repo.update_carga_estado(db, carga, estado="ERROR", mensaje=mensaje[:500])


def mark_completed(db: Session, id_carga: int, registros: int, mensaje: Optional[str] = None) -> None:
    """Marca una carga como completada."""
    carga = file_repo.get_carga_by_id(db, id_carga)
    if carga:
        file_repo.update_carga_estado(
            db, carga,
            estado="REQUIERE AUDITORÍA",
            mensaje=mensaje or f"{registros} registros extraídos y listos para auditoría.",
            registros_extraidos=registros,
        )


def dispatch_etl_task(
    file_path: str,
    nombre_archivo: str,
    tenant_id: int,
    user_id: int,
    id_carga: int,
    global_context: Optional[str] = None,
) -> str:
    """Dispara la tarea Celery del ETL pipeline. Retorna el task_id."""
    from ..tasks.etl_tasks import process_sheets_ia_async
    task = process_sheets_ia_async.apply_async(
        args=[file_path, nombre_archivo, tenant_id, user_id, id_carga],
        kwargs={"global_context": global_context},
        queue="etl",
    )
    return task.id


def get_task_status(task_id: str) -> dict:
    """Consulta el estado de una tarea Celery en Redis."""
    try:
        from ..celery_app import bizlens
        result = bizlens.AsyncResult(task_id)
        return {
            "task_id": task_id,
            "status": result.status,
            "result": result.result if result.ready() else None,
        }
    except Exception as e:
        return {"task_id": task_id, "status": "UNKNOWN", "error": str(e)}
