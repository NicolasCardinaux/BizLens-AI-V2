"""
staging_router.py — BizLens AI Enterprise
Endpoints de gestión del área de staging (validación de datos antes de aprobar).

Extraído de main.py como parte del refactor Fase 2.
"""
from typing import List

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func as sa_func
from sqlalchemy.orm import Session

from .. import crud
from ..auth import get_current_user
from ..database import get_db
from ..models import StagingFinanzas, StagingOperaciones, StagingOtros, User
from ..schemas import StagingFinanzasResponse, StagingOperacionesResponse

router = APIRouter(prefix="/api/staging", tags=["staging"])


# ──────────────────────────────────────────────────────────────────────────────
# Listados de staging
# ──────────────────────────────────────────────────────────────────────────────

@router.get("/operaciones", response_model=List[StagingOperacionesResponse])
def get_staging_operaciones(
    limit: int = 100,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Devuelve los registros de operaciones en staging para validar."""
    return crud.get_staging_operaciones(db, current_user.tenant_id, limit=limit)


@router.get("/counts")
def get_staging_counts(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Devuelve el conteo de registros PENDIENTES de validación por tipo.
    Útil para mostrar badges en el sidebar.
    """
    tid = current_user.tenant_id

    ops = (
        db.query(StagingOperaciones)
        .filter(
            StagingOperaciones.estado_validacion == "PENDIENTE",
            StagingOperaciones.tenant_id == tid,
        )
        .count()
    )
    fin = (
        db.query(StagingFinanzas)
        .filter(
            StagingFinanzas.estado_validacion == "PENDIENTE",
            StagingFinanzas.tenant_id == tid,
        )
        .count()
    )
    otros_raw = (
        db.query(StagingOtros.tipo_registro, sa_func.count(StagingOtros.id_carga))
        .filter(
            StagingOtros.estado_validacion == "PENDIENTE",
            StagingOtros.tenant_id == tid,
        )
        .group_by(StagingOtros.tipo_registro)
        .all()
    )

    counts = {
        "operaciones": ops,
        "finanzas": fin,
        "rrhh": 0,
        "asistencia": 0,
        "ventas": 0,
        "inventario": 0,
        "logistica": 0,
        "otro": 0,
    }
    for row in otros_raw:
        tipo = row[0]
        cnt = row[1]
        if tipo in counts:
            counts[tipo] += cnt
        else:
            counts["otro"] += cnt

    return counts


@router.get("/finanzas", response_model=List[StagingFinanzasResponse])
def get_staging_fin(
    skip: int = 0,
    limit: int = 100,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Devuelve los registros financieros en staging para validar."""
    return crud.get_staging_finanzas(db, current_user.tenant_id, skip=skip, limit=limit)


@router.get("/otros/{tipo}")
def get_staging_otros(
    tipo: str,
    skip: int = 0,
    limit: int = 100,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Devuelve registros en staging de un tipo específico (rrhh, ventas, otro...)."""
    return crud.get_staging_otros(db, current_user.tenant_id, tipo, skip=skip, limit=limit)


# ──────────────────────────────────────────────────────────────────────────────
# Aprobación / Rechazo
# ──────────────────────────────────────────────────────────────────────────────

_TIPOS_VALIDOS = {
    "operaciones", "finanzas", "rrhh", "asistencia",
    "ventas", "inventario", "logistica", "mantenimiento",
    "energia", "otro",
}


@router.post("/{tipo}/{id_carga}/approve")
def approve_record(
    tipo: str,
    id_carga: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Aprueba un registro del área de staging: lo migra al modelo estrella (OFICIAL).
    Requiere rol gerente u operario con acceso.
    """
    if tipo not in _TIPOS_VALIDOS:
        raise HTTPException(status_code=400, detail="Tipo inválido")

    record = crud.approve_staging_record(db, tipo, id_carga)
    if not record:
        raise HTTPException(status_code=404, detail="Registro no encontrado")

    return {"status": "success", "message": "Registro migrado al modelo estrella (OFICIAL)"}


@router.post("/{tipo}/bulk/approve")
def approve_all_type(
    tipo: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Aprueba todos los registros pendientes de un tipo en staging de forma eficiente."""
    if tipo not in _TIPOS_VALIDOS:
        raise HTTPException(status_code=400, detail="Tipo inválido")

    model = _get_staging_model(tipo)
    tid = current_user.tenant_id
    q = db.query(model).filter(model.estado_validacion == "PENDIENTE")
    if tid:
        q = q.filter(model.tenant_id == tid)
    if model == StagingOtros:
        q = q.filter(model.tipo_registro == tipo)

    records = q.all()
    count = 0
    for r in records:
        crud.approve_staging_record(db, tipo, r.id_carga)
        count += 1

    return {"status": "success", "count": count, "message": f"{count} registros aprobados y migrados a Fact tables."}


@router.post("/{tipo}/{id_carga}/reject")
def reject_record(
    tipo: str,
    id_carga: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Rechaza un registro del área de staging: lo marca como RECHAZADO."""
    if tipo not in _TIPOS_VALIDOS:
        raise HTTPException(status_code=400, detail="Tipo inválido")

    record = crud.reject_staging_record(db, tipo, id_carga)
    if not record:
        raise HTTPException(status_code=404, detail="Registro no encontrado")

    return {"status": "success", "message": "Registro rechazado"}


# ──────────────────────────────────────────────────────────────────────────────
# Eliminación de registros de staging
# ──────────────────────────────────────────────────────────────────────────────

def _get_staging_model(tipo: str):
    """Devuelve el modelo SQLAlchemy correspondiente al tipo de staging."""
    if tipo == "operaciones":
        return StagingOperaciones
    elif tipo == "finanzas":
        return StagingFinanzas
    else:
        return StagingOtros


@router.delete("/{tipo}/{id_carga}")
def delete_staging_record(
    tipo: str,
    id_carga: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Elimina permanentemente un registro de staging (cualquier estado).
    Útil para limpiar registros atascados, rechazados o subidos por error.
    """
    if tipo not in _TIPOS_VALIDOS:
        raise HTTPException(status_code=400, detail="Tipo inválido")

    model = _get_staging_model(tipo)

    if model == StagingOtros:
        record = db.query(model).filter(
            model.id_carga == id_carga,
            model.tenant_id == current_user.tenant_id,
        ).first()
    else:
        record = db.query(model).filter(
            model.id_carga == id_carga,
            model.tenant_id == current_user.tenant_id,
        ).first()

    if not record:
        raise HTTPException(status_code=404, detail="Registro no encontrado")

    db.delete(record)
    db.commit()
    return {"status": "success", "message": f"Registro {id_carga} eliminado de staging."}


@router.delete("/{tipo}/bulk/rechazados")
def delete_all_rejected(
    tipo: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Elimina TODOS los registros RECHAZADOS de un tipo de staging.
    Limpieza masiva de la bandeja de auditoría.
    """
    if tipo not in _TIPOS_VALIDOS:
        raise HTTPException(status_code=400, detail="Tipo inválido")

    model = _get_staging_model(tipo)

    if model == StagingOtros:
        deleted = db.query(model).filter(
            model.tenant_id == current_user.tenant_id,
            model.estado_validacion == "RECHAZADO",
            model.tipo_registro == tipo,
        ).delete()
    else:
        deleted = db.query(model).filter(
            model.tenant_id == current_user.tenant_id,
            model.estado_validacion == "RECHAZADO",
        ).delete()

    db.commit()
    return {"status": "success", "deleted": deleted, "message": f"{deleted} registros rechazados eliminados."}

@router.get("/pendientes-unified")
def get_staging_unified(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from ..models import StagingUnified
    records = (
        db.query(StagingUnified)
        .filter(
            StagingUnified.estado == "PENDIENTE_REVISION",
            StagingUnified.tenant_id == current_user.tenant_id
        )
        .order_by(StagingUnified.fecha_carga.desc())
        .all()
    )
    return records

@router.delete("/unified/{id}")
def delete_staging_unified(
    id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    from ..models import StagingUnified
    record = db.query(StagingUnified).filter(
        StagingUnified.id == id,
        StagingUnified.tenant_id == current_user.tenant_id
    ).first()
    if not record:
        raise HTTPException(status_code=404, detail="No encontrado")

    db.delete(record)
    db.commit()
    return {"status": "ok"}
