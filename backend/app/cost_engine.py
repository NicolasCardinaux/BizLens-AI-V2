"""
Cost Engine — Motor de Costos Reales y Simulación de Escenarios
BizLens AI | ERP Analítico

Calcula el costo real de fabricación descompuesto por componente.
Permite simular escenarios: "¿Qué pasa si reduzco la merma al 2%?"
"""

from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional

from sqlalchemy import func
from sqlalchemy.orm import Session

from . import models


@dataclass
class CostBreakdown:
    """Descomposición del costo real de fabricación."""
    costo_total_unidad: float
    componentes: Dict[str, float]     # {"materia_prima": X, "energia": Y, ...}
    porcentajes: Dict[str, float]
    unidades_producidas: int
    disponible: bool
    mensaje: str = ""


@dataclass
class ScenarioResult:
    """Resultado de la simulación de un escenario."""
    escenario_nombre: str
    costo_unidad_base: float
    costo_unidad_nuevo: float
    diferencia_unidad: float
    diferencia_pct: float
    ahorro_periodo: float
    impacto_margen: Optional[float]
    detalles: Dict[str, Any] = field(default_factory=dict)


class CostEngine:
    """
    Motor de costos reales y simulación de escenarios.

    Uso:
        engine = CostEngine(db, tenant_id=1, mes=3, anio=2025)
        breakdown = engine.compute_cost_breakdown()
        scenario = engine.simulate_scenario({"merma_objetivo_pct": 2.0})
    """

    def __init__(self, db: Session, tenant_id: int, mes: int, anio: int):
        self.db = db
        self.tenant_id = tenant_id
        self.mes = mes
        self.anio = anio

    def compute_cost_breakdown(self, producto_nombre: Optional[str] = None) -> CostBreakdown:
        """
        Calcula el costo total por unidad con descomposición por componente.
        Si se especifica producto_nombre, filtra por ese producto.
        Solo incluye componentes con datos disponibles.
        """
        componentes = {}

        # ── Unidades producidas ──────────────────────────────────────────────
        from sqlalchemy import func
        q_prod = (
            self.db.query(models.FactProduccion)
            .join(models.DimTiempo)
            .filter(
                models.FactProduccion.tenant_id == self.tenant_id,
                models.DimTiempo.anio == self.anio,
                func.extract('month', models.DimTiempo.fecha) == self.mes,
            )
        )
        if producto_nombre:
            q_prod = q_prod.join(models.DimProducto).filter(
                models.DimProducto.nombre_producto.ilike(f"%{producto_nombre}%")
            )
        rows_prod = q_prod.all()
        unidades_ok = sum(r.cantidad_ok or 0 for r in rows_prod)
        unidades_merma = sum(r.cantidad_merma or 0 for r in rows_prod)

        if unidades_ok == 0:
            return CostBreakdown(
                costo_total_unidad=0, componentes={}, porcentajes={},
                unidades_producidas=0, disponible=False,
                mensaje="Sin datos de producción para el período seleccionado."
            )

        # ── Materia prima (de FactFinanzas) ──────────────────────────────────
        from sqlalchemy import func
        q_fin = (
            self.db.query(models.FactFinanzas)
            .join(models.DimTiempo)
            .filter(
                models.FactFinanzas.tenant_id == self.tenant_id,
                models.DimTiempo.anio == self.anio,
                func.extract('month', models.DimTiempo.fecha) == self.mes,
            )
        )
        if producto_nombre:
            q_fin = q_fin.join(models.DimProducto).filter(
                models.DimProducto.nombre_producto.ilike(f"%{producto_nombre}%")
            )
        rows_fin = q_fin.all()
        costo_mp = sum(float(r.costo_material or 0) for r in rows_fin)
        if costo_mp > 0:
            componentes["Materia Prima"] = round(costo_mp / unidades_ok, 4)

        # ── Merma (costo de unidades defectuosas) ────────────────────────────
        total_unidades = unidades_ok + unidades_merma
        if unidades_merma > 0 and costo_mp > 0:
            costo_merma = costo_mp * (unidades_merma / total_unidades)
            componentes["Costo de Merma"] = round(costo_merma / unidades_ok, 4)

        # ── Mano de obra (de FactRRHH) ───────────────────────────────────────
        costo_rrhh = self.db.query(func.sum(models.FactRRHH.costo_laboral)).filter(
            models.FactRRHH.tenant_id == self.tenant_id
        ).scalar() or 0
        if float(costo_rrhh) > 0:
            componentes["Mano de Obra"] = round(float(costo_rrhh) / unidades_ok, 4)

        # ── Energía (de FactEnergia) ──────────────────────────────────────────
        rows_en = self.db.query(models.FactEnergia).filter(
            models.FactEnergia.tenant_id == self.tenant_id
        ).all()
        costo_energia = sum(
            float(r.kwh_consumidos or 0) * float(r.costo_kwh or 0) +
            float(r.m3_gas or 0) * float(r.costo_gas or 0)
            for r in rows_en
        )
        if costo_energia > 0:
            componentes["Energía"] = round(costo_energia / unidades_ok, 4)

        # ── Otros Costos (Métricas Dinámicas) ─────────────────────────────────
        rows_dyn = self.db.query(models.FactMetricasDinamicas).filter(
            models.FactMetricasDinamicas.tenant_id == self.tenant_id,
            func.extract('year', models.FactMetricasDinamicas.fecha) == self.anio,
            func.extract('month', models.FactMetricasDinamicas.fecha) == self.mes,
            models.FactMetricasDinamicas.unidad.in_(['$', '$ARS', 'ARS', 'USD'])
        ).all()

        # Agrupar por categoría o nombre
        for r in rows_dyn:
            nombre = f"Costo de {r.categoria}" if r.categoria else f"Otros: {r.nombre_metrica}"
            valor = float(r.valor_numerico or 0)
            if valor > 0:
                if nombre not in componentes:
                    componentes[nombre] = 0
                componentes[nombre] += valor / unidades_ok

        # Redondear todo
        for k in componentes:
            componentes[k] = round(componentes[k], 4)

        # ── Total ─────────────────────────────────────────────────────────────
        total = sum(componentes.values())
        porcentajes = {}
        if total > 0:
            porcentajes = {k: round(v / total * 100, 1) for k, v in componentes.items()}

        return CostBreakdown(
            costo_total_unidad=round(total, 4),
            componentes=componentes,
            porcentajes=porcentajes,
            unidades_producidas=unidades_ok,
            disponible=total > 0,
            mensaje=f"Costo calculado con {len(componentes)} componente(s) disponible(s)."
        )

    def simulate_scenario(self, modificaciones: Dict[str, Any]) -> ScenarioResult:
        """
        Simula el impacto de cambios en variables de costo.
        Ahora soporta variaciones dinámicas basadas en los nombres de los componentes.

        modificaciones: {"variaciones": {"Materia Prima": 15, "Energía": -5}}
        """
        base = self.compute_cost_breakdown()
        nombre_escenario = modificaciones.get("nombre", "Escenario simulado")

        if not base.disponible:
            return ScenarioResult(
                escenario_nombre=nombre_escenario,
                costo_unidad_base=0, costo_unidad_nuevo=0,
                diferencia_unidad=0, diferencia_pct=0,
                ahorro_periodo=0, impacto_margen=None,
                detalles={"error": "Sin datos base para simular"}
            )

        nuevo_componentes = dict(base.componentes)
        variaciones = modificaciones.get("variaciones", {})

        # Aplicar modificación de merma si está como parámetro especial
        merma_obj = modificaciones.get("merma_objetivo_pct")
        if merma_obj is not None and "Costo de Merma" in nuevo_componentes:
            rows_prod = (
                self.db.query(models.FactProduccion)
                .join(models.DimTiempo)
                .filter(
                    models.FactProduccion.tenant_id == self.tenant_id,
                    models.DimTiempo.anio == self.anio,
                    func.extract('month', models.DimTiempo.fecha) == self.mes
                )
                .all()
            )
            unidades_ok = sum(r.cantidad_ok or 0 for r in rows_prod)
            costo_mp_total = base.componentes.get("Materia Prima", 0) * unidades_ok
            nueva_merma_pct = merma_obj / 100
            nuevo_costo_merma = costo_mp_total * nueva_merma_pct if unidades_ok > 0 else 0
            nuevo_componentes["Costo de Merma"] = round(nuevo_costo_merma / unidades_ok, 4) if unidades_ok > 0 else 0

        # Aplicar variaciones dinámicas
        for comp, pct in variaciones.items():
            if comp in nuevo_componentes and pct is not None:
                # Si el componente es Merma pero se pasó por merma_objetivo_pct (absoluto), no lo variamos porcentualmente
                if comp == "Costo de Merma" and merma_obj is not None:
                    continue
                nuevo_componentes[comp] = round(nuevo_componentes[comp] * (1 + pct / 100), 4)

        nuevo_total = sum(nuevo_componentes.values())
        base_total = base.costo_total_unidad
        diferencia = round(nuevo_total - base_total, 4)
        diferencia_pct = round(diferencia / base_total * 100, 2) if base_total > 0 else 0
        ahorro = round(-diferencia * base.unidades_producidas, 2)

        # Calcular impacto en margen
        from sqlalchemy import func
        rows_fin = (
            self.db.query(models.FactFinanzas)
            .join(models.DimTiempo)
            .filter(
                models.FactFinanzas.tenant_id == self.tenant_id,
                models.DimTiempo.anio == self.anio,
                func.extract('month', models.DimTiempo.fecha) == self.mes,
            )
            .all()
        )
        ingresos = sum(float(r.ingreso_venta or 0) for r in rows_fin)
        impacto_margen = None
        if ingresos > 0:
            nuevo_costo_total = nuevo_total * base.unidades_producidas
            nuevo_margen = round((ingresos - nuevo_costo_total) / ingresos * 100, 1)
            impacto_margen = nuevo_margen

        return ScenarioResult(
            escenario_nombre=nombre_escenario,
            costo_unidad_base=base_total,
            costo_unidad_nuevo=round(nuevo_total, 4),
            diferencia_unidad=diferencia,
            diferencia_pct=diferencia_pct,
            ahorro_periodo=ahorro,
            impacto_margen=impacto_margen,
            detalles={
                "componentes_base": base.componentes,
                "componentes_nuevo": nuevo_componentes,
                "unidades": base.unidades_producidas,
                "ingresos": ingresos,
            }
        )

    def compute_break_even(self) -> Dict[str, Any]:
        """
        Calcula el punto de equilibrio usando los datos reales disponibles.
        """
        from sqlalchemy import func
        rows_fin = (
            self.db.query(models.FactFinanzas)
            .join(models.DimTiempo)
            .filter(
                models.FactFinanzas.tenant_id == self.tenant_id,
                models.DimTiempo.anio == self.anio,
                func.extract('month', models.DimTiempo.fecha) == self.mes,
            )
            .all()
        )

        if not rows_fin:
            return {"disponible": False, "mensaje": "Sin datos financieros para calcular punto de equilibrio."}

        ingresos = sum(float(r.ingreso_venta or 0) for r in rows_fin)
        costos = sum(float(r.costo_material or 0) for r in rows_fin)

        if ingresos == 0:
            return {"disponible": False, "mensaje": "Sin ingresos registrados."}

        # Estimación: 30% costos fijos, 70% variables
        costos_fijos_est = costos * 0.30
        costos_variables_est = costos * 0.70
        razon_costos_var = costos_variables_est / ingresos if ingresos > 0 else 0
        margen_contribucion = 1 - razon_costos_var

        if margen_contribucion <= 0:
            return {
                "disponible": False,
                "mensaje": "Los costos variables superan los ingresos. Situación crítica.",
                "costos_variables": costos_variables_est,
                "ingresos": ingresos,
            }

        punto_equilibrio = round(costos_fijos_est / margen_contribucion, 2)
        cubierto = ingresos >= punto_equilibrio
        excedente = round(ingresos - punto_equilibrio, 2)

        return {
            "disponible": True,
            "punto_equilibrio": punto_equilibrio,
            "ingresos_actuales": ingresos,
            "cubierto": cubierto,
            "excedente_sobre_pe": excedente,
            "margen_contribucion_pct": round(margen_contribucion * 100, 1),
            "costos_fijos_estimados": round(costos_fijos_est, 2),
            "costos_variables_estimados": round(costos_variables_est, 2),
            "interpretacion": (
                f"✓ Los ingresos de ${ingresos:,.2f} superan el punto de equilibrio de ${punto_equilibrio:,.2f} en ${excedente:,.2f}."
                if cubierto else
                f"✗ Los ingresos de ${ingresos:,.2f} aún no cubren el punto de equilibrio de ${punto_equilibrio:,.2f}. Falta ${abs(excedente):,.2f}."
            ),
            "nota": "Los costos fijos y variables son estimaciones basadas en un 30%/70% del costo total. Para mayor precisión, configurá estos valores en Parámetros."
        }
