"""
app/etl/extractor.py — BizLens AI ETL Package

Fase 2 del pipeline ETL: extracción determinista con Pandas.

Usa el SheetStructure generado por la IA (Fase 1) para leer el DataFrame
de forma precisa, sin alucinaciones. Pandas lee los valores exactos del Excel.

Funciones públicas:
    extract_data_from_sheet_deterministic(df_raw, structure, sheet_name, ...) -> List[dict]

    Helpers internos:
        _is_total_row_v2   — TotalRowDetector v2 (keywords + criterio matemático)
        infer_locale       — Inferencia de locale numérico por columna ('ar' / 'us' / 'auto')
        _safe_float        — Conversión segura a float con soporte de locale
        _safe_date         — Conversión segura a date
        _infer_date_context — Infiere año/mes del nombre de hoja o contexto global
"""
import re
import traceback
from datetime import datetime
from typing import Any, Dict, List, Optional

import pandas as pd

from .constants import TOTAL_KEYWORDS
from .etl_types import SheetStructure

# ──────────────────────────────────────────────────────────────────────────────
# Helpers
# ──────────────────────────────────────────────────────────────────────────────

def _is_total_row_v2(
    row: pd.Series,
    keywords: List[str],
    df_above: pd.DataFrame = None,
) -> bool:
    """
    TotalRowDetector v2: Doble criterio para identificar filas de totales.

    Criterio 1 (Keywords): Busca palabras clave en las primeras 3 columnas.
    Criterio 2 (Matemático): ≥3 columnas numéricas son la suma exacta de las filas anteriores.
    Se aplica OR entre criterios: si cualquiera es True, la fila es descartada.
    """
    all_keywords = list(keywords) + TOTAL_KEYWORDS

    # Criterio 1: Keyword en primeras 3 celdas
    for val in list(row.values)[:3]:
        val_str = str(val).strip().lower()
        for kw in all_keywords:
            kw_lower = kw.lower()
            if (
                val_str == kw_lower
                or val_str.startswith(f"{kw_lower} ")
                or val_str.startswith(f"{kw_lower}:")
                or val_str.startswith(f"{kw_lower}-")
            ):
                return True

    # Criterio 2: Matemático (solo si tenemos contexto de filas anteriores)
    if df_above is not None and len(df_above) >= 2:
        try:
            numeric_cols = [
                c for c in row.index
                if pd.api.types.is_numeric_dtype(type(row[c]))
                or (not pd.isna(row[c]) and isinstance(row[c], (int, float)))
            ]
            if len(numeric_cols) >= 3:
                matches = 0
                for col in numeric_cols:
                    try:
                        col_sum = pd.to_numeric(df_above[col], errors="coerce").sum()
                        row_val = float(row[col]) if not pd.isna(row[col]) else 0.0
                        tolerance = max(abs(col_sum) * 0.01, 2.0)
                        if abs(row_val - col_sum) <= tolerance and abs(col_sum) > 0:
                            matches += 1
                    except Exception:
                        continue
                if matches >= 3:
                    return True
        except Exception:
            pass

    return False


def _strip_currency_tokens(raw_val: Any) -> str:
    cleaned = re.sub(r"(?i)\b(?:ars|usd|eur)\b", "", str(raw_val))
    return (
        cleaned.replace("$", "")
               .replace("€", "")
               .replace("\xa0", "")
               .replace(" ", "")
               .strip()
    )


def infer_locale(values: Any) -> str:
    """
    Infiere el formato numérico predominante de una columna ('ar', 'us' o 'auto').

    Evita ambigüedades en valores de exactamente 3 decimales o separadores únicos
    como '0,125' vs '1.250' en formato argentino/europeo frente a '0.125' vs '1,250'
    en formato anglosajón.
    """
    ar_votes = 0
    us_votes = 0

    for val in values:
        if val is None or isinstance(val, (int, float)):
            continue
        try:
            if pd.isna(val):
                continue
        except (TypeError, ValueError):
            pass

        cleaned = _strip_currency_tokens(val).lstrip("+-")
        if not cleaned or any(ch.isalpha() for ch in cleaned):
            continue

        has_dot = "." in cleaned
        has_comma = "," in cleaned

        if has_dot and has_comma:
            if cleaned.rfind(",") > cleaned.rfind("."):
                ar_votes += 2
            else:
                us_votes += 2
        elif has_dot:
            if cleaned.count(".") > 1:
                ar_votes += 2
            else:
                int_part, dec_part = cleaned.split(".", 1)
                if dec_part.isdigit() and (int_part == "0" or len(dec_part) != 3):
                    us_votes += 1
        elif has_comma:
            if cleaned.count(",") > 1:
                us_votes += 2
            else:
                int_part, dec_part = cleaned.split(",", 1)
                if dec_part.isdigit() and (int_part == "0" or len(dec_part) != 3):
                    ar_votes += 1

    if ar_votes > us_votes:
        return "ar"
    if us_votes > ar_votes:
        return "us"
    return "auto"


def _safe_float(val: Any, locale: str = "auto") -> Optional[float]:
    """
    Convierte un valor a float limpiando símbolos monetarios y separadores de miles.
    Soporta locale explícito o inferido por columna ('ar', 'us', 'auto') para distinguir
    correctamente casos como '0,125' -> 0.125 y '1.250' -> 1250.0 en formato argentino.
    """
    if val is None:
        return None
    try:
        if pd.isna(val):
            return None
    except (TypeError, ValueError):
        pass
    try:
        if isinstance(val, str):
            cleaned = _strip_currency_tokens(val)
            if cleaned in ("", "-", "nan", "NaN", "inf", "-inf", "Infinity"):
                return None

            has_dot = "." in cleaned
            has_comma = "," in cleaned

            if has_dot and has_comma:
                if cleaned.rfind(",") > cleaned.rfind("."):
                    # Formato argentino/europeo: 1.250,50 → 1250.50
                    cleaned = cleaned.replace(".", "").replace(",", ".")
                else:
                    # Formato anglosajón: 1,234.56 → 1234.56
                    cleaned = cleaned.replace(",", "")
            elif has_comma:
                if cleaned.count(",") > 1:
                    cleaned = cleaned.replace(",", "")
                elif locale == "us" and re.match(r"^[+-]?[1-9]\d{0,2},\d{3}$", cleaned):
                    cleaned = cleaned.replace(",", "")
                else:
                    cleaned = cleaned.replace(",", ".")
            elif has_dot:
                if cleaned.count(".") > 1:
                    cleaned = cleaned.replace(".", "")
                elif locale == "ar" and re.match(r"^[+-]?[1-9]\d{0,2}\.\d{3}$", cleaned):
                    cleaned = cleaned.replace(".", "")

            result = float(cleaned)
        else:
            result = float(val)

        if result != result or result in (float("inf"), float("-inf")):
            return None
        return result
    except (ValueError, TypeError):
        return None


def _safe_date(
    val: Any,
    fallback_year: int = None,
    fallback_month: int = None,
) -> Optional[Any]:
    """
    Convierte un valor a date de forma segura.
    Si el valor es solo un número de día (1-31) y se proveen año/mes, construye la fecha completa.
    """
    if val is None:
        return None
    try:
        if pd.isna(val):
            return None
    except (TypeError, ValueError):
        pass
    try:
        if isinstance(val, datetime):
            return val.date()
        if isinstance(val, pd.Timestamp):
            return val.date()
        date_str = str(val).strip()
        if date_str in ("", "nan", "nat", "NaT", "NaN"):
            return None

        # Si viene en formato ISO (ej: 2026-08-01 o 2026/08/01), dayfirst DEBE ser False para no invertir mes y día
        if re.match(r"^\d{4}[-/]\d{1,2}[-/]\d{1,2}", date_str):
            parsed = pd.to_datetime(date_str, dayfirst=False, errors="coerce")
        else:
            parsed = pd.to_datetime(date_str, dayfirst=True, errors="coerce")

        if pd.isna(parsed):
            try:
                day_num = int(float(date_str))
                if 1 <= day_num <= 31 and fallback_year and fallback_month:
                    return pd.Timestamp(
                        year=fallback_year, month=fallback_month, day=day_num
                    ).date()
            except (ValueError, TypeError):
                pass
            return None
        return parsed.date()
    except Exception:
        return None


def _infer_date_context(sheet_name: str, global_context: str = "") -> tuple:
    """
    Infiere año y mes del nombre de la hoja o del contexto global.
    Retorna (year: int, month: int).
    """
    combined = f"{sheet_name} {global_context}".lower()

    year_match = re.search(r"20[0-9]{2}", combined)
    year = int(year_match.group()) if year_match else datetime.now().year

    meses = {
        "enero": 1, "febrero": 2, "marzo": 3, "abril": 4,
        "mayo": 5, "junio": 6, "julio": 7, "agosto": 8,
        "septiembre": 9, "octubre": 10, "noviembre": 11, "diciembre": 12,
        "ene": 1, "feb": 2, "mar": 3, "abr": 4, "may": 5, "jun": 6,
        "jul": 7, "ago": 8, "sep": 9, "oct": 10, "nov": 11, "dic": 12,
        "january": 1, "february": 2, "march": 3, "april": 4, "june": 6,
        "july": 7, "august": 8, "september": 9, "october": 10,
        "november": 11, "december": 12,
    }
    month = next((num for name, num in meses.items() if name in combined), None)
    if month is None:
        month = datetime.now().month

    return year, month


# ──────────────────────────────────────────────────────────────────────────────
# Extracción principal
# ──────────────────────────────────────────────────────────────────────────────

def extract_data_from_sheet_deterministic(
    df_raw: pd.DataFrame,
    structure: SheetStructure,
    sheet_name: str,
    global_context: str = "",
    id_carga: int = None,
) -> List[dict]:
    """
    Fase 2 principal: extracción determinista con Pandas.

    Usa el SheetStructure (generado por la IA en Fase 1) para leer el DataFrame
    de manera precisa, sin alucinaciones ni inventos.

    Pipeline interno:
    1. Configurar headers según header_row / data_start_row.
    2. Eliminar columnas decorativas (columns_to_ignore).
    3. Filtrar filas de totales/subtotales (TotalRowDetector v2).
    4. Manejar tablas pivot (melt).
    5. Extraer registros usando column_mapping.
    6. Incluir columnas no mapeadas como campos extra_.

    Args:
        df_raw:         DataFrame sin procesar (header=None, de pd.read_excel/csv).
        structure:      SheetStructure con instrucciones de parsing.
        sheet_name:     Nombre de la hoja/unidad (para logs y contexto de fecha).
        global_context: Descripción global del archivo.
        id_carga:       ID del CargasHistorial (se incluye en cada registro).

    Returns:
        Lista de dicts con estructura de staging, listos para insert_records_to_staging.
    """
    print(f"[Extract-{sheet_name}] Iniciando extracción determinista...", flush=True)

    year, month = _infer_date_context(sheet_name, global_context)
    print(f"[Extract-{sheet_name}] Contexto temporal: año={year}, mes={month}", flush=True)

    records: List[dict] = []

    try:
        # ── Paso 1: Configurar headers ────────────────────────────────────────
        header_row = structure.header_row
        data_start = structure.data_start_row

        if header_row < len(df_raw):
            col_names = [
                str(v).strip() if pd.notna(v) else f"col_{i}"
                for i, v in enumerate(df_raw.iloc[header_row])
            ]
        else:
            col_names = [f"col_{i}" for i in range(len(df_raw.columns))]

        if data_start < len(df_raw):
            df = df_raw.iloc[data_start:].copy()
            df.columns = col_names[: len(df.columns)]
        else:
            print(
                f"[Extract-{sheet_name}] data_start_row ({data_start}) fuera de rango.",
                flush=True,
            )
            return []

        df = df.reset_index(drop=True)

        # ── Paso 2: Eliminar columnas decorativas ─────────────────────────────
        if structure.columns_to_ignore:
            valid_indices = [
                i for i in range(len(df.columns))
                if i not in structure.columns_to_ignore
            ]
            df = df.iloc[:, valid_indices]

        df = df.dropna(how="all")

        # ── Paso 3: Filtrar totales/subtotales (TotalRowDetector v2) ──────────
        rows_above: List[list] = []
        mask_list: List[bool] = []
        for _, row_r in df.iterrows():
            df_above_ctx = pd.DataFrame(rows_above, columns=df.columns) if rows_above else None
            is_total = _is_total_row_v2(row_r, structure.total_row_keywords, df_above_ctx)
            mask_list.append(not is_total)
            if not is_total:
                rows_above.append(row_r.tolist())

        mask = pd.Series(mask_list, index=df.index)
        removed = (~mask).sum()
        if removed > 0:
            print(f"[Extract-{sheet_name}] Filtradas {removed} filas de totales.", flush=True)
        df = df[mask].reset_index(drop=True)

        if df.empty:
            print(f"[Extract-{sheet_name}] DataFrame vacío después de filtrar.", flush=True)
            return []

        # ── Paso 4: Pivot → unpivot (si es tabla dinámica) ───────────────────
        if structure.is_pivot and structure.pivot_value_columns and structure.pivot_id_columns:
            print(f"[Extract-{sheet_name}] Detectada tabla pivot. Haciendo unpivot...", flush=True)
            try:
                id_cols  = [c for c in structure.pivot_id_columns  if c in df.columns]
                val_cols = [c for c in structure.pivot_value_columns if c in df.columns]
                if id_cols and val_cols:
                    df = pd.melt(
                        df,
                        id_vars=id_cols,
                        value_vars=val_cols,
                        var_name="periodo",
                        value_name="valor",
                    )
                    df["_periodo_parsed"] = df["periodo"].apply(
                        lambda x: _safe_date(x, year, month)
                    )
                    print(f"[Extract-{sheet_name}] Unpivot: {len(df)} filas.", flush=True)
            except Exception as exc:
                print(f"[Extract-{sheet_name}] Error en unpivot: {exc}. Continuando.", flush=True)

        # ── Paso 5: Resolver column_mapping ──────────────────────────────────
        mapping = structure.column_mapping
        module_type = structure.module_type.lower()

        fecha_col     = None
        entidad_col   = None
        metrica_1_col = None
        metrica_2_col = None
        turno_col     = None
        obs_col       = None
        extra_cols: Dict[str, str] = {}

        for excel_col, system_field in mapping.items():
            sf = system_field.lower().strip()
            if sf == "fecha":
                fecha_col = excel_col
            elif sf == "entidad":
                entidad_col = excel_col
            elif sf == "metrica_1":
                metrica_1_col = excel_col
            elif sf == "metrica_2":
                metrica_2_col = excel_col
            elif sf == "turno":
                turno_col = excel_col
            elif sf == "observaciones":
                obs_col = excel_col
            elif sf.startswith("extra_"):
                extra_cols[sf.replace("extra_", "")] = excel_col

        # ── Paso 6: Iterar filas y construir registros ────────────────────────
        mapped_cols = set(filter(None, [
            fecha_col, entidad_col, metrica_1_col, metrica_2_col, turno_col, obs_col
        ])) | set(extra_cols.values())

        m1_locale = infer_locale(df[metrica_1_col]) if metrica_1_col and metrica_1_col in df.columns else "auto"
        m2_locale = infer_locale(df[metrica_2_col]) if metrica_2_col and metrica_2_col in df.columns else "auto"

        for idx, row in df.iterrows():
            try:
                # Fecha
                fecha_obj = None
                if fecha_col and fecha_col in df.columns:
                    fecha_obj = _safe_date(row[fecha_col], year, month)
                if fecha_obj is None and "_periodo_parsed" in df.columns:
                    fecha_obj = row.get("_periodo_parsed")
                if fecha_obj is None:
                    fecha_obj = pd.Timestamp(year=year, month=month, day=1).date()

                # Entidad
                entidad = None
                if entidad_col and entidad_col in df.columns:
                    val = row[entidad_col]
                    if pd.notna(val) and str(val).strip():
                        entidad = str(val).strip()

                # Métricas
                m1 = _safe_float(row[metrica_1_col], locale=m1_locale) if metrica_1_col and metrica_1_col in df.columns else None
                m2 = _safe_float(row[metrica_2_col], locale=m2_locale) if metrica_2_col and metrica_2_col in df.columns else None

                # Turno
                turno = None
                if turno_col and turno_col in df.columns:
                    val = row[turno_col]
                    if pd.notna(val) and str(val).strip():
                        turno = str(val).strip()

                # Observaciones
                obs = None
                if obs_col and obs_col in df.columns:
                    val = row[obs_col]
                    if pd.notna(val) and str(val).strip():
                        obs = str(val).strip()

                # Campos extra explícitos
                extra = {"origen_hoja": sheet_name}
                for field_name, excel_col_name in extra_cols.items():
                    if excel_col_name in df.columns:
                        val = row[excel_col_name]
                        if pd.notna(val):
                            extra[field_name] = val if not isinstance(val, float) else round(val, 4)

                # Todas las columnas no mapeadas como extra automáticos
                for col in df.columns:
                    if col in mapped_cols or col.startswith("_") or col.startswith("col_"):
                        continue
                    val = row[col]
                    val_str = str(val).strip().lower()
                    if pd.notna(val) and val_str and val_str not in ("nan", "nat", ""):
                        clean_key = (
                            re.sub(r"[^a-zA-Z0-9_áéíóúñ ]", "", str(col))
                            .strip().replace(" ", "_").lower()
                        )
                        if clean_key and clean_key not in extra:
                            extra[clean_key] = val if not isinstance(val, float) else round(val, 4)

                # Raw data para FactDinamica
                raw_dict = {}
                for col in df.columns:
                    val = row[col]
                    if pd.notna(val):
                        raw_dict[str(col)] = val if not isinstance(val, float) else round(val, 4)
                extra["_raw_data"] = raw_dict

                # Filtrar filas completamente vacías
                if entidad is None and m1 is None and m2 is None:
                    continue

                records.append({
                    "tipo":          module_type,
                    "fecha":         fecha_obj,
                    "entidad":       entidad,
                    "metrica_1":     m1,
                    "metrica_2":     m2,
                    "turno":         turno,
                    "observaciones": obs,
                    "extra":         extra,
                    "id_carga":      id_carga,
                })

            except Exception as row_err:
                print(f"[Extract-{sheet_name}] Error en fila {idx}: {row_err}", flush=True)
                continue

        print(f"[Extract-{sheet_name}] ✓ Extraídos {len(records)} registros válidos.", flush=True)

    except Exception as exc:
        print(f"[Extract-{sheet_name}] Error crítico: {exc}", flush=True)
        traceback.print_exc()

    return records
