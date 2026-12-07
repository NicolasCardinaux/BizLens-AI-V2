"""
app/services/notification_service.py — BizLens AI

Capa de servicio para notificaciones del sistema.
Centraliza la creación de notificaciones para que los workers de Celery,
el ETL y otros módulos no necesiten importar desde routers (evita imports circulares).

Uso:
    from app.services.notification_service import crear_notificacion
    crear_notificacion(db, tenant_id=1, tipo="etl_completado", titulo="...", mensaje="...")
"""
import logging
from typing import Optional

from sqlalchemy.orm import Session

logger = logging.getLogger(__name__)


def crear_notificacion(
    db: Session,
    tenant_id: int,
    tipo: str,
    titulo: str,
    mensaje: str = "",
    metadata: Optional[dict] = None,
    user_id: Optional[int] = None,
) -> None:
    """
    Crea una notificación del sistema en la base de datos.

    Diseñada para ser llamada desde workers de Celery, el ETL Engine
    y cualquier otro servicio de background sin generar imports circulares.

    Args:
        db:        Sesión de SQLAlchemy activa (el caller es responsable de cerrarla).
        tenant_id: ID del tenant destinatario.
        tipo:      Tipo de notificación (ver lista abajo).
        titulo:    Título corto visible en la campana de alertas.
        mensaje:   Cuerpo del mensaje (opcional).
        metadata:  Dict con contexto adicional (id_carga, archivo, etc.).
        user_id:   Si se especifica, la notificación es para un usuario específico.

    Tipos de notificación soportados:
        etl_inicio          — Archivo enviado a procesar
        etl_completado      — Procesamiento ETL exitoso
        etl_error           — Error durante el procesamiento
        etl_warning         — Completado con advertencias
        etl_timeout         — Timeout de procesamiento
        auditoria_pendiente — Registros esperando revisión manual
        staging_pendiente   — Análisis IA completado, listo para validar
        modulo_procesado    — Módulo dinámico generado exitosamente
        alerta_kpi          — KPI cruzó umbral crítico
        validacion_pendiente — Registros AMBIGUOUS esperando revisión
    """
    try:
        from ..models import Notification  # import local para evitar circular

        notif = Notification(
            tenant_id=tenant_id,
            user_id=user_id,
            tipo=tipo,
            titulo=titulo,
            mensaje=mensaje,
            meta_data=metadata or {},
            leida=False,
        )
        db.add(notif)
        db.commit()
        logger.info("[Notifications] ✓ [%s] %s", tipo, titulo)

    except Exception as exc:
        logger.error("[Notifications] Error creando notificación: %s", exc)
        try:
            db.rollback()
        except Exception:
            pass
