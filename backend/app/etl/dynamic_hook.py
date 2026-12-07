"""
app/etl/dynamic_hook.py — BizLens AI ETL Package

Hook post-extracción para módulos dinámicos (no operaciones/finanzas).

Responsabilidades:
  1. Generar config_ui completo con Gemini para el dashboard dinámico.
  2. Upsert de MetadatosGraficos en DB.
  3. Insertar métricas en FactMetricasDinamicas.
  4. Vectorizar el módulo en pgvector para RAG del chat.
  5. Enviar notificación de módulo listo.

MIGRACIÓN: El monolito original lanzaba esto con threading.Thread + asyncio.run()
(un antipatrón en FastAPI/Celery). Ahora se llama como tarea Celery nativa:
  - process_dynamic_hook_task.delay(raw_rows, sheet_name, module_type, tenant_id, id_carga)

La función `run_dynamic_hook` es el entrypoint async para la tarea.
"""
import json
import logging
import re
from datetime import date, datetime
from typing import List, Optional

import pandas as pd
import sqlalchemy

from ..database import SessionLocal
from ..models import (
    FactDinamica,
    FactMetricasDinamicas,
    MetadatosGraficos,
)
from .constants import BUILTIN_MODULES, RAG_BATCH_SIZE, RAG_MAX_ENTITIES
from .llm import call_etl_llm, clean_json_from_response

logger = logging.getLogger(__name__)


# ──────────────────────────────────────────────────────────────────────────────
# Vectorización RAG
# ──────────────────────────────────────────────────────────────────────────────

async def _vectorize_dynamic_module(
    origen: str,
    config_ui: dict,
    raw_rows: list,
    tenant_id: int,
) -> None:
    """
    Vectoriza un módulo dinámico completo en pgvector para el chat RAG.

    Estrategia de chunking por entidad:
    - Detecta la columna de entidad principal.
    - Agrupa todas las filas de cada entidad → 1 documento rico por entidad.
    - Genera 1 documento de resumen del módulo completo.
    - Guarda en bizlens_docs con metadata {fuente, tipo, origen, tenant_id}.

    50.000 filas con 1.000 entidades únicas = 1.001 documentos (no 50.000 API calls).
    """
    if not raw_rows:
        return

    try:
        import os

        from langchain_community.vectorstores import PGVector

        from ..services.ai_service import get_embeddings_for_tenant

        embeddings, collection_name = get_embeddings_for_tenant(tenant_id=tenant_id)
        if embeddings is None:
            logger.info("[RAGVectorizer] Sin embeddings disponibles para tenant %s — saltando vectorización.", tenant_id)
            return

        CONNECTION_STRING = os.getenv(
            "DATABASE_URL",
            "postgresql+psycopg2://postgres:postgres@db:5432/tesinadb",
        )
        if CONNECTION_STRING.startswith("postgresql://") and "+psycopg2" not in CONNECTION_STRING:
            CONNECTION_STRING = CONNECTION_STRING.replace("postgresql://", "postgresql+psycopg2://", 1)
        vectorstore = PGVector(
            collection_name=collection_name,
            connection_string=CONNECTION_STRING,
            embedding_function=embeddings,
        )

        # ── 1. Detectar columna de entidad principal ──────────────────────────
        entity_col: Optional[str] = None
        rankings = config_ui.get("rankings", [])
        if rankings and rankings[0].get("columna_entidad"):
            entity_col = rankings[0]["columna_entidad"]

        if not entity_col and raw_rows:
            cols = list(raw_rows[0].keys())
            best_col, best_unique = None, 0
            for col in cols:
                vals = [str(r.get(col, "")) for r in raw_rows if r.get(col) not in (None, "", "nan")]
                unique_count = len(set(vals))
                try:
                    float(vals[0]) if vals else None
                    is_numeric = True
                except (ValueError, TypeError):
                    is_numeric = False
                if not is_numeric and unique_count > best_unique and unique_count < len(raw_rows) * 0.9:
                    best_col, best_unique = col, unique_count
            entity_col = best_col

        texts:     List[str]  = []
        metadatas: List[dict] = []
        nombre_modulo = origen.replace("_", " ").title()
        kpis_config   = config_ui.get("kpis", [])

        # ── 2. Documentos por entidad ─────────────────────────────────────────
        if entity_col:
            grupos: dict = {}
            for row in raw_rows:
                key = str(row.get(entity_col, "Sin identificar")).strip()
                grupos.setdefault(key, []).append(row)

            for entidad, filas in list(grupos.items())[:RAG_MAX_ENTITIES]:
                kpi_lineas = []
                for kpi in kpis_config:
                    col  = kpi.get("columna", "")
                    tipo = kpi.get("tipo", "suma")
                    vals = []
                    for f in filas:
                        try:
                            vals.append(float(f.get(col, "")))
                        except (ValueError, TypeError):
                            pass
                    if not vals:
                        continue
                    if tipo == "suma":
                        result = sum(vals)
                    elif tipo == "promedio":
                        result = sum(vals) / len(vals)
                    elif tipo == "max":
                        result = max(vals)
                    elif tipo == "min":
                        result = min(vals)
                    else:
                        result = len(vals)
                    kpi_lineas.append(
                        f"{kpi.get('nombre', col)}: {round(result, 2)} {kpi.get('unidad', '')}".strip()
                    )

                otros_campos = []
                for col in list(raw_rows[0].keys())[:8]:
                    if col == entity_col:
                        continue
                    vals_txt = list({str(f.get(col, "")) for f in filas if f.get(col) not in (None, "", "nan")})
                    if vals_txt and len(vals_txt) <= 5:
                        otros_campos.append(f"{col}: {', '.join(vals_txt[:3])}")

                texto = (
                    f"Módulo empresarial: {nombre_modulo}\n"
                    f"Entidad: {entidad} ({len(filas)} registros)\n"
                    + ("\n".join(kpi_lineas) + "\n" if kpi_lineas else "")
                    + ("\n".join(otros_campos) if otros_campos else "")
                ).strip()

                texts.append(texto)
                metadatas.append({
                    "fuente":    f"Modulo_{origen}_{entidad[:40]}",
                    "tipo":      "dinamico",
                    "origen":    origen,
                    "entidad":   entidad[:100],
                    "tenant_id": str(tenant_id),
                })

        # ── 3. Documento de resumen del módulo ────────────────────────────────
        kpis_resumen = []
        for kpi in kpis_config:
            col  = kpi.get("columna", "")
            tipo = kpi.get("tipo", "suma")
            vals = []
            for row in raw_rows:
                try:
                    vals.append(float(row.get(col, "")))
                except (ValueError, TypeError):
                    pass
            if not vals:
                continue
            if tipo == "suma":
                result = sum(vals)
            elif tipo == "promedio":
                result = sum(vals) / len(vals)
            elif tipo == "max":
                result = max(vals)
            elif tipo == "min":
                result = min(vals)
            else:
                result = len(raw_rows)
            kpis_resumen.append(
                f"- {kpi.get('nombre', col)}: {round(result, 2)} {kpi.get('unidad', '')}".strip()
            )

        resumen = (
            f"Resumen del módulo empresarial: {nombre_modulo}\n"
            f"Total de registros: {len(raw_rows)}\n"
            f"Descripción: {config_ui.get('descripcion', '')}\n"
            f"Conclusión IA: {config_ui.get('conclusion_ai', '')}\n"
            f"KPIs principales:\n" + "\n".join(kpis_resumen) + "\n"
            "Recomendaciones:\n"
            + "\n".join(f"- {r}" for r in config_ui.get("recomendaciones", []))
        ).strip()

        texts.append(resumen)
        metadatas.append({
            "fuente":    f"Modulo_{origen}_resumen",
            "tipo":      "dinamico_resumen",
            "origen":    origen,
            "tenant_id": str(tenant_id),
        })

        # ── 4. Limpiar vectores anteriores del mismo módulo ───────────────────
        try:
            db_vec = SessionLocal()
            db_vec.execute(
                sqlalchemy.text(
                    "DELETE FROM langchain_pg_embedding "
                    "WHERE cmetadata->>'origen' = :origen "
                    "AND cmetadata->>'tenant_id' = :tid"
                ),
                {"origen": origen, "tid": str(tenant_id)},
            )
            db_vec.commit()
            db_vec.close()
        except Exception as del_err:
            logger.warning("[RAGVectorizer] No se pudo limpiar vectores anteriores: %s", del_err)

        # ── 5. Guardar en lotes ───────────────────────────────────────────────
        total_saved = 0
        for i in range(0, len(texts), RAG_BATCH_SIZE):
            vectorstore.add_texts(
                texts=texts[i: i + RAG_BATCH_SIZE],
                metadatas=metadatas[i: i + RAG_BATCH_SIZE],
            )
            total_saved += len(texts[i: i + RAG_BATCH_SIZE])

        logger.info(
            "[RAGVectorizer] ✅ %d documentos vectorizados para '%s' (%d filas → %d docs)",
            total_saved, origen, len(raw_rows), len(texts),
        )

    except Exception as exc:
        logger.error("[RAGVectorizer] Error: %s", exc)
        raise  # Re-raise para manejo silencioso en el caller


# ──────────────────────────────────────────────────────────────────────────────
# Hook principal (async entrypoint)
# ──────────────────────────────────────────────────────────────────────────────

async def run_dynamic_hook(
    raw_rows: list,
    sheet_name: str,
    module_type: str,
    tenant_id: int,
    id_carga: int,
) -> None:
    """
    Hook post-extracción para módulos dinámicos.

    Flujo:
    1. Genera config_ui con Gemini (prompt build_schema_prompt).
    2. Upsert de MetadatosGraficos.
    3. Inserta métricas en FactMetricasDinamicas (si id_carga > 0).
    4. Vectoriza en pgvector para RAG.
    5. Envía notificación.

    Args:
        raw_rows:    Filas del DataFrame con nombres de columna reales.
        sheet_name:  Nombre de la hoja/unidad.
        module_type: Tipo de módulo detectado por la IA.
        tenant_id:   ID del tenant propietario.
        id_carga:    ID del CargasHistorial (0 = contexto de regeneración).
    """
    if not raw_rows or not tenant_id:
        return
    if module_type and module_type.lower().strip() in BUILTIN_MODULES:
        logger.info("[DynamicHook] Saltando '%s' — tiene sección propia.", module_type)
        return

    try:
        from ..crud import get_parametros_flat
        from ..routers.dynamic_router import build_schema_prompt

        sample  = raw_rows[:20]
        columns = list(raw_rows[0].keys()) if raw_rows else []

        # ── Paso 1: Cargar parámetros de empresa ──────────────────────────────
        _parametros_flat = {}
        try:
            _db_session = SessionLocal()
            try:
                _parametros_flat = get_parametros_flat(_db_session)
            finally:
                _db_session.close()
        except Exception:
            pass

        # ── Paso 2: Generar config_ui ─────────────────────────────────────────
        ui_prompt = build_schema_prompt(
            columns=columns,
            sample_rows=sample,
            filename=sheet_name,
            module_type=module_type or "",
            parametros=_parametros_flat or None,
        )

        try:
            raw_ui = await call_etl_llm(ui_prompt, f"DynamicUI[{sheet_name}]", tenant_id=tenant_id)
        except Exception as ui_llm_err:
            logger.warning("[DynamicHook] LLM no disponible para UI (%s). Usando fallback mínimo.", ui_llm_err)
            raw_ui = None

        config_ui = None
        if raw_ui:
            cleaned = raw_ui.strip()
            cleaned = re.sub(r"^```[a-z]*\n?", "", cleaned)
            cleaned = re.sub(r"\n?```$", "", cleaned).strip()
            try:
                config_ui = json.loads(cleaned)
                config_ui["original_filename"] = sheet_name
            except Exception:
                config_ui = None

        if not config_ui:
            # Fallback mínimo si la IA falla
            config_ui = {
                "origen":            module_type or sheet_name,
                "dominio":           "otro",
                "color":             "#6366f1",
                "icono":             "📊",
                "descripcion":       f"Datos procesados desde '{sheet_name}' vía motor ETL.",
                "conclusion_ai":     "",
                "recomendaciones":   [],
                "rankings":          [],
                "alertas_datos":     [],
                "kpis":              [],
                "charts": [{
                    "type":       "bar",
                    "title":      "Datos",
                    "xKey":       columns[0] if columns else "id",
                    "dataKey":    columns[1] if len(columns) > 1 else (columns[0] if columns else "valor"),
                    "descripcion":"Vista general de los datos",
                    "agregacion": "none",
                }],
                "original_filename": sheet_name,
            }

        # El origen DEBE ser el slug del nombre de hoja (los datos en FactDinamica usan este slug)
        origen = sheet_name.lower().replace(" ", "_").replace("-", "_")
        config_ui["origen"] = origen

        # ── Paso 3: Pre-calcular datos agrupados para gráficos ────────────────
        try:
            df_raw = pd.DataFrame(raw_rows)
            for chart in config_ui.get("charts", []):
                agg  = chart.get("agregacion", "none")
                xkey = chart.get("xKey", "")
                dkey = chart.get("dataKey", "")
                if agg not in ("none", None, "") and xkey in df_raw.columns and dkey in df_raw.columns:
                    try:
                        df_raw[dkey] = pd.to_numeric(df_raw[dkey], errors="coerce")
                        agg_func = {"sum": "sum", "avg": "mean", "count": "count", "max": "max"}.get(agg, "sum")
                        grouped = df_raw.groupby(xkey)[dkey].agg(agg_func).reset_index()
                        grouped.columns = [xkey, dkey]
                        chart["precomputed_data"] = grouped.dropna().head(30).to_dict("records")
                    except Exception:
                        pass
        except Exception:
            pass

        db = SessionLocal()
        try:
            # ── Paso 4: Upsert MetadatosGraficos ─────────────────────────────
            nombre_sugerido = (
                config_ui.get("nombre_modulo")
                or config_ui.get("origen_display", "")
                or " ".join(w.capitalize() for w in origen.replace("_", " ").split())
            )

            existing_meta = db.query(MetadatosGraficos).filter(
                MetadatosGraficos.tenant_id == tenant_id,
                MetadatosGraficos.origen_datos == origen,
            ).first()

            if existing_meta:
                existing_meta.config_ui  = config_ui
                existing_meta.updated_at = datetime.utcnow()
                slug_default = " ".join(w.capitalize() for w in origen.replace("_", " ").split())
                if not existing_meta.nombre_display or existing_meta.nombre_display == slug_default:
                    existing_meta.nombre_display = nombre_sugerido
            else:
                db.add(MetadatosGraficos(
                    tenant_id=tenant_id,
                    origen_datos=origen,
                    config_ui=config_ui,
                    nombre_display=nombre_sugerido,
                ))

            db.commit()
            logger.info(
                "[DynamicHook] ✅ config_ui guardado para '%s' / nombre='%s' (tenant %d)",
                origen, nombre_sugerido, tenant_id,
            )

            # ── Paso 5: Métricas en FactMetricasDinamicas ─────────────────────
            if id_carga == 0:
                logger.info("[DynamicHook] Saltando métricas — contexto de regeneración (id_carga=0).")
            else:
                metrics_prompt = (
                    f"Identificá las métricas numéricas de negocio más importantes de estos datos:\n"
                    f"{json.dumps(sample, default=str, ensure_ascii=False)[:2000]}\n\n"
                    "Respondé SOLO con JSON array válido (sin markdown):\n"
                    '[{"nombre_metrica": "X", "valor": 123.4, "unidad": "kg|$|%|ud", "fecha": "YYYY-MM-DD"}]\n'
                    "Máximo 6 métricas. Solo valores numéricos con sentido de negocio. Sin IDs."
                )
                try:
                    raw_m = await call_etl_llm(metrics_prompt, f"MetricasExtractor[{sheet_name}]", tenant_id=tenant_id)
                except Exception as m_llm_err:
                    logger.warning("[MetricasExtractor] LLM no disponible (%s). Saltando métricas IA.", m_llm_err)
                    raw_m = None

                if raw_m:
                    cm = raw_m.strip()
                    cm = re.sub(r"^```[a-z]*\n?", "", cm)
                    cm = re.sub(r"\n?```$", "", cm).strip()
                    try:
                        metricas_list = json.loads(cm)
                        if isinstance(metricas_list, list):
                            for m in metricas_list:
                                nombre = str(m.get("nombre_metrica", "")).strip()[:100]
                                valor  = m.get("valor")
                                unidad = str(m.get("unidad", "")).strip()[:20]
                                try:
                                    fecha = date.fromisoformat(str(m.get("fecha", "")))
                                except (ValueError, TypeError):
                                    fecha = date.today()
                                if not nombre or valor is None:
                                    continue
                                try:
                                    valor_num = float(valor)
                                except (ValueError, TypeError):
                                    continue
                                db.add(FactMetricasDinamicas(
                                    tenant_id=tenant_id,
                                    fecha=fecha,
                                    categoria=module_type or "otro",
                                    nombre_metrica=nombre,
                                    valor_numerico=valor_num,
                                    unidad=unidad,
                                    origen_archivo_id=id_carga,
                                ))
                            db.commit()
                            logger.info(
                                "[MetricasExtractor] %d métricas → '%s'",
                                len(metricas_list), sheet_name,
                            )
                    except Exception as me:
                        logger.warning("[MetricasExtractor] JSON parse error: %s", me)

            # ── Paso 6: Vectorizar para RAG ───────────────────────────────────
            try:
                await _vectorize_dynamic_module(
                    origen=origen,
                    config_ui=config_ui,
                    raw_rows=raw_rows,
                    tenant_id=tenant_id,
                )
            except Exception as vec_err:
                logger.warning("[DynamicHook] Vectorización RAG falló (no crítico): %s", vec_err)

            # ── Paso 7: Notificación de módulo listo ──────────────────────────
            try:
                from ..routers.notifications_router import crear_notificacion
                meta = db.query(MetadatosGraficos).filter_by(
                    tenant_id=tenant_id, origen_datos=origen
                ).first()
                nombre_modulo = (
                    meta.nombre_display if meta and meta.nombre_display
                    else origen.replace("_", " ").title()
                )
                crear_notificacion(
                    db=db,
                    tenant_id=tenant_id,
                    tipo="modulo_procesado",
                    titulo=f"Módulo '{nombre_modulo}' procesado exitosamente",
                    mensaje=(
                        f"{len(raw_rows)} registros analizados con IA. "
                        f"Gráficos, KPIs y análisis disponibles en Módulos Empresariales."
                    ),
                    metadata={"origen": origen, "registros": len(raw_rows), "nombre": nombre_modulo},
                )
            except Exception as notif_err:
                logger.warning("[DynamicHook] Notificación falló (no crítico): %s", notif_err)

        except Exception as db_err:
            db.rollback()
            logger.error("[DynamicHook] DB error: %s", db_err)
        finally:
            db.close()

    except Exception as exc:
        logger.error("[DynamicHook] Error silenciado: %s", exc)
