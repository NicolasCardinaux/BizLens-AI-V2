"""
app/routers/rules_router.py — Business Rules & KPI Engine (Fase 4.2)

Gestión de KPIs configurables con umbrales Verde/Amarillo/Rojo.
Permite simular y evaluar valores contra reglas de negocio del tenant.
"""
from datetime import datetime
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict
from sqlalchemy import func
from sqlalchemy.orm import Session

from ..auth import get_current_user, require_role
from ..database import get_db, get_tenant_context
from ..models import FactDinamica, KPIDefinition, KPIThreshold, StagingUnified, User

router = APIRouter(prefix="/api/rules", tags=["business-rules"])


# ──────────────────────────────────────────────────────────────────────────────
# Schemas
# ──────────────────────────────────────────────────────────────────────────────

class ThresholdSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    nivel: str
    operador: str
    valor_min: Optional[float] = None
    valor_max: Optional[float] = None
    mensaje_alerta: Optional[str] = None

class KPISchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    nombre: str
    area: Optional[str] = None
    columna_fuente: Optional[str] = None
    agregacion: str
    unidad: Optional[str] = None
    icono: Optional[str] = None
    descripcion: Optional[str] = None
    activo: bool
    thresholds: List[ThresholdSchema] = []

class KPICreate(BaseModel):
    nombre: str
    area: Optional[str] = None
    columna_fuente: Optional[str] = None
    agregacion: str = "sum"
    unidad: Optional[str] = None
    icono: Optional[str] = None
    descripcion: Optional[str] = None

class ThresholdCreate(BaseModel):
    nivel: str          # verde, amarillo, rojo
    operador: str       # gt, lt, gte, lte, eq, between
    valor_min: Optional[float] = None
    valor_max: Optional[float] = None
    mensaje_alerta: Optional[str] = None

class SimulateRequest(BaseModel):
    kpi_id: int
    value: float


# ──────────────────────────────────────────────────────────────────────────────
# Helpers
# ──────────────────────────────────────────────────────────────────────────────

NIVEL_COLORS = {"verde": "#22c55e", "amarillo": "#eab308", "rojo": "#ef4444"}
NIVEL_PRIORITY = {"verde": 0, "amarillo": 1, "rojo": 2}

def _evaluate_threshold(value: float, threshold: KPIThreshold) -> bool:
    """Evalúa si un valor activa un umbral dado."""
    op = threshold.operador
    mn = float(threshold.valor_min) if threshold.valor_min is not None else None
    mx = float(threshold.valor_max) if threshold.valor_max is not None else None
    if op == "gt":
        return mn is not None and value > mn
    elif op == "gte":
        return mn is not None and value >= mn
    elif op == "lt":
        return mn is not None and value < mn
    elif op == "lte":
        return mn is not None and value <= mn
    elif op == "eq":
        return mn is not None and value == mn
    elif op == "between":
        return mn is not None and mx is not None and mn <= value <= mx
    return False

def _get_kpi_level(value: float, kpi: KPIDefinition) -> dict:
    """Determina el nivel de alerta (verde/amarillo/rojo) para un valor."""
    triggered = []
    for t in kpi.thresholds:
        if _evaluate_threshold(value, t):
            triggered.append(t)
    if not triggered:
        return {"nivel": "verde", "mensaje": "Dentro de parámetros normales", "color": "#22c55e"}
    # El nivel más crítico gana
    worst = max(triggered, key=lambda t: NIVEL_PRIORITY.get(t.nivel, 0))
    return {
        "nivel": worst.nivel,
        "mensaje": worst.mensaje_alerta or f"Valor {value} activa umbral {worst.nivel}",
        "color": NIVEL_COLORS.get(worst.nivel, "#6b7280"),
    }


# ──────────────────────────────────────────────────────────────────────────────
# KPI CRUD
# ──────────────────────────────────────────────────────────────────────────────

@router.get("/kpis", response_model=List[KPISchema])
def list_kpis(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("gerente", "operario")),
):
    """Lista todos los KPIs configurados del tenant activo."""
    tenant_id = get_tenant_context() or current_user.tenant_id
    return (
        db.query(KPIDefinition)
        .filter(KPIDefinition.tenant_id == tenant_id)
        .order_by(KPIDefinition.area, KPIDefinition.nombre)
        .all()
    )


@router.post("/kpis", response_model=KPISchema, status_code=201)
def create_kpi(
    body: KPICreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("gerente")),
):
    """Crea un nuevo KPI para el tenant activo."""
    tenant_id = get_tenant_context() or current_user.tenant_id
    kpi = KPIDefinition(
        tenant_id=tenant_id,
        nombre=body.nombre,
        area=body.area,
        columna_fuente=body.columna_fuente,
        agregacion=body.agregacion,
        unidad=body.unidad,
        icono=body.icono,
        descripcion=body.descripcion,
    )
    db.add(kpi)
    db.commit()
    db.refresh(kpi)
    return kpi


@router.put("/kpis/{kpi_id}", response_model=KPISchema)
def update_kpi(
    kpi_id: int,
    body: KPICreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("gerente")),
):
    """Actualiza un KPI existente."""
    tenant_id = get_tenant_context() or current_user.tenant_id
    kpi = db.query(KPIDefinition).filter(
        KPIDefinition.id == kpi_id,
        KPIDefinition.tenant_id == tenant_id,
    ).first()
    if not kpi:
        raise HTTPException(status_code=404, detail="KPI no encontrado")
    for field, val in body.model_dump(exclude_unset=True).items():
        setattr(kpi, field, val)
    db.commit()
    db.refresh(kpi)
    return kpi


@router.delete("/kpis/{kpi_id}", status_code=204)
def delete_kpi(
    kpi_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("gerente")),
):
    """Elimina un KPI y sus umbrales en cascada."""
    tenant_id = get_tenant_context() or current_user.tenant_id
    kpi = db.query(KPIDefinition).filter(
        KPIDefinition.id == kpi_id,
        KPIDefinition.tenant_id == tenant_id,
    ).first()
    if not kpi:
        raise HTTPException(status_code=404, detail="KPI no encontrado")
    db.delete(kpi)
    db.commit()


# ──────────────────────────────────────────────────────────────────────────────
# Umbrales (Thresholds)
# ──────────────────────────────────────────────────────────────────────────────

@router.get("/kpis/{kpi_id}/thresholds", response_model=List[ThresholdSchema])
def list_thresholds(
    kpi_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("gerente", "operario")),
):
    tenant_id = get_tenant_context() or current_user.tenant_id
    kpi = db.query(KPIDefinition).filter(
        KPIDefinition.id == kpi_id,
        KPIDefinition.tenant_id == tenant_id,
    ).first()
    if not kpi:
        raise HTTPException(status_code=404, detail="KPI no encontrado")
    return kpi.thresholds


@router.post("/kpis/{kpi_id}/thresholds", response_model=ThresholdSchema, status_code=201)
def create_threshold(
    kpi_id: int,
    body: ThresholdCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("gerente")),
):
    """Agrega un umbral de alerta a un KPI."""
    tenant_id = get_tenant_context() or current_user.tenant_id
    kpi = db.query(KPIDefinition).filter(
        KPIDefinition.id == kpi_id,
        KPIDefinition.tenant_id == tenant_id,
    ).first()
    if not kpi:
        raise HTTPException(status_code=404, detail="KPI no encontrado")
    if body.nivel not in ("verde", "amarillo", "rojo"):
        raise HTTPException(status_code=400, detail="nivel debe ser verde, amarillo o rojo")
    t = KPIThreshold(kpi_id=kpi_id, **body.model_dump())
    db.add(t)
    db.commit()
    db.refresh(t)
    return t


@router.delete("/thresholds/{threshold_id}", status_code=204)
def delete_threshold(
    threshold_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("gerente")),
):
    """Elimina un umbral específico."""
    t = db.query(KPIThreshold).filter(KPIThreshold.id == threshold_id).first()
    if not t:
        raise HTTPException(status_code=404, detail="Umbral no encontrado")
    db.delete(t)
    db.commit()


# ──────────────────────────────────────────────────────────────────────────────
# Simulación y Evaluación
# ──────────────────────────────────────────────────────────────────────────────

@router.post("/simulate")
def simulate_kpi(
    body: SimulateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("gerente", "operario")),
):
    """
    Simula el nivel de alerta que generaría un valor dado para un KPI.
    Útil para probar la configuración de umbrales antes de aplicarlos.
    """
    tenant_id = get_tenant_context() or current_user.tenant_id
    kpi = db.query(KPIDefinition).filter(
        KPIDefinition.id == body.kpi_id,
        KPIDefinition.tenant_id == tenant_id,
    ).first()
    if not kpi:
        raise HTTPException(status_code=404, detail="KPI no encontrado")

    result = _get_kpi_level(body.value, kpi)
    return {
        "kpi_nombre": kpi.nombre,
        "valor_simulado": body.value,
        "unidad": kpi.unidad,
        **result,
    }


@router.get("/evaluate")
def evaluate_kpis(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("gerente", "operario")),
):
    """
    Evalúa todos los KPIs activos del tenant contra los datos reales disponibles.
    Retorna el nivel de alerta actual para cada KPI.
    """
    tenant_id = get_tenant_context() or current_user.tenant_id
    kpis = db.query(KPIDefinition).filter(
        KPIDefinition.tenant_id == tenant_id,
        KPIDefinition.activo == True,
    ).all()

    results = []
    for kpi in kpis:
        valor_actual = None
        # Intentar calcular desde FactDinamica si hay columna fuente configurada
        if kpi.columna_fuente:
            try:
                rows = (
                    db.query(FactDinamica.datos)
                    .filter(FactDinamica.tenant_id == tenant_id)
                    .limit(1000)
                    .all()
                )
                values = []
                for (datos,) in rows:
                    if isinstance(datos, dict) and kpi.columna_fuente in datos:
                        try:
                            values.append(float(datos[kpi.columna_fuente]))
                        except (TypeError, ValueError):
                            pass
                if values:
                    if kpi.agregacion == "sum":
                        valor_actual = sum(values)
                    elif kpi.agregacion == "avg":
                        valor_actual = sum(values) / len(values)
                    elif kpi.agregacion == "count":
                        valor_actual = float(len(values))
                    elif kpi.agregacion == "max":
                        valor_actual = max(values)
                    elif kpi.agregacion == "min":
                        valor_actual = min(values)
            except Exception:
                pass

        level_info = _get_kpi_level(valor_actual or 0, kpi) if valor_actual is not None else {
            "nivel": "sin_datos", "mensaje": "Sin datos disponibles para evaluar", "color": "#6b7280"
        }

        results.append({
            "kpi": {
                "id": kpi.id,
                "nombre": kpi.nombre,
                "area": kpi.area,
                "icono": kpi.icono,
                "unidad": kpi.unidad,
                "agregacion": kpi.agregacion,
            },
            "valor_actual": valor_actual,
            **level_info,
        })

    return {"kpis_evaluados": len(results), "resultados": results}
