"""
KPI & Intelligence Router — Endpoints para el ERP Analítico
BizLens AI

Expone:
  GET  /api/kpis                     → Todos los KPIs calculados del período
  GET  /api/intelligence             → Alertas, diagnóstico y recomendaciones
  GET  /api/costs/breakdown          → Descomposición del costo real por unidad
  POST /api/costs/simulate           → Simular escenario de costos
  GET  /api/costs/break-even         → Punto de equilibrio
  GET  /api/kpis/data-guide          → Guía de qué datos subir para más KPIs
"""

import logging
from datetime import datetime
from typing import Dict, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from .. import models
from ..auth import get_current_user
from ..core.cache import cache_get, cache_set, kpi_cache_key
from ..cost_engine import CostEngine
from ..database import get_db
from ..intelligence_engine import IntelligenceEngine
from ..kpi_engine import KPIEngine, KPIResult

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api", tags=["KPIs & Intelligence"])


def _kpi_result_to_dict(kpi: KPIResult) -> dict:
    """Convierte un KPIResult dataclass a un dict JSON-serializable."""
    return {
        "nombre": kpi.nombre,
        "valor": kpi.valor,
        "unidad": kpi.unidad,
        "categoria": kpi.categoria,
        "disponible": kpi.disponible,
        "descripcion": kpi.descripcion,
        "interpretacion": kpi.interpretacion,
        "estado": kpi.estado,
        "objetivo": kpi.objetivo,
        "objetivo_unidad": kpi.objetivo_unidad,
        "metadata": kpi.metadata,
    }


def _serialize_kpi_dict(kpis: dict) -> dict:
    """Serializa el diccionario de KPIs convirtiendo KPIResult a dict."""
    result = {}
    for k, v in kpis.items():
        if isinstance(v, KPIResult):
            result[k] = _kpi_result_to_dict(v)
        else:
            result[k] = v
    return result


# ──────────────────────────────────────────────────────────────────────────────
# KPIs
# ──────────────────────────────────────────────────────────────────────────────

@router.get("/kpis")
def get_kpis(
    mes: int = Query(default=None, description="Mes (1-12). Por defecto: mes actual."),
    anio: int = Query(default=None, description="Año. Por defecto: año actual."),
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user)
):
    """
    Calcula y retorna todos los KPIs disponibles para el tenant activo.
    Resultados cacheados 5 minutos en Redis para optimizar performance.
    """
    now = datetime.now()
    mes = mes or now.month
    anio = anio or now.year

    # ── Cache lookup (Redis) ────────────────────────────────────────────────
    cache_key = kpi_cache_key(current_user.tenant_id, mes, anio)
    cached = cache_get(cache_key)
    if cached is not None:
        logger.info(f"[KPI] Cache HIT tenant={current_user.tenant_id} {mes}/{anio}")
        return cached

    # ── Compute KPIs ────────────────────────────────────────────────────────
    logger.info(f"[KPI] Cache MISS tenant={current_user.tenant_id} {mes}/{anio} — calculando")
    engine = KPIEngine(db, current_user.tenant_id, mes, anio)
    resultado = engine.compute_all()

    # Serializar KPIResult a dict para JSON
    resultado["kpis"] = _serialize_kpi_dict(resultado.get("kpis", {}))

    # ── Guardar en cache (5 min TTL) ─────────────────────────────────────────────
    cache_set(cache_key, resultado, ttl=300)
    return resultado


@router.get("/kpis/data-guide")
def get_data_guide(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user)
):
    """
    Retorna la guía de qué archivos subir para desbloquear más KPIs.
    Útil para mostrar al usuario qué datos le faltan cargar.
    """
    now = datetime.now()
    engine = KPIEngine(db, current_user.tenant_id, now.month, now.year)
    availability = engine._get_data_availability()
    guide = engine._build_data_guide(availability)
    return {
        "disponibilidad_datos": availability,
        "datos_faltantes": guide,
        "total_tipos_faltantes": len(guide),
    }


# ──────────────────────────────────────────────────────────────────────────────
# Intelligence
# ──────────────────────────────────────────────────────────────────────────────

@router.get("/intelligence")
def get_intelligence(
    mes: int = Query(default=None),
    anio: int = Query(default=None),
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user)
):
    """
    Genera alertas, diagnóstico narrativo y recomendaciones comparando con el período anterior.
    """
    now = datetime.now()
    mes = mes or now.month
    anio = anio or now.year

    # KPIs período actual
    engine_actual = KPIEngine(db, current_user.tenant_id, mes, anio)
    kpis_actual = engine_actual.compute_all()

    # KPIs período anterior (mes - 1, o diciembre del año anterior)
    mes_ant = mes - 1 if mes > 1 else 12
    anio_ant = anio if mes > 1 else anio - 1
    engine_ant = KPIEngine(db, current_user.tenant_id, mes_ant, anio_ant)
    kpis_anterior = engine_ant.compute_all()

    # Obtener parámetros
    parametros = db.query(models.ParametrosEmpresa).filter(
        models.ParametrosEmpresa.tenant_id == current_user.tenant_id
    ).first()

    # Generar inteligencia
    intel = IntelligenceEngine(kpis_actual, kpis_anterior, parametros)
    resultado = intel.analyze()

    return {
        "periodo": {"mes": mes, "anio": anio},
        "periodo_anterior": {"mes": mes_ant, "anio": anio_ant},
        **resultado
    }


# ──────────────────────────────────────────────────────────────────────────────
# Costos
# ──────────────────────────────────────────────────────────────────────────────

@router.get("/costs/breakdown")
def get_cost_breakdown(
    mes: int = Query(default=None),
    anio: int = Query(default=None),
    producto: Optional[str] = Query(default=None, description="Filtrar por nombre de producto"),
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user)
):
    """
    Retorna el costo real por unidad descompuesto por componente (MP, MO, Energía, Merma).
    """
    now = datetime.now()
    mes = mes or now.month
    anio = anio or now.year

    engine = CostEngine(db, current_user.tenant_id, mes, anio)
    breakdown = engine.compute_cost_breakdown(producto)

    return {
        "periodo": {"mes": mes, "anio": anio},
        "producto_filtro": producto,
        "costo_total_unidad": breakdown.costo_total_unidad,
        "componentes": breakdown.componentes,
        "porcentajes": breakdown.porcentajes,
        "unidades_producidas": breakdown.unidades_producidas,
        "disponible": breakdown.disponible,
        "mensaje": breakdown.mensaje,
    }


class SimulationRequest(BaseModel):
    mes: Optional[int] = Field(default=None, description="Mes del período base")
    anio: Optional[int] = Field(default=None, description="Año del período base")
    nombre: str = Field(default="Escenario simulado")
    nombre_escenario: Optional[str] = Field(default=None)  # alias usado por el frontend
    merma_objetivo_pct: Optional[float] = Field(default=None, description="Nueva tasa de merma objetivo (%)")
    tasa_merma_objetivo: Optional[float] = Field(default=None)  # alias usado por el frontend
    variaciones: Optional[Dict[str, float]] = Field(default_factory=dict, description="Diccionario de componentes y su variación porcentual")


@router.post("/costs/simulate")
def simulate_cost_scenario(
    body: SimulationRequest,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user)
):
    """
    Simula el impacto de cambios en variables de costo y muestra el ahorro proyectado.
    """
    now = datetime.now()
    mes = body.mes or now.month
    anio = body.anio or now.year

    engine = CostEngine(db, current_user.tenant_id, mes, anio)
    mods = body.dict(exclude_none=True)
    # Normalizar aliases enviados por el frontend
    if 'tasa_merma_objetivo' in mods:
        mods['merma_objetivo_pct'] = mods.pop('tasa_merma_objetivo')
    if 'nombre_escenario' in mods:
        mods['nombre'] = mods.pop('nombre_escenario')
    mods.pop("mes", None)
    mods.pop("anio", None)

    result = engine.simulate_scenario(mods)

    return {
        "escenario": result.escenario_nombre,
        "periodo": {"mes": mes, "anio": anio},
        # Campos originales del backend
        "costo_unidad_base": result.costo_unidad_base,
        "costo_unidad_nuevo": result.costo_unidad_nuevo,
        "diferencia_unidad": result.diferencia_unidad,
        "diferencia_pct": result.diferencia_pct,
        "ahorro_periodo": result.ahorro_periodo,
        "nuevo_margen_bruto_pct": result.impacto_margen,
        # Aliases que espera el frontend
        "costo_base": result.costo_unidad_base,
        "costo_nuevo": result.costo_unidad_nuevo,
        "diferencia": result.diferencia_unidad,
        "ahorro_anual": result.ahorro_periodo,
        "nuevo_margen_porcentaje": result.impacto_margen,
        "detalles": result.detalles,
    }


@router.get("/costs/break-even")
def get_break_even(
    mes: int = Query(default=None),
    anio: int = Query(default=None),
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user)
):
    """
    Calcula el punto de equilibrio usando los datos reales del período.
    """
    now = datetime.now()
    mes = mes or now.month
    anio = anio or now.year

    engine = CostEngine(db, current_user.tenant_id, mes, anio)
    result = engine.compute_break_even()

    return {"periodo": {"mes": mes, "anio": anio}, **result}
