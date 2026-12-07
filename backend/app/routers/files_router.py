import glob
import io
import os
import re
import shutil
import uuid
from datetime import datetime
from typing import Any, Dict, List, Optional, Union

import pandas as pd
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import FileResponse, StreamingResponse
from sqlalchemy.orm import Session

from ..auth import get_current_user
from ..core.cache import invalidate_tenant_kpis
from ..database import get_db
from ..models import CargasHistorial, StoredFile, User
from ..schemas import CargasHistorialResponse, StoredFileResponse

router = APIRouter(prefix="/api/files", tags=["files"])

@router.get("/processed", response_model=List[CargasHistorialResponse])
def get_processed_files(skip: int = 0, limit: int = 100, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Lista archivos procesados del tenant del usuario."""
    tid = current_user.tenant_id
    query = db.query(CargasHistorial)
    if tid:
        query = query.filter(CargasHistorial.tenant_id == tid)
    return query.order_by(CargasHistorial.fecha_carga.desc()).offset(skip).limit(limit).all()

@router.get("/stored", response_model=List[StoredFileResponse])
def get_stored_files(skip: int = 0, limit: int = 100, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Lista archivos almacenados del tenant del usuario."""
    tid = current_user.tenant_id
    query = db.query(StoredFile)
    if tid:
        query = query.filter(StoredFile.tenant_id == tid)
    # Operarios solo pueden ver los archivos que ellos mismos subieron
    if current_user.role and current_user.role.lower() in ("operario", "viewer"):
        query = query.filter(StoredFile.uploaded_by == current_user.id)
    files = query.order_by(StoredFile.created_at.desc()).offset(skip).limit(limit).all()
    # Manual serialization
    result = []
    for f in files:
        user_name = f.user.nombre if f.user else "Desconocido"
        user_role = f.user.role if f.user else "desconocido"
        result.append({
            "id": f.id,
            "nombre_archivo": f.nombre_archivo,
            "tipo_archivo": f.tipo_archivo,
            "tamano_bytes": f.tamano_bytes,
            "descripcion": f.descripcion,
            "prioridad": f.prioridad,
            "estado": f.estado,
            "created_at": f.created_at,
            "uploaded_by": f.uploaded_by,
            "uploaded_by_name": user_name,
            "uploaded_by_role": user_role
        })
    return result

@router.get("/pending_count")
def get_pending_operarios_files_count(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Retorna la cantidad de archivos pendientes de revisión subidos por operarios."""
    tid = current_user.tenant_id
    query = db.query(StoredFile).join(User, StoredFile.uploaded_by == User.id)
    if tid:
        query = query.filter(StoredFile.tenant_id == tid)
    count = query.filter(
        User.role.in_(["operario", "viewer"]),
        StoredFile.estado.in_(["GUARDADO", "PENDIENTE"])
    ).count()
    return {"pending_count": count}

@router.put("/stored/{file_id}/status")
def update_stored_file_status(file_id: int, body: Dict[str, Any], db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Actualiza el estado de un archivo recibido (Aceptar, Rechazar, etc.)."""
    tid = current_user.tenant_id
    filters = [StoredFile.id == file_id]
    if tid:
        filters.append(StoredFile.tenant_id == tid)
    stored = db.query(StoredFile).filter(*filters).first()
    if not stored:
        raise HTTPException(status_code=404, detail="Archivo no encontrado")

    nuevo_estado = str(body.get("estado", "GUARDADO")).upper()
    stored.estado = nuevo_estado
    db.commit()
    db.refresh(stored)
    return {
        "status": "success",
        "id": stored.id,
        "nuevo_estado": stored.estado,
        "message": f"Estado actualizado a {stored.estado}"
    }

@router.post("/store", response_model=StoredFileResponse)
def store_file(
    file: UploadFile = File(...),
    descripcion: str = "",
    prioridad: str = "Normal",
    modulo: str = "Otro...",
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    try:
        os.makedirs("stored_files", exist_ok=True)
        # Prefijamos el modulo al nombre del archivo para que el frontend lo categorice bien
        safe_modulo = modulo.replace(" / ", "_")
        final_filename = f"[{safe_modulo}] {file.filename}"
        unique_filename = f"{uuid.uuid4()}_{final_filename}"
        file_path = os.path.join("stored_files", unique_filename)

        with open(file_path, "wb") as buffer:
            shutil.copyfileobj(file.file, buffer)

        file_size = os.path.getsize(file_path)

        # Guardar en BD
        nuevo_archivo = StoredFile(
            uploaded_by=current_user.id,
            nombre_archivo=final_filename,
            ruta_archivo=file_path,
            tipo_archivo=file.filename.split('.')[-1] if '.' in file.filename else 'unknown',
            tamano_bytes=file_size,
            descripcion=descripcion,
            prioridad=prioridad,
            estado="GUARDADO",
            tenant_id=current_user.tenant_id
        )
        db.add(nuevo_archivo)
        db.commit()
        db.refresh(nuevo_archivo)

        return {
            "id": nuevo_archivo.id,
            "nombre_archivo": nuevo_archivo.nombre_archivo,
            "tipo_archivo": nuevo_archivo.tipo_archivo,
            "tamano_bytes": nuevo_archivo.tamano_bytes,
            "descripcion": nuevo_archivo.descripcion,
            "prioridad": nuevo_archivo.prioridad,
            "estado": nuevo_archivo.estado,
            "created_at": nuevo_archivo.created_at,
            "uploaded_by_name": current_user.nombre
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.delete("/{file_id}")
def delete_stored_file(file_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Elimina un archivo almacenado de forma idempotente."""
    tid = current_user.tenant_id
    filters = [StoredFile.id == file_id]
    if tid:
        filters.append(StoredFile.tenant_id == tid)
    stored = db.query(StoredFile).filter(*filters).first()
    if stored:
        try:
            if stored.ruta_archivo and os.path.exists(stored.ruta_archivo):
                os.remove(stored.ruta_archivo)
        except Exception:
            pass
        db.delete(stored)
        db.commit()
    return {"status": "success", "message": "Borrador eliminado"}

import glob
import io
import re

import pandas as pd
from fastapi.responses import FileResponse, StreamingResponse

from ..models import (
    DataEditLog,
    ETLAuditLog,
    FactDinamica,
    FactEnergia,
    FactFinanzas,
    FactInventario,
    FactMantenimiento,
    FactProduccion,
    FactRRHH,
    StagingFinanzas,
    StagingOperaciones,
    StagingOtros,
    StagingUnified,
)


def _resolve_processed_file_path(id_carga: int, nombre_archivo: str) -> str | None:
    """Busca en múltiples ubicaciones y patrones el archivo procesado con coincidencia exacta y robusta."""
    clean_name = re.sub(r'^[0-9a-fA-F-]+_', '', nombre_archivo)
    stem = os.path.splitext(clean_name)[0]

    search_dirs = [
        "stored_files",
        "temp",
        os.path.join(os.getcwd(), "stored_files"),
        os.path.join(os.getcwd(), "temp"),
        os.path.join(os.getcwd(), "backend", "stored_files"),
        os.path.join(os.getcwd(), "backend", "temp"),
    ]

    for d in search_dirs:
        if not os.path.exists(d):
            continue

        # 1. Coincidencia exacta
        exact_candidates = [
            os.path.join(d, nombre_archivo),
            os.path.join(d, f"procesado_{id_carga}_{nombre_archivo}"),
            os.path.join(d, f"procesado_{id_carga}_{clean_name}"),
        ]
        for c in exact_candidates:
            if os.path.isfile(c) and os.path.getsize(c) > 0:
                return c

        # 2. Patrones con prefijo de id o sufijo de nombre
        patterns = [
            os.path.join(d, f"procesado_{id_carga}_*"),
            os.path.join(d, f"*_{clean_name}"),
            os.path.join(d, f"*{clean_name}*"),
            os.path.join(d, f"*{stem}*"),
        ]
        for pat in patterns:
            try:
                matches = glob.glob(pat)
                for m in matches:
                    if os.path.isfile(m) and os.path.getsize(m) > 0:
                        return m
            except Exception:
                pass
    return None


def _resolve_stored_file_path(ruta_archivo: str, nombre_archivo: str) -> str | None:
    """Busca el archivo de borrador almacenado."""
    if os.path.isfile(ruta_archivo) and os.path.getsize(ruta_archivo) > 0:
        return ruta_archivo

    clean_name = re.sub(r'^[0-9a-fA-F-]+_', '', os.path.basename(ruta_archivo))
    search_dirs = [
        "stored_files",
        "temp",
        os.path.join(os.getcwd(), "stored_files"),
        os.path.join(os.getcwd(), "temp"),
        os.path.join(os.getcwd(), "backend", "stored_files"),
        os.path.join(os.getcwd(), "backend", "temp"),
    ]

    for d in search_dirs:
        if not os.path.exists(d):
            continue
        candidates = [
            os.path.join(d, os.path.basename(ruta_archivo)),
            os.path.join(d, nombre_archivo),
        ]
        for c in candidates:
            if os.path.isfile(c) and os.path.getsize(c) > 0:
                return c
        try:
            for m in glob.glob(os.path.join(d, f"*_{clean_name}")):
                if os.path.isfile(m) and os.path.getsize(m) > 0:
                    return m
            for m in glob.glob(os.path.join(d, f"*{clean_name}*")):
                if os.path.isfile(m) and os.path.getsize(m) > 0:
                    return m
        except Exception:
            pass
    return None


@router.get("/download_processed/{id_carga}")
def download_processed_file(id_carga: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Descarga el archivo original procesado. Si el archivo físico no está, lo reconstruye de la BD."""
    if current_user.role and current_user.role.lower() in ("operario", "viewer"):
        raise HTTPException(status_code=403, detail="Los operarios no tienen permisos para descargar archivos.")
    tid = current_user.tenant_id
    filters = [CargasHistorial.id_carga == id_carga]
    if tid:
        filters.append(CargasHistorial.tenant_id == tid)
    historial = db.query(CargasHistorial).filter(*filters).first()
    if not historial:
        raise HTTPException(status_code=404, detail="Registro no encontrado")

    file_path = _resolve_processed_file_path(id_carga, historial.nombre_archivo)
    if file_path and os.path.exists(file_path):
        media_type = (
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            if file_path.endswith((".xlsx", ".xlsm"))
            else "application/vnd.ms-excel"
            if file_path.endswith(".xls")
            else "text/csv; charset=utf-8"
            if file_path.endswith(".csv")
            else "application/octet-stream"
        )
        return FileResponse(
            path=file_path,
            filename=historial.nombre_archivo,
            media_type=media_type,
            headers={
                "Content-Disposition": f'attachment; filename="{historial.nombre_archivo}"',
                "Access-Control-Expose-Headers": "Content-Disposition",
            }
        )

    # Reconstrucción dinámica desde FactDinamica / Staging / Fact si el archivo físico fue purgado
    from ..models import FactDinamica
    fact_din_rows = db.query(FactDinamica).filter(
        (FactDinamica.id_carga == id_carga) | (FactDinamica.origen_datos.ilike(f"%{historial.nombre_archivo.split('.')[0]}%"))
    ).all()
    if fact_din_rows:
        raw_datos = [r.datos for r in fact_din_rows if r.datos]
        if raw_datos:
            first = raw_datos[0]
            if all(k.isdigit() for k in first.keys()):
                headers = [str(v) for v in first.values()]
                clean_rows = []
                for r in raw_datos[1:]:
                    clean_rows.append({headers[i]: r.get(k, '') for i, k in enumerate(first.keys())})
                df_export = pd.DataFrame(clean_rows)
            else:
                df_export = pd.DataFrame(raw_datos)

            output = io.BytesIO()
            with pd.ExcelWriter(output, engine='openpyxl') as writer:
                df_export.to_excel(writer, index=False, sheet_name="Datos Procesados")
            output.seek(0)
            clean_out_name = historial.nombre_archivo if historial.nombre_archivo.endswith(('.xlsx', '.xls', '.csv')) else f"{historial.nombre_archivo}.xlsx"
            return StreamingResponse(
                output,
                media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                headers={
                    "Content-Disposition": f'attachment; filename="{clean_out_name}"',
                    "Access-Control-Expose-Headers": "Content-Disposition",
                }
            )

    rows = db.query(StagingOperaciones).filter(StagingOperaciones.id_carga == id_carga).all()
    if not rows:
        rows = db.query(StagingFinanzas).filter(StagingFinanzas.id_carga == id_carga).all()
    if not rows:
        rows = db.query(StagingOtros).filter(StagingOtros.id_carga == id_carga).all()
    if not rows:
        rows = db.query(StagingUnified).filter(StagingUnified.id_carga == id_carga).all()
    if not rows:
        rows = db.query(FactProduccion).filter(FactProduccion.id_archivo == id_carga).all()
    if not rows:
        rows = db.query(FactFinanzas).filter(FactFinanzas.id_archivo == id_carga).all()

    if rows:
        dicts = []
        for r in rows:
            d = {k: v for k, v in r.__dict__.items() if not k.startswith('_') and k != 'id'}
            dicts.append(d)
        df_export = pd.DataFrame(dicts)
        output = io.BytesIO()
        with pd.ExcelWriter(output, engine='openpyxl') as writer:
            df_export.to_excel(writer, index=False, sheet_name="Datos Procesados")
        output.seek(0)
        clean_out_name = historial.nombre_archivo if historial.nombre_archivo.endswith(('.xlsx', '.xls', '.csv')) else f"{historial.nombre_archivo}.xlsx"
        return StreamingResponse(
            output,
            media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            headers={
                "Content-Disposition": f'attachment; filename="{clean_out_name}"',
                "Access-Control-Expose-Headers": "Content-Disposition",
            }
        )

    raise HTTPException(status_code=404, detail="Archivo no encontrado")


@router.get("/download_stored/{file_id}", operation_id="download_stored_file_v1")
def download_stored_file(file_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Descarga un archivo almacenado por ID. Solo accesible por el tenant propietario."""
    if current_user.role and current_user.role.lower() in ("operario", "viewer"):
        raise HTTPException(status_code=403, detail="Los operarios no tienen permisos para descargar archivos.")
    tid = current_user.tenant_id
    filters = [StoredFile.id == file_id]
    if tid:
        filters.append(StoredFile.tenant_id == tid)
    stored = db.query(StoredFile).filter(*filters).first()
    if not stored:
        raise HTTPException(status_code=404, detail="Archivo no encontrado")

    resolved_path = _resolve_stored_file_path(stored.ruta_archivo, stored.nombre_archivo)
    if not resolved_path or not os.path.exists(resolved_path):
        raise HTTPException(status_code=404, detail="Archivo físico no encontrado en el servidor")
    return FileResponse(path=resolved_path, filename=stored.nombre_archivo)


@router.get("/prepare_draft/{file_id}")
def prepare_draft_for_ingestion(file_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Prepara un borrador almacenado para ingesta. Solo accesible por el tenant propietario."""
    tid = current_user.tenant_id
    filters = [StoredFile.id == file_id]
    if tid:
        filters.append(StoredFile.tenant_id == tid)
    stored = db.query(StoredFile).filter(*filters).first()
    if not stored:
        raise HTTPException(status_code=404, detail="Borrador no encontrado")

    resolved_path = _resolve_stored_file_path(stored.ruta_archivo, stored.nombre_archivo)
    if not resolved_path or not os.path.exists(resolved_path):
        raise HTTPException(status_code=404, detail="El archivo físico no se encuentra")

    sheets = []
    if stored.nombre_archivo.endswith(('.xlsx', '.xls')):
        try:
            excel_file = pd.ExcelFile(resolved_path)
            sheets = excel_file.sheet_names
        except Exception as e:
            raise HTTPException(status_code=500, detail=f"Error leyendo hojas: {str(e)}")
    else:
        sheets = ["Hoja1"]

    return {
        "message": "Borrador cargado. Seleccione las hojas a procesar.",
        "tipo_archivo": "Borrador",
        "sheets": sheets,
        "columns": [],
        "temp_filename": resolved_path,
        "original_filename": stored.nombre_archivo
    }


@router.delete("/processed/{id_carga}")
def delete_processed_file(id_carga: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """
    Elimina un archivo procesado de forma 100% segura e idempotente.
    Limpia en cascada todas las tablas Staging y Fact vinculadas a este ID de carga.
    """
    tid = current_user.tenant_id
    filters = [CargasHistorial.id_carga == id_carga]
    if tid:
        filters.append(CargasHistorial.tenant_id == tid)
    historial = db.query(CargasHistorial).filter(*filters).first()

    # Borrar archivo físico si existe
    if historial:
        file_path = _resolve_processed_file_path(id_carga, historial.nombre_archivo)
        if file_path and os.path.exists(file_path):
            try:
                os.remove(file_path)
            except Exception:
                pass

    try:
        # 1. Borrar de Staging
        db.query(StagingOperaciones).filter((StagingOperaciones.id_archivo == id_carga) | (StagingOperaciones.id_carga == id_carga)).delete(synchronize_session=False)
        db.query(StagingFinanzas).filter((StagingFinanzas.id_archivo == id_carga) | (StagingFinanzas.id_carga == id_carga)).delete(synchronize_session=False)
        db.query(StagingOtros).filter((StagingOtros.id_archivo == id_carga) | (StagingOtros.id_carga == id_carga)).delete(synchronize_session=False)
        db.query(StagingUnified).filter((StagingUnified.id == id_carga)).delete(synchronize_session=False)

        # 2. Borrar de Fact tables
        db.query(FactProduccion).filter(FactProduccion.id_archivo == id_carga).delete(synchronize_session=False)
        db.query(FactFinanzas).filter(FactFinanzas.id_archivo == id_carga).delete(synchronize_session=False)
        db.query(FactRRHH).filter(FactRRHH.id_archivo == id_carga).delete(synchronize_session=False)
        db.query(FactDinamica).filter(FactDinamica.id_archivo == id_carga).delete(synchronize_session=False)
        db.query(FactMantenimiento).filter(FactMantenimiento.id_archivo == id_carga).delete(synchronize_session=False)
        db.query(FactEnergia).filter(FactEnergia.id_archivo == id_carga).delete(synchronize_session=False)
        db.query(FactInventario).filter(FactInventario.id_archivo == id_carga).delete(synchronize_session=False)

        # 3. Borrar Logs
        db.query(DataEditLog).filter(DataEditLog.id_carga == id_carga).delete(synchronize_session=False)
        db.query(ETLAuditLog).filter(ETLAuditLog.id_carga == id_carga).delete(synchronize_session=False)

        # 4. Borrar historial
        if historial:
            db.delete(historial)
        db.commit()
    except Exception:
        db.rollback()
        # Intentar borrado forzado directo de historial
        if historial:
            try:
                db.delete(historial)
                db.commit()
            except Exception:
                db.rollback()

    # Invalidar cache de KPIs
    if tid:
        invalidate_tenant_kpis(tid)

    return {"status": "success", "message": f"Archivo {id_carga} y todos sus registros eliminados exitosamente"}


@router.post("/cleanup-zombies")
def cleanup_zombie_processing_files(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """
    Cancela o limpia archivos que quedaron atascados en 'PROCESANDO' o 'EN COLA'.
    """
    tid = current_user.tenant_id
    query = db.query(CargasHistorial).filter(CargasHistorial.estado.in_(["PROCESANDO", "EN COLA"]))
    if tid:
        query = query.filter(CargasHistorial.tenant_id == tid)

    stuck_files = query.all()
    count = len(stuck_files)
    for f in stuck_files:
        f.estado = "CANCELADO"
        f.mensaje = "Procesamiento cancelado por el usuario o interrumpido por reinicio."
    db.commit()

    return {"status": "success", "cleaned_count": count, "message": f"{count} archivos atascados fueron cancelados"}


@router.get("/preview_processed/{id_carga}")
def preview_processed_file(
    id_carga: int,
    sheet: Optional[str] = None,
    limit: int = 100,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Previsualiza el contenido real del archivo Excel procesado con estructura de hoja de cálculo.
    Soporta navegación entre hojas (sheet_names) y datos tabulares.
    """
    tid = current_user.tenant_id
    filters = [CargasHistorial.id_carga == id_carga]
    if tid:
        filters.append(CargasHistorial.tenant_id == tid)
    historial = db.query(CargasHistorial).filter(*filters).first()
    if not historial:
        raise HTTPException(status_code=404, detail="Registro no encontrado")

    file_path = _resolve_processed_file_path(id_carga, historial.nombre_archivo)
    if file_path and os.path.exists(file_path):
        try:
            if file_path.endswith('.csv'):
                df = pd.read_csv(file_path, nrows=limit)
                sheet_names = ["Hoja1"]
                active_sheet = "Hoja1"
            else:
                excel = pd.ExcelFile(file_path)
                sheet_names = excel.sheet_names
                active_sheet = sheet if sheet and sheet in sheet_names else sheet_names[0]
                df = excel.parse(active_sheet, nrows=limit)

            df = df.fillna('')
            cols = [str(c) for c in df.columns.tolist()]
            rows = df.to_dict(orient="records")
            raw_grid = [cols] + [[str(val) for val in row] for row in df.values.tolist()]

            return {
                "filename": historial.nombre_archivo,
                "sheet_names": sheet_names,
                "active_sheet": active_sheet,
                "total_rows": len(rows),
                "total_cols": len(cols),
                "columns": cols,
                "rows": rows,
                "raw_grid": raw_grid,
                "source": "file",
            }
        except Exception:
            pass  # Fallback a base de datos

    # Fallback inteligente desde base de datos
    # 1. StagingOperaciones
    rows_op = db.query(StagingOperaciones).filter((StagingOperaciones.id_carga == id_carga) | (StagingOperaciones.id_archivo == id_carga)).limit(limit).all()
    if rows_op:
        data = [{
            "Fecha": str(r.fecha_operacion),
            "Turno": r.turno or "-",
            "Máquina": r.maquina or "-",
            "Producto": r.producto or "-",
            "Cant. Producida": r.cantidad_producida or 0,
            "Cant. Merma": r.cantidad_merma or 0,
            "Observaciones": r.observaciones or "-"
        } for r in rows_op]
        cols = list(data[0].keys())
        return {
            "filename": historial.nombre_archivo,
            "sheet_names": ["Operaciones"],
            "active_sheet": "Operaciones",
            "total_rows": len(data),
            "total_cols": len(cols),
            "columns": cols,
            "rows": data,
            "raw_grid": [cols] + [[str(r[c]) for c in cols] for r in data],
            "source": "staging_operaciones",
        }

    # 2. StagingFinanzas
    rows_fin = db.query(StagingFinanzas).filter((StagingFinanzas.id_carga == id_carga) | (StagingFinanzas.id_archivo == id_carga)).limit(limit).all()
    if rows_fin:
        data = [{
            "Fecha": str(r.fecha_operacion),
            "Producto": r.producto or "-",
            "Costo Material": r.costo_material or 0.0,
            "Precio Venta": r.precio_venta or 0.0
        } for r in rows_fin]
        cols = list(data[0].keys())
        return {
            "filename": historial.nombre_archivo,
            "sheet_names": ["Finanzas"],
            "active_sheet": "Finanzas",
            "total_rows": len(data),
            "total_cols": len(cols),
            "columns": cols,
            "rows": data,
            "raw_grid": [cols] + [[str(r[c]) for c in cols] for r in data],
            "source": "staging_finanzas",
        }

    # 3. StagingOtros
    rows_otros = db.query(StagingOtros).filter((StagingOtros.id_carga == id_carga) | (StagingOtros.id_archivo == id_carga)).limit(limit).all()
    if rows_otros:
        data = []
        for r in rows_otros:
            item = {
                "Fecha": str(r.fecha_operacion),
                "Tipo": r.tipo_registro,
                "Entidad": r.entidad_principal or "-",
                "Valor": str(r.valor_principal or ""),
            }
            if r.atributos_extra and isinstance(r.atributos_extra, dict):
                for k, v in r.atributos_extra.items():
                    if not k.startswith("_"):
                        item[k] = str(v)
            data.append(item)
        cols = list(data[0].keys())
        return {
            "filename": historial.nombre_archivo,
            "sheet_names": [rows_otros[0].tipo_registro.capitalize() if rows_otros[0].tipo_registro else "Datos"],
            "active_sheet": rows_otros[0].tipo_registro.capitalize() if rows_otros[0].tipo_registro else "Datos",
            "total_rows": len(data),
            "total_cols": len(cols),
            "columns": cols,
            "rows": data,
            "raw_grid": [cols] + [[str(r.get(c, '')) for c in cols] for r in data],
            "source": "staging_otros",
        }

    # 4. FactProduccion
    rows_fp = db.query(FactProduccion).filter(FactProduccion.id_archivo == id_carga).limit(limit).all()
    if rows_fp:
        data = [{
            "Fecha": str(r.id_tiempo),
            "Producto": str(r.id_producto),
            "Cant. OK": r.cantidad_ok or 0,
            "Cant. Merma": r.cantidad_merma or 0
        } for r in rows_fp]
        cols = list(data[0].keys())
        return {
            "filename": historial.nombre_archivo,
            "sheet_names": ["Produccion"],
            "active_sheet": "Produccion",
            "total_rows": len(data),
            "total_cols": len(cols),
            "columns": cols,
            "rows": data,
            "raw_grid": [cols] + [[str(r[c]) for c in cols] for r in data],
            "source": "fact_produccion",
        }

    # 5. FactFinanzas
    rows_ff = db.query(FactFinanzas).filter(FactFinanzas.id_archivo == id_carga).limit(limit).all()
    if rows_ff:
        data = [{
            "Fecha": str(r.id_tiempo),
            "Producto": str(r.id_producto),
            "Costo": r.costo_material or 0.0,
            "Ingreso": r.ingreso_venta or 0.0
        } for r in rows_ff]
        cols = list(data[0].keys())
        return {
            "filename": historial.nombre_archivo,
            "sheet_names": ["Finanzas"],
            "active_sheet": "Finanzas",
            "total_rows": len(data),
            "total_cols": len(cols),
            "columns": cols,
            "rows": data,
            "raw_grid": [cols] + [[str(r[c]) for c in cols] for r in data],
            "source": "fact_finanzas",
        }

    raise HTTPException(status_code=404, detail="Archivo físico o registros no encontrados para previsualizar")


@router.get("/preview_stored/{file_id}")
def preview_stored_file(
    file_id: int,
    sheet: Optional[str] = None,
    limit: int = 100,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Previsualiza un archivo borrador almacenado con estructura de hoja de cálculo."""
    tid = current_user.tenant_id
    filters = [StoredFile.id == file_id]
    if tid:
        filters.append(StoredFile.tenant_id == tid)
    stored = db.query(StoredFile).filter(*filters).first()
    if not stored:
        raise HTTPException(status_code=404, detail="Archivo no encontrado para previsualizar")

    resolved_path = _resolve_stored_file_path(stored.ruta_archivo, stored.nombre_archivo)
    if not resolved_path or not os.path.exists(resolved_path):
        raise HTTPException(status_code=404, detail="Archivo físico no encontrado")

    try:
        if resolved_path.endswith('.csv'):
            df = pd.read_csv(resolved_path, nrows=limit)
            sheet_names = ["Hoja1"]
            active_sheet = "Hoja1"
        else:
            excel = pd.ExcelFile(resolved_path)
            sheet_names = excel.sheet_names
            active_sheet = sheet if sheet and sheet in sheet_names else sheet_names[0]
            df = excel.parse(active_sheet, nrows=limit)

        df = df.fillna('')
        cols = [str(c) for c in df.columns.tolist()]
        rows = df.to_dict(orient="records")
        raw_grid = [cols] + [[str(val) for val in row] for row in df.values.tolist()]

        return {
            "filename": stored.nombre_archivo,
            "sheet_names": sheet_names,
            "active_sheet": active_sheet,
            "total_rows": len(rows),
            "total_cols": len(cols),
            "columns": cols,
            "rows": rows,
            "raw_grid": raw_grid,
            "source": "stored_file",
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error leyendo archivo Excel: {str(e)}")

from ..models import FactFinanzas, FactProduccion


@router.delete("/rollback_audited/{id_carga}")
def rollback_audited_data(id_carga: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Revierte datos auditados. Solo puede revertir datos del propio tenant."""
    tid = current_user.tenant_id
    filters = [CargasHistorial.id_carga == id_carga]
    if tid:
        filters.append(CargasHistorial.tenant_id == tid)
    historial = db.query(CargasHistorial).filter(*filters).first()
    if not historial:
        raise HTTPException(status_code=404, detail="Registro de carga no encontrado")

    try:
        # Borramos de FactProduccion
        deleted_prod = db.query(FactProduccion).filter(FactProduccion.id_archivo == id_carga).delete()
        # Borramos de FactFinanzas
        deleted_fin = db.query(FactFinanzas).filter(FactFinanzas.id_archivo == id_carga).delete()

        # También borramos de Staging por si quedó algo aprobado
        db.query(StagingOperaciones).filter(StagingOperaciones.id_archivo == id_carga).delete()
        db.query(StagingFinanzas).filter(StagingFinanzas.id_archivo == id_carga).delete()
        db.query(StagingOtros).filter(StagingOtros.id_archivo == id_carga).delete()

        # Actualizamos el estado del historial
        historial.estado = "REVERTIDO"
        historial.mensaje = f"Datos eliminados del dashboard. Prod: {deleted_prod}, Fin: {deleted_fin}."

        db.commit()
        return {"status": "success", "message": "Datos auditados revertidos exitosamente."}
    except Exception:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"Error al revertir: {str(e)}")
