"""
app/etl/supervisor.py — BizLens AI ETL Package

Fase 4 del pipeline ETL: validación cruzada de totales por el Agente Supervisor.

CORRECCIÓN CRÍTICA (bug del monolito):
El `verify_totals_with_ai` original usaba variables `client` y `MODEL_NAME`
que nunca estuvieron definidas en ese scope, causando NameError en producción.
Esta versión usa `call_etl_llm` (la capa centralizada del paquete etl).

Función pública:
    verify_totals_with_ai(sample_text, sheet_name, total_m1, total_m2) -> SupervisorVerification
"""
import json
import logging
from typing import Optional

from pydantic import BaseModel, Field

from .llm import call_etl_llm, clean_json_from_response

logger = logging.getLogger(__name__)


# ──────────────────────────────────────────────────────────────────────────────
# Esquema de respuesta del supervisor
# ──────────────────────────────────────────────────────────────────────────────

class SupervisorVerification(BaseModel):
    """Resultado de la validación cruzada del Agente Supervisor."""

    coincide: bool = Field(
        description="¿Coinciden los totales de Pandas con el Excel? "
                    "False si hay discrepancias mayores a 2."
    )
    total_leido_excel: float = Field(
        description="Monto numérico exacto en la fila 'Total General' del Excel. "
                    "0.0 si no se encontró."
    )
    motivo_discrepancia: str = Field(
        description="'OK' si coincide. Si no, explicación de la diferencia. "
                    "Ej: 'Pandas sumó 300 pero el Excel reporta 328'."
    )


# ──────────────────────────────────────────────────────────────────────────────
# Llamada al Agente Supervisor
# ──────────────────────────────────────────────────────────────────────────────

async def verify_totals_with_ai(
    sample_text: str,
    sheet_name: str,
    total_m1: float,
    total_m2: float,
    tenant_id: Optional[int] = None,
) -> SupervisorVerification:
    """
    Fase 4: El Agente Supervisor cruza los totales de Pandas con el Excel.

    Envía las últimas 40 filas del DataFrame (donde suelen estar los totales
    generales) a la IA y le pide que compare con las sumas calculadas por Pandas.

    NOTA: Esta función reemplaza la versión bugueada del monolito que usaba
    `client.models.generate_content` con variables `client` y `MODEL_NAME`
    no definidas.

    Args:
        sample_text: Muestra textual de las últimas filas del DataFrame.
        sheet_name:  Nombre de la hoja/unidad para logs.
        total_m1:    Suma de metrica_1 calculada por Pandas.
        total_m2:    Suma de metrica_2 calculada por Pandas.

    Returns:
        SupervisorVerification con el veredicto del supervisor.
        En caso de error de la IA, retorna coincide=True (optimista) para no
        bloquear el pipeline.
    """
    prompt = f"""Eres un Auditor Contable de Datos.
Acabamos de procesar la hoja '{sheet_name}'.
Pandas sumó matemáticamente los registros extraídos y obtuvo:
- Metrica 1 (Suma Pandas): {total_m1}
- Metrica 2 (Suma Pandas): {total_m2}

A continuación tienes un extracto del FINAL del Excel original, donde suelen estar los totales generales:
{sample_text}

Tu tarea:
1. Buscar en este texto alguna fila que diga 'Total', 'Suma' o similar.
2. Leer los montos numéricos de esa fila.
3. Comparar si coinciden con las sumas de Pandas (tolera diferencias menores a 2 por redondeo).

Devuelve SOLO un JSON válido sin markdown con exactamente estas claves:
{{
  "coincide": true,
  "total_leido_excel": 0.0,
  "motivo_discrepancia": "OK"
}}
"""
    try:
        text = await call_etl_llm(prompt, f"Supervisor-{sheet_name}", tenant_id=tenant_id)
        text = clean_json_from_response(text)
        data = json.loads(text)
        return SupervisorVerification(**data)
    except Exception as exc:
        logger.warning("[Supervisor-%s] Error: %s", sheet_name, exc)
        return SupervisorVerification(
            coincide=True,
            total_leido_excel=0.0,
            motivo_discrepancia=f"Error en API del Supervisor: {exc}",
        )
