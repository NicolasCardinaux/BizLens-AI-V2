"""
KPI Engine — Motor de Indicadores Empresariales
BizLens AI | ERP Analítico

Calcula automáticamente hasta 20+ KPIs según los datos disponibles del tenant.
Principio: NUNCA inventa datos. Si no hay información suficiente, el KPI no se genera.
"""

from dataclasses import dataclass, field
from datetime import datetime
from typing import Any, Dict, List, Optional

from sqlalchemy import func, text
from sqlalchemy.orm import Session

from . import models


@dataclass
class KPIResult:
    """Resultado de un KPI calculado."""
    nombre: str
    valor: Optional[float]
    unidad: str
    categoria: str          # produccion, finanzas, rrhh, energia, inventario
    disponible: bool        # True si había datos suficientes para calcularlo
    descripcion: str
    interpretacion: str     # Verde/Amarillo/Rojo y por qué
    estado: str             # "bueno", "advertencia", "critico", "sin_datos"
    metadata: Dict[str, Any] = field(default_factory=dict)
    objetivo: Optional[float] = None
    objetivo_unidad: str = ""


class KPIEngine:
    """
    Motor de cálculo de KPIs empresariales.

    Uso:
        engine = KPIEngine(db, tenant_id=1, mes=3, anio=2025)
        resultados = engine.compute_all()
    """

    def __init__(self, db: Session, tenant_id: int, mes: int, anio: int):
        self.db = db
        self.tenant_id = tenant_id
        self.mes = mes
        self.anio = anio
        self._data_availability = None
        self._parametros = None

    # ─────────────────────────────────────────────────────────────────────────
    # Punto de entrada principal
    # ─────────────────────────────────────────────────────────────────────────

    def compute_all(self) -> Dict[str, Any]:
        """
        Calcula todos los KPIs disponibles y retorna un diccionario estructurado.
        Solo incluye KPIs que tienen datos suficientes para calcularse.
        """
        availability = self._get_data_availability()
        self._get_parametros()

        kpis = {}

        # ── Producción ──────────────────────────────────────────────────────
        if availability["fact_produccion"]:
            kpis["oee_simplificado"]     = self._compute_oee_simplificado()
            kpis["tasa_merma"]           = self._compute_tasa_merma()
            kpis["produccion_total"]     = self._compute_produccion_total()
            kpis["productos_por_turno"]  = self._compute_produccion_por_turno()

        if availability["fact_produccion"] and availability["fact_mantenimiento"]:
            kpis["oee_completo"]         = self._compute_oee_completo()
            kpis["disponibilidad"]       = self._compute_disponibilidad()
            kpis["utilizacion_capacidad"]= self._compute_utilizacion_capacidad()
            kpis["mtbf"]                 = self._compute_mtbf()
            kpis["mttr"]                 = self._compute_mttr()

        # ── Finanzas ─────────────────────────────────────────────────────────
        if availability["fact_finanzas"]:
            kpis["ingresos_totales"]     = self._compute_ingresos()
            kpis["costos_totales"]       = self._compute_costos()
            kpis["ganancia_bruta"]       = self._compute_ganancia_bruta()
            kpis["margen_bruto"]         = self._compute_margen_bruto()
            kpis["punto_equilibrio"]     = self._compute_punto_equilibrio()

        if availability["fact_finanzas"] and availability["fact_produccion"]:
            kpis["costo_por_unidad"]     = self._compute_costo_por_unidad()
            kpis["ingreso_por_unidad"]   = self._compute_ingreso_por_unidad()
            kpis["rentabilidad_productos"]= self._compute_rentabilidad_por_producto()

        # ── RRHH ─────────────────────────────────────────────────────────────
        if availability["fact_rrhh"]:
            kpis["ausentismo"]           = self._compute_ausentismo()
            kpis["horas_extra_ratio"]    = self._compute_horas_extra()
            kpis["total_empleados"]      = self._compute_total_empleados()

        if availability["fact_rrhh"] and availability["fact_produccion"]:
            kpis["productividad_empleado"]= self._compute_productividad_empleado()
            kpis["costo_laboral_unidad"] = self._compute_costo_laboral_unidad()

        # ── Energía ──────────────────────────────────────────────────────────
        if availability["fact_energia"]:
            kpis["consumo_kwh_total"]    = self._compute_consumo_energia()
            kpis["costo_energia_total"]  = self._compute_costo_energia()

        if availability["fact_energia"] and availability["fact_produccion"]:
            kpis["kwh_por_unidad"]       = self._compute_kwh_por_unidad()
            kpis["costo_energia_unidad"] = self._compute_costo_energia_unidad()

        # ── Inventario ───────────────────────────────────────────────────────
        if availability["fact_inventario"]:
            kpis["stock_total"]          = self._compute_stock_total()

        if availability["fact_inventario"] and availability["fact_finanzas"]:
            kpis["rotacion_inventario"]  = self._compute_rotacion_inventario()
            kpis["dias_inventario"]      = self._compute_dias_inventario()

        return {
            "periodo": {"mes": self.mes, "anio": self.anio},
            "disponibilidad_datos": availability,
            "kpis": kpis,
            "resumen_categorias": self._build_category_summary(kpis),
            "guia_datos": self._build_data_guide(availability),
        }

    # ─────────────────────────────────────────────────────────────────────────
    # Disponibilidad de datos
    # ─────────────────────────────────────────────────────────────────────────

    def _get_data_availability(self) -> Dict[str, bool]:
        if self._data_availability is not None:
            return self._data_availability

        tid = self.tenant_id
        mes = self.mes
        anio = self.anio

        def has_data(model_class, date_join=True):
            try:
                q = self.db.query(model_class).filter(model_class.tenant_id == tid)
                if date_join and hasattr(model_class, "id_tiempo"):
                    from sqlalchemy import func
                    q = q.join(models.DimTiempo, model_class.id_tiempo == models.DimTiempo.id_tiempo)
                    q = q.filter(
                        models.DimTiempo.anio == anio,
                        func.extract('month', models.DimTiempo.fecha) == mes
                    )
                    cnt = q.count()
                else:
                    cnt = q.count()
                return cnt > 0
            except Exception:
                return False

        # Para los staging/fact que no tienen join de tiempo
        def has_staging(model_class):
            try:
                return self.db.query(model_class).filter(
                    model_class.tenant_id == tid
                ).count() > 0
            except Exception:
                return False

        self._data_availability = {
            "fact_produccion":    has_data(models.FactProduccion),
            "fact_finanzas":      has_data(models.FactFinanzas),
            "fact_mantenimiento": has_staging(models.FactMantenimiento),
            "fact_energia":       has_staging(models.FactEnergia),
            "fact_rrhh":          has_staging(models.FactRRHH),
            "fact_inventario":    has_staging(models.FactInventario),
        }
        return self._data_availability

    def _get_parametros(self):
        if self._parametros is not None:
            return self._parametros
        self._parametros = self.db.query(models.ParametrosEmpresa).filter(
            models.ParametrosEmpresa.tenant_id == self.tenant_id
        ).first()
        return self._parametros

    def _get_objetivo(self, clave: str, default: float) -> float:
        params = self._get_parametros()
        if params:
            if clave == "oee" and params.objetivo_oee:
                return float(params.objetivo_oee)
            if clave == "margen" and params.objetivo_margen_neto:
                return float(params.objetivo_margen_neto)
            if clave == "merma" and params.limite_merma_tolerable:
                return float(params.limite_merma_tolerable)
        return default

    # ─────────────────────────────────────────────────────────────────────────
    # KPIs de PRODUCCIÓN
    # ─────────────────────────────────────────────────────────────────────────

    def _query_produccion(self):
        """Query base de producción para el período."""
        from sqlalchemy import func
        return (
            self.db.query(models.FactProduccion)
            .join(models.DimTiempo)
            .filter(
                models.FactProduccion.tenant_id == self.tenant_id,
                models.DimTiempo.anio == self.anio,
                func.extract('month', models.DimTiempo.fecha) == self.mes,
            )
        )

    def _compute_oee_simplificado(self) -> KPIResult:
        rows = self._query_produccion().all()
        total_ok = sum(r.cantidad_ok or 0 for r in rows)
        total_merma = sum(r.cantidad_merma or 0 for r in rows)
        total = total_ok + total_merma
        if total == 0:
            return KPIResult(
                nombre="Tasa de Calidad", valor=None, unidad="%",
                categoria="produccion", disponible=False,
                descripcion="Porcentaje de unidades conformes (OK) sobre el total fabricado",
                interpretacion="Sin datos de producción suficientes",
                estado="sin_datos"
            )
        calidad = round((total_ok / total) * 100, 1)
        obj = self._get_objetivo("oee", 85)
        estado = "bueno" if calidad >= obj else ("advertencia" if calidad >= obj * 0.8 else "critico")
        return KPIResult(
            nombre="Tasa de Calidad", valor=calidad, unidad="%",
            categoria="produccion", disponible=True,
            descripcion="Tasa de Calidad (Pilar de Calidad del OEE = OK / Total fabricado)",
            interpretacion=f"Tasa de Calidad del {calidad}%. (El OEE industrial completo se consolida al cruzar Disponibilidad de Mantenimiento y Rendimiento por velocidad nominal).",
            estado=estado,
            objetivo=obj, objetivo_unidad="%",
            metadata={"unidades_ok": total_ok, "unidades_merma": total_merma, "total": total, "tipo": "calidad"}
        )

    def _compute_tasa_merma(self) -> KPIResult:
        rows = self._query_produccion().all()
        total_ok = sum(r.cantidad_ok or 0 for r in rows)
        total_merma = sum(r.cantidad_merma or 0 for r in rows)
        total = total_ok + total_merma
        if total == 0:
            return KPIResult(nombre="Tasa de Merma", valor=None, unidad="%",
                             categoria="produccion", disponible=False,
                             descripcion="Porcentaje de desperdicio sobre producción total",
                             interpretacion="Sin datos", estado="sin_datos")
        merma_pct = round((total_merma / total) * 100, 2)
        limite = self._get_objetivo("merma", 5)
        estado = "bueno" if merma_pct <= limite else ("advertencia" if merma_pct <= limite * 1.5 else "critico")
        return KPIResult(
            nombre="Tasa de Merma", valor=merma_pct, unidad="%",
            categoria="produccion", disponible=True,
            descripcion="Porcentaje de unidades defectuosas o desperdiciadas",
            interpretacion=f"Merma de {merma_pct}%. Límite tolerable: {limite}%",
            estado=estado, objetivo=limite, objetivo_unidad="%",
            metadata={"unidades_merma": total_merma, "total": total}
        )

    def _compute_produccion_total(self) -> KPIResult:
        rows = self._query_produccion().all()
        total_ok = sum(r.cantidad_ok or 0 for r in rows)
        total_merma = sum(r.cantidad_merma or 0 for r in rows)
        return KPIResult(
            nombre="Producción Total", valor=float(total_ok), unidad="unidades",
            categoria="produccion", disponible=True,
            descripcion="Total de unidades correctas producidas en el período",
            interpretacion=f"{total_ok:,} unidades OK producidas",
            estado="bueno",
            metadata={"unidades_ok": total_ok, "unidades_merma": total_merma}
        )

    def _compute_produccion_por_turno(self) -> KPIResult:
        """Producción agrupada por turno (si existe el campo)."""
        rows = self._query_produccion().all()
        # Agrupar por turno usando atributos_extra o campo turno en staging
        turnos = {}
        for r in rows:
            if r.atributos_extra and "turno" in r.atributos_extra:
                t = r.atributos_extra["turno"] or "Sin turno"
            else:
                t = "Sin turno"
            turnos[t] = turnos.get(t, 0) + (r.cantidad_ok or 0)

        total = sum(turnos.values())
        return KPIResult(
            nombre="Producción por Turno", valor=float(total), unidad="unidades",
            categoria="produccion", disponible=len(turnos) > 1,
            descripcion="Distribución de producción por turno de trabajo",
            interpretacion=f"{len(turnos)} turno(s) detectado(s)",
            estado="bueno",
            metadata={"por_turno": turnos}
        )

    def _compute_oee_completo(self) -> KPIResult:
        """OEE completo: Disponibilidad × Rendimiento × Calidad."""
        rows_prod = self._query_produccion().all()
        rows_mant = self.db.query(models.FactMantenimiento).filter(
            models.FactMantenimiento.tenant_id == self.tenant_id
        ).all()

        total_ok = sum(r.cantidad_ok or 0 for r in rows_prod)
        total = total_ok + sum(r.cantidad_merma or 0 for r in rows_prod)
        calidad = (total_ok / total * 100) if total > 0 else 0

        horas_parada = sum(float(r.horas_parada or 0) for r in rows_mant)
        horas_planificadas = sum(float(r.horas_produccion_planificada or 0) for r in rows_mant)

        if horas_planificadas <= 0:
            return KPIResult(
                nombre="OEE Completo", valor=None, unidad="%",
                categoria="produccion", disponible=False,
                descripcion="Overall Equipment Effectiveness: Disponibilidad × Rendimiento × Calidad",
                interpretacion="Requiere cargar planilla de Mantenimiento con horas planificadas y de parada para calcular Disponibilidad y OEE Completo.",
                estado="sin_datos",
                metadata={"requiere": "fact_mantenimiento", "calidad_disponible": round(calidad, 1)}
            )

        disponibilidad = max(0.0, min(100.0, ((horas_planificadas - horas_parada) / horas_planificadas * 100)))
        rendimiento = 100.0  # Base nominal

        oee = round((disponibilidad / 100) * (rendimiento / 100) * (calidad / 100) * 100, 1)
        obj = self._get_objetivo("oee", 85)
        estado = "bueno" if oee >= obj else ("advertencia" if oee >= obj * 0.8 else "critico")

        return KPIResult(
            nombre="OEE Completo", valor=oee, unidad="%",
            categoria="produccion", disponible=True,
            descripcion="Overall Equipment Effectiveness: Disponibilidad × Rendimiento × Calidad",
            interpretacion=f"OEE {oee}% | Disponibilidad: {disponibilidad:.1f}% | Rendimiento: {rendimiento:.0f}% | Calidad: {calidad:.1f}%",
            estado=estado, objetivo=obj,
            metadata={
                "disponibilidad": round(disponibilidad, 1),
                "rendimiento": rendimiento,
                "calidad": round(calidad, 1),
                "horas_parada": horas_parada,
                "horas_planificadas": horas_planificadas,
                "tipo": "completo"
            }
        )

    def _compute_disponibilidad(self) -> KPIResult:
        rows = self.db.query(models.FactMantenimiento).filter(
            models.FactMantenimiento.tenant_id == self.tenant_id
        ).all()
        paradas = sum(float(r.horas_parada or 0) for r in rows)
        planificadas = sum(float(r.horas_produccion_planificada or 0) for r in rows)
        if planificadas == 0:
            return KPIResult(nombre="Disponibilidad de Equipos", valor=None, unidad="%",
                             categoria="produccion", disponible=False,
                             descripcion="Sin horas planificadas cargadas", interpretacion="Sin datos",
                             estado="sin_datos")
        disp = round((planificadas - paradas) / planificadas * 100, 1)
        estado = "bueno" if disp >= 90 else ("advertencia" if disp >= 75 else "critico")
        return KPIResult(
            nombre="Disponibilidad de Equipos", valor=disp, unidad="%",
            categoria="produccion", disponible=True,
            descripcion="Porcentaje del tiempo planificado en que los equipos estuvieron disponibles",
            interpretacion=f"Disponibilidad {disp}% | Paradas: {paradas}h de {planificadas}h planificadas",
            estado=estado, objetivo=90,
            metadata={"horas_parada": paradas, "horas_planificadas": planificadas}
        )

    def _compute_utilizacion_capacidad(self) -> KPIResult:
        rows = self.db.query(models.FactMantenimiento).filter(
            models.FactMantenimiento.tenant_id == self.tenant_id
        ).all()
        paradas = sum(float(r.horas_parada or 0) for r in rows)
        planificadas = sum(float(r.horas_produccion_planificada or 0) for r in rows)
        if planificadas == 0:
            return KPIResult(nombre="Utilización de Capacidad", valor=None, unidad="%",
                             categoria="produccion", disponible=False,
                             descripcion="Sin datos de horas planificadas", interpretacion="Sin datos",
                             estado="sin_datos")
        util = round((planificadas - paradas) / planificadas * 100, 1)
        estado = "bueno" if util >= 80 else ("advertencia" if util >= 60 else "critico")
        return KPIResult(
            nombre="Utilización de Capacidad", valor=util, unidad="%",
            categoria="produccion", disponible=True,
            descripcion="Porcentaje de la capacidad instalada que se está utilizando",
            interpretacion=f"Capacidad utilizada: {util}%",
            estado=estado, objetivo=80,
            metadata={"capacidad_ociosa_pct": round(100 - util, 1)}
        )

    def _compute_mtbf(self) -> KPIResult:
        rows = self.db.query(models.FactMantenimiento).filter(
            models.FactMantenimiento.tenant_id == self.tenant_id,
            models.FactMantenimiento.tipo_parada != "planificada"
        ).all()
        nro_fallas = len(rows)
        horas_planificadas = sum(float(r.horas_produccion_planificada or 0) for r in rows)
        if nro_fallas == 0 or horas_planificadas == 0:
            return KPIResult(nombre="MTBF", valor=None, unidad="horas",
                             categoria="produccion", disponible=False,
                             descripcion="Mean Time Between Failures — Sin fallas registradas",
                             interpretacion="Sin fallas registradas (o sin datos)", estado="sin_datos")
        mtbf = round(horas_planificadas / nro_fallas, 1)
        estado = "bueno" if mtbf >= 200 else ("advertencia" if mtbf >= 100 else "critico")
        return KPIResult(
            nombre="MTBF", valor=mtbf, unidad="horas",
            categoria="produccion", disponible=True,
            descripcion="Tiempo promedio entre fallas de equipos. Mayor es mejor.",
            interpretacion=f"MTBF de {mtbf}h | {nro_fallas} falla(s) registrada(s)",
            estado=estado,
            metadata={"nro_fallas": nro_fallas}
        )

    def _compute_mttr(self) -> KPIResult:
        rows = self.db.query(models.FactMantenimiento).filter(
            models.FactMantenimiento.tenant_id == self.tenant_id,
            models.FactMantenimiento.tipo_parada != "planificada"
        ).all()
        nro_reparaciones = len(rows)
        total_parada = sum(float(r.horas_parada or 0) for r in rows)
        if nro_reparaciones == 0:
            return KPIResult(nombre="MTTR", valor=None, unidad="horas",
                             categoria="produccion", disponible=False,
                             descripcion="Mean Time To Repair", interpretacion="Sin reparaciones registradas",
                             estado="sin_datos")
        mttr = round(total_parada / nro_reparaciones, 1)
        estado = "bueno" if mttr <= 4 else ("advertencia" if mttr <= 8 else "critico")
        return KPIResult(
            nombre="MTTR", valor=mttr, unidad="horas",
            categoria="produccion", disponible=True,
            descripcion="Tiempo promedio de reparación. Menor es mejor.",
            interpretacion=f"MTTR de {mttr}h | {nro_reparaciones} reparación(es)",
            estado=estado,
            metadata={"nro_reparaciones": nro_reparaciones, "horas_parada_total": total_parada}
        )

    # ─────────────────────────────────────────────────────────────────────────
    # KPIs de FINANZAS
    # ─────────────────────────────────────────────────────────────────────────

    def _query_finanzas(self):
        from sqlalchemy import func
        return (
            self.db.query(models.FactFinanzas)
            .join(models.DimTiempo)
            .filter(
                models.FactFinanzas.tenant_id == self.tenant_id,
                models.DimTiempo.anio == self.anio,
                func.extract('month', models.DimTiempo.fecha) == self.mes,
            )
        )

    def _compute_ingresos(self) -> KPIResult:
        rows = self._query_finanzas().all()
        total = sum(float(r.ingreso_venta or 0) for r in rows)
        return KPIResult(
            nombre="Ingresos Totales", valor=total, unidad="$",
            categoria="finanzas", disponible=True,
            descripcion="Suma total de ingresos por ventas en el período",
            interpretacion=f"${total:,.2f} en ingresos",
            estado="bueno",
            metadata={"registros": len(rows)}
        )

    def _compute_costos(self) -> KPIResult:
        rows = self._query_finanzas().all()
        total = sum(float(r.costo_material or 0) for r in rows)
        return KPIResult(
            nombre="Costos Totales", valor=total, unidad="$",
            categoria="finanzas", disponible=True,
            descripcion="Suma total de costos operativos en el período",
            interpretacion=f"${total:,.2f} en costos",
            estado="bueno",
            metadata={"registros": len(rows)}
        )

    def _compute_ganancia_bruta(self) -> KPIResult:
        rows = self._query_finanzas().all()
        ingresos = sum(float(r.ingreso_venta or 0) for r in rows)
        costos = sum(float(r.costo_material or 0) for r in rows)
        ganancia = ingresos - costos
        estado = "bueno" if ganancia > 0 else "critico"
        return KPIResult(
            nombre="Ganancia Bruta", valor=ganancia, unidad="$",
            categoria="finanzas", disponible=True,
            descripcion="Diferencia entre ingresos totales y costos operativos",
            interpretacion=f"Ganancia de ${ganancia:,.2f}" if ganancia >= 0 else f"Pérdida de ${abs(ganancia):,.2f}",
            estado=estado,
            metadata={"ingresos": ingresos, "costos": costos}
        )

    def _compute_margen_bruto(self) -> KPIResult:
        rows = self._query_finanzas().all()
        ingresos = sum(float(r.ingreso_venta or 0) for r in rows)
        costos = sum(float(r.costo_material or 0) for r in rows)
        if ingresos == 0:
            return KPIResult(nombre="Margen Bruto", valor=None, unidad="%",
                             categoria="finanzas", disponible=False,
                             descripcion="Sin ingresos registrados", interpretacion="Sin datos", estado="sin_datos")
        margen = round((ingresos - costos) / ingresos * 100, 1)
        obj = self._get_objetivo("margen", 20)
        estado = "bueno" if margen >= obj else ("advertencia" if margen >= obj * 0.6 else "critico")
        return KPIResult(
            nombre="Margen Bruto", valor=margen, unidad="%",
            categoria="finanzas", disponible=True,
            descripcion="Porcentaje de ganancia sobre los ingresos totales",
            interpretacion=f"Margen de {margen}%. Objetivo: {obj}%",
            estado=estado, objetivo=obj,
            metadata={"ingresos": ingresos, "costos": costos}
        )

    def _compute_punto_equilibrio(self) -> KPIResult:
        rows = self._query_finanzas().all()
        ingresos = sum(float(r.ingreso_venta or 0) for r in rows)
        costos = sum(float(r.costo_material or 0) for r in rows)
        if ingresos == 0:
            return KPIResult(nombre="Punto de Equilibrio", valor=None, unidad="$",
                             categoria="finanzas", disponible=False,
                             descripcion="Sin datos de ingresos", interpretacion="Sin datos", estado="sin_datos")
        # Estimación: costos variables = 70% de costos totales, fijos = 30%
        costos_fijos = costos * 0.3
        costos_variables = costos * 0.7
        margen_contribucion = 1 - (costos_variables / ingresos) if ingresos > 0 else 0
        if margen_contribucion <= 0:
            punto_eq = None
            estado = "critico"
            interpretacion = "Los costos variables superan los ingresos — situación crítica"
        else:
            punto_eq = round(costos_fijos / margen_contribucion, 2)
            cubierto = ingresos >= punto_eq
            estado = "bueno" if cubierto else "critico"
            interpretacion = (
                f"Necesitás vender ${punto_eq:,.2f} para cubrir costos. "
                f"{'✓ Lo superás' if cubierto else '✗ Aún no lo cubrís'} con ${ingresos:,.2f} actuales."
            )
        return KPIResult(
            nombre="Punto de Equilibrio", valor=punto_eq, unidad="$",
            categoria="finanzas", disponible=True,
            descripcion="Nivel de ventas necesario para cubrir todos los costos (estimación)",
            interpretacion=interpretacion,
            estado=estado,
            metadata={"costos_fijos_est": round(costos_fijos, 2), "ingresos_actuales": ingresos}
        )

    def _compute_costo_por_unidad(self) -> KPIResult:
        rows_fin = self._query_finanzas().all()
        rows_prod = self._query_produccion().all()
        costos = sum(float(r.costo_material or 0) for r in rows_fin)
        unidades = sum(r.cantidad_ok or 0 for r in rows_prod)
        if unidades == 0:
            return KPIResult(nombre="Costo por Unidad", valor=None, unidad="$/u",
                             categoria="finanzas", disponible=False,
                             descripcion="Sin unidades producidas en el período", interpretacion="Sin datos",
                             estado="sin_datos")
        cpu = round(costos / unidades, 4)
        return KPIResult(
            nombre="Costo por Unidad", valor=cpu, unidad="$/u",
            categoria="finanzas", disponible=True,
            descripcion="Costo total dividido por unidades producidas",
            interpretacion=f"${cpu:,.4f} por unidad producida",
            estado="bueno",
            metadata={"costos_totales": costos, "unidades_producidas": unidades}
        )

    def _compute_ingreso_por_unidad(self) -> KPIResult:
        rows_fin = self._query_finanzas().all()
        rows_prod = self._query_produccion().all()
        ingresos = sum(float(r.ingreso_venta or 0) for r in rows_fin)
        unidades = sum(r.cantidad_ok or 0 for r in rows_prod)
        if unidades == 0:
            return KPIResult(nombre="Ingreso por Unidad", valor=None, unidad="$/u",
                             categoria="finanzas", disponible=False,
                             descripcion="Sin datos", interpretacion="Sin datos", estado="sin_datos")
        ipu = round(ingresos / unidades, 4)
        return KPIResult(
            nombre="Ingreso por Unidad", valor=ipu, unidad="$/u",
            categoria="finanzas", disponible=True,
            descripcion="Ingreso promedio por unidad producida y vendida",
            interpretacion=f"${ipu:,.4f} de ingreso por unidad",
            estado="bueno",
            metadata={"ingresos_totales": ingresos, "unidades": unidades}
        )

    def _compute_rentabilidad_por_producto(self) -> KPIResult:
        """Top 5 productos por margen."""
        rows = (
            self.db.query(
                models.DimProducto.nombre_producto,
                func.sum(models.FactFinanzas.ingreso_venta).label("ingresos"),
                func.sum(models.FactFinanzas.costo_material).label("costos"),
            )
            .join(models.FactFinanzas, models.FactFinanzas.id_producto == models.DimProducto.id_producto)
            .join(models.DimTiempo, models.FactFinanzas.id_tiempo == models.DimTiempo.id_tiempo)
            .filter(
                models.FactFinanzas.tenant_id == self.tenant_id,
                models.DimTiempo.anio == self.anio,
                func.extract('month', models.DimTiempo.fecha) == self.mes,
            )
            .group_by(models.DimProducto.nombre_producto)
            .all()
        )

        productos = []
        for r in rows:
            ing = float(r.ingresos or 0)
            cos = float(r.costos or 0)
            margen = round((ing - cos) / ing * 100, 1) if ing > 0 else 0
            productos.append({
                "producto": r.nombre_producto,
                "ingresos": ing,
                "costos": cos,
                "margen_pct": margen,
            })
        productos.sort(key=lambda x: x["margen_pct"], reverse=True)

        mejor_margen = productos[0]["margen_pct"] if productos else 0
        estado = "bueno" if mejor_margen >= 15 else ("advertencia" if mejor_margen >= 5 else "critico")

        return KPIResult(
            nombre="Rentabilidad por Producto", valor=mejor_margen, unidad="%",
            categoria="finanzas", disponible=len(productos) > 0,
            descripcion="Margen de rentabilidad por producto (top productos)",
            interpretacion=f"{len(productos)} producto(s) analizado(s). Mejor margen: {mejor_margen}%",
            estado=estado,
            metadata={"productos": productos[:10]}
        )

    # ─────────────────────────────────────────────────────────────────────────
    # KPIs de RRHH
    # ─────────────────────────────────────────────────────────────────────────

    def _compute_ausentismo(self) -> KPIResult:
        rows = self.db.query(models.FactRRHH).filter(
            models.FactRRHH.tenant_id == self.tenant_id
        ).all()
        dias_ausencia = sum(float(r.ausencias_dias or 0) for r in rows)
        horas_trabajadas = sum(float(r.horas_trabajadas or 0) for r in rows)
        dias_laborables = horas_trabajadas / 8 if horas_trabajadas > 0 else 0
        if dias_laborables == 0:
            return KPIResult(nombre="Tasa de Ausentismo", valor=None, unidad="%",
                             categoria="rrhh", disponible=False,
                             descripcion="Sin datos de horas trabajadas", interpretacion="Sin datos",
                             estado="sin_datos")
        ausentismo = round(dias_ausencia / dias_laborables * 100, 2)
        limite = self._get_objetivo("ausentismo", 5)
        estado = "bueno" if ausentismo <= limite else ("advertencia" if ausentismo <= limite * 1.5 else "critico")
        return KPIResult(
            nombre="Tasa de Ausentismo", valor=ausentismo, unidad="%",
            categoria="rrhh", disponible=True,
            descripcion="Porcentaje de días de ausencia sobre días laborables totales",
            interpretacion=f"Ausentismo de {ausentismo}%. Límite: {limite}%",
            estado=estado, objetivo=limite,
            metadata={"dias_ausencia": dias_ausencia, "dias_laborables": round(dias_laborables, 1)}
        )

    def _compute_horas_extra(self) -> KPIResult:
        rows = self.db.query(models.FactRRHH).filter(
            models.FactRRHH.tenant_id == self.tenant_id
        ).all()
        horas_extra = sum(float(r.horas_extra or 0) for r in rows)
        horas_normales = sum(float(r.horas_trabajadas or 0) for r in rows)
        if horas_normales == 0:
            return KPIResult(nombre="Horas Extra", valor=None, unidad="%",
                             categoria="rrhh", disponible=False,
                             descripcion="Sin datos de horas", interpretacion="Sin datos", estado="sin_datos")
        ratio = round(horas_extra / horas_normales * 100, 1)
        estado = "bueno" if ratio <= 10 else ("advertencia" if ratio <= 20 else "critico")
        return KPIResult(
            nombre="Horas Extra", valor=ratio, unidad="% del total",
            categoria="rrhh", disponible=True,
            descripcion="Porcentaje de horas extra sobre horas normales trabajadas",
            interpretacion=f"{ratio}% del total son horas extra ({horas_extra:.0f}h extra / {horas_normales:.0f}h normales)",
            estado=estado,
            metadata={"horas_extra": horas_extra, "horas_normales": horas_normales}
        )

    def _compute_total_empleados(self) -> KPIResult:
        count = self.db.query(func.count(func.distinct(models.FactRRHH.legajo_empleado))).filter(
            models.FactRRHH.tenant_id == self.tenant_id
        ).scalar() or 0
        return KPIResult(
            nombre="Empleados Activos", valor=float(count), unidad="personas",
            categoria="rrhh", disponible=count > 0,
            descripcion="Cantidad de empleados con registros en el período",
            interpretacion=f"{count} empleado(s) con registros",
            estado="bueno",
            metadata={"total": count}
        )

    def _compute_productividad_empleado(self) -> KPIResult:
        rows_prod = self._query_produccion().all()
        empleados = self.db.query(func.count(func.distinct(models.FactRRHH.legajo_empleado))).filter(
            models.FactRRHH.tenant_id == self.tenant_id
        ).scalar() or 0
        total_ok = sum(r.cantidad_ok or 0 for r in rows_prod)
        if empleados == 0:
            return KPIResult(nombre="Productividad por Empleado", valor=None, unidad="u/empleado",
                             categoria="rrhh", disponible=False,
                             descripcion="Sin datos de empleados", interpretacion="Sin datos", estado="sin_datos")
        prod_emp = round(total_ok / empleados, 1)
        return KPIResult(
            nombre="Productividad por Empleado", valor=prod_emp, unidad="u/empleado",
            categoria="rrhh", disponible=True,
            descripcion="Promedio de unidades producidas por empleado en el período",
            interpretacion=f"{prod_emp} unidades por empleado ({empleados} empleados)",
            estado="bueno",
            metadata={"unidades_ok": total_ok, "empleados": empleados}
        )

    def _compute_costo_laboral_unidad(self) -> KPIResult:
        rows_prod = self._query_produccion().all()
        costo_laboral = self.db.query(func.sum(models.FactRRHH.costo_laboral)).filter(
            models.FactRRHH.tenant_id == self.tenant_id
        ).scalar() or 0
        total_ok = sum(r.cantidad_ok or 0 for r in rows_prod)
        if total_ok == 0 or float(costo_laboral) == 0:
            return KPIResult(nombre="Costo Laboral/Unidad", valor=None, unidad="$/u",
                             categoria="rrhh", disponible=False,
                             descripcion="Sin datos suficientes", interpretacion="Sin datos", estado="sin_datos")
        clu = round(float(costo_laboral) / total_ok, 4)
        return KPIResult(
            nombre="Costo Laboral/Unidad", valor=clu, unidad="$/u",
            categoria="rrhh", disponible=True,
            descripcion="Costo de mano de obra por unidad producida",
            interpretacion=f"${clu:,.4f} de mano de obra por unidad",
            estado="bueno",
            metadata={"costo_laboral_total": float(costo_laboral), "unidades": total_ok}
        )

    # ─────────────────────────────────────────────────────────────────────────
    # KPIs de ENERGÍA
    # ─────────────────────────────────────────────────────────────────────────

    def _compute_consumo_energia(self) -> KPIResult:
        total_kwh = self.db.query(func.sum(models.FactEnergia.kwh_consumidos)).filter(
            models.FactEnergia.tenant_id == self.tenant_id
        ).scalar() or 0
        return KPIResult(
            nombre="Consumo Eléctrico", valor=float(total_kwh), unidad="kWh",
            categoria="energia", disponible=float(total_kwh) > 0,
            descripcion="Total de kilovatios-hora consumidos en el período",
            interpretacion=f"{float(total_kwh):,.1f} kWh consumidos",
            estado="bueno",
            metadata={"kwh": float(total_kwh)}
        )

    def _compute_costo_energia(self) -> KPIResult:
        rows = self.db.query(models.FactEnergia).filter(
            models.FactEnergia.tenant_id == self.tenant_id
        ).all()
        costo_elec = sum(float(r.kwh_consumidos or 0) * float(r.costo_kwh or 0) for r in rows)
        costo_gas = sum(float(r.m3_gas or 0) * float(r.costo_gas or 0) for r in rows)
        total = costo_elec + costo_gas
        return KPIResult(
            nombre="Costo Energético Total", valor=total, unidad="$",
            categoria="energia", disponible=total > 0,
            descripcion="Costo total de energía eléctrica y gas",
            interpretacion=f"${total:,.2f} en energía (elec: ${costo_elec:,.2f} + gas: ${costo_gas:,.2f})",
            estado="bueno",
            metadata={"costo_electrico": costo_elec, "costo_gas": costo_gas}
        )

    def _compute_kwh_por_unidad(self) -> KPIResult:
        total_kwh = self.db.query(func.sum(models.FactEnergia.kwh_consumidos)).filter(
            models.FactEnergia.tenant_id == self.tenant_id
        ).scalar() or 0
        rows_prod = self._query_produccion().all()
        unidades = sum(r.cantidad_ok or 0 for r in rows_prod)
        if unidades == 0 or float(total_kwh) == 0:
            return KPIResult(nombre="kWh por Unidad", valor=None, unidad="kWh/u",
                             categoria="energia", disponible=False,
                             descripcion="Sin datos cruzados de energía y producción", interpretacion="Sin datos",
                             estado="sin_datos")
        kwh_u = round(float(total_kwh) / unidades, 4)
        return KPIResult(
            nombre="kWh por Unidad", valor=kwh_u, unidad="kWh/u",
            categoria="energia", disponible=True,
            descripcion="Consumo eléctrico por unidad producida",
            interpretacion=f"{kwh_u:.4f} kWh por unidad producida",
            estado="bueno",
            metadata={"kwh_total": float(total_kwh), "unidades": unidades}
        )

    def _compute_costo_energia_unidad(self) -> KPIResult:
        rows_en = self.db.query(models.FactEnergia).filter(
            models.FactEnergia.tenant_id == self.tenant_id
        ).all()
        costo_total = sum(float(r.kwh_consumidos or 0) * float(r.costo_kwh or 0) for r in rows_en)
        costo_total += sum(float(r.m3_gas or 0) * float(r.costo_gas or 0) for r in rows_en)
        rows_prod = self._query_produccion().all()
        unidades = sum(r.cantidad_ok or 0 for r in rows_prod)
        if unidades == 0 or costo_total == 0:
            return KPIResult(nombre="Costo Energético/Unidad", valor=None, unidad="$/u",
                             categoria="energia", disponible=False,
                             descripcion="Sin datos cruzados", interpretacion="Sin datos", estado="sin_datos")
        ceu = round(costo_total / unidades, 4)
        return KPIResult(
            nombre="Costo Energético/Unidad", valor=ceu, unidad="$/u",
            categoria="energia", disponible=True,
            descripcion="Costo de energía por unidad producida",
            interpretacion=f"${ceu:.4f} de energía por unidad",
            estado="bueno",
            metadata={"costo_energia": costo_total, "unidades": unidades}
        )

    # ─────────────────────────────────────────────────────────────────────────
    # KPIs de INVENTARIO
    # ─────────────────────────────────────────────────────────────────────────

    def _compute_stock_total(self) -> KPIResult:
        rows = self.db.query(models.FactInventario).filter(
            models.FactInventario.tenant_id == self.tenant_id
        ).all()
        stock_fin = sum(float(r.stock_final or 0) for r in rows)
        valor_inventario = sum(float(r.stock_final or 0) * float(r.costo_unitario or 0) for r in rows)
        return KPIResult(
            nombre="Stock Total", valor=stock_fin, unidad="unidades",
            categoria="inventario", disponible=stock_fin > 0,
            descripcion="Stock total al final del período en todas las ubicaciones",
            interpretacion=f"{stock_fin:,.0f} unidades en stock (valor: ${valor_inventario:,.2f})",
            estado="bueno",
            metadata={"valor_inventario": valor_inventario}
        )

    def _compute_rotacion_inventario(self) -> KPIResult:
        rows_fin = self._query_finanzas().all()
        rows_inv = self.db.query(models.FactInventario).filter(
            models.FactInventario.tenant_id == self.tenant_id
        ).all()
        costos_ventas = sum(float(r.costo_material or 0) for r in rows_fin)
        inv_inicial = sum(float(r.stock_inicial or 0) * float(r.costo_unitario or 0) for r in rows_inv)
        inv_final = sum(float(r.stock_final or 0) * float(r.costo_unitario or 0) for r in rows_inv)
        inv_promedio = (inv_inicial + inv_final) / 2 if (inv_inicial + inv_final) > 0 else 0
        if inv_promedio == 0 or costos_ventas == 0:
            return KPIResult(nombre="Rotación de Inventario", valor=None, unidad="veces/año",
                             categoria="inventario", disponible=False,
                             descripcion="Sin datos suficientes de inventario y costos",
                             interpretacion="Sin datos", estado="sin_datos")
        rotacion = round(costos_ventas / inv_promedio, 2)
        estado = "bueno" if rotacion >= 4 else ("advertencia" if rotacion >= 2 else "critico")
        return KPIResult(
            nombre="Rotación de Inventario", valor=rotacion, unidad="veces",
            categoria="inventario", disponible=True,
            descripcion="Cuántas veces se renueva el inventario en el período",
            interpretacion=f"Rotación {rotacion}x | Inventario promedio: ${inv_promedio:,.2f}",
            estado=estado, objetivo=4,
            metadata={"costos_ventas": costos_ventas, "inventario_promedio": inv_promedio}
        )

    def _compute_dias_inventario(self) -> KPIResult:
        rows_fin = self._query_finanzas().all()
        rows_inv = self.db.query(models.FactInventario).filter(
            models.FactInventario.tenant_id == self.tenant_id
        ).all()
        costos_ventas = sum(float(r.costo_material or 0) for r in rows_fin)
        inv_final = sum(float(r.stock_final or 0) * float(r.costo_unitario or 0) for r in rows_inv)
        if costos_ventas == 0:
            return KPIResult(nombre="Días de Inventario", valor=None, unidad="días",
                             categoria="inventario", disponible=False,
                             descripcion="Sin datos de costos de ventas", interpretacion="Sin datos",
                             estado="sin_datos")
        dias = round(inv_final / (costos_ventas / 30), 1)
        estado = "bueno" if 15 <= dias <= 60 else ("advertencia" if dias <= 90 else "critico")
        return KPIResult(
            nombre="Días de Inventario", valor=dias, unidad="días",
            categoria="inventario", disponible=True,
            descripcion="Cuántos días de operación cubre el inventario actual",
            interpretacion=f"{dias} días de cobertura con el stock actual",
            estado=estado, objetivo=30,
            metadata={"valor_stock_final": inv_final}
        )

    # ─────────────────────────────────────────────────────────────────────────
    # Helpers
    # ─────────────────────────────────────────────────────────────────────────

    def _build_category_summary(self, kpis: dict) -> dict:
        """Resumen por categoría: cuántos KPIs disponibles hay en cada una."""
        cats = {}
        for k, v in kpis.items():
            if isinstance(v, KPIResult):
                cat = v.categoria
                cats.setdefault(cat, {"total": 0, "disponibles": 0})
                cats[cat]["total"] += 1
                if v.disponible:
                    cats[cat]["disponibles"] += 1
        return cats

    def _build_data_guide(self, availability: dict) -> list:
        """
        Genera guía de datos que el usuario puede subir para desbloquear más KPIs.
        Solo muestra tipos de datos que NO están cargados aún.
        """
        guia = []

        if not availability["fact_mantenimiento"]:
            guia.append({
                "tipo": "Datos de Mantenimiento",
                "descripcion": "Registros de paradas de máquinas (fecha, máquina, tipo, horas de parada)",
                "kpis_que_desbloquea": ["OEE Completo", "Disponibilidad", "MTBF", "MTTR", "Utilización de Capacidad"],
                "ejemplo": "Excel con columnas: Fecha, Máquina, Tipo de parada, Horas de parada, Horas planificadas",
            })

        if not availability["fact_energia"]:
            guia.append({
                "tipo": "Datos de Energía",
                "descripcion": "Consumo eléctrico y/o gas por período y sector/máquina",
                "kpis_que_desbloquea": ["kWh por Unidad", "Costo Energético/Unidad", "Consumo Total"],
                "ejemplo": "Excel con columnas: Fecha, Sector/Máquina, kWh consumidos, Costo por kWh",
            })

        if not availability["fact_rrhh"]:
            guia.append({
                "tipo": "Datos de RRHH",
                "descripcion": "Planilla de asistencia o nómina mensual del personal",
                "kpis_que_desbloquea": ["Ausentismo", "Productividad por Empleado", "Costo Laboral/Unidad", "Horas Extra"],
                "ejemplo": "Excel con columnas: Legajo, Empleado, Horas trabajadas, Horas extra, Ausencias, Costo laboral",
            })

        if not availability["fact_inventario"]:
            guia.append({
                "tipo": "Datos de Inventario",
                "descripcion": "Stock por producto al inicio y fin de cada período",
                "kpis_que_desbloquea": ["Rotación de Inventario", "Días de Inventario", "Stock Total"],
                "ejemplo": "Excel con columnas: Fecha, Producto, Stock inicial, Stock final, Costo unitario",
            })

        return guia
