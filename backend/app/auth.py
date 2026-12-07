import os
from datetime import datetime, timedelta
from typing import Optional

from fastapi import Depends, HTTPException, status
from jose import JWTError, jwt
from passlib.context import CryptContext
from sqlalchemy.orm import Session

from .database import get_db

# ─── JWT Configuration ───────────────────────────────────────────────────────
_JWT_SECRET = os.getenv("JWT_SECRET_KEY")
if not _JWT_SECRET:
    raise RuntimeError(
        "JWT_SECRET_KEY environment variable is not set. "
        "Generate one with: python -c \"import secrets; print(secrets.token_hex(32))\""
    )
SECRET_KEY = _JWT_SECRET
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "60"))
REFRESH_TOKEN_EXPIRE_DAYS = int(os.getenv("REFRESH_TOKEN_EXPIRE_DAYS", "7"))

# ─── Password Hashing ─────────────────────────────────────────────────────────
# Argon2 como algoritmo principal (ganador del Password Hashing Competition 2015)
# bcrypt como fallback automático para hashes legacy (migración sin fricción)
# Los hashes bcrypt existentes son válidos y se re-hashean a Argon2 en el próximo login.
try:
    pwd_context = CryptContext(
        schemes=["argon2", "bcrypt"],
        deprecated=["bcrypt"],          # bcrypt = legacy, argon2 = activo
        argon2__rounds=3,               # Ajuste para velocidad en entornos de dev
        argon2__memory_cost=65536,      # 64 MB — balance seguridad/rendimiento
        argon2__parallelism=2,
    )
    _HASH_ENGINE = "argon2"
except Exception:
    # Fallback si argon2-cffi no está disponible (por si falta en el container)
    pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
    _HASH_ENGINE = "bcrypt"

print(f"[Auth] Password hashing engine: {_HASH_ENGINE}")


def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Verifica un password contra su hash (bcrypt o argon2)."""
    try:
        return pwd_context.verify(plain_password, hashed_password)
    except Exception:
        return False

def needs_rehash(hashed_password: str) -> bool:
    """Detecta si un hash es bcrypt (legacy) y necesita ser actualizado a Argon2."""
    try:
        return pwd_context.needs_update(hashed_password)
    except Exception:
        return False

def get_password_hash(password: str) -> str:
    """Genera un hash Argon2 del password (o bcrypt si argon2 no está disponible)."""
    return pwd_context.hash(password)

def create_access_token(data: dict, expires_delta: Optional[timedelta] = None):
    import uuid as _uuid
    to_encode = data.copy()
    if expires_delta:
        expire = datetime.utcnow() + expires_delta
    else:
        expire = datetime.utcnow() + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    to_encode.update({"exp": expire, "jti": str(_uuid.uuid4())})  # jti para blacklist
    encoded_jwt = jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)
    return encoded_jwt

def create_refresh_token(data: dict):
    to_encode = data.copy()
    expire = datetime.utcnow() + timedelta(days=REFRESH_TOKEN_EXPIRE_DAYS)
    to_encode.update({"exp": expire})
    encoded_jwt = jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)
    return encoded_jwt

from fastapi.security import OAuth2PasswordBearer

from .models import User

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login")

def get_current_user(token: str = Depends(oauth2_scheme), db: Session = Depends(get_db)):
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="No se pudo validar las credenciales",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        user_id: str = payload.get("sub")
        if user_id is None:
            print("Auth Error: user_id is None in payload")
            raise credentials_exception
    except JWTError as e:
        print(f"Auth Error: JWTError: {e}, token: {token[:10]}...")
        raise credentials_exception

    # ── Token blacklist check (Redis) ─────────────────────────────────────────
    # Si el token fue revocado por logout, rechazarlo aunque no haya expirado.
    jti = payload.get("jti")
    if jti:
        try:
            from .core.cache import is_token_blacklisted
            if is_token_blacklisted(jti):
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Token revocado. Por favor iniciá sesión nuevamente.",
                    headers={"WWW-Authenticate": "Bearer"},
                )
        except HTTPException:
            raise
        except Exception:
            pass  # Si Redis no está disponible, no bloquear (graceful degradation)

    user = db.query(User).filter(User.id == int(user_id)).first()
    if user is None:
        print(f"Auth Error: User {user_id} not found in DB")
        raise credentials_exception
    if user.is_active == 0:
        raise HTTPException(status_code=400, detail="Usuario inactivo")

    # Override user.tenant_id with the one from the JWT payload
    token_tenant_id = payload.get("tenant_id")
    if token_tenant_id is not None:
        user.tenant_id = int(token_tenant_id)

    return user

def get_current_user_optional(token: str = Depends(oauth2_scheme), db: Session = Depends(get_db)) -> Optional[User]:
    """Versión que no lanza excepción si no hay token válido (para endpoints semi-públicos)."""
    try:
        return get_current_user(token, db)
    except Exception:
        return None

def require_role(*allowed_roles):
    flat_roles = []
    for r in allowed_roles:
        if isinstance(r, (list, tuple, set)):
            flat_roles.extend(r)
        else:
            flat_roles.append(r)

    def role_checker(current_user: User = Depends(get_current_user)):
        user_role = (current_user.role or "").lower()
        allowed = [str(r).lower() for r in flat_roles]
        if user_role in ("superadmin_global", "superadmin_tenant", "admin", "administrador", "gerente") or user_role in allowed:
            return current_user
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Operación permitida solo para los roles: {', '.join(allowed)}"
        )
    return role_checker
