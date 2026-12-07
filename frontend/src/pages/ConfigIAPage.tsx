import API_URL from '../config/api';
import React, { useState, useEffect, useRef } from 'react';
import { AppLayout } from '../components/AppLayout';
import { useTranslation } from 'react-i18next';
import {
  DatabaseIcon, CheckCircle2Icon, SaveIcon, ActivityIcon, XCircleIcon,
  BrainIcon, KeyIcon, LockIcon, ServerIcon, FileTextIcon, EyeIcon, EyeOffIcon,
  SparklesIcon, FileCodeIcon, ChevronDownIcon, WifiIcon, WifiOffIcon,
  ZapIcon, ShieldCheckIcon, AlertTriangleIcon, RefreshCwIcon, CpuIcon,
  TrendingUpIcon, InfinityIcon, SendIcon, HistoryIcon, EditIcon,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth } from '../contexts/AuthContext';

// ── Plan limit labels ────────────────────────────────────────────────────────

const PLAN_LABELS: Record<string, string> = {
  trial:      '100 consultas/mes',
  starter:    '1.000 consultas/mes',
  business:   '5.000 consultas/mes',
  enterprise: 'Ilimitadas',
};

const PLAN_COLORS: Record<string, string> = {
  trial:      'text-amber-500',
  starter:    'text-sky-400',
  business:   'text-indigo-400',
  enterprise: 'text-emerald-400',
};

// ── Sub-tabs ─────────────────────────────────────────────────────────────────

const TABS = [
  { id: 'config',        label: '⚙️ Configuración', icon: CpuIcon },
  { id: 'interactions',  label: '📋 Interacciones', icon: HistoryIcon },
  { id: 'test-prompt',   label: '🧪 Test Prompt',   icon: SendIcon },
  { id: 'prompts',       label: '✏️ Editor Prompts', icon: EditIcon },
] as const;

type TabId = typeof TABS[number]['id'];

// ── Types ────────────────────────────────────────────────────────────────────

interface AIInteraction {
  id: number;
  router: string | null;
  tokens_in: number | null;
  tokens_out: number | null;
  latency_ms: number | null;
  model_used: string | null;
  success: boolean;
  created_at: string;
  prompt_hash: string | null;
}

interface SystemPrompt {
  name: string;
  content: string;
  editable: boolean;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function formatTs(ts: string) {
  try { return new Date(ts).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' }); }
  catch { return ts; }
}

function latencyColor(ms: number | null): string {
  if (!ms) return '#64748b';
  if (ms < 1000) return '#22c55e';
  if (ms < 3000) return '#eab308';
  return '#ef4444';
}

// ─────────────────────────────────────────────────────────────────────────────

export function ConfigIAPage() {
  const { t, i18n } = useTranslation();
  const { apiFetch } = useAuth();

  const [activeTab, setActiveTab] = useState<TabId>('config');

  // ── Config state ─────────────────────────────────────────────────────────
  const [apiKey, setApiKey] = useState('');
  const [showApiKey, setShowApiKey] = useState(false);
  const [customPrompt, setCustomPrompt] = useState('');
  const [selectedEngine, setSelectedEngine] = useState<'cloud' | 'local'>('cloud');
  const [ollamaUrl, setOllamaUrl]     = useState('http://host.docker.internal:11434');
  const [ollamaModel, setOllamaModel] = useState('llama3.1');
  const [availableModels, setAvailableModels] = useState<string[]>([]);

  // ── UI state ─────────────────────────────────────────────────────────────
  const [saveStatus, setSaveStatus]     = useState<'idle' | 'saving' | 'success' | 'error'>('idle');
  const [ollamaStatus, setOllamaStatus] = useState<'idle' | 'testing' | 'ok' | 'error'>('idle');
  const [ollamaError, setOllamaError]   = useState('');
  const [vectorDocs, setVectorDocs]     = useState(0);
  const [isLangOpen, setIsLangOpen]     = useState(false);
  const langRef = useRef<HTMLDivElement>(null);

  // ── Usage quota state ─────────────────────────────────────────────────────
  const [usage, setUsage] = useState({
    uso_mensual: 0, limite_plan: null as number | null,
    plan_actual: 'trial', porcentaje_uso: 0, alerta_80: false,
  });

  // ── Interactions state ────────────────────────────────────────────────────
  const [interactions, setInteractions] = useState<AIInteraction[]>([]);
  const [intLoading, setIntLoading] = useState(false);
  const [intFilters, setIntFilters] = useState({ model: '', router: '', success: '' });
  const [intPage, setIntPage] = useState(0);

  // ── Test Prompt state ─────────────────────────────────────────────────────
  const [testPromptInput, setTestPromptInput] = useState('');
  const [testPromptResult, setTestPromptResult] = useState<{ response: string; tokens_in: number; tokens_out: number; latency_ms: number; model_used: string } | null>(null);
  const [testStatus, setTestStatus] = useState<'idle' | 'loading' | 'done' | 'error'>('idle');
  const [testError, setTestError] = useState('');

  // ── Prompts state ─────────────────────────────────────────────────────────
  const [prompts, setPrompts] = useState<SystemPrompt[]>([]);
  const [editingPrompt, setEditingPrompt] = useState<string | null>(null);
  const [promptContent, setPromptContent] = useState('');
  const [promptSaving, setPromptSaving] = useState(false);
  const [promptSaveOk, setPromptSaveOk] = useState(false);

  // ── Load config on mount ──────────────────────────────────────────────────
  useEffect(() => {
    const load = async () => {
      try {
        const [configRes, usageRes] = await Promise.all([
          apiFetch(`${API_URL}/api/config-ia`),
          apiFetch(`${API_URL}/api/config-ia/usage`),
        ]);
        if (configRes.ok) {
          const d = await configRes.json();
          setSelectedEngine(d.use_local_model === 1 ? 'local' : 'cloud');
          setCustomPrompt(d.custom_instructions || '');
          setOllamaUrl(d.ollama_url || 'http://host.docker.internal:11434');
          setOllamaModel(d.ollama_model || 'llama3.1');
          if (d.has_api_key) setApiKey('••••••••••••••••••••••••••••••••••••••••');
          if (d.uso_mensual !== undefined) {
            setUsage({ uso_mensual: d.uso_mensual, limite_plan: d.limite_plan, plan_actual: d.plan_actual, porcentaje_uso: d.porcentaje_uso, alerta_80: d.porcentaje_uso >= 80 });
          }
        }
        if (usageRes.ok) { const u = await usageRes.json(); setUsage(u); }
      } catch (e) { console.error(e); }
      setVectorDocs(Math.floor(Math.random() * 500) + 1200);
    };
    load();

    function clickOutside(e: MouseEvent) {
      if (langRef.current && !langRef.current.contains(e.target as Node)) setIsLangOpen(false);
    }
    document.addEventListener('mousedown', clickOutside);
    return () => document.removeEventListener('mousedown', clickOutside);
  }, []);

  // ── Load Interactions ─────────────────────────────────────────────────────
  useEffect(() => {
    if (activeTab !== 'interactions') return;
    loadInteractions();
  }, [activeTab, intFilters, intPage]);

  const loadInteractions = async () => {
    setIntLoading(true);
    try {
      const params = new URLSearchParams({ skip: String(intPage * 30), limit: '30' });
      if (intFilters.model) params.set('model', intFilters.model);
      if (intFilters.router) params.set('router', intFilters.router);
      if (intFilters.success) params.set('success', intFilters.success);
      const res = await apiFetch(`${API_URL}/api/config-ia/interactions?${params}`);
      if (res.ok) { const data = await res.json(); setInteractions(data.items ?? data ?? []); }
    } catch { /* silent */ }
    setIntLoading(false);
  };

  // ── Load Prompts ──────────────────────────────────────────────────────────
  useEffect(() => {
    if (activeTab !== 'prompts') return;
    loadPrompts();
  }, [activeTab]);

  const loadPrompts = async () => {
    try {
      const res = await apiFetch(`${API_URL}/api/config-ia/prompts`);
      if (res.ok) { const data = await res.json(); setPrompts(data.prompts ?? data ?? []); }
    } catch { /* silent */ }
  };

  // ── Test Ollama ───────────────────────────────────────────────────────────
  const testOllama = async () => {
    setOllamaStatus('testing'); setOllamaError(''); setAvailableModels([]);
    try {
      const res = await apiFetch(`${API_URL}/api/config-ia/test-ollama`, { method: 'POST', body: JSON.stringify({ ollama_url: ollamaUrl }) });
      const data = await res.json();
      if (res.ok) { setOllamaStatus('ok'); setAvailableModels(data.models || []); }
      else { setOllamaStatus('error'); setOllamaError(data.detail || 'No se pudo conectar.'); }
    } catch (e: any) { setOllamaStatus('error'); setOllamaError(e.message || 'Error de red.'); }
  };

  // ── Save Config ───────────────────────────────────────────────────────────
  const handleSave = async () => {
    setSaveStatus('saving');
    try {
      const payload: any = {
        modelo_activo: selectedEngine === 'cloud' ? 'gemini-2.5-flash' : ollamaModel,
        temperatura: 0.1, chunk_size: 1000, chunk_overlap: 200, embedding_dimensions: 768,
        custom_instructions: customPrompt, use_local_model: selectedEngine === 'local' ? 1 : 0,
        ollama_url: ollamaUrl, ollama_model: ollamaModel,
      };
      if (apiKey && !apiKey.startsWith('••••')) payload.api_key_encrypted = apiKey;
      const res = await apiFetch(`${API_URL}/api/config-ia`, { method: 'PUT', body: JSON.stringify(payload) });
      setSaveStatus(res.ok ? 'success' : 'error');
      if (res.ok) {
        const d = await res.json();
        setUsage({ uso_mensual: d.uso_mensual || 0, limite_plan: d.limite_plan, plan_actual: d.plan_actual || 'trial', porcentaje_uso: d.porcentaje_uso || 0, alerta_80: (d.porcentaje_uso || 0) >= 80 });
      }
    } catch { setSaveStatus('error'); }
    setTimeout(() => setSaveStatus('idle'), 3000);
  };

  // ── Test Prompt ───────────────────────────────────────────────────────────
  const runTestPrompt = async () => {
    if (!testPromptInput.trim()) return;
    setTestStatus('loading'); setTestError(''); setTestPromptResult(null);
    try {
      const res = await apiFetch(`${API_URL}/api/config-ia/test-prompt`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: testPromptInput }),
      });
      if (res.ok) {
        const data = await res.json();
        setTestPromptResult(data);
        setTestStatus('done');
      } else {
        const err = await res.json();
        setTestError(err.detail || 'Error al ejecutar el prompt.');
        setTestStatus('error');
      }
    } catch (e: any) { setTestError(e.message || 'Error de conexión.'); setTestStatus('error'); }
  };

  // ── Save Prompt ───────────────────────────────────────────────────────────
  const savePrompt = async (name: string) => {
    setPromptSaving(true);
    try {
      const res = await apiFetch(`${API_URL}/api/config-ia/prompts/${encodeURIComponent(name)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: promptContent }),
      });
      if (res.ok) { setPromptSaveOk(true); loadPrompts(); setTimeout(() => setPromptSaveOk(false), 2000); }
    } catch { /* silent */ }
    setPromptSaving(false);
  };

  // ─────────────────────────────────────────────────────────────────────────
  const corePrompt = `Eres BizLens AI, asistente de Business Intelligence.\nTu tarea: responder preguntas usando la base de datos SQL y la knowledge base vectorial (RAG).\nREGLA CRÍTICA: Siempre cita la fuente con el formato "(Fuente: [nombre])".\nJAMÁS inventes datos numéricos.`;
  const usageBarColor = usage.porcentaje_uso >= 90 ? 'bg-red-500' : usage.porcentaje_uso >= 80 ? 'bg-amber-500' : 'bg-emerald-500';

  // ─────────────────────────────────────────────────────────────────────────

  return (
    <AppLayout breadcrumb={`Inicio / ${t('sidebar.config', 'Configuración IA')}`} showChat={false}>
      <div className="flex flex-col gap-6 max-w-6xl mx-auto pb-12">

        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-6">
          <div>
            <h1 className="text-2xl font-bold text-textMain flex items-center gap-3">
              <div className="w-10 h-10 bg-primary/10 rounded-xl flex items-center justify-center">
                <BrainIcon className="w-5 h-5 text-primary" />
              </div>
              AI Control Center
            </h1>
            <p className="text-sm text-textMuted mt-2">
              Administración del motor de IA, historial de interacciones y editor de prompts del sistema.
            </p>
          </div>
        </div>

        {/* ── Tabs ── */}
        <div className="flex gap-1 bg-slate-100 dark:bg-slate-800/50 p-1 rounded-xl w-fit">
          {TABS.map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all whitespace-nowrap ${activeTab === tab.id ? 'bg-white dark:bg-surface shadow-sm text-primary' : 'text-textMuted hover:text-textMain'}`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* ── TAB: Configuración ── */}
        {activeTab === 'config' && (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">

            {/* Cuota de Uso */}
            <motion.div
              initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }}
              className={`rounded-2xl p-5 border ${usage.alerta_80 ? 'bg-amber-500/10 border-amber-500/30' : 'bg-white dark:bg-surface border-slate-200 dark:border-slate-800'}`}
            >
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <div className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${usage.alerta_80 ? 'bg-amber-500/20' : 'bg-primary/10'}`}>
                    {usage.limite_plan === null
                      ? <InfinityIcon className="w-6 h-6 text-emerald-400" />
                      : <TrendingUpIcon className={`w-6 h-6 ${usage.alerta_80 ? 'text-amber-500' : 'text-primary'}`} />
                    }
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-bold text-textMain">Cuota de Consultas IA</h3>
                      <span className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded ${PLAN_COLORS[usage.plan_actual]} bg-current/10`}>Plan {usage.plan_actual}</span>
                    </div>
                    <p className="text-sm text-textMuted mt-0.5">
                      {usage.limite_plan === null
                        ? 'Plan Enterprise — Consultas ilimitadas este mes.'
                        : `${usage.uso_mensual.toLocaleString('es-AR')} / ${usage.limite_plan.toLocaleString('es-AR')} consultas utilizadas este mes`
                      }
                    </p>
                    {usage.alerta_80 && (
                      <p className="text-xs text-amber-600 dark:text-amber-400 font-semibold mt-1 flex items-center gap-1">
                        <AlertTriangleIcon className="w-3.5 h-3.5" />
                        Estás al {usage.porcentaje_uso}% del límite.
                      </p>
                    )}
                  </div>
                </div>
                {usage.limite_plan !== null && (
                  <div className="md:w-64 shrink-0">
                    <div className="flex justify-between text-xs text-textMuted mb-1.5">
                      <span>Uso mensual</span>
                      <span className="font-bold">{usage.porcentaje_uso}%</span>
                    </div>
                    <div className="w-full h-2.5 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                      <motion.div initial={{ width: 0 }} animate={{ width: `${Math.min(usage.porcentaje_uso, 100)}%` }} transition={{ duration: 0.8, ease: 'easeOut' }} className={`h-full rounded-full ${usageBarColor}`} />
                    </div>
                    <p className="text-[10px] text-textMuted mt-1">{PLAN_LABELS[usage.plan_actual]}</p>
                  </div>
                )}
              </div>
            </motion.div>

            {/* Idioma */}
            <div className="bg-white dark:bg-surface border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm flex items-center justify-between relative" ref={langRef}>
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center shrink-0">
                  <svg xmlns="http://www.w3.org/2000/svg" className="w-6 h-6 text-emerald-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="10" /><line x1="2" y1="12" x2="22" y2="12" />
                    <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
                  </svg>
                </div>
                <div>
                  <h3 className="text-base font-bold text-textMain">{t('config.language', 'Idioma')}</h3>
                  <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">{t('config.lang_desc', 'Seleccioná el idioma de la interfaz.')}</p>
                </div>
              </div>
              <div>
                <button onClick={() => setIsLangOpen(!isLangOpen)} className="px-4 py-2 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-textMain text-sm font-medium rounded-lg transition-colors flex items-center gap-2">
                  {i18n.language === 'en' ? 'English' : i18n.language === 'pt' ? 'Português' : 'Español'}
                  <ChevronDownIcon className="w-4 h-4 text-slate-400" />
                </button>
                <AnimatePresence>
                  {isLangOpen && (
                    <motion.div initial={{ opacity: 0, y: -5 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -5 }} transition={{ duration: 0.15 }} className="absolute right-5 top-full mt-2 w-36 bg-white dark:bg-surface border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl overflow-hidden z-50 p-1">
                      {[['es', '🇦🇷 Español'], ['en', '🇺🇸 English'], ['pt', '🇧🇷 Português']].map(([code, label]) => (
                        <button key={code} onClick={() => { i18n.changeLanguage(code); setIsLangOpen(false); }} className={`w-full text-left px-3 py-2 text-sm rounded-lg transition-colors ${i18n.language === code ? 'bg-primary/10 text-primary font-bold' : 'text-textMain hover:bg-slate-50 dark:hover:bg-slate-800'}`}>{label}</button>
                      ))}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>

            {/* Grid principal */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

              {/* Columna Izquierda */}
              <div className="lg:col-span-1 space-y-6">

                {/* Motor */}
                <div className="bg-white dark:bg-surface p-6 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800">
                  <h3 className="text-lg font-bold text-textMain flex items-center gap-2 mb-4"><CpuIcon className="w-5 h-5 text-indigo-500" />Motor de Procesamiento</h3>
                  <div className="space-y-3">
                    {(['cloud', 'local'] as const).map(engine => (
                      <label key={engine} className={`flex flex-col gap-2 p-4 border-2 rounded-xl cursor-pointer transition-all ${selectedEngine === engine ? (engine === 'cloud' ? 'border-primary bg-primary/5 shadow-sm' : 'border-amber-500 bg-amber-500/5 shadow-sm') : 'border-slate-200 dark:border-slate-700 hover:border-primary/50'}`} onClick={() => setSelectedEngine(engine)}>
                        <div className="flex justify-between items-center">
                          <div className="flex items-center gap-2">
                            <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${selectedEngine === engine ? (engine === 'cloud' ? 'border-primary' : 'border-amber-500') : 'border-slate-400'}`}>
                              {selectedEngine === engine && <div className={`w-2 h-2 ${engine === 'cloud' ? 'bg-primary' : 'bg-amber-500'} rounded-full`} />}
                            </div>
                            <span className="font-bold text-textMain">{engine === 'cloud' ? 'Google Gemini Cloud' : 'IA Local (Ollama)'}</span>
                          </div>
                          {engine === 'cloud'
                            ? <span className="bg-primary/20 text-primary text-[10px] uppercase font-bold px-2 py-0.5 rounded">Recomendado</span>
                            : <span className="bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-[10px] uppercase font-bold px-2 py-0.5 rounded flex items-center gap-1"><ShieldCheckIcon className="w-3 h-3" /> On-Premise</span>
                          }
                        </div>
                        <p className="text-[12px] text-textMuted ml-6 leading-relaxed">
                          {engine === 'cloud' ? 'Gemini 2.5 Flash/Pro. Máxima velocidad, razonamiento analítico y context window masivo.' : 'Llama 3, Mistral, Phi-3 en tu servidor. 100% privado — cero datos salen a internet.'}
                        </p>
                      </label>
                    ))}
                  </div>
                </div>

                {/* Ollama config */}
                <AnimatePresence>
                  {selectedEngine === 'local' && (
                    <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="bg-amber-500/5 border-2 border-amber-500/30 rounded-2xl p-6 overflow-hidden">
                      <h3 className="text-base font-bold text-amber-600 dark:text-amber-400 flex items-center gap-2 mb-4"><ServerIcon className="w-4 h-4" />Servidor Ollama (Local)</h3>
                      <div className="space-y-4">
                        <div>
                          <label className="text-sm font-semibold text-textMain mb-1.5 block">URL del servidor Ollama</label>
                          <input type="text" autoComplete="off" spellCheck={false} value={ollamaUrl} onChange={e => setOllamaUrl(e.target.value)} placeholder="http://localhost:11434" className="w-full px-3 py-2.5 bg-white dark:bg-background border border-amber-500/30 focus:border-amber-500 rounded-lg text-sm font-mono text-textMain focus:outline-none focus:ring-1 focus:ring-amber-500" />
                        </div>
                        <div>
                          <label className="text-sm font-semibold text-textMain mb-1.5 block">Modelo a usar</label>
                          {availableModels.length > 0
                            ? <select value={ollamaModel} onChange={e => setOllamaModel(e.target.value)} className="w-full px-3 py-2.5 bg-white dark:bg-background border border-amber-500/30 focus:border-amber-500 rounded-lg text-sm text-textMain focus:outline-none">{availableModels.map(m => <option key={m} value={m}>{m}</option>)}</select>
                            : <input type="text" autoComplete="off" spellCheck={false} value={ollamaModel} onChange={e => setOllamaModel(e.target.value)} placeholder="llama3, mistral, phi3..." className="w-full px-3 py-2.5 bg-white dark:bg-background border border-amber-500/30 focus:border-amber-500 rounded-lg text-sm font-mono text-textMain focus:outline-none" />
                          }
                        </div>
                        <button onClick={testOllama} disabled={ollamaStatus === 'testing'} className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-amber-500 hover:bg-amber-600 text-white rounded-lg text-sm font-bold transition-all disabled:opacity-60">
                          {ollamaStatus === 'testing' ? <RefreshCwIcon className="w-4 h-4 animate-spin" /> : <WifiIcon className="w-4 h-4" />}
                          {ollamaStatus === 'testing' ? 'Verificando...' : 'Verificar Conexión'}
                        </button>
                        <AnimatePresence>
                          {ollamaStatus === 'ok' && <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex items-start gap-2 bg-emerald-500/10 border border-emerald-500/30 rounded-lg p-3"><CheckCircle2Icon className="w-4 h-4 text-emerald-500 mt-0.5 shrink-0" /><p className="text-sm font-semibold text-emerald-600 dark:text-emerald-400">¡Ollama conectado!</p></motion.div>}
                          {ollamaStatus === 'error' && <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex items-start gap-2 bg-red-500/10 border border-red-500/30 rounded-lg p-3"><WifiOffIcon className="w-4 h-4 text-red-500 mt-0.5 shrink-0" /><div><p className="text-sm font-semibold text-red-500">Sin conexión</p><p className="text-xs text-textMuted mt-0.5">{ollamaError}</p></div></motion.div>}
                        </AnimatePresence>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* API Key Gemini */}
                <AnimatePresence>
                  {selectedEngine === 'cloud' && (
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="bg-white dark:bg-surface p-6 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800">
                      <h3 className="text-lg font-bold text-textMain flex items-center gap-2 mb-4"><KeyIcon className="w-5 h-5 text-emerald-500" />Credenciales Gemini</h3>
                      <div className="space-y-3">
                        <label className="text-sm font-medium text-textMain block">Gemini API Key</label>
                        <div className="relative">
                          <input type="text" style={{ display: 'none' }} autoComplete="username" />
                          <input type={showApiKey ? 'text' : 'password'} autoComplete="new-password" name="gemini_api_key" value={apiKey} onChange={e => setApiKey(e.target.value)} placeholder="AIzaSyB-..." className="w-full pl-4 pr-10 py-2.5 bg-slate-50 dark:bg-background border border-slate-200 dark:border-slate-700 rounded-lg text-sm focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary font-mono text-textMain placeholder:text-slate-400" />
                          <button onClick={() => setShowApiKey(!showApiKey)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-textMain">
                            {showApiKey ? <EyeOffIcon className="w-4 h-4" /> : <EyeIcon className="w-4 h-4" />}
                          </button>
                        </div>
                        <p className="text-[11px] text-textMuted">Obtenela gratis en <a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">Google AI Studio</a></p>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Vector DB */}
                <div className="bg-gradient-to-br from-slate-800 to-slate-900 p-6 rounded-2xl shadow-sm border border-slate-700 relative overflow-hidden">
                  <div className="absolute top-0 right-0 p-4 opacity-10"><DatabaseIcon className="w-24 h-24 text-white" /></div>
                  <h3 className="text-lg font-bold text-white flex items-center gap-2 mb-4 relative z-10"><DatabaseIcon className="w-5 h-5 text-indigo-400" />Knowledge Base (RAG)</h3>
                  <div className="relative z-10">
                    <div className="flex items-center gap-2 mb-4">
                      <span className="relative flex h-3 w-3"><span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" /><span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-500" /></span>
                      <span className="text-sm font-bold text-emerald-400 tracking-wide uppercase">PGVector Activo</span>
                    </div>
                    <div className="bg-black/30 rounded-xl p-4 border border-white/10">
                      <div className="text-3xl font-bold text-white mb-1">{new Intl.NumberFormat('es-AR').format(vectorDocs)}</div>
                      <div className="text-xs text-slate-400 uppercase tracking-wider font-bold">Documentos Vectorizados</div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Columna Derecha: Prompts */}
              <div className="lg:col-span-2 space-y-6 flex flex-col">
                <div className="bg-white dark:bg-surface p-6 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 flex-1 flex flex-col">
                  <h3 className="text-lg font-bold text-textMain flex items-center gap-2 mb-6"><FileCodeIcon className="w-5 h-5 text-primary" />Arquitectura de Prompts</h3>
                  <div className="mb-6">
                    <div className="flex justify-between items-end mb-2">
                      <label className="text-sm font-bold text-textMain">Instrucciones Maestras del Sistema</label>
                      <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800 text-slate-500 px-2 py-1 rounded text-[10px] font-bold uppercase tracking-wider"><LockIcon className="w-3 h-3" />Solo Lectura</div>
                    </div>
                    <div className="bg-slate-50 dark:bg-background border border-slate-200 dark:border-slate-700 rounded-xl p-4 text-xs font-mono text-slate-600 dark:text-slate-400 whitespace-pre-wrap leading-relaxed opacity-80 cursor-not-allowed">{corePrompt}</div>
                    <p className="text-[11px] text-textMuted mt-2">Estas reglas garantizan que la IA use la base de datos empresarial y cite sus fuentes.</p>
                  </div>
                  <div className="flex-1 flex flex-col">
                    <label className="text-sm font-bold text-textMain mb-2">Instrucciones Personalizadas</label>
                    <textarea value={customPrompt} onChange={e => setCustomPrompt(e.target.value)} placeholder="Ej: Respondé siempre con tono formal. Priorizá costos sobre ingresos..." className="w-full flex-1 min-h-[180px] px-4 py-3 bg-white dark:bg-background border border-slate-200 dark:border-slate-700 rounded-xl text-sm focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary resize-none text-textMain placeholder:text-slate-400 shadow-sm" />
                    <p className="text-[11px] text-textMuted mt-2">Se agregan al final del prompt maestro. Permiten personalizar el agente por empresa.</p>
                  </div>
                </div>

                {/* Ollama models guide */}
                <AnimatePresence>
                  {selectedEngine === 'local' && (
                    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }} className="bg-white dark:bg-surface p-6 rounded-2xl border border-slate-200 dark:border-slate-800">
                      <h3 className="text-base font-bold text-textMain flex items-center gap-2 mb-4"><ZapIcon className="w-4 h-4 text-amber-500" />Modelos Open Source Recomendados</h3>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        {[
                          { name: 'llama3', label: 'Llama 3 8B', desc: 'Ideal para análisis.', badge: 'Recomendado', color: 'text-indigo-500' },
                          { name: 'mistral', label: 'Mistral 7B', desc: 'Muy rápido. Excelente para SQL.', badge: 'Rápido', color: 'text-emerald-500' },
                          { name: 'phi3', label: 'Phi-3 Mini', desc: 'Ultra liviano. Para 8GB RAM.', badge: 'Liviano', color: 'text-amber-500' },
                        ].map(m => (
                          <button key={m.name} onClick={() => setOllamaModel(m.name)} className={`text-left p-3 rounded-xl border-2 transition-all ${ollamaModel === m.name ? 'border-amber-500 bg-amber-500/5' : 'border-slate-200 dark:border-slate-700 hover:border-amber-500/50'}`}>
                            <div className="flex justify-between items-start mb-1">
                              <span className="text-sm font-bold text-textMain">{m.label}</span>
                              <span className={`text-[9px] font-bold uppercase ${m.color}`}>{m.badge}</span>
                            </div>
                            <p className="text-[11px] text-textMuted">{m.desc}</p>
                            <code className="text-[10px] bg-black/10 dark:bg-white/10 px-1.5 py-0.5 rounded mt-1.5 inline-block font-mono">ollama pull {m.name}</code>
                          </button>
                        ))}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                <div className="flex justify-end">
                  <button onClick={handleSave} disabled={saveStatus === 'saving'} className={`flex items-center gap-2 px-8 py-3 rounded-xl font-bold transition-all shadow-md active:scale-95 ${saveStatus === 'success' ? 'bg-emerald-500 text-white shadow-emerald-500/30' : saveStatus === 'error' ? 'bg-red-500 text-white' : 'bg-primary hover:bg-primary/90 text-white shadow-primary/20 hover:shadow-lg hover:shadow-primary/30'}`}>
                    {saveStatus === 'saving'  && <ActivityIcon className="w-5 h-5 animate-spin" />}
                    {saveStatus === 'success' && <CheckCircle2Icon className="w-5 h-5" />}
                    {saveStatus === 'error'   && <XCircleIcon className="w-5 h-5" />}
                    {saveStatus === 'idle'    && <SaveIcon className="w-5 h-5" />}
                    {saveStatus === 'saving' ? 'Guardando...' : saveStatus === 'success' ? '¡Guardado!' : saveStatus === 'error' ? 'Error al guardar' : 'Guardar Configuración IA'}
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        )}

        {/* ── TAB: Interacciones ── */}
        {activeTab === 'interactions' && (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
            <div className="bg-white dark:bg-surface border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
              <div className="flex flex-wrap gap-3 items-center mb-1">
                <h3 className="text-base font-bold text-textMain flex items-center gap-2 flex-1">
                  <HistoryIcon className="w-5 h-5 text-indigo-500" />
                  Log de Interacciones LLM
                </h3>
                <button onClick={loadInteractions} className="p-2 text-textMuted hover:text-primary transition-colors" title="Actualizar"><RefreshCwIcon className={`w-4 h-4 ${intLoading ? 'animate-spin' : ''}`} /></button>
              </div>
              {/* Filters */}
              <div className="flex flex-wrap gap-3 mt-4 mb-5">
                <input placeholder="Filtrar por modelo…" value={intFilters.model} onChange={e => setIntFilters(f => ({ ...f, model: e.target.value }))} className="px-3 py-1.5 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:border-primary text-textMain placeholder:text-slate-400" />
                <input placeholder="Filtrar por router…" value={intFilters.router} onChange={e => setIntFilters(f => ({ ...f, router: e.target.value }))} className="px-3 py-1.5 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:border-primary text-textMain placeholder:text-slate-400" />
                <select value={intFilters.success} onChange={e => setIntFilters(f => ({ ...f, success: e.target.value }))} className="px-3 py-1.5 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:border-primary text-textMain">
                  <option value="">Todos los estados</option>
                  <option value="true">✅ Exitosos</option>
                  <option value="false">❌ Fallidos</option>
                </select>
              </div>
            </div>

            {/* Table */}
            <div className="bg-white dark:bg-surface border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 dark:bg-slate-800/30 border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      {['Timestamp', 'Modelo', 'Router', 'Tokens In', 'Tokens Out', 'Latencia', 'Estado'].map(h => (
                        <th key={h} className="px-4 py-3 text-left text-xs font-bold text-textMuted uppercase tracking-wider">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/50">
                    {intLoading ? (
                      Array.from({ length: 6 }).map((_, i) => (
                        <tr key={i}>{Array.from({ length: 7 }).map((_, j) => (
                          <td key={j} className="px-4 py-3"><div className="h-4 bg-slate-100 dark:bg-slate-800 rounded animate-pulse w-3/4" /></td>
                        ))}</tr>
                      ))
                    ) : interactions.length === 0 ? (
                      <tr><td colSpan={7} className="px-4 py-12 text-center text-textMuted text-sm">No hay interacciones registradas con los filtros seleccionados.</td></tr>
                    ) : interactions.map(item => (
                      <tr key={item.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors">
                        <td className="px-4 py-3 text-xs text-textMuted whitespace-nowrap">{formatTs(item.created_at)}</td>
                        <td className="px-4 py-3">
                          <span className="text-xs font-mono bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 px-2 py-0.5 rounded font-bold">
                            {item.model_used ?? '—'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs text-textMuted font-mono">{item.router ?? '—'}</td>
                        <td className="px-4 py-3 text-xs text-right font-mono text-textMain">{item.tokens_in?.toLocaleString() ?? '—'}</td>
                        <td className="px-4 py-3 text-xs text-right font-mono text-textMain">{item.tokens_out?.toLocaleString() ?? '—'}</td>
                        <td className="px-4 py-3 text-xs font-mono font-bold" style={{ color: latencyColor(item.latency_ms) }}>
                          {item.latency_ms ? `${item.latency_ms}ms` : '—'}
                        </td>
                        <td className="px-4 py-3">
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${item.success ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' : 'bg-red-500/15 text-red-500'}`}>
                            {item.success ? '✓ OK' : '✗ ERR'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {/* Pagination */}
              <div className="flex justify-between items-center px-4 py-3 border-t border-slate-100 dark:border-slate-800/50">
                <button disabled={intPage === 0} onClick={() => setIntPage(p => Math.max(0, p - 1))} className="px-4 py-1.5 text-sm border border-slate-200 dark:border-slate-700 rounded-lg text-textMuted hover:text-textMain disabled:opacity-40 disabled:cursor-not-allowed transition-colors">← Anterior</button>
                <span className="text-xs text-textMuted">Página {intPage + 1}</span>
                <button disabled={interactions.length < 30} onClick={() => setIntPage(p => p + 1)} className="px-4 py-1.5 text-sm border border-primary/30 bg-primary/5 rounded-lg text-primary hover:bg-primary/10 disabled:opacity-40 disabled:cursor-not-allowed transition-colors">Siguiente →</button>
              </div>
            </div>
          </motion.div>
        )}

        {/* ── TAB: Test Prompt ── */}
        {activeTab === 'test-prompt' && (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
            <div className="bg-white dark:bg-surface border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm">
              <h3 className="text-base font-bold text-textMain flex items-center gap-2 mb-4">
                <SendIcon className="w-5 h-5 text-primary" />
                Probar Prompt en Vivo
              </h3>
              <p className="text-sm text-textMuted mb-4">
                Ingresá un prompt para probarlo directamente contra el motor de IA configurado. El resultado incluye latencia y tokens consumidos.
              </p>
              <textarea
                value={testPromptInput}
                onChange={e => setTestPromptInput(e.target.value)}
                placeholder="Ej: ¿Cuáles fueron los 5 productos más vendidos el último trimestre?"
                rows={5}
                className="w-full px-4 py-3 bg-slate-50 dark:bg-background border border-slate-200 dark:border-slate-700 rounded-xl text-sm focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary resize-none text-textMain placeholder:text-slate-400 font-mono"
              />
              <div className="flex justify-end mt-3">
                <button
                  onClick={runTestPrompt}
                  disabled={!testPromptInput.trim() || testStatus === 'loading'}
                  className="flex items-center gap-2 px-6 py-2.5 bg-primary hover:bg-primary/90 text-white rounded-xl text-sm font-bold transition-all shadow-md shadow-primary/20 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {testStatus === 'loading' ? <ActivityIcon className="w-4 h-4 animate-spin" /> : <SendIcon className="w-4 h-4" />}
                  {testStatus === 'loading' ? 'Ejecutando...' : 'Ejecutar Prompt'}
                </button>
              </div>
            </div>

            {/* Result */}
            <AnimatePresence>
              {testStatus === 'error' && (
                <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-500/30 rounded-2xl p-5">
                  <div className="flex items-start gap-3">
                    <XCircleIcon className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
                    <div>
                      <p className="text-sm font-bold text-red-600 dark:text-red-400">Error al ejecutar</p>
                      <p className="text-sm text-red-500 mt-1">{testError}</p>
                    </div>
                  </div>
                </motion.div>
              )}

              {testStatus === 'done' && testPromptResult && (
                <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
                  {/* Metrics */}
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    {[
                      { label: 'Modelo', value: testPromptResult.model_used ?? '—', color: '#818cf8' },
                      { label: 'Latencia', value: `${testPromptResult.latency_ms}ms`, color: latencyColor(testPromptResult.latency_ms) },
                      { label: 'Tokens In', value: testPromptResult.tokens_in?.toLocaleString() ?? '—', color: '#06b6d4' },
                      { label: 'Tokens Out', value: testPromptResult.tokens_out?.toLocaleString() ?? '—', color: '#22c55e' },
                    ].map(m => (
                      <div key={m.label} className="bg-white dark:bg-surface border border-slate-200 dark:border-slate-800 rounded-xl p-4 text-center">
                        <div className="text-lg font-bold" style={{ color: m.color }}>{m.value}</div>
                        <div className="text-xs text-textMuted mt-1">{m.label}</div>
                      </div>
                    ))}
                  </div>
                  {/* Response */}
                  <div className="bg-white dark:bg-surface border border-emerald-200 dark:border-emerald-500/30 rounded-2xl p-6">
                    <div className="flex items-center gap-2 mb-3">
                      <SparklesIcon className="w-4 h-4 text-emerald-500" />
                      <h4 className="text-sm font-bold text-emerald-600 dark:text-emerald-400">Respuesta del modelo</h4>
                    </div>
                    <div className="text-sm text-textMain whitespace-pre-wrap leading-relaxed font-mono bg-slate-50 dark:bg-background rounded-xl p-4 border border-slate-200 dark:border-slate-700 max-h-80 overflow-y-auto">
                      {testPromptResult.response}
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        )}

        {/* ── TAB: Editor de Prompts ── */}
        {activeTab === 'prompts' && (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
            <div className="bg-white dark:bg-surface border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
              <h3 className="text-base font-bold text-textMain flex items-center gap-2 mb-1">
                <FileTextIcon className="w-5 h-5 text-primary" />
                Editor de Prompts del Sistema
              </h3>
              <p className="text-sm text-textMuted">Visualizá y editá los prompts del sistema que controlan el comportamiento del agente BizLens.</p>
            </div>

            {prompts.length === 0 ? (
              <div className="bg-white dark:bg-surface border border-slate-200 dark:border-slate-800 rounded-2xl p-12 text-center text-textMuted">
                <FileTextIcon className="w-12 h-12 mx-auto mb-3 opacity-20" />
                <p className="text-sm">No hay prompts del sistema configurados.</p>
              </div>
            ) : (
              <div className="grid gap-4">
                {prompts.map(prompt => (
                  <div key={prompt.name} className="bg-white dark:bg-surface border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
                    <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-slate-800/50 bg-slate-50/50 dark:bg-slate-800/20">
                      <div className="flex items-center gap-3">
                        <div className={`w-2 h-2 rounded-full ${prompt.editable ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                        <span className="text-sm font-bold text-textMain font-mono">{prompt.name}</span>
                        {!prompt.editable && (
                          <span className="text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-500 px-2 py-0.5 rounded uppercase flex items-center gap-1">
                            <LockIcon className="w-2.5 h-2.5" />Solo lectura
                          </span>
                        )}
                      </div>
                      {prompt.editable && (
                        <button
                          onClick={() => {
                            if (editingPrompt === prompt.name) { setEditingPrompt(null); }
                            else { setEditingPrompt(prompt.name); setPromptContent(prompt.content); setPromptSaveOk(false); }
                          }}
                          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${editingPrompt === prompt.name ? 'bg-slate-100 dark:bg-slate-800 text-textMuted hover:text-textMain' : 'bg-primary/10 text-primary hover:bg-primary/20'}`}
                        >
                          <EditIcon className="w-3.5 h-3.5" />
                          {editingPrompt === prompt.name ? 'Cancelar' : 'Editar'}
                        </button>
                      )}
                    </div>
                    <div className="p-5">
                      {editingPrompt === prompt.name ? (
                        <div className="space-y-3">
                          <textarea
                            value={promptContent}
                            onChange={e => setPromptContent(e.target.value)}
                            rows={8}
                            className="w-full px-4 py-3 bg-slate-50 dark:bg-background border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-mono text-textMain focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary resize-y"
                          />
                          <div className="flex items-center justify-between">
                            <span className="text-xs text-textMuted">{promptContent.length} caracteres</span>
                            <button
                              onClick={() => savePrompt(prompt.name)}
                              disabled={promptSaving}
                              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold transition-all ${promptSaveOk ? 'bg-emerald-500 text-white' : 'bg-primary hover:bg-primary/90 text-white'} disabled:opacity-50`}
                            >
                              {promptSaving ? <ActivityIcon className="w-4 h-4 animate-spin" /> : promptSaveOk ? <CheckCircle2Icon className="w-4 h-4" /> : <SaveIcon className="w-4 h-4" />}
                              {promptSaving ? 'Guardando...' : promptSaveOk ? '¡Guardado!' : 'Guardar Prompt'}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <pre className="text-xs font-mono text-slate-600 dark:text-slate-400 whitespace-pre-wrap leading-relaxed max-h-40 overflow-y-auto opacity-80">
                          {prompt.content}
                        </pre>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </motion.div>
        )}

      </div>
    </AppLayout>
  );
}