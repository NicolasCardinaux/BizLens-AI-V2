from sqlalchemy.orm import Session

from .. import models, schemas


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
    from datetime import datetime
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
