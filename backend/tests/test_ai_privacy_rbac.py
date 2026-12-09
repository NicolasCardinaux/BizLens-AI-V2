"""
tests/test_ai_privacy_rbac.py — BizLens AI
Verifica:
  1. Privacidad estricta en modo local (use_local_model = 1):
     - Filtrado estricto de IAConfig por tenant_id (sin .first() global).
     - Bloqueo total de fallback a Google Gemini Cloud cuando Ollama falla.
     - Uso exclusivo de OllamaEmbeddings (sin GoogleGenerativeAIEmbeddings) en modo local.
  2. RBAC en el asistente IA (Chat / SQL Agent / RAG):
     - El rol 'operario' queda bloqueado de consultar fact_finanzas, staging_finanzas,
       costos, márgenes o documentos financieros en RAG y herramientas analíticas.
     - El rol 'gerente' conserva acceso completo.
  3. Formato numérico argentino y anglosajón en _safe_float.
"""
import asyncio
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import pytest

from app.agent import get_bizlens_agent, get_llm_for_tenant, process_chat_message
from app.ai.sql_agent_wrapper import get_allowed_tables_for_role
from app.etl.extractor import _safe_float, infer_locale
from app.etl.llm import call_etl_llm
from app.models import IAConfig, Tenant
from app.services.ai_service import (
    LocalModelUnavailableError,
    call_llm,
    get_embeddings_for_tenant,
    get_tenant_ia_config,
)


class TestLocalPrivacyEnforcement:
    """Garantiza cero fugas cross-tenant y cero llamadas a Cloud cuando use_local_model == 1."""

    def test_ia_config_strictly_filtered_by_tenant(self, db):
        """get_tenant_ia_config no debe retornar configuración de otro tenant."""
        t1 = db.query(Tenant).filter(Tenant.id == 1).first()
        if not t1:
            t1 = Tenant(id=1, nombre="Tenant A", slug="tenant-a", plan="business", ia_engine="local", activo=True)
            db.add(t1)
        t2 = db.query(Tenant).filter(Tenant.id == 2).first()
        if not t2:
            t2 = Tenant(id=2, nombre="Tenant B", slug="tenant-b", plan="business", ia_engine="cloud", activo=True)
            db.add(t2)
        db.commit()

        cfg1 = IAConfig(
            tenant_id=1,
            use_local_model=1,
            ollama_url="http://localhost:11434",
            ollama_model="llama3.1:latest",
        )
        db.add(cfg1)
        db.commit()

        assert get_tenant_ia_config(db, tenant_id=1).use_local_model == 1
        assert get_tenant_ia_config(db, tenant_id=2) is None
        assert get_tenant_ia_config(db, tenant_id=None) is None

    def test_get_llm_for_tenant_local_blocks_cloud_fallback(self):
        """Si use_local_model == 1 y ChatOllama falla, debe lanzar LocalModelUnavailableError."""
        cfg = SimpleNamespace(
            use_local_model=1,
            ollama_url="http://127.0.0.1:19999",
            ollama_model="llama3.1:latest",
            modelo_activo="gemini-2.5-flash",
            temperatura=0.1,
            api_key_encrypted=None,
        )
        with patch("langchain_ollama.ChatOllama", side_effect=ConnectionError("Ollama down")), \
             patch("app.agent.ChatGoogleGenerativeAI") as mock_gemini:
            with pytest.raises(LocalModelUnavailableError):
                get_llm_for_tenant(cfg, fallback_api_key="AIzaFakeKey123")
            mock_gemini.assert_not_called()

    def test_call_llm_local_blocks_gemini_fallback(self):
        """call_llm con use_local_model == 1 jamás cae a Gemini cuando Ollama falla."""
        cfg = SimpleNamespace(
            use_local_model=1,
            ollama_url="http://127.0.0.1:19999",
            ollama_model="llama3.1:latest",
            temperatura=0.0,
        )
        with patch("app.services.ai_service.get_tenant_ia_config", return_value=cfg), \
             patch("langchain_ollama.ChatOllama") as mock_ollama, \
             patch("langchain_google_genai.ChatGoogleGenerativeAI") as mock_gemini:
            mock_ollama.return_value.invoke.side_effect = ConnectionError("Connection refused")
            with pytest.raises(LocalModelUnavailableError):
                call_llm("Analizar lote", context_label="TestLocal", tenant_id=1)
            mock_gemini.assert_not_called()

    def test_call_etl_llm_local_blocks_gemini_fallback(self):
        """call_etl_llm con use_local_model == 1 jamás cae a Gemini cuando Ollama falla."""
        cfg = SimpleNamespace(
            use_local_model=1,
            ollama_url="http://127.0.0.1:19999",
            ollama_model="llama3.1:latest",
            temperatura=0.0,
        )
        with patch("app.etl.llm.get_tenant_ia_config", return_value=cfg), \
             patch("langchain_ollama.ChatOllama") as mock_ollama, \
             patch("app.etl.llm._build_gemini_llm") as mock_gemini:
            mock_ollama.return_value.ainvoke.side_effect = ConnectionError("Ollama unreachable")
            with pytest.raises(LocalModelUnavailableError):
                asyncio.run(call_etl_llm("Detectar columnas", context_label="TestETL", tenant_id=1))
            mock_gemini.assert_not_called()

    def test_process_chat_message_local_returns_controlled_error_without_cloud(self, db):
        """process_chat_message con modo local caído retorna mensaje controlado sin tocar Gemini."""
        cfg = SimpleNamespace(
            use_local_model=1,
            ollama_url="http://127.0.0.1:19999",
            ollama_model="llama3.1:latest",
            modelo_activo="gemini-2.5-flash",
            temperatura=0.1,
            system_prompt=None,
            custom_instructions=None,
        )
        with patch("app.agent.get_tenant_ia_config", return_value=cfg), \
             patch("app.services.ai_service.get_tenant_ia_config", return_value=cfg), \
             patch("app.agent.get_embeddings_for_tenant", return_value=(None, "bizlens_docs_local")), \
             patch("langchain_ollama.ChatOllama._generate", side_effect=ConnectionError("Ollama down")), \
             patch("app.agent.ChatGoogleGenerativeAI") as mock_gemini:
            resp = process_chat_message(
                "¿Cuál fue la producción de marzo 2025?",
                [],
                db,
                user_role="gerente",
                tenant_id=1,
            )
            assert "Ollama" in resp
            assert "privacidad" in resp.lower()
            mock_gemini.assert_not_called()

    def test_embeddings_local_uses_ollama_and_never_google(self):
        """En modo local se instancia OllamaEmbeddings con colección bizlens_docs_local."""
        cfg = SimpleNamespace(use_local_model=1, ollama_url="http://localhost:11434")
        mock_ollama_emb = MagicMock()
        with patch("langchain_ollama.OllamaEmbeddings", return_value=mock_ollama_emb) as cls_ollama, \
             patch("langchain_google_genai.GoogleGenerativeAIEmbeddings") as cls_google:
            emb, collection = get_embeddings_for_tenant(ia_config=cfg, api_key="AIzaFakeKey123")
            assert emb is mock_ollama_emb
            assert collection == "bizlens_docs_local"
            cls_ollama.assert_called_once()
            cls_google.assert_not_called()


class TestAIRoleBasedAccessControl:
    """Verifica el bloqueo RBAC del rol operario en SQL Agent, RAG, tools y /api/chat."""

    def test_sql_whitelist_blocks_finance_tables_for_operario(self):
        op_tables = get_allowed_tables_for_role("operario")
        assert "fact_finanzas" not in op_tables
        assert "staging_finanzas" not in op_tables
        assert "fact_produccion" in op_tables

        mgr_tables = get_allowed_tables_for_role("gerente")
        assert "fact_finanzas" in mgr_tables
        assert "staging_finanzas" not in mgr_tables
        assert "staging_operaciones" not in mgr_tables
        assert "staging_otros" not in mgr_tables

    def test_process_chat_blocks_operario_financial_queries(self, db):
        resp = process_chat_message(
            "Consultá fact_finanzas y decime el margen de rentabilidad de marzo 2025",
            [],
            db,
            user_role="operario",
            tenant_id=1,
        )
        assert "RBAC" in resp or "Operario" in resp
        assert "no puede acceder a información financiera" in resp.lower()

    def test_chat_endpoint_blocks_operario_financial_query(self, client, operario_headers):
        resp = client.post(
            "/api/chat",
            json={"message": "¿Cuáles fueron los costos e ingresos en fact_finanzas?", "save_session": False},
            headers=operario_headers,
        )
        assert resp.status_code == 200
        body = resp.json()["response"]
        assert "Operario" in body
        assert "no puede acceder a información financiera" in body.lower()

    def test_agent_tools_and_rag_filter_financial_content_for_operario(self, db):
        fake_llm = MagicMock()
        fake_docs = [
            SimpleNamespace(
                page_content="Dato Financiero: En la fecha 2025-03-01, ingresos de 50000 ARS.",
                metadata={"fuente": "Lote_Aprobado_ID_1", "tipo": "finanzas"},
            ),
            SimpleNamespace(
                page_content="Dato Operativo: En la fecha 2025-03-01, 1000 unidades OK.",
                metadata={"fuente": "Lote_Aprobado_ID_2", "tipo": "operaciones"},
            ),
        ]
        mock_vs = MagicMock()
        mock_vs.similarity_search.return_value = fake_docs

        captured = {}

        def _fake_create_sql_agent(llm, toolkit, db, extra_tools, **kwargs):
            captured["tools"] = {t.name: t for t in extra_tools}
            captured["prefix"] = kwargs.get("prefix", "")
            return MagicMock()

        with patch("app.agent.get_llm_for_tenant", return_value=fake_llm), \
             patch("app.agent.get_embeddings_for_tenant", return_value=(MagicMock(), "bizlens_docs")), \
             patch("langchain_community.vectorstores.PGVector", return_value=mock_vs), \
             patch("app.agent.create_sql_agent", side_effect=_fake_create_sql_agent):
            get_bizlens_agent(db, user_role="operario", tenant_id=1)

        assert "calcular_escenario_costos" not in captured["tools"]
        assert "Margen de Rentabilidad Objetivo" not in captured["prefix"]
        rag_output = captured["tools"]["buscador_semantico_documentos"].func("producción")
        assert "Dato Financiero:" not in rag_output
        assert "Dato Operativo:" in rag_output

    def test_sql_whitelist_and_rag_block_finance_for_analista_it(self, db):
        it_tables = get_allowed_tables_for_role("analista_it")
        assert "fact_finanzas" not in it_tables
        assert "staging_finanzas" not in it_tables
        assert "fact_produccion" in it_tables

        resp = process_chat_message(
            "Decime el margen bruto e ingresos de fact_finanzas",
            [],
            db,
            user_role="analista_it",
            tenant_id=1,
        )
        assert "RBAC" in resp or "Analista IT" in resp
        assert "no puede acceder a información financiera" in resp.lower()

        fake_docs = [
            SimpleNamespace(
                page_content="Dato Financiero: margen bruto 48.3%",
                metadata={"fuente": "Lote_Fin_1", "tipo": "finanzas"},
            ),
            SimpleNamespace(
                page_content="Dato Operativo: 70613 unidades OK",
                metadata={"fuente": "Lote_Prod_1", "tipo": "operaciones"},
            ),
        ]
        mock_vs = MagicMock()
        mock_vs.similarity_search.return_value = fake_docs
        captured = {}

        def _fake_create_sql_agent(llm, toolkit, db, extra_tools, **kwargs):
            captured["tools"] = {t.name: t for t in extra_tools}
            return MagicMock()

        with patch("app.agent.get_llm_for_tenant", return_value=MagicMock()), \
             patch("app.agent.get_embeddings_for_tenant", return_value=(MagicMock(), "bizlens_docs")), \
             patch("langchain_community.vectorstores.PGVector", return_value=mock_vs), \
             patch("app.agent.create_sql_agent", side_effect=_fake_create_sql_agent):
            get_bizlens_agent(db, user_role="analista_it", tenant_id=1)

        assert "calcular_escenario_costos" not in captured["tools"]
        rag_out = captured["tools"]["buscador_semantico_documentos"].func("producción")
        assert "Dato Financiero:" not in rag_out
        assert "Dato Operativo:" in rag_out


class TestSafeFloatArgentineFormat:
    """Tests unitarios dedicados para formato numérico argentino y estándar."""

    @pytest.mark.parametrize("raw,expected", [
        ("1.250,50", 1250.5),
        ("$ 12.345,67", 12345.67),
        ("1250.50", 1250.5),
        ("$1,234.56", 1234.56),
        ("1.234.567,89", 1234567.89),
        ("-2.500,75", -2500.75),
        ("ARS 9.876,54", 9876.54),
        (None, None),
        ("", None),
        ("-", None),
        ("100 kg", None),
    ])
    def test_safe_float_formats(self, raw, expected):
        result = _safe_float(raw)
        if expected is None:
            assert result is None
        else:
            assert result == pytest.approx(expected, rel=1e-4)

    def test_safe_float_with_column_locale_inference(self):
        ar_col = ["1.250,50", "0,125", "1.250", "$ 12.345,67"]
        assert infer_locale(ar_col) == "ar"
        assert _safe_float("0,125", locale="ar") == pytest.approx(0.125, rel=1e-6)
        assert _safe_float("1.250", locale="ar") == pytest.approx(1250.0, rel=1e-6)

        us_col = ["1,250.50", "0.125", "1,250"]
        assert infer_locale(us_col) == "us"
        assert _safe_float("0.125", locale="us") == pytest.approx(0.125, rel=1e-6)
        assert _safe_float("1,250", locale="us") == pytest.approx(1250.0, rel=1e-6)
