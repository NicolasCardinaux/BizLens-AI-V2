"""
app/etl/loader.py — BizLens AI ETL Package

Fase 3 del pipeline ETL: inserción de registros en las tablas de staging.

Función pública:
    insert_records_to_staging(db, records, id_carga, tenant_id) -> int

Tipos de módulo soportados:
  - operaciones  → StagingOperaciones
  - finanzas     → StagingFinanzas
  - resto        → StagingOtros (con tipo_registro específico)

Al aprobar en el panel de Auditoría los registros se migran a sus tablas
Fact correspondientes (FactMantenimiento, FactEnergia, FactRRHH, FactInventario…).
"""
from typing import List

from sqlalchemy.orm import Session

from .. import models


def insert_records_to_staging(
    db: Session,
    records: List[dict],
    id_carga: int,
    tenant_id: int = None,
) -> int:
    """
    Inserta los registros extraídos en las tablas de staging correctas.

    Args:
        db:        Sesión SQLAlchemy activa.
        records:   Lista de dicts producida por extract_data_from_sheet_deterministic.
        id_carga:  ID del CargasHistorial al que pertenecen.
        tenant_id: ID del tenant (para particionado multi-tenant).

    Returns:
        Cantidad de registros insertados exitosamente (los que fallaron son ignorados con log).
    """
    added = 0

    for rec in records:
        try:
            tipo  = rec["tipo"]
            fecha = rec["fecha"]
            extra = rec.get("extra", {})

            if tipo == "operaciones":
                entidad = rec.get("entidad")
                maquina_cand = extra.get("maquina") or extra.get("linea") or extra.get("prensa") or extra.get("inyectora")
                producto_cand = extra.get("producto") or extra.get("familia_producto") or extra.get("articulo") or extra.get("sku")

                # Si la entidad principal detectada parece ser una máquina y hay un producto en extra, intercambiar
                if entidad and any(m in entidad.lower() for m in ["prensa", "inyectora", "torno", "linea", "línea", "centro", "maq"]) and producto_cand:
                    maquina_val = entidad
                    producto_val = str(producto_cand)
                else:
                    maquina_val = str(maquina_cand) if maquina_cand else entidad
                    producto_val = str(producto_cand) if producto_cand else entidad

                db.add(models.StagingOperaciones(
                    id_archivo=id_carga,
                    fecha_operacion=fecha,
                    turno=rec.get("turno"),
                    maquina=maquina_val,
                    producto=producto_val,
                    cantidad_producida=int(rec["metrica_1"]) if rec["metrica_1"] is not None else None,
                    cantidad_merma=int(rec["metrica_2"]) if rec["metrica_2"] is not None else None,
                    observaciones=rec.get("observaciones"),
                    atributos_extra=extra,
                    tenant_id=tenant_id,
                ))

            elif tipo == "finanzas":
                entidad = rec.get("entidad")
                # Si entidad es un Centro de Costos y hay una columna de familia/producto en extra, normalizar
                familia_cand = (
                    extra.get("familia_de_producto")
                    or extra.get("familia_producto")
                    or extra.get("producto")
                    or extra.get("articulo")
                    or extra.get("item")
                    or extra.get("sku")
                )
                if entidad and (entidad.lower().startswith("cc-") or "centro" in entidad.lower() or "costo" in entidad.lower()) and familia_cand:
                    extra["centro_de_costos"] = entidad
                    entidad = str(familia_cand)

                # Conciliación de Costo y Venta
                costo = rec.get("metrica_1")
                venta = rec.get("metrica_2")

                # Detectar costos desglosados en atributos extra
                cost_keys = [k for k in extra.keys() if any(ck in k.lower() for ck in ["costo_materia", "costo_directo", "costo_indirecto", "costo_fabricacion"])]
                cost_sum = sum(float(extra[k]) for k in cost_keys if isinstance(extra[k], (int, float)) and extra[k] > 0)

                # Detectar ingreso en atributos extra
                rev_keys = [k for k in extra.keys() if any(rk in k.lower() for rk in ["ingreso_total", "ingreso_facturado", "facturacion", "total_facturado", "venta_total"])]
                rev_val = next((float(extra[k]) for k in rev_keys if isinstance(extra[k], (int, float)) and extra[k] > 0), None)

                if rev_val is not None and (venta is None or venta == 0):
                    venta = rev_val
                    if cost_sum > 0 and (costo == rev_val or costo is None or costo == 0):
                        costo = cost_sum
                elif cost_sum > 0 and (costo is None or costo == 0):
                    costo = cost_sum

                db.add(models.StagingFinanzas(
                    id_archivo=id_carga,
                    fecha_operacion=fecha,
                    producto=entidad,
                    costo_material=costo,
                    precio_venta=venta,
                    atributos_extra=extra,
                    tenant_id=tenant_id,
                ))

            else:
                # mantenimiento, energia, rrhh, inventario, ventas, asistencia, logistica, otro
                # Todos via StagingOtros con tipo_registro específico.
                # Al aprobar en Auditoría se migran a sus tablas Fact correspondientes.
                db.add(models.StagingOtros(
                    id_archivo=id_carga,
                    fecha_operacion=fecha,
                    tipo_registro=tipo,
                    entidad_principal=rec.get("entidad"),
                    valor_principal=rec["metrica_1"],
                    atributos_extra={
                        **extra,
                        "_metrica_1":     str(rec["metrica_1"]) if rec["metrica_1"] is not None else None,
                        "_metrica_2":     str(rec["metrica_2"]) if rec["metrica_2"] is not None else None,
                        "_turno":         rec.get("turno"),
                        "_observaciones": rec.get("observaciones"),
                    },
                    tenant_id=tenant_id,
                ))

            added += 1

        except Exception as exc:
            print(f"[Loader] Error insertando registro: {exc}", flush=True)
            continue

    if added > 0:
        db.commit()

    return added
