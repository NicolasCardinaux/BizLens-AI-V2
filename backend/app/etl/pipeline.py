"""
app/etl/pipeline.py — BizLens AI ETL Package

Orquestador principal del Motor ETL Next-Gen.

Reemplaza `process_selected_sheets_async` del monolito etl_engine.py.

Arquitectura de fases:
  Fase 0: ExcelProfiler (openpyxl) → SheetProfile
  Fase 0b: BlockSplitter + MultiIndex Expander (determinista)
  Fase 1: StructureDetector IA → SheetStructure (con fallback determinista)
  Fase 2: Extracción Pandas determinista → List[dict]
  Fase 3: DataValidator → clasifica VALID / AMBIGUOUS / INVALID
  Fase 4: Loader → inserta en staging tables
  Fase 5 (async background): DynamicHook → dashboard + métricas + RAG
  Fase 6: Supervisor IA → validación cruzada de totales

Garantías:
  - Cero alucinaciones: la IA solo analiza estructura, Pandas lee los valores.
  - Fallback determinista: si la API Gemini falla, el pipeline nunca se rompe.
  - Memory-safe: openpyxl siempre cierra el workbook antes de que Pandas lo abra.
  - Deuda resuelta: el threading.Thread + asyncio.run() fue reemplazado por la
    tarea Celery `process_dynamic_hook_task`.
"""
import asyncio
import gc
import logging
import os
import traceback
from typing import Dict, List, Optional, Tuple

import pandas as pd

from .. import models
from ..database import SessionLocal
from ..services.data_validator import validate_batch as validate_etl_batch
from .block_splitter import expand_multiindex_headers, split_df_into_blocks
from .constants import AI_SAMPLE_MAX_ROWS, SUPERVISOR_TAIL_ROWS
from .extractor import extract_data_from_sheet_deterministic
from .loader import insert_records_to_staging
from .pattern_engine import (
    find_matching_pattern,
    generate_sheet_fingerprint,
    save_or_update_pattern,
    structure_from_pattern,
)
from .profiler import profile_excel_sheet
from .structure_detector import (
    _build_deterministic_fallback_structure,
    analyze_sheet_structure,
)
from .supervisor import verify_totals_with_ai

logger = logging.getLogger(__name__)


# ──────────────────────────────────────────────────────────────────────────────
# Helper interno: muestra textual para la IA
# ──────────────────────────────────────────────────────────────────────────────

def _generate_sample_for_ai(df_raw: pd.DataFrame, max_rows: int = 50) -> str:
    """Genera una muestra legible (Row N: val0 | val1 | ...) para el prompt de la IA."""
    df_sample = df_raw.head(max_rows).fillna("")
    lines = []
    for i, row in df_sample.iterrows():
        vals = [str(v)[:40] for v in row.values]
        lines.append(f"Row {i:3d}: {' | '.join(vals)}")
    return "\n".join(lines)


# ──────────────────────────────────────────────────────────────────────────────
# Helper interno: preparar raw_rows para el DynamicHook
# ──────────────────────────────────────────────────────────────────────────────

def _prepare_raw_rows_for_hook(
    unit_df_for_ai: pd.DataFrame,
    structure,
) -> list:
    """
    Prepara la lista de dicts con nombres de columna reales para el DynamicHook.

    Si las columnas del DataFrame son índices numéricos, intenta usar el
    column_mapping del structure o la primera fila como header.
    """
    raw_rows_df = unit_df_for_ai.fillna("")
    cols = list(raw_rows_df.columns)

    if all(
        isinstance(c, (int, float)) or (isinstance(c, str) and str(c).isdigit())
        for c in cols
    ):
        cm = getattr(structure, "column_mapping", None)
        if cm and isinstance(cm, dict) and cm:
            raw_rows_df = raw_rows_df.rename(
                columns={k: v for k, v in cm.items() if v}
            )
        else:
            first_row = raw_rows_df.iloc[0].tolist()
            if all(
                isinstance(v, str) and v.strip() and not str(v).replace(".", "", 1).isdigit()
                for v in first_row
                if v != ""
            ):
                raw_rows_df.columns = [
                    str(v).strip() if v != "" else f"Col_{i + 1}"
                    for i, v in enumerate(first_row)
                ]
                raw_rows_df = raw_rows_df.iloc[1:].reset_index(drop=True)
            else:
                raw_rows_df.columns = [
                    f"Col_{int(str(c).split('.')[0]) + 1}"
                    if str(c).replace(".", "", 1).isdigit()
                    else str(c)
                    for c in cols
                ]

    return raw_rows_df.fillna("").to_dict("records")


# ──────────────────────────────────────────────────────────────────────────────
# PIPELINE PRINCIPAL
# ──────────────────────────────────────────────────────────────────────────────

async def process_selected_sheets_async(
    temp_filepath: str,
    selected_sheets: List[str],
    sheet_column_mapping: Dict[str, Dict[str, str]] = None,
    global_context: str = None,
    id_carga: int = None,
) -> None:
    """
    Orquestador principal del Motor ETL Next-Gen.

    Args:
        temp_filepath:        Ruta al archivo Excel/CSV subido.
        selected_sheets:      Nombres de hojas a procesar.
        sheet_column_mapping: Mapeo manual de columnas por hoja (override del usuario).
        global_context:       Descripción global del archivo (generada por IA o provista por usuario).
        id_carga:             ID del CargasHistorial (creado previamente por el router).
    """
    logger.info("========== ETL NEXT-GEN INICIADO: %s (ID: %s) ==========",
                temp_filepath, id_carga)

    db = SessionLocal()
    try:
        from sqlalchemy import text
        db.execute(text("SET LOCAL app.bypass_rls = 'on'"))
    except Exception:
        pass

    # Obtener o crear el registro de historial
    historial = db.query(models.CargasHistorial).filter(
        models.CargasHistorial.id_carga == id_carga
    ).first()
    if historial:
        historial.estado = "PROCESANDO"
        db.commit()
    else:
        historial = models.CargasHistorial(
            nombre_archivo=os.path.basename(temp_filepath),
            estado="PROCESANDO",
        )
        db.add(historial)
        db.commit()
        db.refresh(historial)

    try:
        total_added      = 0
        total_ambiguous  = 0
        total_invalid    = 0
        warnings_supervisor: List[str] = []

        # ── Leer archivo (Pandas abre DESPUÉS de que Profiler liberó memoria) ──
        if temp_filepath.endswith(".csv"):
            dfs_raw = {"Hoja1": pd.read_csv(temp_filepath, header=None)}
        else:
            engine_name = "xlrd" if temp_filepath.endswith(".xls") else "openpyxl"
            excel_file  = pd.ExcelFile(temp_filepath, engine=engine_name)
            dfs_raw: Dict[str, pd.DataFrame] = {}
            for sheet in selected_sheets:
                if sheet in excel_file.sheet_names:
                    dfs_raw[sheet] = pd.read_excel(
                        temp_filepath, sheet_name=sheet, header=None, engine=engine_name
                    )

        if not dfs_raw:
            raise ValueError("No se encontraron hojas válidas para procesar.")

        # ══════════════════════════════════════════════════════════════════════
        # Iterar hojas
        # ══════════════════════════════════════════════════════════════════════
        for sheet_name, df_raw in dfs_raw.items():
            logger.info("\n--- Procesando hoja: '%s' (%d filas) ---", sheet_name, len(df_raw))

            # ── FASE 0: ExcelProfiler (openpyxl) ─────────────────────────────
            sheet_profile = None
            if not temp_filepath.endswith(".csv"):
                try:
                    sheet_profile = profile_excel_sheet(temp_filepath, sheet_name)
                except Exception as pe:
                    logger.warning("[%s] Profiler warning: %s", sheet_name, pe)

            # Limpiar filas/columnas completamente vacías
            df_raw = (
                df_raw
                .dropna(how="all")
                .dropna(axis=1, how="all")
                .reset_index(drop=True)
            )

            if df_raw.empty or len(df_raw) < 2:
                logger.info("[%s] Hoja vacía o insuficiente. Saltando.", sheet_name)
                continue

            # ── FASE 0b: BlockSplitter ────────────────────────────────────────
            processing_units: List[Tuple[pd.DataFrame, str, Optional[object]]] = []

            if sheet_profile and len(sheet_profile.blocks) > 1:
                block_splits = split_df_into_blocks(df_raw, sheet_profile.blocks)
                if len(block_splits) > 1:
                    logger.info(
                        "[%s] 🔲 BlockSplitter: %d bloques independientes.",
                        sheet_name, len(block_splits),
                    )
                    for i, (df_blk, blk) in enumerate(block_splits):
                        processing_units.append((df_blk, f"{sheet_name}_bloque_{i + 1}", blk))
                else:
                    processing_units.append((df_raw, sheet_name, None))
            else:
                processing_units.append((df_raw, sheet_name, None))

            # ══════════════════════════════════════════════════════════════════
            # Iterar unidades (hoja entera o bloques individuales)
            # ══════════════════════════════════════════════════════════════════
            for unit_df, unit_name, unit_block in processing_units:
                logger.info(
                    "  ▶ Unidad: '%s' (%d filas x %d cols)",
                    unit_name, len(unit_df), len(unit_df.columns),
                )

                # ── MultiIndex Expansion (determinista, sin IA) ───────────────
                unit_df_for_ai = unit_df
                if (
                    sheet_profile
                    and sheet_profile.header_depth > 1
                    and sheet_profile.merged_regions
                    and sheet_profile.complexity in ("complex", "chaotic")
                ):
                    try:
                        unit_df_expanded = expand_multiindex_headers(unit_df, sheet_profile)
                        if not unit_df_expanded.empty:
                            logger.info(
                                "  [MultiIndex] Headers expandidos: %s...",
                                list(unit_df_expanded.columns[:5]),
                            )
                            unit_df_for_ai = unit_df_expanded
                    except Exception as mie:
                        logger.warning("  [MultiIndex] Error expandiendo: %s", mie)

                # ── FASE 1: StructureDetector (Pattern Engine + IA + perfil) ──
                sample_text = _generate_sample_for_ai(unit_df_for_ai, max_rows=AI_SAMPLE_MAX_ROWS)

                # Generar huella digital de la hoja para el Motor de Memoria
                fingerprint_hash, normalized_cols = generate_sheet_fingerprint(unit_df_for_ai, unit_name)
                etl_tenant_id = historial.tenant_id if historial else None

                # Intentar recuperar patrón guardado (cache hit)
                cached_pattern = None
                if etl_tenant_id:
                    cached_pattern = find_matching_pattern(db, etl_tenant_id, fingerprint_hash)

                if cached_pattern:
                    logger.info(
                        "  [Pattern-Engine] Patron reconocido: '%s' — procesando sin IA (uso #%d)",
                        cached_pattern.name, (cached_pattern.usage_count or 0) + 1,
                    )
                    structure = structure_from_pattern(cached_pattern)
                    pattern_was_cached = True
                    # Actualizar contador de uso
                    try:
                        from datetime import datetime as _dt
                        cached_pattern.usage_count = (cached_pattern.usage_count or 0) + 1
                        cached_pattern.last_used_at = _dt.utcnow()
                        db.commit()
                    except Exception:
                        db.rollback()
                else:
                    pattern_was_cached = False

                    # Construir contexto de perfil para enriquecer el prompt
                    profile_context = ""
                    if sheet_profile:
                        n_blocks = len(sheet_profile.blocks)
                        profile_context = (
                            f"\n\nPERFIL ESTRUCTURAL DETECTADO (pre-análisis openpyxl):\n"
                            f"- Celdas fusionadas: {len(sheet_profile.merged_regions)} regiones\n"
                            f"- Header depth estimado: {sheet_profile.header_depth} nivel(es)\n"
                            f"- Tipo probable: {'PIVOT (columnas son períodos)' if sheet_profile.has_pivot_columns else 'TABULAR'}\n"
                            f"- Complejidad: {sheet_profile.complexity}\n"
                            f"- Densidad de datos: {sheet_profile.data_density:.1%}\n"
                            f"- Bloques independientes en la hoja: {n_blocks}\n"
                        )
                        if unit_block:
                            profile_context += (
                                f"- ESTE BLOQUE ocupa filas {unit_block.start_row}-{unit_block.end_row}, "
                                f"cols {unit_block.start_col}-{unit_block.end_col} "
                                f"(densidad {unit_block.density:.1%})\n"
                            )
                        if sheet_profile.merged_regions:
                            sample_merges = sheet_profile.merged_regions[:3]
                            profile_context += "- Ejemplo fusiones: " + ", ".join(
                                f"'{m.value}'(R{m.min_row}-{m.max_row},C{m.min_col}-{m.max_col})"
                                for m in sample_merges
                            ) + "\n"

                    # Pausa anti-saturación de la API
                    await asyncio.sleep(2)

                    try:
                        structure = await analyze_sheet_structure(
                            sample_text + profile_context,
                            unit_name,
                            global_context or "",
                            tenant_id=etl_tenant_id,
                        )
                    except Exception as ai_err:
                        logger.warning(
                            "  [AI-Fallback] IA no disponible para '%s': %s. Usando fallback determinista.",
                            unit_name, ai_err,
                        )
                        structure = _build_deterministic_fallback_structure(
                            unit_df_for_ai, unit_name, sheet_profile
                        )
                # Override manual de categoría / módulo explícito seleccionado por el usuario
                if global_context:
                    import re as _re
                    cat_match = _re.match(r"^\[(.*?)\]", global_context.strip())
                    if cat_match:
                        raw_cat = cat_match.group(1).strip().lower()
                        cat_map = {
                            "productivo / planta": "operaciones",
                            "productivo": "operaciones",
                            "operaciones": "operaciones",
                            "planta": "operaciones",
                            "financiero / contable": "finanzas",
                            "financiero": "finanzas",
                            "finanzas": "finanzas",
                            "contable": "finanzas",
                            "recursos humanos": "rrhh",
                            "rrhh": "rrhh",
                            "asistencia / personal": "asistencia",
                            "asistencia": "asistencia",
                            "personal": "asistencia",
                            "ventas y marketing": "ventas",
                            "ventas": "ventas",
                            "marketing": "ventas",
                            "inventario / stock": "inventario",
                            "inventario": "inventario",
                            "stock": "inventario",
                            "logística / distribución": "logistica",
                            "logistica / distribucion": "logistica",
                            "logística": "logistica",
                            "logistica": "logistica",
                            "otro...": "otro",
                            "otro": "otro",
                        }
                        enforced_module = cat_map.get(raw_cat, raw_cat)
                        if enforced_module:
                            logger.info(
                                "  [%s] Aplicando módulo explícito del usuario: '%s' (reemplaza '%s')",
                                unit_name, enforced_module, structure.module_type
                            )
                            structure.module_type = enforced_module

                # Override manual del usuario (si se proporcionó mapeo de columnas)
                if sheet_column_mapping and sheet_name in sheet_column_mapping:
                    user_mapping = sheet_column_mapping[sheet_name]
                    if user_mapping:
                        logger.info(
                            "  [%s] Aplicando mapeo manual del usuario: %s", unit_name, user_mapping
                        )
                        structure.column_mapping.update(user_mapping)

                # ── FASE 2: Extracción Determinista (Pandas) ──────────────────
                records = extract_data_from_sheet_deterministic(
                    df_raw=unit_df_for_ai,
                    structure=structure,
                    sheet_name=unit_name,
                    global_context=global_context or "",
                    id_carga=historial.id_carga,
                )

                # Guardar nuevo patrón tras extracción exitosa (solo en cache miss)
                if not pattern_was_cached and records and etl_tenant_id:
                    try:
                        save_or_update_pattern(
                            db=db,
                            tenant_id=etl_tenant_id,
                            sheet_name=unit_name,
                            structure=structure,
                            normalized_cols=normalized_cols,
                            fingerprint_hash=fingerprint_hash,
                            created_by=None,
                        )
                    except Exception as pe:
                        logger.warning("[Pattern-Engine] Error guardando patron: %s", pe)

                # ── FASE 3: DataValidator ─────────────────────────────────────
                total_ambiguous_sheet = 0
                total_invalid_sheet   = 0

                if records:
                    modulo_type = "default"
                    tipo_lower  = (structure.module_type or "").lower()
                    if any(x in tipo_lower for x in ["operac", "produc", "manufactur", "laminad", "scrap"]):
                        modulo_type = "operaciones"
                    elif any(x in tipo_lower for x in ["financ", "cost", "ingres", "gananc"]):
                        modulo_type = "finanzas"
                    elif any(x in tipo_lower for x in ["asistencia", "personal", "emplead", "rrhh"]):
                        modulo_type = "asistencia"

                    valid_records, ambiguous_records, invalid_records = validate_etl_batch(
                        records, module_type=modulo_type
                    )
                    total_ambiguous_sheet = len(ambiguous_records)
                    total_invalid_sheet   = len(invalid_records)

                    if ambiguous_records:
                        logger.info("  [%s] ⚠️ %d registros AMBIGUOS → marcados para revisión.", unit_name, total_ambiguous_sheet)
                        for rec in ambiguous_records:
                            rec["estado_validacion"] = "AMBIGUOUS"
                            rec["observaciones"] = (
                                (rec.get("observaciones") or "") +
                                " | VALIDACION: " +
                                "; ".join(rec.get("_validation_warnings", []))[:200]
                            ).strip(" |")

                    if invalid_records:
                        logger.info(
                            "  [%s] ❌ %d registros INVÁLIDOS descartados: %s",
                            unit_name, total_invalid_sheet,
                            invalid_records[0].get("_validation_errors", ["?"])[:1],
                        )

                    records = valid_records + [
                        {k: v for k, v in r.items() if not k.startswith("_validation")}
                        for r in ambiguous_records
                    ]
                    total_ambiguous += total_ambiguous_sheet
                    total_invalid   += total_invalid_sheet

                # ── FASE 4: Inserción en Staging ──────────────────────────────
                if records:
                    tenant_id = historial.tenant_id if historial else None
                    added = insert_records_to_staging(db, records, historial.id_carga, tenant_id=tenant_id)
                    total_added += added
                    logger.info("  [%s] ✓ %d registros insertados en Staging.", unit_name, added)

                    # ── FASE 5: DynamicHook (Celery task) ────────────────────
                    if historial and historial.tenant_id:
                        raw_rows = _prepare_raw_rows_for_hook(unit_df_for_ai, structure)
                        try:
                            from ..tasks.etl_tasks import process_dynamic_hook_task
                            process_dynamic_hook_task.delay(
                                raw_rows=raw_rows,
                                sheet_name=unit_name,
                                module_type=structure.module_type or "otro",
                                tenant_id=historial.tenant_id,
                                id_carga=historial.id_carga,
                            )
                        except Exception as hook_err:
                            # Si Celery no está disponible, ejecutar inline (dev mode)
                            logger.warning(
                                "  [%s] Celery no disponible (%s). Ejecutando DynamicHook inline.",
                                unit_name, hook_err,
                            )
                            import asyncio as _asyncio

                            from .dynamic_hook import run_dynamic_hook
                            try:
                                _asyncio.create_task(run_dynamic_hook(
                                    raw_rows=raw_rows,
                                    sheet_name=unit_name,
                                    module_type=structure.module_type or "otro",
                                    tenant_id=historial.tenant_id,
                                    id_carga=historial.id_carga,
                                ))
                            except RuntimeError:
                                # Fuera de un loop async: usar thread solo como último recurso
                                import threading
                                threading.Thread(
                                    target=lambda rr=raw_rows, sn=unit_name, mt=structure.module_type, tid=historial.tenant_id, ic=historial.id_carga:
                                        _asyncio.run(run_dynamic_hook(rr, sn, mt or "otro", tid, ic)),
                                    daemon=True,
                                ).start()

                    # ── FASE 6: Supervisor IA ─────────────────────────────────
                    sum_m1 = round(sum(float(r.get("metrica_1") or 0) for r in records), 2)
                    sum_m2 = round(sum(float(r.get("metrica_2") or 0) for r in records), 2)

                    if sum_m1 > 0 or sum_m2 > 0:
                        logger.info(
                            "  [%s] Llamando al Supervisor... (M1: %s, M2: %s)",
                            unit_name, sum_m1, sum_m2,
                        )
                        tail_text = _generate_sample_for_ai(
                            unit_df_for_ai.tail(SUPERVISOR_TAIL_ROWS),
                            max_rows=SUPERVISOR_TAIL_ROWS,
                        )
                        await asyncio.sleep(2)
                        verif = await verify_totals_with_ai(
                            tail_text, unit_name, sum_m1, sum_m2, tenant_id=etl_tenant_id
                        )

                        if not verif.coincide:
                            warning_msg = f"⚠️ [{unit_name}]: {verif.motivo_discrepancia}"
                            warnings_supervisor.append(warning_msg)
                            logger.warning(warning_msg)
                        else:
                            logger.info("  [%s] ✓ Supervisor aprueba la extracción.", unit_name)
                else:
                    logger.info("  [%s] Sin registros válidos para insertar.", unit_name)

        # ── Finalizar historial ───────────────────────────────────────────────
        if historial:
            historial.registros_extraidos = total_added
            ambiguous_note = f" ({total_ambiguous} registros requieren revisión)" if total_ambiguous else ""
            invalid_note   = f" ({total_invalid} descartados por inválidos)"      if total_invalid   else ""

            if warnings_supervisor:
                historial.estado  = "CON_ADVERTENCIAS"
                historial.mensaje = (
                    f"Extracción completada con diferencias.{ambiguous_note}{invalid_note}\n"
                    + "\n".join(warnings_supervisor)
                )
            else:
                historial.estado  = "REQUIERE AUDITORÍA"
                historial.mensaje = (
                    f"Extracción finalizada exitosamente. "
                    f"{total_added} registros enviados a Auditoría.{ambiguous_note}{invalid_note}"
                )
            db.commit()

        # ── Notificación de finalización ──────────────────────────────────────
        try:
            tenant_id_notif  = historial.tenant_id if historial else None
            id_carga_notif   = historial.id_carga  if historial else id_carga
            nombre_archivo   = os.path.basename(temp_filepath)

            if tenant_id_notif:
                from ..routers.notifications_router import crear_notificacion
                tipo_notif  = "etl_completado" if not warnings_supervisor else "etl_warning"
                titulo_notif = (
                    f"✅ ETL completado: {nombre_archivo}"
                    if not warnings_supervisor
                    else f"⚠️ ETL con advertencias: {nombre_archivo}"
                )
                msg_notif = (
                    f"{total_added} registros procesados exitosamente."
                    if not warnings_supervisor
                    else f"{total_added} registros procesados. {len(warnings_supervisor)} advertencia(s) del supervisor."
                )
                crear_notificacion(
                    db, tenant_id_notif, tipo_notif, titulo_notif, msg_notif,
                    metadata={
                        "id_carga":             id_carga_notif,
                        "archivo":              nombre_archivo,
                        "registros_ok":         total_added,
                        "registros_ambiguos":   total_ambiguous,
                        "registros_invalidos":  total_invalid,
                        "advertencias":         warnings_supervisor[:3],
                    },
                )
                if total_added > 0:
                    crear_notificacion(
                        db,
                        tenant_id_notif,
                        "auditoria_pendiente",
                        f"📋 {total_added} registros pendientes de auditoría",
                        f"El archivo '{nombre_archivo}' requiere revisión en el panel de Auditoría "
                        f"antes de ser aprobado al sistema.",
                        metadata={
                            "id_carga": id_carga_notif,
                            "archivo":  nombre_archivo,
                            "registros": total_added,
                        },
                    )
        except Exception as notif_err:
            logger.warning("[ETL] Error enviando notificación final: %s", notif_err)

        logger.info("========== ETL NEXT-GEN COMPLETADO: %d registros totales ==========", total_added)

    except Exception as exc:
        logger.error("========== ERROR CRÍTICO ETL: %s ==========", exc)
        traceback.print_exc()
        db.rollback()
        if historial:
            historial.estado  = "ERROR"
            historial.mensaje = str(exc)[:500]
            try:
                db.commit()
            except Exception:
                pass

        # Notificación de error
        try:
            if historial and historial.tenant_id:
                from ..routers.notifications_router import crear_notificacion
                crear_notificacion(
                    db,
                    historial.tenant_id,
                    "etl_error",
                    f"❌ Error en ETL: {os.path.basename(temp_filepath)}",
                    str(exc)[:300],
                    metadata={"id_carga": historial.id_carga if historial else None},
                )
        except Exception:
            pass

    finally:
        db.close()
        gc.collect()  # Liberar memoria del DataFrame
        if os.path.exists(temp_filepath):
            try:
                import shutil
                os.makedirs("stored_files", exist_ok=True)
                id_carga_val = historial.id_carga if historial else 0
                perm_path = os.path.join(
                    "stored_files",
                    f"procesado_{id_carga_val}_{os.path.basename(temp_filepath)}",
                )
                shutil.copyfile(temp_filepath, perm_path)
            except Exception as move_err:
                logger.warning("Error copiando archivo procesado: %s", move_err)
        logger.info("========== BACKGROUND TASK FINALIZADO ==========")
