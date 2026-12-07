"""
app/etl/structure_detector.py — BizLens AI ETL Package

Fase 1 del pipeline ETL: análisis estructural de la hoja por IA.

Funciones públicas:
    analyze_sheet_structure(csv_sample, sheet_name, global_context) -> SheetStructure
    _build_deterministic_fallback_structure(df_raw, sheet_name, profile) -> SheetStructure

La IA lee la muestra del DataFrame y devuelve un SheetStructure con instrucciones
de parsing. Si la IA falla, _build_deterministic_fallback_structure genera
la misma estructura usando heurísticas puras (sin ninguna llamada de red).
"""
import json
from typing import Dict, Optional

import pandas as pd

from .constants import MODULE_KEYWORDS
from .etl_types import SheetProfile, SheetStructure
from .llm import call_etl_llm, clean_json_from_response

# ──────────────────────────────────────────────────────────────────────────────
# Prompt para análisis estructural
# ──────────────────────────────────────────────────────────────────────────────

_STRUCTURE_PROMPT_TEMPLATE = """\
Eres un ingeniero de datos experto y controller industrial analizando hojas de cálculo corporativas complejas.
Te doy una muestra de la hoja "{sheet_name}" de un archivo Excel, en formato CSV con coordenadas de fila.
Tu tarea es analizar la estructura y generar un JSON con instrucciones precisas para extraer y clasificar los datos sin errores semánticos.

DEBES DEVOLVER UN JSON EXACTAMENTE CON ESTAS CLAVES EN MINÚSCULAS:
{{
  "header_row": 0,
  "data_start_row": 1,
  "is_pivot": false,
  "pivot_value_columns": [],
  "pivot_id_columns": [],
  "columns_to_ignore": [],
  "total_row_keywords": ["total", "subtotal", "promedio", "totales consolidados", "resumen", "total general"],
  "module_type": "operaciones",
  "column_mapping": {{}},
  "notes": ""
}}

CONTEXTO GLOBAL DEL ARCHIVO:
{global_context}

REGLAS DE ANÁLISIS ESTRUCTURAL:
1. header_row: Fila (0-based) de los encabezados de columnas de datos.
   - Si las primeras filas contienen títulos decorativos ("ESTADO CONSOLIDADO...", "Moneda: USD..."), identifícalas y busca la fila donde están los nombres reales de las columnas ("Fecha", "Centro de Costos", "Familia de Producto", "Costo", etc.).
2. data_start_row: Fila (0-based) donde comienzan los registros reales.
3. is_pivot: True solo si las columnas representan meses/fechas/períodos temporales en vez de una columna Fecha normal.
4. module_type: "finanzas" (costos, ingresos, márgenes, facturación, cuentas de resultados), "operaciones" (producción, máquinas, scrap, mermas), "asistencia", "rrhh", "ventas", "logistica", "inventario", "mantenimiento", "energia", "otro".

5. REGLAS CRÍTICAS PARA column_mapping (Usa el nombre EXACTO de la columna del Excel como clave):
   - "fecha": Columna con la fecha de imputación/operación/registro.
   - "entidad": LA ENTIDAD O PRODUCTO PRINCIPAL QUE SE COMERCIALIZA O FABRICA.
     * En FINANZAS/COSTOS/VENTAS: Mapea a "entidad" la columna "Familia de Producto", "Producto", "Artículo", "Item" o "SKU". NO asignes "Centro de Costos" a "entidad" si existe una columna de producto/familia (los centros de costos como "CC-100 Mecanizado" deben mapearse a "extra_centro_de_costos").
     * En OPERACIONES: Mapea a "entidad" el "Producto" o "Pieza" producida. Si hay "Máquina" o "Línea", mapea la máquina a "extra_maquina".
     * En ASISTENCIA/RRHH: Mapea a "entidad" el "Empleado", "Nombre" o "Legajo".
   - "metrica_1" (Costo / Producción Principal):
     * En FINANZAS: Debe ser el COSTO principal o costo consolidado (ej: "Costo Materia Prima", "Costo Directo", "Costo Total").
     * En OPERACIONES: Debe ser la "Cantidad Producida", "Volumen" o "Unidades Buenas".
     * En ASISTENCIA: "Horas Trabajadas" o "Horas Normales".
   - "metrica_2" (Ingreso / Precio Venta / Merma):
     * En FINANZAS: Debe ser el INGRESO, FACTURACIÓN o PRECIO DE VENTA (ej: "Ingreso Total Facturado", "Venta Total", "Facturación", "Precio Venta", "Importe Facturado"). ¡NUNCA mapees el Ingreso/Facturado a metrica_1 si representa una venta!
     * En OPERACIONES: "Cantidad Merma", "Scrap", "Desperdicio", "Rechazos".
     * En ASISTENCIA: "Horas Extras" o "Tardanzas".
   - "extra_<nombre>": Para cualquier otra columna analítica relevante (ej: "extra_centro_de_costos", "extra_costo_directo_fabricacion", "extra_volumen_facturado", "extra_maquina", "extra_cliente").
   - "turno": Columna de turno si existe.
   - "observaciones": Notas, comentarios o motivos de desvío.

6. total_row_keywords: Frases para descartar filas de resumen/totales ("Total", "Subtotal", "Totales Consolidados", "Total General", "Promedio").

IMPORTANTE:
- Responde SOLO con un JSON válido, sin markdown ni texto adicional.
- Asegúrate de que las claves del JSON sean exactamente las especificadas en minúsculas.

MUESTRA DEL EXCEL (formato: "Row N: col0 | col1 | col2 | ..."):
{csv_sample}
"""


# ──────────────────────────────────────────────────────────────────────────────
# Análisis por IA
# ──────────────────────────────────────────────────────────────────────────────

async def analyze_sheet_structure(
    csv_sample: str,
    sheet_name: str,
    global_context: str = "",
    tenant_id: Optional[int] = None,
) -> SheetStructure:
    """
    Fase 1: Llama a la IA para analizar la estructura de la hoja.

    Args:
        csv_sample:     Muestra textual del DataFrame (generada por _generate_sample_for_ai).
        sheet_name:     Nombre de la hoja/unidad a analizar.
        global_context: Descripción global del archivo (generada en Fase 0 o provista por el usuario).
        tenant_id:      ID del tenant propietario para respetar su IAConfig.

    Returns:
        SheetStructure con instrucciones de parsing.

    Raises:
        Exception si la IA no devuelve JSON válido (el caller debe capturar y llamar al fallback).
    """
    prompt = _STRUCTURE_PROMPT_TEMPLATE.format(
        sheet_name=sheet_name,
        global_context=global_context or "No disponible.",
        csv_sample=csv_sample,
    )
    text = await call_etl_llm(prompt, f"Structure-{sheet_name}", tenant_id=tenant_id)
    text = clean_json_from_response(text)
    parsed = json.loads(text)
    structure = SheetStructure(**parsed)
    print(
        f"[Structure-{sheet_name}] ✓ header={structure.header_row}, "
        f"data={structure.data_start_row}, pivot={structure.is_pivot}, "
        f"tipo={structure.module_type}, mapping={len(structure.column_mapping)} campos",
        flush=True,
    )
    return structure


# ──────────────────────────────────────────────────────────────────────────────
# Fallback determinista (sin IA)
# ──────────────────────────────────────────────────────────────────────────────

def _build_deterministic_fallback_structure(
    df_raw: pd.DataFrame,
    sheet_name: str,
    profile: Optional[SheetProfile] = None,
) -> SheetStructure:
    """
    Construye un SheetStructure sin llamar a la IA.

    Activa cuando la API de Gemini falla o está saturada.
    Usa el perfil openpyxl + heurísticas de nombres de columnas para inferir:
    - Fila del header
    - Tipo de módulo
    - Mapeo de columnas

    Args:
        df_raw:     DataFrame de la hoja (sin headers aplicados).
        sheet_name: Nombre de la hoja/unidad.
        profile:    SheetProfile generado por el Profiler (opcional).

    Returns:
        SheetStructure con la mejor estimación determinista.
    """
    header_depth = profile.header_depth if profile else 1
    is_pivot     = profile.has_pivot_columns if profile else False

    # ── Clasificar módulo por nombre de hoja ─────────────────────────────────
    name_lower  = sheet_name.lower()
    module_type = "otro"
    for mod, keywords in MODULE_KEYWORDS.items():
        if any(kw in name_lower for kw in keywords):
            module_type = mod
            break

    # ── Detectar columnas heurísticamente ────────────────────────────────────
    header_row_idx = max(0, header_depth - 1)   # 0-based
    col_mapping: Dict[str, str] = {}

    DATE_KW   = {"fecha", "date", "día", "dia", "semana", "periodo", "mes", "day", "jornada", "imputacion", "imputación"}
    PRODUCT_KW = {"familia de producto", "familia", "producto", "item", "articulo", "artículo", "sku"}
    COST_CENTER_KW = {"centro de costo", "centro de costos", "centro_costo", "centro costos", "cc-"}
    ENTITY_KW = {
        "producto", "familia", "maquina", "máquina", "linea", "línea", "empleado",
        "cliente", "item", "articulo", "artículo", "nombre", "descripcion", "descripción",
    }
    COST_KW   = {"costo materia prima", "costo directo", "costo total", "costo fabricacion", "costo", "costos"}
    REVENUE_KW= {"ingreso total facturado", "ingreso total", "ingreso", "facturacion", "facturación", "venta total", "venta", "precio venta", "precio_venta"}
    PROD_KW   = {"cantidad producida", "volumen facturado", "cantidad", "produccion", "producción", "volumen", "kg", "ton", "unidades", "und", "piezas"}
    SCRAP_KW  = {"merma", "scrap", "desperdicio", "rechazo", "defectuoso", "diferencia", "variacion", "variación"}
    TURNO_KW  = {"turno", "shift", "horario"}
    OBS_KW    = {"observacion", "observación", "nota", "comment", "detalle"}

    assigned: Dict[str, str] = {}

    if header_row_idx < len(df_raw):
        header_vals = df_raw.iloc[header_row_idx]
        for _, raw_val in enumerate(header_vals):
            if raw_val is None or (isinstance(raw_val, float) and pd.isna(raw_val)):
                continue
            v = str(raw_val).strip().lower()
            if not v or v.startswith("unnamed"):
                continue
            col_original = str(raw_val).strip()

            if any(k in v for k in DATE_KW) and "fecha" not in assigned:
                col_mapping[col_original] = "fecha"
                assigned["fecha"] = col_original
            elif any(k in v for k in PRODUCT_KW) and "entidad" not in assigned:
                col_mapping[col_original] = "entidad"
                assigned["entidad"] = col_original
            elif any(k in v for k in COST_CENTER_KW):
                col_mapping[col_original] = "extra_centro_de_costos"
            elif any(k in v for k in REVENUE_KW) and module_type in ("finanzas", "ventas") and "metrica_2" not in assigned:
                col_mapping[col_original] = "metrica_2"
                assigned["metrica_2"] = col_original
            elif any(k in v for k in COST_KW) and module_type == "finanzas" and "metrica_1" not in assigned:
                col_mapping[col_original] = "metrica_1"
                assigned["metrica_1"] = col_original
            elif any(k in v for k in ENTITY_KW) and "entidad" not in assigned:
                col_mapping[col_original] = "entidad"
                assigned["entidad"] = col_original
            elif any(k in v for k in TURNO_KW) and "turno" not in assigned:
                col_mapping[col_original] = "turno"
                assigned["turno"] = col_original
            elif any(k in v for k in OBS_KW) and "observaciones" not in assigned:
                col_mapping[col_original] = "observaciones"
                assigned["observaciones"] = col_original
            elif any(k in v for k in PROD_KW) and "metrica_1" not in assigned:
                col_mapping[col_original] = "metrica_1"
                assigned["metrica_1"] = col_original
            elif any(k in v for k in SCRAP_KW) and "metrica_2" not in assigned:
                col_mapping[col_original] = "metrica_2"
                assigned["metrica_2"] = col_original

    complexity = profile.complexity if profile else "unknown"
    print(
        f"[Fallback-{sheet_name}] Estructura determinista: "
        f"header={header_row_idx}, data={header_depth}, "
        f"pivot={is_pivot}, tipo={module_type}, "
        f"mapping={len(col_mapping)} cols, complejidad={complexity}",
        flush=True,
    )

    return SheetStructure(
        header_row=header_row_idx,
        data_start_row=header_depth,
        is_pivot=is_pivot,
        pivot_value_columns=[],
        pivot_id_columns=[],
        columns_to_ignore=[],
        total_row_keywords=[
            "total", "subtotal", "promedio", "suma", "acumulado",
            "total general", "gran total", "totales",
        ],
        module_type=module_type,
        column_mapping=col_mapping,
        notes=f"Fallback determinista | perfil={complexity}",
    )
