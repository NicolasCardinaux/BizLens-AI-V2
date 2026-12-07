"""
test_etl_golden.py — BizLens AI
Batería de tests unitarios y estructurales para el motor ETL.

Genera planillas Excel (.xlsx) sintéticas en memoria/tmp_path durante la ejecución
de pytest (sin depender de archivos reales o propietarios en el repositorio).

Tests verifican:
1. Que las planillas sintéticas de producción y finanzas se generan y leen correctamente
2. Que ExcelProfiler detecta estructura, complejidad y libera recursos sin ResourceWarning
3. Que _is_total_row_v2 detecta filas de totales por keywords y por suma matemática
4. Que la idempotencia SHA-256 produce hashes consistentes y diferenciados
5. Que _safe_float y _safe_date normalizan correctamente formatos argentinos y estándar
"""
import gc
import hashlib
import os
import sys
import warnings
from datetime import date
from pathlib import Path
from unittest.mock import MagicMock

import openpyxl
import pandas as pd
import pytest

# ── Patchar la DB ANTES de importar cualquier módulo app.* ───────────────────
# Esto evita que SQLAlchemy intente crear tablas JSONB en SQLite al correr standalone.
os.environ.setdefault("DATABASE_URL", "sqlite:///:memory:")
os.environ.setdefault("SECRET_KEY", "test-secret-key-for-unit-tests-only!")
os.environ.setdefault("ENCRYPTION_KEY", "T3st_K3y_F0r_T3st1ng_0nly_32b=!")
os.environ.setdefault("GEMINI_API_KEY", "test-key")

sys.modules.setdefault("app.database", MagicMock())
sys.modules.setdefault("app.models", MagicMock())

sys.path.insert(0, str(Path(__file__).parent.parent.parent))

ETL_AVAILABLE = False
ETL_IMPORT_ERROR = ""

try:
    from app.etl.extractor import _is_total_row_v2, _safe_date, _safe_float
    from app.etl.profiler import profile_excel_sheet
    ETL_AVAILABLE = True
except ImportError as e:
    ETL_IMPORT_ERROR = str(e)
except Exception as e:
    ETL_IMPORT_ERROR = str(e)


def _create_produccion_xlsx(dest: Path) -> Path:
    """Crea una planilla sintética de producción en dest."""
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Produccion_Marzo"
    ws.append([
        "Fecha", "Turno", "Máquina", "Producto",
        "Unidades Producidas", "Unidades de Merma", "Horas Trabajadas",
    ])
    rows = [
        ["2025-03-01", "Mañana", "Inyectora 1", "Caja Organizadora", 1200, 24, 8.0],
        ["2025-03-01", "Tarde", "Inyectora 2", "Maceta 20cm", 950, 19, 8.0],
        ["2025-03-02", "Mañana", "Inyectora 1", "Silla Plástica", 640, 12, 7.5],
        ["2025-03-02", "Noche", "Inyectora 3", "Mesa Jardín", 310, 8, 8.0],
        ["TOTAL", "", "", "", 3100, 63, 31.5],
    ]
    for r in rows:
        ws.append(r)
    wb.save(dest)
    wb.close()
    return dest


def _create_finanzas_xlsx(dest: Path) -> Path:
    """Crea una planilla sintética financiera en dest."""
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Finanzas_Marzo"
    ws.append([
        "Fecha", "Categoría de Producto",
        "Costo Total de Materia Prima ($)", "Ingresos Brutos por Venta ($)",
    ])
    rows = [
        ["2025-03-01", "Caja Organizadora", "12.500,50", "24.900,00"],
        ["2025-03-02", "Maceta 20cm", "8.340,25", "16.500,75"],
        ["2025-03-03", "Silla Plástica", "15.200,00", "29.800,00"],
        ["Total General", "", "36.040,75", "71.200,75"],
    ]
    for r in rows:
        ws.append(r)
    wb.save(dest)
    wb.close()
    return dest


def _file_hash(filepath: Path) -> str:
    h = hashlib.sha256()
    with open(filepath, "rb") as f:
        for chunk in iter(lambda: f.read(8192), b""):
            h.update(chunk)
    return h.hexdigest()


@pytest.fixture()
def synthetic_excels(tmp_path: Path) -> dict[str, Path]:
    """Genera las planillas sintéticas en tmp_path para cada test."""
    prod_path = _create_produccion_xlsx(tmp_path / "produccion_sintetica.xlsx")
    fin_path = _create_finanzas_xlsx(tmp_path / "finanzas_sinteticas.xlsx")
    return {
        "produccion": prod_path,
        "finanzas": fin_path,
    }


# ─────────────────────────────────────────────────────────────────────────────
# SUITE 1: Integridad de planillas sintéticas
# ─────────────────────────────────────────────────────────────────────────────

class TestFileIntegrity:
    """Verifica que las planillas sintéticas se generan y leen correctamente."""

    @pytest.mark.parametrize("kind,expected_sheet,min_rows", [
        ("produccion", "Produccion_Marzo", 5),
        ("finanzas", "Finanzas_Marzo", 4),
    ])
    def test_synthetic_file_exists_and_opens(
        self, synthetic_excels, kind, expected_sheet, min_rows
    ):
        filepath = synthetic_excels[kind]
        assert filepath.exists()
        assert filepath.stat().st_size > 0

        with pd.ExcelFile(str(filepath), engine="openpyxl") as xl:
            assert expected_sheet in xl.sheet_names
            df = xl.parse(expected_sheet)
            assert len(df) >= min_rows

    @pytest.mark.parametrize("kind", ["produccion", "finanzas"])
    def test_file_hash_stability(self, synthetic_excels, kind):
        filepath = synthetic_excels[kind]
        hash1 = _file_hash(filepath)
        hash2 = _file_hash(filepath)
        assert hash1 == hash2
        assert len(hash1) == 64


# ─────────────────────────────────────────────────────────────────────────────
# SUITE 2: ExcelProfiler — Motor ETL Fase 0
# ─────────────────────────────────────────────────────────────────────────────

@pytest.mark.skipif(
    not ETL_AVAILABLE,
    reason=f"ETL engine no disponible: {ETL_IMPORT_ERROR if not ETL_AVAILABLE else ''}",
)
class TestExcelProfiler:
    """Verifica que ExcelProfiler detecta estructura correctamente."""

    @pytest.mark.parametrize("kind,sheet_name", [
        ("produccion", "Produccion_Marzo"),
        ("finanzas", "Finanzas_Marzo"),
    ])
    def test_profiler_runs_without_error(self, synthetic_excels, kind, sheet_name):
        filepath = synthetic_excels[kind]
        profile = profile_excel_sheet(str(filepath), sheet_name)
        assert profile is not None
        assert profile.name == sheet_name
        assert profile.shape[0] > 0
        assert profile.shape[1] >= 4
        assert profile.complexity in ("simple", "moderate")

    def test_profiler_releases_memory(self, synthetic_excels):
        """El profiler debe cerrar el workbook y liberar memoria (sin ResourceWarning)."""
        filepath = synthetic_excels["produccion"]
        gc.collect()
        with warnings.catch_warnings(record=True) as w:
            warnings.simplefilter("always")
            profile_excel_sheet(str(filepath), "Produccion_Marzo")
            gc.collect()
            resource_warnings = [x for x in w if issubclass(x.category, ResourceWarning)]
            assert len(resource_warnings) == 0, (
                f"El profiler dejó recursos abiertos: {resource_warnings}"
            )


# ─────────────────────────────────────────────────────────────────────────────
# SUITE 3: TotalRowDetector v2
# ─────────────────────────────────────────────────────────────────────────────

@pytest.mark.skipif(not ETL_AVAILABLE, reason="ETL engine no disponible")
class TestTotalRowDetector:
    """Verifica que _is_total_row_v2 detecta y NO detecta filas de totales correctamente."""

    def _make_row(self, data: dict) -> pd.Series:
        return pd.Series(data)

    @pytest.mark.parametrize("first_col", [
        "Total", "TOTAL", "total", "Total General",
        "Subtotal", "SUB-TOTAL", "Promedio", "Suma",
        "Acumulado", "Total neto", "Totales",
        "total:", "total general", "TOTALIZADOR",
    ])
    def test_detects_total_by_keyword(self, first_col):
        row = self._make_row({"col_a": first_col, "col_b": 100.0, "col_c": 200.0})
        assert _is_total_row_v2(row, []) is True, (
            f"Debería detectar '{first_col}' como fila de total"
        )

    def test_detects_total_by_math(self):
        """Detecta fila de total matemáticamente cuando la suma de columnas coincide."""
        data_rows = [
            {"col_a": "Item 1", "val1": 100.0, "val2": 50.0, "val3": 30.0},
            {"col_a": "Item 2", "val1": 200.0, "val2": 80.0, "val3": 70.0},
            {"col_a": "Item 3", "val1": 150.0, "val2": 40.0, "val3": 20.0},
        ]
        df_above = pd.DataFrame(data_rows)
        total_row = pd.Series({
            "col_a": "Linea misteriosa",
            "val1": 450.0,
            "val2": 170.0,
            "val3": 120.0,
        })
        assert _is_total_row_v2(total_row, [], df_above) is True, (
            "Debería detectar fila de total por coincidencia matemática"
        )

    @pytest.mark.parametrize("first_col", [
        "Línea Producción 1", "Turno Mañana", "Producto A",
        "2025-01-15", "Máquina #3", "Operario García",
    ])
    def test_does_not_flag_data_rows(self, first_col):
        row = self._make_row({"col_a": first_col, "col_b": 150.0, "col_c": 75.0})
        assert _is_total_row_v2(row, []) is False, (
            f"No debería detectar '{first_col}' como fila de total"
        )

    def test_does_not_flag_partial_math_match(self):
        """No debe detectar total si solo 2 columnas coinciden (necesita ≥3)."""
        data_rows = [
            {"col_a": "Item 1", "val1": 100.0, "val2": 50.0},
            {"col_a": "Item 2", "val1": 200.0, "val2": 80.0},
        ]
        df_above = pd.DataFrame(data_rows)
        row = pd.Series({"col_a": "Linea", "val1": 300.0, "val2": 130.0})
        result = _is_total_row_v2(row, [], df_above)
        assert result is False, "No debería detectar total con solo 2 columnas numéricas"


# ─────────────────────────────────────────────────────────────────────────────
# SUITE 4: Idempotencia SHA-256
# ─────────────────────────────────────────────────────────────────────────────

class TestIdempotency:
    """Verifica el mecanismo de detección de archivos duplicados."""

    @pytest.mark.parametrize("kind", ["produccion", "finanzas"])
    def test_same_file_same_hash(self, synthetic_excels, kind):
        filepath = synthetic_excels[kind]
        assert _file_hash(filepath) == _file_hash(filepath)

    def test_different_files_different_hash(self, synthetic_excels):
        hash1 = _file_hash(synthetic_excels["produccion"])
        hash2 = _file_hash(synthetic_excels["finanzas"])
        assert hash1 != hash2

    def test_hash_is_sha256_length(self, synthetic_excels):
        h = _file_hash(synthetic_excels["produccion"])
        assert len(h) == 64
        assert all(c in "0123456789abcdef" for c in h)


# ─────────────────────────────────────────────────────────────────────────────
# SUITE 5: Safe Converters
# ─────────────────────────────────────────────────────────────────────────────

@pytest.mark.skipif(not ETL_AVAILABLE, reason="ETL engine no disponible")
class TestSafeConverters:
    """Verifica que _safe_float y _safe_date manejan correctamente valores edge-case."""

    @pytest.mark.parametrize("value,expected", [
        (100, 100.0),
        (3.14, 3.14),
        ("1250.50", 1250.5),
        ("1.250,50", 1250.5),
        ("$ 12.345,67", 12345.67),
        ("1.234.567,89", 1234567.89),
        ("-1.250,50", -1250.5),
        ("$1,234.56", 1234.56),
        ("ARS 4.500,25", 4500.25),
        ("", None),
        (None, None),
        (float("nan"), None),
        ("nan", None),
        ("-", None),
        ("100 kg", None),
    ])
    def test_safe_float(self, value, expected):
        result = _safe_float(value)
        if expected is None:
            assert result is None, f"_safe_float({value!r}) = {result!r}, esperado None"
        else:
            assert result == pytest.approx(expected, rel=1e-4), (
                f"_safe_float({value!r}) = {result!r}, esperado {expected!r}"
            )

    @pytest.mark.parametrize("value", [
        "2025-01-15",
        "15/01/2025",
        "01-15-2025",
        "2025-01-15T00:00:00",
    ])
    def test_safe_date_valid(self, value):
        result = _safe_date(value)
        assert result is not None, f"_safe_date({value!r}) retornó None pero debería parsear"
        assert isinstance(result, date)

    @pytest.mark.parametrize("value", [
        None,
        float("nan"),
        "",
        "not a date",
        "nan",
    ])
    def test_safe_date_invalid(self, value):
        result = _safe_date(value)
        assert result is None, f"_safe_date({value!r}) = {result!r}, debería ser None"
