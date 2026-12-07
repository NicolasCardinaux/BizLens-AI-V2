"""
Intelligence Engine — Motor de Inteligencia Operativa
BizLens AI | ERP Analítico

Genera automáticamente:
- Alertas inteligentes con comparación vs período anterior
- Diagnósticos narrativos usando los datos reales
- Recomendaciones accionables con impacto estimado
"""

import os
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional


@dataclass
class Alert:
    severidad: str          # critico, advertencia, info
    titulo: str
    descripcion: str
    kpi_afectado: str
    valor_actual: Optional[float]
    valor_anterior: Optional[float]
    desvio_pct: Optional[float]
    unidad: str
    categoria: str


@dataclass
class Recommendation:
    titulo: str
    descripcion: str
    impacto_estimado: str
    kpis_relacionados: List[str]
    prioridad: str          # alta, media, baja


class IntelligenceEngine:
    """
    Motor de inteligencia que interpreta KPIs y genera narrativa ejecutiva.

    Uso:
        engine = IntelligenceEngine(kpis_actual, kpis_anterior, parametros)
        resultado = engine.analyze()
    """

    def __init__(
        self,
        kpis_actual: Dict[str, Any],
        kpis_anterior: Optional[Dict[str, Any]],
        parametros: Any = None,
    ):
        self.kpis_actual = kpis_actual.get("kpis", {})
        self.kpis_anterior = (kpis_anterior or {}).get("kpis", {})
        self.parametros = parametros

    def analyze(self) -> Dict[str, Any]:
        """Punto de entrada principal. Retorna alertas, diagnóstico y recomendaciones."""
        alerts = self._generate_alerts()
        recommendations = self._generate_recommendations(alerts)
        diagnosis = self._generate_diagnosis_text(alerts)

        return {
            "alertas": [self._alert_to_dict(a) for a in alerts],
            "recomendaciones": [self._rec_to_dict(r) for r in recommendations],
            "diagnostico": diagnosis,
            "resumen": self._build_summary(alerts),
        }

    # ─────────────────────────────────────────────────────────────────────────
    # Generación de Alertas
    # ─────────────────────────────────────────────────────────────────────────

    def _generate_alerts(self) -> List[Alert]:
        alerts = []

        for kpi_name, kpi_data in self.kpis_actual.items():
            if not isinstance(kpi_data, object) or not hasattr(kpi_data, "disponible"):
                continue
            if not kpi_data.disponible or kpi_data.valor is None:
                continue

            val_actual = kpi_data.valor
            val_anterior = None

            if kpi_name in self.kpis_anterior:
                prev = self.kpis_anterior[kpi_name]
                if hasattr(prev, "valor") and prev.valor is not None:
                    val_anterior = prev.valor

            desvio_pct = None
            if val_anterior and val_anterior != 0:
                desvio_pct = round((val_actual - val_anterior) / abs(val_anterior) * 100, 1)

            estado = kpi_data.estado

            # Alerta por estado critico
            if estado == "critico":
                alerts.append(Alert(
                    severidad="critico",
                    titulo=f"⚠ {kpi_data.nombre} en nivel crítico",
                    descripcion=kpi_data.interpretacion,
                    kpi_afectado=kpi_name,
                    valor_actual=val_actual,
                    valor_anterior=val_anterior,
                    desvio_pct=desvio_pct,
                    unidad=kpi_data.unidad,
                    categoria=kpi_data.categoria,
                ))

            elif estado == "advertencia":
                alerts.append(Alert(
                    severidad="advertencia",
                    titulo=f"⚡ {kpi_data.nombre} requiere atención",
                    descripcion=kpi_data.interpretacion,
                    kpi_afectado=kpi_name,
                    valor_actual=val_actual,
                    valor_anterior=val_anterior,
                    desvio_pct=desvio_pct,
                    unidad=kpi_data.unidad,
                    categoria=kpi_data.categoria,
                ))

            # Alerta por desvío significativo vs período anterior
            elif val_anterior is not None and desvio_pct is not None:
                # KPIs donde BAJAR es malo (ingresos, OEE, margen, producción)
                kpis_positivos = ["ingresos_totales", "ganancia_bruta", "margen_bruto",
                                  "oee_simplificado", "oee_completo", "disponibilidad",
                                  "produccion_total", "productividad_empleado", "rotacion_inventario"]
                # KPIs donde SUBIR es malo (merma, ausentismo, costos, paradas)
                kpis_negativos = ["tasa_merma", "costos_totales", "ausentismo",
                                  "horas_extra_ratio", "mttr", "dias_inventario", "costo_por_unidad"]

                if kpi_name in kpis_positivos and desvio_pct < -10:
                    alerts.append(Alert(
                        severidad="advertencia",
                        titulo=f"📉 {kpi_data.nombre} bajó {abs(desvio_pct):.1f}%",
                        descripcion=f"Cayó de {val_anterior:.2f} a {val_actual:.2f} {kpi_data.unidad} respecto al período anterior.",
                        kpi_afectado=kpi_name,
                        valor_actual=val_actual,
                        valor_anterior=val_anterior,
                        desvio_pct=desvio_pct,
                        unidad=kpi_data.unidad,
                        categoria=kpi_data.categoria,
                    ))
                elif kpi_name in kpis_negativos and desvio_pct > 15:
                    alerts.append(Alert(
                        severidad="advertencia",
                        titulo=f"📈 {kpi_data.nombre} subió {desvio_pct:.1f}%",
                        descripcion=f"Aumentó de {val_anterior:.2f} a {val_actual:.2f} {kpi_data.unidad} respecto al período anterior.",
                        kpi_afectado=kpi_name,
                        valor_actual=val_actual,
                        valor_anterior=val_anterior,
                        desvio_pct=desvio_pct,
                        unidad=kpi_data.unidad,
                        categoria=kpi_data.categoria,
                    ))

        # Ordenar: críticos primero, luego advertencias
        alerts.sort(key=lambda a: 0 if a.severidad == "critico" else 1)
        return alerts

    # ─────────────────────────────────────────────────────────────────────────
    # Generación de Recomendaciones
    # ─────────────────────────────────────────────────────────────────────────

    def _generate_recommendations(self, alerts: List[Alert]) -> List[Recommendation]:
        recs = []

        # Obtener KPIs actuales en un dict simple
        kpi_vals = {k: v.valor for k, v in self.kpis_actual.items()
                    if hasattr(v, "valor") and v.valor is not None}

        # Recomendación por merma alta
        merma = kpi_vals.get("tasa_merma")
        if merma and merma > 3:
            ingresos = kpi_vals.get("ingresos_totales", 0)
            ahorro_est = round(ingresos * (merma / 100) * 0.4, 2) if ingresos else None
            impacto = f"Reducir merma al 3% podría generar un ahorro estimado de ${ahorro_est:,.2f}/período." if ahorro_est else "Impacto significativo en costos de producción."
            recs.append(Recommendation(
                titulo="Reducir tasa de merma",
                descripcion=f"La tasa de merma actual es {merma:.1f}%. Revisar causas en el proceso productivo: parámetros de máquinas, calidad de materias primas y procedimientos de operación.",
                impacto_estimado=impacto,
                kpis_relacionados=["tasa_merma", "oee_simplificado", "costo_por_unidad"],
                prioridad="alta" if merma > 8 else "media",
            ))

        # Recomendación por OEE bajo
        oee = kpi_vals.get("oee_simplificado") or kpi_vals.get("oee_completo")
        if oee and oee < 70:
            recs.append(Recommendation(
                titulo="Mejorar eficiencia de equipos (OEE)",
                descripcion=f"El OEE está en {oee:.1f}%, por debajo del estándar de 70-85%. Revisar disponibilidad de equipos, velocidad de producción y tasa de calidad.",
                impacto_estimado="Llevar el OEE al 80% puede aumentar la capacidad productiva efectiva un 15-20% sin nuevas inversiones.",
                kpis_relacionados=["oee_simplificado", "oee_completo", "disponibilidad", "tasa_merma"],
                prioridad="alta",
            ))

        # Recomendación por margen bajo
        margen = kpi_vals.get("margen_bruto")
        if margen and margen < 15:
            recs.append(Recommendation(
                titulo="Mejorar margen de rentabilidad",
                descripcion=f"El margen bruto es {margen:.1f}%. Analizar estructura de costos por producto para identificar ineficiencias y oportunidades de mejora de precios.",
                impacto_estimado="Mejorar el margen 3 puntos porcentuales puede duplicar la ganancia neta en contextos de márgenes bajos.",
                kpis_relacionados=["margen_bruto", "costos_totales", "costo_por_unidad"],
                prioridad="alta" if margen < 8 else "media",
            ))

        # Recomendación por ausentismo alto
        ausentismo = kpi_vals.get("ausentismo")
        if ausentismo and ausentismo > 5:
            recs.append(Recommendation(
                titulo="Gestionar ausentismo del personal",
                descripcion=f"La tasa de ausentismo es {ausentismo:.1f}%, por encima del 5% recomendado. Investigar causas: condiciones laborales, clima organizacional, salud ocupacional.",
                impacto_estimado="Reducir el ausentismo mejora la productividad y disminuye costos de horas extra.",
                kpis_relacionados=["ausentismo", "productividad_empleado", "horas_extra_ratio"],
                prioridad="media",
            ))

        # Recomendación por inventario inmovilizado
        dias_inv = kpi_vals.get("dias_inventario")
        if dias_inv and dias_inv > 60:
            recs.append(Recommendation(
                titulo="Optimizar niveles de inventario",
                descripcion=f"El inventario cubre {dias_inv:.0f} días, lo que indica posible stock inmovilizado. Revisar política de compras y demanda real por producto.",
                impacto_estimado="Reducir días de inventario a 30-45 días libera capital de trabajo y reduce riesgo de obsolescencia.",
                kpis_relacionados=["dias_inventario", "rotacion_inventario", "stock_total"],
                prioridad="media",
            ))

        # Recomendación si hay pocos datos (genérica)
        if not kpi_vals:
            recs.append(Recommendation(
                titulo="Cargar datos para obtener análisis",
                descripcion="Aún no hay datos suficientes en el sistema para generar recomendaciones específicas. Subí tus archivos de producción y finanzas para comenzar.",
                impacto_estimado="Con datos completos, el sistema puede generar diagnósticos precisos y recomendaciones con impacto estimado.",
                kpis_relacionados=[],
                prioridad="alta",
            ))

        recs.sort(key=lambda r: 0 if r.prioridad == "alta" else (1 if r.prioridad == "media" else 2))
        return recs

    # ─────────────────────────────────────────────────────────────────────────
    # Diagnóstico Narrativo
    # ─────────────────────────────────────────────────────────────────────────

    def _generate_diagnosis_text(self, alerts: List[Alert]) -> str:
        """
        Genera un diagnóstico narrativo usando los KPIs reales.
        Intenta usar Gemini para texto más rico. Si falla, usa texto determinista.
        """
        kpi_vals = {k: v.valor for k, v in self.kpis_actual.items()
                    if hasattr(v, "valor") and v.valor is not None}

        if not kpi_vals:
            return "No hay datos suficientes para generar un diagnóstico. Cargá archivos de producción y finanzas para comenzar el análisis."

        # Construir resumen de KPIs para el prompt
        kpi_summary_lines = []
        for name, kpi in self.kpis_actual.items():
            if hasattr(kpi, "valor") and kpi.valor is not None:
                kpi_summary_lines.append(f"- {kpi.nombre}: {kpi.valor:.2f} {kpi.unidad} (estado: {kpi.estado})")

        alerts_summary = "\n".join([f"- [{a.severidad.upper()}] {a.titulo}" for a in alerts[:5]])

        kpi_text = "\n".join(kpi_summary_lines)

        prompt = f"""Eres un analista empresarial experto. Generá un diagnóstico ejecutivo conciso (máximo 3 párrafos en español) basado ÚNICAMENTE en los siguientes KPIs reales de la empresa. NO inventes datos. Usá un tono profesional pero directo.

KPIs del período:
{kpi_text}

Alertas detectadas:
{alerts_summary if alerts_summary else 'No hay alertas críticas.'}

Generá el diagnóstico en español, mencionando los puntos más importantes y sus causas probables según los datos."""

        try:
            from .services.ai_service import call_llm
            return call_llm(prompt, context_label="IntelligenceEngine")
        except Exception:
            # Fallback determinista
            return self._deterministic_diagnosis(alerts, kpi_vals)

    def _deterministic_diagnosis(self, alerts: List[Alert], kpi_vals: dict) -> str:
        """Diagnóstico sin IA cuando no hay conexión."""
        partes = []

        merma = kpi_vals.get("tasa_merma")
        margen = kpi_vals.get("margen_bruto")
        oee = kpi_vals.get("oee_simplificado") or kpi_vals.get("oee_completo")
        produccion = kpi_vals.get("produccion_total")

        if produccion:
            partes.append(f"La producción del período alcanzó {int(produccion):,} unidades.")
        if oee:
            nivel = "satisfactorio" if oee >= 85 else ("aceptable" if oee >= 70 else "bajo")
            partes.append(f"El OEE registró un {oee:.1f}%, nivel {nivel}.")
        if merma:
            nivel = "dentro del rango" if merma <= 5 else "por encima del límite recomendado"
            partes.append(f"La tasa de merma fue {merma:.2f}%, {nivel}.")
        if margen:
            nivel = "saludable" if margen >= 20 else ("ajustado" if margen >= 10 else "crítico")
            partes.append(f"El margen bruto se ubica en {margen:.1f}%, considerado {nivel}.")

        criticos = [a for a in alerts if a.severidad == "critico"]
        if criticos:
            partes.append(f"Se detectaron {len(criticos)} indicadore(s) en nivel crítico que requieren atención inmediata.")

        return " ".join(partes) if partes else "Datos cargados. Revisá los KPIs para un análisis detallado."

    # ─────────────────────────────────────────────────────────────────────────
    # Helpers
    # ─────────────────────────────────────────────────────────────────────────

    def _build_summary(self, alerts: List[Alert]) -> dict:
        criticos = len([a for a in alerts if a.severidad == "critico"])
        advertencias = len([a for a in alerts if a.severidad == "advertencia"])
        return {
            "total_alertas": len(alerts),
            "criticas": criticos,
            "advertencias": advertencias,
            "estado_general": "critico" if criticos > 0 else ("advertencia" if advertencias > 0 else "bueno"),
        }

    def _alert_to_dict(self, a: Alert) -> dict:
        return {
            "severidad": a.severidad,
            "titulo": a.titulo,
            "descripcion": a.descripcion,
            "kpi_afectado": a.kpi_afectado,
            "valor_actual": a.valor_actual,
            "valor_anterior": a.valor_anterior,
            "desvio_pct": a.desvio_pct,
            "unidad": a.unidad,
            "categoria": a.categoria,
        }

    def _rec_to_dict(self, r: Recommendation) -> dict:
        return {
            "titulo": r.titulo,
            "descripcion": r.descripcion,
            "impacto_estimado": r.impacto_estimado,
            "kpis_relacionados": r.kpis_relacionados,
            "prioridad": r.prioridad,
        }
