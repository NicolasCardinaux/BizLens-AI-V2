"""
app/etl/pattern_engine.py — BizLens AI ETL Package

Motor de Memoria de Patrones de Excel por Empresa (Tenant).

Funciones publicas:
    generate_sheet_fingerprint(df_raw, sheet_name) -> (str, list[str])
    find_matching_pattern(db, tenant_id, fingerprint_hash) -> Optional[ExcelPattern]
    save_or_update_pattern(db, tenant_id, ...) -> ExcelPattern
    structure_from_pattern(pattern) -> SheetStructure
"""
import hashlib
import logging
import re
import unicodedata
from datetime import datetime
from typing import List, Optional

import pandas as pd

logger = logging.getLogger(__name__)


def _normalize_column_name(name: str) -> str:
    if not isinstance(name, str):
        name = str(name)
    name = name.strip().lower()
    name = unicodedata.normalize("NFD", name)
    name = "".join(c for c in name if unicodedata.category(c) != "Mn")
    name = re.sub(r"\s+", " ", name)
    return name


def generate_sheet_fingerprint(df_raw: pd.DataFrame, sheet_name: str) -> tuple:
    """
    Genera un fingerprint SHA-256 determinista de la estructura/plantilla de la hoja.
    Se basa exclusivamente en:
      - Nombres o textos de los encabezados de columnas (normalizados)
      - Cantidad de columnas
      - Nombre de la hoja normalizado

    Es 100% invariante respecto a las filas de datos numéricos o fechas cambiantes.
    """
    raw_cols = [str(c) for c in df_raw.columns]

    # Si las columnas de Pandas son índices numéricos (0, 1, 2...), buscar la fila de encabezados
    is_numeric_index = all(
        isinstance(c, (int, float)) or (isinstance(c, str) and str(c).isdigit())
        for c in raw_cols
    )

    detected_headers: List[str] = []
    if is_numeric_index and not df_raw.empty:
        # Buscar en las primeras 10 filas la fila con mayor cantidad de textos (header)
        best_row_headers: List[str] = []
        max_str_count = 0
        for idx in range(min(10, len(df_raw))):
            row_vals = df_raw.iloc[idx].dropna().tolist()
            # Contar celdas que sean texto no numérico
            str_cells = [
                _normalize_column_name(str(v))
                for v in row_vals
                if str(v).strip() and not str(v).replace(".", "", 1).replace("-", "", 1).isdigit()
            ]
            if len(str_cells) > max_str_count:
                max_str_count = len(str_cells)
                best_row_headers = [_normalize_column_name(str(v)) for v in df_raw.iloc[idx].tolist()]

        detected_headers = best_row_headers if best_row_headers else [_normalize_column_name(c) for c in raw_cols]
    else:
        detected_headers = [_normalize_column_name(c) for c in raw_cols]

    # Eliminar valores vacíos al final y canonicalizar
    clean_headers = [h for h in detected_headers if h and h != "nan"]

    canonical = (
        f"sheet={_normalize_column_name(sheet_name)}"
        f"|ncols={len(clean_headers)}"
        f"|headers={','.join(clean_headers)}"
    )
    fingerprint_hash = hashlib.sha256(canonical.encode("utf-8")).hexdigest()
    return fingerprint_hash, clean_headers


def find_matching_pattern(db, tenant_id: int, fingerprint_hash: str):
    """Busca un patron guardado para el tenant. Retorna ExcelPattern o None."""
    from ..models import ExcelPattern
    return (
        db.query(ExcelPattern)
        .filter(
            ExcelPattern.tenant_id == tenant_id,
            ExcelPattern.fingerprint_hash == fingerprint_hash,
        )
        .first()
    )


def save_or_update_pattern(
    db,
    tenant_id: int,
    sheet_name: str,
    structure,
    normalized_cols: list,
    fingerprint_hash: str,
    created_by: Optional[int] = None,
):
    """Crea un nuevo patron o actualiza el contador de uso si ya existe."""
    from ..models import ExcelPattern

    if hasattr(structure, "model_dump"):
        structure_dict = structure.model_dump()
    elif hasattr(structure, "dict"):
        structure_dict = structure.dict()
    elif hasattr(structure, "__dataclass_fields__"):
        import dataclasses
        structure_dict = dataclasses.asdict(structure)
    else:
        structure_dict = vars(structure)

    existing = find_matching_pattern(db, tenant_id, fingerprint_hash)
    if existing:
        existing.usage_count = (existing.usage_count or 0) + 1
        existing.last_used_at = datetime.utcnow()
        try:
            db.commit()
        except Exception:
            db.rollback()
        logger.info("[Pattern-Engine] Patron actualizado: '%s' (uso #%d)", existing.name, existing.usage_count)
        return existing

    module_label = {
        "operaciones": "Produccion", "finanzas": "Finanzas", "rrhh": "RRHH",
        "asistencia": "Asistencia", "ventas": "Ventas", "inventario": "Inventario",
        "logistica": "Logistica", "mantenimiento": "Mantenimiento", "energia": "Energia",
    }.get(getattr(structure, "module_type", "") or "", "General")

    auto_name = f"{module_label} - {sheet_name.strip()}"

    new_pattern = ExcelPattern(
        tenant_id=tenant_id, name=auto_name, sheet_name=sheet_name,
        module_type=getattr(structure, "module_type", None),
        fingerprint_hash=fingerprint_hash, column_fingerprint=normalized_cols,
        structure_data=structure_dict, usage_count=1,
        last_used_at=datetime.utcnow(), is_verified=False, created_by=created_by,
    )
    db.add(new_pattern)
    try:
        db.commit()
        db.refresh(new_pattern)
    except Exception as e:
        db.rollback()
        logger.error("[Pattern-Engine] Error guardando patron: %s", e)
        return None

    logger.info("[Pattern-Engine] Nuevo patron guardado: '%s' (id=%d, hash=%s...)", new_pattern.name, new_pattern.id, fingerprint_hash[:12])
    return new_pattern


def structure_from_pattern(pattern):
    """Reconstruye el objeto SheetStructure desde el JSON guardado en DB."""
    from .etl_types import SheetStructure
    data = pattern.structure_data or {}
    return SheetStructure(
        header_row=data.get("header_row", 0),
        data_start_row=data.get("data_start_row", 1),
        is_pivot=data.get("is_pivot", False),
        pivot_value_columns=data.get("pivot_value_columns") or [],
        pivot_id_columns=data.get("pivot_id_columns") or [],
        columns_to_ignore=data.get("columns_to_ignore") or [],
        total_row_keywords=data.get("total_row_keywords") or [],
        module_type=data.get("module_type", "otro"),
        column_mapping=data.get("column_mapping") or {},
        notes=data.get("notes", ""),
    )
