"""
app/etl/etl_types.py — BizLens AI ETL Package

Tipos de datos compartidos por todos los módulos del ETL:
- Dataclasses de perfilado (MergedRegion, BlockRegion, SheetProfile)
- Modelos Pydantic de validación (SheetStructure, SupervisorVerification)

Importar SOLO desde aquí para evitar dependencias circulares.
"""
from dataclasses import dataclass, field
from typing import Dict, List, Optional, Tuple

from pydantic import BaseModel, Field

# ─────────────────────────────────────────────────────────────────────────────
# Dataclasses del Profiler (openpyxl)
# ─────────────────────────────────────────────────────────────────────────────

@dataclass
class MergedRegion:
    """Representa una región de celdas fusionadas en openpyxl (coordenadas 1-based)."""
    min_row: int
    max_row: int
    min_col: int
    max_col: int
    value: str = ""


@dataclass
class BlockRegion:
    """Bloque independiente de datos detectado por el análisis de densidad."""
    start_row: int
    end_row:   int
    start_col: int
    end_col:   int
    density:   float = 0.0


@dataclass
class SheetProfile:
    """
    Resultado del análisis estructural de una hoja (Fase 0 — openpyxl).
    Se genera ANTES de que Pandas abra el archivo para liberar memoria.
    """
    name:             str
    shape:            Tuple[int, int]                        # (filas, columnas)
    merged_regions:   List[MergedRegion] = field(default_factory=list)
    header_depth:     int = 1                                # Niveles de header
    blocks:           List[BlockRegion]  = field(default_factory=list)
    has_pivot_columns: bool = False                          # Columnas son períodos/fechas
    data_density:     float = 0.0                            # % celdas no vacías
    complexity:       str = "simple"                         # simple/moderate/complex/chaotic
    estimated_header_row: int = 0

    def to_dict(self) -> dict:
        """Serializa el perfil a dict para guardar en JSONB."""
        return {
            "name": self.name,
            "shape": list(self.shape),
            "merged_count": len(self.merged_regions),
            "merged_sample": [
                {"r": m.min_row, "c": m.min_col, "val": m.value[:30]}
                for m in self.merged_regions[:5]
            ],
            "header_depth": self.header_depth,
            "block_count": len(self.blocks),
            "has_pivot_columns": self.has_pivot_columns,
            "data_density": round(self.data_density, 3),
            "complexity": self.complexity,
            "estimated_header_row": self.estimated_header_row,
        }


# ─────────────────────────────────────────────────────────────────────────────
# Modelos Pydantic — Output de la IA
# ─────────────────────────────────────────────────────────────────────────────

class SheetStructure(BaseModel):
    """
    Esquema que la IA devuelve para describir la estructura de una hoja.
    Usado como instrucciones de parsing para la Fase 2 (extracción determinista).
    """
    header_row:          int          = Field(description="Índice 0-based de la fila de encabezados reales")
    data_start_row:      int          = Field(description="Índice 0-based donde comienzan los datos reales")
    is_pivot:            bool         = Field(default=False, description="True si los datos están en formato pivot/tabla dinámica")
    pivot_value_columns: List[str]    = Field(default_factory=list, description="Columnas con valores numéricos a unpivotear")
    pivot_id_columns:    List[str]    = Field(default_factory=list, description="Columnas identificadoras de filas en pivot")
    columns_to_ignore:   List[int]    = Field(default_factory=list, description="Índices 0-based de columnas decorativas a ignorar")
    total_row_keywords:  List[str]    = Field(default_factory=list, description="Palabras que identifican filas de totales a excluir")
    module_type:         str          = Field(description="Tipo de datos: operaciones|finanzas|rrhh|asistencia|ventas|inventario|logistica|mantenimiento|energia|otro")
    column_mapping:      Dict[str, str] = Field(default_factory=dict, description="Mapeo: nombre_columna_excel → campo_sistema (fecha, entidad, metrica_1, etc.)")
    notes:               str          = Field(default="", description="Notas adicionales sobre la estructura")


class SupervisorVerification(BaseModel):
    """
    Respuesta del Agente Supervisor (Fase 5 — validación cruzada de totales).
    """
    coincide:             bool  = Field(description="¿Coinciden los totales de Pandas con el Excel?")
    total_leido_excel:    float = Field(description="Monto numérico de la fila 'Total General' en el Excel. 0 si no se encontró.")
    motivo_discrepancia:  str   = Field(description="'OK' si coincide, o explicación de la diferencia")
