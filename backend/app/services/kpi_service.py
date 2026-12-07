"""
app/services/kpi_service.py — Servicio de KPIs e Inteligencia Operativa

Orquesta KPIEngine + IntelligenceEngine para calcular KPIs y generar
diagnósticos. Los routers llaman aqui.
"""
import logging
from typing import Optional

from sqlalchemy.orm import Session

logger = logging.getLogger(__name__)


def get_kpis(
    db: Session,
    tenant_id: int,
    mes: int,
    anio: int,
) -> dict:
    """Calcula todos los KPIs disponibles para un tenant/periodo."""
    try:
        from ..kpi_engine import KPIEngine
        engine = KPIEngine(db=db, tenant_id=tenant_id, mes=mes, anio=anio)
        return engine.compute_all()
    except Exception as e:
        logger.error(f"KPIEngine error: {e}")
        return {"error": str(e), "kpis": []}


def get_dashboard_stats(
    db: Session,
    tenant_id: int,
    mes: int,
    anio: int,
) -> dict:
    """Retorna datos de dashboard: KPIs, gráficos, tabla de productos, alertas activas."""
    from ..repositories.kpi_repo import get_dashboard_stats as _get_dashboard
    from ..repositories.tenant_repo import get_parametros
    try:
        stats = _get_dashboard(db, tenant_id=tenant_id, mes=mes, anio=anio)
        return stats
    except Exception as e:
        logger.error(f"Dashboard stats error: {e}")
        return {"kpis": {}, "chartData": [], "tableData": [], "pieData": []}


def get_intelligence_analysis(
    db: Session,
    tenant_id: int,
    mes: int,
    anio: int,
) -> dict:
    """Genera diagnóstico, alertas y recomendaciones usando IntelligenceEngine."""
    try:
        from ..intelligence_engine import IntelligenceEngine
        from ..repositories.tenant_repo import get_parametros

        kpis_actual = get_kpis(db, tenant_id, mes, anio)
        kpis_anterior = get_kpis(db, tenant_id, mes - 1 if mes > 1 else 12, anio if mes > 1 else anio - 1)
        parametros = get_parametros(db)

        engine = IntelligenceEngine(
            kpis_actual=kpis_actual,
            kpis_anterior=kpis_anterior,
            parametros=parametros,
        )
        return engine.analyze()
    except Exception as e:
        logger.error(f"IntelligenceEngine error: {e}")
        return {"alertas": [], "recomendaciones": [], "diagnostico": "", "resumen": ""}
