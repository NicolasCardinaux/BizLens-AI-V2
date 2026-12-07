"""
ETL Dinámico y Generative UI — BizLens AI
Endpoints para datos dinámicos y configuración de UI generada por IA.
"""
import io
import json
import os
from datetime import datetime
from typing import Any, List, Optional

import pandas as pd
from fastapi import APIRouter, BackgroundTasks, Depends, File, HTTPException, UploadFile
from pydantic import BaseModel
from sqlalchemy import func, text
from sqlalchemy.orm import Session

from ..auth import get_current_user, require_role
from ..database import get_db, get_tenant_context
from ..models import FactDinamica, FactMetricasDinamicas, MetadatosGraficos, User

router = APIRouter(prefix="/api/dynamic", tags=["dynamic"])


# ── Helpers ───────────────────────────────────────────────────────────────────

def _get_llm():
    """Devuelve instancia del LLM configurado."""
    from langchain_google_genai import ChatGoogleGenerativeAI
    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        raise ValueError("GEMINI_API_KEY no configurada")
    return ChatGoogleGenerativeAI(
        model="gemini-3.5-flash",
        google_api_key=api_key,
        temperature=0.0,
    )


async def _detect_header_row(raw_rows: list, filename: str) -> int:
    """
    PASS 1 — Detección inteligente de encabezados.
    Le muestra al LLM las primeras filas en crudo (sin procesar) y le pregunta
    en qué número de fila (índice 0-based) comienzan los verdaderos encabezados.
    Esto permite manejar Excels con títulos, logos o celdas combinadas encima de la tabla.
    """
    try:
        llm = _get_llm()
        prompt = f"""Eres un experto en análisis de archivos de datos empresariales.

El siguiente es un fragmento crudo de las primeras filas del archivo '{filename}'.
Cada fila es una lista de valores tal como fueron leídos (sin procesar).

Filas crudas (índice: contenido):
{chr(10).join(f"  Fila {i}: {row}" for i, row in enumerate(raw_rows))}

Tu tarea: Identifica en qué número de fila (índice exacto, empezando en 0) se encuentran los VERDADEROS encabezados de las columnas de datos.
Los encabezados reales son los nombres de las columnas de la tabla de datos (ej: 'Fecha', 'Cantidad', 'Empleado', 'Importe', etc.).
Ignora filas que contengan solo el título del reporte, logos, fechas de generación, o celdas completamente vacías.

Responde SOLO con un número entero (ej: 0, 3, 4). Sin texto adicional."""

        response = llm.invoke(prompt)
        raw = response.content.strip()
        # Extraer el primer número del response
        import re
        match = re.search(r'\d+', raw)
        detected = int(match.group()) if match else 0
        # Sanity check: no saltar más de 20 filas
        return min(detected, 20)
    except Exception as e:
        print(f"Header detection error: {e}")
        return 0  # Fallback: asumir fila 0


async def _ask_llm_for_schema(sample_rows: list, columns: list, filename: str) -> dict:
    """
    PASS 2 — Generación del esquema de UI.
    Con el dataframe ya limpio y bien estructurado, la IA diseña los KPIs y gráficos.
    IMPORTANTE: los nombres de columna en 'kpis' y 'charts' deben coincidir EXACTAMENTE
    con los de la lista 'columns' proporcionada (misma capitalización y espacios).
    """
    try:
        llm = _get_llm()

        prompt = f"""Eres un analista de Business Intelligence. Analiza este dataset empresarial del archivo '{filename}'.

COLUMNAS DISPONIBLES (úsalas EXACTAMENTE con esta capitalización):
{columns}

MUESTRA DE DATOS (primeras filas):
{sample_rows}

Responde EXCLUSIVAMENTE con JSON válido (sin markdown, sin texto adicional).
Estructura exacta:
{{
  "origen": "nombre_area_snake_case",
  "dominio": "asistencia|rrhh|contabilidad|inventario|logistica|ventas|compras|calidad|produccion|otro",
  "color": "#hex_color",
  "icono": "emoji_representativo",
  "descripcion": "2 oraciones ejecutivas sobre qué contiene este dataset",
  "conclusion_ai": "Análisis ejecutivo de 3 oraciones: qué revelan los datos, qué destaca, qué preocupa",
  "columna_fecha": "nombre_columna_fecha_o_null",
  "recomendaciones": [
    "Recomendación estratégica 1 basada en los datos",
    "Recomendación estratégica 2 basada en los datos",
    "Recomendación estratégica 3 basada en los datos"
  ],
  "kpis": [
    {{"nombre": "Nombre Ejecutivo Capitalizado", "columna": "nombre_columna_exacto", "tipo": "suma|promedio|conteo|max|min", "unidad": "ud|horas|días|$|%|kg", "formato": "numero|porcentaje|moneda|dias", "icono": "emoji", "prioridad": 1, "descripcion": "1-2 oraciones: qué mide este KPI, qué significa en el negocio y qué indica si el valor es alto o bajo"}}
  ],
  "charts": [
    {{"type": "bar|bar_horizontal|line|area|pie|donut|composed|radar", "title": "Título descriptivo", "xKey": "columna_eje_x_exacto", "dataKey": "columna_numerica_exacta", "secondaryDataKey": null, "agregacion": "sum|avg|count|max|none", "descripcion": "Qué muestra este gráfico y por qué es relevante", "insight_ai": "Una oración interpretativa específica sobre los datos de este gráfico", "prioridad": 1}}
  ],
  "rankings": [
    {{"titulo": "Top 5 por Métrica", "columna_entidad": "columna_nombres", "columna_valor": "columna_numerica", "orden": "desc|asc", "descripcion": "Por qué este ranking es relevante", "top_n": 5}}
  ],
  "alertas_datos": [
    {{"tipo": "anomalia|tendencia|umbral", "mensaje": "Descripción concreta de la alerta", "severidad": "info|advertencia|critico"}}
  ]
}}

REGLAS:
1. KPIs: nombres EJECUTIVOS capitalizados (ej: "Total de Ausencias", NO "conteo columna_4"). Entre 4 y 6 KPIs.
2. Charts: usa TIPOS DIVERSOS, mínimo 2 tipos distintos. Usa bar_horizontal para rankings de personas/entidades. Usa donut para proporciones. Usa composed para combinar métricas.
3. agregacion: indica cómo agrupar ANTES de graficar. sum=totales, avg=promedio, count=frecuencias, none=datos ya agregados.
4. Rankings: incluye siempre 1-2 rankings relevantes cuando haya columnas de entidades (personas, productos, sectores).
5. Alertas: detecta outliers, concentraciones inusuales, valores extremos en los datos reales.
6. insight_ai: una oración específica interpretativa (ej: "El sector Inyección concentra el 43% de las horas extra").
7. Para ASISTENCIA: incluye ranking de faltas, ranking de horas extra, distribución por sector en un donut.
8. Para RRHH: distribución por área, ranking de antigüedad.
9. Para INVENTARIO: ranking de stock, productos críticos.
10. columna_fecha: identifica la columna de fechas/períodos si existe.
11. Las columnas en xKey, dataKey, columna DEBEN existir en la lista de COLUMNAS."""

        response = llm.invoke(prompt)
        raw = response.content.strip()
        if raw.startswith('```'):
            raw = raw.split('```')[1]
            if raw.startswith('json'):
                raw = raw[4:]
        return json.loads(raw.strip())
    except Exception as e:
        print(f"LLM schema error: {e}")
        # Fallback: config genérica
        return {
            "origen": filename.replace('.xlsx', '').replace('.csv', '').replace('_', ' ').title(),
            "dominio": "otro",
            "color": "#6366f1",
            "icono": "📊",
            "descripcion": f"Datos importados de {filename}",
            "conclusion_ai": "",
            "recomendaciones": [],
            "kpis": [],
            "rankings": [],
            "alertas_datos": [],
            "charts": [{"type": "bar", "title": "Datos", "xKey": columns[0] if columns else "id", "dataKey": columns[1] if len(columns) > 1 else columns[0] if columns else "valor", "descripcion": "Vista general de los datos", "agregacion": "none"}]
        }


# ── Endpoints ─────────────────────────────────────────────────────────────────────────────

@router.put("/param-mapping/{origen}")
def set_param_mapping(
    origen: str,
    body: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Guarda el mapping usuario-validado entre un KPI del módulo y un parámetro de empresa.
    Body: { "kpi_nombre": str, "param_key": str | null }
    Si param_key es null -> elimina el mapping de ese KPI.
    Se guarda en MetadatosGraficos.config_ui["param_mappings"].
    """
    tenant_id = get_tenant_context() or current_user.tenant_id
    kpi_nombre = body.get("kpi_nombre", "").strip()
    param_key  = body.get("param_key")  # puede ser None

    if not kpi_nombre:
        from fastapi import HTTPException
        raise HTTPException(status_code=422, detail="kpi_nombre es requerido")

    meta = db.query(MetadatosGraficos).filter(
        MetadatosGraficos.origen_datos == origen,
        MetadatosGraficos.tenant_id   == tenant_id,
    ).first()

    if not meta:
        from fastapi import HTTPException
        raise HTTPException(status_code=404, detail="Módulo no encontrado")

    # Clonar config_ui para evitar mutación en JSONB
    config = dict(meta.config_ui or {})
    mappings = dict(config.get("param_mappings", {}))

    if param_key is None:
        mappings.pop(kpi_nombre, None)   # eliminar mapping
    else:
        mappings[kpi_nombre] = param_key  # guardar/actualizar

    config["param_mappings"] = mappings
    meta.config_ui = config
    from sqlalchemy.orm.attributes import flag_modified
    flag_modified(meta, "config_ui")
    db.commit()

    return {"ok": True, "param_mappings": mappings}


@router.get("/origenes")
def list_origenes(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Lista módulos dinámicos del tenant.
    SOLO muestra módulos que tengan al menos 1 registro APROBADO en FactDinamica.
    Si no hay registros aprobados, el módulo NO aparece (está pendiente de auditoría).
    """
    tenant_id = get_tenant_context() or current_user.tenant_id

    # 1. Obtener todos los orígenes distintos con al menos un registro APROBADO
    origenes_aprobados = db.query(FactDinamica.origen_datos).filter(
        FactDinamica.tenant_id == tenant_id,
        FactDinamica.estado_validacion == "APROBADO"
    ).distinct().all()

    # Excluir módulos del núcleo estándar (Finanzas y Operaciones/Producción) que ya tienen páginas dedicadas
    core_keywords = {"finanz", "producc", "operac", "residuos"}
    origenes = [
        o[0] for o in origenes_aprobados
        if o[0] and not any(k in o[0].lower() for k in core_keywords)
    ]

    # 2. Obtener los MetadatosGraficos de esos orígenes
    metas = db.query(MetadatosGraficos).filter(
        MetadatosGraficos.tenant_id == tenant_id,
        MetadatosGraficos.origen_datos.in_(origenes)
    ).all()
    meta_map = {m.origen_datos: m for m in metas}

    result = []
    for origen in origenes:
        m = meta_map.get(origen)
        count = db.query(func.count(FactDinamica.id)).filter(
            FactDinamica.tenant_id == tenant_id,
            FactDinamica.origen_datos == origen,
            FactDinamica.estado_validacion == "APROBADO",
        ).scalar() or 0

        first_row = db.query(FactDinamica).filter(
            FactDinamica.tenant_id == tenant_id,
            FactDinamica.origen_datos == origen,
            FactDinamica.estado_validacion == "APROBADO",
        ).first()
        columnas = list(first_row.datos.keys()) if first_row and first_row.datos else []

        result.append({
            "origen": origen,
            "nombre_display": (m.nombre_display if m and m.nombre_display else capitalizeModuleName(origen)),
            "config_ui": m.config_ui if m else None,
            "registros": count,
            "updated_at": m.updated_at.isoformat() if m and m.updated_at else datetime.utcnow().isoformat(),
            "columnas": columnas,
        })
    return result


@router.patch("/origenes/{origen}/rename")
def rename_origen(
    origen: str,
    body: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Permite al usuario renombrar el nombre visible de un módulo dinámico."""
    tenant_id = get_tenant_context() or current_user.tenant_id
    nombre_nuevo = (body.get("nombre_display") or "").strip()
    if not nombre_nuevo:
        raise HTTPException(status_code=400, detail="El nombre no puede estar vacío")

    meta = db.query(MetadatosGraficos).filter(
        MetadatosGraficos.tenant_id == tenant_id,
        MetadatosGraficos.origen_datos == origen,
    ).first()

    if not meta:
        meta = MetadatosGraficos(
            tenant_id=tenant_id,
            origen_datos=origen,
            nombre_display=nombre_nuevo,
            config_ui={"dominio": "otro", "color": "#6366f1", "kpis": [], "charts": [], "rankings": []}
        )
        db.add(meta)
    else:
        meta.nombre_display = nombre_nuevo

    db.commit()
    return {"origen": origen, "nombre_display": nombre_nuevo}


@router.post("/origenes/{origen}/regenerate")
async def regenerate_module_config(
    origen: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Regenera el config_ui (análisis IA, KPIs, gráficos) para un módulo
    que ya tiene datos en FactDinamica, sin necesidad de re-subir el Excel.
    Útil cuando el MetadatosGraficos está desactualizado o fue generado con slug incorrecto.
    """
    from ..tasks.etl_tasks import process_dynamic_hook_task

    tenant_id = get_tenant_context() or current_user.tenant_id

    filas = db.query(FactDinamica).filter(
        FactDinamica.tenant_id == tenant_id,
        FactDinamica.origen_datos == origen,
    ).limit(100).all()

    if not filas:
        raise HTTPException(status_code=404, detail=f"No hay datos para el origen '{origen}'")

    raw_rows = [f.datos for f in filas if f.datos]

    # Despachar como tarea Celery (reemplaza el threading.Thread antipatrón)
    process_dynamic_hook_task.delay(
        raw_rows=raw_rows,
        sheet_name=origen,
        module_type="otro",
        tenant_id=tenant_id,
        id_carga=0,
    )

    return {"status": "regenerating", "origen": origen, "registros": len(raw_rows)}






@router.get("/report/{origen}")
async def generate_dynamic_report(
    origen: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Genera un reporte ejecutivo con arquitectura RAG para un módulo dinámico.

    Arquitectura RAG:
    1. RETRIEVE  → Busca MetadatosGraficos (config_ui: KPIs, conclusión, recomendaciones)
                    + FactDinamica (todos los registros reales del módulo)
    2. AUGMENT   → Construye un contexto grounded con estadísticas reales calculadas
    3. GENERATE  → Gemini genera el reporte basándose SOLO en datos reales (no alucina)
    """
    tenant_id = get_tenant_context() or current_user.tenant_id

    # ── 1. RETRIEVE ──────────────────────────────────────────────────────────
    meta = db.query(MetadatosGraficos).filter(
        MetadatosGraficos.tenant_id == tenant_id,
        MetadatosGraficos.origen_datos == origen,
    ).first()

    config_ui = meta.config_ui if meta else {}
    filas = db.query(FactDinamica).filter(
        FactDinamica.tenant_id == tenant_id,
        FactDinamica.origen_datos == origen,
    ).all()

    raw_data = [f.datos for f in filas]

    # ── 2. AUGMENT — construir contexto estadístico ───────────────────────────
    import statistics as stats_lib

    def col_values(key: str) -> list:
        vals = []
        for row in raw_data:
            try:
                v = float(row.get(key, ''))
                vals.append(v)
            except (ValueError, TypeError):
                pass
        return vals

    kpis_config = config_ui.get('kpis', [])
    kpis_ctx = []
    for kpi in kpis_config:
        col = kpi.get('columna', '')
        tipo = kpi.get('tipo', 'suma')
        vals = col_values(col)
        if not vals:
            continue
        if tipo == 'suma':
            result = sum(vals)
        elif tipo == 'promedio':
            result = stats_lib.mean(vals)
        elif tipo == 'max':
            result = max(vals)
        elif tipo == 'conteo':
            result = len(vals)
        else:
            result = sum(vals)
        kpis_ctx.append(
            f"- {kpi.get('nombre', col)}: {round(result, 2)} {kpi.get('unidad', '')}"
        )

    # Muestra representativa de datos (primeras 25 filas)
    sample = raw_data[:25]
    sample_str = json.dumps(sample, default=str, ensure_ascii=False, indent=2)[:5000]

    kpis_txt = "\n".join(kpis_ctx) if kpis_ctx else "Sin KPIs configurados"
    conclusion = config_ui.get('conclusion_ai', '')
    recomendaciones = config_ui.get('recomendaciones', [])
    recomendaciones_txt = "\n".join(f"- {r}" for r in recomendaciones) if recomendaciones else ""
    descripcion = config_ui.get('descripcion', '')
    nombre_modulo = capitalizeModuleName(origen)

    # ── 3. GENERATE — prompt grounded ────────────────────────────────────────
    prompt = f"""Sos un consultor senior de BizLens AI. Generá un REPORTE EJECUTIVO profesional sobre el módulo "{nombre_modulo}".

INSTRUCCIÓN CRÍTICA — ARQUITECTURA RAG:
- Construí el análisis ÚNICAMENTE con los datos reales que te proporcionamos.
- NO inventes datos, cifras ni tendencias que no estén en el contexto.
- Si no tenés datos suficientes para una sección, indicalo brevemente.

═══ CONTEXTO REAL DEL MÓDULO ═══

DESCRIPCIÓN: {descripcion}

KPIs CALCULADOS (datos reales):
{kpis_txt}

REGISTROS TOTALES: {len(raw_data)}

MUESTRA DE DATOS REALES ({min(25, len(raw_data))} de {len(raw_data)} registros):
{sample_str}

ANÁLISIS PREVIO DE IA:
{conclusion}

RECOMENDACIONES PREVIAS:
{recomendaciones_txt}

═══ ESTRUCTURA DEL REPORTE (Markdown) ═══

## Reporte Ejecutivo — {nombre_modulo}

### Resumen General
(2-3 oraciones sobre el estado actual del módulo basadas en los datos reales)

### Indicadores Clave
(Analizá cada KPI del módulo: qué significa el valor, si es bueno o malo, por qué)

### Hallazgos Principales
(3-5 hallazgos concretos extraídos de los datos reales, con números específicos)

### Patrones y Distribución
(Describí qué patrones ves en los datos: concentraciones, outliers, tendencias)

### Análisis de Riesgos
(Qué riesgos o alertas identificás en base a los datos)

### Recomendaciones Ejecutivas
1. (Primera recomendación accionable — específica y basada en los datos)
2. (Segunda recomendación)
3. (Tercera recomendación)

### Conclusión
(Síntesis ejecutiva de 2-3 oraciones)

Respondé SOLO con el Markdown del reporte, sin explicaciones adicionales.
"""

    try:
        llm = _get_llm()
        response = llm.invoke(prompt)
        content = response.content if hasattr(response, 'content') else str(response)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error al generar reporte: {e}")

    return {
        "origen": origen,
        "nombre": nombre_modulo,
        "content": content,
        "registros": len(raw_data),
        "kpis": kpis_config,
    }


# build_schema_prompt fue movido a app/prompts/etl_prompts.py
# para eliminar el import circular etl_engine → dynamic_router → etl_engine.
# Se mantiene el import aquí para compatibilidad con cualquier código que lo importe desde este módulo.
from ..prompts.etl_prompts import build_schema_prompt  # noqa: F401


def _build_schema_prompt_compat(columns: list, sample_rows: list, filename: str, module_type: str = "", parametros: dict = None) -> str:  # pragma: no cover
    """Alias de compatibilidad — usar build_schema_prompt directamente."""
    columns_str = json.dumps(columns)
    sample_str  = json.dumps(sample_rows[:8], default=str, ensure_ascii=False)[:4000]
    context = f"(módulo de negocio: {module_type})" if module_type else ""

    # Inyectar parámetros de empresa si están disponibles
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
        '    {"nombre": "Nombre Ejecutivo Capitalizado", "columna": "nombre_columna_exacto", "tipo": "suma|promedio|conteo|max|min", "unidad": "ud|horas|días|$|%|kg", "formato": "numero|porcentaje|moneda|dias", "icono": "emoji", "prioridad": 1}\n'
        '  ],\n'
        '  "charts": [\n'
        '    {"type": "bar|bar_horizontal|line|area|pie|donut|composed|radar", "title": "Título descriptivo", "xKey": "columna_eje_x_exacto", "dataKey": "columna_numerica_exacta", "secondaryDataKey": null, "agregacion": "sum|avg|count|max|none", "descripcion": "Qué muestra este gráfico y por qué es relevante", "insight_ai": "Una oración interpretativa específica sobre los datos de este gráfico", "prioridad": 1}\n'
        '  ],\n'
        '  "rankings": [\n'
        '    {"titulo": "Top 5 por Métrica", "columna_entidad": "columna_nombres", "columna_valor": "columna_numerica", "orden": "desc|asc", "descripcion": "Por qué este ranking es relevante", "top_n": 5}\n'
        '  ],\n'
        '  "alertas_datos": [\n'
        '    {"tipo": "anomalia|tendencia|umbral", "mensaje": "Descripción concreta de la alerta", "severidad": "info|advertencia|critico"}\n'
        '  ]\n'
        "}\n\n"
        "REGLAS OBLIGATORIAS:\n"
        "1. nombre_modulo: nombre corto en español, máximo 4 palabras (ej: 'Control de Asistencia', 'Logística de Envíos').\n"
        "2. KPIs: nombres EJECUTIVOS capitalizados (ej: 'Total de Ausencias', NO 'conteo columna_4'). Entre 4 y 6 KPIs.\n"
        "3. Charts: usa TIPOS DIVERSOS, mínimo 2 tipos distintos. Usa bar_horizontal para rankings. Usa donut para proporciones. Usa composed para combinar.\n"
        "4. agregacion: sum=totales, avg=promedios, count=frecuencias, none=datos ya agregados.\n"
        "5. CRÍTICO: NUNCA uses columnas de ID, Legajo, código interno o número de empleado como dataKey. Solo columnas de valores de negocio o usa count.\n"
        "6. Si no hay columna numérica clara para dataKey, usa agregacion='count' y dataKey='conteo'.\n"
        "7. Rankings: incluye 1-2 rankings con entidades relevantes (personas, sectores, productos).\n"
        "8. insight_ai: interpretación específica del gráfico (ej: 'El sector Inyección concentra el 43% de las horas extra').\n"
        "9. Para ASISTENCIA: donut de distribución por sector (count), ranking de ausentismo, bar de horas trabajadas.\n"
        "10. Para RRHH: distribución por área (count), ranking de antigüedad.\n"
        "11. Para INVENTARIO: ranking de stock, bar de productos críticos.\n"
        "12. columna_fecha: identifica la columna de fechas/períodos si existe.\n"
        "13. xKey, dataKey, columna DEBEN existir exactamente en la lista de COLUMNAS disponibles.\n"
        "14. Máximo 4 charts. Que sean claros y sin superposición. Para donut/pie: máximo 6 categorías."
    )


def capitalizeModuleName(name: str) -> str:
    """Capitaliza cada palabra del nombre del módulo."""
    return ' '.join(w.capitalize() for w in name.replace('_', ' ').replace('-', ' ').split())


@router.get("/all-modules-context")
def get_all_modules_context(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Devuelve un resumen consolidado de TODOS los módulos dinámicos del tenant.
    Usado por Reportes para enriquecer el contexto RAG con datos reales de todos
    los módulos subidos (asistencia, logística, calidad, etc.).
    """
    tenant_id = get_tenant_context() or current_user.tenant_id

    metas = db.query(MetadatosGraficos).filter(
        MetadatosGraficos.tenant_id == tenant_id
    ).all()

    result = []
    for m in metas:
        config_ui = m.config_ui or {}
        filas = db.query(FactDinamica).filter(
            FactDinamica.tenant_id == tenant_id,
            FactDinamica.origen_datos == m.origen_datos,
        ).limit(50).all()

        # Si no hay filas de FactDinamica, el módulo fue borrado — omitir
        if not filas:
            continue

        raw_sample = [f.datos for f in filas]
        sample_str = json.dumps(raw_sample[:10], default=str, ensure_ascii=False)[:2000]

        result.append({
            "origen": m.origen_datos,
            "nombre": m.nombre_display or capitalizeModuleName(m.origen_datos),
            "descripcion": config_ui.get('descripcion', ''),
            "conclusion_ai": config_ui.get('conclusion_ai', ''),
            "recomendaciones": config_ui.get('recomendaciones', []),
            "kpis": config_ui.get('kpis', []),
            "registros": len(raw_sample),
            "muestra": sample_str,
            "updated_at": m.updated_at.isoformat() if m.updated_at else None,
        })

    return result



@router.get("/auto-alerts")
def get_auto_alerts(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Genera alertas automáticas basadas en los KPIs de los módulos dinámicos.

    Para cada módulo:
    1. Calcula el valor real del KPI con los datos de FactDinamica
    2. Compara contra umbrales inteligentes (percentil 10/90)
    3. Si el valor está fuera del rango esperado → genera alerta

    Tipos de alerta: critico (rojo), advertencia (amarillo), info (azul)
    """
    tenant_id = get_tenant_context() or current_user.tenant_id
    import statistics as stats_lib

    metas = db.query(MetadatosGraficos).filter(
        MetadatosGraficos.tenant_id == tenant_id
    ).all()

    alerts = []
    for m in metas:
        config_ui = m.config_ui or {}
        kpis_config = config_ui.get('kpis', [])
        if not kpis_config:
            continue

        filas = db.query(FactDinamica).filter(
            FactDinamica.tenant_id == tenant_id,
            FactDinamica.origen_datos == m.origen_datos,
        ).all()
        raw_data = [f.datos for f in filas]
        if not raw_data:
            continue

        nombre_modulo = ' '.join(w.capitalize() for w in m.origen_datos.replace('_', ' ').split())

        for kpi in kpis_config:
            col = kpi.get('columna', '')
            tipo = kpi.get('tipo', 'suma')
            nombre_kpi = kpi.get('nombre', col)
            unidad = kpi.get('unidad', '')

            vals = []
            for row in raw_data:
                try:
                    vals.append(float(row.get(col, '')))
                except (ValueError, TypeError):
                    pass
            if len(vals) < 3:
                continue

            if tipo == 'suma':       current_val = sum(vals)
            elif tipo == 'promedio': current_val = stats_lib.mean(vals)
            elif tipo == 'max':      current_val = max(vals)
            else:                    current_val = len(vals)

            # Umbrales inteligentes basados en distribución
            sorted_vals = sorted(vals)
            sorted_vals[max(0, int(len(sorted_vals) * 0.10))]
            sorted_vals[min(len(sorted_vals) - 1, int(len(sorted_vals) * 0.90))]
            mean_val = stats_lib.mean(vals)
            std_val = stats_lib.stdev(vals) if len(vals) > 1 else 0

            # Detectar anomalías (valor por encima de media + 2σ o por debajo de media - 2σ)
            upper_threshold = mean_val + 2 * std_val
            lower_threshold = mean_val - 2 * std_val

            # Para tipo suma o promedio: alertar si el valor actual está muy bajo
            avg_per_row = current_val / len(raw_data) if tipo == 'suma' else current_val

            if std_val > 0 and avg_per_row < lower_threshold:
                alerts.append({
                    "modulo": m.origen_datos,
                    "modulo_nombre": nombre_modulo,
                    "kpi": nombre_kpi,
                    "severidad": "critico",
                    "titulo": f"{nombre_modulo}: {nombre_kpi} por debajo del umbral",
                    "descripcion": f"El valor actual ({round(avg_per_row, 2)} {unidad}) está significativamente por debajo del promedio histórico ({round(mean_val, 2)} {unidad}). Umbral mínimo: {round(lower_threshold, 2)}.",
                    "valor": round(avg_per_row, 2),
                    "umbral": round(lower_threshold, 2),
                    "tipo": "bajo",
                })
            elif std_val > 0 and avg_per_row > upper_threshold:
                alerts.append({
                    "modulo": m.origen_datos,
                    "modulo_nombre": nombre_modulo,
                    "kpi": nombre_kpi,
                    "severidad": "advertencia",
                    "titulo": f"{nombre_modulo}: {nombre_kpi} elevado",
                    "descripcion": f"El valor actual ({round(avg_per_row, 2)} {unidad}) supera el umbral superior ({round(upper_threshold, 2)} {unidad}).",
                    "valor": round(avg_per_row, 2),
                    "umbral": round(upper_threshold, 2),
                    "tipo": "alto",
                })

        # Alerta si el módulo no tiene datos recientes (> 30 días)
        if m.updated_at:
            from datetime import datetime, timedelta, timezone
            now = datetime.now(timezone.utc)
            last_update = m.updated_at if m.updated_at.tzinfo else m.updated_at.replace(tzinfo=timezone.utc)
            days_old = (now - last_update).days
            if days_old > 30:
                alerts.append({
                    "modulo": m.origen_datos,
                    "modulo_nombre": nombre_modulo,
                    "kpi": "Actualización",
                    "severidad": "info",
                    "titulo": f"{nombre_modulo}: datos desactualizados",
                    "descripcion": f"Los datos del módulo no se actualizan desde hace {days_old} días.",
                    "valor": days_old,
                    "umbral": 30,
                    "tipo": "desactualizado",
                })

    return {"alertas": alerts, "total": len(alerts)}


@router.get("/historico/{origen}")
def get_historico(
    origen: str,
    limit: int = 6,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Devuelve comparación histórica de KPIs por períodos de carga.
    Agrupa los registros de FactDinamica por fecha de carga y calcula KPIs
    para cada período, permitiendo comparar evolución entre meses.
    """
    tenant_id = get_tenant_context() or current_user.tenant_id
    import re
    import statistics as stats_lib
    from collections import defaultdict

    meta = db.query(MetadatosGraficos).filter(
        MetadatosGraficos.tenant_id == tenant_id,
        MetadatosGraficos.origen_datos == origen,
    ).first()

    config_ui = meta.config_ui if meta else {}
    kpis_config = config_ui.get('kpis', [])

    # Columna fecha detectada por Gemini al momento de ingestión
    columna_fecha = config_ui.get('columna_fecha') or None

    filas = db.query(FactDinamica).filter(
        FactDinamica.tenant_id == tenant_id,
        FactDinamica.origen_datos == origen,
    ).order_by(FactDinamica.id.asc()).all()

    if not filas:
        return {"periodos": [], "kpis_config": kpis_config, "agrupado_por": "sin_datos"}

    raw_data = [f.datos for f in filas]

    # ── Helpers para parsear fechas con múltiples formatos ──────────────────
    def parse_fecha(val: str):
        """Intenta parsear una cadena a datetime. Devuelve None si falla."""
        if not val or str(val).strip() in ('', 'nan', 'None'):
            return None
        val = str(val).strip()
        # Formatos comunes en Argentina/Latinoamérica
        for fmt in ('%d/%m/%Y', '%d-%m-%Y', '%Y-%m-%d', '%Y/%m/%d',
                    '%d/%m/%y', '%d-%m-%y', '%B %Y', '%b %Y',
                    '%m/%Y', '%Y', '%d %B %Y', '%d %b %Y'):
            try:
                return datetime.strptime(val, fmt)
            except ValueError:
                pass
        # Intentar con solo año (ej: "2024")
        if re.match(r'^\d{4}$', val):
            try:
                return datetime(int(val), 1, 1)
            except Exception:
                pass
        return None

    def get_periodo_label(dt: datetime, has_day: bool) -> str:
        """Genera etiqueta legible: 'Ene 2024' si tiene día, solo '2024' si solo año."""
        if has_day:
            meses = ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic']
            return f"{meses[dt.month - 1]} {dt.year}"
        return str(dt.year)

    def calc_kpi(vals: list, tipo: str) -> float:
        if not vals:
            return 0.0
        if tipo == 'suma':     return round(sum(vals), 2)
        if tipo == 'promedio': return round(stats_lib.mean(vals), 2)
        if tipo == 'max':      return round(max(vals), 2)
        return round(len(vals), 2)

    # ── Estrategia 1: Agrupación real por Mes/Año usando columna_fecha ───────
    if columna_fecha and columna_fecha in (raw_data[0] if raw_data else {}):
        # Detectar si los valores tienen día o solo mes/año
        sample_vals = [str(r.get(columna_fecha, '')) for r in raw_data[:20] if r.get(columna_fecha)]
        has_day = any(re.search(r'\d{1,2}[/\-]\d{1,2}[/\-]\d{2,4}', v) for v in sample_vals)

        grupos: dict = defaultdict(list)
        sin_fecha = []
        for row in raw_data:
            val_fecha = str(row.get(columna_fecha, '')).strip()
            dt = parse_fecha(val_fecha)
            if dt:
                # Normalizar al primer día del mes para agrupar correctamente
                key = datetime(dt.year, dt.month, 1)
                grupos[key].append(row)
            else:
                sin_fecha.append(row)

        if grupos:
            # Ordenar por fecha real ascendente
            sorted_keys = sorted(grupos.keys())
            # Si hay demasiados períodos, tomar los últimos `limit`
            if len(sorted_keys) > limit:
                sorted_keys = sorted_keys[-limit:]

            periodos = []
            for key in sorted_keys:
                chunk = grupos[key]
                label = get_periodo_label(key, has_day)
                kpi_vals: dict = {}
                for kpi in kpis_config:
                    col = kpi.get('columna', '')
                    vals = []
                    for row in chunk:
                        try:
                            vals.append(float(row.get(col, '')))
                        except (ValueError, TypeError):
                            pass
                    if not vals:
                        continue
                    kpi_vals[kpi.get('nombre', col)] = calc_kpi(vals, kpi.get('tipo', 'suma'))
                periodos.append({'periodo': label, 'registros': len(chunk), **kpi_vals})

            return {
                'origen': origen,
                'periodos': periodos,
                'kpis_config': kpis_config,
                'columna_fecha': columna_fecha,
                'agrupado_por': 'mes_anio',
                'sin_fecha': len(sin_fecha),
            }

    # ── Estrategia 2: Fallback — Auto-detección de columna fecha ────────────
    # Si config_ui no tiene columna_fecha, intentamos detectarla en los datos
    if raw_data:
        posibles_cols = [k for k in raw_data[0].keys()
                         if any(p in k.lower() for p in ('fecha', 'date', 'dia', 'mes', 'periodo', 'month', 'year', 'año'))]
        for col_cand in posibles_cols:
            sample_vals = [str(r.get(col_cand, '')) for r in raw_data[:30] if r.get(col_cand)]
            parsed = [parse_fecha(v) for v in sample_vals]
            parsed = [p for p in parsed if p is not None]
            if len(parsed) >= min(5, len(sample_vals) // 2):
                # Columna de fecha encontrada dinámicamente — agrupar por mes/año
                grupos2: dict = defaultdict(list)
                for row in raw_data:
                    val = str(row.get(col_cand, '')).strip()
                    dt = parse_fecha(val)
                    if dt:
                        key = datetime(dt.year, dt.month, 1)
                        grupos2[key].append(row)

                if grupos2 and len(grupos2) >= 2:
                    sorted_keys2 = sorted(grupos2.keys())[-limit:]
                    meses_es = ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic']
                    periodos = []
                    for key in sorted_keys2:
                        chunk = grupos2[key]
                        label = f"{meses_es[key.month-1]} {key.year}"
                        kpi_vals = {}
                        for kpi in kpis_config:
                            col_k = kpi.get('columna', '')
                            vals = []
                            for row in chunk:
                                try:
                                    vals.append(float(row.get(col_k, '')))
                                except (ValueError, TypeError):
                                    pass
                            if vals:
                                kpi_vals[kpi.get('nombre', col_k)] = calc_kpi(vals, kpi.get('tipo', 'suma'))
                        periodos.append({'periodo': label, 'registros': len(chunk), **kpi_vals})
                    return {
                        'origen': origen,
                        'periodos': periodos,
                        'kpis_config': kpis_config,
                        'columna_fecha': col_cand,
                        'agrupado_por': 'mes_anio_autodetectado',
                    }
                break

    # ── Estrategia 3: Fallback final — bloques cronológicos arbitrarios ──────
    total = len(filas)
    chunk_size = max(1, total // min(limit, total))
    periodos = []
    for i in range(0, total, chunk_size):
        chunk = [f.datos for f in filas[i:i + chunk_size]]
        label = f"Carga {len(periodos) + 1}"
        kpi_vals = {}
        for kpi in kpis_config:
            col = kpi.get('columna', '')
            vals = []
            for row in chunk:
                try:
                    vals.append(float(row.get(col, '')))
                except (ValueError, TypeError):
                    pass
            if vals:
                kpi_vals[kpi.get('nombre', col)] = calc_kpi(vals, kpi.get('tipo', 'suma'))
        periodos.append({'periodo': label, 'registros': len(chunk), **kpi_vals})
        if len(periodos) >= limit:
            break

    return {
        'origen': origen,
        'periodos': periodos,
        'kpis_config': kpis_config,
        'columna_fecha': None,
        'agrupado_por': 'bloques_arbitrarios',
    }


@router.get("/datos/{origen}")
def get_datos(

    origen: str,
    limit: int = 200,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Retorna los datos de un origen específico para graficar."""
    tenant_id = get_tenant_context() or current_user.tenant_id

    rows = db.query(FactDinamica).filter(
        FactDinamica.tenant_id == tenant_id,
        FactDinamica.origen_datos == origen,
        FactDinamica.estado_validacion == "APROBADO",
    ).order_by(FactDinamica.fecha_registro.desc()).limit(limit).all()

    def _normalize_row(row: dict) -> dict:
        """Convierte claves numéricas ('0','1'...) a 'Col 1','Col 2'... para legibilidad."""
        if not row:
            return row
        keys = list(row.keys())
        # Detectar si TODAS las claves son numéricas
        if all(str(k).isdigit() for k in keys):
            return {f"Col {int(k)+1}": v for k, v in row.items()}
        return row

    return {
        "origen": origen,
        "total": len(rows),
        "datos": [_normalize_row(r.datos) for r in rows]
    }


@router.get("/config-ui/{origen}")
def get_config_ui(
    origen: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Retorna la configuración de UI generada por IA para un origen."""
    tenant_id = get_tenant_context() or current_user.tenant_id

    meta = db.query(MetadatosGraficos).filter(
        MetadatosGraficos.tenant_id == tenant_id,
        MetadatosGraficos.origen_datos == origen
    ).first()

    if not meta:
        raise HTTPException(status_code=404, detail=f"No hay configuración para '{origen}'.")

    return meta.config_ui


@router.get("/kpis")
def get_dynamic_kpis(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Retorna todos los KPIs dinámicos del tenant para inyectar en el Dashboard."""
    tenant_id = get_tenant_context() or current_user.tenant_id

    metas = db.query(MetadatosGraficos).filter(
        MetadatosGraficos.tenant_id == tenant_id
    ).all()

    all_kpis = []
    rows_cache: dict = {}
    for meta in metas:
        config = meta.config_ui or {}
        kpis = config.get('kpis', [])
        if not kpis:
            continue
        # Cargar filas UNA SOLA VEZ por módulo
        if meta.origen_datos not in rows_cache:
            rows_cache[meta.origen_datos] = db.query(FactDinamica).filter(
                FactDinamica.tenant_id == tenant_id,
                FactDinamica.origen_datos == meta.origen_datos,
                FactDinamica.estado_validacion == "APROBADO",
            ).all()
        rows = rows_cache[meta.origen_datos]

        for kpi in kpis:
            values = []
            col = kpi.get('columna', '')
            for row in rows:
                val = row.datos.get(col) if row.datos else None
                if val is not None:
                    try:
                        values.append(float(val))
                    except (ValueError, TypeError):
                        pass

            tipo = kpi.get('tipo', 'conteo')
            if tipo == 'suma' and values:
                valor = round(sum(values), 2)
            elif tipo == 'promedio' and values:
                valor = round(sum(values) / len(values), 2)
            elif tipo == 'max' and values:
                valor = max(values)
            elif tipo == 'min' and values:
                valor = min(values)
            elif tipo == 'conteo':
                valor = len(rows)
            else:
                valor = len(values)

            all_kpis.append({
                'nombre':  kpi.get('nombre', 'KPI'),
                'valor':   valor,
                'unidad':  kpi.get('unidad', ''),
                'origen':  meta.origen_datos,
                'icono':   kpi.get('icono') or config.get('icono', '📊'),
                'color':   config.get('color', '#6366f1'),
            })

    return all_kpis



@router.get("/resumen")
def get_resumen(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Resumen de todos los módulos del tenant: BI Dinámico + ETL normal.
    Alimenta el panel de tabs de la página Módulos Empresariales.
    """
    tenant_id = get_tenant_context() or current_user.tenant_id

    # Módulos BI dinámico (archivos subidos directamente)
    metas = db.query(MetadatosGraficos).filter(
        MetadatosGraficos.tenant_id == tenant_id
    ).order_by(MetadatosGraficos.updated_at.desc()).all()

    modulos_bi = []
    for m in metas:
        count = db.query(func.count(FactDinamica.id)).filter(
            FactDinamica.tenant_id == tenant_id,
            FactDinamica.origen_datos == m.origen_datos
        ).scalar() or 0
        modulos_bi.append({
            "origen":     m.origen_datos,
            "config_ui":  m.config_ui,
            "registros":  count,
            "fuente":     "bi_dinamico",
            "updated_at": m.updated_at.isoformat() if m.updated_at else None,
        })

    # Categorías del ETL normal (métricas estructuradas)
    from sqlalchemy import distinct
    etl_rows = db.query(
        FactMetricasDinamicas.categoria,
        func.count(FactMetricasDinamicas.id).label("total"),
        func.max(FactMetricasDinamicas.created_at).label("ultima")
    ).filter(
        FactMetricasDinamicas.tenant_id == tenant_id
    ).group_by(FactMetricasDinamicas.categoria).all()

    categorias_etl = [
        {
            "origen":     row.categoria,
            "registros":  row.total,
            "fuente":     "etl_normal",
            "updated_at": row.ultima.isoformat() if row.ultima else None,
        }
        for row in etl_rows
    ]

    return {
        "modulos_bi":      modulos_bi,
        "categorias_etl":  categorias_etl,
        "total_origenes":  len(modulos_bi) + len(categorias_etl),
    }


@router.get("/metricas")
def get_metricas(
    categoria: str,
    desde: Optional[str] = None,
    hasta: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Lista de métricas estructuradas para una categoría ETL.
    ?categoria=operaciones&desde=2025-01&hasta=2025-06
    """
    tenant_id = get_tenant_context() or current_user.tenant_id
    import calendar
    from datetime import date as date_cls

    q = db.query(FactMetricasDinamicas).filter(
        FactMetricasDinamicas.tenant_id == tenant_id,
        FactMetricasDinamicas.categoria == categoria,
    )
    if desde:
        try:
            p = desde.split("-")
            q = q.filter(FactMetricasDinamicas.fecha >= date_cls(int(p[0]), int(p[1]), 1))
        except Exception:
            pass
    if hasta:
        try:
            p = hasta.split("-")
            last = calendar.monthrange(int(p[0]), int(p[1]))[1]
            q = q.filter(FactMetricasDinamicas.fecha <= date_cls(int(p[0]), int(p[1]), last))
        except Exception:
            pass

    rows = q.order_by(FactMetricasDinamicas.fecha.desc()).limit(500).all()

    from collections import defaultdict
    grouped: dict = defaultdict(list)
    for r in rows:
        grouped[r.nombre_metrica].append({
            "fecha": r.fecha.isoformat(),
            "valor": float(r.valor_numerico) if r.valor_numerico is not None else None,
            "unidad": r.unidad,
        })

    return {
        "categoria": categoria,
        "metricas": [
            {"nombre": nombre, "unidad": pts[0]["unidad"] if pts else "", "puntos": pts}
            for nombre, pts in grouped.items()
        ]
    }


@router.get("/series/{nombre_metrica}")
def get_serie_temporal(
    nombre_metrica: str,
    categoria: str,
    agrupacion: str = "mes",
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Serie temporal de una métrica agrupada por mes.
    Alimenta directamente los SparklineWidgets del frontend.
    """
    tenant_id = get_tenant_context() or current_user.tenant_id

    rows = db.query(FactMetricasDinamicas).filter(
        FactMetricasDinamicas.tenant_id == tenant_id,
        FactMetricasDinamicas.categoria == categoria,
        FactMetricasDinamicas.nombre_metrica == nombre_metrica,
    ).order_by(FactMetricasDinamicas.fecha.asc()).limit(200).all()

    if agrupacion == "mes":
        from collections import defaultdict
        monthly: dict = defaultdict(list)
        for r in rows:
            key = r.fecha.strftime("%Y-%m")
            if r.valor_numerico is not None:
                monthly[key].append(float(r.valor_numerico))
        serie = [
            {"fecha": mes, "valor": round(sum(v) / len(v), 4)}
            for mes, v in sorted(monthly.items()) if v
        ]
    else:
        serie = [
            {"fecha": r.fecha.isoformat(), "valor": float(r.valor_numerico) if r.valor_numerico else 0}
            for r in rows
        ]

    tendencia = None
    if len(serie) >= 2:
        ult, pen = serie[-1]["valor"], serie[-2]["valor"]
        if pen and pen != 0:
            tendencia = round((ult - pen) / abs(pen) * 100, 1)

    return {
        "nombre_metrica": nombre_metrica,
        "categoria":      categoria,
        "agrupacion":     agrupacion,
        "serie":          serie,
        "tendencia_pct":  tendencia,
        "ultimo_valor":   serie[-1]["valor"] if serie else None,
        "unidad":         rows[0].unidad if rows else "",
    }


@router.post("/upload")
async def upload_dynamic_file(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("gerente", "superadmin_tenant", "superadmin_global"))
):
    """
    Sube un archivo CSV/Excel desconocido.
    Usa ingesta de doble pasada con IA:
      PASS 1: Detecta en qué fila empiezan los encabezados reales (tolera títulos, celdas fusionadas, etc.)
      PASS 2: Lee el archivo limpio desde esa fila y genera la config de UI (KPIs + gráficos).
    """
    tenant_id = get_tenant_context() or current_user.tenant_id
    content = await file.read()
    filename = file.filename or "datos.csv"
    return await _process_dynamic_content(content, filename, tenant_id, db, background_tasks)


@router.post("/vectorize/{origen}")
async def vectorize_existing_module(
    origen: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("gerente", "superadmin_tenant", "superadmin_global")),
):
    """
    Re-vectoriza un módulo dinámico ya existente en pgvector para el chat RAG.
    Útil para módulos subidos antes de que esta feature existiera.
    """
    from ..etl.dynamic_hook import _vectorize_dynamic_module

    tenant_id = get_tenant_context() or current_user.tenant_id

    meta = db.query(MetadatosGraficos).filter(
        MetadatosGraficos.tenant_id == tenant_id,
        MetadatosGraficos.origen_datos == origen,
    ).first()

    filas = db.query(FactDinamica).filter(
        FactDinamica.tenant_id == tenant_id,
        FactDinamica.origen_datos == origen,
    ).all()

    raw_rows = [f.datos for f in filas]
    if not raw_rows:
        raise HTTPException(status_code=400, detail="El módulo no tiene filas de datos.")

    try:
        await _vectorize_dynamic_module(
            origen=origen,
            config_ui=meta.config_ui if meta else {},
            raw_rows=raw_rows,
            tenant_id=tenant_id,
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error vectorizando: {e}")

    return {
        "ok": True,
        "origen": origen,
        "documentos_vectorizados": len(raw_rows),
        "mensaje": f"Módulo '{origen}' vectorizado correctamente. Ya disponible en el chat.",
    }

@router.post("/process-draft/{file_id}")
async def process_dynamic_draft(
    file_id: int,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("gerente", "superadmin_tenant", "superadmin_global"))
):
    """
    Procesa un archivo ya guardado en los drafts como un módulo de BI dinámico.
    """
    from sqlalchemy import or_

    from ..models import StoredFile
    tenant_id = get_tenant_context() or current_user.tenant_id
    stored = db.query(StoredFile).filter(
        StoredFile.id == file_id,
        or_(StoredFile.tenant_id == tenant_id, StoredFile.tenant_id.is_(None))
    ).first()

    if not stored:
        raise HTTPException(status_code=404, detail="Borrador no encontrado")
    if not os.path.exists(stored.ruta_archivo):
        raise HTTPException(status_code=404, detail="El archivo físico ya no existe")

    with open(stored.ruta_archivo, "rb") as f:
        content = f.read()

    return await _process_dynamic_content(content, stored.nombre_archivo, tenant_id, db, background_tasks)

async def _process_dynamic_content(
    content: bytes,
    filename: str,
    tenant_id: int,
    db: Session,
    background_tasks: BackgroundTasks
):
    is_excel = filename.endswith(('.xlsx', '.xls'))

    # ── PASS 1: Leer las primeras 25 filas SIN asumir encabezado ─────────────
    try:
        if is_excel:
            df_raw = pd.read_excel(io.BytesIO(content), header=None, nrows=25)
        else:
            try:
                df_raw = pd.read_csv(io.BytesIO(content), header=None, nrows=25, sep=None, engine='python')
            except Exception:
                df_raw = pd.read_csv(io.BytesIO(content), header=None, nrows=25)
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Error leyendo archivo: {e}")

    if df_raw.empty:
        raise HTTPException(status_code=400, detail="El archivo está vacío.")

    # Convertir filas crudas a listas legibles para la IA
    raw_rows = [
        [str(v) if pd.notna(v) else '' for v in row]
        for row in df_raw.values.tolist()
    ]

    # Preguntar a la IA cuál es la fila del encabezado real
    header_row_idx = await _detect_header_row(raw_rows, filename)
    print(f"[BI Dinámico] Encabezado detectado en fila {header_row_idx} para '{filename}'")

    # ── PASS 2: Re-leer el archivo usando el encabezado correcto ─────────────
    try:
        if is_excel:
            df = pd.read_excel(io.BytesIO(content), header=header_row_idx)
        else:
            try:
                df = pd.read_csv(io.BytesIO(content), header=header_row_idx, sep=None, engine='python')
            except Exception:
                df = pd.read_csv(io.BytesIO(content), header=header_row_idx)
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Error en segunda lectura del archivo: {e}")

    # Limpiar: eliminar filas completamente vacías, normalizar nombres de columnas
    df = df.dropna(how='all')
    df.columns = [str(c).strip() for c in df.columns]
    # Eliminar columnas con nombre vacío o "Unnamed"
    df = df.loc[:, ~df.columns.str.match(r'^Unnamed|^$')]
    # Eliminar filas donde todos los valores son NaN o vacío
    df = df.replace('', pd.NA).dropna(how='all')

    if df.empty:
        raise HTTPException(status_code=400, detail="El archivo no contiene datos válidos después del encabezado.")

    columns = list(df.columns)
    sample = df.head(5).fillna('').to_dict('records')

    print(f"[BI Dinámico] Columnas limpias ({len(columns)}): {columns}")
    print(f"[BI Dinámico] Total filas limpias: {len(df)}")

    # ── Pedir al LLM que genere el schema de UI ───────────────────────────────
    config_ui = await _ask_llm_for_schema(sample, columns, filename)
    config_ui["original_filename"] = filename
    origen = config_ui.get("origen", filename.replace('.xlsx', '').replace('.csv', '').strip())

    # Upsert MetadatosGraficos
    existing_meta = db.query(MetadatosGraficos).filter(
        MetadatosGraficos.tenant_id == tenant_id,
        MetadatosGraficos.origen_datos == origen
    ).first()

    if existing_meta:
        existing_meta.config_ui = config_ui
        existing_meta.updated_at = datetime.utcnow()
    else:
        meta = MetadatosGraficos(
            tenant_id=tenant_id,
            origen_datos=origen,
            config_ui=config_ui,
        )
        db.add(meta)

    # Insertar filas en FactDinamica en background
    rows_to_insert = df.fillna('').to_dict('records')

    def insert_rows():
        try:
            db.query(FactDinamica).filter(
                FactDinamica.tenant_id == tenant_id,
                FactDinamica.origen_datos == origen
            ).delete()

            for row in rows_to_insert:
                clean_row = {}
                for k, v in row.items():
                    if hasattr(v, 'item'):
                        v = v.item()
                    clean_row[str(k)] = str(v) if not isinstance(v, (int, float, bool, type(None))) else v

                fact = FactDinamica(
                    tenant_id=tenant_id,
                    origen_datos=origen,
                    datos=clean_row,
                )
                db.add(fact)

            db.commit()
        except Exception as e:
            db.rollback()
            print(f"Error inserting rows: {e}")

    db.commit()
    background_tasks.add_task(insert_rows)

    return {
        "status": "processing",
        "origen": origen,
        "columnas": columns,
        "header_detectado_en_fila": header_row_idx,
        "filas_detectadas": len(df),
        "config_ui": config_ui,
        "message": f"Archivo '{filename}' analizado (encabezado en fila {header_row_idx}). {len(df)} filas procesándose."
    }


@router.delete("/origen/{origen}")
def delete_origen(
    origen: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("gerente", "superadmin_tenant", "superadmin_global"))
):
    """Elimina todos los datos de un origen específico del tenant."""
    tenant_id = get_tenant_context() or current_user.tenant_id

    db.query(FactDinamica).filter(
        FactDinamica.tenant_id == tenant_id,
        FactDinamica.origen_datos == origen
    ).delete()
    db.query(MetadatosGraficos).filter(
        MetadatosGraficos.tenant_id == tenant_id,
        MetadatosGraficos.origen_datos == origen
    ).delete()
    db.commit()
    return {"status": "deleted", "origen": origen}


@router.get("/excel/{origen}")
@router.get("/xlsx/{origen}")
def export_excel_backend(
    origen: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Exporta los datos del módulo como una hoja de cálculo Excel (.xlsx) perfectamente formateada y ordenada."""
    import io
    from datetime import date

    import openpyxl
    import pandas as pd
    from fastapi.responses import StreamingResponse
    from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
    from openpyxl.utils import get_column_letter

    tenant_id = get_tenant_context() or current_user.tenant_id

    rows = db.query(FactDinamica).filter(
        FactDinamica.tenant_id == tenant_id,
        FactDinamica.origen_datos == origen,
    ).order_by(FactDinamica.id.asc()).all()

    if not rows:
        raise HTTPException(status_code=404, detail="No hay datos para este origen")

    datos = [r.datos for r in rows if r.datos]
    if not datos:
        raise HTTPException(status_code=404, detail="Datos vacíos")

    first = datos[0]
    all_keys = list(first.keys())
    is_numeric_keys = all(k.isdigit() for k in all_keys)

    if is_numeric_keys:
        headers = [str(v) for v in first.values()]
        clean_rows = []
        for r in datos[1:]:
            clean_rows.append({headers[i]: r.get(k, '') for i, k in enumerate(all_keys)})
        df = pd.DataFrame(clean_rows)
    else:
        df = pd.DataFrame(datos)

    output = io.BytesIO()
    wb = openpyxl.Workbook()
    ws = wb.active
    clean_title = origen.replace('_', ' ').replace('-', ' ').title()
    ws.title = clean_title[:31]

    # Estilos Enterprise
    header_fill = PatternFill(start_color="1E293B", end_color="1E293B", fill_type="solid")
    header_font = Font(name="Calibri", size=11, bold=True, color="FFFFFF")
    alt_fill = PatternFill(start_color="F8FAFC", end_color="F8FAFC", fill_type="solid")
    thin_border = Border(
        left=Side(style='thin', color='CBD5E1'),
        right=Side(style='thin', color='CBD5E1'),
        top=Side(style='thin', color='CBD5E1'),
        bottom=Side(style='thin', color='CBD5E1')
    )

    # Headers
    headers = list(df.columns)
    ws.append(headers)
    for col_idx in range(1, len(headers) + 1):
        cell = ws.cell(row=1, column=col_idx)
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        cell.border = thin_border
    ws.row_dimensions[1].height = 28

    # Rows
    for r_idx, row_data in enumerate(df.itertuples(index=False), start=2):
        row_cells = []
        for val in row_data:
            if isinstance(val, (int, float)):
                row_cells.append(val)
            elif isinstance(val, str):
                v_strip = val.strip().replace('$', '').replace(',', '')
                try:
                    if '.' in v_strip:
                        row_cells.append(float(v_strip))
                    elif v_strip.isdigit():
                        row_cells.append(int(v_strip))
                    else:
                        row_cells.append(val)
                except Exception:
                    row_cells.append(val)
            else:
                row_cells.append(val if val is not None else '')
        ws.append(row_cells)

        is_even = (r_idx % 2 == 0)
        for col_idx in range(1, len(headers) + 1):
            cell = ws.cell(row=r_idx, column=col_idx)
            cell.border = thin_border
            if is_even:
                cell.fill = alt_fill
            if isinstance(cell.value, (int, float)):
                cell.alignment = Alignment(horizontal="right", vertical="center")
                if isinstance(cell.value, float):
                    cell.number_format = '#,##0.00'
                else:
                    cell.number_format = '#,##0'
            else:
                cell.alignment = Alignment(horizontal="left", vertical="center")

    # Auto-adjust column widths
    for col in ws.columns:
        max_len = 0
        col_letter = get_column_letter(col[0].column)
        for cell in col:
            val_str = str(cell.value or '')
            if len(val_str) > max_len:
                max_len = len(val_str)
        ws.column_dimensions[col_letter].width = max(max_len + 4, 13)

    ws.views.sheetView[0].showGridLines = True
    wb.save(output)
    output.seek(0)

    filename = f"{origen}_{date.today().isoformat()}.xlsx"
    return StreamingResponse(
        output,
        media_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        headers={
            'Content-Disposition': f'attachment; filename="{filename}"',
            'Access-Control-Expose-Headers': 'Content-Disposition',
        }
    )


@router.get("/csv/{origen}")
def export_csv_backend(
    origen: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Exporta CSV con headers correctos, delimitador ';' para Excel en español, BOM UTF-8 y orden consistente."""
    import csv as csv_module
    import io

    from fastapi.responses import StreamingResponse

    tenant_id = get_tenant_context() or current_user.tenant_id

    rows = db.query(FactDinamica).filter(
        FactDinamica.tenant_id == tenant_id,
        FactDinamica.origen_datos == origen,
    ).order_by(FactDinamica.id.asc()).all()

    if not rows:
        raise HTTPException(status_code=404, detail="No hay datos para este origen")

    datos = [r.datos for r in rows if r.datos]
    if not datos:
        raise HTTPException(status_code=404, detail="Datos vacíos")

    first = datos[0]
    all_keys = list(first.keys())
    is_numeric_keys = all(k.isdigit() for k in all_keys)

    if is_numeric_keys:
        headers = [str(v) for v in first.values()]
        data_rows = datos[1:]
    else:
        headers = all_keys
        data_rows = datos

    output = io.StringIO()
    # Usar punto y coma ';' para compatibilidad nativa con Excel en español/Latinoamérica
    writer = csv_module.writer(output, delimiter=';', quoting=csv_module.QUOTE_MINIMAL)
    writer.writerow(headers)

    for row in data_rows:
        if is_numeric_keys:
            writer.writerow([str(row.get(k, '')) for k in all_keys])
        else:
            writer.writerow([str(row.get(h, '')) for h in headers])

    content = output.getvalue()
    # BOM UTF-8 (\ufeff) para que Excel abra acentos y caracteres especiales sin corruptos
    encoded = ('\ufeff' + content).encode('utf-8')

    from datetime import date
    filename = f"{origen}_{date.today().isoformat()}.csv"

    return StreamingResponse(
        io.BytesIO(encoded),
        media_type='text/csv; charset=utf-8',
        headers={
            'Content-Disposition': f'attachment; filename="{filename}"',
            'Content-Type': 'text/csv; charset=utf-8',
            'Access-Control-Expose-Headers': 'Content-Disposition',
        }
    )


@router.get("/pptx/{origen}")
def export_module_pptx(
    origen: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Genera una presentación PowerPoint ejecutiva para un módulo dinámico específico.

    Slides generados:
    1. Portada (módulo, empresa, fecha)
    2. KPIs Clave (valores calculados con datos reales)
    3. Insights y conclusión IA
    4. Recomendaciones Estratégicas
    5. Vista de datos — top 10 registros
    """
    import io as io_module
    import statistics as stats_lib

    from fastapi.responses import StreamingResponse
    from pptx import Presentation
    from pptx.dml.color import RGBColor
    from pptx.enum.text import PP_ALIGN
    from pptx.util import Emu, Inches, Pt

    tenant_id = get_tenant_context() or current_user.tenant_id

    meta = db.query(MetadatosGraficos).filter(
        MetadatosGraficos.tenant_id == tenant_id,
        MetadatosGraficos.origen_datos == origen,
    ).first()

    filas = db.query(FactDinamica).filter(
        FactDinamica.tenant_id == tenant_id,
        FactDinamica.origen_datos == origen,
    ).all()

    config_ui = meta.config_ui if meta else {}
    kpis_config = config_ui.get('kpis', [])
    config_ui.get('charts', [])
    conclusion_ai = config_ui.get('conclusion_ai', '')
    recomendaciones = config_ui.get('recomendaciones', [])
    nombre_modulo = ' '.join(w.capitalize() for w in origen.replace('_', ' ').split())
    raw_data = [f.datos for f in filas]

    # Calcular KPI values
    kpi_results = []
    for kpi in kpis_config[:6]:
        col = kpi.get('columna', '')
        tipo = kpi.get('tipo', 'suma')
        vals = []
        for row in raw_data:
            try:
                vals.append(float(row.get(col, '')))
            except (ValueError, TypeError):
                pass
        if not vals:
            continue
        if tipo == 'suma':       val = sum(vals)
        elif tipo == 'promedio': val = stats_lib.mean(vals)
        elif tipo == 'max':      val = max(vals)
        else:                    val = len(vals)
        kpi_results.append({
            'nombre': kpi.get('nombre', col),
            'valor': round(val, 2),
            'unidad': kpi.get('unidad', ''),
        })

    # ── Build PPTX ───────────────────────────────────────────────────────────
    prs = Presentation()
    prs.slide_width  = Inches(13.33)
    prs.slide_height = Inches(7.5)
    blank_layout = prs.slide_layouts[6]  # blank

    INDIGO  = RGBColor(0x63, 0x66, 0xF1)
    DARK    = RGBColor(0x0F, 0x17, 0x2A)
    WHITE   = RGBColor(0xFF, 0xFF, 0xFF)
    LIGHT   = RGBColor(0xF8, 0xFA, 0xFF)
    SLATE   = RGBColor(0x64, 0x74, 0x8B)
    RGBColor(0x10, 0xB9, 0x81)
    AMBER   = RGBColor(0xF5, 0x9E, 0x0B)

    def add_rect(slide, l, t, w, h, color):
        shape = slide.shapes.add_shape(1, Inches(l), Inches(t), Inches(w), Inches(h))
        shape.fill.solid()
        shape.fill.fore_color.rgb = color
        shape.line.fill.background()
        return shape

    def add_text(slide, text, l, t, w, h, size=14, bold=False, color=None, align=PP_ALIGN.LEFT, wrap=True):
        txb = slide.shapes.add_textbox(Inches(l), Inches(t), Inches(w), Inches(h))
        tf  = txb.text_frame
        tf.word_wrap = wrap
        p   = tf.paragraphs[0]
        p.alignment = align
        run = p.add_run()
        run.text = str(text)
        run.font.size = Pt(size)
        run.font.bold = bold
        if color: run.font.color.rgb = color
        return txb

    today = datetime.now().strftime('%d/%m/%Y')

    # ── SLIDE 1: Portada ─────────────────────────────────────────────────────
    s1 = prs.slides.add_slide(blank_layout)
    add_rect(s1, 0, 0, 13.33, 7.5, DARK)
    add_rect(s1, 0, 0, 4.5, 7.5, INDIGO)
    add_text(s1, 'REPORTE EJECUTIVO', 0.4, 0.8, 3.8, 0.5, size=9, bold=True, color=WHITE, align=PP_ALIGN.LEFT)
    add_text(s1, nombre_modulo, 0.4, 1.5, 3.8, 1.8, size=28, bold=True, color=WHITE, align=PP_ALIGN.LEFT)
    add_text(s1, f'{len(raw_data)} registros analizados', 0.4, 3.5, 3.8, 0.4, size=11, color=RGBColor(0xC7, 0xD2, 0xFE), align=PP_ALIGN.LEFT)
    add_text(s1, f'BizLens AI  •  {today}', 0.4, 6.7, 3.8, 0.4, size=9, color=RGBColor(0xA5, 0xB4, 0xFC), align=PP_ALIGN.LEFT)
    add_text(s1, 'Análisis basado en datos reales\nmediante arquitectura RAG', 5.0, 2.5, 7.5, 1.2, size=16, color=RGBColor(0x94, 0xA3, 0xB8), align=PP_ALIGN.LEFT)
    if conclusion_ai:
        add_text(s1, f'"{conclusion_ai[:120]}…"', 5.0, 4.0, 7.5, 2.0, size=11, color=RGBColor(0x64, 0x74, 0x8B), align=PP_ALIGN.LEFT)

    # ── SLIDE 2: KPIs Clave ───────────────────────────────────────────────────
    if kpi_results:
        s2 = prs.slides.add_slide(blank_layout)
        add_rect(s2, 0, 0, 13.33, 7.5, LIGHT)
        add_rect(s2, 0, 0, 13.33, 1.1, INDIGO)
        add_text(s2, f'KPIs CLAVE — {nombre_modulo.upper()}', 0.5, 0.2, 12, 0.6, size=14, bold=True, color=WHITE)
        add_text(s2, f'{today}  •  {len(raw_data)} registros', 0.5, 0.75, 12, 0.3, size=9, color=RGBColor(0xC7, 0xD2, 0xFE))

        cols = min(3, len(kpi_results))
        card_w = 3.8
        card_gap = 0.3
        x_start = (13.33 - cols * card_w - (cols - 1) * card_gap) / 2

        for i, kpi in enumerate(kpi_results[:cols * 2]):
            col_i = i % cols
            row_i = i // cols
            x = x_start + col_i * (card_w + card_gap)
            y = 1.5 + row_i * 2.6
            add_rect(s2, x, y, card_w, 2.2, WHITE)
            add_text(s2, kpi['nombre'].upper(), x + 0.2, y + 0.2, card_w - 0.4, 0.4, size=8, bold=True, color=SLATE)
            val_str = f"{kpi['valor']:,.2f}" if isinstance(kpi['valor'], float) else str(kpi['valor'])
            add_text(s2, f"{val_str} {kpi['unidad']}", x + 0.2, y + 0.7, card_w - 0.4, 0.9, size=22, bold=True, color=DARK)
            add_rect(s2, x, y + 2.0, card_w, 0.2, INDIGO)

    # ── SLIDE 3: Conclusión IA ────────────────────────────────────────────────
    if conclusion_ai:
        s3 = prs.slides.add_slide(blank_layout)
        add_rect(s3, 0, 0, 13.33, 7.5, DARK)
        add_rect(s3, 0, 0, 13.33, 0.08, INDIGO)
        add_text(s3, '✦ CONCLUSIÓN IA', 0.6, 0.4, 12, 0.5, size=10, bold=True, color=INDIGO)
        add_text(s3, nombre_modulo, 0.6, 1.0, 12, 0.6, size=18, bold=True, color=WHITE)
        add_text(s3, conclusion_ai, 0.6, 1.9, 11.5, 3.5, size=13, color=RGBColor(0xCB, 0xD5, 0xE1))
        add_text(s3, '• Análisis generado por IA con datos reales (RAG)\n• Temperatura 0.3 para máxima precisión factual', 0.6, 6.3, 11.5, 0.9, size=9, color=RGBColor(0x47, 0x55, 0x69))

    # ── SLIDE 4: Recomendaciones ──────────────────────────────────────────────
    if recomendaciones:
        s4 = prs.slides.add_slide(blank_layout)
        add_rect(s4, 0, 0, 13.33, 7.5, LIGHT)
        add_rect(s4, 0, 0, 0.08, 7.5, INDIGO)
        add_text(s4, 'RECOMENDACIONES ESTRATÉGICAS', 0.5, 0.4, 12, 0.5, size=11, bold=True, color=INDIGO)
        add_text(s4, f'{nombre_modulo}  —  Basadas en datos reales', 0.5, 0.9, 12, 0.4, size=9, color=SLATE)
        for j, rec in enumerate(recomendaciones[:5]):
            y_pos = 1.6 + j * 1.05
            add_rect(s4, 0.5, y_pos, 0.4, 0.4, INDIGO)
            add_text(s4, str(j + 1), 0.55, y_pos + 0.04, 0.3, 0.35, size=13, bold=True, color=WHITE, align=PP_ALIGN.CENTER)
            add_text(s4, rec, 1.1, y_pos, 11.5, 0.9, size=11, color=DARK)

    # ── SLIDE 5: Vista de datos ───────────────────────────────────────────────
    if raw_data:
        s5 = prs.slides.add_slide(blank_layout)
        add_rect(s5, 0, 0, 13.33, 7.5, DARK)
        add_rect(s5, 0, 0, 13.33, 1.0, RGBColor(0x1E, 0x29, 0x3B))
        add_text(s5, 'MUESTRA DE DATOS', 0.5, 0.2, 12, 0.5, size=11, bold=True, color=INDIGO)
        add_text(s5, f'Primeros 8 registros de {len(raw_data)} totales', 0.5, 0.65, 12, 0.3, size=9, color=SLATE)

        cols_data = list(raw_data[0].keys())[:5]
        col_w = 12.0 / len(cols_data)
        # Header
        for ci, col in enumerate(cols_data):
            add_rect(s5, 0.5 + ci * col_w, 1.15, col_w - 0.05, 0.4, INDIGO)
            add_text(s5, col.upper()[:14], 0.55 + ci * col_w, 1.18, col_w - 0.15, 0.35, size=8, bold=True, color=WHITE)
        # Rows
        for ri, row in enumerate(raw_data[:8]):
            row_color = RGBColor(0x1E, 0x29, 0x3B) if ri % 2 == 0 else RGBColor(0x0F, 0x17, 0x2A)
            add_rect(s5, 0.5, 1.6 + ri * 0.6, 12.0, 0.55, row_color)
            for ci, col in enumerate(cols_data):
                val = str(row.get(col, ''))[:20]
                add_text(s5, val, 0.55 + ci * col_w, 1.65 + ri * 0.6, col_w - 0.15, 0.45, size=9, color=RGBColor(0xCB, 0xD5, 0xE1))

    # ── SLIDE 6: Alertas + Rankings ───────────────────────────────────────────
    alertas_datos = config_ui.get('alertas_datos', [])
    rankings_cfg  = config_ui.get('rankings', [])
    alertas_criticas = [a for a in alertas_datos if a.get('severidad') in ('advertencia', 'critico')]

    if alertas_criticas or rankings_cfg:
        s6 = prs.slides.add_slide(blank_layout)
        add_rect(s6, 0, 0, 13.33, 7.5, LIGHT)
        add_rect(s6, 0, 0, 13.33, 1.1, DARK)
        add_text(s6, '⚡ ALERTAS & RANKINGS', 0.5, 0.2, 12, 0.5, size=12, bold=True, color=WHITE)
        add_text(s6, f'{nombre_modulo}  •  Detección automática IA', 0.5, 0.72, 12, 0.3, size=9, color=SLATE)

        y_cursor = 1.35

        # — Alertas
        if alertas_criticas:
            add_text(s6, '⚠ ALERTAS DETECTADAS', 0.5, y_cursor, 6.0, 0.35, size=9, bold=True, color=AMBER)
            y_cursor += 0.42
            for alerta in alertas_criticas[:3]:
                sev = alerta.get('severidad', 'advertencia')
                msg = alerta.get('mensaje', '')[:120]
                ic_color  = RGBColor(0xEF, 0x44, 0x44) if sev == 'critico' else AMBER
                bg_color  = RGBColor(0xFF, 0xF0, 0xF0) if sev == 'critico' else RGBColor(0xFF, 0xFB, 0xEB)
                add_rect(s6, 0.5, y_cursor, 5.8, 0.6, bg_color)
                add_rect(s6, 0.5, y_cursor, 0.06, 0.6, ic_color)
                icon = '🚨' if sev == 'critico' else '⚠️'
                add_text(s6, f'{icon}  {msg}', 0.65, y_cursor + 0.08, 5.5, 0.45, size=9, color=DARK)
                y_cursor += 0.72

        # — Rankings
        if rankings_cfg:
            rank_x = 6.8 if alertas_criticas else 0.5
            rank_w = 6.0 if alertas_criticas else 12.3
            ry_cursor = 1.35

            add_text(s6, '🏆 RANKINGS CLAVE', rank_x, ry_cursor, rank_w, 0.35, size=9, bold=True, color=INDIGO)
            ry_cursor += 0.42

            for ranking in rankings_cfg[:2]:
                titulo    = ranking.get('titulo', '')[:30]
                col_ent   = ranking.get('columna_entidad', '')
                col_val   = ranking.get('columna_valor', '')
                orden     = ranking.get('orden', 'desc')
                top_n     = ranking.get('top_n', 5)

                if not col_ent or not col_val:
                    continue

                # Calcular ranking desde raw_data
                rank_rows = []
                for row in raw_data:
                    ent = str(row.get(col_ent, '')).strip()
                    try:
                        val_r = float(row.get(col_val, 0))
                    except (ValueError, TypeError):
                        continue
                    if ent:
                        rank_rows.append((ent, val_r))

                # Agrupar entidades
                rank_agg: dict = {}
                for ent, val_r in rank_rows:
                    rank_agg[ent] = rank_agg.get(ent, 0) + val_r
                sorted_ranks = sorted(rank_agg.items(), key=lambda x: x[1], reverse=(orden == 'desc'))[:top_n]

                if not sorted_ranks:
                    continue

                add_text(s6, titulo.upper(), rank_x, ry_cursor, rank_w, 0.3, size=8, bold=True, color=SLATE)
                ry_cursor += 0.35
                medals = ['🥇', '🥈', '🥉']
                for ri2, (ent2, val_r2) in enumerate(sorted_ranks[:5]):
                    medal = medals[ri2] if ri2 < 3 else f'  {ri2 + 1}.'
                    val_fmt = f'{val_r2:,.1f}' if isinstance(val_r2, float) else str(val_r2)
                    add_rect(s6, rank_x, ry_cursor, rank_w, 0.38, WHITE if ri2 % 2 == 0 else RGBColor(0xF1, 0xF5, 0xF9))
                    add_text(s6, f'{medal}  {ent2[:28]}', rank_x + 0.1, ry_cursor + 0.05, rank_w - 1.4, 0.28, size=9, color=DARK)
                    add_text(s6, val_fmt, rank_x + rank_w - 1.3, ry_cursor + 0.05, 1.2, 0.28, size=9, bold=True, color=INDIGO, align=PP_ALIGN.RIGHT)
                    ry_cursor += 0.4
                ry_cursor += 0.2



    # ── Output ───────────────────────────────────────────────────────────────
    buf = io_module.BytesIO()
    prs.save(buf)
    buf.seek(0)
    safe_name = origen.replace('/', '_').replace(' ', '_')
    return StreamingResponse(
        buf,
        media_type='application/vnd.openxmlformats-officedocument.presentationml.presentation',
        headers={'Content-Disposition': f'attachment; filename="reporte_{safe_name}.pptx"'}
    )
