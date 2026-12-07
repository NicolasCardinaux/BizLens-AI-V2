"""
app/etl/block_splitter.py — BizLens AI ETL Package

BlockSplitter y MultiIndex Expander:
- expand_multiindex_headers: reconstruye headers jerárquicos de celdas fusionadas.
- split_df_into_blocks: divide un DataFrame en sub-DataFrames por bloques detectados.

Ambas operaciones son 100% deterministas (sin IA).
"""
import re
from typing import Dict, List, Tuple

import pandas as pd

from .etl_types import BlockRegion, SheetProfile


def expand_multiindex_headers(
    df_raw: pd.DataFrame,
    profile: SheetProfile,
) -> pd.DataFrame:
    """
    Reconstruye headers jerárquicos desde celdas fusionadas (determinista, sin IA).

    Ejemplo de transformación::

        Input:
            R0: "BOBINAS"(fusionada 4 cols) | "EMPASTADO"(fusionada 8 cols)
            R1: "Laminado" | "Consumo" | "Stock" | ...
            R2: "BE/TE"    | "BE190"   | "BE200" | ...

        Output columnas:
            ["BOBINAS__Laminado__BE_TE", "BOBINAS__Laminado__BE190", ...]

    Si el perfil no tiene celdas fusionadas o header_depth <= 1 retorna el df sin cambios.
    """
    depth = profile.header_depth if profile else 1
    if depth <= 1 or not profile or not profile.merged_regions:
        return df_raw

    n_cols = len(df_raw.columns)

    # Coordenadas 1-based (openpyxl) → 0-based para iloc
    merged_lookup: Dict[Tuple[int, int], str] = {}
    for mr in profile.merged_regions:
        val = (mr.value or "").strip()
        if not val:
            continue
        for r in range(mr.min_row - 1, mr.max_row):
            for c in range(mr.min_col - 1, mr.max_col):
                merged_lookup[(r, c)] = val

    new_col_names: List[str] = []
    name_counts: Dict[str, int] = {}

    for col_idx in range(n_cols):
        parts: List[str] = []
        for level in range(depth):
            if level >= len(df_raw):
                break
            raw_val = df_raw.iloc[level, col_idx]
            is_empty = (
                raw_val is None
                or (isinstance(raw_val, float) and pd.isna(raw_val))
                or str(raw_val).strip() == ""
                or str(raw_val).strip().lower().startswith("unnamed")
            )
            if is_empty:
                merged_val = merged_lookup.get((level, col_idx), "")
                if merged_val:
                    parts.append(merged_val)
            else:
                parts.append(str(raw_val).strip())

        # Limpiar y unir partes en nombre de columna
        cleaned: List[str] = []
        for p in parts:
            c = re.sub(r"[^\w\s\u00e0-\u00ff]", "_", p)  # conservar tildes
            c = re.sub(r"\s+", "_", c).strip("_")
            if c:
                cleaned.append(c)

        col_name = "__".join(cleaned) if cleaned else f"col_{col_idx}"

        # Desduplicar
        base = col_name
        if base in name_counts:
            name_counts[base] += 1
            col_name = f"{base}_{name_counts[base]}"
        else:
            name_counts[base] = 0

        new_col_names.append(col_name)

    # Recortar filas de header y asignar nuevos nombres
    df_data = df_raw.iloc[depth:].copy()
    df_data.columns = new_col_names[: len(df_data.columns)]
    return df_data.reset_index(drop=True)


def split_df_into_blocks(
    df_raw: pd.DataFrame,
    blocks: List[BlockRegion],
) -> List[Tuple[pd.DataFrame, BlockRegion]]:
    """
    Divide un DataFrame en sub-DataFrames independientes basándose en
    los bloques detectados por el Profiler.

    Cada bloque se procesa como una tabla completamente independiente.

    Args:
        df_raw: DataFrame completo de la hoja.
        blocks: Lista de BlockRegion devuelta por profile_excel_sheet.

    Returns:
        Lista de tuplas (df_bloque, BlockRegion). Solo incluye bloques con ≥2 filas.
    """
    result: List[Tuple[pd.DataFrame, BlockRegion]] = []
    for block in blocks:
        try:
            r_end = min(block.end_row + 1, len(df_raw))
            c_end = min(block.end_col + 1, len(df_raw.columns))
            df_block = (
                df_raw
                .iloc[block.start_row:r_end, block.start_col:c_end]
                .copy()
                .dropna(how="all")
                .dropna(axis=1, how="all")
                .reset_index(drop=True)
            )
            if not df_block.empty and len(df_block) >= 2:
                result.append((df_block, block))
        except Exception as exc:
            print(f"[BlockSplitter] Error extrayendo bloque {block}: {exc}", flush=True)
    return result
