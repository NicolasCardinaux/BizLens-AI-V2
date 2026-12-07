"""
app/services/ai_service.py — Capa de servicio para interacciones con IA

Centraliza todos los llamados al LLM (Gemini / Ollama) con:
- Cascada de modelos (gemini-2.5-flash → gemini-2.0-flash → gemini-2.0-flash-lite)
- Fallback a modelo local Ollama si la config lo indica
- Rate limit handling con backoff
- Validación de output JSON
"""
import json
import logging
import os
import re
import time
from typing import Any, Optional

logger = logging.getLogger(__name__)

GEMINI_MODELS = [
    "gemini-3.5-flash",
    "gemini-3.5-flash-lite",
    "gemini-flash-lite-latest",
    "gemini-3.6-flash",
    "gemini-flash-latest",
]

# Timeout máximo por llamada LLM (segundos). Evita que una sola llamada cuelgue todo.
LLM_REQUEST_TIMEOUT = int(os.getenv("LLM_TIMEOUT_SECS", "12"))


class LocalModelUnavailableError(RuntimeError):
    """Error controlado cuando el modo local (Ollama) está activo y no responde."""


def get_tenant_ia_config(db_session: Any, tenant_id: Optional[int] = None) -> Optional[Any]:
    """
    Retorna la configuración IAConfig filtrada estrictamente por tenant_id.
    Nunca ejecuta .first() sin filtro de tenant para evitar fugas entre empresas.
    """
    from .. import models
    from ..database import get_tenant_context

    tid = tenant_id if tenant_id is not None else get_tenant_context()
    if tid is None:
        return None
    return db_session.query(models.IAConfig).filter(models.IAConfig.tenant_id == tid).first()


def get_embeddings_for_tenant(
    ia_config: Optional[Any] = None,
    api_key: Optional[str] = None,
    tenant_id: Optional[int] = None,
) -> tuple[Optional[Any], str]:
    """
    Retorna (embeddings, collection_name) respetando estrictamente la privacidad local.
    - Si use_local_model == 1: usa OllamaEmbeddings + colección aislada 'bizlens_docs_local'.
      Jamás invoca GoogleGenerativeAIEmbeddings.
    - Si modo cloud: usa GoogleGenerativeAIEmbeddings + colección 'bizlens_docs'.
    """
    if ia_config is None and tenant_id is not None:
        try:
            from ..database import SessionLocal
            db = SessionLocal()
            try:
                ia_config = get_tenant_ia_config(db, tenant_id=tenant_id)
            finally:
                db.close()
        except Exception as exc:
            logger.warning("[Embeddings] No se pudo leer IAConfig del tenant %s: %s", tenant_id, exc)

    if ia_config and getattr(ia_config, "use_local_model", 0) == 1:
        ollama_url = getattr(ia_config, "ollama_url", None) or "http://host.docker.internal:11434"
        embed_model = os.getenv("OLLAMA_EMBEDDING_MODEL", "nomic-embed-text")
        try:
            from langchain_ollama import OllamaEmbeddings
            return OllamaEmbeddings(model=embed_model, base_url=ollama_url), "bizlens_docs_local"
        except Exception as exc:
            logger.warning("[Embeddings] OllamaEmbeddings no disponible (%s). Sin llamadas externas.", exc)
            return None, "bizlens_docs_local"

    resolved_key = api_key or os.getenv("GEMINI_API_KEY")
    if resolved_key and resolved_key not in ("pega_tu_clave_aqui", "your_key_here", "dummy_key", ""):
        from langchain_google_genai import GoogleGenerativeAIEmbeddings
        return GoogleGenerativeAIEmbeddings(model="models/gemini-embedding-001", google_api_key=resolved_key), "bizlens_docs"
    return None, "bizlens_docs"


def get_api_keys() -> list[str]:
    keys = []
    for env_var in ["GEMINI_API_KEY", "GEMINI_API_KEY2"]:
        key = os.getenv(env_var, "")
        if key and key not in ("pega_tu_clave_aqui", "your_key_here"):
            keys.append(key)
    return keys


def call_llm(
    prompt: str,
    context_label: str = "AI",
    temperature: float = 0.2,
    max_retries: int = 3,
    tenant_id: Optional[int] = None,
) -> str:
    """
    Llama al LLM respetando la política de privacidad del tenant:
    - Si use_local_model == 1: usa exclusivamente Ollama local. Si falla, lanza
      LocalModelUnavailableError sin enviar datos a Gemini Cloud.
    - Si modo cloud: cascada Gemini con timeout explícito.
    """
    t_start = time.perf_counter()

    # 1. Leer configuración del tenant activo (sin .first() global)
    ia_config = None
    try:
        from ..database import SessionLocal
        db = SessionLocal()
        try:
            ia_config = get_tenant_ia_config(db, tenant_id=tenant_id)
        finally:
            db.close()
    except Exception as cfg_err:
        logger.warning(f"[LLM] {context_label} | No se pudo leer IAConfig del tenant: {cfg_err}")

    use_local = bool(ia_config and getattr(ia_config, "use_local_model", 0) == 1)

    if use_local:
        ollama_url = getattr(ia_config, "ollama_url", None) or "http://host.docker.internal:11434"
        ollama_model = getattr(ia_config, "ollama_model", None) or "llama3.1:latest"
        local_temp = float(ia_config.temperatura) if getattr(ia_config, "temperatura", None) is not None else temperature
        try:
            from langchain_ollama import ChatOllama
            llm = ChatOllama(
                model=ollama_model,
                base_url=ollama_url,
                temperature=local_temp,
                num_ctx=8192,
                timeout=LLM_REQUEST_TIMEOUT,
            )
            t0 = time.perf_counter()
            response = llm.invoke(prompt)
            latency_ms = int((time.perf_counter() - t0) * 1000)
            logger.info(f"[LLM] {context_label} | model=ollama/{ollama_model} | latency={latency_ms}ms | SUCCESS")
            raw_content = response.content
            if isinstance(raw_content, list):
                return "".join(
                    part.get("text", "") if isinstance(part, dict) else str(part)
                    for part in raw_content
                ).strip()
            return str(raw_content).strip()
        except Exception as ollama_err:
            logger.error(
                f"[LLM] {context_label} | Ollama local ({ollama_model} @ {ollama_url}) no responde: {ollama_err}. "
                "Fallback a nube BLOQUEADO por privacidad."
            )
            raise LocalModelUnavailableError(
                f"El motor local Ollama ({ollama_model}) no responde en {ollama_url}. "
                "Por privacidad estricta, no se enviaron datos a Google Gemini Cloud."
            ) from ollama_err

    api_keys = get_api_keys()

    if not api_keys:
        raise ValueError("No hay API keys de Gemini configuradas.")

    last_error = None
    for model_name in GEMINI_MODELS:
        for api_key in api_keys:
            try:
                from langchain_google_genai import ChatGoogleGenerativeAI
                llm = ChatGoogleGenerativeAI(
                    model=model_name,
                    google_api_key=api_key,
                    temperature=temperature,
                    request_timeout=LLM_REQUEST_TIMEOUT,
                    max_retries=0,
                )
                t0 = time.perf_counter()
                response = llm.invoke(prompt)
                latency_ms = int((time.perf_counter() - t0) * 1000)
                logger.info(f"[LLM] {context_label} | model={model_name} | OK in {latency_ms}ms")
                raw_content = response.content
                if isinstance(raw_content, list):
                    text_parts = []
                    for part in raw_content:
                        if isinstance(part, dict):
                            text_parts.append(part.get('text', ''))
                        elif hasattr(part, 'text'):
                            text_parts.append(part.text)
                        else:
                            text_parts.append(str(part))
                    return "".join(text_parts).strip()
                return str(raw_content).strip()
            except Exception as e:
                last_error = e
                err_str = str(e)
                logger.warning(f"[LLM] {context_label} | model={model_name} falló ({err_str[:120]}), probando siguiente...")
                continue

    total_ms = int((time.perf_counter() - t_start) * 1000)
    logger.error(f"[LLM] {context_label} | ALL_FAILED | total_elapsed={total_ms}ms | last_error={last_error}")
    raise RuntimeError(f"Modelos de IA saturados o con cuota temporalmente excedida: {last_error}")


def call_llm_json(
    prompt: str,
    context_label: str = "AI",
    schema_hint: str = "",
    tenant_id: Optional[int] = None,
) -> Any:
    """
    Llama al LLM y valida que la respuesta sea JSON válido.
    Reintenta con un prompt de corrección si el JSON es inválido.
    """
    raw = call_llm(prompt, context_label, tenant_id=tenant_id)
    parsed = _try_parse_json(raw)
    if parsed is not None:
        return parsed

    # Retry con prompt de corrección
    from ..prompts.etl_prompts import ETL_JSON_CORRECTION
    correction_prompt = ETL_JSON_CORRECTION.format(
        invalid_response=raw[:2000],
        error_message="JSON inválido o con formato incorrecto",
        required_schema=schema_hint or "{}",
    )
    raw2 = call_llm(correction_prompt, f"{context_label}_correction", tenant_id=tenant_id)
    parsed2 = _try_parse_json(raw2)
    if parsed2 is not None:
        return parsed2

    raise ValueError(f"{context_label}: No se pudo obtener JSON válido del LLM. Raw: {raw[:500]}")


def _try_parse_json(text: str) -> Optional[Any]:
    """Intenta parsear JSON del texto, limpiando markdown si hay."""
    # Remover bloques de código markdown
    text = re.sub(r"```(?:json)?\s*", "", text).strip()
    text = re.sub(r"```\s*$", "", text).strip()
    # Extraer primer bloque JSON
    match = re.search(r"\{[\s\S]*\}", text)
    if match:
        try:
            return json.loads(match.group())
        except json.JSONDecodeError:
            pass
    try:
        return json.loads(text)
    except (json.JSONDecodeError, ValueError):
        return None
