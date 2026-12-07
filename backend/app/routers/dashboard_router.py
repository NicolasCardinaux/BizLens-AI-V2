"""
dashboard_router.py — BizLens AI Enterprise
Endpoint del dashboard principal con estadísticas agregadas del período.

Extraído de main.py como parte del refactor Fase 2.
"""
from datetime import datetime

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from .. import crud
from ..auth import get_current_user
from ..database import get_db
from ..models import User

router = APIRouter(prefix="/api/dashboard", tags=["dashboard"])


@router.get("/latest-period")
def get_latest_period(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Devuelve el período más reciente con datos registrados para el tenant.
    Permite a los tableros frontend auto-sincronizarse con los datos reales.
    """
    return crud.get_latest_data_period(db, current_user.tenant_id)


@router.get("/stats")
def get_dashboard(
    mes: int = None,
    anio: int = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Devuelve las estadísticas del dashboard para el período indicado.
    Si no se especifica mes/año o no hay datos, consulta el período más relevante.
    """
    if mes is None or anio is None:
        latest = crud.get_latest_data_period(db, current_user.tenant_id)
        mes = mes or latest["mes"]
        anio = anio or latest["anio"]

    return crud.get_dashboard_stats(db, current_user.tenant_id, mes, anio)
