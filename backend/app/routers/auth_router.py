from datetime import datetime, timedelta
from typing import List

from fastapi import APIRouter, Depends, HTTPException, Request, status
from jose import JWTError, jwt
from sqlalchemy.orm import Session

from .. import schemas
from ..auth import (
    create_access_token,
    create_refresh_token,
    get_current_user,
    get_password_hash,
    needs_rehash,
    verify_password,
)
from ..database import get_db
from ..middleware.rate_limiter import record_login_attempt
from ..models import LoginAttempt, Tenant, User, UserTenant
from ..schemas import LoginRequest, Token, UserCreate, UserResponse

router = APIRouter(prefix="/api/auth", tags=["auth"])


def _build_token_for_user(user: User, tenant_id: int) -> dict:
    """Genera un access_token con el tenant_id inyectado en el payload JWT."""
    access_token = create_access_token(data={
        "sub": str(user.id),
        "role": user.role,
        "tenant_id": tenant_id       # ← El TenantMiddleware lo lee de acá
    })
    return access_token


def _get_user_tenants(db: Session, user: User) -> List[dict]:
    """Devuelve la lista de empresas a las que pertenece el usuario."""
    user_tenants = db.query(UserTenant).filter(
        UserTenant.user_id == user.id,
        UserTenant.activo == True
    ).all()

    result = []
    for ut in user_tenants:
        tenant = db.query(Tenant).filter(Tenant.id == ut.tenant_id, Tenant.activo == True).first()
        if tenant:
            result.append({
                "id": tenant.id,
                "nombre": tenant.nombre,
                "slug": tenant.slug,
                "plan": tenant.plan,
                "ia_engine": tenant.ia_engine,
                "logo_url": tenant.logo_url,
                "color_marca": tenant.color_marca,
                "role_en_tenant": ut.role_en_tenant,
                "es_primario": ut.es_primario,
            })
    return result


@router.post("/login", response_model=Token)
def login(req: LoginRequest, request: Request, db: Session = Depends(get_db)):
    # Verificar credenciales
    ip = request.client.host if request.client else "unknown"

    # ── Rate limit verificado contra BD (sobrevive reinicios del proceso) ─────
    from ..middleware.rate_limiter import check_login_rate_limit_db
    db_allowed, db_retry_after = check_login_rate_limit_db(ip, db)
    if not db_allowed:
        raise HTTPException(
            status_code=429,
            detail=f"Demasiados intentos fallidos. Intentá en {db_retry_after // 60} minutos.",
            headers={"Retry-After": str(db_retry_after)},
        )

    user = db.query(User).filter(User.email == req.email).first()

    if not user or not verify_password(req.password, user.hashed_password):
        # Registrar intento fallido en BD y en el contador en memoria
        attempt = LoginAttempt(ip_address=ip, email=req.email, success=False)
        db.add(attempt)
        db.commit()
        record_login_attempt(ip, success=False)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Credenciales incorrectas",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if user.is_active == 0:
        raise HTTPException(status_code=400, detail="Usuario inactivo. Contactá al administrador.")

    # Login exitoso: limpiar contador
    record_login_attempt(ip, success=True)
    attempt_ok = LoginAttempt(ip_address=ip, email=req.email, success=True)
    db.add(attempt_ok)

    # ── Re-hasheo automático bcrypt → Argon2 (migración transparente) ──────────
    # Si el hash es bcrypt (legacy), lo actualizamos silenciosamente a Argon2.
    # El usuario no nota nada — simplemente la próxima vez será más seguro.
    if needs_rehash(user.hashed_password):
        user.hashed_password = get_password_hash(req.password)
        db.add(user)
        # commit se hará junto con el resto de operaciones abajo

    # Obtener todos los tenants del usuario
    user_tenants = _get_user_tenants(db, user)

    # Determinar el tenant activo: el primario o el primero disponible
    active_tenant_id = None
    if user_tenants:
        primary = next((t for t in user_tenants if t["es_primario"]), user_tenants[0])
        active_tenant_id = primary["id"]
    elif user.tenant_id:
        active_tenant_id = user.tenant_id

    access_token = _build_token_for_user(user, active_tenant_id)
    refresh_token = create_refresh_token(data={"sub": str(user.id)})

    # Crear registro de sesión activa
    from ..models import UserSession

    ua = request.headers.get("user-agent", "unknown")
    import hashlib
    token_hash = hashlib.sha256(access_token.encode()).hexdigest()

    session_record = UserSession(
        user_id=user.id,
        tenant_id=active_tenant_id,
        session_token=token_hash,
        ip_address=ip,
        user_agent=ua,
        last_seen_at=datetime.utcnow(),
        expires_at=datetime.utcnow() + timedelta(days=30),
        activa=True
    )
    db.add(session_record)
    db.commit()

    return {
        "access_token": access_token,
        "refresh_token": refresh_token,
        "token_type": "bearer",
        "user": user,
        "tenants": user_tenants,
        "active_tenant_id": active_tenant_id,
    }


@router.post("/switch-tenant")
def switch_tenant(
    req: schemas.SwitchTenantRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Permite a un usuario cambiar su empresa activa.
    Devuelve un nuevo access_token con el nuevo tenant_id inyectado.
    """
    # Verificar que el usuario pertenece al tenant solicitado
    user_tenant = db.query(UserTenant).filter(
        UserTenant.user_id == current_user.id,
        UserTenant.tenant_id == req.tenant_id,
        UserTenant.activo == True
    ).first()

    if not user_tenant:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="No tenés acceso a esa empresa."
        )

    tenant = db.query(Tenant).filter(Tenant.id == req.tenant_id, Tenant.activo == True).first()
    if not tenant:
        raise HTTPException(status_code=404, detail="Empresa no encontrada o inactiva.")

    # Generar nuevo token con el nuevo tenant_id
    new_token = _build_token_for_user(current_user, req.tenant_id)

    return {
        "access_token": new_token,
        "token_type": "bearer",
        "active_tenant_id": req.tenant_id,
        "tenant_nombre": tenant.nombre,
        "tenant_color": tenant.color_marca,
        "role_en_tenant": user_tenant.role_en_tenant,
    }


@router.get("/my-tenants")
def get_my_tenants(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Devuelve todas las empresas a las que pertenece el usuario actual."""
    return _get_user_tenants(db, current_user)


@router.post("/register", response_model=UserResponse)
def register(req: UserCreate, db: Session = Depends(get_db)):
    db_user = db.query(User).filter(User.email == req.email).first()
    if db_user:
        raise HTTPException(status_code=400, detail="Email ya registrado")

    hashed_password = get_password_hash(req.password)
    new_user = User(
        nombre=req.nombre,
        email=req.email,
        hashed_password=hashed_password,
        role=req.role,
        empresa=req.empresa,
        tenant_id=1  # Por defecto al tenant inicial
    )
    db.add(new_user)
    db.commit()
    db.refresh(new_user)

    # Agregar al tenant inicial
    ut = UserTenant(
        user_id=new_user.id,
        tenant_id=1,
        role_en_tenant=req.role,
        es_primario=True,
        activo=True
    )
    db.add(ut)
    db.commit()

    return new_user


@router.post("/refresh")
def refresh_token(req: schemas.RefreshRequest, db: Session = Depends(get_db)):
    from ..auth import ALGORITHM, SECRET_KEY
    try:
        payload = jwt.decode(req.refresh_token, SECRET_KEY, algorithms=[ALGORITHM])
        user_id = payload.get("sub")
        if not user_id:
            raise HTTPException(status_code=401, detail="Token inválido")
    except JWTError:
        raise HTTPException(status_code=401, detail="Token expirado o inválido")

    user = db.query(User).filter(User.id == int(user_id)).first()
    if not user or user.is_active == 0:
        raise HTTPException(status_code=401, detail="Usuario no encontrado o inactivo")

    active_tenant_id = user.tenant_id if user.tenant_id else None
    new_access = _build_token_for_user(user, active_tenant_id)
    return {"access_token": new_access, "token_type": "bearer"}


@router.get("/me", response_model=UserResponse)
def get_me(current_user: User = Depends(get_current_user)):
    return current_user


@router.post("/change-password")
def change_password(
    req: schemas.ChangePasswordRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    if not verify_password(req.old_password, current_user.hashed_password):
        raise HTTPException(status_code=400, detail="La contraseña actual es incorrecta")

    current_user.hashed_password = get_password_hash(req.new_password)
    db.commit()
    return {"message": "Contraseña actualizada exitosamente"}


# ==========================================
# 2FA — PLACEHOLDER (Activar en v2 SaaS)
# ==========================================

@router.post("/logout")
def logout(
    request: Request,
    current_user: User = Depends(get_current_user),
):
    """
    Revoca el access token actual añadiéndolo a la blacklist de Redis.
    Una vez revocado, el token es rechazado por get_current_user aunque no haya expirado.
    """
    from ..auth import ACCESS_TOKEN_EXPIRE_MINUTES, ALGORITHM, SECRET_KEY
    from ..core.cache import blacklist_token

    auth_header = request.headers.get("Authorization", "")
    token = auth_header.replace("Bearer ", "").strip()

    if token:
        try:
            payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
            jti = payload.get("jti")
            exp = payload.get("exp")
            if jti and exp:
                import time
                ttl = max(int(exp - time.time()), 1)
                blacklist_token(jti, ttl)
        except Exception:
            pass  # Token ya expirado o inválido — nada que revocar


    return {"status": "success", "message": "Sesión cerrada correctamente."}


# ──────────────────────────────────────────────────────────────────────────────
# 2FA — TOTP con pyotp (Fase 4.3)
# ──────────────────────────────────────────────────────────────────────────────

class TwoFASetupResponse(schemas.BaseModel):
    secret: str
    qr_uri: str
    qr_image_b64: str

class TwoFAVerifyRequest(schemas.BaseModel):
    code: str
    secret: str

class TwoFADisableRequest(schemas.BaseModel):
    code: str

class PasswordResetRequest(schemas.BaseModel):
    email: str

class PasswordResetConfirm(schemas.BaseModel):
    token: str
    new_password: str


@router.post("/2fa/setup", response_model=TwoFASetupResponse)
def setup_2fa(current_user: User = Depends(get_current_user)):
    """
    Genera un secreto TOTP y QR code para configurar 2FA.
    NO activa el 2FA — solo retorna los datos para que el usuario los configure
    en su app autenticadora y luego confirme con /2fa/verify.
    """
    try:
        import base64
        import io as _io

        import pyotp
        import qrcode
    except ImportError:
        raise HTTPException(
            status_code=503,
            detail="pyotp / qrcode no instalados. Ejecuta: pip install pyotp qrcode[pil]"
        )

    secret = pyotp.random_base32()
    issuer = "BizLensAI"
    qr_uri = pyotp.totp.TOTP(secret).provisioning_uri(
        name=current_user.email,
        issuer_name=issuer,
    )

    # Generar QR como imagen base64
    img = qrcode.make(qr_uri)
    buf = _io.BytesIO()
    img.save(buf, format="PNG")
    qr_b64 = base64.b64encode(buf.getvalue()).decode()

    return TwoFASetupResponse(secret=secret, qr_uri=qr_uri, qr_image_b64=qr_b64)


@router.post("/2fa/verify")
def verify_2fa(
    body: TwoFAVerifyRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Verifica el código TOTP y activa el 2FA para el usuario.
    Requiere el secret generado en /2fa/setup y el código del autenticador.
    """
    try:
        import pyotp
    except ImportError:
        raise HTTPException(status_code=503, detail="pyotp no instalado.")

    totp = pyotp.TOTP(body.secret)
    if not totp.verify(body.code, valid_window=1):
        raise HTTPException(status_code=400, detail="Código TOTP inválido o expirado.")

    current_user.totp_secret   = body.secret
    current_user.is_2fa_enabled = True
    db.commit()

    return {"success": True, "message": "2FA activado correctamente. Guardá tu código de respaldo."}


@router.post("/2fa/disable")
def disable_2fa(
    body: TwoFADisableRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Desactiva el 2FA verificando el código TOTP actual."""
    if not current_user.is_2fa_enabled or not current_user.totp_secret:
        raise HTTPException(status_code=400, detail="El usuario no tiene 2FA activo.")

    try:
        import pyotp
    except ImportError:
        raise HTTPException(status_code=503, detail="pyotp no instalado.")

    totp = pyotp.TOTP(current_user.totp_secret)
    if not totp.verify(body.code, valid_window=1):
        raise HTTPException(status_code=400, detail="Código TOTP inválido.")

    current_user.is_2fa_enabled = False
    current_user.totp_secret    = None
    db.commit()

    return {"success": True, "message": "2FA desactivado correctamente."}


# ──────────────────────────────────────────────────────────────────────────────
# Password Reset (Fase 4.3)
# ──────────────────────────────────────────────────────────────────────────────

import uuid


@router.post("/password-reset/request")
def password_reset_request(
    body: PasswordResetRequest,
    db: Session = Depends(get_db),
):
    """
    Solicita un token de reset de contraseña.
    En producción se enviaría por email; aquí retorna el token directamente.
    Siempre retorna 200 para no revelar si el email existe.
    """
    user = db.query(User).filter(User.email == body.email).first()
    token = str(uuid.uuid4())

    if user:
        # Guardar token en campo notes (reutilizado como reset_token temporal)
        user.notes = f"reset:{token}:{datetime.utcnow().isoformat()}"
        db.commit()

    return {
        "message": "Si el email existe, recibirás instrucciones.",
        # En desarrollo exponemos el token — remover en producción
        "dev_token": token if user else None,
    }


@router.post("/password-reset/confirm")
def password_reset_confirm(
    body: PasswordResetConfirm,
    db: Session = Depends(get_db),
):
    """Confirma el reset de contraseña usando el token recibido."""
    from datetime import timedelta

    if len(body.new_password) < 8:
        raise HTTPException(status_code=400, detail="La contraseña debe tener mínimo 8 caracteres.")

    # Buscar usuario con ese token en campo notes
    user = db.query(User).filter(User.notes.like(f"reset:{body.token}:%")).first()
    if not user or not user.notes:
        raise HTTPException(status_code=400, detail="Token inválido o expirado.")

    # Verificar que el token no tenga más de 1 hora
    parts = user.notes.split(":")
    if len(parts) >= 3:
        try:
            token_time = datetime.fromisoformat(parts[2])
            if datetime.utcnow() - token_time > timedelta(hours=1):
                raise HTTPException(status_code=400, detail="Token expirado. Solicita uno nuevo.")
        except ValueError:
            raise HTTPException(status_code=400, detail="Token inválido.")

    user.hashed_password = get_password_hash(body.new_password)
    user.notes = None   # Limpiar token usado
    db.commit()

    return {"success": True, "message": "Contraseña actualizada correctamente."}
