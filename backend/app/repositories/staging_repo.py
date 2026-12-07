import os
import uuid
from datetime import datetime

import pandas as pd
from sqlalchemy import and_, func
from sqlalchemy.orm import Session

from .. import models, schemas


# Copiado de crud.py
def get_staging_operaciones(db: Session, tenant_id: int, skip: int = 0, limit: int = 20):
    return db.query(models.StagingOperaciones).filter(
        models.StagingOperaciones.estado_validacion == "PENDIENTE",
        models.StagingOperaciones.tenant_id == tenant_id
    ).order_by(models.StagingOperaciones.fecha_operacion.asc()).offset(skip).limit(limit).all()

def get_staging_finanzas(db: Session, tenant_id: int, skip: int = 0, limit: int = 100):
    return db.query(models.StagingFinanzas).filter(
        models.StagingFinanzas.estado_validacion == "PENDIENTE",
        models.StagingFinanzas.tenant_id == tenant_id
    ).order_by(models.StagingFinanzas.fecha_operacion.asc()).offset(skip).limit(limit).all()

def get_historial(db: Session, tenant_id: int, skip: int = 0, limit: int = 20):
    return db.query(models.CargasHistorial).filter(models.CargasHistorial.tenant_id == tenant_id).order_by(models.CargasHistorial.id_carga.desc()).offset(skip).limit(limit).all()

def get_staging_otros(db: Session, tenant_id: int, tipo_registro: str, skip: int = 0, limit: int = 100):
    return db.query(models.StagingOtros).filter(
        models.StagingOtros.tipo_registro == tipo_registro,
        models.StagingOtros.tenant_id == tenant_id,
        models.StagingOtros.estado_validacion == "PENDIENTE"
    ).order_by(models.StagingOtros.id_carga.desc()).offset(skip).limit(limit).all()

def reject_staging_record(db: Session, table_type: str, id_carga: int):
    if table_type == "operaciones":
        model = models.StagingOperaciones
    elif table_type == "finanzas":
        model = models.StagingFinanzas
    else:
        model = models.StagingOtros

    record = db.query(model).filter(model.id_carga == id_carga).first()
    if record:
        id_archivo = record.id_archivo
        db.delete(record)
        db.commit()
        _update_carga_estado(db, id_archivo, model)
    return record


def _update_carga_estado(db: Session, id_archivo: int, model):
    try:
        historial = db.query(models.CargasHistorial).filter(models.CargasHistorial.id_carga == id_archivo).first()
        if not historial:
            return

        total    = db.query(model).filter(model.id_archivo == id_archivo).count()
        aprobados = db.query(model).filter(model.id_archivo == id_archivo, model.estado_validacion == "APROBADO").count()
        pendientes = db.query(model).filter(model.id_archivo == id_archivo, model.estado_validacion == "PENDIENTE").count()

        if total == 0:
            historial.estado = "CANCELADO"
            historial.mensaje = "Todos los registros fueron rechazados."
            db.commit()
            return

        if pendientes > 0:
            nuevo_estado = "REQUIERE AUDITORÍA"
            msg = f"{aprobados}/{total} registros aprobados. {pendientes} pendientes."
        elif aprobados == total:
            if historial.registros_extraidos and total < historial.registros_extraidos:
                nuevo_estado = "COMPLETADO (MODIFICADO)"
                msg = f"Auditoría completada. {historial.registros_extraidos - total} registros fueron rechazados."
            else:
                nuevo_estado = "COMPLETADO"
                msg = f"Todos los {total} registros aprobados correctamente."
        elif aprobados > 0:
            nuevo_estado = "PARCIALMENTE APROBADO"
            msg = f"{aprobados} de {total} registros aprobados."
        else:
            nuevo_estado = "CANCELADO"
            msg = "Todos los registros fueron rechazados."

        historial.estado = nuevo_estado
        historial.mensaje = msg
        db.commit()
    except Exception as e:
        print(f"Error en _update_carga_estado: {e}")

from .kpi_repo import (
    get_or_create_maquina,
    get_or_create_producto,
    get_or_create_tiempo,
)


def approve_staging_record(db: Session, table_type: str, id_carga: int):
    """
    Aprueba un registro de staging y lo migra a su tabla Fact.
    Delega a crud.approve_staging_record que contiene la lógica completa de migración:
    - Migración a FactProduccion / FactFinanzas / FactMantenimiento / FactRRHH / etc.
    - Generación de MetadatosGraficos (para módulos dinámicos)
    - Vectorización en PGVector para RAG
    - Actualización de estado en CargasHistorial
    """
    from .. import crud
    return crud.approve_staging_record(db, table_type, id_carga)

