import csv
import io
from datetime import date, datetime
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from sqlalchemy import func
from sqlalchemy.orm import Session

from ..auth import get_current_user
from ..database import get_db, get_tenant_context
from ..models import (
    CargasHistorial,
    DataEditLog,
    DimMaquina,
    DimProducto,
    DimTiempo,
    FactFinanzas,
    FactProduccion,
    StagingFinanzas,
    StagingOperaciones,
    StagingOtros,
    User,
)

router = APIRouter(prefix="/api/data", tags=["data"])

@router.get("/products")
def get_products(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Lista productos del tenant del usuario."""
    tid = current_user.tenant_id
    q = db.query(DimProducto.nombre_producto).distinct()
    if tid and hasattr(DimProducto, 'tenant_id'):
        q = q.filter(DimProducto.tenant_id == tid)
    return [p[0] for p in q.all() if p[0]]

# Whitelist de tablas permitidas para prevenir inyeccion SQL
TABLE_MAP = {
    "fact_produccion": FactProduccion,
    "fact_finanzas": FactFinanzas,
    "staging_operaciones": StagingOperaciones,
    "staging_finanzas": StagingFinanzas,
    "staging_otros": StagingOtros,
}

# Mapeo de campos PK por tabla
PK_MAP = {
    "fact_produccion": "id_produccion",
    "fact_finanzas": "id_finanzas",
    "staging_operaciones": "id_carga",
    "staging_finanzas": "id_carga",
    "staging_otros": "id_carga",
}

def _get_model(tabla: str):
    model = TABLE_MAP.get(tabla)
    if not model:
        raise HTTPException(status_code=400, detail=f"Tabla '{tabla}' no valida. Opciones: {list(TABLE_MAP.keys())}")
    return model

def _get_pk_col(tabla: str, model):
    pk_name = PK_MAP.get(tabla)
    return getattr(model, pk_name)

def _row_to_dict(row) -> dict:
    """Convierte una fila SQLAlchemy a dict, excluyendo relaciones."""
    d = {}

    # Inyectar 'fecha_operacion' al principio para que el frontend la muestre primero
    if hasattr(row, 'tiempo') and row.tiempo is not None:
        d['fecha_operacion'] = str(row.tiempo.fecha)
    elif hasattr(row, 'fecha_operacion') and getattr(row, 'fecha_operacion') is not None:
        d['fecha_operacion'] = str(getattr(row, 'fecha_operacion'))

    # Inyectar nombre del archivo de origen si está disponible
    if hasattr(row, 'id_archivo') and row.id_archivo is not None:
        d['__archivo_origen_id'] = row.id_archivo

    for col in row.__table__.columns:
        if col.name == 'fecha_operacion':
            continue
        val = getattr(row, col.name)
        if isinstance(val, date):
            d[col.name] = str(val)
        else:
            d[col.name] = val
    return d


@router.get("/edit-history")
def get_edit_history(
    tabla: str,
    registro_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Obtiene el historial de modificaciones de un registro. Solo del propio tenant."""
    tid = current_user.tenant_id
    q = db.query(DataEditLog).filter(
        DataEditLog.tabla == tabla,
        DataEditLog.registro_id == registro_id
    )
    if tid and hasattr(DataEditLog, 'tenant_id'):
        q = q.filter(DataEditLog.tenant_id == tid)
    logs = q.order_by(DataEditLog.editado_en.desc()).all()

    result = []
    for log in logs:
        editor_name = "Sistema"
        if log.editor:
            editor_name = log.editor.nombre if log.editor.nombre else log.editor.email

        result.append({
            "id": log.id,
            "campo": log.campo,
            "valor_anterior": log.valor_anterior,
            "valor_nuevo": log.valor_nuevo,
            "editado_por": editor_name,
            "editado_en": log.editado_en.isoformat() if log.editado_en else None,
            "motivo": log.motivo
        })
    return {"status": "success", "historial": result}

@router.delete("/edit-history/{log_id}")
def delete_edit_history(
    log_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Elimina un registro del historial de modificaciones. Solo del propio tenant."""
    tid = current_user.tenant_id
    q = db.query(DataEditLog).filter(DataEditLog.id == log_id)
    if tid and hasattr(DataEditLog, 'tenant_id'):
        q = q.filter(DataEditLog.tenant_id == tid)
    log = q.first()
    if not log:
        raise HTTPException(status_code=404, detail="Log de modificación no encontrado")

    db.delete(log)
    db.commit()
    return {"status": "success", "message": "Log eliminado"}



@router.get("/browse")
def browse_data(
    tabla: str = Query(..., description="Nombre de la tabla"),
    skip: int = 0,
    limit: int = 50,
    fecha_desde: Optional[str] = None,
    fecha_hasta: Optional[str] = None,
    search: Optional[str] = None,
    search_col: Optional[str] = 'all',
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Lista registros de una tabla con filtros opcionales de fecha."""
    model = _get_model(tabla)
    query = db.query(model)

    if hasattr(model, 'tiempo'):
        from sqlalchemy.orm import joinedload
        query = query.options(joinedload(model.tiempo))

    # Identificar columna de fecha y hacer JOIN si es necesario
    fecha_col = None
    if hasattr(model, 'fecha_operacion'):
        fecha_col = model.fecha_operacion
    elif hasattr(model, 'id_tiempo'):
        # Para fact tables, hacemos join con DimTiempo
        # Nota: el join ya no interfiere porque sqlalchemy lo maneja bien si se llama una sola vez
        query = query.join(DimTiempo, model.id_tiempo == DimTiempo.id_tiempo)
        fecha_col = DimTiempo.fecha

    # Filtrar por fecha si se especificaron rangos
    if fecha_desde or fecha_hasta:
        if fecha_col is not None:
            if fecha_desde:
                query = query.filter(fecha_col >= fecha_desde)
            if fecha_hasta:
                query = query.filter(fecha_col <= fecha_hasta + " 23:59:59")

    # Ordenar por fecha (más antiguos primero) si existe, sino por PK
    if fecha_col is not None:
        query = query.order_by(fecha_col.asc())
    else:
        pk_col = _get_pk_col(tabla, model)
        query = query.order_by(pk_col.asc())

    # Filtrar por búsqueda de texto
    if search:
        from sqlalchemy import String, cast, or_
        search_term = f"%{search}%"

        if search_col and search_col != 'all' and hasattr(model, search_col):
            col = getattr(model, search_col)
            query = query.filter(cast(col, String).ilike(search_term))
        else:
            # Buscar en todas las columnas
            conditions = []
            for col_name in model.__table__.columns.keys():
                col = getattr(model, col_name)
                conditions.append(cast(col, String).ilike(search_term))
            if conditions:
                query = query.filter(or_(*conditions))

    total = query.count()
    rows = query.offset(skip).limit(limit).all()

    # Obtener historial de ediciones
    pk_col_name = PK_MAP.get(tabla)
    modified_ids = set()
    if pk_col_name:
        row_ids = [getattr(r, pk_col_name) for r in rows if hasattr(r, pk_col_name)]
        if row_ids:
            mod_logs = db.query(DataEditLog.registro_id).filter(
                DataEditLog.tabla == tabla,
                DataEditLog.registro_id.in_(row_ids)
            ).all()
            modified_ids = {log[0] for log in mod_logs}

    data_result = []
    for r in rows:
        d = _row_to_dict(r)
        if pk_col_name and hasattr(r, pk_col_name):
            pk_val = getattr(r, pk_col_name)
            d["__has_edits"] = pk_val in modified_ids
        data_result.append(d)

    return {
        "tabla": tabla,
        "total": total,
        "skip": skip,
        "limit": limit,
        "registros": data_result
    }


class UpdateRecordRequest(BaseModel):
    updates: dict
    motivo: Optional[str] = None


@router.put("/{tabla}/{record_id}")
def update_record(
    tabla: str,
    record_id: int,
    req: UpdateRecordRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Editar un registro individual. Loguea cambios en DataEditLog para trazabilidad."""
    model = _get_model(tabla)
    pk_col = _get_pk_col(tabla, model)

    record = db.query(model).filter(pk_col == record_id).first()
    if not record:
        raise HTTPException(status_code=404, detail="Registro no encontrado")

    # Solo actualizar columnas que existen en el modelo
    valid_columns = {col.name for col in model.__table__.columns}
    pk_name = PK_MAP.get(tabla)

    tenant_id = get_tenant_context() or current_user.tenant_id
    logs = []

    for key, value in req.updates.items():
        if key == pk_name:
            continue  # No permitir cambiar la PK
        if key in valid_columns:
            valor_anterior = getattr(record, key, None)
            setattr(record, key, value)
            # Registrar el cambio solo si el valor difiere
            if str(valor_anterior) != str(value):
                logs.append(DataEditLog(
                    tabla=tabla,
                    registro_id=record_id,
                    campo=key,
                    valor_anterior=str(valor_anterior) if valor_anterior is not None else None,
                    valor_nuevo=str(value) if value is not None else None,
                    editado_por=current_user.id,
                    editado_en=datetime.utcnow(),
                    motivo=req.motivo,
                    tenant_id=tenant_id
                ))

    if logs:
        db.add_all(logs)

    db.commit()
    db.refresh(record)
    return {"status": "success", "registro": _row_to_dict(record), "cambios_registrados": len(logs)}


@router.delete("/{tabla}/{record_id}")
def delete_record(
    tabla: str,
    record_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Eliminar un registro individual."""
    model = _get_model(tabla)
    pk_col = _get_pk_col(tabla, model)

    record = db.query(model).filter(pk_col == record_id).first()
    if not record:
        raise HTTPException(status_code=404, detail="Registro no encontrado")

    db.delete(record)
    db.commit()
    return {"status": "success", "message": "Registro eliminado"}


class BulkDeleteRequest(BaseModel):
    tabla: str
    ids: List[int]

@router.post("/bulk-delete")
def bulk_delete(
    req: BulkDeleteRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Eliminacion masiva de registros."""
    model = _get_model(req.tabla)
    pk_col = _get_pk_col(req.tabla, model)

    deleted = db.query(model).filter(pk_col.in_(req.ids)).delete(synchronize_session=False)
    db.commit()
    return {"status": "success", "eliminados": deleted}


@router.get("/export/{tabla}")
def export_data(
    tabla: str,
    fecha_desde: Optional[str] = None,
    fecha_hasta: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Exportar datos filtrados como CSV."""
    model = _get_model(tabla)
    query = db.query(model)

    if fecha_desde or fecha_hasta:
        fecha_col = None
        if hasattr(model, 'fecha_operacion'):
            fecha_col = model.fecha_operacion
        elif hasattr(model, 'id_tiempo'):
            query = query.join(DimTiempo, model.id_tiempo == DimTiempo.id_tiempo)
            fecha_col = DimTiempo.fecha

        if fecha_col is not None:
            if fecha_desde:
                query = query.filter(fecha_col >= fecha_desde)
            if fecha_hasta:
                query = query.filter(fecha_col <= fecha_hasta)

    rows = query.all()
    if not rows:
        raise HTTPException(status_code=404, detail="No hay datos para exportar")

    row_dicts = [_row_to_dict(row) for row in rows]

    # Generar CSV usando las keys del primer diccionario para incluir campos inyectados
    output = io.StringIO()
    columns = list(row_dicts[0].keys())
    writer = csv.DictWriter(output, fieldnames=columns)
    writer.writeheader()
    writer.writerows(row_dicts)

    output.seek(0)
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename={tabla}_export.csv"}
    )

@router.get("/archivo-origen/{archivo_id}")
def get_archivo_origen(
    archivo_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Retorna el nombre del archivo de origen dado su ID."""
    archivo = db.query(CargasHistorial).filter(CargasHistorial.id_carga == archivo_id).first()
    if not archivo:
        return {"nombre": "Desconocido", "fecha": None}
    return {
        "nombre": archivo.nombre_archivo,
        "fecha": str(archivo.fecha_carga) if archivo.fecha_carga else None,
        "estado": archivo.estado
    }


@router.get("/summary-counts")
def get_summary_counts(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Retorna la cantidad de registros en cada tabla para mostrar en el dashboard."""
    from ..database import get_tenant_context
    tenant_id = get_tenant_context() or current_user.tenant_id

    def count_with_tenant(model, tenant_field="tenant_id"):
        q = db.query(model)
        if tenant_id and hasattr(model, tenant_field):
            q = q.filter(getattr(model, tenant_field) == tenant_id)
        return q.count()

    return {
        "staging_operaciones": count_with_tenant(StagingOperaciones),
        "staging_finanzas": count_with_tenant(StagingFinanzas),
        "staging_otros": count_with_tenant(StagingOtros),
        "fact_produccion": count_with_tenant(FactProduccion),
        "fact_finanzas": count_with_tenant(FactFinanzas),
    }


@router.get("/extra-dimensions")
def get_extra_dimensions(
    modulo: str = Query(..., regex="^(operaciones|finanzas)$"),
    mes: Optional[int] = None,
    anio: Optional[int] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Escanea y agrega las dimensiones y atributos adicionales ('datos sobrantes')
    almacenados en atributos_extra para los registros de FactProduccion o FactFinanzas
    (con fallback a staging si aún no se aprobaron o no hay en fact).
    """
    from collections import Counter, defaultdict
    tenant_id = get_tenant_context() or current_user.tenant_id

    # 1. Consultar Hechos (Fact) o Staging
    if modulo == "operaciones":
        query = db.query(FactProduccion.atributos_extra, FactProduccion.cantidad_ok, DimTiempo.fecha)\
            .outerjoin(DimTiempo, FactProduccion.id_tiempo == DimTiempo.id_tiempo)\
            .filter(FactProduccion.tenant_id == tenant_id)
        if anio:
            query = query.filter(func.extract('year', DimTiempo.fecha) == anio)
        if mes:
            query = query.filter(func.extract('month', DimTiempo.fecha) == mes)
        rows = query.all()
        metric_name = "Unidades"
    else:
        query = db.query(FactFinanzas.atributos_extra, FactFinanzas.ingreso_venta, DimTiempo.fecha)\
            .outerjoin(DimTiempo, FactFinanzas.id_tiempo == DimTiempo.id_tiempo)\
            .filter(FactFinanzas.tenant_id == tenant_id)
        if anio:
            query = query.filter(func.extract('year', DimTiempo.fecha) == anio)
        if mes:
            query = query.filter(func.extract('month', DimTiempo.fecha) == mes)
        rows = query.all()
        metric_name = "Ingresos ($)"

    # Si no hay registros en Fact para ese mes específico, consultar el histórico completo
    if not rows:
        if modulo == "operaciones":
            rows = db.query(FactProduccion.atributos_extra, FactProduccion.cantidad_ok, DimTiempo.fecha)\
                .outerjoin(DimTiempo, FactProduccion.id_tiempo == DimTiempo.id_tiempo)\
                .filter(FactProduccion.tenant_id == tenant_id).all()
        else:
            rows = db.query(FactFinanzas.atributos_extra, FactFinanzas.ingreso_venta, DimTiempo.fecha)\
                .outerjoin(DimTiempo, FactFinanzas.id_tiempo == DimTiempo.id_tiempo)\
                .filter(FactFinanzas.tenant_id == tenant_id).all()

    # Si aún no hay en Fact, consultar Staging
    if not rows:
        if modulo == "operaciones":
            st_rows = db.query(StagingOperaciones.atributos_extra, StagingOperaciones.cantidad_producida, StagingOperaciones.fecha_operacion)\
                .filter(StagingOperaciones.tenant_id == tenant_id).all()
            rows = [(r[0], r[1], r[2]) for r in st_rows]
        else:
            st_rows = db.query(StagingFinanzas.atributos_extra, StagingFinanzas.precio_venta, StagingFinanzas.fecha_operacion)\
                .filter(StagingFinanzas.tenant_id == tenant_id).all()
            rows = [(r[0], r[1], r[2]) for r in st_rows]

    if not rows:
        return {"has_extra_data": False, "total_records": 0, "dimensions": [], "metric_name": metric_name}

    # 2. Recolectar atributos adicionales
    dim_counts = defaultdict(Counter)
    dim_metric_sums = defaultdict(lambda: defaultdict(float))
    total_valid_records = len(rows)

    for extra, metric_val, _ in rows:
        if not extra or not isinstance(extra, dict):
            continue
        m_val = float(metric_val or 0)
        for k, v in extra.items():
            if k.startswith("_") or k == "origen_hoja" or v is None:
                continue
            v_str = str(v).strip()
            if not v_str or v_str.lower() in ("nan", "none", "null", ""):
                continue
            dim_counts[k][v_str] += 1
            dim_metric_sums[k][v_str] += m_val

    if not dim_counts:
        return {"has_extra_data": False, "total_records": total_valid_records, "dimensions": [], "metric_name": metric_name}

    # 3. Formatear dimensiones para el frontend
    dimensions = []
    for dim_key, counts in dim_counts.items():
        total_dim_items = sum(counts.values())
        if total_dim_items == 0:
            continue

        # Top 8 valores ordenados por frecuencia + resto como 'Otros'
        sorted_items = counts.most_common()
        top_items = sorted_items[:8]
        other_items = sorted_items[8:]

        distribution = []
        for val_name, count in top_items:
            distribution.append({
                "name": val_name,
                "count": count,
                "percentage": round((count / total_dim_items) * 100, 1),
                "metric_sum": round(dim_metric_sums[dim_key][val_name], 2),
            })

        if other_items:
            other_count = sum(c for _, c in other_items)
            other_metric = sum(dim_metric_sums[dim_key][n] for n, _ in other_items)
            distribution.append({
                "name": "Otros",
                "count": other_count,
                "percentage": round((other_count / total_dim_items) * 100, 1),
                "metric_sum": round(other_metric, 2),
            })

        human_label = dim_key.replace("_", " ").title()

        dimensions.append({
            "key": dim_key,
            "label": human_label,
            "type": "categorical",
            "total_distinct": len(counts),
            "total_items": total_dim_items,
            "distribution": distribution,
        })

    dimensions.sort(key=lambda d: d["total_items"], reverse=True)

    return {
        "has_extra_data": len(dimensions) > 0,
        "total_records": total_valid_records,
        "dimensions": dimensions,
        "metric_name": metric_name,
    }
