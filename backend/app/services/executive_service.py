"""
app/services/executive_service.py — Executive Intelligence Engine (Fase 4.5)

Genera reportes ejecutivos en PDF y PowerPoint.
Calcula comparativas históricas MoM/QoQ/YoY desde KPISnapshot.
"""
from __future__ import annotations

import io
import logging
from datetime import date, datetime, timedelta
from typing import Optional

from sqlalchemy import func
from sqlalchemy.orm import Session

logger = logging.getLogger(__name__)


# ──────────────────────────────────────────────────────────────────────────────
# PDF con ReportLab
# ──────────────────────────────────────────────────────────────────────────────

def generate_executive_pdf(data: dict, tenant_name: str) -> bytes:
    """
    Genera un PDF ejecutivo con KPIs y conclusiones.

    Args:
        data: dict con claves: kpis (list), conclusiones (str), periodo (str)
        tenant_name: nombre de la empresa para portada

    Returns:
        Bytes del PDF generado.
    """
    try:
        from reportlab.lib.colors import HexColor
        from reportlab.lib.enums import TA_CENTER, TA_LEFT
        from reportlab.lib.pagesizes import A4
        from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
        from reportlab.lib.units import cm
        from reportlab.platypus import (
            HRFlowable,
            Paragraph,
            SimpleDocTemplate,
            Spacer,
            Table,
            TableStyle,
        )

        buffer = io.BytesIO()
        doc = SimpleDocTemplate(buffer, pagesize=A4,
                                rightMargin=2*cm, leftMargin=2*cm,
                                topMargin=2*cm, bottomMargin=2*cm)
        story = []
        styles = getSampleStyleSheet()

        # Colores corporativos
        PRIMARY   = HexColor("#4F46E5")
        SECONDARY = HexColor("#1e293b")
        HexColor("#06b6d4")

        # Estilos
        title_style = ParagraphStyle("Title", parent=styles["Heading1"],
                                     fontSize=24, textColor=PRIMARY,
                                     alignment=TA_CENTER, spaceAfter=6)
        sub_style   = ParagraphStyle("Sub", parent=styles["Normal"],
                                     fontSize=12, textColor=SECONDARY,
                                     alignment=TA_CENTER, spaceAfter=4)
        section_style = ParagraphStyle("Section", parent=styles["Heading2"],
                                       fontSize=14, textColor=PRIMARY, spaceBefore=16)
        body_style  = ParagraphStyle("Body", parent=styles["Normal"],
                                     fontSize=10, leading=14)

        # ── Portada ──
        story.append(Spacer(1, 2*cm))
        story.append(Paragraph("REPORTE EJECUTIVO", title_style))
        story.append(Paragraph(tenant_name, sub_style))
        story.append(Paragraph(f"Período: {data.get('periodo', 'N/A')}", sub_style))
        story.append(Paragraph(f"Generado: {datetime.now().strftime('%d/%m/%Y %H:%M')}", sub_style))
        story.append(Spacer(1, 1*cm))
        story.append(HRFlowable(width="100%", thickness=2, color=PRIMARY))
        story.append(Spacer(1, 1*cm))

        # ── Sección KPIs ──
        story.append(Paragraph("Indicadores Clave de Desempeño (KPIs)", section_style))
        story.append(Spacer(1, 0.3*cm))

        kpis = data.get("kpis", [])
        if kpis:
            table_data = [["KPI", "Área", "Valor", "Unidad", "Estado"]]
            for kpi in kpis:
                table_data.append([
                    kpi.get("nombre", ""),
                    kpi.get("area", "—"),
                    str(kpi.get("valor_actual", "N/D")),
                    kpi.get("unidad", ""),
                    kpi.get("nivel", "—").upper(),
                ])
            t = Table(table_data, colWidths=[5*cm, 3*cm, 3*cm, 2*cm, 3*cm])
            t.setStyle(TableStyle([
                ("BACKGROUND", (0, 0), (-1, 0), PRIMARY),
                ("TEXTCOLOR",  (0, 0), (-1, 0), HexColor("#ffffff")),
                ("FONTSIZE",   (0, 0), (-1, 0), 10),
                ("FONTSIZE",   (0, 1), (-1, -1), 9),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [HexColor("#f8fafc"), HexColor("#ffffff")]),
                ("GRID", (0, 0), (-1, -1), 0.5, HexColor("#e2e8f0")),
                ("ALIGN", (0, 0), (-1, -1), "CENTER"),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("TOPPADDING", (0, 0), (-1, -1), 6),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
            ]))
            story.append(t)
        else:
            story.append(Paragraph("No hay KPIs configurados para este período.", body_style))

        story.append(Spacer(1, 1*cm))

        # ── Conclusiones ──
        story.append(Paragraph("Conclusiones y Recomendaciones", section_style))
        story.append(HRFlowable(width="100%", thickness=1, color=HexColor("#e2e8f0")))
        story.append(Spacer(1, 0.3*cm))
        conclusiones = data.get("conclusiones", "Sin conclusiones generadas para este período.")
        story.append(Paragraph(conclusiones, body_style))

        # ── Recomendaciones ──
        recomendaciones = data.get("recomendaciones", [])
        if recomendaciones:
            story.append(Spacer(1, 0.5*cm))
            story.append(Paragraph("Recomendaciones Estratégicas", section_style))
            for i, rec in enumerate(recomendaciones, 1):
                story.append(Paragraph(f"{i}. {rec}", body_style))

        doc.build(story)
        return buffer.getvalue()

    except ImportError:
        logger.error("reportlab no está instalado. Ejecuta: pip install reportlab")
        raise RuntimeError("reportlab no disponible. Instala: pip install reportlab>=4.0.0")


# ──────────────────────────────────────────────────────────────────────────────
# PowerPoint con python-pptx
# ──────────────────────────────────────────────────────────────────────────────

def generate_executive_pptx(data: dict, tenant_name: str) -> bytes:
    """
    Genera una presentación PowerPoint ejecutiva.

    Returns:
        Bytes del archivo .pptx
    """
    try:
        from pptx import Presentation
        from pptx.dml.color import RGBColor
        from pptx.enum.text import PP_ALIGN
        from pptx.util import Emu, Inches, Pt

        prs = Presentation()
        prs.slide_width  = Inches(13.33)
        prs.slide_height = Inches(7.5)

        COLOR_BG   = RGBColor(0x0f, 0x17, 0x2a)   # Azul muy oscuro
        COLOR_PRIM = RGBColor(0x4F, 0x46, 0xE5)   # Indigo
        COLOR_WHITE = RGBColor(0xFF, 0xFF, 0xFF)
        COLOR_GRAY  = RGBColor(0x94, 0xa3, 0xb8)

        blank_layout = prs.slide_layouts[6]   # Completely blank

        def _set_bg(slide, color: RGBColor):
            from lxml import etree
            from pptx.oxml.ns import qn
            bg = slide.background
            fill = bg.fill
            fill.solid()
            fill.fore_color.rgb = color

        def _add_textbox(slide, text: str, left, top, width, height,
                         font_size=18, bold=False, color: RGBColor = COLOR_WHITE,
                         align=PP_ALIGN.LEFT):
            txBox = slide.shapes.add_textbox(Inches(left), Inches(top), Inches(width), Inches(height))
            tf = txBox.text_frame
            tf.word_wrap = True
            p = tf.paragraphs[0]
            p.alignment = align
            run = p.add_run()
            run.text = text
            run.font.size = Pt(font_size)
            run.font.bold = bold
            run.font.color.rgb = color

        # ── Slide 1: Portada ──
        slide1 = prs.slides.add_slide(blank_layout)
        _set_bg(slide1, COLOR_BG)
        _add_textbox(slide1, "REPORTE EJECUTIVO", 1, 2, 11, 1.2,
                     font_size=36, bold=True, align=PP_ALIGN.CENTER)
        _add_textbox(slide1, tenant_name, 1, 3.3, 11, 0.8,
                     font_size=24, color=COLOR_PRIM, align=PP_ALIGN.CENTER)
        _add_textbox(slide1, f"Período: {data.get('periodo', 'N/A')}", 1, 4.2, 11, 0.6,
                     font_size=16, color=COLOR_GRAY, align=PP_ALIGN.CENTER)
        _add_textbox(slide1, f"Generado: {datetime.now().strftime('%d/%m/%Y')}", 1, 4.9, 11, 0.5,
                     font_size=12, color=COLOR_GRAY, align=PP_ALIGN.CENTER)

        # ── Slide 2: KPIs ──
        slide2 = prs.slides.add_slide(blank_layout)
        _set_bg(slide2, COLOR_BG)
        _add_textbox(slide2, "Indicadores Clave de Desempeño", 0.5, 0.3, 12, 0.8,
                     font_size=24, bold=True)

        kpis = data.get("kpis", [])
        y_pos = 1.3
        for kpi in kpis[:8]:  # máx 8 en una slide
            icono = kpi.get("icono", "📊")
            nombre = kpi.get("nombre", "")
            valor = kpi.get("valor_actual", "N/D")
            unidad = kpi.get("unidad", "")
            nivel = kpi.get("nivel", "verde")
            nivel_color = COLOR_PRIM
            if nivel == "rojo":
                nivel_color = RGBColor(0xEF, 0x44, 0x44)
            elif nivel == "amarillo":
                nivel_color = RGBColor(0xEA, 0xB3, 0x08)

            _add_textbox(slide2, f"{icono} {nombre}", 0.5, y_pos, 6, 0.5, font_size=14, bold=True)
            _add_textbox(slide2, f"{valor} {unidad}", 7, y_pos, 5, 0.5,
                         font_size=14, color=nivel_color, align=PP_ALIGN.RIGHT)
            y_pos += 0.7

        # ── Slide 3: Conclusiones ──
        slide3 = prs.slides.add_slide(blank_layout)
        _set_bg(slide3, COLOR_BG)
        _add_textbox(slide3, "Conclusiones y Recomendaciones", 0.5, 0.3, 12, 0.8,
                     font_size=24, bold=True)

        conclusiones = data.get("conclusiones", "Sin conclusiones para este período.")
        _add_textbox(slide3, conclusiones, 0.5, 1.3, 12, 2.5,
                     font_size=13, color=COLOR_GRAY)

        recomendaciones = data.get("recomendaciones", [])
        y_rec = 4.0
        for i, rec in enumerate(recomendaciones[:4], 1):
            _add_textbox(slide3, f"{i}. {rec}", 0.5, y_rec, 12, 0.7, font_size=12)
            y_rec += 0.8

        buffer = io.BytesIO()
        prs.save(buffer)
        return buffer.getvalue()

    except ImportError:
        logger.error("python-pptx no está instalado. Ejecuta: pip install python-pptx")
        raise RuntimeError("python-pptx no disponible. Instala: pip install python-pptx>=0.6.23")


# ──────────────────────────────────────────────────────────────────────────────
# Comparativas históricas
# ──────────────────────────────────────────────────────────────────────────────

def _calc_period_comparison(db: Session, tenant_id: int, current_start: date,
                             current_end: date, prev_start: date, prev_end: date) -> dict:
    """Calcula comparativa entre dos períodos usando KPISnapshot."""
    from ..models import KPISnapshot

    def _get_snapshots(start: date, end: date):
        return (
            db.query(KPISnapshot)
            .filter(
                KPISnapshot.tenant_id == tenant_id,
                KPISnapshot.fecha >= start,
                KPISnapshot.fecha <= end,
            )
            .all()
        )

    current = _get_snapshots(current_start, current_end)
    previous = _get_snapshots(prev_start, prev_end)

    def _aggregate(snapshots):
        result = {}
        for s in snapshots:
            key = s.nombre_kpi
            if key not in result:
                result[key] = []
            try:
                result[key].append(float(s.valor))
            except (TypeError, ValueError):
                pass
        return {k: sum(v) / len(v) for k, v in result.items() if v}

    curr_agg = _aggregate(current)
    prev_agg = _aggregate(previous)

    comparativa = {}
    all_keys = set(curr_agg.keys()) | set(prev_agg.keys())
    for key in all_keys:
        curr_val = curr_agg.get(key)
        prev_val = prev_agg.get(key)
        change_pct = None
        if curr_val is not None and prev_val and prev_val != 0:
            change_pct = round(((curr_val - prev_val) / abs(prev_val)) * 100, 2)
        comparativa[key] = {
            "current": curr_val,
            "previous": prev_val,
            "change_pct": change_pct,
        }
    return comparativa


def calc_mom_comparison(db: Session, tenant_id: int) -> dict:
    """Comparativa Mes a Mes (Month over Month)."""
    today = date.today()
    curr_start = today.replace(day=1)
    prev_end   = curr_start - timedelta(days=1)
    prev_start = prev_end.replace(day=1)
    data = _calc_period_comparison(db, tenant_id, curr_start, today, prev_start, prev_end)
    return {
        "tipo": "MoM",
        "periodo_actual": {"inicio": curr_start.isoformat(), "fin": today.isoformat()},
        "periodo_anterior": {"inicio": prev_start.isoformat(), "fin": prev_end.isoformat()},
        "comparativa": data,
    }


def calc_qoq_comparison(db: Session, tenant_id: int) -> dict:
    """Comparativa Trimestre a Trimestre (Quarter over Quarter)."""
    today = date.today()
    q_month = ((today.month - 1) // 3) * 3 + 1
    curr_start = today.replace(month=q_month, day=1)
    prev_end   = curr_start - timedelta(days=1)
    prev_q_month = ((prev_end.month - 1) // 3) * 3 + 1
    prev_start = prev_end.replace(month=prev_q_month, day=1)
    data = _calc_period_comparison(db, tenant_id, curr_start, today, prev_start, prev_end)
    return {
        "tipo": "QoQ",
        "periodo_actual": {"inicio": curr_start.isoformat(), "fin": today.isoformat()},
        "periodo_anterior": {"inicio": prev_start.isoformat(), "fin": prev_end.isoformat()},
        "comparativa": data,
    }


def calc_yoy_comparison(db: Session, tenant_id: int) -> dict:
    """Comparativa Año a Año (Year over Year)."""
    today = date.today()
    curr_start = today.replace(month=1, day=1)
    prev_start = curr_start.replace(year=curr_start.year - 1)
    prev_end   = curr_start - timedelta(days=1)
    data = _calc_period_comparison(db, tenant_id, curr_start, today, prev_start, prev_end)
    return {
        "tipo": "YoY",
        "periodo_actual": {"inicio": curr_start.isoformat(), "fin": today.isoformat()},
        "periodo_anterior": {"inicio": prev_start.isoformat(), "fin": prev_end.isoformat()},
        "comparativa": data,
    }
