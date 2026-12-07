"""
Parámetros Empresariales y Centro de Control de Umbrales — BizLens AI
======================================================================
Centro de configuración de KPIs, umbrales y objetivos de la empresa.
Garantiza trazabilidad y vinculación estricta al 100% entre parámetros,
reglas de negocio y columnas reales de archivos Excel (Core, Estándar y Personalizados).
"""
import json
import os
import re
from datetime import datetime
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import func
from sqlalchemy.orm import Session

from ..auth import get_current_user, require_role
from ..database import get_db, get_tenant_context
from ..models import (
    CargasHistorial,
    FactDinamica,
    FactFinanzas,
    FactMantenimiento,
    FactProduccion,
    MetadatosGraficos,
    ParametrosEmpresa,
    StagingFinanzas,
    StagingOperaciones,
    StagingOtros,
    Tenant,
    User,
)

router = APIRouter(prefix="/api/parametros", tags=["parametros"])


# ──────────────────────────────────────────────────────────────────────────────
# Schemas
# ──────────────────────────────────────────────────────────────────────────────

class SaveParametrosRequest(BaseModel):
    limite_merma: Optional[float] = None
    objetivo_margen: Optional[float] = None
    objetivo_oee: Optional[float] = None
    parametros_custom: Optional[Dict[str, Any]] = None
    parametros_categorias: Optional[Dict[str, Any]] = None


class AISuggestRequest(BaseModel):
    message: str
    categoria_foco: Optional[str] = None
    contexto_params: Optional[Dict[str, Any]] = None


class PreviewBindingRequest(BaseModel):
    source_id: str
    column_name: str
    operador: str = "<="
    valor_umbral: float
    metodo_evaluacion: str = "POR_REGISTRO"  # POR_REGISTRO, PROMEDIO, SUMA, MAXIMO, MINIMO


# ──────────────────────────────────────────────────────────────────────────────
# Helpers de Negocio & OEE Readiness
# ──────────────────────────────────────────────────────────────────────────────

def _get_or_create_params(db: Session, tenant_id: Optional[int]) -> ParametrosEmpresa:
    """Obtiene o crea los parámetros del tenant activo."""
    query = db.query(ParametrosEmpresa)
    if tenant_id:
        p = query.filter(ParametrosEmpresa.tenant_id == tenant_id).first()
        if not p:
            p = query.filter(ParametrosEmpresa.tenant_id.is_(None)).first()
    else:
        p = query.first()

    if not p:
        p = ParametrosEmpresa(tenant_id=tenant_id)
        db.add(p)
        db.commit()
        db.refresh(p)
    return p


def _check_oee_readiness(db: Session, tenant_id: int) -> dict:
    """
    Verifica si el tenant cuenta con todos los datos necesarios para calcular el OEE Efectivo:
      1. Disponibilidad: Horas de parada y mantenimiento (FactMantenimiento o StagingOtros).
      2. Rendimiento: Unidades producidas (FactProduccion o StagingOperaciones).
      3. Calidad: Cantidades conformes vs mermas (FactProduccion o StagingOperaciones).
    """
    # 1. Disponibilidad
    maint_count = db.query(FactMantenimiento).filter(
        FactMantenimiento.tenant_id == tenant_id,
        FactMantenimiento.horas_parada.isnot(None)
    ).count()
    if maint_count == 0:
        maint_count = db.query(StagingOtros).filter(
            StagingOtros.tenant_id == tenant_id,
            StagingOtros.tipo_registro == "mantenimiento"
        ).count()
    disponibilidad_ready = maint_count > 0

    # 2. Rendimiento
    prod_ok_count = db.query(FactProduccion).filter(
        FactProduccion.tenant_id == tenant_id,
        FactProduccion.cantidad_ok > 0
    ).count()
    if prod_ok_count == 0:
        prod_ok_count = db.query(StagingOperaciones).filter(
            StagingOperaciones.tenant_id == tenant_id,
            StagingOperaciones.cantidad_producida > 0
        ).count()
    rendimiento_ready = prod_ok_count > 0

    # 3. Calidad
    merma_count = db.query(FactProduccion).filter(
        FactProduccion.tenant_id == tenant_id,
        FactProduccion.cantidad_merma.isnot(None)
    ).count()
    if merma_count == 0:
        merma_count = db.query(StagingOperaciones).filter(
            StagingOperaciones.tenant_id == tenant_id,
            StagingOperaciones.cantidad_merma.isnot(None)
        ).count()
    calidad_ready = merma_count > 0

    can_activate = disponibilidad_ready and rendimiento_ready and calidad_ready

    missing_reasons = []
    if not disponibilidad_ready:
        missing_reasons.append("Faltan registros de Mantenimiento y Paradas de Máquina (Disponibilidad)")
    if not rendimiento_ready:
        missing_reasons.append("Faltan datos de Cantidad Producida estándar (Rendimiento)")
    if not calidad_ready:
        missing_reasons.append("Faltan registros de Mermas / Scrap (Calidad)")

    return {
        "can_activate": can_activate,
        "disponibilidad_ready": disponibilidad_ready,
        "rendimiento_ready": rendimiento_ready,
        "calidad_ready": calidad_ready,
        "missing_reasons": missing_reasons,
        "status_label": "Habilitado para Calibración" if can_activate else "Bloqueado (Faltan Datos Reales)",
    }


def _build_default_categories(oee_readiness: dict) -> dict:
    """Estructura base enriquecida para los parámetros por categoría con vinculación y switches."""
    return {
        "produccion": {
            "oee_objetivo": {
                "valor": 85.0,
                "unidad": "%",
                "descripcion": "Overall Equipment Effectiveness (OEE) Meta",
                "valor_minimo": 50.0,
                "valor_maximo": 100.0,
                "prioridad": "alta",
                "periodicidad": "mensual",
                "responsable": "Producción",
                "operador": ">=",
                "metodo_evaluacion": "PROMEDIO",
                "is_active": False,  # Apagado por defecto
                "requires_full_oee": True,
                "oee_readiness": oee_readiness,
                "data_binding": {
                    "source_id": "fact_produccion",
                    "column_name": "oee_calculado",
                    "columna_indice": 0,
                    "tipo_dato_requerido": "PERCENTAGE",
                    "is_linked": True,
                },
            },
            "limite_merma": {
                "valor": 5.0,
                "unidad": "%",
                "descripcion": "Porcentaje máximo de desperdicios y scrap admisible",
                "valor_minimo": 0.0,
                "valor_maximo": 20.0,
                "prioridad": "alta",
                "periodicidad": "mensual",
                "responsable": "Calidad",
                "operador": "<=",
                "metodo_evaluacion": "PROMEDIO",
                "is_active": True,
                "data_binding": {
                    "source_id": "fact_produccion",
                    "column_name": "cantidad_merma",
                    "columna_indice": 1,
                    "tipo_dato_requerido": "NUMBER",
                    "is_linked": True,
                },
            },
            "disponibilidad_minima": {
                "valor": 90.0,
                "unidad": "%",
                "descripcion": "Disponibilidad mínima de equipos en línea de producción",
                "valor_minimo": 70.0,
                "valor_maximo": 100.0,
                "prioridad": "media",
                "periodicidad": "semanal",
                "responsable": "Mantenimiento",
                "operador": ">=",
                "metodo_evaluacion": "PROMEDIO",
                "is_active": False,  # Apagado por defecto
                "data_binding": {
                    "source_id": "fact_mantenimiento",
                    "column_name": "horas_parada",
                    "columna_indice": 2,
                    "tipo_dato_requerido": "NUMBER",
                    "is_linked": False,
                },
            },
        },
        "financiero": {
            "margen_rentabilidad": {
                "valor": 20.0,
                "unidad": "%",
                "descripcion": "Margen de ganancia bruta mínimo sobre ventas",
                "valor_minimo": 5.0,
                "valor_maximo": 60.0,
                "prioridad": "alta",
                "periodicidad": "mensual",
                "responsable": "Dirección",
                "operador": ">=",
                "metodo_evaluacion": "PROMEDIO",
                "is_active": True,
                "data_binding": {
                    "source_id": "fact_finanzas",
                    "column_name": "ingreso_venta",
                    "columna_indice": 0,
                    "tipo_dato_requerido": "CURRENCY",
                    "is_linked": True,
                },
            },
            "costo_max_unidad": {
                "valor": 1500.0,
                "unidad": "$",
                "descripcion": "Costo unitario directo máximo admisible por producto",
                "valor_minimo": 0.0,
                "valor_maximo": 1000000.0,
                "prioridad": "media",
                "periodicidad": "mensual",
                "responsable": "Costos",
                "operador": "<=",
                "metodo_evaluacion": "POR_REGISTRO",
                "is_active": False,  # Apagado por defecto
                "data_binding": {
                    "source_id": "fact_finanzas",
                    "column_name": "costo_material",
                    "columna_indice": 1,
                    "tipo_dato_requerido": "CURRENCY",
                    "is_linked": False,
                },
            },
        },
        "rrhh": {
            "horas_extra_max": {
                "valor": 50.0,
                "unidad": "hs/mes",
                "descripcion": "Límite máximo de horas extras por colaborador al mes",
                "valor_minimo": 0.0,
                "valor_maximo": 200.0,
                "prioridad": "media",
                "periodicidad": "mensual",
                "responsable": "RRHH",
                "operador": "<=",
                "metodo_evaluacion": "POR_REGISTRO",
                "is_active": False,
                "data_binding": {
                    "source_id": "dynamic_rrhh",
                    "column_name": "horas_extra",
                    "columna_indice": 0,
                    "tipo_dato_requerido": "NUMBER",
                    "is_linked": False,
                },
            },
            "rotacion_personal_max": {
                "valor": 3.0,
                "unidad": "%",
                "descripcion": "Tasa máxima admisible de rotación de personal (turnover)",
                "valor_minimo": 0.0,
                "valor_maximo": 25.0,
                "prioridad": "media",
                "periodicidad": "mensual",
                "responsable": "RRHH",
                "operador": "<=",
                "metodo_evaluacion": "PROMEDIO",
                "is_active": False,
                "data_binding": {
                    "source_id": "dynamic_rrhh",
                    "column_name": "tasa_rotacion",
                    "columna_indice": 1,
                    "tipo_dato_requerido": "PERCENTAGE",
                    "is_linked": False,
                },
            },
        },
        "asistencia": {
            "ausentismo_max": {
                "valor": 5.0,
                "unidad": "%",
                "descripcion": "Tasa máxima de ausentismo mensual tolerable en planta y oficinas",
                "valor_minimo": 0.0,
                "valor_maximo": 30.0,
                "prioridad": "alta",
                "periodicidad": "mensual",
                "responsable": "Asistencia",
                "operador": "<=",
                "metodo_evaluacion": "PROMEDIO",
                "is_active": False,
                "data_binding": {
                    "source_id": "dynamic_asistencia",
                    "column_name": "porcentaje_ausentismo",
                    "columna_indice": 0,
                    "tipo_dato_requerido": "PERCENTAGE",
                    "is_linked": False,
                },
            },
            "llegadas_tarde_max": {
                "valor": 3.0,
                "unidad": "veces/mes",
                "descripcion": "Tolerancia de llegadas tarde por colaborador al mes",
                "valor_minimo": 0.0,
                "valor_maximo": 10.0,
                "prioridad": "baja",
                "periodicidad": "mensual",
                "responsable": "Asistencia",
                "operador": "<=",
                "metodo_evaluacion": "POR_REGISTRO",
                "is_active": False,
                "data_binding": {
                    "source_id": "dynamic_asistencia",
                    "column_name": "tardanzas",
                    "columna_indice": 1,
                    "tipo_dato_requerido": "NUMBER",
                    "is_linked": False,
                },
            },
        },
        "ventas": {
            "meta_facturacion": {
                "valor": 1000000.0,
                "unidad": "$",
                "descripcion": "Objetivo mínimo de facturación / ventas mensuales",
                "valor_minimo": 0.0,
                "valor_maximo": 100000000.0,
                "prioridad": "alta",
                "periodicidad": "mensual",
                "responsable": "Ventas",
                "operador": ">=",
                "metodo_evaluacion": "SUMA",
                "is_active": False,
                "data_binding": {
                    "source_id": "dynamic_ventas",
                    "column_name": "monto_total",
                    "columna_indice": 0,
                    "tipo_dato_requerido": "CURRENCY",
                    "is_linked": False,
                },
            },
            "descuento_comercial_max": {
                "valor": 15.0,
                "unidad": "%",
                "descripcion": "Descuento comercial máximo autorizado por operación",
                "valor_minimo": 0.0,
                "valor_maximo": 50.0,
                "prioridad": "media",
                "periodicidad": "mensual",
                "responsable": "Comercial",
                "operador": "<=",
                "metodo_evaluacion": "POR_REGISTRO",
                "is_active": False,
                "data_binding": {
                    "source_id": "dynamic_ventas",
                    "column_name": "porcentaje_descuento",
                    "columna_indice": 1,
                    "tipo_dato_requerido": "PERCENTAGE",
                    "is_linked": False,
                },
            },
        },
        "inventario": {
            "stock_seguridad": {
                "valor": 7.0,
                "unidad": "días",
                "descripcion": "Stock mínimo de seguridad para inventarios y materias primas",
                "valor_minimo": 1.0,
                "valor_maximo": 90.0,
                "prioridad": "alta",
                "periodicidad": "semanal",
                "responsable": "Almacén",
                "operador": ">=",
                "metodo_evaluacion": "POR_REGISTRO",
                "is_active": False,
                "data_binding": {
                    "source_id": "dynamic_inventario",
                    "column_name": "dias_stock",
                    "columna_indice": 0,
                    "tipo_dato_requerido": "NUMBER",
                    "is_linked": False,
                },
            },
            "merma_stock_max": {
                "valor": 2.0,
                "unidad": "%",
                "descripcion": "Pérdida o merma máxima admisible de stock en almacén",
                "valor_minimo": 0.0,
                "valor_maximo": 10.0,
                "prioridad": "media",
                "periodicidad": "mensual",
                "responsable": "Inventario",
                "operador": "<=",
                "metodo_evaluacion": "PROMEDIO",
                "is_active": False,
                "data_binding": {
                    "source_id": "dynamic_inventario",
                    "column_name": "merma_almacen",
                    "columna_indice": 1,
                    "tipo_dato_requerido": "PERCENTAGE",
                    "is_linked": False,
                },
            },
        },
        "logistica": {
            "lead_time_max": {
                "valor": 15.0,
                "unidad": "días",
                "descripcion": "Lead time o demora de entrega máxima aceptable a clientes",
                "valor_minimo": 1.0,
                "valor_maximo": 120.0,
                "prioridad": "media",
                "periodicidad": "semanal",
                "responsable": "Logística",
                "operador": "<=",
                "metodo_evaluacion": "POR_REGISTRO",
                "is_active": False,
                "data_binding": {
                    "source_id": "dynamic_logistica",
                    "column_name": "dias_entrega",
                    "columna_indice": 0,
                    "tipo_dato_requerido": "NUMBER",
                    "is_linked": False,
                },
            },
            "cumplimiento_otif": {
                "valor": 95.0,
                "unidad": "%",
                "descripcion": "Entregas completas y a tiempo (On-Time In-Full) objetivo",
                "valor_minimo": 50.0,
                "valor_maximo": 100.0,
                "prioridad": "alta",
                "periodicidad": "mensual",
                "responsable": "Despachos",
                "operador": ">=",
                "metodo_evaluacion": "PROMEDIO",
                "is_active": False,
                "data_binding": {
                    "source_id": "dynamic_logistica",
                    "column_name": "otif_cumplimiento",
                    "columna_indice": 1,
                    "tipo_dato_requerido": "PERCENTAGE",
                    "is_linked": False,
                },
            },
        },
        "custom": {},
    }


# ──────────────────────────────────────────────────────────────────────────────
# Endpoints Principales
# ──────────────────────────────────────────────────────────────────────────────

@router.get("")
def get_parametros(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Retorna todos los parámetros del tenant activo con metadatos de vinculación,
    estado de activación (is_active) y el estado de preparación para OEE.
    """
    tenant_id = get_tenant_context() or current_user.tenant_id
    p = _get_or_create_params(db, tenant_id)

    # 1. Evaluar disponibilidad de datos para OEE
    oee_readiness = _check_oee_readiness(db, tenant_id or 1)

    # 2. Cargar categorías existentes o armar defaults
    stored_cats = p.parametros_categorias or {}
    defaults = _build_default_categories(oee_readiness)

    # Fusionar categorías preservando valores y data_binding guardados
    merged_cats = {}
    all_keys = set(defaults.keys()) | set(stored_cats.keys())

    for cat in all_keys:
        def_params = defaults.get(cat, {})
        stored_params = stored_cats.get(cat, {})
        if not isinstance(stored_params, dict):
            stored_params = {}

        merged_cat_params = {}
        param_keys = set(def_params.keys()) | set(stored_params.keys())
        for p_key in param_keys:
            def_item = def_params.get(p_key, {})
            stored_item = stored_params.get(p_key, {})
            if not isinstance(stored_item, dict):
                stored_item = {"valor": stored_item}

            merged_item = {**def_item, **stored_item}

            # Si es OEE objetivo, actualizar su readiness en tiempo real
            if p_key == "oee_objetivo":
                merged_item["oee_readiness"] = oee_readiness
                if not oee_readiness["can_activate"]:
                    merged_item["is_active"] = False

            # Asegurar flags mínimos
            if "is_active" not in merged_item:
                merged_item["is_active"] = False
            if "metodo_evaluacion" not in merged_item:
                merged_item["metodo_evaluacion"] = "POR_REGISTRO"
            if "operador" not in merged_item:
                merged_item["operador"] = "<="

            merged_cat_params[p_key] = merged_item

        merged_cats[cat] = merged_cat_params

    return {
        "limite_merma_tolerable": float(p.limite_merma_tolerable) if p.limite_merma_tolerable else 5.0,
        "objetivo_margen_neto": float(p.objetivo_margen_neto) if p.objetivo_margen_neto else 20.0,
        "objetivo_oee": float(p.objetivo_oee) if p.objetivo_oee else 85.0,
        "parametros_custom": p.parametros_custom or {},
        "parametros_categorias": merged_cats,
        "oee_readiness": oee_readiness,
        "fecha_actualizacion": p.fecha_actualizacion.isoformat() if p.fecha_actualizacion else None,
    }


@router.post("")
def save_parametros(
    req: SaveParametrosRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("gerente", "superadmin_tenant", "superadmin_global"))
):
    """
    Guarda (upsert) todos los parámetros del tenant activo.
    Valida que el OEE no pueda ser encendido si faltan datos reales.
    """
    tenant_id = get_tenant_context() or current_user.tenant_id
    p = _get_or_create_params(db, tenant_id)

    # Verificar regla estricta de OEE si el usuario intenta activar OEE
    oee_readiness = _check_oee_readiness(db, tenant_id or 1)

    if req.parametros_categorias:
        # Sanitizar activación de OEE
        prod_cat = req.parametros_categorias.get("produccion", {})
        if isinstance(prod_cat, dict) and "oee_objetivo" in prod_cat:
            oee_item = prod_cat["oee_objetivo"]
            if isinstance(oee_item, dict) and oee_item.get("is_active") and not oee_readiness["can_activate"]:
                oee_item["is_active"] = False

        p.parametros_categorias = req.parametros_categorias

    if req.limite_merma is not None:
        p.limite_merma_tolerable = req.limite_merma
    if req.objetivo_margen is not None:
        p.objetivo_margen_neto = req.objetivo_margen
    if req.objetivo_oee is not None:
        p.objetivo_oee = req.objetivo_oee
    if req.parametros_custom is not None:
        p.parametros_custom = req.parametros_custom

    p.fecha_actualizacion = datetime.now().date()
    p.tenant_id = tenant_id

    db.commit()
    db.refresh(p)

    return {
        "status": "ok",
        "message": "Parámetros guardados y vinculados correctamente",
        "fecha": p.fecha_actualizacion.isoformat(),
        "oee_readiness": oee_readiness,
    }


# ──────────────────────────────────────────────────────────────────────────────
# Catálogo de Fuentes de Datos y Columnas Detectadas
# ──────────────────────────────────────────────────────────────────────────────

@router.get("/data-sources")
def get_available_data_sources(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Retorna el catálogo completo de fuentes de datos (Excels y Módulos) del tenant
    con sus nombres de columna reales, tipos detectados y muestras de datos.
    Permite a la UI de Parámetros mapear columnas de forma interactiva con Type Guarding.
    """
    tenant_id = get_tenant_context() or current_user.tenant_id
    sources = []

    # 1. Fuente Core: Producción y Planta (FactProduccion)
    prod_rows = db.query(FactProduccion).filter(FactProduccion.tenant_id == tenant_id).limit(10).all()
    prod_total = db.query(FactProduccion).filter(FactProduccion.tenant_id == tenant_id).count()

    prod_cols = [
        {"name": "cantidad_ok", "label": "Cantidad Conforme (OK)", "type": "NUMBER", "sample": [r.cantidad_ok for r in prod_rows if r.cantidad_ok is not None][:3]},
        {"name": "cantidad_merma", "label": "Cantidad Merma / Scrap", "type": "NUMBER", "sample": [r.cantidad_merma for r in prod_rows if r.cantidad_merma is not None][:3]},
    ]
    # Extraer columnas adicionales detectadas en atributos_extra
    if prod_rows:
        for r in prod_rows:
            if r.atributos_extra and isinstance(r.atributos_extra, dict):
                for k, v in r.atributos_extra.items():
                    if not k.startswith("_") and k != "origen_hoja" and not any(c["name"] == k for c in prod_cols):
                        is_num = isinstance(v, (int, float))
                        prod_cols.append({
                            "name": k,
                            "label": k.replace("_", " ").title(),
                            "type": "NUMBER" if is_num else "TEXT",
                            "sample": [str(v)],
                        })

    sources.append({
        "id": "fact_produccion",
        "label": "Operaciones y Planta (Core)",
        "categoria": "produccion",
        "tipo": "core",
        "total_registros": prod_total,
        "columns": prod_cols,
    })

    # 2. Fuente Core: Finanzas y Costos (FactFinanzas)
    fin_rows = db.query(FactFinanzas).filter(FactFinanzas.tenant_id == tenant_id).limit(10).all()
    fin_total = db.query(FactFinanzas).filter(FactFinanzas.tenant_id == tenant_id).count()

    fin_cols = [
        {"name": "ingreso_venta", "label": "Precio Venta / Ingreso", "type": "CURRENCY", "sample": [float(r.ingreso_venta) for r in fin_rows if r.ingreso_venta is not None][:3]},
        {"name": "costo_material", "label": "Costo Material / Directo", "type": "CURRENCY", "sample": [float(r.costo_material) for r in fin_rows if r.costo_material is not None][:3]},
    ]
    if fin_rows:
        for r in fin_rows:
            if r.atributos_extra and isinstance(r.atributos_extra, dict):
                for k, v in r.atributos_extra.items():
                    if not k.startswith("_") and k != "origen_hoja" and not any(c["name"] == k for c in fin_cols):
                        is_num = isinstance(v, (int, float))
                        fin_cols.append({
                            "name": k,
                            "label": k.replace("_", " ").title(),
                            "type": "NUMBER" if is_num else "TEXT",
                            "sample": [str(v)],
                        })

    sources.append({
        "id": "fact_finanzas",
        "label": "Finanzas y Costos (Core)",
        "categoria": "financiero",
        "tipo": "core",
        "total_registros": fin_total,
        "columns": fin_cols,
    })

    # 3. Fuentes Dinámicas: Módulos Empresariales y Personalizados (FactDinamica)
    origenes = db.query(FactDinamica.origen_datos).filter(
        FactDinamica.tenant_id == tenant_id,
        FactDinamica.estado_validacion == "APROBADO"
    ).distinct().all()

    for (origen,) in origenes:
        if not origen:
            continue
        first_rows = db.query(FactDinamica).filter(
            FactDinamica.tenant_id == tenant_id,
            FactDinamica.origen_datos == origen,
            FactDinamica.estado_validacion == "APROBADO"
        ).limit(10).all()

        total_reg = db.query(FactDinamica).filter(
            FactDinamica.tenant_id == tenant_id,
            FactDinamica.origen_datos == origen,
            FactDinamica.estado_validacion == "APROBADO"
        ).count()

        meta = db.query(MetadatosGraficos).filter(
            MetadatosGraficos.tenant_id == tenant_id,
            MetadatosGraficos.origen_datos == origen
        ).first()

        display_name = meta.nombre_display if meta and meta.nombre_display else origen.replace("_", " ").title()

        dynamic_cols = []
        if first_rows:
            all_keys = set()
            for r in first_rows:
                if r.datos and isinstance(r.datos, dict):
                    all_keys.update(r.datos.keys())

            for k in all_keys:
                if k.startswith("_") or k == "origen_hoja":
                    continue
                sample_vals = []
                is_numeric = True
                for r in first_rows:
                    if r.datos and k in r.datos:
                        v = r.datos[k]
                        if v is not None and str(v).strip() != "":
                            sample_vals.append(v)
                            if not isinstance(v, (int, float)):
                                # Intentar parsear número
                                try:
                                    float(str(v).replace("$", "").replace(",", "").replace("%", ""))
                                except ValueError:
                                    is_numeric = False

                col_type = "NUMBER" if is_numeric and len(sample_vals) > 0 else "TEXT"
                dynamic_cols.append({
                    "name": k,
                    "label": k.replace("_", " ").title(),
                    "type": col_type,
                    "sample": [str(s) for s in sample_vals[:3]],
                })

        sources.append({
            "id": f"dynamic_{origen}",
            "module_slug": origen,
            "label": display_name,
            "categoria": "personalizados" if origen not in ("rrhh", "asistencia", "logistica", "inventario", "ventas") else origen,
            "tipo": "dynamic",
            "total_registros": total_reg,
            "columns": dynamic_cols,
        })

    return {"sources": sources}


# ──────────────────────────────────────────────────────────────────────────────
# Previsualización en Vivo de Cumplimiento de Parámetros (Live Preview)
# ──────────────────────────────────────────────────────────────────────────────

@router.post("/preview")
def preview_parameter_binding(
    req: PreviewBindingRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Calcula en tiempo real el cumplimiento y distribución de un parámetro
    sobre los datos reales cargados por el tenant antes de confirmar el guardado.
    """
    tenant_id = get_tenant_context() or current_user.tenant_id

    # Extraer valores de la fuente indicada
    values = []

    if req.source_id == "fact_produccion":
        rows = db.query(FactProduccion).filter(FactProduccion.tenant_id == tenant_id).all()
        for r in rows:
            if hasattr(r, req.column_name):
                v = getattr(r, req.column_name)
                if v is not None:
                    values.append(float(v))
            elif r.atributos_extra and req.column_name in r.atributos_extra:
                v = r.atributos_extra[req.column_name]
                try:
                    values.append(float(v))
                except (ValueError, TypeError):
                    pass

    elif req.source_id == "fact_finanzas":
        rows = db.query(FactFinanzas).filter(FactFinanzas.tenant_id == tenant_id).all()
        for r in rows:
            if hasattr(r, req.column_name):
                v = getattr(r, req.column_name)
                if v is not None:
                    values.append(float(v))
            elif r.atributos_extra and req.column_name in r.atributos_extra:
                v = r.atributos_extra[req.column_name]
                try:
                    values.append(float(v))
                except (ValueError, TypeError):
                    pass

    elif req.source_id.startswith("dynamic_"):
        origen = req.source_id.replace("dynamic_", "")
        rows = db.query(FactDinamica).filter(
            FactDinamica.tenant_id == tenant_id,
            FactDinamica.origen_datos == origen,
            FactDinamica.estado_validacion == "APROBADO"
        ).all()
        for r in rows:
            if r.datos and req.column_name in r.datos:
                v = r.datos[req.column_name]
                try:
                    cleaned = str(v).replace("$", "").replace(",", "").replace("%", "").strip()
                    values.append(float(cleaned))
                except (ValueError, TypeError):
                    pass

    if not values:
        return {
            "has_data": False,
            "total_evaluated": 0,
            "min_val": 0,
            "max_val": 0,
            "avg_val": 0,
            "compliance_pct": 100.0,
            "violating_count": 0,
            "message": "No se encontraron registros numéricos para esta columna.",
        }

    total = len(values)
    min_v = min(values)
    max_v = max(values)
    avg_v = sum(values) / total

    # Evaluar operador
    op = req.operador
    target = req.valor_umbral
    method = req.metodo_evaluacion

    def _check(val: float) -> bool:
        if op == "<=": return val <= target
        if op == "<":  return val < target
        if op == ">=": return val >= target
        if op == ">":  return val > target
        return val == target

    if method == "PROMEDIO":
        agg_val = avg_v
        compliant = _check(agg_val)
        violating_count = 0 if compliant else total
        compliance_pct = 100.0 if compliant else 0.0
        evaluated_as = f"Promedio={round(agg_val, 2)}"

    elif method == "MAXIMO":
        agg_val = max_v
        compliant = _check(agg_val)
        violating_count = 0 if compliant else total
        compliance_pct = 100.0 if compliant else 0.0
        evaluated_as = f"Máximo={round(agg_val, 2)}"

    elif method == "MINIMO":
        agg_val = min_v
        compliant = _check(agg_val)
        violating_count = 0 if compliant else total
        compliance_pct = 100.0 if compliant else 0.0
        evaluated_as = f"Mínimo={round(agg_val, 2)}"

    elif method == "SUMA":
        agg_val = sum(values)
        compliant = _check(agg_val)
        violating_count = 0 if compliant else total
        compliance_pct = 100.0 if compliant else 0.0
        evaluated_as = f"Suma={round(agg_val, 2)}"

    else:
        # POR_REGISTRO — evalúa cada fila individualmente
        compliant_count = sum(1 for v in values if _check(v))
        violating_count = total - compliant_count
        compliance_pct = round((compliant_count / total) * 100, 1)
        evaluated_as = f"Fila a Fila ({total} registros)"

    return {
        "has_data": True,
        "total_evaluated": total,
        "min_val": round(min_v, 2),
        "max_val": round(max_v, 2),
        "avg_val": round(avg_v, 2),
        "compliance_pct": compliance_pct,
        "violating_count": violating_count,
        "evaluated_as": evaluated_as,
        "status": "success" if compliance_pct >= 90 else "warning" if compliance_pct >= 70 else "danger",
    }


# ──────────────────────────────────────────────────────────────────────────────
# Asistente Autónomo de IA para Creación de Parámetros
# ──────────────────────────────────────────────────────────────────────────────

@router.post("/ai-suggest")
async def ai_suggest_params(
    req: AISuggestRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Asistente Inteligente Copilot especializado en la creación, calibración
    y vinculación de parámetros y umbrales. Inspecciona las columnas y datos
    del tenant para proponer configuraciones estructuradas listas para aplicar.
    """
    try:
        from langchain_google_genai import ChatGoogleGenerativeAI
        api_key = os.getenv("GEMINI_API_KEY")
        if not api_key:
            raise ValueError("GEMINI_API_KEY no configurada")

        tenant_id = get_tenant_context() or current_user.tenant_id
        p = _get_or_create_params(db, tenant_id)
        params_ctx = p.parametros_categorias or {}

        # Obtener columnas disponibles para que la IA sepa qué vincular
        data_sources_info = get_available_data_sources(db, current_user)
        sources_summary = []
        for s in data_sources_info.get("sources", []):
            col_list = [f"{c['name']} ({c['type']})" for c in s.get("columns", [])]
            sources_summary.append(f"- Módulo '{s['label']}' (ID: {s['id']}): Columnas: {', '.join(col_list[:8])}")

        llm = ChatGoogleGenerativeAI(
            model="gemini-3.5-flash",
            google_api_key=api_key,
            temperature=0.1,
        )

        prompt = f"""Eres el Asistente de IA Senior de BizLens AI especializado en la definición y vinculación de parámetros empresariales.
Tu objetivo es asesorar al usuario y, cuando sea apropiado, generar una propuesta ESTRUCTURADA de un nuevo parámetro o umbral que el usuario pueda aplicar con 1 clic.

FUENTES DE DATOS Y COLUMNAS REALES DISPONIBLES EN EL SISTEMA:
{chr(10).join(sources_summary)}

PARÁMETROS ACTUALES CONFIGURADOS:
{json.dumps(params_ctx, ensure_ascii=False, indent=2)}

MENSAJE DEL USUARIO:
"{req.message}"

INSTRUCCIONES:
1. Responde de forma cordial, ejecutiva y en español explicando la recomendación técnica basada en benchmarks industriales.
2. Si el usuario solicita crear un parámetro, ajustar un límite o pregunta cómo controlar un área, genera al final de tu respuesta un bloque JSON delimitado por ```json_param ... ``` con la configuración lista para aplicar.

FORMATO DEL BLOQUE JSON SUGERIDO (solo si aplica):
```json_param
{{
  "categoria": "produccion|financiero|rrhh|logistica|custom",
  "key": "identificador_unico_snake_case",
  "nombre": "Nombre Descriptivo del Parámetro",
  "valor": 10.0,
  "unidad": "%|días|$|min|unidades",
  "descripcion": "Explicación clara del propósito de este umbral",
  "operador": "<=|>=|<|>|==",
  "metodo_evaluacion": "POR_REGISTRO|PROMEDIO|SUMA",
  "source_id": "fact_produccion|fact_finanzas|dynamic_<modulo>",
  "column_name": "nombre_columna_exacto",
  "prioridad": "alta|media|baja",
  "responsable": "Área Responsable",
  "is_active": true
}}
```

Responde con claridad."""

        res = await llm.ainvoke(prompt)
        text_resp = res.content.strip()

        # Extraer JSON de sugerencia si existe
        suggested_param = None
        match = re.search(r"```json_param\s*(\{.*?\})\s*```", text_resp, re.DOTALL)
        if match:
            try:
                suggested_param = json.loads(match.group(1))
                # Limpiar el bloque json de la respuesta conversacional
                text_resp = text_resp.replace(match.group(0), "").strip()
            except Exception:
                pass

        return {
            "response": text_resp,
            "suggested_parameter": suggested_param,
        }

    except ValueError as e:
        raise HTTPException(status_code=503, detail=f"IA no disponible: {str(e)}")
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error interno: {str(e)}")


# ──────────────────────────────────────────────────────────────────────────────
# Estado de Parámetros por Categoría (Para Ingesta Guardrail)
# ──────────────────────────────────────────────────────────────────────────────

@router.get("/status-by-category")
def get_parameters_status_by_category(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Retorna el estado de parametrización para cada categoría empresarial.
    Permite a la pantalla de Ingesta advertir al usuario si intenta cargar datos
    sin haber configurado previamente las reglas de control de esa área.
    """
    tenant_id = get_tenant_context() or current_user.tenant_id
    p = _get_or_create_params(db, tenant_id)
    cats = p.parametros_categorias or {}

    status = {}
    for cat_name in ["produccion", "financiero", "rrhh", "asistencia", "ventas", "inventario", "logistica", "custom"]:
        cat_params = cats.get(cat_name, {})
        active_count = 0
        if isinstance(cat_params, dict):
            for k, v in cat_params.items():
                if isinstance(v, dict) and v.get("is_active"):
                    active_count += 1
        status[cat_name] = {
            "has_active_params": active_count > 0,
            "active_count": active_count,
        }

    return status


# ──────────────────────────────────────────────────────────────────────────────
# Resumen Plano de Parámetros (usado por DepartamentosPage y Reportes)
# ──────────────────────────────────────────────────────────────────────────────

@router.get("/resumen")
def get_resumen_parametros(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Retorna un dict plano con todos los valores numéricos activos.
    Usado por DepartamentosPage y ReportesPage para inyectar parámetros en gráficos.
    """
    tenant_id = get_tenant_context() or current_user.tenant_id
    p = _get_or_create_params(db, tenant_id)

    resumen: dict = {
        "limite_merma": float(p.limite_merma_tolerable) if p.limite_merma_tolerable else 5.0,
        "margen_minimo": float(p.objetivo_margen_neto) if p.objetivo_margen_neto else 20.0,
        "oee_objetivo": float(p.objetivo_oee) if p.objetivo_oee else 85.0,
    }

    cats = p.parametros_categorias or {}
    for cat_name, params in cats.items():
        if not isinstance(params, dict):
            continue
        for param_key, param_data in params.items():
            if not isinstance(param_data, dict):
                continue
            if param_data.get("is_active") and "valor" in param_data:
                resumen[f"{cat_name}.{param_key}"] = param_data["valor"]

    return resumen


# ──────────────────────────────────────────────────────────────────────────────
# Escáner de Excel → Genera Stubs de Parámetros con IA
# ──────────────────────────────────────────────────────────────────────────────

class ScanExcelRequest(BaseModel):
    temp_filename: Optional[str] = None   # archivo temporal (subido pero no procesado)
    source_id: Optional[str] = None       # fuente ya en BD (ej: "fact_finanzas", "dynamic_logistica")
    categoria_sugerida: Optional[str] = None  # hint de categoría para la IA


@router.post("/scan-excel")
async def scan_excel_for_params(
    req: ScanExcelRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Escanea un Excel (temporal o ya en BD) y usa IA para generar stubs de parámetros:
    - Extrae cabeceras y detecta tipos de columna (NUMBER, PERCENTAGE, CURRENCY, TEXT, DATE).
    - Calcula header_hash = SHA256 de los nombres de columna.
    - Llama al LLM para sugerir nombre, categoría, operador y unidad por cada columna numérica.
    - Devuelve una lista de ParameterStub listos para que el usuario rellene los valores.
    """
    import hashlib
    import os as _os
    import tempfile

    stubs = []
    header_hash = None
    source_label = "Archivo Escaneado"
    final_source_id = req.source_id or "unknown"

    # ── Caso 1: Escanear desde fuente ya en BD ────────────────────────────────
    if req.source_id and not req.temp_filename:
        data_sources_resp = get_available_data_sources(db, current_user)
        found_source = next(
            (s for s in data_sources_resp.get("sources", []) if s["id"] == req.source_id),
            None
        )
        if not found_source:
            raise HTTPException(status_code=404, detail=f"Fuente '{req.source_id}' no encontrada.")

        source_label = found_source["label"]
        columns = found_source.get("columns", [])
        col_names = [c["name"] for c in columns]
        header_hash = hashlib.sha256("|".join(sorted(col_names)).encode()).hexdigest()

        numeric_cols = [c for c in columns if c["type"] in ("NUMBER", "CURRENCY", "PERCENTAGE")]

        stubs_raw = [
            {
                "column_name": c["name"],
                "column_index": i,
                "detected_type": c["type"],
                "sample": c.get("sample", []),
            }
            for i, c in enumerate(numeric_cols)
        ]

    # ── Caso 2: Escanear desde archivo temporal ───────────────────────────────
    elif req.temp_filename:
        import pandas as pd

        uploads_dir = _os.getenv("UPLOAD_DIR", "/tmp/uploads")
        file_path = _os.path.join(uploads_dir, req.temp_filename)

        if not _os.path.exists(file_path):
            raise HTTPException(status_code=404, detail=f"Archivo temporal '{req.temp_filename}' no encontrado.")

        try:
            xl = pd.ExcelFile(file_path)
            all_col_names = []
            stubs_raw = []
            col_idx = 0

            for sheet_name in xl.sheet_names:
                df = xl.parse(sheet_name, nrows=5)  # Solo primeras 5 filas para inferir tipos
                for col in df.columns:
                    col_str = str(col).strip()
                    all_col_names.append(col_str)
                    col_series = df[col].dropna()

                    # Detectar tipo
                    if col_series.empty:
                        col_type = "TEXT"
                    elif pd.api.types.is_numeric_dtype(col_series):
                        # Distinguir porcentaje vs moneda vs número puro
                        max_val = float(col_series.max())
                        if 0 < max_val <= 1.0:
                            col_type = "PERCENTAGE"
                        elif max_val > 1000:
                            col_type = "CURRENCY"
                        else:
                            col_type = "NUMBER"
                    elif pd.api.types.is_datetime64_any_dtype(col_series):
                        col_type = "DATE"
                    else:
                        # Intentar convertir strings numéricos
                        try:
                            pd.to_numeric(col_series.astype(str).str.replace("$", "").str.replace("%", "").str.replace(",", ""))
                            col_type = "NUMBER"
                        except Exception:
                            col_type = "TEXT"

                    sample_vals = [str(v) for v in col_series.head(3).tolist()]

                    if col_type in ("NUMBER", "CURRENCY", "PERCENTAGE"):
                        stubs_raw.append({
                            "column_name": col_str,
                            "column_index": col_idx,
                            "detected_type": col_type,
                            "sheet": sheet_name,
                            "sample": sample_vals,
                        })
                    col_idx += 1

            header_hash = hashlib.sha256("|".join(sorted(all_col_names)).encode()).hexdigest()
            source_label = req.temp_filename
            final_source_id = f"temp_{req.temp_filename}"

        except Exception as e:
            raise HTTPException(status_code=500, detail=f"Error al leer el Excel: {str(e)}")
    else:
        raise HTTPException(status_code=400, detail="Debe proporcionar temp_filename o source_id.")

    if not stubs_raw:
        return {
            "source_id": final_source_id,
            "source_label": source_label,
            "header_hash": header_hash,
            "stubs": [],
            "message": "No se detectaron columnas numéricas en el archivo.",
        }

    # ── Llamada a IA para enriquecer los stubs ────────────────────────────────
    try:
        from langchain_google_genai import ChatGoogleGenerativeAI
        api_key = os.getenv("GEMINI_API_KEY")

        if api_key:
            llm = ChatGoogleGenerativeAI(
                model="gemini-3.5-flash",
                google_api_key=api_key,
                temperature=0.1,
            )

            cols_list = "\n".join(
                f"- {s['column_name']} (tipo: {s['detected_type']}, muestras: {', '.join(str(x) for x in s.get('sample', [])[:3])})"
                for s in stubs_raw
            )
            cat_hint = req.categoria_sugerida or "desconocida"

            prompt = f"""Eres un experto en KPIs y parámetros empresariales para sistemas de manufactura, logística y finanzas.
Analiza las siguientes columnas numéricas de un Excel de categoría '{cat_hint}' y para cada una sugiere:
- key: identificador snake_case único y descriptivo (ej: lead_time_max)
- label: nombre legible en español (ej: "Lead Time Máximo")
- categoria: una de [produccion, financiero, rrhh, logistica, custom]
- operador: el operador lógico más probable (<= o >= según si es un límite superior o inferior)
- unidad: la unidad más probable (%, $, días, hs, unidades, kg, etc.)
- descripcion: una línea explicando el propósito del control

COLUMNAS:
{cols_list}

Responde SOLO con un array JSON válido, sin markdown, sin explicaciones:
[{{"column_name":"...","key":"...","label":"...","categoria":"...","operador":"...","unidad":"...","descripcion":"..."}}]"""

            res = await llm.ainvoke(prompt)
            ai_text = res.content.strip()

            # Limpiar posibles backticks
            ai_text = re.sub(r"```json\s*|\s*```", "", ai_text).strip()

            try:
                ai_suggestions = json.loads(ai_text)
                ai_map = {s.get("column_name"): s for s in ai_suggestions if isinstance(s, dict)}
            except Exception:
                ai_map = {}
        else:
            ai_map = {}
    except Exception:
        ai_map = {}

    # ── Construir stubs finales ───────────────────────────────────────────────
    for raw in stubs_raw:
        col_name = raw["column_name"]
        ai = ai_map.get(col_name, {})

        stubs.append({
            "column_name": col_name,
            "column_index": raw["column_index"],
            "detected_type": raw["detected_type"],
            "sheet": raw.get("sheet"),
            "sample": raw.get("sample", []),
            "header_hash": header_hash,
            "source_id": final_source_id,
            # IA sugiere — el usuario completa valor umbral
            "suggested_key": ai.get("key", col_name.lower().replace(" ", "_")),
            "suggested_label": ai.get("label", col_name.replace("_", " ").title()),
            "suggested_categoria": ai.get("categoria", req.categoria_sugerida or "custom"),
            "suggested_operador": ai.get("operador", "<="),
            "suggested_unidad": ai.get("unidad", ""),
            "suggested_descripcion": ai.get("descripcion", ""),
            "valor": None,      # el usuario tiene que completar esto
            "is_prefilled": bool(ai),
        })

    return {
        "source_id": final_source_id,
        "source_label": source_label,
        "header_hash": header_hash,
        "stubs": stubs,
    }


# ──────────────────────────────────────────────────────────────────────────────
# Auto-Vinculación Inteligente de Parámetros por IA (1 Clic)
# ──────────────────────────────────────────────────────────────────────────────

class AutoLinkRequest(BaseModel):
    auto_activate: bool = True  # Activar automáticamente los que queden vinculados


@router.post("/auto-link")
async def auto_link_parameters(
    req: AutoLinkRequest = AutoLinkRequest(),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Escanea todas las tablas y fuentes de datos del tenant y vincula automáticamente
    cada parámetro con la columna real más compatible, evitando que el usuario deba
    configurar mapeos técnicos manualmente.
    """
    tenant_id = get_tenant_context() or current_user.tenant_id
    p = _get_or_create_params(db, tenant_id)
    oee_readiness = _check_oee_readiness(db, tenant_id or 1)

    stored_cats = p.parametros_categorias or {}
    defaults = _build_default_categories(oee_readiness)

    # Fusionar si hay categorías faltantes
    merged_cats = {}
    for cat, def_params in defaults.items():
        user_cat = stored_cats.get(cat, {}) if isinstance(stored_cats.get(cat), dict) else {}
        cat_merged = {}
        all_keys = set(def_params.keys()).union(user_cat.keys())
        for k in all_keys:
            def_item = def_params.get(k, {})
            user_item = user_cat.get(k, {})
            merged = {**def_item, **user_item}
            cat_merged[k] = merged
        merged_cats[cat] = cat_merged

    data_sources_info = get_available_data_sources(db, current_user)
    sources = data_sources_info.get("sources", [])

    # Diccionario de afinidad semántica pre-entrenado
    semantic_patterns = {
        "limite_merma": ["cantidad_merma", "merma", "scrap", "desperdicio", "defectuosos"],
        "disponibilidad_minima": ["horas_parada", "paradas", "tiempo_parada", "disponibilidad"],
        "oee_objetivo": ["oee_calculado", "oee"],
        "cumplimiento_programa": ["cumplimiento", "plan_cumplido", "porcentaje_cumplimiento"],
        "margen_rentabilidad": ["ingreso_venta", "precio_venta", "precio", "ingreso", "margen"],
        "costo_max_unidad": ["costo_material", "costo", "costo_unitario", "costo_directo"],
        "descuento_comercial_max": ["descuento", "porcentaje_descuento", "dto"],
        "meta_facturacion": ["monto_total", "total", "monto", "venta", "facturacion", "importe"],
        "horas_extra_max": ["horas_extra", "hs_extra", "extra", "horas_suplementarias"],
        "rotacion_personal_max": ["tasa_rotacion", "rotacion", "bajas", "turnover"],
        "ausentismo_max": ["porcentaje_ausentismo", "ausentismo", "dias_ausente", "inasistencias", "faltas"],
        "llegadas_tarde_max": ["tardanzas", "llegadas_tarde", "demoras", "tardanza"],
        "stock_seguridad": ["dias_stock", "stock", "cantidad_stock", "existencias", "unidades_stock"],
        "merma_stock_max": ["merma_almacen", "roturas", "scrap_stock", "merma_inventario"],
        "lead_time_max": ["dias_entrega", "lead_time", "demora_entrega", "dias_demora", "tiempo_entrega"],
        "cumplimiento_otif": ["otif_cumplimiento", "otif", "a_tiempo", "entregas_ok"],
    }

    linked_actions = []
    total_linked_now = 0

    for cat_name, cat_params in merged_cats.items():
        if not isinstance(cat_params, dict):
            continue

        for param_key, param_data in cat_params.items():
            if not isinstance(param_data, dict):
                continue

            current_binding = param_data.get("data_binding", {})
            is_already_linked = current_binding.get("is_linked") and current_binding.get("column_name")

            if is_already_linked:
                continue

            # Buscar columna compatible
            best_col = None
            best_src = None
            best_idx = 0
            best_type = "NUMBER"

            patterns = semantic_patterns.get(param_key, [param_key])

            # 1. Buscar en fuentes de la misma categoría o core
            for src in sources:
                src_cols = src.get("columns", [])
                for idx, col in enumerate(src_cols):
                    col_name_lower = col["name"].lower()
                    col_type = col.get("type", "NUMBER")

                    if col_type not in ("NUMBER", "CURRENCY", "PERCENTAGE"):
                        continue

                    # Coincidencia con patrones
                    if any(p in col_name_lower for p in patterns):
                        best_col = col["name"]
                        best_src = src
                        best_idx = idx
                        best_type = col_type
                        break

                if best_col:
                    break

            if best_col and best_src:
                param_data["data_binding"] = {
                    "source_id": best_src["id"],
                    "column_name": best_col,
                    "columna_indice": best_idx,
                    "tipo_dato_requerido": best_type,
                    "is_linked": True,
                }
                # Si se solicita auto activar y no es OEE bloqueado
                if req.auto_activate:
                    if param_key == "oee_objetivo":
                        if oee_readiness.get("can_activate"):
                            param_data["is_active"] = True
                    else:
                        param_data["is_active"] = True

                total_linked_now += 1
                linked_actions.append(
                    f"'{param_data.get('descripcion') or param_key}' vinculado a {best_src['label']} → {best_col}"
                )

    p.parametros_categorias = merged_cats
    db.commit()
    db.refresh(p)

    return {
        "status": "ok",
        "total_linked_now": total_linked_now,
        "message": f"Se auto-vincularon {total_linked_now} parámetros con sus columnas correspondientes." if total_linked_now > 0 else "Todos los parámetros ya se encontraban vinculados.",
        "linked_actions": linked_actions,
        "parametros_categorias": merged_cats,
    }

