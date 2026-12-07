import { useState, useEffect } from 'react';
import { AppLayout } from '../components/AppLayout';
import {
  ZapIcon, PlusIcon, TrashIcon, PlayIcon, ChevronDownIcon,
  ChevronRightIcon, CheckCircleIcon, XCircleIcon, RefreshCwIcon,
  ExternalLinkIcon, CopyIcon, ShieldCheckIcon, MessageSquareIcon,
  DatabaseIcon, SparklesIcon, CheckIcon, RadioIcon, HelpCircleIcon,
  FileCheckIcon, AlertTriangleIcon, FileTextIcon, ActivityIcon,
  LayersIcon, AlertOctagonIcon, UploadCloudIcon, KeyRoundIcon,
  UserPlusIcon, ArrowUpRightIcon
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import API_URL from '../config/api';

const ALL_EVENTS = [
  'file.approved', 'kpi.threshold_exceeded', 'report.generated',
  'etl.completed', 'etl.failed', 'kpi.alert', 'file.uploaded',
  'user.login', 'user.created', 'test.ping',
];

interface Webhook {
  id: number;
  name: string;
  url: string;
  events: string[];
  is_active: boolean;
  failure_count: number;
  has_secret: boolean;
}

interface Delivery {
  id: number;
  event: string;
  response_status: number | null;
  duration_ms: number | null;
  success: boolean;
  error_message: string | null;
  created_at: string;
}

interface EventMeta {
  label: string;
  desc: string;
  icon: React.ElementType;
  iconColor: string;
  bgColor: string;
}

const EVENT_DETAILS: Record<string, EventMeta> = {
  'file.approved': {
    label: 'Lote Aprobado',
    desc: 'Datos validados e insertados en el ERP',
    icon: FileCheckIcon,
    iconColor: 'text-emerald-400',
    bgColor: 'bg-emerald-500/10 border-emerald-500/20',
  },
  'kpi.threshold_exceeded': {
    label: 'Umbral Excedido',
    desc: 'Merma o costos superaron el límite',
    icon: AlertTriangleIcon,
    iconColor: 'text-rose-400',
    bgColor: 'bg-rose-500/10 border-rose-500/20',
  },
  'report.generated': {
    label: 'Reporte Generado',
    desc: 'Se emitió un informe ejecutivo mensual',
    icon: FileTextIcon,
    iconColor: 'text-indigo-400',
    bgColor: 'bg-indigo-500/10 border-indigo-500/20',
  },
  'kpi.alert': {
    label: 'Alerta de Desvío',
    desc: 'Anomalía detectada por el motor analítico',
    icon: ActivityIcon,
    iconColor: 'text-amber-400',
    bgColor: 'bg-amber-500/10 border-amber-500/20',
  },
  'etl.completed': {
    label: 'Carga ETL Completada',
    desc: 'Se procesó con éxito un nuevo archivo',
    icon: LayersIcon,
    iconColor: 'text-cyan-400',
    bgColor: 'bg-cyan-500/10 border-cyan-500/20',
  },
  'etl.failed': {
    label: 'Fallo en Ingesta',
    desc: 'Error al parsear archivo Excel o CSV',
    icon: AlertOctagonIcon,
    iconColor: 'text-red-400',
    bgColor: 'bg-red-500/10 border-red-500/20',
  },
  'file.uploaded': {
    label: 'Archivo Subido',
    desc: 'Nuevo archivo en cola de auditoría',
    icon: UploadCloudIcon,
    iconColor: 'text-blue-400',
    bgColor: 'bg-blue-500/10 border-blue-500/20',
  },
  'test.ping': {
    label: 'Ping de Prueba',
    desc: 'Verificación de conectividad en tiempo real',
    icon: RadioIcon,
    iconColor: 'text-purple-400',
    bgColor: 'bg-purple-500/10 border-purple-500/20',
  },
  'user.login': {
    label: 'Inicio de Sesión',
    desc: 'Acceso registrado de un miembro',
    icon: KeyRoundIcon,
    iconColor: 'text-slate-400',
    bgColor: 'bg-slate-500/10 border-slate-500/20',
  },
  'user.created': {
    label: 'Usuario Creado',
    desc: 'Alta de nuevo usuario en la organización',
    icon: UserPlusIcon,
    iconColor: 'text-violet-400',
    bgColor: 'bg-violet-500/10 border-violet-500/20',
  },
};

const PRESET_TEMPLATES = [
  {
    title: 'Canal de Slack / Teams',
    desc: 'Alertas de merma crítica y notificaciones de cierre mensual.',
    icon: MessageSquareIcon,
    color: 'from-sky-500 to-blue-600',
    borderColor: 'border-sky-500/20',
    textColor: 'text-sky-400',
    defaultName: 'Canal Slack — Alertas Planta',
    defaultUrl: 'https://hooks.slack.com/services/T00/B00/XXXX',
    events: ['kpi.threshold_exceeded', 'file.approved', 'report.generated', 'test.ping'],
  },
  {
    title: 'Zapier / Make / n8n',
    desc: 'Automatizá flujos con WhatsApp, Google Sheets y +5.000 apps.',
    icon: SparklesIcon,
    color: 'from-amber-500 to-orange-600',
    borderColor: 'border-amber-500/20',
    textColor: 'text-amber-400',
    defaultName: 'Integración Zapier / Make',
    defaultUrl: 'https://hooks.zapier.com/hooks/catch/XXXX/XXXX',
    events: ['file.approved', 'report.generated', 'kpi.threshold_exceeded'],
  },
  {
    title: 'ERP Central / Contable',
    desc: 'Sincronizá balances definitivos al cerrar el lote de datos.',
    icon: DatabaseIcon,
    color: 'from-emerald-500 to-teal-600',
    borderColor: 'border-emerald-500/20',
    textColor: 'text-emerald-400',
    defaultName: 'Sincronización ERP Central',
    defaultUrl: 'https://erp.tuempresa.com/api/v1/bizlens-hook',
    events: ['file.approved', 'etl.completed'],
  },
  {
    title: 'Simulador Webhook.site',
    desc: 'Probá la recepción de datos en vivo sin configurar nada.',
    icon: RadioIcon,
    color: 'from-purple-500 to-indigo-600',
    borderColor: 'border-purple-500/20',
    textColor: 'text-purple-400',
    defaultName: 'Prueba Webhook.site',
    defaultUrl: 'https://webhook.site/#!/view/',
    events: ['test.ping', 'file.approved', 'kpi.threshold_exceeded'],
  },
];

export default function WebhooksPage() {
  const { apiFetch } = useAuth();
  const [webhooks, setWebhooks] = useState<Webhook[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [deliveries, setDeliveries] = useState<Record<number, Delivery[]>>({});
  const [testingId, setTestingId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [showGuide, setShowGuide] = useState(false);
  const [activeFilter, setActiveFilter] = useState<'all' | 'active' | 'inactive'>('all');

  // Form state
  const [form, setForm] = useState({
    name: '',
    url: '',
    events: ['file.approved', 'kpi.threshold_exceeded', 'report.generated', 'test.ping'],
  });
  const [saving, setSaving] = useState(false);
  const [createdSecret, setCreatedSecret] = useState<string | null>(null);
  const [copiedSecret, setCopiedSecret] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiFetch(`${API_URL}/api/webhooks/`);
      if (res.ok) setWebhooks(await res.json());
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const toggleEvent = (e: string) => {
    setForm(f => ({
      ...f,
      events: f.events.includes(e) ? f.events.filter(x => x !== e) : [...f.events, e],
    }));
  };

  const openWithPreset = (preset: typeof PRESET_TEMPLATES[0]) => {
    setForm({
      name: preset.defaultName,
      url: preset.defaultUrl.includes('XXXX') ? '' : preset.defaultUrl,
      events: preset.events,
    });
    setCreatedSecret(null);
    setShowModal(true);
  };

  const handleCreate = async () => {
    if (!form.name || !form.url || form.events.length === 0) return;
    setSaving(true);
    try {
      const res = await apiFetch(`${API_URL}/api/webhooks/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      if (res.ok) {
        const data = await res.json();
        setCreatedSecret(data.secret || null);
        setForm({ name: '', url: '', events: ['file.approved', 'kpi.threshold_exceeded', 'report.generated', 'test.ping'] });
        await load();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    setDeletingId(id);
    try {
      await apiFetch(`${API_URL}/api/webhooks/${id}`, { method: 'DELETE' });
      setWebhooks(w => w.filter(x => x.id !== id));
    } finally {
      setDeletingId(null);
    }
  };

  const handleToggle = async (id: number) => {
    const wh = webhooks.find(x => x.id === id);
    if (!wh) return;
    const res = await apiFetch(`${API_URL}/api/webhooks/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ is_active: !wh.is_active }),
    });
    if (res.ok) {
      setWebhooks(w => w.map(x => x.id === id ? { ...x, is_active: !x.is_active } : x));
    }
  };

  const handleTest = async (id: number) => {
    setTestingId(id);
    try {
      await apiFetch(`${API_URL}/api/webhooks/${id}/test`, { method: 'POST' });
      await loadDeliveries(id);
      if (expandedId !== id) setExpandedId(id);
    } finally {
      setTestingId(null);
    }
  };

  const loadDeliveries = async (id: number) => {
    const res = await apiFetch(`${API_URL}/api/webhooks/${id}/deliveries`);
    if (res.ok) {
      const data = await res.json();
      setDeliveries(d => ({ ...d, [id]: data }));
    }
  };

  const toggleExpand = async (id: number) => {
    if (expandedId === id) {
      setExpandedId(null);
    } else {
      setExpandedId(id);
      if (!deliveries[id]) await loadDeliveries(id);
    }
  };

  const copyUrl = (id: number, url: string) => {
    navigator.clipboard.writeText(url);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const copySecretText = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedSecret(true);
    setTimeout(() => setCopiedSecret(false), 2000);
  };

  const filteredWebhooks = webhooks.filter(w => {
    if (activeFilter === 'active') return w.is_active;
    if (activeFilter === 'inactive') return !w.is_active;
    return true;
  });

  return (
    <AppLayout breadcrumb="Webhooks & Integraciones">
      <div className="flex flex-col gap-6 max-w-7xl mx-auto pb-14">

        {/* ── HERO BANNER ENTERPRISE ───────────────────────────────────────── */}
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-indigo-600 via-violet-600 to-purple-700 p-7 shadow-2xl shadow-indigo-500/20 text-white">
          <div className="absolute -top-12 -right-12 w-56 h-56 bg-white/10 rounded-full blur-3xl pointer-events-none" />
          <div className="absolute bottom-0 left-24 w-40 h-40 bg-white/5 rounded-full blur-2xl pointer-events-none" />

          <div className="relative flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div className="flex items-center gap-4">
              <div className="w-14 h-14 bg-white/15 backdrop-blur-md rounded-2xl flex items-center justify-center shrink-0 ring-1 ring-white/20 shadow-lg">
                <ZapIcon className="w-7 h-7 text-white" />
              </div>
              <div>
                <div className="flex items-center gap-2.5">
                  <h1 className="text-2xl font-black tracking-tight">Webhooks & Ecosistema</h1>
                  <span className="text-[10px] font-bold px-2 py-0.5 bg-white/20 backdrop-blur rounded-full uppercase tracking-wider">
                    Event-Driven
                  </span>
                </div>
                <p className="text-indigo-100 text-sm mt-1 max-w-2xl leading-relaxed">
                  Conectá BizLens AI con <strong className="text-white">Slack, Teams, Zapier o tu ERP</strong> para automatizar reportes de cierre mensual y alertas operativas en tiempo real.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 self-stretch sm:self-auto">
              <button
                onClick={() => setShowGuide(!showGuide)}
                className="flex items-center gap-1.5 px-4 py-2.5 bg-white/10 hover:bg-white/20 backdrop-blur rounded-xl text-xs font-bold transition-all border border-white/15"
              >
                <HelpCircleIcon className="w-4 h-4 text-indigo-200" />
                <span>{showGuide ? 'Ocultar Guía' : '¿Cómo funciona?'}</span>
              </button>

              <button
                onClick={() => { setShowModal(true); setCreatedSecret(null); }}
                className="flex items-center gap-2 px-5 py-2.5 bg-white text-indigo-700 hover:bg-indigo-50 rounded-xl text-xs font-black transition-all shadow-xl shadow-black/10 shrink-0"
              >
                <PlusIcon className="w-4 h-4 stroke-[3]" />
                <span>Nuevo Webhook</span>
              </button>
            </div>
          </div>
        </div>

        {/* ── GUÍA EDUCATIVA (SIN EMOJIS, CON ICONOS VECTORIALES) ─────────── */}
        {showGuide && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-surface border border-indigo-500/20 rounded-3xl p-5 shadow-sm space-y-3 relative overflow-hidden">
              <div className="w-9 h-9 rounded-xl bg-indigo-500/10 text-indigo-400 flex items-center justify-center">
                <RefreshCwIcon className="w-4 h-4" />
              </div>
              <div>
                <h3 className="font-bold text-textMain text-sm">Cierres Mensuales (Batch)</h3>
                <p className="text-xs text-textMuted leading-relaxed mt-1">
                  Al auditar y aprobar el Excel a fin de mes, BizLens notifica al ERP o envía el <strong>informe ejecutivo mensual</strong> a la dirección por correo o Slack automáticamente.
                </p>
              </div>
            </div>

            <div className="bg-surface border border-amber-500/20 rounded-3xl p-5 shadow-sm space-y-3 relative overflow-hidden">
              <div className="w-9 h-9 rounded-xl bg-amber-500/10 text-amber-400 flex items-center justify-center">
                <ActivityIcon className="w-4 h-4" />
              </div>
              <div>
                <h3 className="font-bold text-textMain text-sm">Alertas de Planta (En Vivo)</h3>
                <p className="text-xs text-textMuted leading-relaxed mt-1">
                  Si la empresa carga por turno o conecta sensores, el sistema dispara avisos instantáneos al celular ante <strong>desvíos de merma o margen</strong>.
                </p>
              </div>
            </div>

            <div className="bg-surface border border-emerald-500/20 rounded-3xl p-5 shadow-sm space-y-3 relative overflow-hidden">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/10 text-emerald-400 flex items-center justify-center">
                <ShieldCheckIcon className="w-4 h-4" />
              </div>
              <div>
                <h3 className="font-bold text-textMain text-sm">Firma Criptográfica HMAC</h3>
                <p className="text-xs text-textMuted leading-relaxed mt-1">
                  Cada paquete JSON viaja firmado con <strong>HMAC-SHA256</strong>. Tu servidor receptor puede verificar la firma para asegurar que el dato proviene 100% de BizLens.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* ── PLANTILLAS DE INTEGRACIÓN RÁPIDA (1-CLICK) ──────────────────── */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-black uppercase tracking-wider text-textMuted flex items-center gap-1.5">
              <SparklesIcon className="w-3.5 h-3.5 text-indigo-500" />
              Plantillas de Conexión Rápida
            </h2>
            <span className="text-[11px] text-textMuted">Hacé clic en una plantilla para configurarla</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {PRESET_TEMPLATES.map((tmpl) => {
              const Icon = tmpl.icon;
              return (
                <button
                  key={tmpl.title}
                  onClick={() => openWithPreset(tmpl)}
                  className={`group text-left p-4 rounded-2xl bg-surface border ${tmpl.borderColor} hover:border-indigo-500/50 transition-all hover:shadow-lg hover:-translate-y-0.5 relative flex flex-col justify-between`}
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div className={`w-9 h-9 rounded-xl bg-gradient-to-br ${tmpl.color} text-white flex items-center justify-center shadow-md`}>
                        <Icon className="w-4 h-4" />
                      </div>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-bgBase text-textMuted group-hover:text-textMain transition-colors flex items-center gap-0.5">
                        Usar <ArrowUpRightIcon className="w-3 h-3" />
                      </span>
                    </div>
                    <div>
                      <h3 className="font-bold text-textMain text-xs group-hover:text-indigo-400 transition-colors">
                        {tmpl.title}
                      </h3>
                      <p className="text-[11px] text-textMuted leading-relaxed mt-0.5">
                        {tmpl.desc}
                      </p>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* ── BARRA DE HERRAMIENTAS Y FILTROS ─────────────────────────────── */}
        <div className="flex items-center justify-between gap-3 flex-wrap pt-2">
          <div className="flex items-center gap-1 bg-surface border border-border p-1 rounded-xl">
            <button
              onClick={() => setActiveFilter('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                activeFilter === 'all'
                  ? 'bg-primary text-white shadow-sm'
                  : 'text-textMuted hover:text-textMain'
              }`}
            >
              Todos ({webhooks.length})
            </button>
            <button
              onClick={() => setActiveFilter('active')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                activeFilter === 'active'
                  ? 'bg-emerald-500/20 text-emerald-400'
                  : 'text-textMuted hover:text-textMain'
              }`}
            >
              Activos ({webhooks.filter(w => w.is_active).length})
            </button>
            <button
              onClick={() => setActiveFilter('inactive')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                activeFilter === 'inactive'
                  ? 'bg-white/10 text-textMain'
                  : 'text-textMuted hover:text-textMain'
              }`}
            >
              Inactivos ({webhooks.filter(w => !w.is_active).length})
            </button>
          </div>

          <button
            onClick={load}
            className="flex items-center gap-2 px-3.5 py-1.5 text-xs font-bold text-textMuted hover:text-textMain border border-border bg-surface rounded-xl transition-all"
          >
            <RefreshCwIcon className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Actualizar</span>
          </button>
        </div>

        {/* ── LISTADO PRINCIPAL DE WEBHOOKS ───────────────────────────────── */}
        {loading ? (
          <div className="space-y-3">
            {[1, 2].map(i => (
              <div key={i} className="h-28 rounded-3xl bg-surface border border-border animate-pulse" />
            ))}
          </div>
        ) : filteredWebhooks.length === 0 ? (
          <div className="text-center py-20 bg-surface border border-border/80 rounded-3xl space-y-4 shadow-sm">
            <div className="w-16 h-16 rounded-2xl bg-indigo-500/10 text-indigo-500 flex items-center justify-center mx-auto">
              <ZapIcon className="w-8 h-8 opacity-60" />
            </div>
            <div className="space-y-1">
              <h3 className="text-base font-bold text-textMain">Sin webhooks activos en esta vista</h3>
              <p className="text-xs text-textMuted max-w-sm mx-auto leading-relaxed">
                Creá tu primer webhook o seleccioná una plantilla arriba para recibir notificaciones automáticas.
              </p>
            </div>
            <button
              onClick={() => { setShowModal(true); setCreatedSecret(null); }}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-primary text-white rounded-xl text-xs font-bold hover:bg-primary/90 shadow-lg shadow-primary/20 transition-all"
            >
              <PlusIcon className="w-4 h-4" />
              Crear primer Webhook
            </button>
          </div>
        ) : (
          <div className="space-y-3.5">
            {filteredWebhooks.map(wh => (
              <div
                key={wh.id}
                className="bg-surface border border-border rounded-3xl overflow-hidden shadow-sm hover:border-indigo-500/40 transition-all"
              >
                <div className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  {/* Info principal */}
                  <div className="flex items-start gap-3.5 flex-1 min-w-0">
                    <div className={`mt-1 w-3 h-3 rounded-full shrink-0 ${
                      wh.is_active
                        ? 'bg-emerald-400 ring-4 ring-emerald-400/20 shadow-sm'
                        : 'bg-textMuted/40'
                    }`} />

                    <div className="flex-1 min-w-0 space-y-1.5">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <span className="font-bold text-textMain text-sm">{wh.name}</span>
                        {wh.failure_count > 0 && (
                          <span className="text-[10px] font-bold px-2 py-0.5 bg-red-500/10 text-red-400 border border-red-500/20 rounded-full">
                            {wh.failure_count} reintentos fallidos
                          </span>
                        )}
                        <span className="text-[10px] font-mono text-textMuted bg-bgBase px-2 py-0.5 rounded-md border border-border">
                          ID #{wh.id}
                        </span>
                      </div>

                      {/* URL con botón de copiar */}
                      <div className="flex items-center gap-2">
                        <p className="text-xs font-mono text-textMuted truncate bg-bgBase px-3 py-1 rounded-xl border border-border max-w-lg">
                          {wh.url}
                        </p>
                        <button
                          onClick={() => copyUrl(wh.id, wh.url)}
                          className="p-1 text-textMuted hover:text-textMain transition-colors"
                          title="Copiar URL"
                        >
                          {copiedId === wh.id ? <CheckIcon className="w-3.5 h-3.5 text-emerald-400" /> : <CopyIcon className="w-3.5 h-3.5" />}
                        </button>
                      </div>

                      {/* Badges de eventos (SIN EMOJIS) */}
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {(wh.events || []).map(ev => {
                          const info = EVENT_DETAILS[ev];
                          const IconComp = info?.icon || ZapIcon;
                          return (
                            <span
                              key={ev}
                              className={`text-[10px] font-semibold px-2.5 py-0.5 rounded-full border flex items-center gap-1.5 ${
                                info?.bgColor || 'bg-indigo-500/10 border-indigo-500/20 text-indigo-400'
                              }`}
                            >
                              <IconComp className={`w-3 h-3 ${info?.iconColor || 'text-indigo-400'}`} />
                              <span>{info?.label || ev}</span>
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Acciones */}
                  <div className="flex items-center gap-2 shrink-0 self-end md:self-center">
                    <button
                      onClick={() => handleToggle(wh.id)}
                      className={`text-xs font-bold px-3 py-1.5 rounded-xl border transition-all ${
                        wh.is_active
                          ? 'border-emerald-500/30 text-emerald-400 bg-emerald-500/10 hover:bg-emerald-500/20'
                          : 'border-border text-textMuted hover:bg-white/5'
                      }`}
                    >
                      {wh.is_active ? 'Activo' : 'Pausado'}
                    </button>

                    <button
                      onClick={() => handleTest(wh.id)}
                      disabled={testingId === wh.id}
                      className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl transition-all shadow-md shadow-indigo-500/20 disabled:opacity-50"
                      title="Enviar un evento de prueba a la URL"
                    >
                      {testingId === wh.id
                        ? <RefreshCwIcon className="w-3.5 h-3.5 animate-spin" />
                        : <PlayIcon className="w-3.5 h-3.5 fill-current" />}
                      <span>Probar</span>
                    </button>

                    <button
                      onClick={() => handleDelete(wh.id)}
                      disabled={deletingId === wh.id}
                      className="p-2 text-textMuted hover:text-red-400 hover:bg-red-500/10 rounded-xl transition-all"
                      title="Eliminar Webhook"
                    >
                      <TrashIcon className="w-4 h-4" />
                    </button>

                    <button
                      onClick={() => toggleExpand(wh.id)}
                      className="p-2 text-textMuted hover:text-textMain hover:bg-white/5 rounded-xl transition-all"
                      title="Ver historial de entregas"
                    >
                      {expandedId === wh.id
                        ? <ChevronDownIcon className="w-4 h-4" />
                        : <ChevronRightIcon className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {/* ── HISTORIAL DE ENTREGAS AUDITABLES ──────────────────────── */}
                {expandedId === wh.id && (
                  <div className="border-t border-border bg-bgBase/60 px-5 py-4 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <p className="text-[10px] font-black text-textMuted uppercase tracking-wider flex items-center gap-1.5">
                        <RadioIcon className="w-3 h-3 text-indigo-400" />
                        Historial de Entregas Recientes (Logs en Tiempo Real)
                      </p>
                      <button
                        onClick={() => loadDeliveries(wh.id)}
                        className="text-[10px] font-bold text-textMuted hover:text-textMain flex items-center gap-1"
                      >
                        <RefreshCwIcon className="w-2.5 h-2.5" /> Refrescar logs
                      </button>
                    </div>

                    {!deliveries[wh.id] ? (
                      <p className="text-xs text-textMuted py-2">Cargando auditoría de paquetes...</p>
                    ) : deliveries[wh.id].length === 0 ? (
                      <div className="text-center py-4 text-xs text-textMuted">
                        Sin entregas registradas todavía. Hacé clic en <strong>"Probar"</strong> para enviar el primer ping.
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {deliveries[wh.id].slice(0, 5).map(d => (
                          <div
                            key={d.id}
                            className="flex items-center gap-3 text-xs bg-surface px-3.5 py-2.5 rounded-2xl border border-border"
                          >
                            {d.success
                              ? <CheckCircleIcon className="w-4 h-4 text-emerald-400 shrink-0" />
                              : <XCircleIcon className="w-4 h-4 text-red-400 shrink-0" />}

                            <span className="font-bold text-textMain">{d.event}</span>

                            {d.response_status && (
                              <span className={`font-mono text-[10px] font-black px-2 py-0.5 rounded-md ${
                                d.success
                                  ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                                  : 'bg-red-500/10 text-red-400 border border-red-500/20'
                              }`}>
                                HTTP {d.response_status}
                              </span>
                            )}

                            {d.duration_ms != null && (
                              <span className="text-textMuted/70 text-[11px] font-mono">{d.duration_ms} ms</span>
                            )}

                            {d.error_message && (
                              <span className="text-red-400/80 text-[11px] truncate max-w-xs">{d.error_message}</span>
                            )}

                            <span className="text-textMuted/50 text-[11px] ml-auto font-mono">
                              {new Date(d.created_at).toLocaleString('es-AR')}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ── MODAL: CREAR WEBHOOK (SIN EMOJIS, CON ICONOS SVG) ────────────── */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 animate-fadeIn">
          <div className="bg-surface border border-border rounded-3xl shadow-2xl w-full max-w-lg overflow-hidden">
            {createdSecret ? (
              <div className="p-7 space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 text-emerald-400 flex items-center justify-center">
                  <CheckCircleIcon className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <h2 className="text-lg font-black text-textMain">Webhook Creado con Éxito</h2>
                  <p className="text-xs text-textMuted leading-relaxed">
                    Guardá este <strong>Secret Token (HMAC)</strong> en tu servidor de destino. Se usa para verificar que los paquetes provienen auténticamente de BizLens AI:
                  </p>
                </div>

                <div className="bg-bgBase rounded-2xl p-3.5 font-mono text-xs text-emerald-400 break-all border border-emerald-500/30 flex items-center justify-between gap-2">
                  <span className="select-all">{createdSecret}</span>
                  <button
                    onClick={() => copySecretText(createdSecret)}
                    className="p-1.5 text-textMuted hover:text-white rounded-lg transition-colors shrink-0"
                    title="Copiar Secret"
                  >
                    {copiedSecret ? <CheckIcon className="w-4 h-4 text-emerald-400" /> : <CopyIcon className="w-4 h-4" />}
                  </button>
                </div>

                <button
                  onClick={() => { setShowModal(false); setCreatedSecret(null); }}
                  className="w-full py-3 bg-primary text-white rounded-2xl text-xs font-black hover:bg-primary/90 shadow-xl shadow-primary/25 transition-all mt-2"
                >
                  Entendido y Guardado
                </button>
              </div>
            ) : (
              <div className="p-7 space-y-5">
                <div>
                  <h2 className="text-lg font-black text-textMain">Nuevo Webhook</h2>
                  <p className="text-xs text-textMuted mt-0.5">Configurá el destino y los eventos a suscribir.</p>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-textMuted uppercase tracking-wider">Nombre del conector</label>
                  <input
                    type="text"
                    placeholder="Ej: Canal Slack Alertas o Sistema ERP Central"
                    value={form.name}
                    onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                    className="w-full px-4 py-2.5 bg-bgBase border border-border rounded-xl text-sm text-textMain placeholder-textMuted focus:outline-none focus:border-indigo-500 transition-all font-medium"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-bold text-textMuted uppercase tracking-wider">URL Destino (HTTPS)</label>
                    <a
                      href="https://webhook.site"
                      target="_blank"
                      rel="noreferrer"
                      className="text-[10px] text-indigo-400 hover:underline flex items-center gap-1"
                    >
                      <span>Obtener URL de prueba</span>
                      <ExternalLinkIcon className="w-2.5 h-2.5" />
                    </a>
                  </div>
                  <input
                    type="url"
                    placeholder="https://hooks.slack.com/services/... o https://webhook.site/..."
                    value={form.url}
                    onChange={e => setForm(f => ({ ...f, url: e.target.value }))}
                    className="w-full px-4 py-2.5 bg-bgBase border border-border rounded-xl text-sm text-textMain placeholder-textMuted focus:outline-none focus:border-indigo-500 font-mono text-xs transition-all"
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-[11px] font-bold text-textMuted uppercase tracking-wider">Eventos a Notificar</label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-52 overflow-y-auto pr-1">
                    {ALL_EVENTS.map(ev => {
                      const info = EVENT_DETAILS[ev];
                      const IconComp = info?.icon || ZapIcon;
                      const isChecked = form.events.includes(ev);
                      return (
                        <label
                          key={ev}
                          className={`flex items-start gap-2.5 p-2.5 rounded-2xl border cursor-pointer transition-all ${
                            isChecked
                              ? 'bg-indigo-500/10 border-indigo-500/40 text-textMain shadow-sm'
                              : 'bg-bgBase border-border text-textMuted hover:border-border/80'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleEvent(ev)}
                            className="accent-indigo-500 mt-0.5 rounded"
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-bold flex items-center gap-1.5 truncate">
                              <IconComp className={`w-3.5 h-3.5 ${info?.iconColor || 'text-indigo-400'}`} />
                              <span>{info?.label || ev}</span>
                            </p>
                            <p className="text-[10px] text-textMuted truncate">{info?.desc || ''}</p>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div className="flex gap-2.5 pt-2 border-t border-border">
                  <button
                    onClick={() => setShowModal(false)}
                    className="flex-1 py-3 border border-border text-textMuted rounded-2xl text-xs font-bold hover:bg-white/5 transition-all"
                  >
                    Cancelar
                  </button>
                  <button
                    onClick={handleCreate}
                    disabled={saving || !form.name || !form.url || form.events.length === 0}
                    className="flex-1 py-3 bg-primary text-white rounded-2xl text-xs font-black hover:bg-primary/90 disabled:opacity-50 shadow-xl shadow-primary/25 transition-all"
                  >
                    {saving ? 'Creando conector...' : 'Crear Webhook'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </AppLayout>
  );
}
