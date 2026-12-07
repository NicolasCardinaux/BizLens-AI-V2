"""
Reports Router — PPTX Ejecutivo de 8 Slides + PDF Enriquecido
BizLens AI | ERP Analítico

Genera una presentación ejecutiva profesional usando los datos reales de:
- KPIEngine (todos los KPIs disponibles)
- IntelligenceEngine (diagnóstico, alertas, recomendaciones)
- CostEngine (costos por unidad y punto de equilibrio)
"""

import io
import os
from typing import Any, Dict, List, Optional

import matplotlib
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

matplotlib.use('Agg')
from datetime import datetime

import matplotlib.patches as mpatches
import matplotlib.pyplot as plt
import numpy as np
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN
from pptx.util import Emu, Inches, Pt

from ..ai.guardrails import sanitize_user_input
from ..auth import get_current_user, require_role
from ..cost_engine import CostEngine
from ..database import get_db
from ..intelligence_engine import IntelligenceEngine
from ..kpi_engine import KPIEngine
from ..models import User
from ..services.chart_engine import (
    make_area_margins,
    make_bar_chart,
    make_bar_grouped,
    make_gauge_oee,
    make_line_trend,
    make_pie_chart,
    make_radar,
    make_waterfall,
)

router = APIRouter(prefix="/api/reports", tags=["reports"])

# ─────────────────────────────────────────────────────────────────────────────
# Paleta de colores corporativa
# ─────────────────────────────────────────────────────────────────────────────
DARK_NAVY   = RGBColor(10, 14, 40)
INDIGO      = RGBColor(79, 70, 229)
INDIGO_LIGHT= RGBColor(129, 140, 248)
CYAN        = RGBColor(6, 182, 212)
GREEN       = RGBColor(34, 197, 94)
YELLOW      = RGBColor(234, 179, 8)
RED         = RGBColor(239, 68, 68)
WHITE       = RGBColor(255, 255, 255)
GRAY        = RGBColor(148, 163, 184)
DARK_CARD   = RGBColor(15, 23, 42)

MESES = {
    1:"Enero",2:"Febrero",3:"Marzo",4:"Abril",5:"Mayo",6:"Junio",
    7:"Julio",8:"Agosto",9:"Septiembre",10:"Octubre",11:"Noviembre",12:"Diciembre"
}

# ─────────────────────────────────────────────────────────────────────────────
# Helpers de construcción de slides
# ─────────────────────────────────────────────────────────────────────────────

def _bg(slide, r, g, b):
    """Rellena el fondo de un slide con un color sólido."""
    from lxml import etree
    from pptx.oxml.ns import qn
    bg = slide.background
    fill = bg.fill
    fill.solid()
    fill.fore_color.rgb = RGBColor(r, g, b)


def _add_text(slide, text, left, top, width, height,
              size=18, bold=False, color=WHITE, align=PP_ALIGN.LEFT, italic=False):
    txb = slide.shapes.add_textbox(Inches(left), Inches(top), Inches(width), Inches(height))
    tf = txb.text_frame
    tf.word_wrap = True
    p = tf.paragraphs[0]
    p.alignment = align
    run = p.add_run()
    run.text = text
    run.font.size = Pt(size)
    run.font.bold = bold
    run.font.italic = italic
    run.font.color.rgb = color
    return txb


def _add_rect(slide, left, top, width, height, fill_rgb, alpha=None):
    from pptx.util import Inches
    shape = slide.shapes.add_shape(
        1,  # MSO_SHAPE_TYPE.RECTANGLE
        Inches(left), Inches(top), Inches(width), Inches(height)
    )
    shape.fill.solid()
    shape.fill.fore_color.rgb = fill_rgb
    shape.line.fill.background()
    return shape


def _kpi_card(slide, kpi_name, value, unit, estado, left, top):
    """Dibuja una KPI card en la posición indicada."""
    color_map = {"bueno": GREEN, "advertencia": YELLOW, "critico": RED, "sin_datos": GRAY}
    card_color = color_map.get(estado, GRAY)

    _add_rect(slide, left, top, 2.0, 1.2, RGBColor(15, 23, 60))
    _add_rect(slide, left, top, 0.12, 1.2, card_color)

    val_str = f"{value:.1f} {unit}" if isinstance(value, float) else f"{value} {unit}"
    _add_text(slide, kpi_name[:28], left + 0.18, top + 0.08, 1.75, 0.4,
              size=9, color=GRAY)
    _add_text(slide, val_str, left + 0.18, top + 0.42, 1.75, 0.55,
              size=16, bold=True, color=WHITE)


# ─────────────────────────────────────────────────────────────────────────────
# Wrappers de compatibilidad — delegan al chart_engine unificado
# ─────────────────────────────────────────────────────────────────────────────

def _make_bar_chart(labels, values, title, color='#4F46E5', figsize=(7, 3.5)):
    """Wrapper legacy → chart_engine.make_bar_chart."""
    return make_bar_chart(labels, values, title, color=color, figsize=figsize)


def _make_pie_chart(labels, values, title, figsize=(5, 4)):
    """Wrapper legacy → chart_engine.make_pie_chart."""
    return make_pie_chart(labels, values, title, figsize=figsize, donut=True)


def _make_waterfall_chart(categories, values, title, figsize=(8, 3.5)):
    """Cascada de variaciones — nuevo tipo disponible en el report."""
    return make_waterfall(categories, values, title, figsize=figsize)


def _make_area_chart(labels, values, title, target=None, figsize=(8, 3.0)):
    """Área con línea de objetivo."""
    return make_area_margins(labels, values, title, target=target, figsize=figsize)


def _make_gauge_chart(value, target=85.0, title='OEE', figsize=(4, 2.5)):
    """Velocímetro semicircular para OEE."""
    return make_gauge_oee(value, target=target, title=title, figsize=figsize)


def _make_radar_chart(categories, values, title, figsize=(5, 4)):
    """Radar / Spider chart para múltiples KPIs."""
    return make_radar(categories, values, title, figsize=figsize)


def _img_to_slide(slide, buf, left, top, width):
    slide.shapes.add_picture(buf, Inches(left), Inches(top), width=Inches(width))


# ─────────────────────────────────────────────────────────────────────────────
# Construcción de las 8 slides
# ─────────────────────────────────────────────────────────────────────────────

def _slide1_portada(prs, mes, anio, estado_general, empresa_nombre):
    """Slide 1: Portada ejecutiva."""
    sl = prs.slides.add_slide(prs.slide_layouts[6])  # blank
    _bg(sl, 10, 14, 40)

    # Franja lateral izquierda
    _add_rect(sl, 0, 0, 0.5, 7.5, INDIGO)

    # Logo/marca
    _add_text(sl, "BizLens AI", 0.8, 0.5, 5, 0.8, size=13, color=INDIGO_LIGHT, bold=True)
    _add_text(sl, "ERP Analítico", 0.8, 1.1, 5, 0.5, size=10, color=GRAY)

    # Separador
    _add_rect(sl, 0.8, 1.8, 8.4, 0.03, INDIGO)

    # Título
    _add_text(sl, "REPORTE EJECUTIVO", 0.8, 2.1, 8, 0.8, size=32, bold=True, color=WHITE)
    _add_text(sl, f"Período: {MESES.get(mes, mes)} {anio}", 0.8, 3.0, 8, 0.6, size=18, color=INDIGO_LIGHT)

    # Empresa
    if empresa_nombre:
        _add_text(sl, empresa_nombre.upper(), 0.8, 3.8, 6, 0.5, size=12, color=GRAY, bold=True)

    # Estado general
    estado_color = {"bueno": GREEN, "advertencia": YELLOW, "critico": RED}.get(estado_general, GRAY)
    estado_label = {"bueno": "✓ ESTADO FAVORABLE", "advertencia": "⚡ REQUIERE ATENCIÓN",
                    "critico": "⚠ ESTADO CRÍTICO"}.get(estado_general, "SIN DATOS")
    _add_text(sl, estado_label, 0.8, 4.5, 5, 0.6, size=14, bold=True, color=estado_color)

    # Footer
    _add_text(sl, f"Generado automáticamente por BizLens AI · {datetime.now().strftime('%d/%m/%Y %H:%M')}",
              0.8, 6.8, 9, 0.4, size=8, color=GRAY, italic=True)
    return sl


def _slide2_kpis_criticos(prs, kpis_dict):
    """Slide 2: Panel de KPIs críticos disponibles."""
    sl = prs.slides.add_slide(prs.slide_layouts[6])
    _bg(sl, 10, 14, 40)
    _add_rect(sl, 0, 0, 10, 0.6, DARK_CARD)
    _add_text(sl, "📊  PANEL DE INDICADORES CLAVE", 0.3, 0.1, 9, 0.45,
              size=16, bold=True, color=WHITE)

    disponibles = [(k, v) for k, v in kpis_dict.items()
                   if isinstance(v, dict) and v.get("disponible") and v.get("valor") is not None][:12]

    cols = 5
    card_w, card_h = 2.0, 1.2
    pad_x, pad_y = 0.1, 0.15
    start_x, start_y = 0.1, 0.8

    for i, (k, v) in enumerate(disponibles):
        row = i // cols
        col = i % cols
        lx = start_x + col * (card_w + pad_x)
        ly = start_y + row * (card_h + pad_y)
        _kpi_card(sl, v.get("nombre", k), v.get("valor", 0), v.get("unidad", ""),
                  v.get("estado", "bueno"), lx, ly)

    if not disponibles:
        _add_text(sl, "No hay KPIs disponibles para el período seleccionado.\nCargá datos de Producción y Finanzas para ver los indicadores.",
                  1, 2.5, 8, 1.5, size=14, color=GRAY, align=PP_ALIGN.CENTER)
    return sl


def _slide3_diagnostico(prs, diagnostico_texto, resumen):
    """Slide 3: Diagnóstico Ejecutivo IA."""
    sl = prs.slides.add_slide(prs.slide_layouts[6])
    _bg(sl, 10, 14, 40)
    _add_rect(sl, 0, 0, 10, 0.6, RGBColor(30, 27, 75))
    _add_text(sl, "🧠  DIAGNÓSTICO EJECUTIVO · GENERADO POR IA", 0.3, 0.1, 9, 0.45,
              size=14, bold=True, color=INDIGO_LIGHT)

    # Cuerpo del diagnóstico
    _add_rect(sl, 0.3, 0.75, 9.4, 4.2, RGBColor(15, 23, 60))
    _add_text(sl, diagnostico_texto or "Sin diagnóstico disponible para este período.",
              0.55, 0.9, 8.9, 4.0, size=13, color=WHITE)

    # Resumen de alertas
    if resumen:
        _add_text(sl, f"Alertas detectadas: {resumen.get('total_alertas', 0)}  ·  "
                      f"Críticas: {resumen.get('criticas', 0)}  ·  "
                      f"Advertencias: {resumen.get('advertencias', 0)}",
                  0.3, 5.1, 9, 0.4, size=11, color=GRAY)
    return sl


def _slide4_produccion(prs, kpis_dict):
    """Slide 4: Producción y Operaciones — Barras agrupadas + Gauge OEE."""
    sl = prs.slides.add_slide(prs.slide_layouts[6])
    _bg(sl, 10, 14, 40)
    _add_rect(sl, 0, 0, 10, 0.6, DARK_CARD)
    _add_text(sl, "🏭  PRODUCCIÓN Y OPERACIONES", 0.3, 0.1, 9, 0.45,
              size=16, bold=True, color=WHITE)

    prod_kpis = {k: v for k, v in kpis_dict.items()
                 if isinstance(v, dict) and v.get("categoria") == "produccion"
                 and v.get("disponible") and v.get("valor") is not None}

    if not prod_kpis:
        _add_text(sl, "No hay datos de producción disponibles para este período.",
                  1, 3, 8, 1, size=14, color=GRAY, align=PP_ALIGN.CENTER)
        return sl

    # KPI cards top (máx 5)
    for i, (k, v) in enumerate(list(prod_kpis.items())[:5]):
        lx = 0.1 + i * 2.0
        _kpi_card(sl, v.get("nombre", k), v.get("valor", 0), v.get("unidad", ""),
                  v.get("estado", "bueno"), lx, 0.75)

    # OEE Gauge si está disponible — nuevo chart_engine
    oee_kpi = prod_kpis.get("oee", prod_kpis.get("eficiencia", {}))
    oee_val = float(oee_kpi.get("valor", 0)) if oee_kpi else 0
    oee_target = float(oee_kpi.get("objetivo", 85)) if oee_kpi else 85

    if oee_val > 0:
        try:
            buf_gauge = _make_gauge_chart(oee_val, target=oee_target, title="OEE", figsize=(4, 2.8))
            _img_to_slide(sl, buf_gauge, 6.0, 2.0, 3.8)
        except Exception:
            pass
        chart_width = 5.5
    else:
        chart_width = 9.0

    # Gráfico de barras agrupadas: valor actual vs objetivo
    if len(prod_kpis) >= 2:
        labels = [v.get("nombre", k)[:15] for k, v in list(prod_kpis.items())[:5]]
        values_real = [float(v.get("valor", 0)) for v in list(prod_kpis.values())[:5]]
        [float(v.get("objetivo", 0) or 0) for v in list(prod_kpis.values())[:5]]
        try:
            buf = _make_bar_chart(labels, values_real, "Indicadores de Producción",
                                  color='#4F46E5', figsize=(chart_width / 1.1, 3))
            _img_to_slide(sl, buf, 0.3, 2.2, chart_width)
        except Exception:
            pass
    return sl


def _slide5_finanzas(prs, kpis_dict):
    """Slide 5: Finanzas y Rentabilidad — Waterfall de costos + tarjetas."""
    sl = prs.slides.add_slide(prs.slide_layouts[6])
    _bg(sl, 10, 14, 40)
    _add_rect(sl, 0, 0, 10, 0.6, DARK_CARD)
    _add_text(sl, "💰  FINANZAS Y RENTABILIDAD", 0.3, 0.1, 9, 0.45,
              size=16, bold=True, color=WHITE)

    fin_kpis = {k: v for k, v in kpis_dict.items()
                if isinstance(v, dict) and v.get("categoria") == "finanzas"
                and v.get("disponible") and v.get("valor") is not None}

    if not fin_kpis:
        _add_text(sl, "No hay datos financieros disponibles para este período.",
                  1, 3, 8, 1, size=14, color=GRAY, align=PP_ALIGN.CENTER)
        return sl

    for i, (k, v) in enumerate(list(fin_kpis.items())[:5]):
        lx = 0.1 + i * 2.0
        _kpi_card(sl, v.get("nombre", k), v.get("valor", 0), v.get("unidad", ""),
                  v.get("estado", "bueno"), lx, 0.75)

    # Cascada de desglose financiero (Ingresos → Costos → Ganancia)
    ingresos_kpi = fin_kpis.get("ingresos_totales", {})
    costos_kpi   = fin_kpis.get("costos_totales", {})
    margen_kpi   = fin_kpis.get("margen_bruto", {})

    ing = float(ingresos_kpi.get("valor") or 0)
    cos = float(costos_kpi.get("valor") or 0)
    gan = ing - cos

    if ing > 0:
        try:
            # Waterfall: Ingresos → -Costos → = Ganancia
            wf_cats   = ["Ingresos", "Costos", "Ganancia Bruta"]
            wf_values = [ing, -cos, gan]
            buf_wf = _make_waterfall_chart(wf_cats, wf_values, "Desglose Financiero", figsize=(6, 3))
            _img_to_slide(sl, buf_wf, 0.3, 2.2, 6.2)
        except Exception:
            # Fallback al pie si el waterfall falla
            try:
                buf_pie = _make_pie_chart(
                    ["Costos", "Ganancia"],
                    [max(cos, 0), max(gan, 0)],
                    "Estructura Financiera",
                    figsize=(4, 3)
                )
                _img_to_slide(sl, buf_pie, 0.3, 2.3, 5)
            except Exception:
                pass

    # Panel de margen a la derecha
    margen = float(margen_kpi.get("valor") or 0) if margen_kpi else (gan / ing * 100 if ing > 0 else 0)
    obj_margen = float(margen_kpi.get("objetivo", 20) or 20) if margen_kpi else 20

    if margen != 0:
        color_margen = GREEN if margen >= obj_margen else (YELLOW if margen >= obj_margen * 0.6 else RED)
        _add_text(sl, "Margen Bruto", 6.7, 2.3, 3, 0.4, size=10, color=GRAY)
        _add_text(sl, f"{margen:.1f}%", 6.7, 2.7, 3, 0.7, size=32, bold=True, color=color_margen)
        _add_text(sl, f"Objetivo: {obj_margen:.0f}%", 6.7, 3.45, 3, 0.35, size=10, color=GRAY)
        # Barra de progreso visual
        progress_ratio = min(margen / obj_margen, 1.0) if obj_margen > 0 else 0
        _add_rect(sl, 6.7, 3.9, 3.0, 0.15, RGBColor(30, 40, 70))
        _add_rect(sl, 6.7, 3.9, 3.0 * progress_ratio, 0.15, color_margen)
    return sl


def _slide6_alertas(prs, alertas):
    """Slide 6: Alertas y Anomalías."""
    sl = prs.slides.add_slide(prs.slide_layouts[6])
    _bg(sl, 10, 14, 40)
    _add_rect(sl, 0, 0, 10, 0.6, RGBColor(60, 10, 15))
    _add_text(sl, "⚠  ALERTAS Y ANOMALÍAS DETECTADAS", 0.3, 0.1, 9, 0.45,
              size=15, bold=True, color=RGBColor(252, 165, 165))

    if not alertas:
        _add_text(sl, "✓  No se detectaron alertas críticas para este período.",
                  1, 3, 8, 1, size=16, bold=True, color=GREEN, align=PP_ALIGN.CENTER)
        return sl

    sev_color = {"critico": RED, "advertencia": YELLOW, "info": CYAN}
    sev_label = {"critico": "CRÍTICO", "advertencia": "ADVERTENCIA", "info": "INFO"}

    top = 0.8
    for alerta in alertas[:7]:
        if top > 6.8:
            break
        sev = alerta.get("severidad", "info")
        col = sev_color.get(sev, GRAY)
        _add_rect(sl, 0.2, top, 0.06, 0.55, col)
        _add_rect(sl, 0.3, top, 9.4, 0.55, RGBColor(15, 23, 50))
        _add_text(sl, f"[{sev_label.get(sev, sev.upper())}]  {alerta.get('titulo', '')}",
                  0.45, top + 0.03, 8, 0.25, size=10, bold=True, color=col)
        desc = alerta.get("descripcion", "")[:140]
        _add_text(sl, desc, 0.45, top + 0.28, 8, 0.25, size=9, color=GRAY)
        top += 0.65
    return sl


def _slide7_recomendaciones(prs, recomendaciones):
    """Slide 7: Recomendaciones Prioritarias."""
    sl = prs.slides.add_slide(prs.slide_layouts[6])
    _bg(sl, 10, 14, 40)
    _add_rect(sl, 0, 0, 10, 0.6, RGBColor(10, 40, 25))
    _add_text(sl, "💡  RECOMENDACIONES PRIORITARIAS", 0.3, 0.1, 9, 0.45,
              size=15, bold=True, color=GREEN)

    if not recomendaciones:
        _add_text(sl, "Sin recomendaciones específicas para este período.",
                  1, 3, 8, 1, size=14, color=GRAY, align=PP_ALIGN.CENTER)
        return sl

    prio_color = {"alta": RED, "media": YELLOW, "baja": GREEN}
    top = 0.75
    for i, rec in enumerate(recomendaciones[:5]):
        if top > 6.5:
            break
        prio = rec.get("prioridad", "media")
        col = prio_color.get(prio, GRAY)
        _add_rect(sl, 0.2, top, 9.5, 0.85, RGBColor(10, 25, 20))
        _add_rect(sl, 0.2, top, 0.06, 0.85, col)
        _add_text(sl, f"{i+1}. {rec.get('titulo', '')}",
                  0.4, top + 0.04, 8, 0.3, size=11, bold=True, color=WHITE)
        desc = rec.get("descripcion", "")[:150]
        _add_text(sl, desc, 0.4, top + 0.3, 7.5, 0.3, size=9, color=GRAY)
        impacto = rec.get("impacto_estimado", "")
        if impacto:
            _add_text(sl, f"→ {impacto}", 0.4, top + 0.57, 7.5, 0.25, size=9, color=GREEN, italic=True)
        top += 0.98
    return sl


def _slide8_proximos_pasos(prs, kpis_dict, guia_datos):
    """Slide 8: Próximos Pasos y Datos a Cargar."""
    sl = prs.slides.add_slide(prs.slide_layouts[6])
    _bg(sl, 10, 14, 40)
    _add_rect(sl, 0, 0, 10, 0.6, DARK_CARD)
    _add_text(sl, "🚀  PRÓXIMOS PASOS", 0.3, 0.1, 9, 0.45, size=16, bold=True, color=WHITE)

    pasos = [
        "Revisar las alertas críticas detectadas y asignar responsables.",
        "Validar y aprobar los datos pendientes en el módulo de Auditoría.",
        "Implementar las recomendaciones priorizadas en el siguiente período.",
        "Actualizar los parámetros de la empresa si cambiaron los objetivos.",
    ]

    if guia_datos:
        for g in guia_datos[:2]:
            pasos.append(f"Cargar datos de {g.get('tipo','')}: desbloqueará {', '.join(g.get('kpis_que_desbloquea', [])[:3])}.")

    top = 0.75
    for paso in pasos[:6]:
        _add_rect(sl, 0.3, top, 9.2, 0.72, RGBColor(15, 23, 50))
        _add_text(sl, f"→  {paso}", 0.5, top + 0.15, 8.8, 0.5, size=11, color=WHITE)
        top += 0.85

    _add_text(sl, "BizLens AI · ERP Analítico · Generado automáticamente",
              0.3, 7.1, 9, 0.3, size=8, color=GRAY, italic=True, align=PP_ALIGN.CENTER)
    return sl


# ─────────────────────────────────────────────────────────────────────────────
# Endpoint principal
# ─────────────────────────────────────────────────────────────────────────────

class ReportRequest(BaseModel):
    tipo: str = "ejecutivo"
    mes: int
    anio: int
    kpis: dict = Field(default_factory=dict)
    # Campos enriquecidos opcionales (el frontend los envía si los tiene)
    kpis_extendidos: Optional[Dict[str, Any]] = None
    diagnostico: Optional[str] = None
    alertas: Optional[List[Dict]] = None
    recomendaciones: Optional[List[Dict]] = None
    empresa_nombre: Optional[str] = "BizLens Manufacturing"


@router.post("/pptx")
def generate_pptx_report(
    req: ReportRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Genera una presentación ejecutiva de 8 slides con todos los datos disponibles.
    Si el frontend envía kpis_extendidos/diagnostico/alertas ya calculados, los usa.
    Si no, los calcula directamente en el servidor.
    """
    try:
        # ── Obtener datos: priorizar los del body, si no calcular en servidor ──
        kpis_dict = req.kpis_extendidos or {}
        diagnostico = req.diagnostico
        alertas = req.alertas or []
        recomendaciones = req.recomendaciones or []
        guia_datos = []
        resumen = {}

        # Calcular en servidor si no vienen del frontend
        if not kpis_dict:
            try:
                kpi_engine = KPIEngine(db, current_user.tenant_id, req.mes, req.anio)
                kpi_result = kpi_engine.compute_all()
                kpis_dict = kpi_result.get("kpis", {})
                guia_datos = kpi_result.get("guia_datos", [])
            except Exception as e:
                print(f"[PPTX] KPIEngine error: {e}")

        if not alertas or not diagnostico:
            try:
                # KPIs período anterior
                mes_ant = req.mes - 1 if req.mes > 1 else 12
                anio_ant = req.anio if req.mes > 1 else req.anio - 1
                kpi_ant = KPIEngine(db, current_user.tenant_id, mes_ant, anio_ant)
                kpis_anterior = kpi_ant.compute_all()

                intel = IntelligenceEngine(
                    {"kpis": kpis_dict},
                    kpis_anterior,
                    None
                )
                intel_result = intel.analyze()
                if not alertas:
                    alertas = intel_result.get("alertas", [])
                if not diagnostico:
                    diagnostico = intel_result.get("diagnostico", "")
                if not recomendaciones:
                    recomendaciones = intel_result.get("recomendaciones", [])
                resumen = intel_result.get("resumen", {})
            except Exception as e:
                print(f"[PPTX] IntelligenceEngine error: {e}")

        estado_general = resumen.get("estado_general", "bueno") if resumen else "bueno"

        # ── Construir la presentación ──────────────────────────────────────────
        prs = Presentation()
        prs.slide_width  = Inches(10)
        prs.slide_height = Inches(7.5)

        # Slide 1: Portada
        _slide1_portada(prs, req.mes, req.anio, estado_general,
                        req.empresa_nombre or current_user.empresa or "")

        # Slide 2: KPIs críticos
        _slide2_kpis_criticos(prs, kpis_dict)

        # Slide 3: Diagnóstico IA
        _slide3_diagnostico(prs, diagnostico, resumen)

        # Slide 4: Producción
        _slide4_produccion(prs, kpis_dict)

        # Slide 5: Finanzas
        _slide5_finanzas(prs, kpis_dict)

        # Slide 6: Alertas
        _slide6_alertas(prs, alertas)

        # Slide 7: Recomendaciones
        _slide7_recomendaciones(prs, recomendaciones)

        # Slide 8: Próximos pasos
        _slide8_proximos_pasos(prs, kpis_dict, guia_datos)

        # ── Exportar ──────────────────────────────────────────────────────────
        pptx_stream = io.BytesIO()
        prs.save(pptx_stream)
        pptx_stream.seek(0)

        nombre_mes = MESES.get(req.mes, req.mes)
        filename = f"BizLens_Ejecutivo_{nombre_mes}_{req.anio}.pptx"

        return StreamingResponse(
            pptx_stream,
            media_type="application/vnd.openxmlformats-officedocument.presentationml.presentation",
            headers={"Content-Disposition": f"attachment; filename={filename}"}
        )

    except Exception as e:
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Error al generar reporte: {str(e)}")


@router.get("/kpis-for-report")
def get_kpis_for_report(
    mes: int = None,
    anio: int = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Endpoint auxiliar para que el frontend obtenga KPIs + Inteligencia
    pre-calculados en un solo request, listos para incluir en el reporte.
    """
    now = datetime.now()
    mes = mes or now.month
    anio = anio or now.year

    result = {"kpis": {}, "diagnostico": "", "alertas": [], "recomendaciones": [], "guia_datos": []}

    try:
        kpi_engine = KPIEngine(db, current_user.tenant_id, mes, anio)
        kpi_result = kpi_engine.compute_all()

        # Serializar KPIResult a dict
        kpis_serial = {}
        for k, v in kpi_result.get("kpis", {}).items():
            if hasattr(v, "disponible"):
                kpis_serial[k] = {
                    "nombre": v.nombre,
                    "valor": v.valor,
                    "unidad": v.unidad,
                    "categoria": v.categoria,
                    "disponible": v.disponible,
                    "descripcion": v.descripcion,
                    "interpretacion": v.interpretacion,
                    "estado": v.estado,
                    "objetivo": v.objetivo,
                    "metadata": v.metadata,
                }
            else:
                kpis_serial[k] = v

        result["kpis"] = kpis_serial
        result["guia_datos"] = kpi_result.get("guia_datos", [])

        # Inteligencia
        mes_ant = mes - 1 if mes > 1 else 12
        anio_ant = anio if mes > 1 else anio - 1
        kpi_ant = KPIEngine(db, current_user.tenant_id, mes_ant, anio_ant)
        kpis_anterior = kpi_ant.compute_all()

        intel = IntelligenceEngine({"kpis": kpi_result.get("kpis", {})}, kpis_anterior, None)
        intel_result = intel.analyze()
        result["diagnostico"] = intel_result.get("diagnostico", "")
        result["alertas"] = intel_result.get("alertas", [])
        result["recomendaciones"] = intel_result.get("recomendaciones", [])

    except Exception as e:
        print(f"[kpis-for-report] Error: {e}")

    return result


# ─────────────────────────────────────────────────────────────────────────────
# Endpoint: Contenido IA diferenciado por tipo de reporte
# ─────────────────────────────────────────────────────────────────────────────

class AIContentRequest(BaseModel):
    tipo: str = "ejecutivo_mensual"
    mes: int = __import__('datetime').datetime.now().month
    anio: int = __import__('datetime').datetime.now().year
    kpis: Optional[Dict[str, Any]] = None
    alertas: Optional[List[Dict]] = None
    diagnostico_base: Optional[str] = None
    idioma: str = "es"
    nivel_detalle: str = "ejecutivo"

PROMPTS_POR_TIPO = {
    "ejecutivo_mensual": """Sos un consultor senior de negocios. Generá un RESUMEN EJECUTIVO profesional para el directorio de la empresa.
Estructura (usa Markdown):
## Resumen Ejecutivo — {mes} {anio}
### Situación General
(2-3 oraciones sobre el estado global del período)
### Resultados Clave
(Bullets con los 3-5 indicadores más importantes y su interpretación)
### Causas Principales
(Explicá POR QUÉ ocurrió lo que ocurrió, basado en los datos reales)
### Riesgos y Oportunidades
(Qué puede salir mal y qué oportunidades existen)
### Recomendaciones Estratégicas
1. (Primera recomendación accionable con impacto estimado)
2. (Segunda recomendación)
3. (Tercera recomendación)
### Próximos Pasos
(2-3 acciones concretas para el próximo período)""",

    "financiero": """Sos un CFO analizando los resultados financieros. Generá un ANÁLISIS FINANCIERO detallado.
Estructura (Markdown):
## Análisis Financiero — {mes} {anio}
### Estado Financiero General
### Ingresos y Costos
(Análisis de la estructura de ingresos vs costos, variaciones, tendencias)
### Rentabilidad
(Márgenes bruto, operativo y neto. Comparación con período anterior)
### Punto de Equilibrio
(Análisis del punto de equilibrio y cobertura actual)
### Flujo de Caja
(Liquidez y proyección)
### Riesgos Financieros
### Recomendaciones CFO""",

    "costos": """Sos un controller de costos. Generá un INFORME DE COSTOS exhaustivo.
Estructura (Markdown):
## Informe de Costos — {mes} {anio}
### Costo por Unidad
### Estructura de Costos
(Desglose por componente: materia prima, mano de obra, energía, indirectos)
### Variaciones vs Período Anterior
### Oportunidades de Reducción de Costos
### Punto de Equilibrio y Margen de Seguridad
### Recomendaciones de Control de Costos""",

    "operativo": """Sos un gerente de planta analizando la eficiencia operativa. Generá un INFORME OPERATIVO.
Estructura (Markdown):
## Informe Operativo de Planta — {mes} {anio}
### Producción General
### OEE y Eficiencia
(OEE disponible, sus componentes, brechas vs world-class)
### Paradas y Disponibilidad
### Productividad
(Unidades/hora, unidades/empleado, tendencia)
### Cuellos de Botella Detectados
### Recomendaciones Operativas""",

    "calidad": """Sos un jefe de calidad. Generá un INFORME DE CALIDAD Y MERMAS.
Estructura (Markdown):
## Informe de Calidad — {mes} {anio}
### Estado de la Calidad
### Tasa de Mermas y Desperdicios
(% actual, comparación histórica, costo económico del desperdicio)
### First Pass Yield
### Defectos por Categoría
### Causas Raíz Identificadas
### Plan de Acción de Calidad""",

    "rrhh": """Sos un director de RRHH. Generá un INFORME DE RECURSOS HUMANOS.
Estructura (Markdown):
## Informe de Recursos Humanos — {mes} {anio}
### Dotación y Estructura
### Productividad por Empleado
### Ausentismo
(% actual, causas, impacto en producción)
### Costo Laboral
(Costo por unidad producida, tendencia)
### Indicadores de Clima
### Recomendaciones de Gestión de Personas""",

    "kpis": """Sos un analista de BI. Generá un INFORME DE KPIs con análisis de cada indicador.
Estructura (Markdown):
## Panel de KPIs — {mes} {anio}
### Estado General del Panel
### KPIs en Verde (análisis de fortalezas)
### KPIs en Amarillo (puntos de atención)
### KPIs en Rojo (alertas críticas)
### Análisis de Tendencias
### Prioridades de Mejora""",

    "comparativo": """Sos un analista estratégico. Generá un ANÁLISIS COMPARATIVO entre períodos.
Estructura (Markdown):
## Análisis Comparativo — {mes} {anio} vs Período Anterior
### Resumen de Variaciones
### Mejoras Logradas
### Deterioros Identificados
### Factores Explicativos
### Proyección Próximo Período
### Conclusiones Estratégicas""",
}

DEFAULT_PROMPT = PROMPTS_POR_TIPO["ejecutivo_mensual"]

MESES_ES = {1:"Enero",2:"Febrero",3:"Marzo",4:"Abril",5:"Mayo",6:"Junio",
            7:"Julio",8:"Agosto",9:"Septiembre",10:"Octubre",11:"Noviembre",12:"Diciembre"}


@router.post("/generate-ai-content")
async def generate_ai_content(
    req: AIContentRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Genera contenido narrativo diferenciado por tipo de reporte usando IA.

    Arquitectura RAG (Retrieval-Augmented Generation):
    1. RETRIEVE  → KPIs de staging + alertas + TODOS los módulos dinámicos del tenant
    2. AUGMENT   → Filtra módulos relevantes según tipo de reporte y construye contexto
    3. GENERATE  → Gemini genera el reporte con datos reales (no alucina)
    """
    try:
        # ── 1. RETRIEVE — KPIs y alertas del sistema ─────────────────────────
        kpis = req.kpis or {}
        alertas = req.alertas or []

        if not kpis:
            try:
                engine_result = KPIEngine(db, current_user.tenant_id, req.mes, req.anio).compute_all()
                raw = engine_result.get("kpis", {})
                for k, v in raw.items():
                    if hasattr(v, "disponible") and v.disponible:
                        kpis[k] = {"nombre": v.nombre, "valor": v.valor, "unidad": v.unidad, "estado": v.estado}
            except Exception as e:
                print(f"[AI-content] KPIEngine error: {e}")

        if not alertas:
            try:
                mes_ant = req.mes - 1 if req.mes > 1 else 12
                anio_ant = req.anio if req.mes > 1 else req.anio - 1
                kpi_ant = KPIEngine(db, current_user.tenant_id, mes_ant, anio_ant).compute_all()
                intel_result = IntelligenceEngine({"kpis": kpis}, kpi_ant, None).analyze()
                alertas = intel_result.get("alertas", [])
            except Exception as e:
                print(f"[AI-content] IntelligenceEngine error: {e}")

        # ── 2. RETRIEVE — Módulos dinámicos (RAG) ────────────────────────────
        import statistics as stats_lib

        from sqlalchemy import func as sql_func

        from ..models import FactDinamica, MetadatosGraficos

        metas = db.query(MetadatosGraficos).filter(
            MetadatosGraficos.tenant_id == current_user.tenant_id
        ).all()

        # Mapa de tipo de reporte → palabras clave de módulos relevantes
        MODULO_RELEVANCIA = {
            "rrhh":              ["asistencia", "personal", "rrhh", "recursos", "emplead"],
            "ejecutivo_mensual": [],  # todos
            "financiero":        ["finanz", "contab", "venta", "ingres", "costo"],
            "operativo":         ["produc", "operac", "mant", "calidad", "logistic"],
            "estrategico":       [],  # todos
            "calidad":           ["calidad", "defect", "rechazo", "inspeccion"],
            "comparativo":       [],  # todos
            "kpis":              [],  # todos
        }
        keywords = MODULO_RELEVANCIA.get(req.tipo, [])

        dynamic_context_parts = []
        for m in metas:
            origen = m.origen_datos
            # Filtrar por relevancia si hay keywords
            if keywords and not any(kw in origen.lower() for kw in keywords):
                continue

            config_ui = m.config_ui or {}
            filas = db.query(FactDinamica).filter(
                FactDinamica.tenant_id == current_user.tenant_id,
                FactDinamica.origen_datos == origen,
                FactDinamica.estado_validacion == "APROBADO",
            ).order_by(FactDinamica.fecha_registro.desc()).limit(150).all()

            raw_data = [f.datos for f in filas]
            if not raw_data:
                continue

            # Calcular KPIs reales
            kpis_mod = config_ui.get('kpis', [])
            kpis_calc = []
            for kpi in kpis_mod:
                col = kpi.get('columna', '')
                vals = []
                for row in raw_data:
                    try:
                        vals.append(float(row.get(col, '')))
                    except (ValueError, TypeError):
                        pass
                if not vals:
                    continue
                tipo = kpi.get('tipo', 'suma')
                if tipo == 'suma':       val = sum(vals)
                elif tipo == 'promedio': val = stats_lib.mean(vals)
                elif tipo == 'max':      val = max(vals)
                else:                    val = len(vals)
                kpis_calc.append(f"  · {kpi.get('nombre', col)}: {round(val, 2)} {kpi.get('unidad', '')}")

            nombre = ' '.join(w.capitalize() for w in origen.replace('_', ' ').split())
            ctx = f"""
--- MÓDULO: {nombre} ({len(raw_data)} registros) ---
Descripción: {config_ui.get('descripcion', '')}
KPIs reales:
{chr(10).join(kpis_calc) if kpis_calc else '  (sin KPIs calculados)'}
Conclusión IA previa: {config_ui.get('conclusion_ai', '')}
Recomendaciones: {'; '.join(config_ui.get('recomendaciones', [])[:3])}
"""
            dynamic_context_parts.append(ctx)

        dynamic_context = "\n".join(dynamic_context_parts) if dynamic_context_parts else ""

        # ── 2b. RETRIEVE — Parámetros de empresa (objetivos y límites) ────────
        from ..models import ParametrosEmpresa
        params_obj = db.query(ParametrosEmpresa).filter(
            ParametrosEmpresa.tenant_id == current_user.tenant_id
        ).first()
        params_context = ""
        if params_obj:
            cats = params_obj.parametros_categorias or {}

            def _v(cat_dict: dict, key: str, default):
                """Extract value from {valor: X, unidad: Y} or plain scalar."""
                entry = cat_dict.get(key, {})
                if isinstance(entry, dict):
                    return entry.get("valor", default)
                return entry if entry is not None else default

            prod  = cats.get("produccion", {})
            fin   = cats.get("financiero", {})
            rrhh_ = cats.get("rrhh", {})
            log   = cats.get("logistica", {})
            custom = cats.get("custom", {})

            lines_p = [
                f"  · OEE objetivo: {_v(prod, 'oee_objetivo', float(params_obj.objetivo_oee or 85))}%",
                f"  · Límite merma tolerable: {_v(prod, 'limite_merma', float(params_obj.limite_merma_tolerable or 5))}%",
                f"  · Margen rentabilidad objetivo: {_v(fin, 'margen_rentabilidad', float(params_obj.objetivo_margen_neto or 20))}%",
                f"  · ROI mínimo: {_v(fin, 'roi_minimo', 10)}%",
                f"  · Horas extra máx/mes: {_v(rrhh_, 'horas_extra_max', 50)} hs",
                f"  · Ausentismo máx: {_v(rrhh_, 'ausentismo_max', 5)}%",
                f"  · Stock seguridad: {_v(log, 'stock_seguridad', 7)} días",
            ]
            if custom and isinstance(custom, dict):
                for k, v in custom.items():
                    val = v.get("valor", v) if isinstance(v, dict) else v
                    lines_p.append(f"  · {k}: {val}")
            params_context = "\n═══ PARÁMETROS Y OBJETIVOS DE LA EMPRESA ═══\n" + "\n".join(lines_p) + "\n"


        # ── 3. AUGMENT — construir prompt grounded ───────────────────────────
        mes_label = MESES_ES.get(req.mes, str(req.mes))

        kpis_txt = "\n".join([
            f"- {v.get('nombre','')}: {v.get('valor','N/A')} {v.get('unidad','')} (estado: {v.get('estado','')})"
            for v in kpis.values() if isinstance(v, dict)
        ]) or "Sin datos de KPIs del sistema disponibles"

        alertas_txt = "\n".join([
            f"- [{a.get('severidad','').upper()}] {a.get('titulo','')}: {a.get('descripcion','')}"
            for a in alertas[:5]
        ]) or "Sin alertas activas"

        idioma_inst = "Respondé ÚNICAMENTE en español." if req.idioma == "es" else "Respond ONLY in English."
        nivel_inst = {
            "ejecutivo": "Sé conciso. Máximo 400 palabras. Solo lo esencial para la toma de decisiones.",
            "detallado": "Sé completo pero claro. Hasta 700 palabras.",
            "completo":  "Sé exhaustivo. Incluí todos los detalles disponibles. Hasta 1000 palabras.",
        }.get(req.nivel_detalle, "")

        prompt_template = PROMPTS_POR_TIPO.get(req.tipo, DEFAULT_PROMPT)
        prompt_estructura = prompt_template.replace("{mes}", mes_label).replace("{anio}", str(req.anio))

        modulos_section = ""
        if dynamic_context:
            modulos_section = f"""
═══ DATOS REALES DE MÓDULOS EMPRESARIALES ═══
(Extraídos directamente de los Excels subidos al sistema — NO son inventados)

{dynamic_context}

INSTRUCCIÓN: Integrá los datos de los módulos relevantes en tu análisis.
Mencioná los módulos por nombre y sus métricas reales.
"""

        full_prompt = f"""{idioma_inst} {nivel_inst}

INSTRUCCIÓN RAG: Construí el análisis ÚNICAMENTE con los datos reales proporcionados.
NO uses datos inventados. Si un KPI no está disponible, no lo menciones.
{params_context}
═══ KPIs DEL SISTEMA — {mes_label} {req.anio} ═══
{kpis_txt}

═══ ALERTAS ACTIVAS ═══
{alertas_txt}
{modulos_section}
{prompt_estructura}
"""

        # ── 4. GENERATE ───────────────────────────────────────────────────────
        from langchain_google_genai import ChatGoogleGenerativeAI
        llm = ChatGoogleGenerativeAI(
            model="gemini-2.0-flash",
            google_api_key=os.environ.get("GEMINI_API_KEY", os.environ.get("GOOGLE_API_KEY", "")),
            temperature=0.3,  # Más baja para menos alucinación
        )
        response = llm.invoke(full_prompt)
        content = response.content if hasattr(response, "content") else str(response)

        return {"content": content, "tipo": req.tipo, "mes": req.mes, "anio": req.anio,
                "modulos_usados": [m.origen_datos for m in metas] if dynamic_context else []}

    except Exception as e:
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Error al generar contenido IA: {str(e)}")




# ─────────────────────────────────────────────────────────────────────────────

# PPTX v2 — Hasta 16 slides dinámicas según datos disponibles
# ─────────────────────────────────────────────────────────────────────────────

class PPTXv2Request(BaseModel):
    tipo: str = "ejecutivo_mensual"
    mes: int
    anio: int
    empresa_nombre: Optional[str] = "BizLens Manufacturing"
    nivel_detalle: str = "ejecutivo"
    idioma: str = "es"
    incluir_graficos: bool = True
    incluir_recomendaciones: bool = True
    incluir_alertas: bool = True
    # Datos opcionales pre-calculados del frontend
    kpis_extendidos: Optional[Dict[str, Any]] = None
    diagnostico: Optional[str] = None
    alertas: Optional[List[Dict]] = None
    recomendaciones: Optional[List[Dict]] = None
    ai_content: Optional[str] = None  # Contenido ya generado por /generate-ai-content


def _slide_seccion(prs, titulo: str, subtitulo: str = "", color_rgb=(79, 70, 229)):
    """Slide separador de sección con fondo de color."""
    sl = prs.slides.add_slide(prs.slide_layouts[6])
    _bg(sl, *color_rgb)
    _add_rect(sl, 0, 3.0, 10, 0.06, RGBColor(255, 255, 255))
    _add_text(sl, titulo, 0.8, 2.0, 8.4, 1.2, size=36, bold=True, color=WHITE, align=PP_ALIGN.LEFT)
    if subtitulo:
        _add_text(sl, subtitulo, 0.8, 3.3, 8.4, 0.8, size=16, color=RGBColor(200, 200, 255), align=PP_ALIGN.LEFT)


def _slide_agenda(prs, secciones: list):
    """Slide de agenda/índice."""
    sl = prs.slides.add_slide(prs.slide_layouts[6])
    _bg(sl, 10, 14, 40)
    _add_rect(sl, 0, 0, 0.3, 7.5, INDIGO)
    _add_text(sl, "AGENDA", 0.6, 0.3, 9, 0.5, size=11, bold=True, color=INDIGO_LIGHT)
    _add_text(sl, "Contenido del Informe", 0.6, 0.8, 9, 0.7, size=24, bold=True, color=WHITE)

    for i, sec in enumerate(secciones):
        top = 1.8 + i * 0.6
        _add_rect(sl, 0.6, top, 0.04, 0.35, INDIGO_LIGHT)
        _add_text(sl, f"{i+1:02d}", 0.8, top, 0.5, 0.4, size=11, bold=True, color=INDIGO_LIGHT)
        _add_text(sl, sec, 1.4, top, 8, 0.4, size=13, color=WHITE)


def _slide_estado_general(prs, kpis_dict: dict, mes: int, anio: int, empresa: str):
    """Slide de estado general con semáforo de KPIs y resumen de estados."""
    sl = prs.slides.add_slide(prs.slide_layouts[6])
    _bg(sl, 10, 14, 40)
    _add_rect(sl, 0, 0, 10, 0.06, INDIGO)
    _add_text(sl, f"ESTADO GENERAL — {MESES.get(mes, mes)} {anio}", 0.5, 0.15, 9, 0.4, size=9, bold=True, color=INDIGO_LIGHT)
    _add_text(sl, "Panel de Indicadores Clave", 0.5, 0.55, 9, 0.6, size=22, bold=True, color=WHITE)

    disponibles = [(k, v) for k, v in kpis_dict.items() if isinstance(v, dict) and v.get("disponible")]
    if not disponibles:
        _add_text(sl, "Sin datos de KPIs disponibles para este período", 0.5, 2.5, 9, 0.8, size=14, color=GRAY, align=PP_ALIGN.CENTER)
        return

    # Conteo por estado
    n_verde = sum(1 for _, v in disponibles if v.get("estado") == "bueno")
    n_amarillo = sum(1 for _, v in disponibles if v.get("estado") == "advertencia")
    n_rojo = sum(1 for _, v in disponibles if v.get("estado") == "critico")
    n_total = len(disponibles)
    n_ok = n_verde

    # Barra de resumen de estados
    _add_rect(sl, 0.5, 1.25, 9, 0.28, RGBColor(15, 23, 60))
    resumen_txt = (
        f"✔ {n_verde} en objetivo   ⚠ {n_amarillo} con advertencia   ✖ {n_rojo} críticos   "
        f"— {n_ok} de {n_total} indicadores dentro del objetivo"
    )
    _add_text(sl, resumen_txt, 0.6, 1.28, 9, 0.25, size=8, bold=True, color=GRAY)

    # Mostrar hasta 10 KPIs en grilla 5x2 (más compactas para dejar espacio al texto)
    cols = 5
    col_w, row_h = 1.88, 1.2
    for i, (key, kpi) in enumerate(disponibles[:10]):
        col = i % cols
        row = i // cols
        lft = 0.15 + col * col_w
        top = 1.65 + row * row_h
        val = kpi.get("valor")
        unit = kpi.get("unidad", "")
        estado = kpi.get("estado", "sin_datos")
        nombre = kpi.get("nombre", key)
        _kpi_card(sl, nombre[:24], val if val is not None else "—", unit, estado, lft, top)

    # Línea de insight de estado general
    if n_rojo > 0:
        insight = f"Atención: {n_rojo} indicador(es) en estado crítico requieren acción inmediata del equipo directivo."
        ic = RED
    elif n_amarillo > 0:
        insight = f"{n_amarillo} indicador(es) en zona de advertencia. Se recomienda monitoreo proactivo."
        ic = YELLOW
    else:
        insight = "Todos los indicadores monitoreados se encuentran dentro de los objetivos del período."
        ic = GREEN
    _add_rect(sl, 0.5, 7.05, 9, 0.3, RGBColor(10, 14, 40))
    _add_text(sl, f"▸  {insight}", 0.6, 7.08, 9, 0.25, size=8, italic=True, color=ic)


def _clean_markdown(text: str) -> str:
    """Elimina símbolos markdown del texto para uso en presentaciones."""
    import re
    # Quitar encabezados ## / ###
    text = re.sub(r'^#{1,6}\s*', '', text, flags=re.MULTILINE)
    # Quitar negritas **texto** o __texto__
    text = re.sub(r'\*\*(.+?)\*\*', r'\1', text)
    text = re.sub(r'__(.+?)__', r'\1', text)
    # Quitar cursivas *texto* o _texto_
    text = re.sub(r'\*(.+?)\*', r'\1', text)
    text = re.sub(r'_(.+?)_', r'\1', text)
    # Quitar guiones de listas al inicio de línea
    text = re.sub(r'^[\-\*]\s+', '• ', text, flags=re.MULTILINE)
    # Colapsar líneas en blanco múltiples
    text = re.sub(r'\n{3,}', '\n\n', text)
    return text.strip()


def _slide_resumen_ejecutivo_ia(prs, ai_content: str, mes: int, anio: int):
    """Slide con el resumen ejecutivo generado por IA — texto completo limpio."""
    sl = prs.slides.add_slide(prs.slide_layouts[6])
    _bg(sl, 10, 14, 40)
    _add_rect(sl, 0, 0, 10, 0.55, RGBColor(6, 40, 60))
    _add_text(sl, f"ANÁLISIS EJECUTIVO IA  —  {MESES.get(mes, mes)} {anio}",
              0.5, 0.08, 9, 0.38, size=9, bold=True, color=CYAN)
    _add_text(sl, "Diagnóstico Integral y Recomendaciones Estratégicas",
              0.5, 0.46, 9, 0.5, size=18, bold=True, color=WHITE)

    raw = ai_content or "No se pudo generar el análisis automático para este período."
    clean = _clean_markdown(raw)

    # Dividir en bloques por sección (párrafos separados por \n\n)
    paragraphs = [p.strip() for p in clean.split("\n\n") if p.strip()]

    # Columna izquierda: hasta 3 párrafos
    left_text = "\n\n".join(paragraphs[:3])[:900]
    # Columna derecha: resto de párrafos
    right_text = "\n\n".join(paragraphs[3:6])[:900] if len(paragraphs) > 3 else ""

    _add_rect(sl, 0.3, 1.1, 4.5, 5.85, RGBColor(12, 20, 50))
    _add_text(sl, left_text, 0.45, 1.18, 4.2, 5.7, size=9.5, color=RGBColor(203, 213, 225))

    if right_text:
        _add_rect(sl, 5.1, 1.1, 4.6, 5.85, RGBColor(12, 20, 50))
        _add_text(sl, right_text, 5.25, 1.18, 4.3, 5.7, size=9.5, color=RGBColor(203, 213, 225))
    else:
        _add_text(sl, "Informe generado automáticamente por BizLens AI con datos reales del período.",
                  5.1, 6.5, 4.6, 0.5, size=8, italic=True, color=GRAY)


def _slide_produccion_v2(prs, kpis_dict: dict):
    """Slide de producción con análisis narrativo y KPI cards compactas."""
    cats = ["produccion", "mantenimiento"]
    prod_kpis = [(k, v) for k, v in kpis_dict.items()
                 if isinstance(v, dict) and v.get("disponible") and v.get("categoria") in cats]
    if not prod_kpis:
        return False

    sl = prs.slides.add_slide(prs.slide_layouts[6])
    _bg(sl, 10, 14, 40)
    _add_rect(sl, 0, 0, 10, 0.55, RGBColor(10, 40, 20))
    _add_text(sl, "PRODUCCIÓN Y OPERACIONES", 0.5, 0.08, 9, 0.38, size=9, bold=True, color=GREEN)
    _add_text(sl, "Eficiencia, OEE y Productividad", 0.5, 0.46, 9, 0.5, size=18, bold=True, color=WHITE)

    # KPI cards (compactas, 5 en fila)
    for i, (key, kpi) in enumerate(prod_kpis[:5]):
        lx = 0.2 + i * 1.94
        _kpi_card(sl, kpi.get("nombre", key)[:22], kpi.get("valor", "—"), kpi.get("unidad", ""),
                  kpi.get("estado", ""), lx, 1.1)

    # Párrafo analítico dinámico
    oee_kpi = next(((k, v) for k, v in prod_kpis if "oee" in k.lower()), None)
    prod_kpi = next(((k, v) for k, v in prod_kpis if "produccion" in k.lower() or "volumen" in k.lower()), None)
    efic_kpi = next(((k, v) for k, v in prod_kpis if "eficiencia" in k.lower()), None)
    mer_kpi  = next(((k, v) for k, v in prod_kpis if "merma" in k.lower() or "scrap" in k.lower()), None)

    frases = []
    if oee_kpi:
        v = oee_kpi[1]; val = v.get("valor", 0); obj = v.get("objetivo", 85); est = v.get("estado", "")
        brecha = f"{abs(float(val) - float(obj)):.1f}" if val is not None else "—"
        frases.append(
            f"El OEE alcanzó {val}{v.get('unidad','%')}, "
            + (f"superando el objetivo de {obj}% en {brecha} puntos porcentuales." if est == "bueno" else
               f"por {'debajo' if float(val) < float(obj) else 'encima'} del objetivo de {obj}% en {brecha} pp.")
        )
    if prod_kpi:
        v = prod_kpi[1]; val = v.get("valor", 0); est = v.get("estado", "")
        frases.append(
            f"El volumen de producción registró {val} {v.get('unidad','')}, "
            + ("dentro de los parámetros planificados." if est == "bueno" else
               "con desvíos respecto al plan que requieren revisión operativa.")
        )
    if efic_kpi:
        v = efic_kpi[1]; val = v.get("valor", 0)
        frases.append(f"La eficiencia operativa se posicionó en {val}{v.get('unidad','%')}.")
    if mer_kpi:
        v = mer_kpi[1]; val = v.get("valor", 0); est = v.get("estado", "")
        frases.append(
            f"Las mermas representaron {val}{v.get('unidad','%')} de la producción, "
            + ("dentro del rango aceptable." if est == "bueno" else "superando el umbral objetivo — revisar proceso.")
        )
    if not frases:
        for k, v in prod_kpis[:2]:
            frases.append(f"{v.get('nombre', k)}: {v.get('valor', '—')} {v.get('unidad', '')} (estado: {v.get('estado', 'N/D')}).")

    analisis_txt = " ".join(frases)
    _add_rect(sl, 0.3, 2.5, 9.4, 1.55, RGBColor(12, 22, 12))
    _add_text(sl, "▸ Análisis del período:", 0.45, 2.55, 9, 0.3, size=8, bold=True, color=GREEN)
    _add_text(sl, analisis_txt, 0.45, 2.85, 9.1, 1.15, size=9.5, color=RGBColor(200, 230, 200))

    # Gráfico de barras
    names = [v.get("nombre", k)[:12] for k, v in prod_kpis[:5] if isinstance(v.get("valor"), (int, float))]
    vals  = [float(v.get("valor", 0)) for k, v in prod_kpis[:5] if isinstance(v.get("valor"), (int, float))]
    if names and vals:
        try:
            buf = _make_bar_chart(names, vals, "Indicadores de Producción", color="#22C55E", figsize=(7, 2.5))
            _img_to_slide(sl, buf, 0.5, 4.2, 9.0)
        except Exception:
            pass

    # KPIs con estado crítico → insight de cierre
    criticos = [v.get("nombre", k) for k, v in prod_kpis if v.get("estado") == "critico"]
    if criticos:
        pie_txt = f"⚠  Indicadores críticos: {', '.join(criticos[:3])}. Se requiere atención prioritaria."
        pie_col = RED
    else:
        pie_txt = "✔  Todos los KPIs de producción están dentro de los rangos objetivo del período."
        pie_col = GREEN
    _add_rect(sl, 0.3, 7.05, 9.4, 0.3, RGBColor(10, 14, 40))
    _add_text(sl, pie_txt, 0.5, 7.08, 9, 0.25, size=8, italic=True, color=pie_col)
    return True


def _slide_finanzas_v2(prs, kpis_dict: dict):
    """Slide de finanzas con párrafo analítico y estructura narrativa."""
    fin_kpis = [(k, v) for k, v in kpis_dict.items()
                if isinstance(v, dict) and v.get("disponible") and v.get("categoria") == "finanzas"]
    if not fin_kpis:
        return False

    sl = prs.slides.add_slide(prs.slide_layouts[6])
    _bg(sl, 10, 14, 40)
    _add_rect(sl, 0, 0, 10, 0.55, RGBColor(5, 30, 50))
    _add_text(sl, "FINANZAS Y RENTABILIDAD", 0.5, 0.08, 9, 0.38, size=9, bold=True, color=CYAN)
    _add_text(sl, "Márgenes, Ingresos y Punto de Equilibrio", 0.5, 0.46, 9, 0.5, size=18, bold=True, color=WHITE)

    # KPI cards compactas en fila
    for i, (key, kpi) in enumerate(fin_kpis[:5]):
        lx = 0.2 + i * 1.94
        _kpi_card(sl, kpi.get("nombre", key)[:22], kpi.get("valor", "—"), kpi.get("unidad", ""),
                  kpi.get("estado", ""), lx, 1.1)

    # Párrafo analítico dinámico
    {k: v for k, v in fin_kpis}
    ing_kpi    = next(((k, v) for k, v in fin_kpis if "ingreso" in k.lower()), None)
    margen_kpi = next(((k, v) for k, v in fin_kpis if "margen" in k.lower()), None)
    costo_kpi  = next(((k, v) for k, v in fin_kpis if "costo" in k.lower() and "unidad" not in k.lower()), None)
    pe_kpi     = next(((k, v) for k, v in fin_kpis if "equilibrio" in k.lower() or "breakeven" in k.lower()), None)

    frases = []
    if ing_kpi:
        v = ing_kpi[1]
        frases.append(f"Los ingresos totales del período ascendieron a {v.get('valor','—')} {v.get('unidad','')}, "
                      + ("superando las expectativas del plan." if v.get("estado") == "bueno" else
                         "por debajo del objetivo planificado — se recomienda revisar la estrategia comercial."))
    if margen_kpi:
        v = margen_kpi[1]; val = v.get("valor", 0); obj = v.get("objetivo", 20)
        frases.append(f"El margen bruto se ubicó en {val}{v.get('unidad','%')} vs. objetivo de {obj}%, "
                      + ("evidenciando una rentabilidad saludable." if v.get("estado") == "bueno" else
                         "lo que señala presión sobre los márgenes operativos."))
    if costo_kpi:
        v = costo_kpi[1]
        frases.append(f"Los costos totales registraron {v.get('valor','—')} {v.get('unidad','')}.")
    if pe_kpi:
        v = pe_kpi[1]
        frases.append(f"El punto de equilibrio se sitúa en {v.get('valor','—')} {v.get('unidad','')}, "
                      "factor clave para la planificación del próximo período.")
    if not frases:
        for k, v in fin_kpis[:2]:
            frases.append(f"{v.get('nombre', k)}: {v.get('valor', '—')} {v.get('unidad', '')} ({v.get('estado','N/D')}).")

    analisis_txt = " ".join(frases)
    _add_rect(sl, 0.3, 2.5, 9.4, 1.55, RGBColor(8, 20, 35))
    _add_text(sl, "▸ Análisis financiero:", 0.45, 2.55, 9, 0.3, size=8, bold=True, color=CYAN)
    _add_text(sl, analisis_txt, 0.45, 2.85, 9.1, 1.15, size=9.5, color=RGBColor(200, 220, 240))

    # Gráfico lado izquierdo
    names_n = [v.get("nombre", k)[:12] for k, v in fin_kpis[:5] if isinstance(v.get("valor"), (int, float))]
    vals_n  = [abs(float(v.get("valor", 0))) for k, v in fin_kpis[:5] if isinstance(v.get("valor"), (int, float))]
    if len(names_n) >= 2 and sum(vals_n) > 0:
        try:
            buf = _make_pie_chart(names_n, vals_n, "Distribución Financiera", figsize=(4.5, 2.5))
            _img_to_slide(sl, buf, 0.3, 4.2, 4.5)
        except Exception:
            pass

    # Tabla derecha: lista de KPIs con estado
    _add_rect(sl, 5.1, 4.2, 4.6, 3.0, RGBColor(12, 20, 45))
    _add_text(sl, "Detalle de Indicadores", 5.2, 4.25, 4.4, 0.3, size=8, bold=True, color=CYAN)
    for i, (k, v) in enumerate(fin_kpis[:6]):
        est = v.get("estado", "")
        ec = GREEN if est == "bueno" else (YELLOW if est == "advertencia" else RED)
        row_txt = f"{v.get('nombre', k)[:22]}:  {v.get('valor', '—')} {v.get('unidad', '')}"
        _add_text(sl, row_txt, 5.2, 4.6 + i * 0.38, 4.3, 0.35, size=8.5, color=ec)

    # Pie de slide
    criticos_f = [v.get("nombre", k) for k, v in fin_kpis if v.get("estado") == "critico"]
    if criticos_f:
        pie_txt = f"⚠  Alerta financiera: {', '.join(criticos_f[:2])}. Requiere revisión ejecutiva urgente."
        pie_col = RED
    elif margen_kpi and margen_kpi[1].get("estado") == "bueno":
        pie_txt = "✔  Situación financiera favorable. Los márgenes se mantienen por encima del umbral objetivo."
        pie_col = GREEN
    else:
        pie_txt = "▸  Monitorear evolución de márgenes y costos en el próximo período."
        pie_col = YELLOW
    _add_rect(sl, 0.3, 7.05, 9.4, 0.3, RGBColor(10, 14, 40))
    _add_text(sl, pie_txt, 0.5, 7.08, 9, 0.25, size=8, italic=True, color=pie_col)
    return True


def _slide_costos_v2(prs, kpis_dict: dict):
    """Slide de estructura de costos con análisis narrativo."""
    cost_kpis = [(k, v) for k, v in kpis_dict.items()
                 if isinstance(v, dict) and v.get("disponible") and "costo" in k.lower()]
    if not cost_kpis:
        return False

    sl = prs.slides.add_slide(prs.slide_layouts[6])
    _bg(sl, 10, 14, 40)
    _add_rect(sl, 0, 0, 10, 0.55, RGBColor(40, 30, 5))
    _add_text(sl, "ESTRUCTURA DE COSTOS", 0.5, 0.08, 9, 0.38, size=9, bold=True, color=YELLOW)
    _add_text(sl, "Desglose por Componente y Eficiencia de Costos", 0.5, 0.46, 9, 0.5, size=18, bold=True, color=WHITE)

    # KPI cards en fila
    for i, (key, kpi) in enumerate(cost_kpis[:5]):
        lx = 0.2 + i * 1.94
        _kpi_card(sl, kpi.get("nombre", key)[:22], kpi.get("valor", "—"), kpi.get("unidad", ""),
                  kpi.get("estado", ""), lx, 1.1)

    # Párrafo analítico dinámico
    cpu_kpi   = next(((k, v) for k, v in cost_kpis if "unidad" in k.lower()), None)
    ctot_kpi  = next(((k, v) for k, v in cost_kpis if "total" in k.lower()), None)
    cen_kpi   = next(((k, v) for k, v in cost_kpis if "energia" in k.lower() or "energía" in k.lower()), None)
    cmo_kpi   = next(((k, v) for k, v in cost_kpis if "laboral" in k.lower() or "mano" in k.lower()), None)

    frases = []
    if cpu_kpi:
        v = cpu_kpi[1]
        frases.append(f"El costo por unidad producida se ubicó en {v.get('valor','—')} {v.get('unidad','')}, "
                      + ("dentro del rango competitivo." if v.get("estado") == "bueno" else
                         "por encima del umbral objetivo — impactando la rentabilidad por producto."))
    if ctot_kpi:
        v = ctot_kpi[1]
        frases.append(f"Los costos totales del período sumaron {v.get('valor','—')} {v.get('unidad','')}.")
    if cen_kpi:
        v = cen_kpi[1]
        frases.append(f"El costo energético representó {v.get('valor','—')} {v.get('unidad','')}, "
                      + ("factor con oportunidad de optimización." if v.get("estado") != "bueno" else "dentro del presupuesto."))
    if cmo_kpi:
        v = cmo_kpi[1]
        frases.append(f"El costo de mano de obra se posicionó en {v.get('valor','—')} {v.get('unidad','')}.")
    if not frases:
        for k, v in cost_kpis[:2]:
            frases.append(f"{v.get('nombre', k)}: {v.get('valor', '—')} {v.get('unidad', '')} ({v.get('estado','N/D')}).")

    analisis_txt = " ".join(frases)
    _add_rect(sl, 0.3, 2.5, 9.4, 1.55, RGBColor(28, 20, 5))
    _add_text(sl, "▸ Análisis de costos:", 0.45, 2.55, 9, 0.3, size=8, bold=True, color=YELLOW)
    _add_text(sl, analisis_txt, 0.45, 2.85, 9.1, 1.15, size=9.5, color=RGBColor(245, 235, 190))

    # Gráfico de barras de costos
    names_c = [v.get("nombre", k)[:14] for k, v in cost_kpis[:5] if isinstance(v.get("valor"), (int, float))]
    vals_c  = [abs(float(v.get("valor", 0))) for k, v in cost_kpis[:5] if isinstance(v.get("valor"), (int, float))]
    if names_c and vals_c:
        try:
            buf = _make_bar_chart(names_c, vals_c, "Estructura de Costos", color="#EAB308", figsize=(7, 2.5))
            _img_to_slide(sl, buf, 0.5, 4.2, 9.0)
        except Exception:
            pass

    # Pie de slide
    criticos_c = [v.get("nombre", k) for k, v in cost_kpis if v.get("estado") == "critico"]
    pie_txt = (f"⚠  Costos críticos: {', '.join(criticos_c[:2])}. Revisar eficiencia de recursos."
               if criticos_c else "✔  Estructura de costos bajo control en el período analizado.")
    pie_col = RED if criticos_c else GREEN
    _add_rect(sl, 0.3, 7.05, 9.4, 0.3, RGBColor(10, 14, 40))
    _add_text(sl, pie_txt, 0.5, 7.08, 9, 0.25, size=8, italic=True, color=pie_col)
    return True


def _slide_rrhh_v2(prs, kpis_dict: dict):
    """Slide de RRHH con párrafo analítico."""
    PINK = RGBColor(236, 72, 153)
    rrhh_kpis = [(k, v) for k, v in kpis_dict.items()
                 if isinstance(v, dict) and v.get("disponible") and v.get("categoria") == "rrhh"]
    if not rrhh_kpis:
        return False

    sl = prs.slides.add_slide(prs.slide_layouts[6])
    _bg(sl, 10, 14, 40)
    _add_rect(sl, 0, 0, 10, 0.55, RGBColor(40, 10, 30))
    _add_text(sl, "RECURSOS HUMANOS", 0.5, 0.08, 9, 0.38, size=9, bold=True, color=PINK)
    _add_text(sl, "Productividad, Ausentismo y Costo Laboral", 0.5, 0.46, 9, 0.5, size=18, bold=True, color=WHITE)

    # KPI cards compactas
    for i, (key, kpi) in enumerate(rrhh_kpis[:5]):
        lx = 0.2 + i * 1.94
        _kpi_card(sl, kpi.get("nombre", key)[:22], kpi.get("valor", "—"), kpi.get("unidad", ""),
                  kpi.get("estado", ""), lx, 1.1)

    # Párrafo analítico
    prod_kpi = next(((k, v) for k, v in rrhh_kpis if "productividad" in k.lower()), None)
    aus_kpi  = next(((k, v) for k, v in rrhh_kpis if "ausentismo" in k.lower()), None)
    dot_kpi  = next(((k, v) for k, v in rrhh_kpis if "empleado" in k.lower() or "dotacion" in k.lower()), None)
    cla_kpi  = next(((k, v) for k, v in rrhh_kpis if "costo" in k.lower() and "laboral" in k.lower()), None)

    frases = []
    if prod_kpi:
        v = prod_kpi[1]
        frases.append(f"La productividad por empleado alcanzó {v.get('valor','—')} {v.get('unidad','')}, "
                      + ("superando el benchmark del sector." if v.get("estado") == "bueno" else
                         "por debajo del objetivo — se recomienda revisar cargas de trabajo y capacitación."))
    if aus_kpi:
        v = aus_kpi[1]; val = v.get("valor", 0); obj = v.get("objetivo", 3)
        frases.append(f"El ausentismo registró {val}{v.get('unidad','%')}, "
                      + (f"dentro del umbral aceptable de {obj}%." if v.get("estado") == "bueno" else
                         f"superando el umbral de {obj}% — impactando la disponibilidad operativa."))
    if dot_kpi:
        v = dot_kpi[1]
        frases.append(f"La dotación activa comprende {v.get('valor','—')} {v.get('unidad','')}.")
    if cla_kpi:
        v = cla_kpi[1]
        frases.append(f"El costo laboral total ascendió a {v.get('valor','—')} {v.get('unidad','')}.")
    if not frases:
        for k, v in rrhh_kpis[:2]:
            frases.append(f"{v.get('nombre', k)}: {v.get('valor', '—')} {v.get('unidad', '')} ({v.get('estado','N/D')}).")

    analisis_txt = " ".join(frases)
    _add_rect(sl, 0.3, 2.5, 9.4, 1.55, RGBColor(30, 10, 22))
    _add_text(sl, "▸ Análisis de Recursos Humanos:", 0.45, 2.55, 9, 0.3, size=8, bold=True, color=PINK)
    _add_text(sl, analisis_txt, 0.45, 2.85, 9.1, 1.15, size=9.5, color=RGBColor(255, 210, 235))

    # Detalle de KPIs
    _add_rect(sl, 0.3, 4.2, 9.4, 2.7, RGBColor(20, 10, 18))
    _add_text(sl, "Detalle completo de indicadores de capital humano:", 0.5, 4.25, 9, 0.3, size=8, bold=True, color=PINK)
    for i, (k, v) in enumerate(rrhh_kpis):
        est = v.get("estado", "")
        ec = GREEN if est == "bueno" else (YELLOW if est == "advertencia" else RED)
        row_txt = f"{v.get('nombre', k)[:30]}:  {v.get('valor', '—')} {v.get('unidad', '')}"
        _add_text(sl, row_txt, 0.55, 4.6 + i * 0.38, 9, 0.35, size=8.5, color=ec)
        if 4.6 + i * 0.38 > 6.7:
            break

    # Pie de slide
    criticos_r = [v.get("nombre", k) for k, v in rrhh_kpis if v.get("estado") == "critico"]
    pie_txt = (f"⚠  Atención en: {', '.join(criticos_r[:2])}. Evaluar plan de acción de RRHH."
               if criticos_r else "✔  Capital humano con desempeño dentro de los parámetros establecidos.")
    pie_col = RED if criticos_r else GREEN
    _add_rect(sl, 0.3, 7.05, 9.4, 0.3, RGBColor(10, 14, 40))
    _add_text(sl, pie_txt, 0.5, 7.08, 9, 0.25, size=8, italic=True, color=pie_col)
    return True


def _slide_energia_v2(prs, kpis_dict: dict):
    """Slide de energía con análisis narrativo y gráfico."""
    TEAL = RGBColor(6, 182, 212)
    en_kpis = [(k, v) for k, v in kpis_dict.items()
               if isinstance(v, dict) and v.get("disponible") and v.get("categoria") == "energia"]
    if not en_kpis:
        return False

    sl = prs.slides.add_slide(prs.slide_layouts[6])
    _bg(sl, 10, 14, 40)
    _add_rect(sl, 0, 0, 10, 0.55, RGBColor(5, 30, 40))
    _add_text(sl, "ENERGÍA Y SUSTENTABILIDAD", 0.5, 0.08, 9, 0.38, size=9, bold=True, color=TEAL)
    _add_text(sl, "Consumo, Costo Energético y Eficiencia", 0.5, 0.46, 9, 0.5, size=18, bold=True, color=WHITE)

    # KPI cards compactas
    for i, (key, kpi) in enumerate(en_kpis[:5]):
        lx = 0.2 + i * 1.94
        _kpi_card(sl, kpi.get("nombre", key)[:22], kpi.get("valor", "—"), kpi.get("unidad", ""),
                  kpi.get("estado", ""), lx, 1.1)

    # Párrafo analítico
    cons_kpi   = next(((k, v) for k, v in en_kpis if "consumo" in k.lower()), None)
    cen_kpi    = next(((k, v) for k, v in en_kpis if "costo" in k.lower()), None)
    intens_kpi = next(((k, v) for k, v in en_kpis if "intensidad" in k.lower() or "kwh" in k.lower()), None)

    frases = []
    if cons_kpi:
        v = cons_kpi[1]
        frases.append(f"El consumo energético total del período fue de {v.get('valor','—')} {v.get('unidad','')}, "
                      + ("dentro del presupuesto energético." if v.get("estado") == "bueno" else
                         "excediendo el umbral presupuestado — se recomienda auditoría de eficiencia energética."))
    if cen_kpi:
        v = cen_kpi[1]
        frases.append(f"El costo energético representó {v.get('valor','—')} {v.get('unidad','')}.")
    if intens_kpi:
        v = intens_kpi[1]
        frases.append(f"La intensidad energética por unidad producida fue de {v.get('valor','—')} {v.get('unidad','')}, "
                      + ("mostrando eficiencia competitiva." if v.get("estado") == "bueno" else
                         "señalando oportunidades de optimización en el proceso productivo."))
    if not frases:
        for k, v in en_kpis[:2]:
            frases.append(f"{v.get('nombre', k)}: {v.get('valor', '—')} {v.get('unidad', '')} ({v.get('estado','N/D')}).")

    analisis_txt = " ".join(frases)
    _add_rect(sl, 0.3, 2.5, 9.4, 1.55, RGBColor(5, 22, 30))
    _add_text(sl, "▸ Análisis energético:", 0.45, 2.55, 9, 0.3, size=8, bold=True, color=TEAL)
    _add_text(sl, analisis_txt, 0.45, 2.85, 9.1, 1.15, size=9.5, color=RGBColor(190, 240, 245))

    # Gráfico de barras de energía
    names_e = [v.get("nombre", k)[:14] for k, v in en_kpis if isinstance(v.get("valor"), (int, float))]
    vals_e  = [abs(float(v.get("valor", 0))) for k, v in en_kpis if isinstance(v.get("valor"), (int, float))]
    if names_e and vals_e:
        try:
            buf = _make_bar_chart(names_e, vals_e, "Indicadores Energéticos", color="#06B6D4", figsize=(7, 2.5))
            _img_to_slide(sl, buf, 0.5, 4.2, 9.0)
        except Exception:
            pass

    # Pie de slide
    criticos_e = [v.get("nombre", k) for k, v in en_kpis if v.get("estado") == "critico"]
    pie_txt = (f"⚠  Consumo fuera de rango: {', '.join(criticos_e[:2])}. Auditar equipos de mayor consumo."
               if criticos_e else "✔  Desempeño energético dentro del presupuesto. Continuar monitoreo mensual.")
    pie_col = RED if criticos_e else GREEN
    _add_rect(sl, 0.3, 7.05, 9.4, 0.3, RGBColor(10, 14, 40))
    _add_text(sl, pie_txt, 0.5, 7.08, 9, 0.25, size=8, italic=True, color=pie_col)
    return True


def _slide_inventario_v2(prs, kpis_dict: dict):
    """Slide de inventario con análisis narrativo."""
    SLATE = RGBColor(148, 163, 184)
    inv_kpis = [(k, v) for k, v in kpis_dict.items()
                if isinstance(v, dict) and v.get("disponible") and v.get("categoria") == "inventario"]
    if not inv_kpis:
        return False

    sl = prs.slides.add_slide(prs.slide_layouts[6])
    _bg(sl, 10, 14, 40)
    _add_rect(sl, 0, 0, 10, 0.55, RGBColor(20, 25, 35))
    _add_text(sl, "INVENTARIO Y LOGÍSTICA", 0.5, 0.08, 9, 0.38, size=9, bold=True, color=SLATE)
    _add_text(sl, "Rotación, Días de Stock y Cobertura", 0.5, 0.46, 9, 0.5, size=18, bold=True, color=WHITE)

    # KPI cards compactas
    for i, (key, kpi) in enumerate(inv_kpis[:5]):
        lx = 0.2 + i * 1.94
        _kpi_card(sl, kpi.get("nombre", key)[:22], kpi.get("valor", "—"), kpi.get("unidad", ""),
                  kpi.get("estado", ""), lx, 1.1)

    # Párrafo analítico
    rot_kpi  = next(((k, v) for k, v in inv_kpis if "rotacion" in k.lower() or "rotación" in k.lower()), None)
    dias_kpi = next(((k, v) for k, v in inv_kpis if "dias" in k.lower() or "días" in k.lower()), None)
    cob_kpi  = next(((k, v) for k, v in inv_kpis if "cobertura" in k.lower()), None)

    frases = []
    if rot_kpi:
        v = rot_kpi[1]
        frases.append(f"La rotación de inventario alcanzó {v.get('valor','—')} {v.get('unidad','')}, "
                      + ("indicando una gestión eficiente del stock." if v.get("estado") == "bueno" else
                         "por debajo del objetivo — revisar política de reposición y niveles de stock mínimo."))
    if dias_kpi:
        v = dias_kpi[1]
        frases.append(f"Los días de stock disponibles son {v.get('valor','—')} {v.get('unidad','')}, "
                      + ("asegurando continuidad operativa." if v.get("estado") == "bueno" else
                         "generando riesgo de discontinuidad — se recomienda revisar el plan de compras."))
    if cob_kpi:
        v = cob_kpi[1]
        frases.append(f"La cobertura de inventario se posiciona en {v.get('valor','—')} {v.get('unidad','')}.")
    if not frases:
        for k, v in inv_kpis[:2]:
            frases.append(f"{v.get('nombre', k)}: {v.get('valor', '—')} {v.get('unidad', '')} ({v.get('estado','N/D')}).")

    analisis_txt = " ".join(frases)
    _add_rect(sl, 0.3, 2.5, 9.4, 1.55, RGBColor(15, 20, 30))
    _add_text(sl, "▸ Análisis de inventario:", 0.45, 2.55, 9, 0.3, size=8, bold=True, color=SLATE)
    _add_text(sl, analisis_txt, 0.45, 2.85, 9.1, 1.15, size=9.5, color=RGBColor(210, 220, 235))

    # Detalle de todos los KPIs de inventario
    _add_rect(sl, 0.3, 4.2, 9.4, 2.7, RGBColor(12, 17, 28))
    _add_text(sl, "Indicadores completos de inventario y cadena de suministro:", 0.5, 4.25, 9, 0.3, size=8, bold=True, color=SLATE)
    for i, (k, v) in enumerate(inv_kpis):
        est = v.get("estado", "")
        ec = GREEN if est == "bueno" else (YELLOW if est == "advertencia" else RED)
        row_txt = f"{v.get('nombre', k)[:30]}:  {v.get('valor', '—')} {v.get('unidad', '')}"
        _add_text(sl, row_txt, 0.55, 4.6 + i * 0.38, 9, 0.35, size=8.5, color=ec)
        if 4.6 + i * 0.38 > 6.7:
            break

    # Pie de slide
    criticos_i = [v.get("nombre", k) for k, v in inv_kpis if v.get("estado") == "critico"]
    pie_txt = (f"⚠  Riesgo de stock: {', '.join(criticos_i[:2])}. Activar protocolo de reabastecimiento."
               if criticos_i else "✔  Niveles de inventario estables. Rotación dentro del rango objetivo.")
    pie_col = RED if criticos_i else GREEN
    _add_rect(sl, 0.3, 7.05, 9.4, 0.3, RGBColor(10, 14, 40))
    _add_text(sl, pie_txt, 0.5, 7.08, 9, 0.25, size=8, italic=True, color=pie_col)
    return True


def _slide_alertas_v2(prs, alertas: list):
    """Slide de alertas con contexto analítico y priorización."""
    sl = prs.slides.add_slide(prs.slide_layouts[6])
    _bg(sl, 10, 14, 40)
    _add_rect(sl, 0, 0, 10, 0.55, RGBColor(50, 8, 8))
    _add_text(sl, "ALERTAS Y RIESGOS", 0.5, 0.08, 9, 0.38, size=9, bold=True, color=RED)
    _add_text(sl, "Indicadores que Requieren Atención Directiva", 0.5, 0.46, 9, 0.5, size=18, bold=True, color=WHITE)

    if not alertas:
        _add_rect(sl, 0.5, 1.5, 9, 2.2, RGBColor(10, 35, 15))
        _add_text(sl, "✔  Sin alertas críticas en este período",
                  0.5, 2.1, 9, 0.6, size=18, bold=True, color=GREEN, align=PP_ALIGN.CENTER)
        _add_text(sl, "Todos los indicadores monitoreados se encuentran dentro de los rangos objetivo.",
                  0.5, 2.75, 9, 0.5, size=11, color=GRAY, align=PP_ALIGN.CENTER)
        _add_text(sl, "Se recomienda mantener el monitoreo continuo y revisar KPIs en el próximo cierre mensual.",
                  0.5, 3.3, 9, 0.5, size=10, italic=True, color=GRAY, align=PP_ALIGN.CENTER)
        return

    # Resumen estadístico de alertas
    n_crit = sum(1 for a in alertas if a.get("severidad") == "critico")
    n_adv  = sum(1 for a in alertas if a.get("severidad") == "advertencia")
    n_inf  = sum(1 for a in alertas if a.get("severidad") == "info")
    resumen_a = f"Total: {len(alertas)} alertas detectadas  ·  Críticas: {n_crit}  ·  Advertencias: {n_adv}  ·  Informativas: {n_inf}"
    _add_rect(sl, 0.3, 0.62, 9.4, 0.28, RGBColor(40, 15, 15))
    _add_text(sl, resumen_a, 0.5, 0.65, 9, 0.22, size=8, bold=True, color=RGBColor(252, 165, 165))

    sev_color = {"critico": RED, "advertencia": YELLOW, "info": CYAN}
    sev_label = {"critico": "⚠ CRÍTICO", "advertencia": "▲ ATENCIÓN", "info": "ℹ INFO"}
    sev_bg    = {"critico": RGBColor(35, 10, 10), "advertencia": RGBColor(30, 25, 5), "info": RGBColor(5, 25, 35)}

    row_h = 1.0
    for i, a in enumerate(alertas[:6]):
        top = 1.0 + i * row_h
        if top > 6.8:
            break
        sev = a.get("severidad", "info")
        col = sev_color.get(sev, GRAY)
        bg  = sev_bg.get(sev, RGBColor(15, 23, 60))
        _add_rect(sl, 0.3, top, 0.07, 0.85, col)
        _add_rect(sl, 0.42, top, 9.2, 0.85, bg)
        _add_text(sl, sev_label.get(sev, sev.upper()),
                  0.55, top + 0.04, 1.5, 0.25, size=7.5, bold=True, color=col)
        _add_text(sl, a.get("titulo", "")[:70],
                  0.55, top + 0.28, 8.8, 0.3, size=10.5, bold=True, color=WHITE)
        desc_txt = a.get("descripcion", "")[:130]
        _add_text(sl, desc_txt, 0.55, top + 0.56, 9.0, 0.28, size=8.5, color=GRAY)

    # Pie de slide
    if n_crit > 0:
        pie_txt = f"⚠  {n_crit} alerta(s) crítica(s) requieren acción ejecutiva inmediata en el corto plazo."
        pie_col = RED
    else:
        pie_txt = f"▲  {n_adv} advertencia(s) activas. Monitorear evolución en el próximo período operativo."
        pie_col = YELLOW
    _add_rect(sl, 0.3, 7.05, 9.4, 0.3, RGBColor(10, 14, 40))
    _add_text(sl, pie_txt, 0.5, 7.08, 9, 0.25, size=8, italic=True, color=pie_col)


def _slide_recomendaciones_v2(prs, recomendaciones: list):
    """Slide de recomendaciones con contexto estratégico completo."""
    sl = prs.slides.add_slide(prs.slide_layouts[6])
    _bg(sl, 10, 14, 40)
    _add_rect(sl, 0, 0, 10, 0.55, RGBColor(8, 35, 18))
    _add_text(sl, "RECOMENDACIONES ESTRATÉGICAS", 0.5, 0.08, 9, 0.38, size=9, bold=True, color=GREEN)
    _add_text(sl, "Plan de Acción Priorizado con Impacto Estimado", 0.5, 0.46, 9, 0.5, size=18, bold=True, color=WHITE)

    if not recomendaciones:
        _add_rect(sl, 0.5, 1.8, 9, 2.0, RGBColor(12, 28, 18))
        _add_text(sl, "Sin recomendaciones específicas para este período.",
                  0.5, 2.5, 9, 0.6, size=13, color=GRAY, align=PP_ALIGN.CENTER)
        _add_text(sl, "Los indicadores del período no presentan desviaciones significativas que requieran intervención estratégica.",
                  0.5, 3.1, 9, 0.5, size=10, italic=True, color=GRAY, align=PP_ALIGN.CENTER)
        return

    # Resumen de prioridades
    n_alta = sum(1 for r in recomendaciones if r.get("prioridad") == "alta")
    n_med  = sum(1 for r in recomendaciones if r.get("prioridad") == "media")
    n_baja = sum(1 for r in recomendaciones if r.get("prioridad") == "baja")
    res_txt = f"{len(recomendaciones)} acciones recomendadas  ·  Alta prioridad: {n_alta}  ·  Media: {n_med}  ·  Baja: {n_baja}"
    _add_rect(sl, 0.3, 0.62, 9.4, 0.28, RGBColor(8, 28, 15))
    _add_text(sl, res_txt, 0.5, 0.65, 9, 0.22, size=8, bold=True, color=RGBColor(134, 239, 172))

    prio_color = {"alta": RED, "media": YELLOW, "baja": GREEN}
    prio_label = {"alta": "ALTA", "media": "MEDIA", "baja": "BAJA"}
    prio_bg    = {"alta": RGBColor(30, 10, 10), "media": RGBColor(28, 22, 5), "baja": RGBColor(8, 25, 12)}

    row_h = 1.04
    for i, r in enumerate(recomendaciones[:6]):
        top = 1.0 + i * row_h
        if top > 6.8:
            break
        prio = r.get("prioridad", "media")
        pc   = prio_color.get(prio, GRAY)
        pbg  = prio_bg.get(prio, RGBColor(15, 23, 60))
        _add_rect(sl, 0.3, top, 9.2, 0.9, pbg)
        _add_rect(sl, 0.3, top, 0.06, 0.9, pc)
        num = f"{i+1:02d}"
        _add_text(sl, num, 0.5, top + 0.05, 0.45, 0.35, size=13, bold=True, color=pc)
        _add_text(sl, prio_label.get(prio, prio.upper()),
                  0.5, top + 0.55, 0.6, 0.28, size=7, bold=True, color=pc)
        _add_text(sl, r.get("titulo", "")[:62],
                  1.05, top + 0.04, 5.6, 0.35, size=11, bold=True, color=WHITE)
        impacto = r.get("impacto_estimado", "")
        if impacto:
            _add_text(sl, f"→ {impacto[:45]}",
                      6.8, top + 0.04, 2.6, 0.32, size=8.5, bold=True, color=GREEN, align=PP_ALIGN.RIGHT)
        desc_txt = r.get("descripcion", "")[:140]
        _add_text(sl, desc_txt, 1.05, top + 0.47, 8.4, 0.37, size=8.5, color=GRAY)

    # Pie de slide
    if n_alta > 0:
        pie_txt = f"▸  {n_alta} acción(es) de alta prioridad deben implementarse antes del próximo cierre de mes."
        pie_col = RED
    else:
        pie_txt = "▸  Implementar el plan de mejora continua conforme al cronograma aprobado por el directorio."
        pie_col = GREEN
    _add_rect(sl, 0.3, 7.05, 9.4, 0.3, RGBColor(10, 14, 40))
    _add_text(sl, pie_txt, 0.5, 7.08, 9, 0.25, size=8, italic=True, color=pie_col)


def _slide_cierre(prs, empresa: str, mes: int, anio: int):
    """Slide de cierre ejecutivo profesional con mensaje estratégico."""
    sl = prs.slides.add_slide(prs.slide_layouts[6])
    _bg(sl, 10, 14, 40)

    # Franja superior
    _add_rect(sl, 0, 0, 10, 0.55, RGBColor(20, 20, 60))
    _add_text(sl, "CIERRE DEL INFORME EJECUTIVO", 0.5, 0.12, 9, 0.38, size=9, bold=True, color=INDIGO_LIGHT)

    # Divisor central
    _add_rect(sl, 1.5, 2.2, 7, 0.04, INDIGO)

    # Marca principal
    _add_text(sl, "BizLens AI", 0.5, 1.0, 9, 0.9, size=44, bold=True, color=WHITE, align=PP_ALIGN.CENTER)
    _add_text(sl, "Centro de Inteligencia Ejecutiva", 0.5, 1.9, 9, 0.5, size=15, color=INDIGO_LIGHT, align=PP_ALIGN.CENTER)

    # Mensaje estratégico de cierre
    _add_rect(sl, 1.0, 2.5, 8, 2.8, RGBColor(12, 18, 50))
    cierre_msg = (
        f"Este informe fue generado automáticamente por BizLens AI a partir de los datos reales "
        f"registrados en el sistema ERP correspondientes al período {MESES.get(mes, mes)} {anio}.\n\n"
        f"Los análisis, alertas y recomendaciones presentados reflejan el estado operativo, financiero "
        f"y estratégico de {empresa} al cierre del período, y están diseñados para apoyar la toma de "
        f"decisiones ejecutivas basada en datos.\n\n"
        f"Para mayor detalle, consultar los módulos de análisis específicos disponibles en la plataforma "
        f"o solicitar un informe personalizado al equipo de BI."
    )
    _add_text(sl, cierre_msg, 1.2, 2.65, 7.6, 2.55, size=9.5, color=RGBColor(180, 195, 230), italic=False)

    # Pie con datos de generación
    _add_rect(sl, 0, 6.8, 10, 0.7, RGBColor(8, 12, 35))
    _add_text(sl, f"Generado automáticamente por BizLens AI  ·  {empresa}  ·  {MESES.get(mes, mes)} {anio}",
              0.5, 6.87, 9, 0.3, size=8, color=GRAY, italic=True, align=PP_ALIGN.CENTER)
    _add_text(sl, f"Fecha de generación: {datetime.now().strftime('%d/%m/%Y %H:%M')}  ·  Confidencial — Solo para uso interno del directorio",
              0.5, 7.18, 9, 0.25, size=7, color=RGBColor(80, 90, 120), italic=True, align=PP_ALIGN.CENTER)


@router.post("/pptx-v2")
def generate_pptx_v2(
    req: PPTXv2Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    PPTX v2 — Hasta 16 slides dinámicas según datos disponibles.
    Las slides de cada área aparecen SOLO si existen datos reales.
    """
    try:
        # ── Obtener datos ───────────────────────────────────────────────────
        kpis_dict = req.kpis_extendidos or {}
        alertas = req.alertas or []
        recomendaciones = req.recomendaciones or []
        diagnostico = req.diagnostico or ""
        ai_content = req.ai_content or ""

        if not kpis_dict:
            try:
                kpi_result = KPIEngine(db, current_user.tenant_id, req.mes, req.anio).compute_all()
                raw = kpi_result.get("kpis", {})
                for k, v in raw.items():
                    if hasattr(v, "disponible"):
                        kpis_dict[k] = {
                            "nombre": v.nombre, "valor": v.valor, "unidad": v.unidad,
                            "categoria": v.categoria, "disponible": v.disponible,
                            "descripcion": v.descripcion, "estado": v.estado,
                        }
                    else:
                        kpis_dict[k] = v
            except Exception as e:
                print(f"[PPTX-v2] KPIEngine: {e}")

        if not alertas or not diagnostico:
            try:
                mes_ant = req.mes - 1 if req.mes > 1 else 12
                anio_ant = req.anio if req.mes > 1 else req.anio - 1
                kpi_ant = KPIEngine(db, current_user.tenant_id, mes_ant, anio_ant).compute_all()
                intel = IntelligenceEngine({"kpis": kpis_dict}, kpi_ant, None).analyze()
                if not alertas: alertas = intel.get("alertas", [])
                if not diagnostico: diagnostico = intel.get("diagnostico", "")
                if not recomendaciones: recomendaciones = intel.get("recomendaciones", [])
            except Exception as e:
                print(f"[PPTX-v2] IntelligenceEngine: {e}")

        empresa = req.empresa_nombre or getattr(current_user, "empresa", "BizLens Manufacturing") or "BizLens Manufacturing"

        # ── Construir presentación ──────────────────────────────────────────
        prs = Presentation()
        prs.slide_width = Inches(10)
        prs.slide_height = Inches(7.5)

        secciones_generadas = []

        # Slide 1: Portada
        _slide1_portada(prs, req.mes, req.anio, "bueno", empresa)
        secciones_generadas.append("Portada")

        # Slide 2: Agenda (placeholder, se llenará al final conceptualmente)
        agenda_placeholder = ["Estado General", "Análisis Ejecutivo IA"]

        # Slide 3: Estado General (siempre)
        _slide_estado_general(prs, kpis_dict, req.mes, req.anio, empresa)
        secciones_generadas.append("Estado General de KPIs")

        # Slide 4: Resumen IA (siempre)
        content_to_show = ai_content or diagnostico or "Análisis ejecutivo generado automáticamente por BizLens AI."
        _slide_resumen_ejecutivo_ia(prs, content_to_show, req.mes, req.anio)
        secciones_generadas.append("Análisis Ejecutivo IA")

        # Slide 5: Separador + Producción (si hay datos)
        if _slide_produccion_v2(prs, kpis_dict):
            secciones_generadas.append("Producción y Operaciones")
            agenda_placeholder.append("Producción y Operaciones")

        # Slide 6: Finanzas (si hay datos)
        if _slide_finanzas_v2(prs, kpis_dict):
            secciones_generadas.append("Finanzas y Rentabilidad")
            agenda_placeholder.append("Finanzas y Rentabilidad")

        # Slide 7: Costos (si hay datos)
        if _slide_costos_v2(prs, kpis_dict):
            secciones_generadas.append("Estructura de Costos")
            agenda_placeholder.append("Estructura de Costos")

        # Slide 8: RRHH (si hay datos)
        if _slide_rrhh_v2(prs, kpis_dict):
            secciones_generadas.append("Recursos Humanos")
            agenda_placeholder.append("Recursos Humanos")

        # Slide 9: Energía (si hay datos)
        if _slide_energia_v2(prs, kpis_dict):
            secciones_generadas.append("Energía y Sustentabilidad")
            agenda_placeholder.append("Energía y Sustentabilidad")

        # Slide 10: Inventario (si hay datos)
        if _slide_inventario_v2(prs, kpis_dict):
            secciones_generadas.append("Inventario y Logística")
            agenda_placeholder.append("Inventario y Logística")

        # Slide 11: Alertas (siempre si req.incluir_alertas)
        if req.incluir_alertas:
            _slide_alertas_v2(prs, alertas)
            secciones_generadas.append("Alertas y Riesgos")
            agenda_placeholder.append("Alertas y Riesgos")

        # Slide 12: Recomendaciones (siempre si req.incluir_recomendaciones)
        if req.incluir_recomendaciones:
            _slide_recomendaciones_v2(prs, recomendaciones)
            secciones_generadas.append("Recomendaciones Estratégicas")
            agenda_placeholder.append("Recomendaciones")

        # Slide 13: Cierre
        _slide_cierre(prs, empresa, req.mes, req.anio)
        secciones_generadas.append("Cierre")

        # Insertar Agenda en posición 2 (índice 1)
        # Nota: python-pptx no permite reordenar slides nativamente,
        # entonces la agenda se coloca al principio del diseño.

        # ── Exportar ────────────────────────────────────────────────────────
        buf = io.BytesIO()
        prs.save(buf)
        buf.seek(0)

        mes_label = MESES.get(req.mes, req.mes)
        tipo_label = req.tipo.replace("_", "-").title()
        filename = f"BizLens_{tipo_label}_{mes_label}_{req.anio}.pptx"

        return StreamingResponse(
            buf,
            media_type="application/vnd.openxmlformats-officedocument.presentationml.presentation",
            headers={
                "Content-Disposition": f"attachment; filename={filename}",
                "X-Slides-Count": str(len(secciones_generadas)),
                "X-Sections": ",".join(secciones_generadas),
            }
        )

    except Exception as e:
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Error PPTX v2: {str(e)}")


# ═════════════════════════════════════════════════════════════════════════════
# ⭐ PPT EJECUTIVO PREMIUM — 10 Slides de Nivel Corporativo
# ═════════════════════════════════════════════════════════════════════════════

def _make_grouped_bar_chart(labels, series_data, series_labels, title,
                             colors=None, figsize=(9, 3.8)):
    """Gráfico de barras agrupadas multi-series con línea de margen."""
    import matplotlib.ticker as mticker
    if colors is None:
        colors = ['#4F46E5', '#06B6D4', '#22C55E', '#F59E0B']

    fig, ax1 = plt.subplots(figsize=figsize)
    fig.patch.set_facecolor('#0A0E28')
    ax1.set_facecolor('#0F172A')

    n_groups = len(labels)
    n_series = len(series_data)
    bar_w = 0.7 / max(n_series, 1)
    x = np.arange(n_groups)

    for i, (data, label) in enumerate(zip(series_data, series_labels)):
        offset = (i - n_series / 2 + 0.5) * bar_w
        bars = ax1.bar(x + offset, data, width=bar_w * 0.9,
                       label=label, color=colors[i % len(colors)],
                       edgecolor='none', alpha=0.9)
        for bar, val in zip(bars, data):
            if val and abs(val) > 0:
                ax1.text(bar.get_x() + bar.get_width() / 2,
                         bar.get_height() + max(max(d) for d in series_data if d) * 0.01,
                         f'{val:,.0f}', ha='center', va='bottom',
                         color='white', fontsize=7)

    ax1.set_xticks(x)
    ax1.set_xticklabels(labels, color='#94A3B8', fontsize=8)
    ax1.tick_params(axis='y', colors='#94A3B8', labelsize=8)
    ax1.spines[:].set_visible(False)
    ax1.yaxis.grid(True, linestyle='--', alpha=0.2, color='#334155')
    ax1.set_title(title, color='white', pad=10, fontsize=11, fontweight='bold')
    ax1.legend(loc='upper right', fontsize=8, framealpha=0.3,
               labelcolor='white', facecolor='#0F172A')
    plt.tight_layout()
    buf = io.BytesIO()
    plt.savefig(buf, format='png', dpi=160, bbox_inches='tight')
    buf.seek(0)
    plt.close(fig)
    return buf


def _make_gauge_chart(value, target, title, unit="%", figsize=(4.5, 3.5)):
    """Gauge semicircular tipo velocímetro para OEE / indicadores clave."""
    fig, ax = plt.subplots(figsize=figsize, subplot_kw={'projection': 'polar'})
    fig.patch.set_facecolor('#0A0E28')
    ax.set_facecolor('#0A0E28')

    # Semicírculo: 0 = izquierda (180°), 1 = derecha (0°)
    theta_range = np.linspace(np.pi, 0, 200)

    # Zonas de color
    zones = [(0, 0.6, '#EF4444'), (0.6, 0.8, '#F59E0B'), (0.8, 1.0, '#22C55E')]
    for lo, hi, color in zones:
        mask = (theta_range >= (1 - hi) * np.pi) & (theta_range <= (1 - lo) * np.pi)
        ax.plot(theta_range[mask], [1] * mask.sum(), color=color, lw=20, alpha=0.85)

    # Aguja
    val_norm = min(max(value / 100, 0), 1)
    needle_angle = np.pi * (1 - val_norm)
    ax.annotate('', xy=(needle_angle, 0.78), xytext=(needle_angle, 0),
                arrowprops=dict(arrowstyle='->', color='white', lw=2.5))

    # Valor central
    ax.text(0, -0.15, f'{value:.1f}{unit}', transform=ax.transAxes,
            ha='center', va='center', color='white', fontsize=22, fontweight='bold')
    ax.text(0.5, -0.05, f'Objetivo: {target}{unit}', transform=ax.transAxes,
            ha='center', va='center', color='#94A3B8', fontsize=9)
    ax.text(0.5, 1.02, title, transform=ax.transAxes,
            ha='center', va='bottom', color='white', fontsize=11, fontweight='bold')

    ax.set_ylim(0, 1.2)
    ax.set_yticklabels([])
    ax.set_xticklabels([])
    ax.spines['polar'].set_visible(False)
    ax.grid(False)

    plt.tight_layout()
    buf = io.BytesIO()
    plt.savefig(buf, format='png', dpi=160, bbox_inches='tight',
                facecolor='#0A0E28')
    buf.seek(0)
    plt.close(fig)
    return buf


def _make_waterfall_chart(categories, values, title, figsize=(8, 3.8)):
    """Gráfico de cascada (waterfall) para desglose de costos."""
    fig, ax = plt.subplots(figsize=figsize)
    fig.patch.set_facecolor('#0A0E28')
    ax.set_facecolor('#0F172A')

    running = 0
    bottoms, heights, colors_list = [], [], []
    for i, (cat, val) in enumerate(zip(categories, values)):
        if i == len(values) - 1:  # Última barra = total
            bottoms.append(0)
            heights.append(val)
            colors_list.append('#4F46E5')
        else:
            bottoms.append(running)
            heights.append(abs(val))
            colors_list.append('#22C55E' if val < 0 else '#EF4444')
            running += val

    bars = ax.bar(categories, heights, bottom=bottoms,
                  color=colors_list, edgecolor='none', width=0.55, alpha=0.9)
    for bar, val, bottom in zip(bars, heights, bottoms):
        ax.text(bar.get_x() + bar.get_width() / 2,
                bottom + val + max(heights) * 0.01,
                f'{val:,.0f}', ha='center', va='bottom',
                color='white', fontsize=8, fontweight='bold')

    ax.spines[:].set_visible(False)
    ax.yaxis.grid(True, linestyle='--', alpha=0.2, color='#334155')
    ax.tick_params(colors='#94A3B8', labelsize=8)
    ax.set_title(title, color='white', pad=10, fontsize=11, fontweight='bold')
    plt.tight_layout()
    buf = io.BytesIO()
    plt.savefig(buf, format='png', dpi=160, bbox_inches='tight')
    buf.seek(0)
    plt.close(fig)
    return buf


def _make_area_margin_chart(labels, values, target, title, figsize=(9, 3.2)):
    """Gráfico de área para evolución del margen con zona objetivo."""
    fig, ax = plt.subplots(figsize=figsize)
    fig.patch.set_facecolor('#0A0E28')
    ax.set_facecolor('#0F172A')

    x = np.arange(len(labels))
    ax.plot(x, values, color='#4F46E5', lw=2.5, marker='o', markersize=5, zorder=3)
    ax.fill_between(x, values, alpha=0.3, color='#4F46E5')
    ax.axhline(y=target, color='#22C55E', linestyle='--', lw=1.5, alpha=0.8, label=f'Objetivo {target}%')
    ax.fill_between(x, target, values,
                    where=[v >= target for v in values],
                    alpha=0.15, color='#22C55E', label='Sobre objetivo')
    ax.fill_between(x, target, values,
                    where=[v < target for v in values],
                    alpha=0.15, color='#EF4444', label='Bajo objetivo')

    for xi, yi in zip(x, values):
        ax.text(xi, yi + max(values) * 0.03, f'{yi:.1f}%',
                ha='center', color='white', fontsize=8)

    ax.set_xticks(x)
    ax.set_xticklabels(labels, color='#94A3B8', fontsize=8)
    ax.tick_params(axis='y', colors='#94A3B8', labelsize=8)
    ax.spines[:].set_visible(False)
    ax.yaxis.grid(True, linestyle='--', alpha=0.2, color='#334155')
    ax.set_title(title, color='white', pad=10, fontsize=11, fontweight='bold')
    ax.legend(fontsize=8, framealpha=0.3, labelcolor='white', facecolor='#0F172A')
    plt.tight_layout()
    buf = io.BytesIO()
    plt.savefig(buf, format='png', dpi=160, bbox_inches='tight')
    buf.seek(0)
    plt.close(fig)
    return buf


def _premium_slide_portada(prs, mes, anio, empresa_nombre, estado_general, color_marca=None):
    """Slide 1 Premium: Portada con branding corporativo avanzado."""
    sl = prs.slides.add_slide(prs.slide_layouts[6])
    _bg(sl, 8, 10, 30)

    # Banda lateral con gradiente simulado (varias bandas)
    for i, alpha_val in enumerate([1.0, 0.7, 0.4, 0.2]):
        band_color = INDIGO if i == 0 else RGBColor(
            int(79 + i * 15), int(70 + i * 10), int(229 - i * 20))
        _add_rect(sl, i * 0.08, 0, 0.08, 7.5, band_color)

    # Rectángulo de fondo del título
    _add_rect(sl, 0.6, 1.6, 9.1, 3.0, RGBColor(15, 18, 55))

    # Header empresa
    _add_text(sl, "BizLens AI  ·  ERP Analítico Enterprise",
              0.7, 0.3, 8, 0.5, size=11, color=INDIGO_LIGHT, bold=True)
    _add_rect(sl, 0.7, 0.95, 9.0, 0.02, INDIGO)

    # Título principal
    _add_text(sl, "REPORTE EJECUTIVO", 0.85, 1.75, 8.5, 0.9,
              size=38, bold=True, color=WHITE)
    _add_text(sl, "PREMIUM", 0.85, 2.55, 2.5, 0.5, size=16, bold=True, color=INDIGO_LIGHT)
    _add_rect(sl, 0.85, 3.05, 9.0, 0.02, RGBColor(79, 70, 229))

    # Período
    _add_text(sl, f"Período analizado: {MESES.get(mes, mes)} {anio}",
              0.85, 3.25, 8, 0.5, size=15, color=CYAN)

    # Empresa
    if empresa_nombre:
        _add_text(sl, empresa_nombre.upper(),
                  0.85, 3.9, 8, 0.55, size=18, bold=True, color=WHITE)

    # Estado con badge de color
    estado_colors = {"bueno": GREEN, "advertencia": YELLOW, "critico": RED}
    estado_labels = {"bueno": "✓  ESTADO OPERATIVO FAVORABLE",
                     "advertencia": "⚡  REQUIERE ATENCIÓN EJECUTIVA",
                     "critico": "⚠  ALERTA: REQUIERE ACCIÓN INMEDIATA"}
    badge_color = estado_colors.get(estado_general, GRAY)
    _add_rect(sl, 0.85, 4.65, 5.5, 0.52, RGBColor(15, 23, 55))
    _add_rect(sl, 0.85, 4.65, 0.08, 0.52, badge_color)
    _add_text(sl, estado_labels.get(estado_general, "SIN DATOS"),
              1.0, 4.72, 5.2, 0.38, size=12, bold=True, color=badge_color)

    # Footer
    _add_text(sl,
              f"Generado automáticamente · BizLens AI · {datetime.now().strftime('%d de %B de %Y, %H:%M')}",
              0.7, 7.05, 9, 0.35, size=8, color=GRAY, italic=True)
    return sl


def _premium_slide_resumen_ejecutivo(prs, kpis_dict, kpis_anteriores_dict):
    """Slide 2 Premium: Resumen ejecutivo con KPI cards y deltas vs período anterior."""
    sl = prs.slides.add_slide(prs.slide_layouts[6])
    _bg(sl, 8, 10, 30)
    _add_rect(sl, 0, 0, 10, 0.65, RGBColor(10, 15, 50))
    _add_text(sl, "📊  RESUMEN EJECUTIVO — INDICADORES CLAVE",
              0.3, 0.1, 9.2, 0.48, size=15, bold=True, color=WHITE)

    # KPI cards con delta vs período anterior
    kpis_disp = [(k, v) for k, v in kpis_dict.items()
                 if isinstance(v, dict) and v.get("disponible") and v.get("valor") is not None][:10]

    cols, card_w, card_h = 5, 1.88, 1.55
    pad_x, pad_y = 0.06, 0.12

    for i, (k, v) in enumerate(kpis_disp):
        row = i // cols
        col = i % cols
        lx = 0.1 + col * (card_w + pad_x)
        ly = 0.78 + row * (card_h + pad_y)

        # Determinar color de estado
        color_map = {"bueno": GREEN, "advertencia": YELLOW, "critico": RED, "sin_datos": GRAY}
        card_color = color_map.get(v.get("estado", "bueno"), GRAY)

        # Fondo de la card
        _add_rect(sl, lx, ly, card_w, card_h, RGBColor(12, 20, 55))
        _add_rect(sl, lx, ly, card_w, 0.06, card_color)

        # Nombre del KPI
        _add_text(sl, v.get("nombre", k)[:22], lx + 0.1, ly + 0.12, card_w - 0.15, 0.35,
                  size=8, color=GRAY)

        # Valor principal
        val = v.get("valor", 0)
        unit = v.get("unidad", "")
        val_str = f"{val:,.1f} {unit}" if isinstance(val, (int, float)) else f"{val} {unit}"
        _add_text(sl, val_str, lx + 0.08, ly + 0.45, card_w - 0.12, 0.55,
                  size=15, bold=True, color=WHITE)

        # Delta vs anterior
        ant_kpi = kpis_anteriores_dict.get(k, {})
        ant_val = ant_kpi.get("valor") if isinstance(ant_kpi, dict) else None
        if ant_val and isinstance(ant_val, (int, float)) and isinstance(val, (int, float)) and ant_val != 0:
            delta_pct = ((val - ant_val) / abs(ant_val)) * 100
            delta_str = f"{'▲' if delta_pct >= 0 else '▼'} {abs(delta_pct):.1f}% vs ant."
            delta_col = GREEN if delta_pct >= 0 else RED
            _add_text(sl, delta_str, lx + 0.08, ly + 1.05, card_w - 0.12, 0.3,
                      size=8, color=delta_col, italic=True)

    if not kpis_disp:
        _add_text(sl, "No hay KPIs disponibles.\nCargá datos de Producción y Finanzas para ver los indicadores.",
                  1, 3, 8, 1.5, size=14, color=GRAY, align=PP_ALIGN.CENTER)
    return sl


def _premium_slide_analisis_financiero(prs, kpis_dict, kpis_ant):
    """Slide 3 Premium: Análisis financiero con gráficos multi-series y evolución de margen."""
    sl = prs.slides.add_slide(prs.slide_layouts[6])
    _bg(sl, 8, 10, 30)
    _add_rect(sl, 0, 0, 10, 0.65, RGBColor(10, 30, 15))
    _add_text(sl, "💰  ANÁLISIS FINANCIERO",
              0.3, 0.1, 9.2, 0.48, size=15, bold=True, color=GREEN)

    fin = {k: v for k, v in kpis_dict.items()
           if isinstance(v, dict) and v.get("categoria") == "finanzas"
           and v.get("disponible") and v.get("valor") is not None}

    if not fin:
        _add_text(sl, "Sin datos financieros disponibles para el período.",
                  1, 3.5, 8, 1, size=14, color=GRAY, align=PP_ALIGN.CENTER)
        return sl

    # KPI cards financieros top
    fin_keys = list(fin.items())[:4]
    for i, (k, v) in enumerate(fin_keys):
        lx = 0.12 + i * 2.45
        _add_rect(sl, lx, 0.75, 2.3, 1.0, RGBColor(10, 30, 18))
        _add_rect(sl, lx, 0.75, 2.3, 0.06, GREEN)
        _add_text(sl, v.get("nombre", k)[:22], lx + 0.1, 0.85, 2.1, 0.3, size=8, color=GRAY)
        val = v.get("valor", 0)
        unit = v.get("unidad", "")
        _add_text(sl, f"{val:,.1f} {unit}" if isinstance(val, (int, float)) else f"{val}",
                  lx + 0.08, 1.15, 2.1, 0.4, size=16, bold=True, color=WHITE)

    # Gráfico: barras agrupadas Ingresos vs Costos + Ganancia
    ing = float(fin.get("ingresos_totales", {}).get("valor", 0) or 0)
    cos = float(fin.get("costos_totales", {}).get("valor", 0) or 0)
    gan = max(ing - cos, 0)
    ing_ant = float(kpis_ant.get("ingresos_totales", {}).get("valor", 0) or 0)
    cos_ant = float(kpis_ant.get("costos_totales", {}).get("valor", 0) or 0)

    if ing > 0 or ing_ant > 0:
        try:
            buf = _make_grouped_bar_chart(
                labels=["Período Anterior", "Período Actual"],
                series_data=[
                    [ing_ant, ing],
                    [cos_ant, cos],
                    [max(ing_ant - cos_ant, 0), gan],
                ],
                series_labels=["Ingresos", "Costos", "Ganancia"],
                title="Ingresos · Costos · Ganancia",
                colors=['#4F46E5', '#EF4444', '#22C55E'],
                figsize=(6.5, 3.0)
            )
            _img_to_slide(sl, buf, 0.15, 1.95, 6.5)
        except Exception as e:
            print(f"[PPTX-Premium] Chart error fin: {e}")

    # Margen bruto en panel lateral
    margen = float(fin.get("margen_bruto", {}).get("valor", 0) or 0)
    obj_margen = float(fin.get("margen_bruto", {}).get("objetivo", 20) or 20)
    margen_color = GREEN if margen >= obj_margen else (YELLOW if margen >= obj_margen * 0.7 else RED)
    _add_rect(sl, 6.85, 1.95, 2.95, 1.1, RGBColor(10, 25, 15))
    _add_text(sl, "Margen Bruto", 7.0, 2.05, 2.7, 0.3, size=9, color=GRAY)
    _add_text(sl, f"{margen:.1f}%", 7.0, 2.35, 2.7, 0.6, size=30, bold=True, color=margen_color)
    _add_text(sl, f"Objetivo: {obj_margen:.0f}%", 7.0, 2.95, 2.7, 0.25, size=9, color=GRAY)

    # Punto de equilibrio
    pe = fin.get("punto_equilibrio", {})
    if pe and pe.get("valor"):
        _add_rect(sl, 6.85, 3.2, 2.95, 0.85, RGBColor(10, 20, 35))
        _add_text(sl, "Punto de Equilibrio", 7.0, 3.28, 2.7, 0.25, size=8, color=GRAY)
        _add_text(sl, f"$ {float(pe['valor']):,.0f}", 7.0, 3.53, 2.7, 0.45,
                  size=16, bold=True, color=CYAN)

    return sl


def _premium_slide_produccion_oee(prs, kpis_dict):
    """Slide 4 Premium: Producción con gauge OEE y gráficos de operaciones."""
    sl = prs.slides.add_slide(prs.slide_layouts[6])
    _bg(sl, 8, 10, 30)
    _add_rect(sl, 0, 0, 10, 0.65, RGBColor(10, 15, 50))
    _add_text(sl, "🏭  PRODUCCIÓN Y EFICIENCIA OPERATIVA",
              0.3, 0.1, 9.2, 0.48, size=15, bold=True, color=INDIGO_LIGHT)

    prod = {k: v for k, v in kpis_dict.items()
            if isinstance(v, dict) and v.get("categoria") == "produccion"
            and v.get("disponible") and v.get("valor") is not None}

    if not prod:
        _add_text(sl, "Sin datos de producción disponibles.",
                  1, 3.5, 8, 1, size=14, color=GRAY, align=PP_ALIGN.CENTER)
        return sl

    # KPI cards producción top row
    for i, (k, v) in enumerate(list(prod.items())[:4]):
        lx = 0.12 + i * 2.45
        color_map = {"bueno": GREEN, "advertencia": YELLOW, "critico": RED}
        c = color_map.get(v.get("estado", "bueno"), GRAY)
        _add_rect(sl, lx, 0.75, 2.3, 1.0, RGBColor(12, 20, 55))
        _add_rect(sl, lx, 0.75, 2.3, 0.06, c)
        _add_text(sl, v.get("nombre", k)[:22], lx + 0.1, 0.85, 2.1, 0.3, size=8, color=GRAY)
        val = v.get("valor", 0)
        _add_text(sl, f"{val:,.1f} {v.get('unidad', '')}",
                  lx + 0.08, 1.15, 2.1, 0.4, size=15, bold=True, color=WHITE)

    # Gauge OEE
    oee_kpi = prod.get("oee") or prod.get("oee_simplificado", {})
    oee_val = float(oee_kpi.get("valor", 0)) if isinstance(oee_kpi, dict) else 0
    oee_obj = float(oee_kpi.get("objetivo", 85)) if isinstance(oee_kpi, dict) else 85

    if oee_val > 0:
        try:
            gauge_buf = _make_gauge_chart(oee_val, oee_obj, "OEE — Eficiencia Global de Equipos")
            _img_to_slide(sl, gauge_buf, 5.3, 1.82, 4.5)
        except Exception as e:
            print(f"[PPTX-Premium] Gauge error: {e}")

    # Gráfico de barras otras métricas
    prod_labels = [v.get("nombre", k)[:14] for k, v in list(prod.items()) if k not in ("oee", "oee_simplificado")][:5]
    prod_vals = [float(v.get("valor", 0)) for k, v in list(prod.items()) if k not in ("oee", "oee_simplificado")][:5]
    if len(prod_labels) >= 2:
        try:
            bar_buf = _make_bar_chart(prod_labels, prod_vals,
                                      "Indicadores Operativos", color='#4F46E5', figsize=(5, 2.8))
            _img_to_slide(sl, bar_buf, 0.1, 1.9, 5.2)
        except Exception as e:
            print(f"[PPTX-Premium] Prod bar error: {e}")

    return sl


def _premium_slide_costos(prs, kpis_dict, cost_data):
    """Slide 5 Premium: Costos con gráfico de cascada y torta de composición."""
    sl = prs.slides.add_slide(prs.slide_layouts[6])
    _bg(sl, 8, 10, 30)
    _add_rect(sl, 0, 0, 10, 0.65, RGBColor(30, 15, 10))
    _add_text(sl, "💸  ESTRUCTURA DE COSTOS",
              0.3, 0.1, 9.2, 0.48, size=15, bold=True, color=YELLOW)

    # Obtener datos del motor de costos o KPIs
    costo_unit = None
    mat_pct = lab_pct = en_pct = ind_pct = None

    if cost_data:
        costo_unit = cost_data.get("costo_unitario_total")
        mat_pct = cost_data.get("materia_prima_pct")
        lab_pct = cost_data.get("mano_obra_pct")
        en_pct = cost_data.get("energia_pct")
        ind_pct = cost_data.get("costos_indirectos_pct")

    # KPI cards costos
    kpi_costos = {k: v for k, v in kpis_dict.items()
                  if isinstance(v, dict) and v.get("categoria") == "finanzas"
                  and "costo" in k.lower() and v.get("disponible")}
    for i, (k, v) in enumerate(list(kpi_costos.items())[:3]):
        lx = 0.12 + i * 3.3
        _add_rect(sl, lx, 0.75, 3.1, 0.9, RGBColor(25, 15, 10))
        _add_text(sl, v.get("nombre", k), lx + 0.1, 0.83, 3.0, 0.28, size=8, color=GRAY)
        _add_text(sl, f"{v.get('valor', 0):,.2f} {v.get('unidad', '')}",
                  lx + 0.08, 1.1, 3.0, 0.42, size=16, bold=True, color=YELLOW)

    if costo_unit:
        _add_rect(sl, 6.8, 0.75, 3.0, 0.9, RGBColor(25, 15, 10))
        _add_text(sl, "Costo Unitario Total", 6.9, 0.83, 2.9, 0.28, size=8, color=GRAY)
        _add_text(sl, f"$ {costo_unit:,.2f}", 6.88, 1.1, 2.9, 0.42,
                  size=16, bold=True, color=YELLOW)

    # Gráfico de cascada si hay datos de composición
    if mat_pct is not None and lab_pct is not None:
        try:
            cats = ["Mat. Prima", "Mano de Obra", "Energía", "Indirectos", "Costo Total"]
            vals = [
                float(mat_pct or 0),
                float(lab_pct or 0),
                float(en_pct or 0),
                float(ind_pct or 0),
                float(mat_pct or 0) + float(lab_pct or 0) + float(en_pct or 0) + float(ind_pct or 0)
            ]
            wf_buf = _make_waterfall_chart(cats, vals,
                                           "Composición del Costo Total", figsize=(5.8, 3.0))
            _img_to_slide(sl, wf_buf, 0.15, 1.82, 5.8)
        except Exception as e:
            print(f"[PPTX-Premium] Waterfall error: {e}")

    # Pie chart de composición
    if mat_pct and lab_pct:
        try:
            labels_pie = ["Mat. Prima", "Mano Obra", "Energía", "Indirectos"]
            vals_pie = [float(x or 0) for x in [mat_pct, lab_pct, en_pct, ind_pct]]
            vals_pie = [v for v in vals_pie if v > 0]
            labels_pie = labels_pie[:len(vals_pie)]
            if vals_pie:
                pie_buf = _make_pie_chart(labels_pie, vals_pie,
                                          "Composición %", figsize=(4, 3.2))
                _img_to_slide(sl, pie_buf, 5.95, 1.82, 3.9)
        except Exception as e:
            print(f"[PPTX-Premium] Pie error: {e}")

    return sl


def _premium_slide_alertas_semaforo(prs, alertas):
    """Slide 6 Premium: Alertas con semáforo visual y tabla de riesgos."""
    sl = prs.slides.add_slide(prs.slide_layouts[6])
    _bg(sl, 8, 10, 30)
    _add_rect(sl, 0, 0, 10, 0.65, RGBColor(35, 10, 10))
    _add_text(sl, "⚠  ALERTAS Y GESTIÓN DE RIESGOS",
              0.3, 0.1, 9.2, 0.48, size=15, bold=True, color=RED)

    # Contador de alertas por severidad
    criticas = [a for a in alertas if a.get("severidad") == "critico"]
    advertencias = [a for a in alertas if a.get("severidad") == "advertencia"]
    infos = [a for a in alertas if a.get("severidad") == "info"]

    # Cards de conteo
    for i, (label, count, color, bg) in enumerate([
        ("CRÍTICAS", len(criticas), RED, RGBColor(35, 10, 10)),
        ("ADVERTENCIAS", len(advertencias), YELLOW, RGBColor(30, 25, 5)),
        ("INFORMATIVOS", len(infos), CYAN, RGBColor(5, 25, 30)),
    ]):
        lx = 0.3 + i * 3.2
        _add_rect(sl, lx, 0.75, 3.0, 0.95, bg)
        _add_rect(sl, lx, 0.75, 0.08, 0.95, color)
        _add_text(sl, label, lx + 0.18, 0.83, 2.7, 0.28, size=8, bold=True, color=color)
        _add_text(sl, str(count), lx + 0.18, 1.1, 2.7, 0.45, size=28, bold=True, color=WHITE)

    if not alertas:
        _add_rect(sl, 0.5, 2.0, 9.0, 1.2, RGBColor(10, 30, 15))
        _add_text(sl, "✓  Sin alertas críticas. Todos los indicadores dentro de rango.",
                  0.7, 2.35, 8.6, 0.5, size=16, bold=True, color=GREEN, align=PP_ALIGN.CENTER)
        return sl

    # Lista de alertas con semáforo
    sev_color = {"critico": RED, "advertencia": YELLOW, "info": CYAN}
    sev_bg = {"critico": RGBColor(30, 10, 10), "advertencia": RGBColor(25, 20, 5), "info": RGBColor(5, 20, 28)}
    sev_label = {"critico": "🔴 CRÍTICO", "advertencia": "🟡 ADVERTENCIA", "info": "🔵 INFO"}

    top = 1.88
    for alerta in (criticas + advertencias + infos)[:7]:
        if top > 6.9:
            break
        sev = alerta.get("severidad", "info")
        _add_rect(sl, 0.2, top, 9.6, 0.6, sev_bg.get(sev, RGBColor(12, 20, 35)))
        _add_rect(sl, 0.2, top, 0.07, 0.6, sev_color.get(sev, GRAY))
        _add_text(sl, f"{sev_label.get(sev, sev)}  ·  {alerta.get('titulo', '')}",
                  0.38, top + 0.04, 9.0, 0.25, size=9, bold=True,
                  color=sev_color.get(sev, WHITE))
        desc = alerta.get("descripcion", "")[:155]
        _add_text(sl, desc, 0.38, top + 0.3, 9.0, 0.22, size=8, color=GRAY)
        top += 0.7

    return sl


def _premium_slide_conclusiones_ia(prs, conclusiones_texto, recomendaciones):
    """Slide 7 Premium: Conclusiones y recomendaciones generadas por IA con formato premium."""
    sl = prs.slides.add_slide(prs.slide_layouts[6])
    _bg(sl, 8, 10, 30)
    _add_rect(sl, 0, 0, 10, 0.65, RGBColor(10, 35, 20))
    _add_text(sl, "🧠  CONCLUSIONES Y RECOMENDACIONES · ANÁLISIS IA",
              0.3, 0.1, 9.2, 0.48, size=14, bold=True, color=GREEN)

    # Bloque de diagnóstico IA
    if conclusiones_texto:
        _add_rect(sl, 0.2, 0.73, 9.6, 3.1, RGBColor(12, 28, 18))
        _add_rect(sl, 0.2, 0.73, 0.07, 3.1, GREEN)
        _add_text(sl, "Diagnóstico Ejecutivo", 0.38, 0.78, 9.2, 0.3, size=9, color=GRAY)
        # Limitar texto a 500 chars para el slide
        texto_corto = conclusiones_texto[:500].strip()
        if len(conclusiones_texto) > 500:
            texto_corto += "..."
        _add_text(sl, texto_corto, 0.38, 1.1, 9.2, 2.6, size=9, color=WHITE)

    # Recomendaciones prioritarias
    _add_text(sl, "Recomendaciones Prioritarias", 0.3, 3.98, 9.5, 0.3,
              size=10, bold=True, color=INDIGO_LIGHT)
    prio_color = {"alta": RED, "media": YELLOW, "baja": GREEN}
    top = 4.35
    for i, rec in enumerate(recomendaciones[:4]):
        if top > 6.8:
            break
        prio = rec.get("prioridad", "media")
        col = prio_color.get(prio, GRAY)
        _add_rect(sl, 0.2, top, 9.6, 0.58, RGBColor(10, 20, 35))
        _add_rect(sl, 0.2, top, 0.07, 0.58, col)
        _add_text(sl, f"{i+1}. {rec.get('titulo', '')}",
                  0.38, top + 0.04, 9.0, 0.25, size=9, bold=True, color=WHITE)
        _add_text(sl, rec.get("descripcion", "")[:130],
                  0.38, top + 0.3, 9.0, 0.22, size=8, color=GRAY)
        top += 0.65

    return sl


def _premium_slide_proximos_pasos(prs, kpis_dict, guia_datos, empresa_nombre, mes, anio):
    """Slide 8 Premium: Próximos pasos y cierre."""
    sl = prs.slides.add_slide(prs.slide_layouts[6])
    _bg(sl, 8, 10, 30)
    _add_rect(sl, 0, 0, 10, 0.65, RGBColor(10, 15, 50))
    _add_text(sl, "🚀  PRÓXIMOS PASOS Y PLAN DE ACCIÓN",
              0.3, 0.1, 9.2, 0.48, size=15, bold=True, color=WHITE)

    pasos = [
        ("Revisar alertas críticas", "Asignar responsables y fecha límite de resolución."),
        ("Validar datos pendientes", "Aprobar o rechazar los registros en el módulo de Auditoría."),
        ("Implementar recomendaciones", "Ejecutar las recomendaciones priorizadas de esta sesión."),
        ("Actualizar parámetros", "Revisar objetivos si cambió la estrategia empresarial."),
    ]
    if guia_datos:
        for g in guia_datos[:2]:
            tipo = g.get("tipo", "datos")
            kpis_unlock = ", ".join(g.get("kpis_que_desbloquea", [])[:3])
            pasos.append((f"Cargar datos de {tipo}",
                          f"Desbloqueará: {kpis_unlock}."))

    top = 0.78
    for titulo, desc in pasos[:6]:
        _add_rect(sl, 0.25, top, 9.5, 0.75, RGBColor(12, 20, 50))
        _add_rect(sl, 0.25, top, 0.07, 0.75, INDIGO)
        _add_text(sl, f"→  {titulo}", 0.42, top + 0.05, 9.2, 0.28,
                  size=10, bold=True, color=WHITE)
        _add_text(sl, desc, 0.42, top + 0.35, 9.2, 0.28, size=9, color=GRAY)
        top += 0.85

    # Firma y footer
    _add_rect(sl, 0.25, 6.65, 9.5, 0.65, RGBColor(10, 14, 40))
    _add_text(sl,
              f"BizLens AI  ·  ERP Analítico Enterprise  ·  {empresa_nombre or 'BizLens'}  ·  "
              f"{MESES.get(mes, mes)} {anio}  ·  Generado el {datetime.now().strftime('%d/%m/%Y %H:%M')}",
              0.3, 6.75, 9.5, 0.4, size=8, color=GRAY, italic=True, align=PP_ALIGN.CENTER)
    return sl


# ─────────────────────────────────────────────────────────────────────────────
# Endpoint Premium
# ─────────────────────────────────────────────────────────────────────────────

class PremiumReportRequest(BaseModel):
    mes: int
    anio: int
    empresa_nombre: Optional[str] = "BizLens Manufacturing"
    incluir_finanzas: bool = True
    incluir_produccion: bool = True
    incluir_costos: bool = True
    incluir_alertas: bool = True
    incluir_conclusiones_ia: bool = True


@router.post("/pptx-premium")
async def generate_pptx_premium(
    req: PremiumReportRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    ⭐ Genera una presentación ejecutiva PREMIUM de hasta 8 slides.

    Diferencias con /pptx estándar:
    - Slide 1: Portada con branding avanzado y badge de estado
    - Slide 2: KPI cards con delta vs período anterior y colores semáforo
    - Slide 3: Gráfico multi-series Ingresos/Costos/Ganancia + margen y punto equilibrio
    - Slide 4: Gauge OEE semicircular + operativos
    - Slide 5: Cascada de costos + torta de composición desde CostEngine
    - Slide 6: Alertas con semáforo y contadores por severidad
    - Slide 7: Conclusiones narrativas profundas de Gemini + recomendaciones
    - Slide 8: Próximos pasos y cierre con firma corporativa
    """
    try:
        # ── 1. Obtener datos del período actual ────────────────────────────────
        kpis_dict = {}
        kpis_ant_dict = {}
        alertas = []
        recomendaciones = []
        diagnostico = ""
        guia_datos = []
        cost_data = {}

        # KPIs período actual
        try:
            kpi_eng = KPIEngine(db, current_user.tenant_id, req.mes, req.anio)
            kpi_result = kpi_eng.compute_all()
            raw_kpis = kpi_result.get("kpis", {})
            for k, v in raw_kpis.items():
                if hasattr(v, "disponible"):
                    kpis_dict[k] = {
                        "nombre": v.nombre, "valor": v.valor, "unidad": v.unidad,
                        "categoria": v.categoria, "disponible": v.disponible,
                        "estado": v.estado, "objetivo": v.objetivo,
                    }
                else:
                    kpis_dict[k] = v
            guia_datos = kpi_result.get("guia_datos", [])
        except Exception as e:
            print(f"[PPTX-Premium] KPIEngine actual error: {e}")

        # KPIs período anterior (para deltas)
        try:
            mes_ant = req.mes - 1 if req.mes > 1 else 12
            anio_ant = req.anio if req.mes > 1 else req.anio - 1
            kpi_eng_ant = KPIEngine(db, current_user.tenant_id, mes_ant, anio_ant)
            kpi_ant_result = kpi_eng_ant.compute_all()
            for k, v in kpi_ant_result.get("kpis", {}).items():
                if hasattr(v, "disponible"):
                    kpis_ant_dict[k] = {"valor": v.valor, "unidad": v.unidad}
                else:
                    kpis_ant_dict[k] = v
        except Exception as e:
            print(f"[PPTX-Premium] KPIEngine anterior error: {e}")

        # Intelligence Engine
        try:
            intel = IntelligenceEngine({"kpis": kpis_dict}, {"kpis": kpis_ant_dict}, None)
            intel_result = intel.analyze()
            alertas = intel_result.get("alertas", [])
            recomendaciones = intel_result.get("recomendaciones", [])
            diagnostico = intel_result.get("diagnostico", "")
        except Exception as e:
            print(f"[PPTX-Premium] IntelligenceEngine error: {e}")

        # CostEngine para desglose real
        if req.incluir_costos:
            try:
                cost_eng = CostEngine(db, current_user.tenant_id, req.mes, req.anio)
                cost_breakdown = cost_eng.compute_cost_breakdown()
                if cost_breakdown:
                    cost_data = cost_breakdown if isinstance(cost_breakdown, dict) else {}
            except Exception as e:
                print(f"[PPTX-Premium] CostEngine error: {e}")

        # Conclusiones IA enriquecidas (prompt completo)
        if req.incluir_conclusiones_ia:
            try:
                mes_label = MESES_ES.get(req.mes, str(req.mes))
                kpis_txt = "\n".join([
                    f"- {v.get('nombre','')}: {v.get('valor','N/A')} {v.get('unidad','')} "
                    f"(estado: {v.get('estado','N/A')}, objetivo: {v.get('objetivo','N/A')})"
                    for v in kpis_dict.values() if isinstance(v, dict) and v.get("disponible")
                ]) or "Sin datos de KPIs"
                alertas_txt = "\n".join([
                    f"- [{a.get('severidad','').upper()}] {a.get('titulo','')}: {a.get('descripcion','')}"
                    for a in alertas[:5]
                ]) or "Sin alertas críticas"

                prompt_ia = f"""Sos un consultor senior de operaciones industriales analizando los resultados reales de {req.empresa_nombre} para {mes_label} {req.anio}.

DATOS REALES DE KPIs:
{kpis_txt}

ALERTAS ACTIVAS:
{alertas_txt}

Generá un diagnóstico ejecutivo CONCISO y ACCIONABLE (máximo 350 palabras).
Incluí: estado general, causas raíz de las principales desviaciones, y 2 oportunidades concretas de mejora.
NO inventes datos. Si un KPI no está disponible, no lo menciones.
Respondé SOLO en español, en prosa corrida (sin markdown ni bullets)."""

                from langchain_google_genai import ChatGoogleGenerativeAI
                llm = ChatGoogleGenerativeAI(
                    model="gemini-2.0-flash",
                    google_api_key=os.environ.get("GEMINI_API_KEY", ""),
                    temperature=0.3,
                )
                resp = llm.invoke(prompt_ia)
                diagnostico = resp.content if hasattr(resp, "content") else str(resp)
            except Exception as e:
                print(f"[PPTX-Premium] IA conclusions error: {e}")

        # ── 2. Construir presentación ──────────────────────────────────────────
        prs = Presentation()
        prs.slide_width  = Inches(10)
        prs.slide_height = Inches(7.5)

        estado_general = "bueno"
        criticas_count = sum(1 for a in alertas if a.get("severidad") == "critico")
        advertencias_count = sum(1 for a in alertas if a.get("severidad") == "advertencia")
        if criticas_count > 0:
            estado_general = "critico"
        elif advertencias_count >= 2:
            estado_general = "advertencia"

        # Slide 1 — Portada Premium
        _premium_slide_portada(prs, req.mes, req.anio,
                                req.empresa_nombre, estado_general)

        # Slide 2 — Resumen con KPI cards + deltas
        _premium_slide_resumen_ejecutivo(prs, kpis_dict, kpis_ant_dict)

        # Slide 3 — Análisis Financiero
        if req.incluir_finanzas:
            _premium_slide_analisis_financiero(prs, kpis_dict, kpis_ant_dict)

        # Slide 4 — Producción y OEE
        if req.incluir_produccion:
            _premium_slide_produccion_oee(prs, kpis_dict)

        # Slide 5 — Costos
        if req.incluir_costos:
            _premium_slide_costos(prs, kpis_dict, cost_data)

        # Slide 6 — Alertas con semáforo
        if req.incluir_alertas:
            _premium_slide_alertas_semaforo(prs, alertas)

        # Slide 7 — Conclusiones IA
        if req.incluir_conclusiones_ia:
            _premium_slide_conclusiones_ia(prs, diagnostico, recomendaciones)

        # Slide 8 — Próximos pasos y cierre
        _premium_slide_proximos_pasos(prs, kpis_dict, guia_datos,
                                       req.empresa_nombre, req.mes, req.anio)

        # ── 3. Exportar ────────────────────────────────────────────────────────
        pptx_stream = io.BytesIO()
        prs.save(pptx_stream)
        pptx_stream.seek(0)

        mes_label = MESES.get(req.mes, req.mes)
        filename = f"BizLens_Executive_Premium_{mes_label}_{req.anio}.pptx"
        n_slides = len(prs.slides)

        return StreamingResponse(
            pptx_stream,
            media_type="application/vnd.openxmlformats-officedocument.presentationml.presentation",
            headers={
                "Content-Disposition": f"attachment; filename={filename}",
                "X-Premium": "true",
                "X-Slides-Count": str(n_slides),
            }
        )

    except Exception as e:
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Error PPT Premium: {str(e)}")


# ═════════════════════════════════════════════════════════════════════════════
# 🚀 ENDPOINTS ASYNC — Celery + Redis
# ═════════════════════════════════════════════════════════════════════════════

class AsyncReportRequest(BaseModel):
    mes: int
    anio: int
    empresa_nombre: Optional[str] = "BizLens Manufacturing"
    incluir_finanzas: bool = True
    incluir_produccion: bool = True
    incluir_costos: bool = True
    incluir_alertas: bool = True
    incluir_conclusiones_ia: bool = True


@router.post("/pptx-premium-async")
async def generate_pptx_premium_async(
    req: AsyncReportRequest,
    current_user: User = Depends(get_current_user),
):
    """
    🚀 Versión asíncrona del PPT Premium.

    Encola la generación en Celery y devuelve un task_id inmediatamente.
    El cliente puede hacer polling en GET /api/reports/task-status/{task_id}
    para obtener el resultado cuando esté listo.

    Ventaja: el endpoint responde en <100ms aunque el PPT tarde 30-60s
    (útil cuando hay muchos tenants procesando simultáneamente).
    """
    try:
        from app.tasks.report_tasks import generate_premium_pptx_async

        task = generate_premium_pptx_async.apply_async(
            kwargs={
                "tenant_id": current_user.tenant_id,
                "user_id": current_user.id,
                "mes": req.mes,
                "anio": req.anio,
                "empresa_nombre": req.empresa_nombre or current_user.empresa or "BizLens",
                "opciones": {
                    "incluir_finanzas":       req.incluir_finanzas,
                    "incluir_produccion":     req.incluir_produccion,
                    "incluir_costos":         req.incluir_costos,
                    "incluir_alertas":        req.incluir_alertas,
                    "incluir_conclusiones_ia": req.incluir_conclusiones_ia,
                },
            },
            queue="reports",
        )

        return {
            "task_id":    task.id,
            "status":     "queued",
            "message":    "PPT Premium en proceso. Consultá el estado en /api/reports/task-status/{task_id}",
            "poll_url":   f"/api/reports/task-status/{task.id}",
            "mes":        req.mes,
            "anio":       req.anio,
        }

    except Exception as e:
        # Si Celery/Redis no está disponible, degradamos gracefully al endpoint síncrono
        raise HTTPException(
            status_code=503,
            detail=(
                f"Cola de tareas no disponible: {str(e)}. "
                "Usá POST /api/reports/pptx-premium para generación síncrona."
            ),
        )


@router.get("/task-status/{task_id}")
async def get_task_status(
    task_id: str,
    current_user: User = Depends(get_current_user),
):
    """
    Consulta el estado de una tarea Celery por su ID.

    Estados posibles:
      - PENDING   : En cola, esperando worker disponible
      - STARTED   : El worker la está procesando
      - SUCCESS   : Completada. El resultado incluye base64_content para descarga.
      - FAILURE   : Falló. El resultado incluye el error.
      - RETRY     : Siendo reintentada
    """
    try:
        from celery.result import AsyncResult

        from app.celery_app import celery_app

        result = AsyncResult(task_id, app=celery_app)

        response = {
            "task_id": task_id,
            "status":  result.state,
            "ready":   result.ready(),
        }

        if result.successful():
            task_result = result.result or {}
            response.update({
                "filename":      task_result.get("filename"),
                "slides_count":  task_result.get("slides_count"),
                "base64_content": task_result.get("base64_content"),  # para descarga
            })
        elif result.failed():
            response["error"] = str(result.result)
        elif result.state in ("STARTED", "RETRY"):
            # Progreso si la tarea lo reporta
            info = result.info or {}
            response["progress"] = info.get("progress", 0)
            response["current_step"] = info.get("step", "procesando")

        return response

    except Exception as e:
        raise HTTPException(status_code=503, detail=f"Error consultando estado de tarea: {str(e)}")


# ──────────────────────────────────────────────────────────────────────────────
# Executive Intelligence Engine — Fase 4.5
# ──────────────────────────────────────────────────────────────────────────────

from ..services.executive_service import (
    calc_mom_comparison,
    calc_qoq_comparison,
    calc_yoy_comparison,
    generate_executive_pdf,
    generate_executive_pptx,
)


class ExecutiveReportRequest(BaseModel):
    periodo: Optional[str] = None
    conclusiones: Optional[str] = None
    recomendaciones: Optional[List[str]] = []
    incluir_kpis: bool = True


def _build_executive_data(body: ExecutiveReportRequest, db: Session, tenant_id: int) -> dict:
    """Construye el payload de datos para los generadores de reportes."""
    from ..models import KPIDefinition, KPISnapshot
    from ..services.rules_service import get_active_alerts

    kpis_data = []
    if body.incluir_kpis:
        try:
            alerts = get_active_alerts(db, tenant_id)
            kpis_data = [
                {
                    "nombre":       a.get("kpi", {}).get("nombre", "KPI"),
                    "area":         a.get("kpi", {}).get("area", ""),
                    "icono":        a.get("kpi", {}).get("icono", "📊"),
                    "valor_actual": a.get("valor_actual"),
                    "unidad":       a.get("kpi", {}).get("unidad", ""),
                    "nivel":        a.get("nivel", "verde"),
                }
                for a in alerts
            ]
        except Exception:
            pass

    from ..models import Tenant
    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    tenant_name = tenant.nombre if tenant else "Mi Empresa"

    return {
        "periodo": body.periodo or "Período actual",
        "kpis": kpis_data,
        "conclusiones": body.conclusiones or "Reporte generado automáticamente por BizLens AI.",
        "recomendaciones": body.recomendaciones or [],
    }, tenant_name


@router.post("/executive/pdf")
def generate_pdf_executive(
    body: ExecutiveReportRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("gerente")),
):
    """Genera y descarga un reporte ejecutivo en PDF."""
    tenant_id = get_tenant_context() or current_user.tenant_id
    data, tenant_name = _build_executive_data(body, db, tenant_id)

    try:
        pdf_bytes = generate_executive_pdf(data, tenant_name)
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))

    filename = f"reporte_ejecutivo_{datetime.now().strftime('%Y%m%d')}.pdf"
    return StreamingResponse(
        iter([pdf_bytes]),
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.post("/executive/pptx")
def generate_pptx_executive(
    body: ExecutiveReportRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("gerente")),
):
    """Genera y descarga un reporte ejecutivo en PowerPoint."""
    tenant_id = get_tenant_context() or current_user.tenant_id
    data, tenant_name = _build_executive_data(body, db, tenant_id)

    try:
        pptx_bytes = generate_executive_pptx(data, tenant_name)
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))

    filename = f"reporte_ejecutivo_{datetime.now().strftime('%Y%m%d')}.pptx"
    ct = "application/vnd.openxmlformats-officedocument.presentationml.presentation"
    return StreamingResponse(
        iter([pptx_bytes]),
        media_type=ct,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/historical/mom")
def historical_mom(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("gerente", "operario")),
):
    """Comparativa Mes a Mes de los KPIs del tenant."""
    tenant_id = get_tenant_context() or current_user.tenant_id
    return calc_mom_comparison(db, tenant_id)


@router.get("/historical/qoq")
def historical_qoq(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("gerente", "operario")),
):
    """Comparativa Trimestre a Trimestre de los KPIs del tenant."""
    tenant_id = get_tenant_context() or current_user.tenant_id
    return calc_qoq_comparison(db, tenant_id)


@router.get("/historical/yoy")
def historical_yoy(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("gerente", "operario")),
):
    """Comparativa Año a Año de los KPIs del tenant."""
    tenant_id = get_tenant_context() or current_user.tenant_id
    return calc_yoy_comparison(db, tenant_id)


# ──────────────────────────────────────────────────────────────────────────────
# Executive Intelligence Engine — UI-facing endpoints (Fase 4.5)
# ──────────────────────────────────────────────────────────────────────────────

@router.get("/executive/summary")
def executive_summary(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("gerente", "operario")),
):
    """
    Resumen ejecutivo completo: evaluación de todos los KPIs activos del tenant
    con nivel de alerta, valor actual y mensaje. Usa el Business Rules Engine.
    """
    from ..models import FactDinamica, KPIDefinition, Tenant
    from ..routers.rules_router import NIVEL_COLORS, _evaluate_threshold, _get_kpi_level

    tenant_id = get_tenant_context() or current_user.tenant_id
    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()

    kpis = (
        db.query(KPIDefinition)
        .filter(KPIDefinition.tenant_id == tenant_id, KPIDefinition.activo == True)
        .order_by(KPIDefinition.area, KPIDefinition.nombre)
        .all()
    )

    resultados = []
    for kpi in kpis:
        valor_actual = None
        if kpi.columna_fuente:
            try:
                rows = (
                    db.query(FactDinamica.datos)
                    .filter(FactDinamica.tenant_id == tenant_id)
                    .limit(2000)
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
                    agg = kpi.agregacion
                    if agg == "sum":     valor_actual = sum(values)
                    elif agg == "avg":   valor_actual = sum(values) / len(values)
                    elif agg == "count": valor_actual = float(len(values))
                    elif agg == "max":   valor_actual = max(values)
                    elif agg == "min":   valor_actual = min(values)
            except Exception:
                pass

        if valor_actual is not None:
            level_info = _get_kpi_level(valor_actual, kpi)
        else:
            level_info = {"nivel": "sin_datos", "mensaje": "Sin datos disponibles", "color": "#6b7280"}

        resultados.append({
            "kpi": {
                "id":     kpi.id,
                "nombre": kpi.nombre,
                "area":   kpi.area or "General",
                "icono":  kpi.icono or "📊",
                "unidad": kpi.unidad or "",
            },
            "valor_actual": valor_actual,
            **level_info,
        })

    alertas_criticas = [r for r in resultados if r["nivel"] == "rojo"]

    return {
        "tenant":          tenant.nombre if tenant else "Mi Empresa",
        "generado_en":     datetime.now().isoformat(),
        "kpis_resumen":    resultados,
        "alertas_criticas": alertas_criticas,
        "recomendaciones_ia": None,
    }


class ExecutiveGenerateRequest(BaseModel):
    formato: str = "pdf"           # "pdf" | "pptx"
    kpi_ids: Optional[List[int]] = None
    notas_adicionales: Optional[str] = None


@router.post("/executive/generate")
def executive_generate(
    body: ExecutiveGenerateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("gerente")),
):
    """
    Genera y descarga el reporte ejecutivo en PDF o PPTX.
    Admite filtrar KPIs específicos y notas adicionales.
    """
    from ..models import FactDinamica, KPIDefinition, Tenant
    from ..routers.rules_router import _get_kpi_level

    tenant_id = get_tenant_context() or current_user.tenant_id
    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    tenant_name = tenant.nombre if tenant else "Mi Empresa"

    # Obtener KPIs (filtrar por ids si se especifican)
    q = db.query(KPIDefinition).filter(
        KPIDefinition.tenant_id == tenant_id,
        KPIDefinition.activo == True,
    )
    if body.kpi_ids:
        q = q.filter(KPIDefinition.id.in_(body.kpi_ids))
    kpis = q.all()

    kpis_data = []
    for kpi in kpis:
        valor_actual = None
        if kpi.columna_fuente:
            try:
                rows = db.query(FactDinamica.datos).filter(
                    FactDinamica.tenant_id == tenant_id
                ).limit(2000).all()
                values = [
                    float(d[kpi.columna_fuente])
                    for (d,) in rows
                    if isinstance(d, dict) and kpi.columna_fuente in d
                    and d[kpi.columna_fuente] is not None
                ]
                if values:
                    agg = kpi.agregacion
                    if agg == "sum":     valor_actual = sum(values)
                    elif agg == "avg":   valor_actual = sum(values) / len(values)
                    elif agg == "count": valor_actual = float(len(values))
                    elif agg == "max":   valor_actual = max(values)
                    elif agg == "min":   valor_actual = min(values)
            except Exception:
                pass

        level_info = _get_kpi_level(valor_actual, kpi) if valor_actual is not None else {
            "nivel": "sin_datos", "mensaje": "Sin datos", "color": "#6b7280"
        }
        kpis_data.append({
            "nombre":       kpi.nombre,
            "area":         kpi.area or "General",
            "icono":        kpi.icono or "📊",
            "valor_actual": valor_actual,
            "unidad":       kpi.unidad or "",
            "nivel":        level_info["nivel"],
        })

    data = {
        "periodo":        f"Reporte {datetime.now().strftime('%B %Y')}",
        "kpis":           kpis_data,
        "conclusiones":   body.notas_adicionales or "Reporte generado por BizLens AI.",
        "recomendaciones": [],
    }

    fmt = (body.formato or "pdf").lower()
    try:
        if fmt == "pptx":
            file_bytes = generate_executive_pptx(data, tenant_name)
            ct = "application/vnd.openxmlformats-officedocument.presentationml.presentation"
            ext = "pptx"
        else:
            file_bytes = generate_executive_pdf(data, tenant_name)
            ct = "application/pdf"
            ext = "pdf"
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))

    filename = f"reporte_ejecutivo_{datetime.now().strftime('%Y%m%d')}.{ext}"
    return StreamingResponse(
        iter([file_bytes]),
        media_type=ct,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/comparativa/{tipo}")
def comparativa_kpi(
    tipo: str,
    kpi_id: int,
    periodos: int = 6,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("gerente", "operario")),
):
    """
    Comparativa histórica MoM / QoQ / YoY para un KPI específico.
    tipo: 'mom' | 'qoq' | 'yoy'
    kpi_id: ID del KPI
    periodos: número de periodos a comparar
    """
    from ..models import KPIDefinition, KPISnapshot

    if tipo not in ("mom", "qoq", "yoy"):
        raise HTTPException(status_code=400, detail="tipo debe ser 'mom', 'qoq' o 'yoy'")

    tenant_id = get_tenant_context() or current_user.tenant_id

    # Verificar que el KPI pertenece al tenant
    kpi = db.query(KPIDefinition).filter(
        KPIDefinition.id == kpi_id,
        KPIDefinition.tenant_id == tenant_id,
    ).first()
    if not kpi:
        raise HTTPException(status_code=404, detail="KPI no encontrado")

    # Obtener snapshots ordenados por fecha
    snapshots = (
        db.query(KPISnapshot)
        .filter(KPISnapshot.kpi_id == kpi_id)
        .order_by(KPISnapshot.fecha.desc())
        .limit(periodos * 3)  # margen extra
        .all()
    )

    if not snapshots:
        return {"kpi_id": kpi_id, "kpi_nombre": kpi.nombre, "tipo": tipo, "comparativa": []}

    # Agrupar por período
    from collections import defaultdict

    def get_label(fecha, tipo):
        if tipo == "mom":
            return fecha.strftime("%b %Y")
        elif tipo == "qoq":
            q = (fecha.month - 1) // 3 + 1
            return f"Q{q} {fecha.year}"
        else:  # yoy
            return str(fecha.year)

    grouped: dict = defaultdict(list)
    for snap in snapshots:
        if snap.fecha:
            label = get_label(snap.fecha, tipo)
            grouped[label].append(float(snap.valor or 0))

    # Calcular agregado por período
    result_pairs = []
    for label, vals in grouped.items():
        if kpi.agregacion == "sum":  agg_val = sum(vals)
        elif kpi.agregacion == "avg": agg_val = sum(vals) / len(vals)
        elif kpi.agregacion == "max": agg_val = max(vals)
        elif kpi.agregacion == "min": agg_val = min(vals)
        else: agg_val = sum(vals)
        result_pairs.append((label, round(agg_val, 2)))

    # Limitar y ordenar  (los más recientes primero del query, invertir para ASC)
    result_pairs = list(reversed(result_pairs[:periodos]))

    # Calcular variaciones
    comparativa = []
    for i, (label, valor) in enumerate(result_pairs):
        item: dict = {"periodo": label, "valor": valor}
        if i > 0:
            prev = result_pairs[i - 1][1]
            if prev and prev != 0:
                item["variacion_pct"] = round((valor - prev) / abs(prev) * 100, 1)
                item["variacion_abs"] = round(valor - prev, 2)
        comparativa.append(item)

    return {
        "kpi_id":     kpi_id,
        "kpi_nombre": kpi.nombre,
        "kpi_unidad": kpi.unidad,
        "tipo":       tipo,
        "comparativa": comparativa,
    }
