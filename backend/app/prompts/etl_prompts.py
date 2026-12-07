"""
app/prompts/etl_prompts.py — Templates de prompts para el ETL Engine

FUENTE DE VERDAD para todos los prompts de procesamiento de archivos.
Versión extraída directamente de etl_engine.py y centralizada aquí
para permitir edición sin redeploy del código Python.

Estructura:
  ETL_ANALYZE_FOR_STAGING    — Detectar tipo de dato de un CSV
  ETL_GLOBAL_CONTEXT         — Generar contexto global del archivo
  ETL_VERIFY_TOTALS          — Auditor contable (verificar totales)
  ETL_ANALYZE_STRUCTURE      — Análisis completo de estructura de hoja
  ETL_JSON_CORRECTION        — Corrección de JSON inválido del LLM
  build_schema_prompt()      — Prompt BI para módulos dinámicos (movido desde dynamic_router)
"""
import json

# ─── 1. Detección de tipo de dato (preview rápido) ───────────────────────────

ETL_ANALYZE_FOR_STAGING = """\
Eres un experto analista de datos.
Analiza este fragmento de archivo y deduce:
1. El tipo de datos (ej. 'operaciones', 'finanzas', 'rrhh', 'dinamico', 'otro').
2. Una propuesta de esquema (qué columnas hay y de qué tipo, o qué KPIs básicos se podrían extraer).
{context_str}
Devuelve estrictamente un JSON con las claves: 'tipo_detectado' (string) y 'schema_propuesto' (objeto JSON).
No devuelvas texto adicional ni Markdown.
CSV:
{csv_content}"""


# ─── 2. Contexto global del archivo ─────────────────────────────────────────

ETL_GLOBAL_CONTEXT = """\
Eres un experto analista de datos industriales.
A continuación te doy las primeras 25 filas de una hoja de Excel en formato CSV.
Tu objetivo es escribir un párrafo general (máximo 150 palabras) explicando de qué trata esta planilla.
Debes deducir:
1. El objetivo principal de la planilla (ej. control de producción, finanzas, inventario, asistencia de personal).
2. Qué tipo de métricas se registran (horas, personal, cantidades de unidades, costos, ingresos).
3. Una recomendación sobre qué columnas ignorar (como subtotales vacíos) y cuáles son críticas.
Dirígete en tercera persona o como una descripción objetiva (ej. 'El archivo es una planilla de...').
No incluyas saludos ni explicaciones extra.

CSV:
{csv_content}"""


# ─── 3. Auditor Contable — verificación de totales ───────────────────────────

ETL_VERIFY_TOTALS = """\
Eres un Auditor Contable de Datos.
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
Devuelve el JSON requerido.
"""

# JSON schema esperado para ETL_VERIFY_TOTALS:
ETL_VERIFY_TOTALS_SCHEMA = """\
{
  "coincide": true|false,
  "total_excel_m1": <number|null>,
  "total_excel_m2": <number|null>,
  "diferencia_m1": <number>,
  "diferencia_m2": <number>,
  "mensaje": "<explicación breve>"
}"""


# ─── 4. Análisis de estructura de hoja (prompt principal del ETL) ─────────────

ETL_ANALYZE_STRUCTURE = """\
Eres un ingeniero de datos experto analizando hojas de cálculo industriales complejas.
Te doy una muestra de la hoja "{sheet_name}" de un archivo Excel, en formato CSV con coordenadas de fila.
Tu tarea es analizar la estructura y generar un JSON con instrucciones precisas para extraer los datos.

DEBES DEVOLVER UN JSON EXACTAMENTE CON ESTAS CLAVES EN MINÚSCULAS:
{{
  "header_row": 0,
  "data_start_row": 1,
  "is_pivot": false,
  "pivot_value_columns": [],
  "pivot_id_columns": [],
  "columns_to_ignore": [],
  "total_row_keywords": [],
  "module_type": "operaciones",
  "column_mapping": {{}},
  "notes": ""
}}

CONTEXTO GLOBAL DEL ARCHIVO:
{global_context}

REGLAS DE ANÁLISIS:
1. header_row: Identifica en qué fila (0-based) están los encabezados reales de las columnas de datos.
   - Los Excels industriales suelen tener títulos decorativos en las primeras filas (nombre empresa, año, etc.).
   - Los encabezados reales son la fila donde aparecen nombres como "Fecha", "Producto", "Cantidad", "Costo", etc.
   - Si los encabezados ocupan múltiples filas (Multi-Index), indica la PRIMERA fila del encabezado.

2. data_start_row: Identifica en qué fila (0-based) comienzan los datos numéricos/textuales reales.

3. is_pivot: Determina si la estructura es una tabla dinámica (pivot).
   - Es pivot si los períodos de tiempo (meses, semanas, fechas) están como COLUMNAS en lugar de filas.
   - Es pivot si los productos/items están en filas y los valores están distribuidos horizontalmente.
   - Una tabla normal tiene: Fecha | Producto | Valor en cada fila.

4. module_type: Clasifica el contenido:
   - "operaciones": producción, máquinas, mermas, cantidades producidas, OEE
   - "finanzas": costos, ingresos, facturación, precios de venta, gastos
   - "rrhh": empleados, sueldos, licencias, legajos
   - "asistencia": presentismo, turnos, ausencias, francos
   - "ventas": clientes, facturación comercial, marketing
   - "inventario": stock, SKU, almacén
   - "logistica": distribución, rutas, envíos
   - "mantenimiento": reparaciones, horas parada, fallas, preventivo
   - "energia": consumo kwh, gas, agua, costos energéticos
   - "otro": cualquier cosa que no encaje

5. column_mapping: Mapea las columnas detectadas a los campos del sistema.
   Campos posibles del sistema: "fecha", "entidad" (producto/máquina/empleado), "turno",
   "metrica_1" (valor numérico principal: cantidad producida, costo, etc.),
   "metrica_2" (valor numérico secundario: merma, precio venta, etc.),
   "observaciones", "extra_<nombre>" (cualquier campo adicional relevante).

   Para cada columna que mapees, usa como key el nombre EXACTO de la columna tal como aparece en el Excel.

6. total_row_keywords: Lista de palabras/frases que aparecen en filas de TOTALES que deben ser EXCLUIDAS.
   Busca variaciones como "Total", "TOTAL", "Subtotal", "Total General", "Promedio", "Acumulado".

7. columns_to_ignore: Índices (0-based) de columnas puramente decorativas o vacías.

IMPORTANTE:
- Responde SOLO con un JSON válido, sin markdown ni explicaciones.
- Asegúrate de que las claves del JSON sean exactamente las minúsculas especificadas arriba.

MUESTRA DEL EXCEL (formato: "Row N: col0 | col1 | col2 | ..."):
{csv_sample}
"""


# ─── 5. Prompt de corrección cuando el JSON del LLM es inválido ──────────────

ETL_JSON_CORRECTION = """\
El siguiente texto debía ser un JSON válido con el esquema requerido, pero tiene errores de formato:

RESPUESTA INVÁLIDA:
{invalid_response}

ERROR DETECTADO:
{error_message}

ESQUEMA REQUERIDO:
{required_schema}

Por favor, devuelve ÚNICAMENTE el JSON corregido y válido, sin texto adicional ni markdown.
"""


# ─── 6. Prompt BI para módulos dinámicos ─────────────────────────────────────
# Movido desde dynamic_router.py para eliminar el import circular:
#   etl_engine → dynamic_router → etl_engine
#
# Importadores:
#   - app/routers/dynamic_router.py  (_ask_llm_for_schema)
#   - app/etl/dynamic_hook.py        (run_dynamic_hook)

def build_schema_prompt(
    columns: list,
    sample_rows: list,
    filename: str,
    module_type: str = "",
    parametros: dict = None,
) -> str:
    """
    Prompt centralizado para análisis de schema de módulos dinámicos.

    Garantiza comportamiento idéntico en todos los paths del ETL que
    necesiten generar o regenerar la config_ui de un módulo dinámico.

    Args:
        columns:     Lista de nombres de columnas disponibles.
        sample_rows: Muestra de filas (dicts) del dataset.
        filename:    Nombre del archivo de origen (para contexto).
        module_type: Tipo de módulo detectado (ej. 'asistencia', 'ventas').
        parametros:  Parámetros/umbrales de empresa (para alertas contextualizadas).

    Returns:
        Prompt string listo para enviar a Gemini.
    """
    columns_str = json.dumps(columns)
    sample_str  = json.dumps(sample_rows[:8], default=str, ensure_ascii=False)[:4000]
    context     = f"(módulo de negocio: {module_type})" if module_type else ""

    params_block = ""
    if parametros:
        params_lines = [f"  - {k}: {v}" for k, v in parametros.items()]
        params_block = (
            "\nPARÁMETROS Y UMBRALES DE LA EMPRESA (ÚSA ESTOS VALORES PARA COMPARAR Y GENERAR ALERTAS):\n"
            + "\n".join(params_lines)
            + "\nCon estos parámetros:\n"
            "  * En conclusion_ai: mencioná explícitamente si algún KPI supera o está por debajo del umbral.\n"
            "  * En recomendaciones: basalas en las desviaciones detectadas vs los parámetros.\n"
            "  * En alertas_datos: agregá alertas de tipo 'umbral' cuando un valor supere el límite configurado.\n"
        )

    return (
        f"Eres un analista de Business Intelligence. Analiza este dataset empresarial del archivo '{filename}' {context}.\n\n"
        f"COLUMNAS DISPONIBLES (úsalas EXACTAMENTE con esta capitalización):\n{columns_str}\n\n"
        f"MUESTRA DE DATOS ({len(sample_rows)} registros):\n{sample_str}\n"
        f"{params_block}\n"
        "Responde EXCLUSIVAMENTE con JSON válido (sin markdown, sin texto adicional).\n"
        "Estructura exacta:\n"
        "{\n"
        '  "origen": "nombre_area_snake_case",\n'
        '  "nombre_modulo": "Nombre Display Corto en Español (2-4 palabras, ej: Control de Asistencia, Ventas Mensuales)",\n'
        '  "dominio": "asistencia|rrhh|contabilidad|inventario|logistica|ventas|compras|calidad|produccion|otro",\n'
        '  "color": "#hex_color",\n'
        '  "icono": "emoji_representativo",\n'
        '  "descripcion": "2 oraciones ejecutivas sobre qué contiene este dataset",\n'
        '  "conclusion_ai": "Análisis ejecutivo de 3 oraciones: qué revelan los datos, qué destaca, qué preocupa",\n'
        '  "columna_fecha": "nombre_columna_fecha_o_null",\n'
        '  "recomendaciones": [\n'
        '    "Recomendación estratégica 1 basada en los datos",\n'
        '    "Recomendación estratégica 2 basada en los datos",\n'
        '    "Recomendación estratégica 3 basada en los datos"\n'
        '  ],\n'
        '  "kpis": [\n'
        '    {"nombre": "Nombre Ejecutivo Capitalizado", "columna": "nombre_columna_exacto", '
        '"tipo": "suma|promedio|conteo|max|min", "unidad": "ud|horas|días|$|%|kg", '
        '"formato": "numero|porcentaje|moneda|dias", "icono": "emoji", "prioridad": 1}\n'
        '  ],\n'
        '  "charts": [\n'
        '    {"type": "bar|bar_horizontal|line|area|pie|donut|composed|radar", '
        '"title": "Título descriptivo", "xKey": "columna_eje_x_exacto", '
        '"dataKey": "columna_numerica_exacta", "secondaryDataKey": null, '
        '"agregacion": "sum|avg|count|max|none", '
        '"descripcion": "Qué muestra este gráfico y por qué es relevante", '
        '"insight_ai": "Una oración interpretativa específica sobre los datos de este gráfico", "prioridad": 1}\n'
        '  ],\n'
        '  "rankings": [\n'
        '    {"titulo": "Top 5 por Métrica", "columna_entidad": "columna_nombres", '
        '"columna_valor": "columna_numerica", "orden": "desc|asc", '
        '"descripcion": "Por qué este ranking es relevante", "top_n": 5}\n'
        '  ],\n'
        '  "alertas_datos": [\n'
        '    {"tipo": "anomalia|tendencia|umbral", "mensaje": "Descripción concreta de la alerta", '
        '"severidad": "info|advertencia|critico"}\n'
        '  ]\n'
        "}\n\n"
        "REGLAS OBLIGATORIAS:\n"
        "1. nombre_modulo: nombre corto en español, máximo 4 palabras.\n"
        "2. KPIs: nombres EJECUTIVOS capitalizados. Entre 4 y 6 KPIs.\n"
        "3. Charts: usa TIPOS DIVERSOS, mínimo 2 tipos distintos. bar_horizontal para rankings, donut para proporciones, composed para combinar.\n"
        "4. agregacion: sum=totales, avg=promedios, count=frecuencias, none=datos ya agregados.\n"
        "5. CRÍTICO: NUNCA uses columnas de ID, Legajo o código interno como dataKey.\n"
        "6. Si no hay columna numérica clara para dataKey, usa agregacion='count' y dataKey='conteo'.\n"
        "7. Rankings: incluye 1-2 rankings con entidades relevantes (personas, sectores, productos).\n"
        "8. insight_ai: interpretación específica del gráfico.\n"
        "9. Para ASISTENCIA: donut de distribución por sector, ranking de ausentismo, bar de horas trabajadas.\n"
        "10. Para RRHH: distribución por área (count), ranking de antigüedad.\n"
        "11. Para INVENTARIO: ranking de stock, bar de productos críticos.\n"
        "12. columna_fecha: identifica la columna de fechas/períodos si existe.\n"
        "13. xKey, dataKey, columna DEBEN existir exactamente en la lista de COLUMNAS disponibles.\n"
        "14. Máximo 4 charts. Para donut/pie: máximo 6 categorías."
    )

