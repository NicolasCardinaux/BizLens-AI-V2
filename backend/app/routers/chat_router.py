from datetime import date
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy import case
from sqlalchemy.orm import Session

from ..agent import process_chat_message
from ..ai.guardrails import sanitize_user_input
from ..auth import get_current_user
from ..database import get_db
from ..models import ChatMessage, ChatSession, User

router = APIRouter(prefix="/api/chat", tags=["chat"])

class ChatMessageRequest(BaseModel):
    message: str
    session_id: Optional[int] = None
    chat_history: list = [] # Legacy support for frontend
    save_session: bool = True
    page_context: Optional[str] = None
    current_path: Optional[str] = None

class MessageResponse(BaseModel):
    id: int
    role: str
    content: str
    created_at: date

    class Config:
        from_attributes = True

class SessionResponse(BaseModel):
    id: int
    title: str
    is_pinned: bool
    created_at: date
    updated_at: date

    class Config:
        from_attributes = True

@router.post("")
def chat_with_agent(
    req: ChatMessageRequest,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    try:
        # ── GUARDRAILS: Verificar prompt injection ─────────────────────────────────
        is_safe, reason = sanitize_user_input(req.message)
        if not is_safe:
            ip = request.client.host if request.client else "unknown"
            print(f"[Guardrails] Suspicious activity from user {current_user.id} ({ip}): {reason}", flush=True)
            raise HTTPException(
                status_code=400,
                detail={
                    "code": "UNSAFE_INPUT",
                    "message": "Tu consulta contiene patrones no permitidos. Por favor reformulá la pregunta.",
                }
            )
        # Sanitizar input antes de procesar
        safe_message = req.message
        if req.page_context:
            context_header = f"[Contexto de navegación: El usuario está viendo la pantalla '{req.page_context}' ({req.current_path or ''})]\n"
            agent_input = context_header + safe_message
        else:
            agent_input = safe_message

        if not req.save_session:
            agent_response = process_chat_message(
                agent_input,
                req.chat_history,
                db,
                user_role=current_user.role,
                tenant_id=current_user.tenant_id,
            )
            return {"response": agent_response}

        # ── Verificar cuota de uso del tenant ────────────────────────────────
        from ..agent import check_and_register_usage
        quota = check_and_register_usage(db)
        if not quota["allowed"]:
            f"{quota['limit']} consultas/mes" if quota['limit'] else "ilimitadas"
            raise HTTPException(
                status_code=429,
                detail={
                    "code": "QUOTA_EXCEEDED",
                    "message": f"Límite de consultas de IA alcanzado para este mes ({quota['current']}/{quota['limit']}). Actualizá tu plan para continuar.",
                    "current": quota["current"],
                    "limit": quota["limit"],
                }
            )

        session = None
        if req.session_id:
            session = db.query(ChatSession).filter(
                ChatSession.id == req.session_id,
                ChatSession.user_id == current_user.id
            ).first()
        if not session:
            # Create new session if no session_id is provided or it was invalid/deleted
            title = req.message[:50] + ("..." if len(req.message) > 50 else "")
            session = ChatSession(title=title, user_id=current_user.id, tenant_id=current_user.tenant_id)
            db.add(session)
            db.commit()
            db.refresh(session)

        # Save user message
        user_msg = ChatMessage(session_id=session.id, role="user", content=req.message)
        db.add(user_msg)

        # Load history for the agent if it exists
        history_from_db = []
        if session:
            messages = db.query(ChatMessage).filter(ChatMessage.session_id == session.id).order_by(ChatMessage.id).all()
            for m in messages:
                if m.role == "user":
                    history_from_db.append(("human", m.content))
                else:
                    history_from_db.append(("ai", m.content))

        # Generate response using agent (usando agent_input sanitizado y contextualizado con RBAC)
        agent_response = process_chat_message(
            agent_input,
            history_from_db or req.chat_history,
            db,
            user_role=current_user.role,
            tenant_id=current_user.tenant_id,
        )

        # Save assistant message
        ai_msg = ChatMessage(session_id=session.id, role="assistant", content=agent_response)
        db.add(ai_msg)

        session.updated_at = date.today()
        db.commit()

        return {
            "response": agent_response,
            "session_id": session.id
        }
    except HTTPException as e:
        raise e
    except Exception as e:
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))

@router.get("/sessions", response_model=List[SessionResponse])
def get_sessions(skip: int = 0, limit: int = 50, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Get sessions ordered: pinned first, then by updated_at desc."""
    return (
        db.query(ChatSession)
        .filter(ChatSession.user_id == current_user.id)
        .order_by(
            case((ChatSession.is_pinned == True, 0), else_=1),
            ChatSession.updated_at.desc(),
            ChatSession.id.desc()
        )
        .offset(skip)
        .limit(limit)
        .all()
    )

@router.get("/sessions/{session_id}/messages", response_model=List[MessageResponse])
def get_session_messages(session_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    session = db.query(ChatSession).filter(ChatSession.id == session_id, ChatSession.user_id == current_user.id).first()
    if not session:
        raise HTTPException(status_code=404, detail="Sesión no encontrada")

    return db.query(ChatMessage).filter(ChatMessage.session_id == session_id).order_by(ChatMessage.id.asc()).all()

@router.put("/sessions/{session_id}/pin")
def toggle_pin_session(session_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Toggle the pinned state of a chat session."""
    session = db.query(ChatSession).filter(ChatSession.id == session_id, ChatSession.user_id == current_user.id).first()
    if not session:
        raise HTTPException(status_code=404, detail="Sesión no encontrada")

    session.is_pinned = not session.is_pinned
    db.commit()
    db.refresh(session)
    return {"id": session.id, "is_pinned": session.is_pinned}

@router.put("/sessions/{session_id}/rename")
def rename_session(session_id: int, body: dict, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Rename a chat session."""
    session = db.query(ChatSession).filter(ChatSession.id == session_id, ChatSession.user_id == current_user.id).first()
    if not session:
        raise HTTPException(status_code=404, detail="Sesión no encontrada")

    new_title = body.get("title", "").strip()
    if new_title:
        session.title = new_title[:80]
        db.commit()
    return {"id": session.id, "title": session.title}

@router.delete("/sessions/{session_id}")
def delete_session(session_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    session = db.query(ChatSession).filter(ChatSession.id == session_id, ChatSession.user_id == current_user.id).first()
    if not session:
        raise HTTPException(status_code=404, detail="Sesión no encontrada")

    db.delete(session)
    db.commit()
    return {"status": "success"}
