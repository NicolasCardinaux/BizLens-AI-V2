"""
etl_engine.py — BizLens AI  ⚠️ SHIM DE COMPATIBILIDAD ⚠️

Este archivo ya NO contiene la lógica del ETL. Ha sido refactorizado al
paquete modular `app/etl/` como parte de la Fase 3 de modernización.

Este shim mantiene la API pública para no romper ningún importador existente:
    - main.py
    - routers/ingestion_router.py
    - routers/dynamic_router.py
    - tasks/etl_tasks.py

══════════════════════════════════════════════════════════════════════════════
MAPA DE REDIRECCIONES
══════════════════════════════════════════════════════════════════════════════

  etl_engine.process_selected_sheets_async  →  etl.pipeline.process_selected_sheets_async
  etl_engine.analyze_for_staging            →  (implementado abajo — usa etl.llm)
  etl_engine.generate_global_context_with_ai→  (implementado abajo — usa etl.llm)
  etl_engine.detect_columns_with_ai         →  (implementado abajo — usa etl.llm)
  etl_engine._extract_dynamic_metrics       →  etl.dynamic_hook.run_dynamic_hook
  etl_engine._vectorize_dynamic_module      →  etl.dynamic_hook._vectorize_dynamic_module
  etl_engine.verify_totals_with_ai          →  etl.supervisor.verify_totals_with_ai
  etl_engine.UPLOAD_STATUS                  →  dict local (preservado aquí)
  etl_engine.GEMINI_MODELS                  →  etl.constants.GEMINI_MODELS
  etl_engine.TOTAL_KEYWORDS                 →  etl.constants.TOTAL_KEYWORDS
  etl_engine.SheetStructure                 →  etl.etl_types.SheetStructure
  etl_engine.SupervisorVerification         →  etl.supervisor.SupervisorVerification
  etl_engine.MergedRegion                   →  etl.etl_types.MergedRegion
  etl_engine.BlockRegion                    →  etl.etl_types.BlockRegion
  etl_engine.SheetProfile                   →  etl.etl_types.SheetProfile

══════════════════════════════════════════════════════════════════════════════
"""

from __future__ import annotations

import io
import json
import logging
from typing import Dict, List, Optional

import pandas as pd

from .etl.constants import GEMINI_MODELS, TOTAL_KEYWORDS  # noqa: F401
from .etl.dynamic_hook import (
    _vectorize_dynamic_module,
)
from .etl.dynamic_hook import (  # noqa: F401
    run_dynamic_hook as _extract_dynamic_metrics,
)
from .etl.etl_types import (  # noqa: F401
    BlockRegion,
    MergedRegion,
    SheetProfile,
    SheetStructure,
)
from .etl.llm import call_etl_llm, clean_json_from_response  # noqa: F401

# ── Re-exports desde el paquete etl/ ─────────────────────────────────────────
from .etl.pipeline import process_selected_sheets_async  # noqa: F401
from .etl.profiler import profile_excel_sheet  # noqa: F401
from .etl.supervisor import (  # noqa: F401
    SupervisorVerification,
    verify_totals_with_ai,
)

logger = logging.getLogger(__name__)

# ── Estado global de cancelación (preservado aquí por ingestion_router) ───────
UPLOAD_STATUS: Dict[str, bool] = {"canceled": False}


# ──────────────────────────────────────────────────────────────────────────────
# Funciones auxiliares no migradas al paquete etl/
# (usadas por ingestion_router y etl_tasks — se mantienen aquí como "helper")
# ──────────────────────────────────────────────────────────────────────────────

async def analyze_for_staging(
    file_content: bytes,
    filename: str,
    global_context: str = None,
) -> dict:
    """
    Analiza un archivo (bytes) para Staging Unificado.

    Extrae un preview de las primeras 10 filas y usa Gemini para detectar
    el tipo y proponer un esquema. No guarda en base de datos.
    """
    try:
        if filename.lower().endswith(".csv"):
            df = pd.read_csv(io.BytesIO(file_content), nrows=10)
        elif filename.lower().endswith((".xls", ".xlsx")):
            df = pd.read_excel(io.BytesIO(file_content), nrows=10)
        else:
            return {"tipo_detectado": "desconocido", "preview_filas": [], "schema_propuesto": {}}

        df            = df.fillna("")
        preview_filas = df.to_dict(orient="records")
        csv_content   = df.to_csv(index=False)
        context_str   = f"\nContexto del usuario: {global_context}" if global_context else ""

        prompt_text = (
            "Eres un experto analista de datos.\n"
            "Analiza este fragmento de archivo y deduce:\n"
            "1. El tipo de datos ('operaciones', 'finanzas', 'rrhh', 'dinamico', 'otro').\n"
            "2. Una propuesta de esquema (columnas y tipos, o KPIs básicos).\n"
            f"{context_str}\n"
            "Devuelve estrictamente un JSON con las claves: "
            "'tipo_detectado' (string) y 'schema_propuesto' (objeto JSON).\n"
            "No devuelvas texto adicional ni Markdown.\n"
            f"CSV:\n{csv_content}"
        )

        response_text = await call_etl_llm(prompt_text, "analyze_for_staging")
        clean_json    = clean_json_from_response(response_text)

        try:
            llm_result = json.loads(clean_json)
        except Exception:
            llm_result = {"tipo_detectado": "desconocido", "schema_propuesto": {}}

        return {
            "tipo_detectado":  llm_result.get("tipo_detectado", "desconocido"),
            "preview_filas":   preview_filas,
            "schema_propuesto": llm_result.get("schema_propuesto", {}),
        }
    except Exception as exc:
        logger.error("[analyze_for_staging] Error: %s", exc)
        return {"tipo_detectado": "error", "preview_filas": [], "schema_propuesto": {"error": str(exc)}}


async def generate_global_context_with_ai(csv_content: str) -> str:
    """
    Usa Gemini para analizar las primeras filas de un Excel y generar un
    resumen automático del propósito del archivo.
    """
    try:
        prompt_text = (
            "Eres un experto analista de datos industriales.\n"
            "A continuación te doy las primeras 25 filas de una hoja de Excel en formato CSV.\n"
            "Tu objetivo es escribir un párrafo general (máximo 150 palabras) explicando de qué trata esta planilla.\n"
            "Debes deducir:\n"
            "1. El objetivo principal de la planilla (ej. control de producción, finanzas, inventario, asistencia de personal).\n"
            "2. Qué tipo de métricas se registran (horas, personal, cantidades de unidades, costos, ingresos).\n"
            "3. Una recomendación sobre qué columnas ignorar y cuáles son críticas.\n"
            "Dirígete en tercera persona. No incluyas saludos ni explicaciones extra.\n\n"
            f"CSV:\n{csv_content}"
        )
        text = await call_etl_llm(prompt_text, "AI Global Context")
        return text.strip()
    except Exception as exc:
        logger.error("[AI Global Context] Error: %s", exc)
        return ""


async def detect_columns_with_ai(csv_content: str) -> List[str]:
    """
    Usa Gemini para analizar un fragmento de CSV y extraer una lista limpia
    de nombres de columnas (incluyendo MultiIndex jerárquico).
    """
    try:
        prompt_text = (
            "Eres un experto analizando hojas de cálculo complejas de la industria.\n"
            "A continuación te doy las primeras 15 filas de una hoja de Excel en formato CSV.\n"
            "Este archivo a menudo tiene encabezados múltiples (Multi-index) que ocupan varias filas.\n\n"
            "Tu objetivo es analizar la estructura jerárquica y devolver SOLO un JSON array de strings,\n"
            "donde cada string es el nombre lógico completo de las verdaderas columnas de datos.\n"
            "Por ejemplo: si en la fila 2 dice 'BOBINAS', en la 3 'Laminado' y en la 4 'BE190', "
            "el string debe ser 'BOBINAS -> Laminado -> BE190'.\n\n"
            "REGLAS CRÍTICAS:\n"
            "- Ignora columnas vacías (Unnamed o puramente vacías).\n"
            "- Ignora el título global si es solo el nombre de la empresa.\n"
            "- Retorna SOLO un array JSON válido. Ejemplo: [\"BOBINAS -> Laminado -> BE190\", \"Día\"]\n"
            "- NO incluyas markdown. No expliques nada.\n\n"
            f"CSV:\n{csv_content}"
        )
        text    = await call_etl_llm(prompt_text, "AI Header Detect")
        text    = clean_json_from_response(text)
        columns = json.loads(text)
        if isinstance(columns, list):
            return columns
    except Exception as exc:
        logger.error("[AI Header Detect] Error: %s", exc)
    return []
