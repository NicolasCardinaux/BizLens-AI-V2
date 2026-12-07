"""
app/etl/profiler.py — BizLens AI ETL Package

Fase 0 del pipeline ETL: análisis estructural de hojas Excel con openpyxl.
Genera un SheetProfile antes de que Pandas abra el archivo, liberando memoria
con wb.close() + gc.collect() estrictamente al finalizar.

Funciones públicas:
    profile_excel_sheet(filepath, sheet_name) -> SheetProfile
    _detect_blocks_from_density_map(cell_map) -> List[BlockRegion]
"""
import gc
from datetime import datetime
from typing import List

import openpyxl

from .etl_types import BlockRegion, MergedRegion, SheetProfile

# ──────────────────────────────────────────────────────────────────────────────
# Detección de bloques independientes por mapa de densidad
# ──────────────────────────────────────────────────────────────────────────────

def _detect_blocks_from_density_map(
    cell_map: list,
    min_rows: int = 3,
    min_cols: int = 2,
    corridor_threshold: int = 2,
) -> List[BlockRegion]:
    """
    Detecta bloques independientes de datos separados por filas/columnas vacías.

    Algoritmo:
    1. Construye mapa de densidad booleano (True = celda con valor).
    2. Detecta 'corredores vacíos' horizontales (≥corridor_threshold filas 100% vacías).
    3. Detecta 'corredores vacíos' verticales (≥corridor_threshold cols 100% vacías).
    4. Cada región entre corredores = un BlockRegion independiente.
    5. Filtra bloques con menos de min_rows filas o min_cols columnas (ruido).
    """
    if not cell_map:
        return []

    n_rows = len(cell_map)
    n_cols = max((len(r) for r in cell_map), default=0)
    if n_cols == 0:
        return []

    # Normalizar a ancho uniforme
    normalized = [row + [False] * (n_cols - len(row)) for row in cell_map]

    # ─── Corredores de filas vacías ───────────────────────────────────────────
    empty_row_flags = [not any(normalized[r]) for r in range(n_rows)]

    row_separators = set()
    run = 0
    for r in range(n_rows):
        if empty_row_flags[r]:
            run += 1
            if run >= corridor_threshold:
                for rr in range(r - run + 1, r + 1):
                    row_separators.add(rr)
        else:
            run = 0

    # ─── Corredores de columnas vacías ────────────────────────────────────────
    empty_col_flags = [
        not any(normalized[r][c] for r in range(n_rows))
        for c in range(n_cols)
    ]

    col_separators = set()
    run = 0
    for c in range(n_cols):
        if empty_col_flags[c]:
            run += 1
            if run >= corridor_threshold:
                for cc in range(c - run + 1, c + 1):
                    col_separators.add(cc)
        else:
            run = 0

    # ─── Segmentos continuos (filas o columnas no separadas) ─────────────────
    def _segments(excluded: set, total: int):
        segs = []
        in_seg, start = False, 0
        for i in range(total):
            if i not in excluded:
                if not in_seg:
                    start = i
                    in_seg = True
            else:
                if in_seg:
                    segs.append((start, i - 1))
                    in_seg = False
        if in_seg:
            segs.append((start, total - 1))
        return segs

    row_segs = _segments(row_separators, n_rows)
    col_segs = _segments(col_separators, n_cols)

    # ─── Combinar en bloques ──────────────────────────────────────────────────
    blocks: List[BlockRegion] = []
    for r_start, r_end in row_segs:
        for c_start, c_end in col_segs:
            r_cnt = r_end - r_start + 1
            c_cnt = c_end - c_start + 1
            if r_cnt < min_rows or c_cnt < min_cols:
                continue

            total_cells = r_cnt * c_cnt
            filled = sum(
                1
                for r in range(r_start, min(r_end + 1, n_rows))
                for c in range(c_start, min(c_end + 1, n_cols))
                if normalized[r][c]
            )
            if filled == 0:
                continue

            blocks.append(BlockRegion(
                start_row=r_start,
                end_row=r_end,
                start_col=c_start,
                end_col=c_end,
                density=filled / total_cells,
            ))

    return blocks


# ──────────────────────────────────────────────────────────────────────────────
# Perfilado completo de hoja
# ──────────────────────────────────────────────────────────────────────────────

def _extract_xls_sheet_data(filepath: str, sheet_name: str, max_rows: int) -> tuple:
    """Lee metadatos estructurales de un archivo .xls usando xlrd."""
    import xlrd

    wb = None
    try:
        try:
            wb = xlrd.open_workbook(filepath, formatting_info=True)
        except Exception:
            wb = xlrd.open_workbook(filepath, formatting_info=False)

        resolved_name = sheet_name
        if resolved_name not in wb.sheet_names():
            for name in wb.sheet_names():
                if resolved_name.lower() in name.lower():
                    resolved_name = name
                    break

        ws = wb.sheet_by_name(resolved_name)
        rows = min(ws.nrows, max_rows)
        cols = ws.ncols

        merged_regions: List[MergedRegion] = []
        for rlo, rhi, clo, chi in list(getattr(ws, "merged_cells", []))[:50]:
            try:
                cell_val = str(ws.cell_value(rlo, clo) or "")[:40]
            except Exception:
                cell_val = ""
            merged_regions.append(MergedRegion(
                min_row=rlo + 1,
                max_row=rhi,
                min_col=clo + 1,
                max_col=chi,
                value=cell_val,
            ))

        cell_map = [
            [ws.cell_type(r, c) not in (xlrd.XL_CELL_EMPTY, xlrd.XL_CELL_BLANK)
             and ws.cell_value(r, c) not in (None, "")
             for c in range(cols)]
            for r in range(rows)
        ]
        sample_rows = [
            [ws.cell_value(r, c) for c in range(cols)]
            for r in range(min(rows, 15))
        ]
        return resolved_name, rows, cols, merged_regions, cell_map, sample_rows
    finally:
        if wb is not None:
            try:
                wb.release_resources()
            except Exception:
                pass


def profile_excel_sheet(
    filepath: str,
    sheet_name: str,
    max_rows: int = 200,
) -> SheetProfile:
    """
    Fase 0: Perfila la estructura de una hoja Excel (.xlsx con openpyxl o .xls con xlrd).
    Libera la memoria con close()/release_resources() + gc.collect() al terminar.
    """
    wb = None
    try:
        if filepath.lower().endswith(".xls"):
            sheet_name, rows, cols, merged_regions, cell_map, sample_rows = _extract_xls_sheet_data(
                filepath, sheet_name, max_rows
            )
        else:
            wb = openpyxl.load_workbook(filepath, read_only=True, data_only=True)

            if sheet_name not in wb.sheetnames:
                for name in wb.sheetnames:
                    if sheet_name.lower() in name.lower():
                        sheet_name = name
                        break

            ws = wb[sheet_name]
            rows = min(ws.max_row or 0, max_rows)
            cols = ws.max_column or 0

            merged_regions = []
            if hasattr(ws, "merged_cells") and ws.merged_cells:
                for mr in list(ws.merged_cells.ranges)[:50]:
                    try:
                        cell_val = str(ws.cell(mr.min_row, mr.min_col).value or "")[:40]
                    except Exception:
                        cell_val = ""
                    merged_regions.append(MergedRegion(
                        min_row=mr.min_row, max_row=mr.max_row,
                        min_col=mr.min_col, max_col=mr.max_col,
                        value=cell_val,
                    ))

            cell_map = []
            sample_rows = []
            for idx, row in enumerate(ws.iter_rows(max_row=min(rows, max_rows))):
                cell_map.append([cell.value is not None for cell in row])
                if idx < 15:
                    sample_rows.append([cell.value for cell in row])

        # Densidad global
        total_cells = sum(len(r) for r in cell_map)
        filled_cells = sum(sum(r) for r in cell_map)
        density = filled_cells / total_cells if total_cells > 0 else 0.0

        # Profundidad del header (heurística de fusiones en primeras 10 filas)
        header_depth = 1
        if merged_regions:
            header_rows_with_merges = set()
            for mr in merged_regions:
                if mr.min_row <= 10:
                    for r in range(mr.min_row, mr.max_row + 1):
                        header_rows_with_merges.add(r)
            n_merged_header_rows = len(header_rows_with_merges)
            if n_merged_header_rows >= 4:
                header_depth = 4
            elif n_merged_header_rows >= 3:
                header_depth = 3
            elif n_merged_header_rows >= 2:
                header_depth = 2

        # Detección de pivot (columnas son períodos/números)
        has_pivot = False
        if cell_map and len(cell_map) > header_depth and len(sample_rows) >= header_depth:
            try:
                header_row_data = sample_rows[header_depth - 1]
                month_names = {
                    "ene", "feb", "mar", "abr", "may", "jun",
                    "jul", "ago", "sep", "oct", "nov", "dic",
                    "enero", "febrero", "marzo", "abril", "mayo", "junio",
                    "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
                }
                num_like = 0
                for cell_val in header_row_data:
                    if cell_val is None:
                        continue
                    val_str = str(cell_val).lower().strip()
                    try:
                        int(val_str)
                        num_like += 1
                    except (ValueError, TypeError):
                        if val_str in month_names or (len(val_str) <= 4 and val_str.isdigit()):
                            num_like += 1
                total_header_cols = sum(1 for v in header_row_data if v is not None)
                if total_header_cols > 0 and num_like / total_header_cols > 0.5:
                    has_pivot = True
            except Exception:
                pass

        # Complejidad
        merged_count = len(merged_regions)
        if header_depth > 3 or merged_count > 50:
            complexity = "chaotic"
        elif header_depth >= 3 or merged_count > 20:
            complexity = "complex"
        elif header_depth >= 2 or merged_count > 5:
            complexity = "moderate"
        else:
            complexity = "simple"

        profile = SheetProfile(
            name=sheet_name,
            shape=(rows, cols),
            merged_regions=merged_regions,
            header_depth=header_depth,
            blocks=_detect_blocks_from_density_map(cell_map),
            has_pivot_columns=has_pivot,
            data_density=density,
            complexity=complexity,
            estimated_header_row=header_depth - 1,
        )

        print(
            f"[Profiler-{sheet_name}] "
            f"shape={rows}x{cols} merged={merged_count} "
            f"depth={header_depth} pivot={has_pivot} "
            f"complexity={complexity} density={density:.1%}",
            flush=True,
        )
        return profile

    except Exception as exc:
        print(f"[Profiler-{sheet_name}] Error: {exc}", flush=True)
        return SheetProfile(name=sheet_name, shape=(0, 0), complexity="unknown")
    finally:
        if wb is not None:
            try:
                wb.close()
            except Exception:
                pass
        gc.collect()
