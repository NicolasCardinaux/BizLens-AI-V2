"""
app/services/report_service.py — Servicio de Reportes e Inteligencia

Genera reportes PDF, PowerPoint y análisis de texto usando IA.
"""
import logging
from typing import Optional

from sqlalchemy.orm import Session

logger = logging.getLogger(__name__)


def generate_ai_report(
    db: Session,
    tenant_id: int,
    mes: int,
    anio: int,
    estilo: str = "ejecutivo",
    idioma: str = "es",
) -> dict:
    """
    Genera un reporte narrativo de IA con diagnóstico y recomendaciones.
    Delega al agent.py o intelligence_engine.py.
    """
    try:
        from ..repositories.tenant_repo import get_parametros_flat
        from .kpi_service import get_dashboard_stats, get_intelligence_analysis

        stats = get_dashboard_stats(db, tenant_id, mes, anio)
        analysis = get_intelligence_analysis(db, tenant_id, mes, anio)
        params_flat = get_parametros_flat(db)

        # Generar contenido narrativo con el AI service
        from ..prompts.report_prompts import REPORT_EXECUTIVE_PROMPT
        from .ai_service import call_llm

        prompt = REPORT_EXECUTIVE_PROMPT.format(
            mes=mes,
            anio=anio,
            estilo=estilo,
            idioma=idioma,
            kpis=stats.get("kpis", {}),
            alertas=analysis.get("alertas", []),
            recomendaciones=analysis.get("recomendaciones", []),
            parametros=params_flat,
        )

        content = call_llm(prompt, context_label="ReportService")
        return {
            "success": True,
            "content": content,
            "stats": stats,
            "analysis": analysis,
        }
    except Exception as e:
        logger.error(f"ReportService error: {e}")
        return {"success": False, "error": str(e), "content": ""}


def get_report_history(
    db: Session,
    tenant_id: int,
    limit: int = 20,
) -> list:
    """Obtiene el historial de reportes generados para el tenant."""
    try:
        from .. import models
        return (
            db.query(models.SystemLog)
            .filter(
                models.SystemLog.tenant_id == tenant_id,
                models.SystemLog.action == "GENERATE_REPORT",
            )
            .order_by(models.SystemLog.timestamp.desc())
            .limit(limit)
            .all()
        )
    except Exception as e:
        logger.error(f"Report history error: {e}")
        return []
