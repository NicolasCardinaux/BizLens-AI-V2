"""
app/etl/constants.py — BizLens AI ETL Package

Constantes compartidas por todos los módulos del ETL.
Fuente de verdad única para keywords, modelos y sets de clasificación.
"""

# ── Cascada de modelos Gemini (en orden de preferencia) ──────────────────────
GEMINI_MODELS = [
    "gemini-3.5-flash",
    "gemini-3.5-flash-lite",
    "gemini-flash-latest",
    "gemini-3.6-flash",
    "gemini-2.5-flash",
    "gemini-2.0-flash",
    "gemini-2.0-flash-lite",
]

# ── Módulos con sección propia (no se procesan como dinámicos) ────────────────
BUILTIN_MODULES = {
    "operaciones", "finanzas", "produccion", "producción",
    "finance", "operations",
}

# ── Palabras clave para detectar filas de totales/subtotales ─────────────────
TOTAL_KEYWORDS = [
    "total", "subtotal", "sub-total", "gran total", "total general",
    "promedio", "average", "sum", "resumen", "acumulado", "mensual",
    "total neto", "total bruto", "totales", "suma", "totalizador",
]

# ── Keywords para clasificación determinista de módulos por nombre de hoja ───
MODULE_KEYWORDS = {
    "operaciones": {"produc", "laminad", "scrap", "operac", "manufactur", "maquina", "merma", "empastado"},
    "finanzas":    {"financ", "costo", "ingres", "factur", "gasto", "precio", "margen"},
    "asistencia":  {"asistencia", "personal", "emplead", "rrhh", "turno", "horario", "presentismo"},
    "ventas":      {"venta", "client", "comerci", "pedido"},
    "inventario":  {"inventar", "stock", "almacen", "deposito", "material"},
}

# ── Batch size para vectorización RAG ────────────────────────────────────────
RAG_BATCH_SIZE = 50
RAG_MAX_ENTITIES = 500

# ── Límites de muestreo para la IA ───────────────────────────────────────────
AI_SAMPLE_MAX_ROWS = 60
PROFILER_MAX_ROWS  = 200
SUPERVISOR_TAIL_ROWS = 40
