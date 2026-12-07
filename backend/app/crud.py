from datetime import datetime

import pandas as pd
from sqlalchemy import and_, func
from sqlalchemy.orm import Session

from . import models, schemas


def get_staging_operaciones(db: Session, tenant_id: int, skip: int = 0, limit: int = 20):
    return db.query(models.StagingOperaciones).filter(
        models.StagingOperaciones.estado_validacion == "PENDIENTE",
        models.StagingOperaciones.tenant_id == tenant_id
    ).order_by(models.StagingOperaciones.fecha_operacion.asc()).offset(skip).limit(limit).all()

def get_staging_finanzas(db: Session, tenant_id: int, skip: int = 0, limit: int = 100):
    return db.query(models.StagingFinanzas).filter(
        models.StagingFinanzas.estado_validacion == "PENDIENTE",
        models.StagingFinanzas.tenant_id == tenant_id
    ).order_by(models.StagingFinanzas.fecha_operacion.asc()).offset(skip).limit(limit).all()

def get_historial(db: Session, tenant_id: int, skip: int = 0, limit: int = 20):
    return db.query(models.CargasHistorial).filter(models.CargasHistorial.tenant_id == tenant_id).order_by(models.CargasHistorial.id_carga.desc()).offset(skip).limit(limit).all()

def get_latest_data_period(db: Session, tenant_id: int):
    """
    Busca el período (mes/año) más reciente que contenga datos cargados
    (en Fact tables o Staging) para el tenant activo.
    """
    # 1. Buscar en Fact tables con DimTiempo
    fact_models = [
        models.FactFinanzas,
        models.FactProduccion,
        models.FactRRHH,
        models.FactMantenimiento,
        models.FactEnergia,
        models.FactInventario,
    ]
    for fact_model in fact_models:
        try:
            latest_t = (
                db.query(models.DimTiempo.fecha)
                .join(fact_model, fact_model.id_tiempo == models.DimTiempo.id_tiempo)
                .filter(fact_model.tenant_id == tenant_id)
                .order_by(models.DimTiempo.fecha.desc())
                .first()
            )
            if latest_t and latest_t[0]:
                return {
                    "mes": latest_t[0].month,
                    "anio": latest_t[0].year,
                    "has_data": True,
                    "origen": "fact"
                }
        except Exception:
            pass

    # 2. Buscar en FactDinamica
    try:
        latest_fd = (
            db.query(models.FactDinamica.fecha)
            .filter(models.FactDinamica.tenant_id == tenant_id)
            .order_by(models.FactDinamica.fecha.desc())
            .first()
        )
        if latest_fd and latest_fd[0]:
            return {
                "mes": latest_fd[0].month,
                "anio": latest_fd[0].year,
                "has_data": True,
                "origen": "fact_dinamica"
            }
    except Exception:
        pass

    # 3. Buscar en Staging
    stg_models = [models.StagingFinanzas, models.StagingOperaciones, models.StagingOtros]
    for stg_model in stg_models:
        try:
            latest_s = (
                db.query(stg_model.fecha_operacion)
                .filter(stg_model.tenant_id == tenant_id)
                .order_by(stg_model.fecha_operacion.desc())
                .first()
            )
            if latest_s and latest_s[0]:
                dt = latest_s[0]
                if isinstance(dt, str):
                    try:
                        from datetime import datetime as _dt
                        dt = _dt.strptime(dt[:10], "%Y-%m-%d")
                    except Exception:
                        dt = None
                if dt:
                    return {
                        "mes": dt.month,
                        "anio": dt.year,
                        "has_data": True,
                        "origen": "staging"
                    }
        except Exception:
            pass

    now = datetime.now()
    return {
        "mes": now.month,
        "anio": now.year,
        "has_data": False,
        "origen": "default"
    }


def get_dashboard_stats(db: Session, tenant_id: int, mes: int, anio: int):
    # KPIs
    ingresos_totales = db.query(func.sum(models.FactFinanzas.ingreso_venta)).join(models.DimTiempo).filter(
        models.FactFinanzas.tenant_id == tenant_id,
        func.extract('month', models.DimTiempo.fecha) == mes,
        func.extract('year', models.DimTiempo.fecha) == anio
    ).scalar() or 0

    costos_totales = db.query(func.sum(models.FactFinanzas.costo_material)).join(models.DimTiempo).filter(
        models.FactFinanzas.tenant_id == tenant_id,
        func.extract('month', models.DimTiempo.fecha) == mes,
        func.extract('year', models.DimTiempo.fecha) == anio
    ).scalar() or 0

    mermas_totales = db.query(func.sum(models.FactProduccion.cantidad_merma)).join(models.DimTiempo).filter(
        models.FactProduccion.tenant_id == tenant_id,
        func.extract('month', models.DimTiempo.fecha) == mes,
        func.extract('year', models.DimTiempo.fecha) == anio
    ).scalar() or 0

    prod_total = db.query(func.sum(models.FactProduccion.cantidad_ok)).join(models.DimTiempo).filter(
        models.FactProduccion.tenant_id == tenant_id,
        func.extract('month', models.DimTiempo.fecha) == mes,
        func.extract('year', models.DimTiempo.fecha) == anio
    ).scalar() or 0

    # ── Tasa de Calidad y OEE Industrial Dinámico ────────────────────────────
    total_unidades = prod_total + mermas_totales
    calidad_pct = (prod_total / total_unidades * 100) if total_unidades > 0 else 0.0

    # 1. Disponibilidad (requiere fact_mantenimiento: horas planificadas y horas de parada)
    mant_data = db.query(
        func.sum(models.FactMantenimiento.horas_parada).label('horas_parada'),
        func.sum(models.FactMantenimiento.horas_produccion_planificada).label('horas_plan')
    ).join(models.DimTiempo).filter(
        models.FactMantenimiento.tenant_id == tenant_id,
        func.extract('month', models.DimTiempo.fecha) == mes,
        func.extract('year', models.DimTiempo.fecha) == anio
    ).first()

    horas_parada = float(mant_data.horas_parada or 0) if mant_data else 0.0
    horas_plan = float(mant_data.horas_plan or 0) if mant_data else 0.0

    disponibilidad_pct = max(0.0, min(100.0, ((horas_plan - horas_parada) / horas_plan) * 100)) if horas_plan > 0 else None

    # 2. Rendimiento: requiere datos de velocidad nominal/estándar por máquina/producto (no asumir 100%)
    rendimiento_pct = None

    # 3. OEE Industrial: solo se calcula si Disponibilidad, Rendimiento y Calidad están presentes
    if disponibilidad_pct is not None and rendimiento_pct is not None and calidad_pct is not None:
        oee = round((disponibilidad_pct / 100.0) * (rendimiento_pct / 100.0) * (calidad_pct / 100.0) * 100.0, 2)
        oee_tipo = "completo"
        oee_label = "Eficiencia OEE"
        oee_sub = f"Disp: {disponibilidad_pct:.1f}% | Rend: {rendimiento_pct:.1f}% | Cal: {calidad_pct:.1f}%"
    else:
        # Indicador directo obtenido de la planilla de producción: Tasa de Calidad
        oee = round(calidad_pct, 2)
        oee_tipo = "calidad"
        oee_label = "Tasa de Calidad"
        oee_sub = "Componente del OEE (Piezas conformes)"

    # Gráfico (Tendencia de Ingresos y Costos por Mes en el Año seleccionado)
    chart_data = []
    meses_nombres = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"]

    for i in range(1, 13):
        ing_mes = db.query(func.sum(models.FactFinanzas.ingreso_venta)).join(models.DimTiempo).filter(
            models.FactFinanzas.tenant_id == tenant_id,
            func.extract('month', models.DimTiempo.fecha) == i,
            func.extract('year', models.DimTiempo.fecha) == anio
        ).scalar() or 0

        cost_mes = db.query(func.sum(models.FactFinanzas.costo_material)).join(models.DimTiempo).filter(
            models.FactFinanzas.tenant_id == tenant_id,
            func.extract('month', models.DimTiempo.fecha) == i,
            func.extract('year', models.DimTiempo.fecha) == anio
        ).scalar() or 0

        chart_data.append({
            "name": meses_nombres[i-1],
            "ingresos": float(ing_mes),
            "costos": float(cost_mes)
        })

    # Tabla (Productos: Producción, Margen y Mermas)
    productos_resumen = db.query(
        models.DimProducto.id_producto,
        models.DimProducto.nombre_producto,
        models.DimProducto.sku_codigo,
        func.sum(models.FactFinanzas.ingreso_venta).label('total_ingreso'),
        func.sum(models.FactFinanzas.costo_material).label('total_costo')
    ).join(
        models.FactFinanzas, and_(models.FactFinanzas.id_producto == models.DimProducto.id_producto, models.FactFinanzas.tenant_id == tenant_id)
    ).join(
        models.DimTiempo, models.FactFinanzas.id_tiempo == models.DimTiempo.id_tiempo
    ).filter(
        func.extract('month', models.DimTiempo.fecha) == mes,
        func.extract('year', models.DimTiempo.fecha) == anio
    ).group_by(
        models.DimProducto.id_producto, models.DimProducto.nombre_producto, models.DimProducto.sku_codigo
    ).order_by((func.sum(models.FactFinanzas.ingreso_venta) - func.sum(models.FactFinanzas.costo_material)).desc()).all()

    table_data = []
    for prod in productos_resumen:
        # Buscar las unidades producidas por separado para evitar duplicación de rows
        prod_data = db.query(
            func.sum(models.FactProduccion.cantidad_ok).label('ok'),
            func.sum(models.FactProduccion.cantidad_merma).label('merma')
        ).join(models.DimTiempo, models.FactProduccion.id_tiempo == models.DimTiempo.id_tiempo)\
         .filter(
            models.FactProduccion.tenant_id == tenant_id,
            models.FactProduccion.id_producto == prod.id_producto,
            func.extract('month', models.DimTiempo.fecha) == mes,
            func.extract('year', models.DimTiempo.fecha) == anio
         ).first()

        unidades = prod_data.ok or 0

        ingreso = float(prod.total_ingreso or 0)
        costo = float(prod.total_costo or 0)
        margin_pct = "0.0%"
        if ingreso > 0:
            margin_pct = f"{((ingreso - costo) / ingreso * 100):.1f}%"

        table_data.append({
            "sku": prod.sku_codigo,
            "name": prod.nombre_producto,
            "units": int(unidades),
            "margin": margin_pct
        })

    pie_data = []
    if costos_totales > 0:
        pie_data = [
            { "name": "Costo Material", "value": 100, "color": "#1976D2" }
        ]

    # Calcular alertas dinámicas
    alertas_activas = 0
    parametros = get_parametros(db)

    # 1. Alerta de Mermas
    mermas_pct = 0
    if (prod_total + mermas_totales) > 0:
        mermas_pct = (mermas_totales / (prod_total + mermas_totales)) * 100
    if mermas_pct > float(parametros.limite_merma_tolerable):
        alertas_activas += 1

    # 2. Alerta de Margen
    margen_pct = 0
    if ingresos_totales > 0:
        margen_pct = ((ingresos_totales - costos_totales) / ingresos_totales) * 100
    if ingresos_totales > 0 and margen_pct < float(parametros.objetivo_margen_neto):
        alertas_activas += 1

    # 3. Alerta de OEE
    if prod_total > 0 and oee < float(parametros.objetivo_oee):
        alertas_activas += 1

    # Conteo de borradores / staging pendientes
    stg_ops = db.query(models.StagingOperaciones).filter(models.StagingOperaciones.tenant_id == tenant_id, models.StagingOperaciones.estado_validacion == "PENDIENTE").count()
    stg_fin = db.query(models.StagingFinanzas).filter(models.StagingFinanzas.tenant_id == tenant_id, models.StagingFinanzas.estado_validacion == "PENDIENTE").count()
    stg_otros = db.query(models.StagingOtros).filter(models.StagingOtros.tenant_id == tenant_id, models.StagingOtros.estado_validacion == "PENDIENTE").count()
    staging_pendientes_total = stg_ops + stg_fin + stg_otros

    return {
        "kpis": {
            "ingresos": float(ingresos_totales),
            "costos": float(costos_totales),
            "mermas": int(mermas_totales),
            "produccion": int(prod_total),
            "oee": round(float(oee), 2),
            "oee_tipo": oee_tipo,
            "oee_label": oee_label,
            "oee_sub": oee_sub,
            "calidad": round(float(calidad_pct), 2),
            "disponibilidad": round(float(disponibilidad_pct), 2) if disponibilidad_pct is not None else None,
            "rendimiento": round(float(rendimiento_pct), 2) if rendimiento_pct is not None else None,
            "alertas_activas": alertas_activas
        },
        "chartData": chart_data,
        "tableData": table_data,
        "pieData": pie_data,
        "staging_pendientes_total": staging_pendientes_total,
        "periodo_solicitado": {"mes": mes, "anio": anio}
    }

def get_staging_otros(db: Session, tenant_id: int, tipo_registro: str, skip: int = 0, limit: int = 100):
    return db.query(models.StagingOtros).filter(
        models.StagingOtros.tipo_registro == tipo_registro,
        models.StagingOtros.tenant_id == tenant_id,
        models.StagingOtros.estado_validacion == "PENDIENTE"
    ).order_by(models.StagingOtros.id_carga.desc()).offset(skip).limit(limit).all()

def reject_staging_record(db: Session, table_type: str, id_carga: int):
    if table_type == "operaciones":
        model = models.StagingOperaciones
    elif table_type == "finanzas":
        model = models.StagingFinanzas
    else:
        model = models.StagingOtros

    record = db.query(model).filter(model.id_carga == id_carga).first()
    if record:
        id_archivo = record.id_archivo
        # Eliminar físicamente en lugar de marcar como RECHAZADO
        # Así el registro no reaparece al recargar la página
        db.delete(record)
        db.commit()
        # Actualizar estado del archivo en cargas_historial
        _update_carga_estado(db, id_archivo, model)
    return record


def _update_carga_estado(db: Session, id_archivo: int, model):
    """
    Recalcula y actualiza el estado de cargas_historial en base a
    cuántos registros del mismo id_archivo están aprobados/rechazados/pendientes.
    """
    try:
        historial = db.query(models.CargasHistorial).filter(models.CargasHistorial.id_carga == id_archivo).first()
        if not historial:
            return

        total    = db.query(model).filter(model.id_archivo == id_archivo).count()
        aprobados = db.query(model).filter(model.id_archivo == id_archivo, model.estado_validacion == "APROBADO").count()
        pendientes = db.query(model).filter(model.id_archivo == id_archivo, model.estado_validacion == "PENDIENTE").count()

        if total == 0:
            historial.estado = "CANCELADO"
            historial.mensaje = "Todos los registros fueron rechazados."
            db.commit()
            return

        if pendientes > 0:
            nuevo_estado = "REQUIERE AUDITORÍA"
            msg = f"{aprobados}/{total} registros aprobados. {pendientes} pendientes."
        elif aprobados == total:
            if historial.registros_extraidos and total < historial.registros_extraidos:
                nuevo_estado = "COMPLETADO (MODIFICADO)"
                msg = f"Auditoría completada. {historial.registros_extraidos - total} registros fueron rechazados."
            else:
                nuevo_estado = "COMPLETADO"
                msg = f"Todos los {total} registros aprobados correctamente."
        elif aprobados > 0:
            nuevo_estado = "PARCIALMENTE APROBADO"
            msg = f"{aprobados} de {total} registros aprobados."
        else:
            nuevo_estado = "CANCELADO"
            msg = "Todos los registros fueron rechazados."

        historial.estado = nuevo_estado
        historial.mensaje = msg
        db.commit()
    except Exception as e:
        print(f"Error en _update_carga_estado: {e}")


def get_or_create_tiempo(db: Session, fecha_op):
    dim_tiempo = db.query(models.DimTiempo).filter(models.DimTiempo.fecha == fecha_op).first()
    if not dim_tiempo:
        dim_tiempo = models.DimTiempo(
            fecha=fecha_op,
            dia=fecha_op.day,
            mes=fecha_op.strftime("%B"),
            anio=fecha_op.year
        )
        db.add(dim_tiempo)
        db.commit()
        db.refresh(dim_tiempo)
    return dim_tiempo.id_tiempo

def get_or_create_producto(db: Session, nombre_prod):
    if not nombre_prod:
        nombre_prod = "Desconocido"
    dim_producto = db.query(models.DimProducto).filter(models.DimProducto.nombre_producto == nombre_prod).first()
    if not dim_producto:
        dim_producto = models.DimProducto(
            sku_codigo=f"SKU-{abs(hash(nombre_prod)) % 10000}",
            nombre_producto=nombre_prod,
            categoria="General"
        )
        db.add(dim_producto)
        db.commit()
        db.refresh(dim_producto)
    return dim_producto.id_producto

def get_or_create_maquina(db: Session, nombre_maq):
    if not nombre_maq:
        nombre_maq = "General"
    dim_maquina = db.query(models.DimMaquina).filter(models.DimMaquina.nombre_maquina == nombre_maq).first()
    if not dim_maquina:
        dim_maquina = models.DimMaquina(
            nombre_maquina=nombre_maq,
            sector_planta="Planta 1"
        )
        db.add(dim_maquina)
        db.commit()
        db.refresh(dim_maquina)
    return dim_maquina.id_maquina

import os
import uuid

from langchain_google_genai import GoogleGenerativeAIEmbeddings


def approve_staging_record(db: Session, table_type: str, id_carga: int):
    if table_type == "operaciones":
        model = models.StagingOperaciones
    elif table_type == "finanzas":
        model = models.StagingFinanzas
    else:
        model = models.StagingOtros

    record = db.query(model).filter(model.id_carga == id_carga).first()
    if not record:
        return None

    if record.estado_validacion == "APROBADO":
        return record

    record.estado_validacion = "APROBADO"

    # 1. Obtener o crear dimensión de Tiempo
    id_tiempo = get_or_create_tiempo(db, record.fecha_operacion)

    if table_type == "operaciones":
        id_producto = get_or_create_producto(db, record.producto)
        id_maquina = get_or_create_maquina(db, record.maquina)

        # Insertar Hecho de Producción
        fact = models.FactProduccion(
            id_archivo=record.id_archivo,
            id_maquina=id_maquina,
            id_producto=id_producto,
            id_tiempo=id_tiempo,
            cantidad_ok=record.cantidad_producida or 0,
            cantidad_merma=record.cantidad_merma or 0,
            atributos_extra=record.atributos_extra,
            tenant_id=record.tenant_id
        )
        db.add(fact)

    elif table_type == "finanzas":
        id_producto = get_or_create_producto(db, record.producto)

        # Insertar Hecho de Finanzas
        fact = models.FactFinanzas(
            id_archivo=record.id_archivo,
            id_producto=id_producto,
            id_tiempo=id_tiempo,
            costo_material=record.costo_material or 0,
            ingreso_venta=record.precio_venta or 0,
            atributos_extra=record.atributos_extra,
            tenant_id=record.tenant_id
        )
        db.add(fact)
    else:
        # Nuevos tipos específicos del ERP Analítico
        # Se migran a sus tablas fact correspondientes según tipo_registro
        extra = record.atributos_extra or {}
        tipo_reg = getattr(record, "tipo_registro", None) or ""

        def safe_float(val, default=None):
            try:
                return float(val) if val is not None else default
            except (TypeError, ValueError):
                return default

        if tipo_reg == "mantenimiento":
            id_maquina = get_or_create_maquina(db, record.entidad_principal or "Sin especificar")
            fact = models.FactMantenimiento(
                id_archivo=record.id_archivo,
                id_tiempo=id_tiempo,
                id_maquina=id_maquina,
                tipo_parada=extra.get("tipo_parada") or extra.get("_turno") or "sin_clasificar",
                horas_parada=safe_float(extra.get("horas_parada") or extra.get("_metrica_1") or record.valor_principal),
                horas_produccion_planificada=safe_float(extra.get("horas_planificadas") or extra.get("_metrica_2")),
                causa=extra.get("causa") or extra.get("_observaciones"),
                atributos_extra={k: v for k, v in extra.items() if not k.startswith("_")},
                tenant_id=record.tenant_id,
            )
            db.add(fact)

        elif tipo_reg == "energia":
            id_maquina = None
            if record.entidad_principal:
                id_maquina = get_or_create_maquina(db, record.entidad_principal)
            fact = models.FactEnergia(
                id_archivo=record.id_archivo,
                id_tiempo=id_tiempo,
                id_maquina=id_maquina,
                kwh_consumidos=safe_float(extra.get("kwh") or extra.get("kwh_consumidos") or extra.get("_metrica_1") or record.valor_principal),
                costo_kwh=safe_float(extra.get("costo_kwh") or extra.get("precio_kwh") or extra.get("_metrica_2")),
                m3_gas=safe_float(extra.get("m3_gas") or extra.get("gas_m3")),
                costo_gas=safe_float(extra.get("costo_gas") or extra.get("precio_gas")),
                sector=record.entidad_principal,
                atributos_extra={k: v for k, v in extra.items() if not k.startswith("_")},
                tenant_id=record.tenant_id,
            )
            db.add(fact)

        elif tipo_reg in ("rrhh", "asistencia"):
            fact = models.FactRRHH(
                id_archivo=record.id_archivo,
                id_tiempo=id_tiempo,
                legajo_empleado=extra.get("legajo") or extra.get("id_empleado") or str(id_carga),
                nombre_empleado=record.entidad_principal,
                departamento=extra.get("departamento") or extra.get("area") or extra.get("sector"),
                horas_trabajadas=safe_float(extra.get("horas_trabajadas") or extra.get("horas") or extra.get("_metrica_1") or record.valor_principal),
                horas_extra=safe_float(extra.get("horas_extra") or extra.get("extra") or extra.get("_metrica_2")),
                ausencias_dias=safe_float(extra.get("ausencias") or extra.get("dias_ausencia") or extra.get("ausencias_dias")),
                costo_laboral=safe_float(extra.get("costo_laboral") or extra.get("salario") or extra.get("remuneracion")),
                atributos_extra={k: v for k, v in extra.items() if not k.startswith("_")},
                tenant_id=record.tenant_id,
            )
            db.add(fact)

        elif tipo_reg == "inventario":
            id_producto = get_or_create_producto(db, record.entidad_principal or "Producto General")
            fact = models.FactInventario(
                id_archivo=record.id_archivo,
                id_tiempo=id_tiempo,
                id_producto=id_producto,
                stock_inicial=safe_float(extra.get("stock_inicial") or extra.get("inicial") or extra.get("_metrica_1") or record.valor_principal),
                stock_final=safe_float(extra.get("stock_final") or extra.get("final") or extra.get("_metrica_2")),
                costo_unitario=safe_float(extra.get("costo_unitario") or extra.get("costo") or extra.get("precio_costo")),
                atributos_extra={k: v for k, v in extra.items() if not k.startswith("_")},
                tenant_id=record.tenant_id,
            )
            db.add(fact)

    # ==========================================
    # MIGRACIÓN A UI GENERATIVA (Módulos)
    # Todos excepto Operaciones y Finanzas van a FactDinamica
    # ya que Operaciones y Finanzas tienen sus propios Dashboards dedicados.
    # ==========================================
    tipo_general = getattr(record, "tipo_registro", None) or table_type

    if tipo_general not in ["operaciones", "produccion", "finanzas"]:
        extra_ui = record.atributos_extra or {}
        origen_hoja = extra_ui.get("origen_hoja", tipo_general)
        origen_slug = origen_hoja.lower().replace(" ", "_") if origen_hoja else tipo_general
        raw_data = extra_ui.get("_raw_data", {})

        if not raw_data:
            raw_data = {k: v for k, v in extra_ui.items() if not k.startswith("_")}
            if hasattr(record, "fecha_operacion") and record.fecha_operacion:
                raw_data["fecha"] = record.fecha_operacion.isoformat()
            if hasattr(record, "entidad_principal"):
                raw_data["entidad"] = record.entidad_principal
            elif hasattr(record, "maquina"):
                raw_data["maquina"] = record.maquina
            elif hasattr(record, "producto"):
                raw_data["producto"] = record.producto

            if hasattr(record, "valor_principal") and record.valor_principal is not None:
                raw_data["valor"] = float(record.valor_principal)
            if hasattr(record, "cantidad_producida") and record.cantidad_producida is not None:
                raw_data["cantidad"] = float(record.cantidad_producida)
            if hasattr(record, "precio_venta") and record.precio_venta is not None:
                raw_data["precio"] = float(record.precio_venta)

        fact_d = models.FactDinamica(
            tenant_id=record.tenant_id,
            origen_datos=origen_slug,
            datos=raw_data,
            estado_validacion="APROBADO",
            id_carga=record.id_carga
        )
        db.add(fact_d)

        # Crear MetadatosGraficos si no existe (para que aparezca en Módulos)
        nombre_default = " ".join(w.capitalize() for w in origen_slug.replace("_", " ").split())
        existing_meta = db.query(models.MetadatosGraficos).filter(
            models.MetadatosGraficos.tenant_id == record.tenant_id,
            models.MetadatosGraficos.origen_datos == origen_slug,
        ).first()
        if not existing_meta:
            db.add(models.MetadatosGraficos(
                tenant_id=record.tenant_id,
                origen_datos=origen_slug,
                nombre_display=nombre_default,
                config_ui={"dominio": tipo_general, "color": "#6366f1", "kpis": [], "charts": [], "rankings": []},
            ))

    db.commit()
    db.refresh(record)

    # Actualizar estado del archivo en cargas_historial
    _update_carga_estado(db, record.id_archivo, model)

    # 2. Generar embedding vectorial para RAG (Trazabilidad Documental)

    try:
        from langchain_community.vectorstores import PGVector

        from .services.ai_service import get_embeddings_for_tenant, get_tenant_ia_config

        rec_tid = getattr(record, "tenant_id", None)
        ia_cfg = get_tenant_ia_config(db, tenant_id=rec_tid)
        embeddings, collection_name = get_embeddings_for_tenant(ia_config=ia_cfg, tenant_id=rec_tid)
        if embeddings is not None:
            texto_documento = ""
            if table_type == "operaciones":
                texto_documento = f"Dato Operativo: En la fecha {record.fecha_operacion}, el producto '{record.producto}' manufacturado en la '{record.maquina}' registró {record.cantidad_producida or 0} unidades OK y {record.cantidad_merma or 0} mermas."
            elif table_type == "finanzas":
                texto_documento = f"Dato Financiero: En la fecha {record.fecha_operacion}, el producto '{record.producto}' reportó ingresos de {record.precio_venta or 0} ARS y costos de {record.costo_material or 0} ARS."
            else:
                texto_documento = f"Dato {table_type.upper()}: En la fecha {record.fecha_operacion}, la entidad '{record.entidad_principal}' reportó un valor de {record.valor_principal or 0}. Detalles extra: {record.atributos_extra}"

            CONNECTION_STRING = os.getenv("DATABASE_URL", "postgresql+psycopg2://postgres:postgres@db:5432/tesinadb")
            if CONNECTION_STRING.startswith("postgresql://") and "+psycopg2" not in CONNECTION_STRING:
                CONNECTION_STRING = CONNECTION_STRING.replace("postgresql://", "postgresql+psycopg2://", 1)

            vectorstore = PGVector(
                collection_name=collection_name,
                connection_string=CONNECTION_STRING,
                embedding_function=embeddings,
            )

            meta = {"fuente": f"Lote_Aprobado_ID_{id_carga}", "tipo": table_type}
            if rec_tid is not None:
                meta["tenant_id"] = str(rec_tid)
            vectorstore.add_texts(
                texts=[texto_documento],
                metadatas=[meta]
            )
    except Exception as e:
        print(f"Error vectorizando registro en PGVector: {e}")

    return record
def get_parametros(db: Session):
    params = db.query(models.ParametrosEmpresa).first()
    if not params:
        params = models.ParametrosEmpresa(
            limite_merma_tolerable=5.0,
            objetivo_margen_neto=20.0,
            objetivo_oee=85.0,
            parametros_custom={},
            parametros_categorias={
                "produccion": {
                    "oee_objetivo": {"valor": 85.0, "unidad": "%", "descripcion": "Overall Equipment Effectiveness"},
                    "limite_merma": {"valor": 5.0, "unidad": "%", "descripcion": "Porcentaje maximo de desperdicios admitido"},
                },
                "financiero": {
                    "margen_rentabilidad": {"valor": 20.0, "unidad": "%", "descripcion": "Beneficio bruto minimo aceptable"},
                },
                "rrhh": {},
                "logistica": {},
                "custom": {}
            }
        )
        db.add(params)
        db.commit()
        db.refresh(params)
    return params

def update_parametros(db: Session, limite_merma: float, objetivo_margen: float, objetivo_oee: float, parametros_custom: dict = {}, parametros_categorias: dict = None):
    params = get_parametros(db)
    params.limite_merma_tolerable = limite_merma
    params.objetivo_margen_neto = objetivo_margen
    params.objetivo_oee = objetivo_oee
    params.parametros_custom = parametros_custom
    if parametros_categorias is not None:
        params.parametros_categorias = parametros_categorias
    params.fecha_actualizacion = datetime.now().date()
    db.commit()
    db.refresh(params)
    return params

def get_parametros_flat(db: Session) -> dict:
    """Aplana todos los parametros (fijos + categorias) en un dict simple para inyectar al prompt de IA."""
    params = get_parametros(db)
    flat = {
        "Limite de Merma Tolerable": f"{params.limite_merma_tolerable}%",
        "Margen de Rentabilidad Objetivo": f"{params.objetivo_margen_neto}%",
        "Objetivo de OEE": f"{params.objetivo_oee}%",
    }
    # Merge parametros_custom
    if params.parametros_custom:
        for key, value in params.parametros_custom.items():
            flat[f"custom_{key}"] = value
    # Merge parametros_categorias
    if params.parametros_categorias:
        for categoria, kpis in params.parametros_categorias.items():
            if isinstance(kpis, dict):
                for kpi_name, kpi_data in kpis.items():
                    if isinstance(kpi_data, dict) and "valor" in kpi_data:
                        unidad = kpi_data.get("unidad", "")
                        flat[f"{categoria}_{kpi_name}"] = f"{kpi_data['valor']}{unidad}"
                    else:
                        flat[f"{categoria}_{kpi_name}"] = kpi_data
    return flat

