"""
Motor de IA Agnóstico - BizLens AI
====================================
Factory Pattern que elige dinámicamente el LLM según la configuración del Tenant:
  - ia_engine == 'cloud' → Gemini (Google) o GPT-4 (OpenAI)
  - ia_engine == 'local' → Ollama (Llama 3, Mistral, Phi-3) corriendo en servidores locales

El motor se selecciona por Tenant, no globalmente.
Cero bytes de datos salen a internet cuando se usa un modelo local.
"""
import os
import re
from typing import Optional

from langchain_community.agent_toolkits import create_sql_agent
from langchain_community.utilities.sql_database import SQLDatabase
from langchain_google_genai import ChatGoogleGenerativeAI
from sqlalchemy.orm import Session

from . import crud
from .database import engine, get_tenant_context
from .services.ai_service import (
    LocalModelUnavailableError,
    get_embeddings_for_tenant,
    get_tenant_ia_config,
)

# NOTE: sql_db ya no es global con acceso completo.
# Se construye por request usando una conexión read-only con whitelist de tablas.
# Ver: ai/sql_agent_wrapper.py

_LOCAL_UNAVAILABLE_MSG = (
    "El motor de IA local (Ollama) no responde en este momento. "
    "Por política de privacidad estricta (modo local activo), tu consulta no fue enviada a la nube."
)

_OPERARIO_FINANCE_BLOCKED_MSG = (
    "Acceso denegado por control de permisos (RBAC): tu rol **Operario** solo tiene "
    "autorización para consultar datos operativos, de producción, calidad y asistencia, "
    "y no puede acceder a información financiera, costos, ingresos ni márgenes."
)

_FINANCIAL_KPI_KEYWORDS = (
    "margen", "ingreso", "costo", "rentab", "ganan", "ebitda",
    "equilibrio", "financ", "precio", "venta", "factur",
)

_FINANCIAL_QUERY_PATTERN = re.compile(
    r"\b("
    r"fact_finanzas|staging_finanzas|finanzas|financiero|financiera|financieros|financieras|"
    r"ingreso|ingresos|facturaci[oó]n|facturado|margen|m[aá]rgenes|rentabilidad|"
    r"ganancia|ganancias|ebitda|balance|costo|costos|precio\s+de\s+venta|"
    r"utilidad|utilidades|punto\s+de\s+equilibrio|roi|presupuesto"
    r")\b",
    re.IGNORECASE,
)


def _is_restricted_role(user_role: Optional[str]) -> bool:
    return (user_role or "").strip().lower() in ("operario", "viewer", "analista_it")


def _finance_blocked_msg(user_role: Optional[str]) -> str:
    role_norm = (user_role or "").strip().lower()
    if role_norm == "analista_it":
        label = "Analista IT"
    elif role_norm == "viewer":
        label = "Viewer"
    else:
        label = "Operario"
    return (
        f"Acceso denegado por control de permisos (RBAC): tu rol **{label}** solo tiene "
        "autorización para consultar datos operativos, de producción, calidad y asistencia, "
        "y no puede acceder a información financiera, costos, ingresos ni márgenes."
    )


def _is_financial_kpi(kpi_key: str, kpi_name: str = "") -> bool:
    text = f"{kpi_key} {kpi_name}".lower()
    return any(kw in text for kw in _FINANCIAL_KPI_KEYWORDS)


def _is_financial_query(message: str) -> bool:
    return bool(_FINANCIAL_QUERY_PATTERN.search(message or ""))


# ──────────────────────────────────────────────────────────────────────────────
# FACTORY PATTERN: Selección del LLM según configuración del Tenant
# ──────────────────────────────────────────────────────────────────────────────

def get_llm_for_tenant(ia_config, fallback_api_key: str):
    """
    Factory que instancia el LLM correcto según la configuración guardada.

    Si use_local_model == 1:
        → Usa exclusivamente Ollama (IA 100% local, sin internet). Si falla, lanza
          LocalModelUnavailableError sin hacer fallback a Cloud.
    Si no:
        → Usa Gemini (cloud) con la API Key del tenant.
    """
    temperatura = float(getattr(ia_config, 'temperatura', None)) if ia_config and getattr(ia_config, 'temperatura', None) is not None else 0.1
    modelo_activo = getattr(ia_config, 'modelo_activo', None) or "gemini-3.5-flash"

    if ia_config and getattr(ia_config, 'use_local_model', 0) == 1:
        # ── MOTOR LOCAL ESTRICTO (Ollama) ─────────────────────────────────────
        ollama_url   = getattr(ia_config, 'ollama_url', None)  or "http://host.docker.internal:11434"
        ollama_model = getattr(ia_config, 'ollama_model', None) or "llama3.1:latest"

        try:
            from langchain_ollama import ChatOllama
            llm = ChatOllama(
                model=ollama_model,
                base_url=ollama_url,
                temperature=temperatura,
                num_ctx=8192,
            )
            print(f"[IA Factory] Motor LOCAL estricto activo → {ollama_model} @ {ollama_url}")
            return llm
        except Exception as e:
            raise LocalModelUnavailableError(
                f"Error iniciando Ollama local ({ollama_model} @ {ollama_url}): {e}. "
                "Fallback a Cloud bloqueado por privacidad."
            ) from e

    # ── MOTOR CLOUD (Gemini) ──────────────────────────────────────────────────
    api_key = fallback_api_key
    if ia_config and ia_config.api_key_encrypted and ia_config.api_key_encrypted not in ("pega_tu_clave_aqui", ""):
        api_key = ia_config.api_key_encrypted
        os.environ["GEMINI_API_KEY"] = api_key

    print(f"[IA Factory] Motor CLOUD activo → {modelo_activo}")
    return ChatGoogleGenerativeAI(
        model=modelo_activo,
        temperature=temperatura,
        google_api_key=api_key,
        max_retries=3
    )


# ──────────────────────────────────────────────────────────────────────────────
# CONTADOR DE USO DE IA (Cuotas por Tenant)
# ──────────────────────────────────────────────────────────────────────────────

# Límites de consultas mensuales por plan
PLAN_LIMITS = {
    "trial":      100,
    "starter":    1000,
    "business":   5000,
    "enterprise": None,   # ilimitado
}

def get_monthly_usage(db_session: Session, tenant_id: int) -> int:
    """Cuenta las consultas de IA del mes actual para un tenant."""
    from datetime import datetime

    from sqlalchemy import extract, func

    from .models import AIUsage

    now = datetime.utcnow()
    count = db_session.query(func.count(AIUsage.id)).filter(
        AIUsage.tenant_id == tenant_id,
        extract('year',  AIUsage.created_at) == now.year,
        extract('month', AIUsage.created_at) == now.month,
    ).scalar()
    return count or 0

def check_and_register_usage(db_session: Session) -> dict:
    """
    Verifica si el tenant puede hacer una consulta según su plan.
    Registra el uso si está dentro del límite.
    Returns: {'allowed': bool, 'current': int, 'limit': int|None, 'percent': float}
    """
    from .models import AIUsage, Tenant

    tenant_id = get_tenant_context()
    if not tenant_id:
        # Sin tenant → permitir (request interno)
        return {"allowed": True, "current": 0, "limit": None, "percent": 0}

    tenant = db_session.query(Tenant).filter(Tenant.id == tenant_id).first()
    plan = tenant.plan if tenant else "trial"
    limit = PLAN_LIMITS.get(plan)
    current = get_monthly_usage(db_session, tenant_id)

    # Enterprise y business → sin límite efectivo
    if limit is None:
        usage = AIUsage(tenant_id=tenant_id)
        db_session.add(usage)
        db_session.commit()
        return {"allowed": True, "current": current + 1, "limit": limit, "percent": 0}

    if current >= limit:
        return {"allowed": False, "current": current, "limit": limit, "percent": 100}

    # Registrar uso
    usage = AIUsage(tenant_id=tenant_id)
    db_session.add(usage)
    db_session.commit()

    percent = round((current / limit) * 100, 1) if limit else 0
    return {"allowed": True, "current": current + 1, "limit": limit, "percent": percent}


# ──────────────────────────────────────────────────────────────────────────────
# AGENTE PRINCIPAL
# ──────────────────────────────────────────────────────────────────────────────

def get_bizlens_agent(
    db_session: Session,
    user_role: Optional[str] = None,
    tenant_id: Optional[int] = None,
):
    is_restricted = _is_restricted_role(user_role)

    # Obtener parámetros dinámicos de la empresa
    parametros = crud.get_parametros(db_session)

    all_params_flat = crud.get_parametros_flat(db_session)
    custom_params_str = ""
    if all_params_flat:
        custom_params_str = "\n    - Parámetros y Umbrales Completos de la Empresa:\n"
        for key, value in all_params_flat.items():
            if is_restricted and _is_financial_kpi(key):
                continue
            custom_params_str += f"      * {key}: {value}\n"

    resolved_tid = (
        tenant_id
        if tenant_id is not None
        else (get_tenant_context() or (parametros.tenant_id if hasattr(parametros, 'tenant_id') and parametros.tenant_id else None))
    )

    # Obtener configuración de IA filtrada estrictamente por el Tenant activo
    ia_config = get_tenant_ia_config(db_session, tenant_id=resolved_tid)

    api_key = os.getenv("GEMINI_API_KEY", "dummy_key")

    # ── Factory: seleccionar LLM según configuración del tenant ──────────────
    llm = get_llm_for_tenant(ia_config, fallback_api_key=api_key)

    # Indicar en el prompt qué motor está activo (transparencia para el usuario)
    engine_info = ""
    if ia_config and getattr(ia_config, 'use_local_model', 0) == 1:
        ollama_model = getattr(ia_config, 'ollama_model', 'llama3.1:latest') or 'llama3.1:latest'
        engine_info = f"\n    MOTOR IA ACTIVO: LOCAL ({ollama_model}) - Procesamiento 100% privado, sin internet.\n"
    else:
        engine_info = "\n    MOTOR IA ACTIVO: Cloud (Gemini) - Procesamiento en la nube.\n"

    system_prompt_custom = ""
    if ia_config and ia_config.system_prompt:
        system_prompt_custom = f"\n    INSTRUCCIONES EXTRA DEL ADMIN:\n    {ia_config.system_prompt}\n"
    if ia_config and ia_config.custom_instructions:
        system_prompt_custom += f"    {ia_config.custom_instructions}\n"

    if is_restricted:
        total_datos = db_session.query(crud.models.FactProduccion).count()
    else:
        total_datos = db_session.query(crud.models.FactProduccion).count() + db_session.query(crud.models.FactFinanzas).count()

    # Inyectar resumen de KPIs actuales en el prompt del agente
    kpi_summary_str = ""
    try:
        from datetime import datetime

        from .kpi_engine import KPIEngine
        now = datetime.now()
        kpi_tid = resolved_tid or 1
        kpi_engine = KPIEngine(db_session, kpi_tid, now.month, now.year)
        kpi_result = kpi_engine.compute_all()
        kpi_lines = []
        for kpi_name, kpi in kpi_result.get("kpis", {}).items():
            if is_restricted and _is_financial_kpi(kpi_name, getattr(kpi, "nombre", "")):
                continue
            if hasattr(kpi, "disponible") and kpi.disponible and kpi.valor is not None:
                kpi_lines.append(f"      * {kpi.nombre}: {kpi.valor:.2f} {kpi.unidad} (estado: {kpi.estado})")
        if kpi_lines:
            kpi_summary_str = f"\n    KPIs CALCULADOS DEL PERÍODO ACTUAL ({now.month}/{now.year}):\n" + "\n".join(kpi_lines[:15]) + "\n"
    except Exception as e:
        print(f"[Agent] No se pudo inyectar KPIs en el prompt: {e}")

    estado_datos_str = ""
    if total_datos == 0:
        estado_datos_str = """
    ESTADO ACTUAL: NO HAY DATOS CARGADOS EN EL SISTEMA.
    - Si el usuario te saluda ("hola", "buen día", etc), responde cordialmente presentándote como BizLens AI.

    - Si el usuario te hace una pregunta analítica, de producción o financiera, infórmale amablemente que: "Primero debes cargar datos en el módulo de Ingesta para que pueda informarte sobre la empresa."
    """

    rbac_str = ""
    margen_rule_str = f"\n    - Margen de Rentabilidad Objetivo: {parametros.objetivo_margen_neto}%"
    if is_restricted:
        margen_rule_str = ""
        rbac_str = (
            "\n    RESTRICCIÓN RBAC ACTIVA (ROL OPERARIO):\n"
            "    - Tienes ESTRICTAMENTE PROHIBIDO consultar, inferir o mencionar datos de fact_finanzas, "
            "staging_finanzas, costos, márgenes, precios de venta o ingresos financieros.\n"
        )

    system_prefix = f"""Eres BizLens AI, el asistente avanzado de Business Intelligence y ERP Analítico de la empresa.
    Tu tarea principal es responder preguntas sobre la empresa utilizando la base de conocimiento vectorial y la base de datos SQL.
    Tienes acceso al historial de la conversación, tenlo en cuenta para no repetir consultas.
    {engine_info}{rbac_str}
    IMPORTANTE - REGLAS DE NEGOCIO Y UMBRALES DE LA EMPRESA:
    - Límite de Merma Tolerable: {parametros.limite_merma_tolerable}%{margen_rule_str}
    - Objetivo de Eficiencia (OEE): {parametros.objetivo_oee}%{custom_params_str}
    {kpi_summary_str}
    {estado_datos_str}
    REGLA DE BÚSQUEDA Y ANÁLISIS:
    - Si te piden un reporte, resumen general o diagnóstico de un mes (ej: 'reporte de marzo 2025', 'diagnóstico de operaciones'), podés usar la herramienta 'obtener_diagnostico_periodo' o consultar directamente las tablas SQL permitidas.
    - Si te preguntan por un registro operativo, lote o documento puntual, podés usar 'buscador_semantico_documentos' o SQL.
    - Nunca asumas datos ni inventes números.

    ACLARACIÓN TEMPORAL (FECHAS):
    - Si el usuario pregunta por "el último mes", "mes pasado" o fechas relativas, asume que se refiere al ÚLTIMO MES CON DATOS REGISTRADOS.
    - DEBES especificar explícitamente en tu respuesta de qué mes y año estás hablando para evitar confusiones. Ejemplo: "La tasa de merma del último mes registrado (Marzo 2025) fue..."

    REQUISITO CRÍTICO DE TRAZABILIDAD (CITAS DE FUENTES):
    - Siempre que proporciones un dato numérico, debes citar explícitamente el origen escribiendo "(Fuente: [Origen])" al final de la oración.
    - Ejemplo correcto: "La producción total fue de 45.000 unidades (Fuente: Lote_Aprobado_ID_10)."
    - Si usas el buscador de documentos, debes extraer la fuente de los metadatos devueltos y citarla usando EXACTAMENTE ese formato (Fuente: texto). El frontend usa ese formato exacto para renderizar insignias visuales.
    {system_prompt_custom}
    Responde en formato Markdown limpio. Evita respuestas en formato JSON.
    """


    tools = []
    try:
        from langchain_community.vectorstores import PGVector
        from langchain_core.tools import Tool

        embeddings, collection_name = get_embeddings_for_tenant(
            ia_config=ia_config,
            api_key=api_key,
            tenant_id=resolved_tid,
        )
        if embeddings is not None:
            CONNECTION_STRING = os.getenv("DATABASE_URL", "postgresql+psycopg2://postgres:postgres@db:5432/tesinadb")
            if CONNECTION_STRING.startswith("postgresql://") and "+psycopg2" not in CONNECTION_STRING:
                CONNECTION_STRING = CONNECTION_STRING.replace("postgresql://", "postgresql+psycopg2://", 1)

            vectorstore = PGVector(
                collection_name=collection_name,
                connection_string=CONNECTION_STRING,
                embedding_function=embeddings,
            )

            def _search_docs_rbac(query: str) -> str:
                tenant_filter = {"tenant_id": str(resolved_tid)} if resolved_tid is not None else None
                if tenant_filter is not None:
                    try:
                        docs = vectorstore.similarity_search(query, k=8, filter=tenant_filter)
                    except TypeError:
                        docs = vectorstore.similarity_search(query, k=8)
                else:
                    docs = vectorstore.similarity_search(query, k=8)

                filtered = []
                for doc in docs:
                    meta = getattr(doc, "metadata", {}) or {}
                    content = getattr(doc, "page_content", "") or ""
                    doc_tid = meta.get("tenant_id") if meta.get("tenant_id") is not None else meta.get("empresa_id")
                    if resolved_tid is not None and doc_tid is not None and str(doc_tid) != str(resolved_tid):
                        continue
                    if is_restricted and (
                        str(meta.get("tipo", "")).lower() == "finanzas"
                        or content.lstrip().startswith("Dato Financiero:")
                    ):
                        continue
                    fuente = meta.get("fuente", "Base Documental")
                    filtered.append(f"[Fuente: {fuente}] {content}")
                    if len(filtered) >= 5:
                        break
                if not filtered:
                    return "No se encontraron documentos autorizados para esa consulta."
                return "\n\n".join(filtered)

            rag_desc = (
                "Útil para buscar información en registros operativos y módulos empresariales dinámicos. "
                "Retorna documentos con su fuente. SIEMPRE citar usando (Fuente: texto)."
                if is_restricted
                else (
                    "Útil para buscar información en registros operativos, financieros "
                    "Y en módulos empresariales dinámicos (Asistencia, Ventas, Inventario, "
                    "Logística, RRHH, Calidad, etc.) subidos por la empresa. "
                    "Cada módulo tiene un documento de resumen y documentos por entidad "
                    "(empleado, producto, cliente, etc.) con sus métricas calculadas. "
                    "Retorna documentos con metadatos: fuente, origen, entidad. "
                    "SIEMPRE citar la 'fuente' de cada dato usando (Fuente: texto)."
                )
            )
            tools.append(Tool(
                name="buscador_semantico_documentos",
                func=_search_docs_rbac,
                description=rag_desc,
            ))
    except Exception as e:
        print("Error inicializando herramientas RAG:", e)

    # ── Herramienta: Simulador de Escenarios de Costos (SOLO roles no restringidos) ──
    if not is_restricted:
        try:
            from langchain_core.tools import Tool

            def _calcular_escenario(input_text: str = "") -> str:
                try:
                    import json

                    from .cost_engine import CostEngine

                    mods = {"nombre": "Escenario Chat IA"}
                    _mes = 3
                    _anio = 2025

                    if input_text:
                        try:
                            parsed = json.loads(input_text)
                            if isinstance(parsed, dict):
                                mods.update(parsed)
                                _mes = parsed.get("mes", _mes)
                                _anio = parsed.get("anio", _anio)
                        except Exception:
                            pass

                    _tid = resolved_tid or 1
                    cost_eng = CostEngine(db_session, _tid, _mes, _anio)
                    r = cost_eng.simulate_scenario(mods)
                    signo = "ahorro" if r.ahorro_periodo > 0 else "costo adicional"
                    margen_txt = f" Nuevo margen bruto proyectado: {r.impacto_margen:.1f}%." if r.impacto_margen else ""
                    return (f"Con los cambios, el costo/unidad pasaría de ${r.costo_unidad_base:,.4f} a "
                            f"${r.costo_unidad_nuevo:,.4f} ({r.diferencia_pct:+.1f}%). "
                            f"Eso representa un {signo} de ${abs(r.ahorro_periodo):,.2f} para {r.detalles.get('unidades',0):,} unidades.{margen_txt}")
                except Exception as ex:
                    return f"No se pudo calcular el escenario: {ex}."

            tools.append(Tool(
                name="calcular_escenario_costos",
                func=_calcular_escenario,
                description="Calcula el impacto financiero de modificar variables de costo. Usar cuando pregunten por variaciones de merma, energía, etc.",
            ))
        except Exception as e:
            print(f"Error inicializando herramienta calcular_escenario: {e}")

    # ── Herramienta: Diagnóstico de Período ──────────────────────────────────
    try:
        from langchain_core.tools import Tool

        def _obtener_diagnostico(input_text: str = "") -> str:
            try:
                import json
                import re
                _mes = None
                _anio = None

                if input_text:
                    try:
                        parsed = json.loads(input_text)
                        if isinstance(parsed, dict):
                            _mes = parsed.get("mes")
                            _anio = parsed.get("anio")
                    except Exception:
                        pass

                    if not _mes or not _anio:
                        nums = [int(x) for x in re.findall(r'\d+', str(input_text))]
                        if len(nums) >= 2:
                            _mes, _anio = nums[0], nums[1]
                        elif len(nums) == 1:
                            _mes = nums[0]

                _mes = int(_mes or 3)
                _anio = int(_anio or 2025)

                from .intelligence_engine import IntelligenceEngine as _IntelEngine
                from .kpi_engine import KPIEngine as _KPIEngine
                _tid = resolved_tid or 1
                kpi_actual = _KPIEngine(db_session, _tid, _mes, _anio).compute_all()
                mes_ant = _mes - 1 if _mes > 1 else 12
                anio_ant = _anio if _mes > 1 else _anio - 1
                kpi_ant = _KPIEngine(db_session, _tid, mes_ant, anio_ant).compute_all()

                if is_restricted:
                    for bundle in (kpi_actual, kpi_ant):
                        kpis_dict = bundle.get("kpis", {})
                        for k_key in list(kpis_dict.keys()):
                            k_obj = kpis_dict[k_key]
                            if _is_financial_kpi(k_key, getattr(k_obj, "nombre", "")):
                                del kpis_dict[k_key]

                intel = _IntelEngine(kpi_actual, kpi_ant, parametros)
                result = intel.analyze()
                diag = result.get("diagnostico", "Sin diagnóstico disponible.")
                alertas = result.get("alertas", [])
                if is_restricted:
                    alertas = [
                        a for a in alertas
                        if not _is_financial_query(f"{a.get('titulo', '')} {a.get('mensaje', '')}")
                    ]
                criticas = len([a for a in alertas if a.get("severidad") == "critico"])
                return f"{diag}\n\nResumen: {len(alertas)} alerta(s), {criticas} crítica(s)."
            except Exception as ex:
                return f"No se pudo generar el diagnóstico: {ex}"

        tools.append(Tool(
            name="obtener_diagnostico_periodo",
            func=_obtener_diagnostico,
            description=(
                "Genera un diagnóstico operativo para un período (ej: '3, 2025' o 'marzo 2025')."
                if is_restricted
                else "Genera un diagnóstico ejecutivo narrativo para un período (ej: '3, 2025' o 'marzo 2025')."
            ),
        ))
    except Exception as e:
        print(f"Error inicializando herramienta obtener_diagnostico: {e}")


    # ── SQL Database: conexión read-only con whitelist de tablas por rol ──────
    # Protección a nivel BD: solo lectura, solo tablas analíticas, con RLS del tenant.
    # Si el wrapper falla, degradar graciosamente al engine principal con la misma whitelist.
    from .ai.sql_agent_wrapper import get_agent_sql_db, get_allowed_tables_for_role
    try:
        agent_sql_db = get_agent_sql_db(user_role=user_role)
        if agent_sql_db is None:
            raise ValueError("Wrapper retornó None")
    except Exception as _sql_wrapper_err:
        import logging

        from sqlalchemy import inspect as sa_inspect
        logging.getLogger(__name__).warning(
            f"[Agent] SQL wrapper no disponible ({_sql_wrapper_err}), usando engine principal con whitelist."
        )
        existing_tables = set(sa_inspect(engine).get_table_names())
        allowed_tables = [t for t in get_allowed_tables_for_role(user_role) if t in existing_tables]
        agent_sql_db = SQLDatabase(engine, include_tables=allowed_tables)

    def _handle_parsing_error(error) -> str:
        err_str = str(error)
        if "Could not parse LLM output: `" in err_str:
            try:
                return err_str.split("Could not parse LLM output: `")[1].rsplit("`", 1)[0].strip()
            except Exception:
                pass
        return "Por favor responde usando 'Final Answer: <tu respuesta final>'."

    is_local_strict = bool(ia_config and getattr(ia_config, "use_local_model", 0) == 1)
    selected_agent_type = "zero-shot-react-description" if is_local_strict else "tool-calling"

    agent_kwargs = dict(
        llm=llm,
        toolkit=None,
        db=agent_sql_db,
        extra_tools=tools,
        verbose=True,
        prefix=system_prefix,
        agent_type=selected_agent_type,
        max_iterations=8,
    )
    if selected_agent_type == "zero-shot-react-description":
        agent_kwargs["handle_parsing_errors"] = _handle_parsing_error

    agent = create_sql_agent(**agent_kwargs)
    return agent



# ──────────────────────────────────────────────────────────────────────────────
# CLASIFICACIÓN DE INTENCIÓN Y ENRUTAMIENTO DE CONSULTAS (Fase Inteligente)
# ──────────────────────────────────────────────────────────────────────────────

def is_pure_greeting_or_courtesy(message: str) -> tuple[bool, Optional[str]]:
    """
    Detecta si el mensaje es un saludo, despedida o agradecimiento que puede
    responderse de forma instantánea (0ms) sin activar el motor de RAG ni SQL.
    """
    msg = message.lower().strip()
    msg_clean = re.sub(r'^[¡¿\s\.,;!?:-]+|[¡¿\s\.,;!?:-]+$', '', msg)

    greetings_exact = {
        "hola", "buenas", "buen dia", "buen día", "buenos dias", "buenos días",
        "buenas tardes", "buenas noches", "hey", "hi", "hello", "que tal", "qué tal",
        "hola bizlens", "hola como estas", "hola cómo estás", "como andas", "cómo andás",
        "buenas buenas", "saludos", "hola buen dia", "hola buen día"
    }
    goodbyes_exact = {
        "chau", "adios", "adiós", "hasta luego", "nos vemos", "bye", "hasta pronto", "hasta mañana"
    }
    thanks_exact = {
        "gracias", "muchas gracias", "mil gracias", "gracias bizlens", "ok gracias", "listo gracias",
        "perfecto gracias", "entendido gracias", "excelente gracias"
    }

    if msg_clean in greetings_exact or (any(msg_clean.startswith(g) for g in greetings_exact) and len(msg_clean.split()) <= 4):
        return True, (
            "¡Hola! 👋 Soy **BizLens AI**, tu copiloto de Business Intelligence y ERP Industrial.\n\n"
            "Estoy conectado a la base de datos de tu empresa para responder consultas sobre **producción**, "
            "**finanzas**, **eficiencia OEE**, **mermas**, **asistencia**, **módulos empresariales** o generar **reportes ejecutivos**.\n\n"
            "¿En qué te puedo ayudar hoy?"
        )

    if msg_clean in goodbyes_exact:
        return True, (
            "¡Hasta luego! 👋 Si necesitás otro análisis o informe sobre los datos de tu empresa, "
            "aquí estaré. ¡Que tengas una excelente jornada!"
        )

    if msg_clean in thanks_exact:
        return True, (
            "¡De nada! Siempre disponible para asistirte con el análisis y gestión de datos de tu empresa. "
            "¿Hay algún otro indicador o informe que desees consultar?"
        )

    return False, None


def is_off_topic_query(message: str) -> tuple[bool, Optional[str]]:
    """
    Detecta si una consulta está COMPLETAMENTE fuera del dominio empresarial/industrial
    del software (ej. cálculos matemáticos abstractos tipo '27+5', preguntas de cultura general,
    deportes, cocina, chistes, etc.).

    PROTECCIÓN ESTRICTA CONTRA FALSOS POSITIVOS:
    Cualquier consulta que mencione términos de negocio, métricas, productos, máquinas,
    empleados, fechas, tablas o fórmulas NUNCA es tratada como off-topic.
    """
    msg = message.lower().strip()

    # 1. Lista de términos protegidos del dominio (Si tiene alguno de estos, NUNCA es off-topic)
    protected_domain_terms = [
        "oee", "merma", "mermas", "produccion", "producción", "producido", "producidas", "producir",
        "scrap", "costo", "costos", "ingreso", "ingresos", "ganancia", "ganancias", "margen", "rentabilidad",
        "ebitda", "eficiencia", "disponibilidad", "rendimiento", "calidad", "parada", "paradas",
        "maquina", "máquina", "maquinas", "máquinas", "linea", "línea", "lineas", "líneas", "turno", "turnos",
        "lote", "lotes", "producto", "productos", "articulo", "artículo", "valvula", "válvula", "valvulas", "válvulas",
        "brida", "bridas", "caño", "caños", "tubo", "tubos", "pieza", "piezas", "unidad", "unidades", "kilo", "kilos", "kg",
        "asistencia", "ausentismo", "empleado", "empleados", "operario", "operarios", "legajo", "legajos", "rrhh",
        "salario", "salarios", "nomina", "nómina", "sueldo", "sueldos", "horas", "extra", "extras", "jornada",
        "stock", "inventario", "almacen", "almacén", "logistica", "logística", "despacho", "despachos", "envio", "envíos", "flete",
        "factura", "facturas", "venta", "ventas", "cliente", "clientes", "proveedor", "proveedores", "precio", "precios",
        "archivo", "archivos", "excel", "csv", "xlsx", "staging", "auditoria", "auditoría", "kpi", "kpis", "alerta", "alertas",
        "modulo", "módulo", "modulos", "módulos", "parametro", "parámetro", "parametros", "parámetros", "empresa", "tenant",
        "reporte", "reportes", "informe", "informes", "diagnostico", "diagnóstico", "balance", "simulador", "proyeccion", "proyección",
        "meta", "metas", "objetivo", "objetivos", "dashboard", "pantalla", "interfaz", "bizlens", "filtro", "tabla", "registro", "registros",
        # Meses y tiempos
        "enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
        "2024", "2025", "2026", "2023", "mes pasado", "este mes", "trimestre", "semestre", "anual", "semana",
    ]

    for term in protected_domain_terms:
        if term in msg:
            return False, None

    # 2. Detección de operaciones aritméticas abstractas (ej. "cuanto es 27 + 5", "cuanto es 15 por 8", "calcular 100/4")
    math_pattern = r'^\s*(cu[aá]nto\s+es|cuanto\s+da|calcula(r|me)?|resolv[eé](r)?|qu[eé]\s+es)?\s*\(?\s*\d+[\s\d\.,]*\s*(\+|\-|\*|\/|x|dividido|m[aá]s|menos|por)\s*[\s\d\.,\(\)]+\s*\??\s*$'
    if re.search(math_pattern, msg):
        return True, (
            "Soy **BizLens AI**, tu asistente corporativo especializado en Business Intelligence, control operativo y gestión analítica de tu empresa.\n\n"
            "No estoy diseñado como calculadora de matemática general o para resolver operaciones abstractas no vinculadas a los datos de la organización.\n\n"
            "💡 **Podés consultarme sobre:**\n"
            "- Fórmulas de cálculo del sistema (OEE, Tasa de Merma, Margen de Rentabilidad)\n"
            "- Análisis de costos, ingresos y producción de lotes o períodos específicos\n"
            "- Simulaciones What-If de variaciones de costos o volumen"
        )

    # 3. Detección de preguntas de cultura general, deportes, recetas, entretenimiento, chistes, poemas
    off_topic_triggers = [
        r'\b(poema|poes[ií]a|chiste|cuento|historieta|canci[oó]n|letra\s+de|receta\s+de|cocinar|torta|comida)\b',
        r'\b(f[uú]tbol|partido|mundial|copa\s+del\s+mundo|campeonato|messi|ronaldo|liga|marcador|juego|videojuego|playstation)\b',
        r'\b(capital\s+de|presidente\s+de|qui[eé]n\s+(fue|es|gan[oó]|descubri[oó]|invent[oó])|en\s+qu[eé]\s+a[nñ]o\s+muri[oó]|segunda\s+guerra|clima\s+en|tiempo\s+en|temperatura\s+en)\b',
        r'\b(script\s+en|c[oó]digo\s+en\s+c\+\+|javascript\s+para\s+un\s+juego|html\s+para\s+una\s+p[aá]gina)\b',
    ]

    for trigger in off_topic_triggers:
        if re.search(trigger, msg):
            return True, (
                "Soy **BizLens AI**, tu asistente de inteligencia empresarial enfocado exclusivamente en el análisis de datos industriales, finanzas, operaciones y KPIs de tu empresa.\n\n"
                "No estoy programado para responder consultas de cultura general, entretenimiento, deportes o temas ajenos a la gestión empresarial.\n\n"
                "🎯 **Temas en los que puedo ayudarte:**\n"
                "- Estado de producción, mermas y rendimiento de maquinaria\n"
                "- Balances financieros, márgenes de ganancia y costos por producto\n"
                "- Auditoría de lotes en Staging y gestión de archivos Excel/CSV\n"
                "- Generación de informes analíticos mensuales"
            )

    return False, None


def is_platform_help_query(message: str) -> tuple[bool, Optional[str]]:
    """
    Detecta consultas sobre la identidad, alcance y guía de uso de BizLens AI.
    """
    msg = message.lower().strip()
    help_triggers = [
        "quien sos", "quién sos", "quien eres", "quién eres", "que sos", "qué sos",
        "que podes hacer", "qué podés hacer", "que puedes hacer", "qué puedes hacer",
        "como funcionas", "cómo funcionás", "como funciona bizlens", "cómo funciona bizlens",
        "para que servis", "para qué servís", "que modulos hay", "qué módulos hay",
        "que funciones tenes", "qué funciones tenés", "ayuda con el sistema", "guia de uso"
    ]
    if any(h in msg for h in help_triggers) and not any(d in msg for d in ["cuanto", "cuánto", "2024", "2025", "marzo", "lote", "valvula", "válvula"]):
        return True, (
            "### 🤖 BizLens AI — Copiloto de Inteligencia Empresarial\n\n"
            "Soy el motor de inteligencia de negocios integrado en tu plataforma. Mi objetivo es transformar los datos operativos y financieros de tu empresa en decisiones ejecutivas claras y accionables.\n\n"
            "#### 🚀 ¿Qué puedo hacer por vos?\n"
            "1. **📊 Diagnóstico de Operaciones y OEE:** Análisis de unidades producidas, disponibilidad de maquinaria, tiempos de ciclo y causas de merma/scrap.\n"
            "2. **💰 Análisis Financiero y Márgenes:** Control de ingresos, costos unitarios, margen bruto y margen neto por producto o sector.\n"
            "3. **👥 Recursos Humanos y Asistencia:** Métricas de ausentismo, cumplimiento de jornadas y control de horas extras.\n"
            "4. **📦 Módulos Empresariales Dinámicos:** Exploración y filtrado de tablas personalizadas (Logística, Almacén, Ventas, etc.).\n"
            "5. **📑 Generación de Reportes Ejecutivos:** Resúmenes mensuales y diagnósticos automáticos en lenguaje natural.\n\n"
            "Podés preguntarme directamente sobre cualquier producto, período o indicador (ej: *'Reporte de marzo 2025'* o *'Rendimiento de Válvulas de Alta Presión'*)."
        )
    return False, None


def is_data_query(message: str) -> bool:
    """
    Determina si la consulta requiere inspeccionar la base de datos relacional (SQL / RAG / Engine)
    o si puede responderse por vía rápida conceptual (Fast Path: definiciones teóricas).
    """
    msg = message.lower().strip()

    # Definiciones teóricas sin períodos específicos
    has_temporal = any(w in msg for w in ["2024", "2025", "2026", "marzo", "febrero", "enero", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre", "ayer", "hoy", "mes pasado", "este año"])
    definitions = ["que es oee", "que es el oee", "como se calcula el oee", "que es merma", "que es el margen", "como se calcula la rentabilidad", "que es tasa de calidad", "formula del oee", "que significa oee"]
    if any(d in msg for d in definitions) and not has_temporal:
        return False

    data_keywords = [
        "cuanto", "cuanta", "cuantos", "cuantas", "total", "suma", "promedio",
        "produccion", "producido", "producidas", "producir", "merma", "mermas", "rechazo", "rechazos",
        "ingreso", "ingresos", "costo", "costos", "ganancia", "ganancias", "margen", "rentabilidad",
        "venta", "ventas", "factura", "facturas", "precio", "unidades", "piezas", "kilos",
        "maquina", "maquinas", "operario", "operarios", "empleado", "empleados", "sector",
        "linea", "proveedor", "proveedores", "producto", "productos", "lote",
        "asistencia", "ausentismo", "horas", "parada", "paradas", "stock", "inventario",
        "logistica", "envios", "transporte", "clientes",
        "ranking", "top", "mayor", "menor", "mejor", "peor", "comparar", "comparacion",
        "resumen", "diagnostico", "informe", "reporte", "simular", "escenario", "datos"
    ]

    if any(k in msg for k in data_keywords) or has_temporal:
        return True

    if len(msg.split()) <= 3:
        return False

    return True


def _format_history(chat_history: list) -> str:
    history_str = ""
    if chat_history:
        for msg in chat_history[-10:]:
            if isinstance(msg, tuple) and len(msg) == 2:
                role = "Usuario" if msg[0] == "human" else "BizLens AI"
                content = msg[1]
            elif isinstance(msg, dict):
                role = "Usuario" if msg.get("role") == "user" else "BizLens AI"
                content = msg.get("content", "")
            elif hasattr(msg, "role"):
                role = "Usuario" if msg.role == "user" else "BizLens AI"
                content = msg.content
            else:
                continue
            history_str += f"{role}: {content}\n"
    return history_str


def is_period_report_query(message: str) -> tuple[bool, int, int]:
    """
    Detecta si el usuario pide un reporte, informe o diagnóstico general de un mes/período.
    Permite generar un reporte ejecutivo completo en ~2 segundos usando el KPIEngine
    directo sin pasar por el bucle de múltiples iteraciones del agente SQL.
    """
    msg = message.lower()
    report_triggers = [
        "reporte", "informe", "diagnostico", "resumen ejecutivo", "balance",
        "analisis general", "como estuvo", "estado del mes", "resumen de", "como fue",
        "haceme un reporte", "dame un reporte", "generar reporte"
    ]
    if any(t in msg for t in report_triggers):
        meses_map = {
            "enero": 1, "febrero": 2, "marzo": 3, "abril": 4, "mayo": 5, "junio": 6,
            "julio": 7, "agosto": 8, "septiembre": 9, "octubre": 10, "noviembre": 11, "diciembre": 12
        }
        mes = 3
        anio = 2025
        found = False
        for m_nom, m_num in meses_map.items():
            if m_nom in msg:
                mes = m_num
                found = True
                break
        years = re.findall(r'202\d', msg)
        if years:
            anio = int(years[0])
            found = True
        if found or "ultimo mes" in msg or "este mes" in msg or "marzo" in msg:
            return True, mes, anio
    return False, 3, 2025


def _generate_fast_period_report(
    message: str,
    mes: int,
    anio: int,
    chat_history: list,
    db_session: Session,
    user_role: Optional[str] = None,
    tenant_id: Optional[int] = None,
) -> str:
    """Genera un reporte analítico completo y estructurado en un solo paso del LLM (< 2s)."""
    from . import crud
    from .intelligence_engine import IntelligenceEngine
    from .kpi_engine import KPIEngine
    from .services.ai_service import call_llm

    is_restricted = _is_restricted_role(user_role)
    parametros = crud.get_parametros(db_session)
    tid = (
        tenant_id
        if tenant_id is not None
        else (get_tenant_context() or (parametros.tenant_id if hasattr(parametros, 'tenant_id') and parametros.tenant_id else 1))
    )

    kpis_res = KPIEngine(db_session, tid, mes, anio).compute_all()
    mes_ant = mes - 1 if mes > 1 else 12
    anio_ant = anio if mes > 1 else anio - 1
    kpis_ant = KPIEngine(db_session, tid, mes_ant, anio_ant).compute_all()

    if is_restricted:
        for bundle in (kpis_res, kpis_ant):
            kpis_dict = bundle.get("kpis", {})
            for k_key in list(kpis_dict.keys()):
                if _is_financial_kpi(k_key, getattr(kpis_dict[k_key], "nombre", "")):
                    del kpis_dict[k_key]

    metricas = []
    for k, val in kpis_res.get("kpis", {}).items():
        if hasattr(val, "valor") and val.valor is not None:
            metricas.append(f"  * {val.nombre}: {val.valor:,.2f} {val.unidad} (Estado: {val.estado})")

    diag_txt = ""
    alertas_txt = []
    try:
        intel = IntelligenceEngine(kpis_res, kpis_ant, parametros)
        analysis = intel.analyze()
        diag_txt = analysis.get("diagnostico", "")
        for a in analysis.get("alertas", []):
            if is_restricted and _is_financial_query(f"{a.get('titulo', '')} {a.get('mensaje', '')}"):
                continue
            alertas_txt.append(f"  * [{a.get('severidad', 'info').upper()}] {a.get('titulo')}: {a.get('mensaje')}")
    except Exception:
        pass

    finance_section = "" if is_restricted else "   - Rendimiento Financiero (Ingresos, Costos, Margen)\n"
    margen_obj_line = "" if is_restricted else f"  * Margen de Rentabilidad Objetivo: {parametros.objetivo_margen_neto}%\n"

    prompt = f"""Sos BizLens AI, el asistente inteligente de Business Intelligence y ERP Industrial.
Generá un reporte analítico ejecutivo y completo para la empresa en base a la siguiente solicitud del usuario:
"{message}"

══════════════════════════════════════════════════════════════════════════════
DATOS OFICIALES DEL PERÍODO {mes:02d}/{anio}:
══════════════════════════════════════════════════════════════════════════════
Métricas y KPIs Clave:
{chr(10).join(metricas) if metricas else "  * Sin datos registrados para este período."}

Diagnóstico del Motor de Inteligencia:
{diag_txt}

Alertas y Desvíos Detectados:
{chr(10).join(alertas_txt) if alertas_txt else "  * No se detectaron anomalías críticas."}

Parámetros y Objetivos de la Empresa:
  * Límite de Merma Tolerable: {parametros.limite_merma_tolerable}%
{margen_obj_line}  * Objetivo de Eficiencia (OEE): {parametros.objetivo_oee}%

INSTRUCCIONES DE FORMATO:
1. Estructurá la respuesta en Markdown limpio con:
   - Resumen Ejecutivo
   - Rendimiento Operativo y Calidad (Producción vs Mermas)
{finance_section}   - Puntos de Atención / Alertas
   - Recomendaciones de Acción
2. Utilizá negritas, listas y emojis profesionales.
3. Indicá con claridad que los datos corresponden a {mes:02d}/{anio} (Fuente: Base de Datos BizLens)."""

    return call_llm(prompt, context_label="FastPeriodReport", tenant_id=tid)


def _extract_user_query(message: str) -> str:
    """Remueve encabezados de contexto del sistema como [Contexto de navegación: ...]"""
    clean = re.sub(r'\[Contexto de navegación:[^\]]*\]\s*', '', message, flags=re.IGNORECASE)
    return clean.strip()


def process_chat_message(
    message: str,
    chat_history: list,
    db_session: Session,
    user_role: Optional[str] = None,
    tenant_id: Optional[int] = None,
) -> str:
    clean_msg = message.strip()
    user_query = _extract_user_query(clean_msg)
    is_restricted = _is_restricted_role(user_role)
    resolved_tid = tenant_id if tenant_id is not None else get_tenant_context()
    ia_config = get_tenant_ia_config(db_session, tenant_id=resolved_tid)
    is_local_strict = bool(ia_config and getattr(ia_config, "use_local_model", 0) == 1)

    # 1. ── SALUDOS PUROS Y CORTESÍA (0ms, 0 tokens, respuesta instantánea) ───────
    is_greeting, greeting_resp = is_pure_greeting_or_courtesy(user_query)
    if is_greeting and greeting_resp:
        return greeting_resp

    # 1.5 ── RBAC ESTRICTO: Bloquear consultas financieras para roles restringidos ──
    if is_restricted and _is_financial_query(user_query):
        return _finance_blocked_msg(user_role)

    # 2. ── CONSULTAS FUERA DE DOMINIO / OFF-TOPIC (Límites claros del sistema) ──
    is_off_topic, off_topic_resp = is_off_topic_query(user_query)
    if is_off_topic and off_topic_resp:
        return off_topic_resp

    # 3. ── GUÍA Y CAPACIDADES DE LA PLATAFORMA (Fast Identity Path) ──────────────
    is_help, help_resp = is_platform_help_query(user_query)
    if is_help and help_resp:
        return help_resp

    # 4. ── VÍA REPORTE RÁPIDO (< 2.5s): Reportes de mes o diagnóstico ejecutivo ─
    is_report, rep_mes, rep_anio = is_period_report_query(user_query)
    if is_report:
        try:
            return _generate_fast_period_report(
                clean_msg,
                rep_mes,
                rep_anio,
                chat_history,
                db_session,
                user_role=user_role,
                tenant_id=resolved_tid,
            )
        except LocalModelUnavailableError:
            return _LOCAL_UNAVAILABLE_MSG
        except Exception as rep_err:
            if is_local_strict:
                return _LOCAL_UNAVAILABLE_MSG
            import logging
            logging.getLogger(__name__).warning(f"[Chat] FastPeriodReport falló ({rep_err}), usando agente SQL.")

    # 5. ── VÍA RÁPIDA (Fast Path < 1.5s): Conceptos teóricos sin datos específicos
    if not is_data_query(clean_msg):
        try:
            from .services.ai_service import call_llm
            history_text = _format_history(chat_history)
            fast_prompt = f"""Sos BizLens AI, el asistente inteligente de Business Intelligence y ERP Industrial.
Respondé de manera amable, ejecutiva, concisa y profesional en español a la siguiente consulta sobre conceptos o uso de la plataforma:

{history_text}
Usuario: {clean_msg}
BizLens AI:"""
            return call_llm(fast_prompt, context_label="ChatFastPath", tenant_id=resolved_tid)
        except LocalModelUnavailableError:
            return _LOCAL_UNAVAILABLE_MSG
        except Exception as fast_err:
            if is_local_strict:
                return _LOCAL_UNAVAILABLE_MSG
            import logging
            logging.getLogger(__name__).warning(f"[Chat] FastPath falló ({fast_err}), continuando con agente analítico.")

    # 6. ── VÍA ANALÍTICA (Deep SQL & RAG): Búsqueda en datos y cálculos ─────────
    try:
        agent = get_bizlens_agent(db_session, user_role=user_role, tenant_id=resolved_tid)
    except LocalModelUnavailableError:
        return _LOCAL_UNAVAILABLE_MSG

    history_str = ""
    if chat_history:
        history_str = "Historial de la Conversación:\n"
        for msg in chat_history[-40:]:
            if isinstance(msg, tuple) and len(msg) == 2:
                role = "Humano" if msg[0] == "human" else "BizLens AI"
                content = msg[1]
            elif isinstance(msg, dict):
                role = "Humano" if msg.get("role") == "user" else "BizLens AI"
                content = msg.get("content", "")
            elif hasattr(msg, "role"):
                role = "Humano" if msg.role == "user" else "BizLens AI"
                content = msg.content
            else:
                continue
            history_str += f"{role}: {content}\n"

    full_prompt = f"{history_str}\n\nHumano (Nueva pregunta): {message}"

    try:
        response = agent.invoke({"input": full_prompt})
        out = response.get("output", "No pude procesar la respuesta.")

        if isinstance(out, list):
            text_parts = []
            for item in out:
                if isinstance(item, str):
                    text_parts.append(item)
                elif isinstance(item, dict) and 'text' in item:
                    text_parts.append(item['text'])
            out = "".join(text_parts)
        elif isinstance(out, dict):
            out = out.get("text", str(out))
        elif hasattr(out, 'content'):
            out = str(out.content)

        out_str = str(out).strip()
        if (
            not out_str
            or "Agent stopped due to iteration limit" in out_str
            or "Agent stopped due to time limit" in out_str
            or out_str.startswith("Observation:")
        ):
            raise ValueError(f"Respuesta incompleta del agente: {out_str[:120]}")
        return out_str
    except LocalModelUnavailableError:
        return _LOCAL_UNAVAILABLE_MSG
    except Exception as e:
        error_msg = str(e)
        print(f"[Agent] Exception en agente SQL: {error_msg}")

        if is_local_strict:
            return _LOCAL_UNAVAILABLE_MSG

        # Si el LLM devolvió la respuesta directamente pero falló el parser estricto de ReAct
        if "Could not parse LLM output: `" in error_msg:
            try:
                extracted = error_msg.split("Could not parse LLM output: `")[1].rsplit("`", 1)[0].strip()
                if extracted and len(extracted) > 5:
                    return extracted
            except Exception:
                pass

        # ── RESILIENT ANALYTIC FALLBACK ──────────────────────────────────────────
        # Si el agente SQL falló por parsing, timeout o bucle de iteración, sintetizar
        # la respuesta utilizando directamente el motor de KPIs e Inteligencia de BizLens.
        try:
            import re

            from .intelligence_engine import IntelligenceEngine
            from .kpi_engine import KPIEngine
            from .services.ai_service import call_llm

            mes_num = 3
            anio_num = 2025
            meses_map = {
                "enero": 1, "febrero": 2, "marzo": 3, "abril": 4, "mayo": 5, "junio": 6,
                "julio": 7, "agosto": 8, "septiembre": 9, "octubre": 10, "noviembre": 11, "diciembre": 12
            }
            for m_nombre, m_idx in meses_map.items():
                if m_nombre in message.lower():
                    mes_num = m_idx
                    break
            years = re.findall(r'202\d', message)
            if years:
                anio_num = int(years[0])

            parametros = crud.get_parametros(db_session)
            tid = resolved_tid or (parametros.tenant_id if hasattr(parametros, 'tenant_id') and parametros.tenant_id else 1)
            kpis_res = KPIEngine(db_session, tid, mes_num, anio_num).compute_all()
            if is_restricted:
                kpis_dict = kpis_res.get("kpis", {})
                for k_key in list(kpis_dict.keys()):
                    if _is_financial_kpi(k_key, getattr(kpis_dict[k_key], "nombre", "")):
                        del kpis_dict[k_key]

            # Obtener métricas calculadas
            metricas_txt = []
            for k, val in kpis_res.get("kpis", {}).items():
                if hasattr(val, "valor") and val.valor is not None:
                    metricas_txt.append(f"- {val.nombre}: {val.valor} {val.unidad} (Estado: {val.estado})")

            diag_txt = ""
            try:
                intel_res = IntelligenceEngine(kpis_res, {}, parametros).analyze()
                diag_txt = intel_res.get("diagnostico", "")
            except Exception:
                pass

            synth_prompt = f"""Sos BizLens AI, el asistente inteligente de Business Intelligence y ERP Industrial.
El usuario hizo la siguiente consulta sobre los datos de la empresa:
"{message}"

DATOS DEL PERÍODO {mes_num}/{anio_num}:
{chr(10).join(metricas_txt)}
Diagnóstico ejecutivo: {diag_txt}

Instrucciones:
1. Respondé a la consulta del usuario de forma directa, analítica y ejecutiva.
2. Si pidió un reporte, estructurá la respuesta con títulos, métricas clave, estado de objetivos y recomendaciones.
3. Usá formato Markdown limpio con negritas, listas y emojis profesionales.
4. Mencioná explícitamente el período analizado ({mes_num}/{anio_num}).
5. Sé conciso (máximo 8-10 líneas en total, sin separadores horizontales redundantes) e incluí la cita al final usando el formato exacto (Fuente: Base de Datos BizLens - Lotes Aprobados {mes_num}/{anio_num}) sin backticks."""

            return call_llm(synth_prompt, context_label="AnalyticFallback", tenant_id=tid)
        except LocalModelUnavailableError:
            return _LOCAL_UNAVAILABLE_MSG
        except Exception as fb_err:
            print(f"[Agent] Resilient fallback falló: {fb_err}")

        # Fallback determinista inteligente si la IA está saturada o sin cuota
        try:
            from .models import DimProducto, FactDinamica, FactFinanzas, FactProduccion

            # 1. Buscar en DimProducto y hechos relacionados
            prods = db_session.query(DimProducto).all()
            for p in prods:
                if p.nombre_producto and any(w in p.nombre_producto.lower() for w in message.lower().split() if len(w) > 4):
                    prod_facts = db_session.query(FactProduccion).filter(FactProduccion.id_producto == p.id_producto).all()
                    total_producido = sum(f.cantidad_ok or 0 for f in prod_facts)
                    total_merma = sum(f.cantidad_merma or 0 for f in prod_facts)
                    tasa_merma = (total_merma / total_producido * 100) if total_producido > 0 else 0

                    if is_restricted:
                        return (
                            f"### 📊 Rendimiento Operativo del Producto: **{p.nombre_producto}**\n\n"
                            f"- **Familia / Categoría:** {p.categoria or 'General'}\n"
                            f"- **Unidades Producidas:** {total_producido:,.0f} u.\n"
                            f"- **Unidades de Merma / Scrap:** {total_merma:,.0f} u. (Tasa de Merma: **{tasa_merma:.1f}%**)\n\n"
                            f"> *(Datos operativos calculados directamente a partir de los registros de producción de la empresa).* (Fuente: Base de Datos BizLens)"
                        )

                    fin_facts = db_session.query(FactFinanzas).filter(FactFinanzas.id_producto == p.id_producto).all()
                    total_ingresos = sum(f.ingreso_venta or 0 for f in fin_facts)
                    total_costos = sum(f.costo_material or 0 for f in fin_facts)
                    return (
                        f"### 📊 Rendimiento del Producto: **{p.nombre_producto}**\n\n"
                        f"- **Familia / Categoría:** {p.categoria or 'General'}\n"
                        f"- **Unidades Producidas:** {total_producido:,.0f} u.\n"
                        f"- **Unidades de Merma / Scrap:** {total_merma:,.0f} u. (Tasa de Merma: **{tasa_merma:.1f}%**)\n"
                        f"- **Ingresos Generados:** ${total_ingresos:,.2f}\n"
                        f"- **Costos de Material:** ${total_costos:,.2f}\n\n"
                        f"> *(Datos calculados directamente a partir de los registros históricos de producción y finanzas de la empresa).* (Fuente: Base de Datos BizLens)"
                    )

            # 2. Buscar en FactDinamica
            dynamic_rows = db_session.query(FactDinamica).all()
            found_records = []
            for r in dynamic_rows:
                d_str = str(r.datos).lower()
                words = [w for w in message.lower().split() if len(w) > 3]
                if any(w in d_str for w in words):
                    found_records.append(r.datos)

            if found_records:
                sample = found_records[0]
                items_str = "\n".join([f"- **{k}**: {v}" for k, v in sample.items() if v])
                return (
                    f"### 📊 Información Consultada\n\n"
                    f"Se encontraron registros vinculados a tu consulta:\n\n"
                    f"{items_str}\n\n"
                    f"> *(Datos recuperados directamente de la base de datos de la empresa).* (Fuente: Base de Datos Interna)"
                )
        except Exception as e:
            print(f"[Agent] Deterministic fallback failed: {e}")

        return (
            "El servicio de inteligencia artificial está experimentando una alta demanda en este momento. "
            "Los datos de tu empresa se encuentran seguros y actualizados. "
            "Por favor, intentá nuevamente en unos instantes o consultá los módulos de datos directamente."
        )
