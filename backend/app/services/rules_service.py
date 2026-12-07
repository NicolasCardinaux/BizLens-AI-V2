"""
app/services/rules_service.py — Business Rules & KPI Engine Logic (Fase 4.2)

Funciones de evaluación de KPIs contra umbrales y generación de alertas activas.
Importado por rules_router.py y executive_service.py.
"""
import logging
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

logger = logging.getLogger(__name__)

NIVEL_PRIORITY = {"verde": 0, "amarillo": 1, "rojo": 2}
NIVEL_COLORS   = {"verde": "#22c55e", "amarillo": "#eab308", "rojo": "#ef4444"}


def _evaluate_threshold(value: float, threshold) -> bool:
    """Evalúa si un valor activa un umbral dado."""
    op = threshold.operador
    mn = float(threshold.valor_min) if threshold.valor_min is not None else None
    mx = float(threshold.valor_max) if threshold.valor_max is not None else None

    if op == "gt":
        return mn is not None and value > mn
    elif op == "gte":
        return mn is not None and value >= mn
    elif op == "lt":
        return mn is not None and value < mn
    elif op == "lte":
        return mn is not None and value <= mn
    elif op == "eq":
        return mn is not None and value == mn
    elif op == "between":
        return mn is not None and mx is not None and mn <= value <= mx
    return False


def evaluate_kpi(db: Session, kpi_id: int, value: float) -> dict:
    """
    Evalúa un valor contra los umbrales de un KPI específico.

    Returns:
        dict con nivel, mensaje, color y detalle del umbral activado.
    """
    from ..models import KPIDefinition

    kpi = db.query(KPIDefinition).filter(KPIDefinition.id == kpi_id).first()
    if not kpi:
        return {"nivel": "error", "mensaje": "KPI no encontrado", "color": "#6b7280"}

    triggered = [t for t in kpi.thresholds if _evaluate_threshold(value, t)]

    if not triggered:
        return {
            "nivel": "verde",
            "mensaje": "Dentro de parámetros normales",
            "color": NIVEL_COLORS["verde"],
        }

    worst = max(triggered, key=lambda t: NIVEL_PRIORITY.get(t.nivel, 0))
    return {
        "nivel": worst.nivel,
        "mensaje": worst.mensaje_alerta or f"Valor {value} activa umbral {worst.nivel}",
        "color": NIVEL_COLORS.get(worst.nivel, "#6b7280"),
        "threshold_id": worst.id,
    }


def calculate_kpi_value(db: Session, kpi, tenant_id: int) -> Optional[float]:
    """
    Calcula el valor actual de un KPI desde los datos reales del tenant.
    Consulta FactDinamica y aplica la agregación configurada.
    """
    from ..models import FactDinamica

    if not kpi.columna_fuente:
        return None

    try:
        rows = (
            db.query(FactDinamica.datos)
            .filter(FactDinamica.tenant_id == tenant_id)
            .limit(5000)
            .all()
        )

        values = []
        for (datos,) in rows:
            if isinstance(datos, dict) and kpi.columna_fuente in datos:
                try:
                    values.append(float(datos[kpi.columna_fuente]))
                except (TypeError, ValueError):
                    pass

        if not values:
            return None

        agg = kpi.agregacion or "sum"
        if agg == "sum":
            return sum(values)
        elif agg == "avg":
            return sum(values) / len(values)
        elif agg == "count":
            return float(len(values))
        elif agg == "max":
            return max(values)
        elif agg == "min":
            return min(values)

    except Exception as e:
        logger.warning(f"calculate_kpi_value error for KPI {kpi.id}: {e}")

    return None


def get_active_alerts(db: Session, tenant_id: int) -> List[dict]:
    """
    Evalúa todos los KPIs activos del tenant y retorna los que están
    en estado amarillo o rojo (alertas activas).

    Returns:
        Lista de dicts con kpi, valor_actual, nivel, mensaje, color.
    """
    from ..models import KPIDefinition

    kpis = (
        db.query(KPIDefinition)
        .filter(
            KPIDefinition.tenant_id == tenant_id,
            KPIDefinition.activo == True,
        )
        .all()
    )

    results = []
    for kpi in kpis:
        valor_actual = calculate_kpi_value(db, kpi, tenant_id)

        if valor_actual is not None:
            level_info = evaluate_kpi(db, kpi.id, valor_actual)
        else:
            level_info = {
                "nivel": "sin_datos",
                "mensaje": "Sin datos disponibles para evaluar",
                "color": "#6b7280",
            }

        results.append({
            "kpi": {
                "id": kpi.id,
                "nombre": kpi.nombre,
                "area": kpi.area,
                "icono": kpi.icono,
                "unidad": kpi.unidad,
                "agregacion": kpi.agregacion,
                "columna_fuente": kpi.columna_fuente,
            },
            "valor_actual": valor_actual,
            **level_info,
        })

    return results
