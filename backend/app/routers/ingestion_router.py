"""
ingestion_router.py — BizLens AI Enterprise
Endpoints de ingesta de archivos con SHA-256 idempotencia y notificaciones en tiempo real.
"""
import hashlib
import os
import re
import shutil
import uuid
from typing import List, Optional

import pandas as pd
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from sqlalchemy.orm import Session

from .. import etl_engine
from ..auth import get_current_user
from ..database import get_db, get_tenant_context
from ..models import CargasHistorial, Notification, StagingUnified, StoredFile, User
from ..schemas import (
    CargasHistorialResponse,
    PreprocessRequest,
    ProcessSheetsRequest,
    UploadResponse,
)

router = APIRouter(prefix="/api", tags=["ingestion"])


# ── UPLOAD_STATUS thread-safe (Redis) ─────────────────────────────────────────
# En entornos multi-worker (Celery) el dict local no se comparte entre procesos.
# Usamos Redis como backend compartido con fallback al dict del shim si Redis no está disponible.

def _redis_client():
    """Devuelve cliente Redis o None si no está configurado."""
    try:
        import redis
        url = __import__("os").getenv("REDIS_URL", "redis://redis:6379/0")
        r = redis.from_url(url, socket_connect_timeout=1, socket_timeout=1)
        r.ping()
        return r
    except Exception:
        return None


def _set_upload_canceled(value: bool) -> None:
    """Escribe el flag de cancelación en Redis (o dict local como fallback)."""
    r = _redis_client()
    if r:
        r.set("etl:upload_status:canceled", "1" if value else "0", ex=3600)
    else:
        etl_engine.UPLOAD_STATUS["canceled"] = value


def _get_upload_status() -> dict:
    """Lee el estado de subida desde Redis (o dict local como fallback)."""
    r = _redis_client()
    if r:
        canceled_raw = r.get("etl:upload_status:canceled")
        canceled = canceled_raw == b"1" if canceled_raw else False
        return {"canceled": canceled}
    return etl_engine.UPLOAD_STATUS


def _get_task_queue():
    from ..main import task_queue
    return task_queue


def _crear_notificacion(
    db: Session,
    tenant_id: int,
    tipo: str,
    titulo: str,
    mensaje: str = "",
    metadata: dict = None,
    user_id: int = None,
):
    """Helper interno: crea una notificación del sistema ETL."""
    try:
        notif = Notification(
            tenant_id=tenant_id,
            user_id=user_id,
            tipo=tipo,
            titulo=titulo,
            mensaje=mensaje,
            meta_data=metadata or {},
            leida=False,
        )
        db.add(notif)
        db.commit()
        print(f"[Ingestion] ✓ Notificación [{tipo}]: {titulo}", flush=True)
    except Exception as e:
        print(f"[Ingestion] Error creando notificación: {e}", flush=True)
        try:
            db.rollback()
        except Exception:
            pass


# ──────────────────────────────────────────────────────────────────────────────
# Upload — Pre-análisis de archivo con idempotencia SHA-256
# ──────────────────────────────────────────────────────────────────────────────

@router.post("/upload", response_model=UploadResponse)
def upload_file(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Recibe un archivo Excel/CSV, calcula su hash SHA-256 para detectar duplicados,
    lo guarda temporalmente y devuelve las hojas disponibles para seleccionar.

    Si el mismo archivo ya fue procesado exitosamente, retorna duplicate=True
    con información del procesamiento anterior para que el usuario decida.
    """
    temp_filename = None
    try:
        # 1. Leer bytes y calcular hash SHA-256 (idempotencia)
        file_bytes = file.file.read()
        file_hash = hashlib.sha256(file_bytes).hexdigest()
        file.file.seek(0)

        # 2. Verificar si este hash ya fue procesado exitosamente para este tenant
        existing = (
            db.query(CargasHistorial)
            .filter(
                CargasHistorial.file_hash == file_hash,
                CargasHistorial.tenant_id == current_user.tenant_id,
                CargasHistorial.estado == "COMPLETADO",
            )
            .order_by(CargasHistorial.fecha_carga.desc())
            .first()
        )

        if existing:
            # Archivo duplicado detectado — el frontend mostrará modal de confirmación
            return UploadResponse(
                message="duplicate",
                tipo_archivo="duplicate",
                sheets=[],
                columns=[],
                temp_filename="",
                duplicate=True,
                duplicate_info={
                    "id_carga_original": existing.id_carga,
                    "fecha_original": str(existing.fecha_carga),
                    "nombre_archivo": existing.nombre_archivo,
                    "registros": existing.registros_extraidos or 0,
                },
                file_hash=file_hash,
            )

        # 3. Guardar temporalmente para análisis de hojas
        os.makedirs("temp", exist_ok=True)
        temp_filename = f"temp/{uuid.uuid4()}_{file.filename}"
        with open(temp_filename, "wb") as buffer:
            buffer.write(file_bytes)

        # 4. Detectar hojas según tipo de archivo
        sheets: List[str] = []
        if file.filename.endswith((".xlsx",)):
            excel_file = pd.ExcelFile(temp_filename, engine="openpyxl")
            sheets = excel_file.sheet_names
        elif file.filename.endswith((".xls",)):
            excel_file = pd.ExcelFile(temp_filename, engine="xlrd")
            sheets = excel_file.sheet_names
        else:
            sheets = ["Hoja1"]

        return UploadResponse(
            message="Archivo pre-analizado correctamente. Seleccione las hojas a procesar.",
            tipo_archivo="Pre-escaneo",
            sheets=sheets,
            columns=[],
            temp_filename=temp_filename,
            duplicate=False,
            file_hash=file_hash,
        )

    except Exception as e:
        if temp_filename and os.path.exists(temp_filename):
            os.remove(temp_filename)
        raise HTTPException(status_code=500, detail=f"Error leyendo archivo: {str(e)}")


def _extract_deterministic_columns(df_preview: pd.DataFrame) -> List[str]:
    """
    Extrae los nombres de columnas de forma instantánea (<5ms) analizando las primeras filas.
    Elimina 'Unnamed', 'nan', vacíos y detecta la fila con mayor cantidad de etiquetas de cabecera válidas.
    """
    if df_preview.empty:
        return []

    # 1. Encontrar la mejor fila candidata a cabecera en las primeras 6 filas
    best_row_idx = 0
    max_score = -1

    for r_idx in range(min(6, len(df_preview))):
        row = df_preview.iloc[r_idx]
        non_empty = [str(v).strip() for v in row.dropna().tolist()]
        valid_headers = [
            v for v in non_empty
            if v and v != "nan" and "Unnamed" not in v and not v.replace(".", "").replace(",", "").replace("-", "").isdigit()
        ]
        score = len(valid_headers)
        if score > max_score:
            max_score = score
            best_row_idx = r_idx

    cols = []
    header_row = df_preview.iloc[best_row_idx].tolist()
    for val in header_row:
        val_str = str(val).strip() if pd.notna(val) else ""
        if val_str and val_str != "nan" and "Unnamed" not in val_str and val_str not in cols:
            cols.append(val_str)

    # Si se extrajeron menos de 2 columnas, recolectar de toda la muestra
    if len(cols) < 2:
        for row in df_preview.values:
            for val in row:
                val_str = str(val).strip() if pd.notna(val) else ""
                if val_str and val_str != "nan" and "Unnamed" not in val_str and val_str not in cols:
                    cols.append(val_str)

    return cols[:60]


@router.post("/preprocess_sheets")
async def preprocess_sheets(req: PreprocessRequest):
    """
    Preprocesa las hojas seleccionadas de forma ultrarrápida (<50ms).
    Devuelve la estructura de columnas de cada hoja para permitir la contextualización inmediata.
    """
    if not os.path.exists(req.temp_filename):
        raise HTTPException(
            status_code=404,
            detail="Archivo temporal no encontrado. Vuelva a subirlo.",
        )

    sheet_columns = {}
    proposed_global_context = ""
    try:
        for sheet in req.sheets:
            try:
                if req.temp_filename.endswith((".xlsx", ".xls")):
                    df_preview = pd.read_excel(
                        req.temp_filename, sheet_name=sheet, nrows=20, header=None
                    )
                else:
                    df_preview = pd.read_csv(req.temp_filename, nrows=20, header=None)
            except Exception:
                df_preview = pd.DataFrame()

            cols = _extract_deterministic_columns(df_preview)
            sheet_columns[sheet] = cols

        return {
            "status": "success",
            "sheet_columns": sheet_columns,
            "proposed_global_context": proposed_global_context,
        }
    except Exception as e:
        raise HTTPException(
            status_code=500, detail=f"Error al preprocesar las hojas: {str(e)}"
        )


# ──────────────────────────────────────────────────────────────────────────────
# Process — Encola el ETL asíncrono con notificación de inicio
# ──────────────────────────────────────────────────────────────────────────────

@router.post("/process_sheets")
async def process_sheets(
    req: ProcessSheetsRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Encola el ETL Next-Gen para procesar el archivo seleccionado.
    El ETL corre en background, detecta el tipo con IA y enruta automáticamente
    a Operaciones, Finanzas, o Módulos Empresariales según corresponda.
    """
    if not os.path.exists(req.temp_filename):
        raise HTTPException(
            status_code=404,
            detail="Archivo temporal no encontrado. Vuelva a subirlo.",
        )

    raw_name = os.path.basename(req.temp_filename)
    clean_nombre_archivo = raw_name
    # Eliminar cualquier UUID generado internamente para que quede solo el nombre del archivo del usuario
    while re.match(r'^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}_', clean_nombre_archivo, flags=re.IGNORECASE):
        clean_nombre_archivo = re.sub(r'^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}_', '', clean_nombre_archivo, flags=re.IGNORECASE)

    # Mover a carpeta persistente (evitar que limpie los temp/)
    storage_dir = "stored_files"
    os.makedirs(storage_dir, exist_ok=True)
    permanent_path = os.path.join(storage_dir, f"{uuid.uuid4()}_{clean_nombre_archivo}")
    shutil.copyfile(req.temp_filename, permanent_path)

    target_tenant_id = get_tenant_context() or current_user.tenant_id or 1

    # Registrar en historial (aparece en Ingestas Recientes con el nombre limpio)
    carga = CargasHistorial(
        nombre_archivo=clean_nombre_archivo,
        estado="EN COLA",
        tenant_id=target_tenant_id,
        file_hash=req.file_hash,
    )
    db.add(carga)
    db.commit()
    db.refresh(carga)

    # Notificación de inicio inmediata
    _crear_notificacion(
        db,
        tenant_id=target_tenant_id,
        tipo="etl_inicio",
        titulo=f"ETL iniciado: {clean_nombre_archivo}",
        mensaje="El Motor ETL está procesando tu archivo. Verás el progreso en Ingestas Recientes.",
        metadata={"id_carga": carga.id_carga, "archivo": clean_nombre_archivo},
        user_id=current_user.id,
    )

    global_ctx = req.global_context or ""
    if req.modulo and f"[{req.modulo}]" not in global_ctx:
        global_ctx = f"[{req.modulo}] {global_ctx}".strip()

    # Encolar en el worker ETL interno (mismo flujo que operativo/finanzas)
    task_queue = _get_task_queue()
    task_queue.put_nowait({
        "temp_filename": permanent_path,
        "sheets": req.sheets,
        "sheet_column_mapping": req.sheet_column_mapping or {},
        "global_context": global_ctx,
        "id_carga": carga.id_carga,
        "tenant_id": target_tenant_id,
        "user_id": current_user.id,
    })

    # Marcar borrador como procesado si corresponde
    if req.draft_id:
        stored_file = db.query(StoredFile).filter(StoredFile.id == req.draft_id).first()
        if stored_file:
            stored_file.estado = "PROCESADO"

    db.commit()

    return {
        "status": "queued",
        "message": f"Archivo '{clean_nombre_archivo}' encolado. El ETL lo procesará en segundo plano.",
        "id_carga": carga.id_carga,
    }


@router.post("/staging/approve-unified/{id}")
def approve_unified(
    id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Aprueba un archivo en Staging Unificado y lo envía al ETL real.
    """
    staging_record = db.query(StagingUnified).filter(
        StagingUnified.id == id,
        StagingUnified.tenant_id == current_user.tenant_id
    ).first()

    if not staging_record:
        raise HTTPException(status_code=404, detail="Registro de staging no encontrado.")

    if staging_record.estado != "PENDIENTE_REVISION":
        raise HTTPException(status_code=400, detail="El registro ya fue procesado o rechazado.")

    # Marcar como aprobado
    staging_record.estado = "APROBADO"

    # Crear registro en CargasHistorial (simulando el flujo viejo para compatibilidad)
    historial = CargasHistorial(
        nombre_archivo=staging_record.nombre_archivo,
        estado="EN COLA",
        tenant_id=current_user.tenant_id,
        # file_hash no lo tenemos fácilmente a mano a menos que lo guardemos en StagingUnified
        # Pero podemos omitirlo o generarlo si abrimos el archivo de nuevo.
    )
    db.add(historial)
    db.commit()
    db.refresh(historial)

    _crear_notificacion(
        db,
        tenant_id=current_user.tenant_id,
        tipo="etl_inicio",
        titulo=f"Procesando (Desde Staging): {staging_record.nombre_archivo}",
        mensaje="El motor ETL ha iniciado el procesamiento del archivo aprobado.",
        metadata={
            "id_carga": historial.id_carga,
            "archivo": staging_record.nombre_archivo,
        },
        user_id=current_user.id,
    )

    # Descubrir las hojas reales del archivo para pasarlas al ETL
    ruta = staging_record.ruta_archivo
    if not os.path.exists(ruta):
        raise HTTPException(status_code=404, detail="Archivo no encontrado en el servidor.")

    try:
        if ruta.endswith('.csv'):
            sheets_to_process = ["Hoja1"]
        else:
            import pandas as _pd
            engine_name = "xlrd" if ruta.endswith('.xls') else "openpyxl"
            excel_file_obj = _pd.ExcelFile(ruta, engine=engine_name)
            sheets_to_process = excel_file_obj.sheet_names
    except Exception:
        sheets_to_process = []

    # Encolar en ETL
    task_queue = _get_task_queue()
    task_queue.put_nowait({
        "temp_filename": staging_record.ruta_archivo,
        "sheets": sheets_to_process,
        "sheet_column_mapping": {},
        "global_context": str(staging_record.schema_propuesto),
        "id_carga": historial.id_carga,
        "tenant_id": current_user.tenant_id,
        "user_id": current_user.id,
    })

    return {
        "status": "success",
        "message": "Archivo aprobado y enviado a procesamiento ETL.",
        "id_carga": historial.id_carga
    }


# ──────────────────────────────────────────────────────────────────────────────
# Control del ETL
# ──────────────────────────────────────────────────────────────────────────────

@router.post("/upload/cancel")
def cancel_upload():
    """Envía señal de cancelación al motor ETL en curso."""
    _set_upload_canceled(True)
    return {"status": "success", "message": "Señal de cancelación enviada al motor ETL."}


@router.get("/upload/status")
def upload_status():
    """Devuelve el estado actual del motor ETL (progreso, fase, etc.)."""
    return _get_upload_status()


# ──────────────────────────────────────────────────────────────────────────────
# Historial de cargas
# ──────────────────────────────────────────────────────────────────────────────

@router.get("/archivos", response_model=List[CargasHistorialResponse])
def get_archivos(
    skip: int = 0,
    limit: int = 20,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Devuelve el historial de archivos cargados por el tenant activo."""
    from .. import crud
    return crud.get_historial(db, current_user.tenant_id, skip=skip, limit=limit)
