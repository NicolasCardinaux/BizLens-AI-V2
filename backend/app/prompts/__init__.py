"""
app/prompts/__init__.py — Barrel de re-exportación de todos los prompts

Uso:
    from app.prompts import ETL_ANALYZE_STRUCTURE, CHAT_SYSTEM_PROMPT
"""

from .chat_prompts import (
    CHAT_ERROR_RESPONSE,
    CHAT_NO_CONTEXT_RESPONSE,
    CHAT_SYSTEM_PROMPT,
)
from .etl_prompts import (
    ETL_ANALYZE_FOR_STAGING,
    ETL_ANALYZE_STRUCTURE,
    ETL_GLOBAL_CONTEXT,
    ETL_JSON_CORRECTION,
    ETL_VERIFY_TOTALS,
    ETL_VERIFY_TOTALS_SCHEMA,
)
from .kpi_prompts import (
    KPI_ALERT_PROMPT,
    KPI_DIAGNOSTIC_PROMPT,
)
from .report_prompts import (
    REPORT_EXECUTIVE_PROMPT,
    REPORT_POWERPOINT_PROMPT,
)

__all__ = [
    # ETL
    "ETL_ANALYZE_FOR_STAGING",
    "ETL_GLOBAL_CONTEXT",
    "ETL_VERIFY_TOTALS",
    "ETL_ANALYZE_STRUCTURE",
    "ETL_JSON_CORRECTION",
    "ETL_VERIFY_TOTALS_SCHEMA",
    # Chat
    "CHAT_SYSTEM_PROMPT",
    "CHAT_NO_CONTEXT_RESPONSE",
    "CHAT_ERROR_RESPONSE",
    # KPI
    "KPI_DIAGNOSTIC_PROMPT",
    "KPI_ALERT_PROMPT",
    # Reports
    "REPORT_EXECUTIVE_PROMPT",
    "REPORT_POWERPOINT_PROMPT",
]
