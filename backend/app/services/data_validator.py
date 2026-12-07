"""
data_validator.py — BizLens AI Enterprise
Motor de validación de registros ETL antes de la inserción en staging.

Implementa el estado AMBIGUOUS para registros con datos incompletos o
sospechosos que requieren revisión humana antes de ser aprobados.

Estados posibles:
- VALID:     Registro completo y confiable → staging directo
- AMBIGUOUS: Datos incompletos o sospechosos → cuarentena para revisión
- INVALID:   Dato claramente incorrecto → descartado con log de error
"""
import re
from dataclasses import dataclass, field
from datetime import date, datetime
from typing import Any, Dict, List, Optional, Tuple

# ── Umbrales de validación (configurables por módulo) ────────────────────────

VALIDATION_CONFIG = {
    "operaciones": {
        "metrica_1_min": 0,
        "metrica_1_max": 1_000_000,    # Máx producción diaria razonable
        "metrica_2_min": 0,
        "metrica_2_max": 500_000,      # Máx merma diaria razonable
        "require_fecha": True,
        "require_metrica_1": False,    # Puede haber días sin producción
        "merma_ratio_max": 0.6,        # Si merma > 60% producción → AMBIGUOUS
    },
    "finanzas": {
        "metrica_1_min": -10_000_000,  # Costos pueden ser negativos (ajustes)
        "metrica_1_max": 10_000_000,
        "metrica_2_min": -10_000_000,
        "metrica_2_max": 10_000_000,
        "require_fecha": True,
        "require_metrica_1": False,
    },
    "asistencia": {
        "metrica_1_min": 0,
        "metrica_1_max": 24,           # Horas trabajadas
        "require_fecha": True,
        "require_metrica_1": False,
    },
    "default": {
        "metrica_1_min": -10_000_000_000,
        "metrica_1_max":  10_000_000_000,
        "require_fecha": False,
        "require_metrica_1": False,
    },
}

# Año mínimo/máximo razonable para fechas
DATE_YEAR_MIN = 2000
DATE_YEAR_MAX = datetime.now().year + 2

# Palabras que sugieren filas de encabezado que se colaron en los datos
HEADER_LIKE_STRINGS = {
    "fecha", "date", "day", "dia", "producto", "product", "item",
    "maquina", "machine", "turno", "shift", "cantidad", "total",
    "metrica", "valor", "value", "operador", "operario", "employee",
    "departamento", "area", "sector", "nombre", "name",
}


# ── Resultado de validación ───────────────────────────────────────────────────

@dataclass
class ValidationResult:
    status: str                         # VALID / AMBIGUOUS / INVALID
    warnings: List[str] = field(default_factory=list)   # Para AMBIGUOUS: qué está mal
    errors: List[str] = field(default_factory=list)     # Para INVALID: por qué se descarta
    confidence: float = 1.0             # 0.0-1.0: qué tan seguro está el validador


# ── Validador principal ───────────────────────────────────────────────────────

class DataValidator:
    """
    Valida registros individuales del ETL antes de insertarlos en staging.
    Implementa reglas de negocio que detectan:
    - Fechas fuera de rango o inválidas
    - Métricas imposibles (negativos donde no corresponde, outliers extremos)
    - Filas que son encabezados camuflados
    - Registros completamente vacíos
    - Ratios físicamente imposibles (merma > producción)
    """

    def __init__(self, module_type: str = "default"):
        self.config = VALIDATION_CONFIG.get(module_type, VALIDATION_CONFIG["default"])
        self.module_type = module_type
        self._validated_count = 0
        self._ambiguous_count = 0
        self._invalid_count = 0

    @property
    def stats(self) -> Dict[str, int]:
        return {
            "validated": self._validated_count,
            "ambiguous": self._ambiguous_count,
            "invalid": self._invalid_count,
        }

    def validate(self, record: Dict[str, Any]) -> ValidationResult:
        """
        Valida un registro y retorna su estado.
        El record debe tener el formato estándar del ETL:
        {tipo, fecha, entidad, metrica_1, metrica_2, turno, observaciones, extra}
        """
        warnings = []
        errors = []
        confidence = 1.0

        fecha = record.get("fecha")
        entidad = record.get("entidad")
        m1 = record.get("metrica_1")
        m2 = record.get("metrica_2")

        # ── Validaciones INVALID (descartar el registro) ──────────────────────

        # 1. Registro completamente vacío
        if fecha is None and entidad is None and m1 is None and m2 is None:
            errors.append("Registro completamente vacío (sin fecha, entidad ni métricas)")
            self._invalid_count += 1
            return ValidationResult("INVALID", errors=errors, confidence=0.0)

        # 2. Entidad que parece un encabezado
        if entidad and str(entidad).strip().lower() in HEADER_LIKE_STRINGS:
            errors.append(f"Entidad '{entidad}' parece un encabezado de columna filtrado incorrectamente")
            self._invalid_count += 1
            return ValidationResult("INVALID", errors=errors, confidence=0.0)

        # 3. Métricas que son texto (colaron encabezados en columnas numéricas)
        if m1 is not None:
            try:
                float(m1)
            except (ValueError, TypeError):
                if str(m1).strip().lower() not in ("nan", "none", ""):
                    errors.append(f"metrica_1='{m1}' no es un número válido")
                    self._invalid_count += 1
                    return ValidationResult("INVALID", errors=errors, confidence=0.0)

        # ── Validaciones AMBIGUOUS (cuarentena para revisión) ─────────────────

        # 4. Fecha requerida pero ausente
        if self.config.get("require_fecha", False) and fecha is None:
            warnings.append("Fecha requerida pero ausente")
            confidence -= 0.3

        # 5. Fecha fuera de rango razonable
        if fecha is not None:
            try:
                year = fecha.year if hasattr(fecha, 'year') else None
                if year and (year < DATE_YEAR_MIN or year > DATE_YEAR_MAX):
                    warnings.append(f"Fecha con año={year} fuera del rango esperado ({DATE_YEAR_MIN}-{DATE_YEAR_MAX})")
                    confidence -= 0.4
            except Exception:
                warnings.append(f"Fecha con formato no reconocido: {fecha}")
                confidence -= 0.2

        # 6. metrica_1 fuera del rango esperado
        if m1 is not None:
            try:
                m1_float = float(m1)
                cfg_min = self.config.get("metrica_1_min", -1e12)
                cfg_max = self.config.get("metrica_1_max", 1e12)
                if m1_float < cfg_min or m1_float > cfg_max:
                    warnings.append(
                        f"metrica_1={m1_float:,.2f} fuera del rango esperado [{cfg_min:,.0f}, {cfg_max:,.0f}]"
                    )
                    confidence -= 0.35
                # Valores negativos en módulos donde no tienen sentido
                if m1_float < 0 and self.module_type in ("operaciones", "asistencia"):
                    warnings.append(f"metrica_1 negativa ({m1_float}) inusual para módulo '{self.module_type}'")
                    confidence -= 0.2
            except (ValueError, TypeError):
                pass

        # 7. metrica_2 fuera del rango
        if m2 is not None:
            try:
                m2_float = float(m2)
                cfg_min = self.config.get("metrica_2_min", -1e12)
                cfg_max = self.config.get("metrica_2_max", 1e12)
                if m2_float < cfg_min or m2_float > cfg_max:
                    warnings.append(
                        f"metrica_2={m2_float:,.2f} fuera del rango [{cfg_min:,.0f}, {cfg_max:,.0f}]"
                    )
                    confidence -= 0.25
            except (ValueError, TypeError):
                pass

        # 8. Ratio merma/producción imposible (solo para operaciones)
        if self.module_type == "operaciones" and m1 is not None and m2 is not None:
            try:
                prod = float(m1)
                merma = float(m2)
                if prod > 0:
                    ratio = merma / prod
                    max_ratio = self.config.get("merma_ratio_max", 0.6)
                    if ratio > max_ratio:
                        warnings.append(
                            f"Ratio merma/producción={ratio:.1%} supera el límite aceptable ({max_ratio:.0%})"
                        )
                        confidence -= 0.3
                elif merma > 0 and prod == 0:
                    warnings.append("Merma reportada pero producción=0 (físicamente imposible)")
                    confidence -= 0.4
            except (ValueError, TypeError, ZeroDivisionError):
                pass

        # 9. Entidad sospechosamente larga (podría ser un error de parseo)
        if entidad and len(str(entidad)) > 200:
            warnings.append(f"Entidad demasiado larga ({len(str(entidad))} chars): posible error de parseo")
            confidence -= 0.2

        # ── Clasificación final ───────────────────────────────────────────────

        confidence = max(0.0, min(1.0, confidence))

        if confidence < 0.5 or warnings:
            self._ambiguous_count += 1
            return ValidationResult("AMBIGUOUS", warnings=warnings, confidence=confidence)

        self._validated_count += 1
        return ValidationResult("VALID", confidence=confidence)


def validate_batch(
    records: List[Dict[str, Any]],
    module_type: str = "default",
) -> Tuple[List[Dict], List[Dict], List[Dict]]:
    """
    Valida un lote de registros del ETL.
    Retorna tupla: (válidos, ambiguos, inválidos)

    Los registros ambiguos e inválidos incluyen el campo '_validation' con
    el resultado de la validación para auditoría.
    """
    validator = DataValidator(module_type)
    valid_records = []
    ambiguous_records = []
    invalid_records = []

    for rec in records:
        result = validator.validate(rec)
        rec_with_meta = {
            **rec,
            "_validation_status": result.status,
            "_validation_warnings": result.warnings,
            "_validation_errors": result.errors,
            "_validation_confidence": result.confidence,
        }

        if result.status == "VALID":
            valid_records.append(rec)
        elif result.status == "AMBIGUOUS":
            ambiguous_records.append(rec_with_meta)
        else:  # INVALID
            invalid_records.append(rec_with_meta)

    return valid_records, ambiguous_records, invalid_records
