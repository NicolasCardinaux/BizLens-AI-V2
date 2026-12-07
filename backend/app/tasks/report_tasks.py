"""
report_tasks.py — Tareas Celery para generación de reportes async.

Permite que el usuario solicite un PPT/PDF pesado y reciba una notificación
cuando esté listo (webhook, polling, o WebSocket en futuras versiones).

Cola: reports
"""
import base64
import io
import logging
import os

from celery import shared_task
from celery.utils.log import get_task_logger

logger = get_task_logger(__name__)


@shared_task(
    bind=True,
    name="app.tasks.report_tasks.generate_premium_pptx_async",
    queue="reports",
    max_retries=2,
    default_retry_delay=30,
    soft_time_limit=270,
    time_limit=300,
)
def generate_premium_pptx_async(
    self,
    tenant_id: int,
    user_id: int,
    mes: int,
    anio: int,
    empresa_nombre: str = "BizLens Manufacturing",
    opciones: dict = None,
) -> dict:
    """
    Genera un PPT Premium en segundo plano.

    Returns:
        dict con keys:
          - status: "success" | "error"
          - filename: nombre del archivo generado
          - base64_content: contenido del .pptx en base64 (para descarga)
          - slides_count: cantidad de slides generados
          - error: mensaje de error (si status == "error")
    """
    opciones = opciones or {}
    logger.info(f"[Task PPT-Premium] START tenant={tenant_id} user={user_id} {mes}/{anio}")

    try:
        from app.database import SessionLocal
        from app.services.intelligence_engine import IntelligenceEngine
        from app.services.kpi_engine import KPIEngine

        db = SessionLocal()
        try:
            # Importar el generador premium desde el router
            # (reutilizamos toda la lógica existente)
            from pptx import Presentation
            from pptx.util import Inches

            from app.routers.reports_router import (
                MESES,
                _premium_slide_alertas_semaforo,
                _premium_slide_analisis_financiero,
                _premium_slide_conclusiones_ia,
                _premium_slide_costos,
                _premium_slide_portada,
                _premium_slide_produccion_oee,
                _premium_slide_proximos_pasos,
                _premium_slide_resumen_ejecutivo,
            )

            # KPIs período actual
            kpis_dict = {}
            kpis_ant_dict = {}
            guia_datos = []

            try:
                kpi_eng = KPIEngine(db, tenant_id, mes, anio)
                kpi_result = kpi_eng.compute_all()
                for k, v in kpi_result.get("kpis", {}).items():
                    if hasattr(v, "disponible"):
                        kpis_dict[k] = {
                            "nombre": v.nombre, "valor": v.valor, "unidad": v.unidad,
                            "categoria": v.categoria, "disponible": v.disponible,
                            "estado": v.estado, "objetivo": v.objetivo,
                        }
                guia_datos = kpi_result.get("guia_datos", [])
            except Exception as e:
                logger.warning(f"[Task PPT] KPIEngine error: {e}")

            # KPIs período anterior
            try:
                mes_ant = mes - 1 if mes > 1 else 12
                anio_ant = anio if mes > 1 else anio - 1
                kpi_ant_result = KPIEngine(db, tenant_id, mes_ant, anio_ant).compute_all()
                for k, v in kpi_ant_result.get("kpis", {}).items():
                    if hasattr(v, "disponible"):
                        kpis_ant_dict[k] = {"valor": v.valor}
            except Exception as e:
                logger.warning(f"[Task PPT] KPIEngine anterior error: {e}")

            # Intelligence
            alertas = []
            recomendaciones = []
            diagnostico = ""
            try:
                intel = IntelligenceEngine({"kpis": kpis_dict}, {"kpis": kpis_ant_dict}, None)
                intel_result = intel.analyze()
                alertas = intel_result.get("alertas", [])
                recomendaciones = intel_result.get("recomendaciones", [])
                diagnostico = intel_result.get("diagnostico", "")
            except Exception as e:
                logger.warning(f"[Task PPT] IntelligenceEngine error: {e}")

            # Conclusiones IA
            if opciones.get("incluir_conclusiones_ia", True):
                try:
                    from langchain_google_genai import ChatGoogleGenerativeAI

                    from app.routers.reports_router import MESES_ES
                    mes_label = MESES_ES.get(mes, str(mes))
                    kpis_txt = "\n".join([
                        f"- {v.get('nombre','')}: {v.get('valor','N/A')} {v.get('unidad','')}"
                        for v in kpis_dict.values() if isinstance(v, dict) and v.get("disponible")
                    ]) or "Sin datos"
                    prompt = (
                        f"Analizá los resultados de {empresa_nombre} para {mes_label} {anio}.\n"
                        f"KPIs:\n{kpis_txt}\n"
                        "Generá un diagnóstico ejecutivo conciso (máx 300 palabras). Solo español, sin markdown."
                    )
                    llm = ChatGoogleGenerativeAI(
                        model="gemini-2.0-flash",
                        google_api_key=os.environ.get("GEMINI_API_KEY", ""),
                        temperature=0.3,
                    )
                    resp = llm.invoke(prompt)
                    diagnostico = resp.content if hasattr(resp, "content") else str(resp)
                except Exception as e:
                    logger.warning(f"[Task PPT] IA error: {e}")

            # Construir presentación
            prs = Presentation()
            prs.slide_width  = Inches(10)
            prs.slide_height = Inches(7.5)

            estado_general = "critico" if any(
                a.get("severidad") == "critico" for a in alertas
            ) else ("advertencia" if len([a for a in alertas if a.get("severidad") == "advertencia"]) >= 2 else "bueno")

            _premium_slide_portada(prs, mes, anio, empresa_nombre, estado_general)
            _premium_slide_resumen_ejecutivo(prs, kpis_dict, kpis_ant_dict)
            if opciones.get("incluir_finanzas", True):
                _premium_slide_analisis_financiero(prs, kpis_dict, kpis_ant_dict)
            if opciones.get("incluir_produccion", True):
                _premium_slide_produccion_oee(prs, kpis_dict)
            if opciones.get("incluir_costos", True):
                _premium_slide_costos(prs, kpis_dict, {})
            if opciones.get("incluir_alertas", True):
                _premium_slide_alertas_semaforo(prs, alertas)
            if opciones.get("incluir_conclusiones_ia", True):
                _premium_slide_conclusiones_ia(prs, diagnostico, recomendaciones)
            _premium_slide_proximos_pasos(prs, kpis_dict, guia_datos, empresa_nombre, mes, anio)

            # Serializar a base64
            buf = io.BytesIO()
            prs.save(buf)
            buf.seek(0)
            content_b64 = base64.b64encode(buf.read()).decode("utf-8")
            mes_label = MESES.get(mes, mes)
            filename = f"BizLens_Premium_{mes_label}_{anio}.pptx"
            n_slides = len(prs.slides)

            logger.info(f"[Task PPT-Premium] DONE {filename} ({n_slides} slides)")
            return {
                "status": "success",
                "filename": filename,
                "slides_count": n_slides,
                "base64_content": content_b64,
            }

        finally:
            db.close()

    except Exception as exc:
        logger.error(f"[Task PPT-Premium] ERROR: {exc}")
        raise self.retry(exc=exc)


@shared_task(
    name="app.tasks.report_tasks.generate_pdf_async",
    queue="reports",
    max_retries=2,
    soft_time_limit=180,
)
def generate_pdf_async(tenant_id: int, user_id: int, mes: int, anio: int) -> dict:
    """
    Placeholder para generación async de PDF ejecutivo.
    En la implementación completa utilizará WeasyPrint o Puppeteer.
    """
    logger.info(f"[Task PDF] START tenant={tenant_id} {mes}/{anio}")
    # TODO: implementar con WeasyPrint
    return {"status": "not_implemented", "message": "PDF async próximamente"}
