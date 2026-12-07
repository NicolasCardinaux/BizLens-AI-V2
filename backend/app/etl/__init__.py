"""
app/etl/__init__.py — BizLens AI ETL Package

Paquete ETL modular. Expone la API pública para que el resto del sistema
pueda importar sin acoplarse a los módulos internos.

Uso típico:
    from app.etl import process_selected_sheets_async
    from app.etl import SheetStructure, SupervisorVerification
"""

# ── API pública del pipeline ──────────────────────────────────────────────────
# ── Constantes ────────────────────────────────────────────────────────────────
from .constants import BUILTIN_MODULES, GEMINI_MODELS, TOTAL_KEYWORDS

# ── Tipos Pydantic / dataclasses ──────────────────────────────────────────────
from .etl_types import (
    BlockRegion,
    MergedRegion,
    SheetProfile,
    SheetStructure,
)
from .llm import call_etl_llm, clean_json_from_response
from .pipeline import process_selected_sheets_async
from .profiler import profile_excel_sheet

# ── Acceso directo a módulos de análisis (para routers que los llaman) ────────
from .structure_detector import analyze_sheet_structure

# ── Supervisor ────────────────────────────────────────────────────────────────
from .supervisor import SupervisorVerification, verify_totals_with_ai

__all__ = [
    # Pipeline
    "process_selected_sheets_async",
    # Tipos
    "MergedRegion",
    "BlockRegion",
    "SheetProfile",
    "SheetStructure",
    # Supervisor
    "SupervisorVerification",
    "verify_totals_with_ai",
    # Análisis
    "analyze_sheet_structure",
    "profile_excel_sheet",
    # LLM
    "call_etl_llm",
    "clean_json_from_response",
    # Constantes
    "GEMINI_MODELS",
    "TOTAL_KEYWORDS",
    "BUILTIN_MODULES",
]
