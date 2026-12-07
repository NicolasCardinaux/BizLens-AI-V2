"""
kpi_tasks.py — Tareas Celery para snapshots y cálculos periódicos de KPIs.

Cola: default
"""
import logging
from datetime import datetime

from celery import shared_task
from celery.utils.log import get_task_logger

logger = get_task_logger(__name__)


@shared_task(
    name="app.tasks.kpi_tasks.take_daily_kpi_snapshot",
    queue="default",
    max_retries=2,
)
def take_daily_kpi_snapshot() -> dict:
    """
    Snapshot diario de KPIs para todos los tenants activos.
    Se ejecuta a las 00:30 cada día via Celery Beat.
    Persiste el snapshot en la tabla kpi_snapshots para histórico.
    """
    from app.database import SessionLocal
    from app.models import KPISnapshot, Tenant
    from app.services.kpi_engine import KPIEngine

    now = datetime.now()
    mes = now.month
    anio = now.year
    processed = 0
    errors = 0

    db = SessionLocal()
    try:
        tenants = db.query(Tenant).filter(Tenant.activo == True).all()
        logger.info(f"[KPI Snapshot] Procesando {len(tenants)} tenants para {mes}/{anio}")

        for tenant in tenants:
            try:
                engine = KPIEngine(db, tenant.id, mes, anio)
                result = engine.compute_all()
                kpis = result.get("kpis", {})

                # Guardar snapshot
                snapshot_data = {}
                for k, v in kpis.items():
                    if hasattr(v, "disponible") and v.disponible and v.valor is not None:
                        snapshot_data[k] = {
                            "valor": v.valor,
                            "estado": v.estado,
                            "unidad": v.unidad,
                        }

                if snapshot_data:
                    snap = KPISnapshot(
                        tenant_id=tenant.id,
                        mes=mes,
                        anio=anio,
                        snapshot=snapshot_data,
                        created_at=now,
                    )
                    db.add(snap)
                    db.commit()
                    processed += 1
                    logger.info(f"[KPI Snapshot] Tenant {tenant.id} ({tenant.nombre}): {len(snapshot_data)} KPIs")

            except Exception as e:
                errors += 1
                logger.error(f"[KPI Snapshot] Error en tenant {tenant.id}: {e}")
                db.rollback()

    finally:
        db.close()

    return {
        "status": "done",
        "processed": processed,
        "errors": errors,
        "mes": mes,
        "anio": anio,
        "timestamp": now.isoformat(),
    }


@shared_task(
    name="app.tasks.kpi_tasks.compute_kpis_for_tenant",
    queue="default",
    max_retries=2,
    soft_time_limit=60,
)
def compute_kpis_for_tenant(tenant_id: int, mes: int, anio: int) -> dict:
    """
    Calcula KPIs on-demand para un tenant específico.
    Útil para actualizar el cache después de cargar datos nuevos.
    """
    from app.database import SessionLocal
    from app.services.kpi_engine import KPIEngine

    db = SessionLocal()
    try:
        engine = KPIEngine(db, tenant_id, mes, anio)
        result = engine.compute_all()
        kpis = result.get("kpis", {})
        disponibles = sum(1 for v in kpis.values() if hasattr(v, "disponible") and v.disponible)
        logger.info(f"[KPI Compute] tenant={tenant_id} {mes}/{anio}: {disponibles} KPIs disponibles")
        return {"status": "done", "tenant_id": tenant_id, "kpis_disponibles": disponibles}
    except Exception as e:
        logger.error(f"[KPI Compute] Error: {e}")
        return {"status": "error", "error": str(e)}
    finally:
        db.close()
