"""
app/etl/llm.py — BizLens AI ETL Package

Capa de acceso al LLM para el pipeline ETL (async).

Funciones públicas:
    call_etl_llm(prompt_text, context_label) -> str
    clean_json_from_response(text) -> str

Diseño:
- Lee la configuración de IAConfig de la DB en cada llamada.
- Si use_local_model=1, intenta Ollama primero.
- Cascada Gemini: gemini-2.5-flash → gemini-2.0-flash → gemini-2.0-flash-lite.
- Backoff exponencial en errores 429/503/quota.
- Toda la lógica de retries está aquí; el resto del ETL solo llama call_etl_llm().
"""
import asyncio
import logging
import os
import re
from typing import List, Optional

from langchain_google_genai import ChatGoogleGenerativeAI

from ..services.ai_service import LocalModelUnavailableError, get_tenant_ia_config
from .constants import GEMINI_MODELS

logger = logging.getLogger(__name__)


# ──────────────────────────────────────────────────────────────────────────────
# Helpers
# ──────────────────────────────────────────────────────────────────────────────

def _get_api_keys() -> List[str]:
    """Retorna las API keys de Gemini disponibles en el entorno."""
    keys = [os.getenv("GEMINI_API_KEY"), os.getenv("GEMINI_API_KEY2")]
    return [k for k in keys if k and k not in ("pega_tu_clave_aqui", "your_key_here", "")]


def _build_gemini_llm(model_name: str, api_key: str) -> ChatGoogleGenerativeAI:
    """Factory que instancia un LLM de LangChain para el modelo y clave dados."""
    return ChatGoogleGenerativeAI(
        model=model_name,
        google_api_key=api_key,
        temperature=0.0,
        max_retries=0,
        timeout=120.0,
    )


def clean_json_from_response(text: str) -> str:
    """
    Limpia markdown y extrae JSON puro de una respuesta de IA.
    Maneja bloques ```json ... ``` y residuos de formato.
    """
    json_match = re.search(r"```(?:json)?\s*\n?(.*?)\n?```", text, re.DOTALL)
    if json_match:
        return json_match.group(1).strip()
    text = text.strip()
    if text.startswith("```json"):
        text = text[7:]
    if text.startswith("```"):
        text = text[3:]
    if text.endswith("```"):
        text = text[:-3]
    return text.strip()


# ──────────────────────────────────────────────────────────────────────────────
# Llamada principal al LLM (async con cascada de modelos)
# ──────────────────────────────────────────────────────────────────────────────

async def call_etl_llm(
    prompt_text: str,
    context_label: str = "AI",
    tenant_id: Optional[int] = None,
) -> str:
    """
    Llama al LLM respetando estrictamente la política de privacidad del tenant:
    1. Lee IAConfig filtrando por tenant_id (o contexto del request actual).
    2. Si use_local_model == 1, usa exclusivamente Ollama local.
       Si Ollama falla, lanza LocalModelUnavailableError sin caer a Gemini Cloud,
       para que el ETL active el detector heurístico determinista sin fuga de datos.
    3. Si modo cloud, ejecuta cascada Gemini con backoff exponencial.
    """
    # 1. Leer configuración híbrida filtrada por tenant_id
    ia_config = None
    try:
        from ..database import SessionLocal
        db = SessionLocal()
        try:
            ia_config = get_tenant_ia_config(db, tenant_id=tenant_id)
        finally:
            db.close()
    except Exception as exc:
        logger.warning("[%s] Error leyendo IAConfig del tenant: %s", context_label, exc)

    # 2. Modo local estricto (Ollama): prohibido caer a Gemini Cloud
    if ia_config and getattr(ia_config, "use_local_model", 0) == 1:
        ollama_url   = getattr(ia_config, "ollama_url",   None) or "http://host.docker.internal:11434"
        ollama_model = getattr(ia_config, "ollama_model", None) or "llama3.1:latest"
        temperatura  = float(ia_config.temperatura) if getattr(ia_config, "temperatura", None) is not None else 0.0
        try:
            from langchain_ollama import ChatOllama
            llm = ChatOllama(
                model=ollama_model,
                base_url=ollama_url,
                temperature=temperatura,
                num_ctx=8192,
            )
            logger.info("[%s] Ejecutando motor LOCAL estricto (%s @ %s)...", context_label, ollama_model, ollama_url)
            response = await llm.ainvoke(prompt_text)
            raw = response.content
            if isinstance(raw, list):
                return "".join(
                    block.get("text", "") if isinstance(block, dict) else str(block)
                    for block in raw
                ).strip()
            return str(raw).strip()
        except Exception as exc:
            logger.error(
                "[%s] Motor LOCAL (%s @ %s) no responde (%s). Fallback a Gemini Cloud BLOQUEADO.",
                context_label, ollama_model, ollama_url, exc,
            )
            raise LocalModelUnavailableError(
                f"[{context_label}] Ollama local ({ollama_model}) no responde. "
                "Fallback a nube bloqueado por privacidad estricta."
            ) from exc

    api_keys = _get_api_keys()

    # 3. Cascada Gemini cloud
    if not api_keys:
        raise RuntimeError(f"[{context_label}] No hay API keys de Gemini configuradas.")

    last_error = None
    for api_key in api_keys:
        for model_name in GEMINI_MODELS:
            for attempt in range(3):
                try:
                    llm = _build_gemini_llm(model_name, api_key)
                    response = await llm.ainvoke(prompt_text)
                    raw = response.content
                    if isinstance(raw, list):
                        return "".join(
                            block.get("text", "") if isinstance(block, dict) else str(block)
                            for block in raw
                        ).strip()
                    return str(raw).strip()

                except Exception as exc:
                    last_error = exc
                    err_str = str(exc)
                    if any(k in err_str for k in ("429", "503", "Quota", "exhausted", "overloaded")):
                        wait = 5 * (2 ** attempt)
                        logger.warning(
                            "[%s] [%s] API saturada. Esperando %ds...",
                            context_label, model_name, wait,
                        )
                        await asyncio.sleep(wait)
                    else:
                        logger.error("[%s] [%s] Error: %s", context_label, model_name, err_str[:300])
                        break  # Error no recuperable → siguiente modelo

    raise RuntimeError(
        f"[{context_label}] Todos los modelos Gemini fallaron. Último error: {last_error}"
    )
