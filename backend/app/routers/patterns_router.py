"""
app/routers/patterns_router.py -- BizLens AI

CRUD de Patrones de Excel guardados por empresa.
Permite al usuario administrar los formatos aprendidos automaticamente.
"""
from datetime import datetime
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..auth import get_current_user, require_role
from ..database import get_db, get_tenant_context
from ..models import ExcelPattern, User

router = APIRouter(prefix="/api/patterns", tags=["Excel Patterns"])


# --- Schemas -------------------------------------------------------------------

class PatternOut(BaseModel):
    id: int
    name: str
    sheet_name: str
    module_type: Optional[str] = None
    fingerprint_hash: str
    column_fingerprint: Optional[list] = None
    structure_data: Optional[dict] = None
    usage_count: int
    last_used_at: Optional[datetime] = None
    is_verified: bool
    created_at: datetime

    class Config:
        from_attributes = True


class PatternUpdate(BaseModel):
    name: Optional[str] = None
    module_type: Optional[str] = None
    is_verified: Optional[bool] = None


# --- Endpoints ----------------------------------------------------------------

@router.get("", response_model=List[PatternOut])
def list_patterns(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Lista todos los patrones de Excel guardados para la empresa activa."""
    tenant_id = get_tenant_context() or current_user.tenant_id
    if not tenant_id:
        return []

    patterns = (
        db.query(ExcelPattern)
        .filter(ExcelPattern.tenant_id == tenant_id)
        .order_by(ExcelPattern.usage_count.desc(), ExcelPattern.created_at.desc())
        .all()
    )
    return patterns


@router.get("/{pattern_id}", response_model=PatternOut)
def get_pattern(
    pattern_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Obtiene el detalle de un patron por ID."""
    tenant_id = get_tenant_context() or current_user.tenant_id
    pattern = db.query(ExcelPattern).filter(
        ExcelPattern.id == pattern_id,
        ExcelPattern.tenant_id == tenant_id,
    ).first()
    if not pattern:
        raise HTTPException(status_code=404, detail="Patron no encontrado")
    return pattern


@router.put("/{pattern_id}", response_model=PatternOut)
def update_pattern(
    pattern_id: int,
    body: PatternUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Actualiza nombre, modulo asignado o estado de verificacion del patron."""
    tenant_id = get_tenant_context() or current_user.tenant_id
    pattern = db.query(ExcelPattern).filter(
        ExcelPattern.id == pattern_id,
        ExcelPattern.tenant_id == tenant_id,
    ).first()
    if not pattern:
        raise HTTPException(status_code=404, detail="Patron no encontrado")

    if body.name is not None:
        pattern.name = body.name.strip()
    if body.module_type is not None:
        pattern.module_type = body.module_type
    if body.is_verified is not None:
        pattern.is_verified = body.is_verified

    db.commit()
    db.refresh(pattern)
    return pattern


@router.delete("/{pattern_id}")
def delete_pattern(
    pattern_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Elimina un patron guardado. El proximo Excel de ese formato sera reanalizado por la IA."""
    tenant_id = get_tenant_context() or current_user.tenant_id
    pattern = db.query(ExcelPattern).filter(
        ExcelPattern.id == pattern_id,
        ExcelPattern.tenant_id == tenant_id,
    ).first()
    if pattern:
        db.delete(pattern)
        db.commit()
    return {"status": "success", "message": "Patron eliminado correctamente"}

