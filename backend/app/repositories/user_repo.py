"""
app/repositories/user_repo.py — Repositorio de Usuarios

Todas las operaciones de DB relacionadas con la tabla `users`.
Los routers y servicios delegan a estas funciones, nunca hacen queries directamente.
"""

from datetime import datetime
from typing import List, Optional

from passlib.context import CryptContext
from sqlalchemy import or_
from sqlalchemy.orm import Session

from .. import models

_pwd_ctx = CryptContext(schemes=["bcrypt"], deprecated="auto")


# ─── Queries ──────────────────────────────────────────────────────────────────

def get_by_id(db: Session, user_id: int) -> Optional[models.User]:
    return db.query(models.User).filter(models.User.id == user_id).first()


def get_by_email(db: Session, email: str) -> Optional[models.User]:
    return db.query(models.User).filter(models.User.email == email).first()


def get_all(
    db: Session,
    tenant_id: Optional[int] = None,
    skip: int = 0,
    limit: int = 50,
    active_only: bool = False,
) -> List[models.User]:
    q = db.query(models.User)
    if tenant_id is not None:
        q = q.filter(models.User.tenant_id == tenant_id)
    if active_only:
        q = q.filter(models.User.is_active == 1)
    return q.order_by(models.User.id.desc()).offset(skip).limit(limit).all()


def count(db: Session, tenant_id: Optional[int] = None) -> int:
    q = db.query(models.User)
    if tenant_id is not None:
        q = q.filter(models.User.tenant_id == tenant_id)
    return q.count()


def search(db: Session, query: str, tenant_id: Optional[int] = None, limit: int = 20) -> List[models.User]:
    """Búsqueda full-text simple por nombre o email."""
    q = db.query(models.User).filter(
        or_(
            models.User.nombre.ilike(f"%{query}%"),
            models.User.email.ilike(f"%{query}%"),
        )
    )
    if tenant_id is not None:
        q = q.filter(models.User.tenant_id == tenant_id)
    return q.limit(limit).all()


# ─── Mutaciones ───────────────────────────────────────────────────────────────

def create(
    db: Session,
    *,
    nombre: str,
    email: str,
    password: str,
    role: str = "operario",
    tenant_id: Optional[int] = None,
    empresa: Optional[str] = None,
    telefono: Optional[str] = None,
    departamento: Optional[str] = None,
    ubicacion: Optional[str] = None,
) -> models.User:
    hashed = _pwd_ctx.hash(password)
    user = models.User(
        nombre=nombre,
        email=email,
        hashed_password=hashed,
        role=role,
        tenant_id=tenant_id,
        empresa=empresa,
        telefono=telefono,
        departamento=departamento,
        ubicacion=ubicacion,
        is_active=1,
        created_at=datetime.now().date(),
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def update(
    db: Session,
    user: models.User,
    *,
    nombre: Optional[str] = None,
    email: Optional[str] = None,
    role: Optional[str] = None,
    empresa: Optional[str] = None,
    telefono: Optional[str] = None,
    departamento: Optional[str] = None,
    ubicacion: Optional[str] = None,
    is_active: Optional[int] = None,
) -> models.User:
    if nombre is not None:
        user.nombre = nombre
    if email is not None:
        user.email = email
    if role is not None:
        user.role = role
    if empresa is not None:
        user.empresa = empresa
    if telefono is not None:
        user.telefono = telefono
    if departamento is not None:
        user.departamento = departamento
    if ubicacion is not None:
        user.ubicacion = ubicacion
    if is_active is not None:
        user.is_active = is_active
    db.commit()
    db.refresh(user)
    return user


def change_password(db: Session, user: models.User, new_password: str) -> models.User:
    user.hashed_password = _pwd_ctx.hash(new_password)
    db.commit()
    db.refresh(user)
    return user


def deactivate(db: Session, user: models.User) -> models.User:
    """Soft-delete: marca como inactivo sin borrar el registro."""
    user.is_active = 0
    db.commit()
    db.refresh(user)
    return user


def delete(db: Session, user: models.User) -> None:
    """Borrado físico. Usar solo para purgas administrativas."""
    db.delete(user)
    db.commit()


def verify_password(plain: str, hashed: str) -> bool:
    return _pwd_ctx.verify(plain, hashed)


def email_exists(db: Session, email: str, exclude_id: Optional[int] = None) -> bool:
    q = db.query(models.User).filter(models.User.email == email)
    if exclude_id is not None:
        q = q.filter(models.User.id != exclude_id)
    return q.first() is not None
