import pandas as pd
from sqlalchemy import and_, func
from sqlalchemy.orm import Session

from .. import models, schemas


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

    oee = 0
    if prod_total > 0:
        calidad = prod_total / (prod_total + mermas_totales)
        oee = calidad * 100

    return {
        "kpis": {
            "ingresos": float(ingresos_totales),
            "costos": float(costos_totales),
            "mermas": int(mermas_totales),
            "produccion": int(prod_total),
            "oee": round(float(oee), 2),
            "alertas_activas": 0
        },
        "chartData": [],
        "tableData": [],
        "pieData": []
    }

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
