"""
etl_tasks.py — Tareas Celery para procesamiento ETL asíncrono.

Permite subir archivos Excel pesados y procesarlos en segundo plano
sin bloquear la respuesta HTTP al usuario.

Cola: etl

CORRECCIONES en esta versión:
  - CargaHistorial → CargasHistorial (typo en línea 51 del archivo original).
  - process_sheets_next_gen_task: nueva tarea que ejecuta el pipeline ETL
    completo (process_selected_sheets_async) como tarea Celery nativa,
    reemplazando el threading.Thread + asyncio.run() del monolito.
  - process_dynamic_hook_task: nueva tarea para el DynamicHook post-extracción.
"""
import asyncio
import logging
import os
from datetime import datetime, timedelta
from typing import Dict, List, Optional

from celery import shared_task
from celery.exceptions import SoftTimeLimitExceeded
from celery.utils.log import get_task_logger

logger = get_task_logger(__name__)

# Sincronizar con celery_app.conf.task_soft_time_limit
soft_time_limit = int(os.getenv("CELERY_SOFT_TIME_LIMIT", "240"))


# ──────────────────────────────────────────────────────────────────────────────
# Tarea 1: Pipeline ETL Next-Gen completo (reemplaza threading.Thread)
# ──────────────────────────────────────────────────────────────────────────────

@shared_task(
    bind=True,
    name="app.tasks.etl_tasks.process_sheets_next_gen_task",
    queue="etl",
    max_retries=1,
    default_retry_delay=30,
    soft_time_limit=600,
    time_limit=660,
)
def process_sheets_next_gen_task(
    self,
    temp_filepath: str,
    selected_sheets: List[str],
    sheet_column_mapping: Optional[Dict] = None,
    global_context: Optional[str] = None,
    id_carga: Optional[int] = None,
) -> dict:
    """
    Tarea Celery que ejecuta el pipeline ETL Next-Gen completo.

    Reemplaza el antipatrón threading.Thread + asyncio.run() del monolito.
    Celery corre esta tarea en un worker independiente con su propio event loop.

    Args:
        temp_filepath:        Ruta al archivo en el servidor.
        selected_sheets:      Nombres de hojas a procesar.
        sheet_column_mapping: Mapeo manual de columnas (override del usuario).
        global_context:       Contexto global del archivo.
        id_carga:             ID del CargasHistorial.
    """
    from app.etl.pipeline import process_selected_sheets_async

    logger.info("[ETL-Task] START file=%s id_carga=%s", os.path.basename(temp_filepath), id_carga)

    try:
        asyncio.run(
            process_selected_sheets_async(
                temp_filepath=temp_filepath,
                selected_sheets=selected_sheets,
                sheet_column_mapping=sheet_column_mapping,
                global_context=global_context,
                id_carga=id_carga,
            )
        )
        logger.info("[ETL-Task] DONE id_carga=%s", id_carga)
        return {"status": "success", "id_carga": id_carga}

    except SoftTimeLimitExceeded:
        timeout_msg = (
            "El procesamiento superó el límite de tiempo. "
            "El archivo puede ser demasiado grande o complejo. "
            "Intentá dividirlo en hojas más pequeñas."
        )
        logger.error("[ETL-Task] TIMEOUT id_carga=%s", id_carga)
        _mark_historial_error(id_carga, "TIMEOUT", timeout_msg)
        _notify_timeout(id_carga, temp_filepath, timeout_msg)
        return {"status": "timeout", "id_carga": id_carga}

    except Exception as exc:
        logger.error("[ETL-Task] ERROR: %s", exc)
        raise self.retry(exc=exc)


# ──────────────────────────────────────────────────────────────────────────────
# Tarea 2: DynamicHook (post-extracción en background)
# ──────────────────────────────────────────────────────────────────────────────

@shared_task(
    bind=True,
    name="app.tasks.etl_tasks.process_dynamic_hook_task",
    queue="etl",
    max_retries=1,
    default_retry_delay=10,
    soft_time_limit=300,
    time_limit=360,
    ignore_result=True,
)
def process_dynamic_hook_task(
    self,
    raw_rows: list,
    sheet_name: str,
    module_type: str,
    tenant_id: int,
    id_carga: int,
) -> None:
    """
    Tarea Celery que ejecuta el DynamicHook post-extracción.

    Genera config_ui, guarda MetadatosGraficos, inserta métricas en
    FactMetricasDinamicas, vectoriza en pgvector y envía notificación.

    Reemplaza threading.Thread(target=lambda: asyncio.run(_extract_dynamic_metrics(...)))
    del monolito (líneas 2175-2186 de etl_engine.py).
    """
    from app.etl.dynamic_hook import run_dynamic_hook

    logger.info(
        "[DynamicHook-Task] START sheet=%s module=%s tenant=%s",
        sheet_name, module_type, tenant_id,
    )
    try:
        asyncio.run(
            run_dynamic_hook(
                raw_rows=raw_rows,
                sheet_name=sheet_name,
                module_type=module_type,
                tenant_id=tenant_id,
                id_carga=id_carga,
            )
        )
        logger.info("[DynamicHook-Task] DONE sheet=%s", sheet_name)
    except Exception as exc:
        logger.error("[DynamicHook-Task] ERROR sheet=%s: %s", sheet_name, exc)
        # No relanzar — el hook es no-crítico; el ETL ya completó su trabajo


# ──────────────────────────────────────────────────────────────────────────────
# Tarea 3: Pipeline ETL clásico (compatibilidad hacia atrás)
# ──────────────────────────────────────────────────────────────────────────────

@shared_task(
    bind=True,
    name="app.tasks.etl_tasks.process_excel_async",
    queue="etl",
    max_retries=2,
    default_retry_delay=60,
    soft_time_limit=240,
    time_limit=280,
)
def process_excel_async(
    self,
    file_path: str,
    tipo: str,
    tenant_id: int,
    user_id: int,
    id_carga: int,
) -> dict:
    """
    Procesa un archivo Excel en segundo plano (pipeline clásico de compatibilidad).

    Actualiza el estado de la carga en la tabla cargas_historial.

    Args:
        file_path: Ruta absoluta al archivo en el servidor.
        tipo:      'operaciones' | 'finanzas' | 'rrhh' | 'ventas' | 'otro'.
        tenant_id: ID del tenant propietario.
        user_id:   ID del usuario que subió el archivo.
        id_carga:  ID en cargas_historial para actualizar estado.
    """
    import pandas as pd

    from app.database import SessionLocal
    from app.models import CargasHistorial  # CORRECCIÓN: era CargaHistorial (typo)

    logger.info(
        "[ETL] START tipo=%s tenant=%s file=%s",
        tipo, tenant_id, os.path.basename(file_path),
    )

    db = SessionLocal()
    try:
        historial = db.query(CargasHistorial).filter(CargasHistorial.id_carga == id_carga).first()
        if historial:
            historial.estado = "PROCESANDO"
            db.commit()

        if file_path.endswith(".csv"):
            df = pd.read_csv(file_path)
        else:
            df = pd.read_excel(file_path)

        rows_total = len(df)

        from app import crud
        if tipo == "operaciones":
            result = crud.process_operaciones_dataframe(db, df, tenant_id)
        elif tipo == "finanzas":
            result = crud.process_finanzas_dataframe(db, df, tenant_id)
        else:
            result = {"inserted": rows_total, "errors": 0}

        rows_ok    = result.get("inserted", 0)
        rows_error = result.get("errors", 0)

        if historial:
            historial.estado           = "APROBADO"
            historial.filas_procesadas = rows_ok
            historial.filas_error      = rows_error
            db.commit()

        logger.info("[ETL] DONE tipo=%s rows=%d/%d", tipo, rows_ok, rows_total)
        return {
            "status":     "success",
            "tipo":       tipo,
            "rows_total": rows_total,
            "rows_ok":    rows_ok,
            "rows_error": rows_error,
        }

    except SoftTimeLimitExceeded:
        timeout_msg = (
            f"El procesamiento superó el límite de {soft_time_limit}s. "
            f"El archivo puede ser demasiado grande o complejo. "
            f"Intentá dividirlo en hojas más pequeñas."
        )
        logger.error("[ETL] TIMEOUT tenant=%s file=%s", tenant_id, os.path.basename(file_path))
        _mark_historial_error(id_carga, "TIMEOUT", timeout_msg)
        _notify_timeout(id_carga, file_path, timeout_msg, tenant_id=tenant_id)
        return {"status": "timeout", "id_carga": id_carga}

    except Exception as exc:
        logger.error("[ETL] ERROR: %s", exc)
        if db:
            hist = db.query(CargasHistorial).filter(CargasHistorial.id_carga == id_carga).first()
            if hist:
                hist.estado  = "ERROR"
                hist.mensaje = str(exc)[:500]
                db.commit()
        raise self.retry(exc=exc)

    finally:
        db.close()


# ──────────────────────────────────────────────────────────────────────────────
# Tarea 4: Staging IA (análisis sin inserción)
# ──────────────────────────────────────────────────────────────────────────────

@shared_task(
    bind=True,
    name="app.tasks.etl_tasks.process_sheets_ia_async",
    queue="etl",
    soft_time_limit=240,
    time_limit=280,
)
def process_sheets_ia_async(
    self,
    file_path: str,
    nombre_archivo: str,
    tenant_id: int,
    user_id: int,
    id_carga: int,
    global_context: str = None,
) -> dict:
    """
    Analiza un archivo para Staging Unificado (sin inserción de datos).
    Detecta tipo y propone esquema; guarda en StagingUnified.
    """
    from app.database import SessionLocal
    from app.etl_engine import analyze_for_staging  # backward-compat via shim
    from app.models import CargasHistorial, StagingUnified

    db = SessionLocal()
    try:
        logger.info("[ETL-IA] START file=%s", nombre_archivo)

        historial = db.query(CargasHistorial).filter(CargasHistorial.id_carga == id_carga).first()
        if historial:
            historial.estado = "PROCESANDO"
            db.commit()

        with open(file_path, "rb") as f:
            file_bytes = f.read()

        analysis_result = asyncio.run(
            analyze_for_staging(file_bytes, nombre_archivo, global_context)
        )

        staging_record = StagingUnified(
            nombre_archivo=nombre_archivo,
            ruta_archivo=file_path,
            tipo_detectado=analysis_result.get("tipo_detectado"),
            preview_filas=analysis_result.get("preview_filas"),
            schema_propuesto=analysis_result.get("schema_propuesto"),
            estado="PENDIENTE_REVISION",
            tenant_id=tenant_id,
        )
        db.add(staging_record)

        if historial:
            historial.estado           = "COMPLETADO"
            historial.filas_procesadas = len(analysis_result.get("preview_filas", []))

        db.commit()
        db.refresh(staging_record)

        try:
            from app.routers.notifications_router import crear_notificacion
            crear_notificacion(
                db,
                tenant_id=tenant_id,
                tipo="staging_pendiente",
                titulo=f"Archivo procesado: {nombre_archivo}",
                mensaje="Análisis IA completado. Listo para validación.",
                metadata={"staging_id": staging_record.id, "archivo": nombre_archivo},
            )
        except Exception:
            pass

        logger.info("[ETL-IA] DONE file=%s", nombre_archivo)
        return {"status": "success", "id_carga": id_carga}

    except Exception as exc:
        logger.error("[ETL-IA] ERROR: %s", exc)
        if db:
            hist = db.query(CargasHistorial).filter(CargasHistorial.id_carga == id_carga).first()
            if hist:
                hist.estado  = "ERROR"
                hist.mensaje = str(exc)[:500]
                db.commit()
        raise self.retry(exc=exc)
    finally:
        db.close()


# ──────────────────────────────────────────────────────────────────────────────
# Tarea 5: Limpieza de archivos temporales
# ──────────────────────────────────────────────────────────────────────────────

@shared_task(
    name="app.tasks.etl_tasks.cleanup_temp_files",
    queue="default",
)
def cleanup_temp_files() -> dict:
    """
    Limpia archivos temporales con más de 24 horas de antigüedad.
    Ejecutado cada 6 horas via Celery Beat.
    """
    temp_dirs = ["/app/temp", "/app/uploads"]
    deleted = 0
    cutoff  = datetime.now() - timedelta(hours=24)

    for temp_dir in temp_dirs:
        if not os.path.exists(temp_dir):
            continue
        for fname in os.listdir(temp_dir):
            fpath = os.path.join(temp_dir, fname)
            try:
                if os.path.isfile(fpath):
                    mtime = datetime.fromtimestamp(os.path.getmtime(fpath))
                    if mtime < cutoff:
                        os.remove(fpath)
                        deleted += 1
            except Exception as exc:
                logger.warning("[Cleanup] No se pudo borrar %s: %s", fpath, exc)

    logger.info("[Cleanup] %d archivos temporales eliminados", deleted)
    return {"status": "done", "deleted": deleted, "cutoff": cutoff.isoformat()}


# ──────────────────────────────────────────────────────────────────────────────
# Helpers privados
# ──────────────────────────────────────────────────────────────────────────────

def _mark_historial_error(id_carga: int, estado: str, mensaje: str) -> None:
    """Actualiza el historial con un estado de error en una sesión separada."""
    from app.database import SessionLocal
    from app.models import CargasHistorial
    db2 = SessionLocal()
    try:
        hist = db2.query(CargasHistorial).filter(CargasHistorial.id_carga == id_carga).first()
        if hist:
            hist.estado  = estado
            hist.mensaje = mensaje[:500]
            db2.commit()
    except Exception as exc:
        logger.error("[ETL] Error marcando %s en historial: %s", estado, exc)
    finally:
        db2.close()


def _notify_timeout(
    id_carga: int,
    file_path: str,
    mensaje: str,
    tenant_id: int = None,
) -> None:
    """Envía notificación de timeout al tenant."""
    if not tenant_id:
        return
    from app.database import SessionLocal
    db2 = SessionLocal()
    try:
        from app.routers.notifications_router import crear_notificacion
        crear_notificacion(
            db2,
            tenant_id,
            "etl_error",
            f"⏱️ Timeout ETL: {os.path.basename(file_path)}",
            mensaje,
            metadata={"id_carga": id_carga, "tipo": "TIMEOUT"},
        )
    except Exception:
        pass
    finally:
        db2.close()
