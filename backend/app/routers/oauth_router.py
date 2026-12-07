"""
oauth_router.py — BizLens AI Fase 7.1
SSO via OAuth2: Google + Microsoft.
Si las credenciales no están configuradas, los endpoints retornan 501 (Not Implemented).
"""
import os

import httpx
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import RedirectResponse
from sqlalchemy.orm import Session

from ..auth import create_access_token, get_password_hash
from ..database import get_db
from ..models import OAuthAccount, Tenant, User, UserTenant

router = APIRouter(tags=["sso"])

FRONTEND_URL = os.getenv("FRONTEND_URL", "http://localhost:5173")

# ── Google ─────────────────────────────────────────────────────────────────────
GOOGLE_CLIENT_ID     = os.getenv("GOOGLE_CLIENT_ID", "")
GOOGLE_CLIENT_SECRET = os.getenv("GOOGLE_CLIENT_SECRET", "")
GOOGLE_REDIRECT_URI  = os.getenv("GOOGLE_REDIRECT_URI", "http://localhost:8000/auth/google/callback")
GOOGLE_AUTH_URL      = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN_URL     = "https://oauth2.googleapis.com/token"
GOOGLE_USERINFO_URL  = "https://www.googleapis.com/oauth2/v3/userinfo"

# ── Microsoft ──────────────────────────────────────────────────────────────────
MS_CLIENT_ID     = os.getenv("MS_CLIENT_ID", "")
MS_CLIENT_SECRET = os.getenv("MS_CLIENT_SECRET", "")
MS_TENANT_ID     = os.getenv("MS_TENANT_ID", "common")
MS_REDIRECT_URI  = os.getenv("MS_REDIRECT_URI", "http://localhost:8000/auth/microsoft/callback")
MS_AUTH_URL      = f"https://login.microsoftonline.com/{os.getenv('MS_TENANT_ID','common')}/oauth2/v2.0/authorize"
MS_TOKEN_URL     = f"https://login.microsoftonline.com/{os.getenv('MS_TENANT_ID','common')}/oauth2/v2.0/token"
MS_USERINFO_URL  = "https://graph.microsoft.com/v1.0/me"


# ── Helpers ────────────────────────────────────────────────────────────────────

def _get_or_create_user_jwt(db: Session, provider: str, sub: str, email: str, name: str) -> str:
    """Encuentra o crea un usuario por proveedor SSO y retorna un JWT."""
    # 1. Buscar cuenta OAuth existente
    oauth = db.query(OAuthAccount).filter(
        OAuthAccount.provider == provider,
        OAuthAccount.provider_user_id == sub,
    ).first()

    if oauth:
        user = oauth.user
    else:
        # 2. Buscar usuario por email
        user = db.query(User).filter(User.email == email).first()

        if not user:
            # 3. Crear usuario nuevo (sin contraseña real)
            # Asignar al primer tenant disponible o crear con tenant_id=1
            tenant = db.query(Tenant).filter(Tenant.activo == True).first()  # noqa: E712
            tenant_id = tenant.id if tenant else 1

            user = User(
                nombre=name or email.split("@")[0],
                email=email,
                hashed_password=get_password_hash("sso_no_password_" + sub),
                role="operario",
                tenant_id=tenant_id,
                is_active=1,
            )
            db.add(user)
            db.flush()  # obtener user.id

            # Vincular al tenant
            ut = UserTenant(
                user_id=user.id,
                tenant_id=tenant_id,
                role_en_tenant="operario",
                es_primario=True,
                activo=True,
            )
            db.add(ut)

        # 4. Crear cuenta OAuth
        oauth = OAuthAccount(
            user_id=user.id,
            provider=provider,
            provider_user_id=sub,
            provider_email=email,
            is_active=True,
        )
        db.add(oauth)
        db.commit()
        db.refresh(user)

    # 5. Emitir JWT
    token = create_access_token(data={
        "sub": str(user.id),
        "role": user.role,
        "tenant_id": user.tenant_id or 1,
    })
    return token


def _error_redirect(message: str) -> RedirectResponse:
    return RedirectResponse(url=f"{FRONTEND_URL}/login?error={message}", status_code=302)


# ── Providers info endpoint ────────────────────────────────────────────────────

@router.get("/auth/providers", summary="Proveedores SSO disponibles")
def get_providers():
    """Informa qué proveedores SSO están configurados."""
    return {
        "google": bool(GOOGLE_CLIENT_ID),
        "microsoft": bool(MS_CLIENT_ID),
    }


# ── Google ─────────────────────────────────────────────────────────────────────

@router.get("/auth/google", summary="Iniciar login con Google")
def google_login():
    if not GOOGLE_CLIENT_ID:
        raise HTTPException(501, "SSO con Google no está configurado. Agregá GOOGLE_CLIENT_ID al .env")
    params = (
        f"?client_id={GOOGLE_CLIENT_ID}"
        f"&redirect_uri={GOOGLE_REDIRECT_URI}"
        f"&response_type=code"
        f"&scope=openid%20email%20profile"
        f"&access_type=offline"
    )
    return RedirectResponse(url=GOOGLE_AUTH_URL + params, status_code=302)


@router.get("/auth/google/callback", summary="Callback Google OAuth2")
def google_callback(code: str = "", error: str = "", db: Session = Depends(get_db)):
    if error or not code:
        return _error_redirect("google_cancelled")
    if not GOOGLE_CLIENT_ID:
        return _error_redirect("google_not_configured")

    try:
        with httpx.Client(timeout=15) as client:
            # Intercambiar code por tokens
            token_resp = client.post(GOOGLE_TOKEN_URL, data={
                "client_id": GOOGLE_CLIENT_ID,
                "client_secret": GOOGLE_CLIENT_SECRET,
                "code": code,
                "redirect_uri": GOOGLE_REDIRECT_URI,
                "grant_type": "authorization_code",
            })
            token_resp.raise_for_status()
            tokens = token_resp.json()

            # Obtener info del usuario
            user_resp = client.get(
                GOOGLE_USERINFO_URL,
                headers={"Authorization": f"Bearer {tokens['access_token']}"},
            )
            user_resp.raise_for_status()
            info = user_resp.json()

        sub   = info.get("sub", "")
        email = info.get("email", "")
        name  = info.get("name", "")

        if not email:
            return _error_redirect("google_no_email")

        jwt_token = _get_or_create_user_jwt(db, "google", sub, email, name)
        return RedirectResponse(
            url=f"{FRONTEND_URL}/auth/callback?token={jwt_token}",
            status_code=302,
        )
    except Exception:  # noqa: BLE001
        return _error_redirect("google_error")


# ── Microsoft ──────────────────────────────────────────────────────────────────

@router.get("/auth/microsoft", summary="Iniciar login con Microsoft")
def microsoft_login():
    if not MS_CLIENT_ID:
        raise HTTPException(501, "SSO con Microsoft no está configurado. Agregá MS_CLIENT_ID al .env")
    params = (
        f"?client_id={MS_CLIENT_ID}"
        f"&redirect_uri={MS_REDIRECT_URI}"
        f"&response_type=code"
        f"&scope=openid%20email%20profile%20User.Read"
    )
    return RedirectResponse(url=MS_AUTH_URL + params, status_code=302)


@router.get("/auth/microsoft/callback", summary="Callback Microsoft OAuth2")
def microsoft_callback(code: str = "", error: str = "", db: Session = Depends(get_db)):
    if error or not code:
        return _error_redirect("microsoft_cancelled")
    if not MS_CLIENT_ID:
        return _error_redirect("microsoft_not_configured")

    try:
        with httpx.Client(timeout=15) as client:
            token_resp = client.post(MS_TOKEN_URL, data={
                "client_id": MS_CLIENT_ID,
                "client_secret": MS_CLIENT_SECRET,
                "code": code,
                "redirect_uri": MS_REDIRECT_URI,
                "grant_type": "authorization_code",
                "scope": "openid email profile User.Read",
            })
            token_resp.raise_for_status()
            tokens = token_resp.json()

            user_resp = client.get(
                MS_USERINFO_URL,
                headers={"Authorization": f"Bearer {tokens['access_token']}"},
            )
            user_resp.raise_for_status()
            info = user_resp.json()

        sub   = info.get("id", "")
        email = info.get("mail") or info.get("userPrincipalName", "")
        name  = info.get("displayName", "")

        if not email:
            return _error_redirect("microsoft_no_email")

        jwt_token = _get_or_create_user_jwt(db, "microsoft", sub, email, name)
        return RedirectResponse(
            url=f"{FRONTEND_URL}/auth/callback?token={jwt_token}",
            status_code=302,
        )
    except Exception:  # noqa: BLE001
        return _error_redirect("microsoft_error")
