import API_URL from '../config/api';
import React, { useState, useEffect } from 'react';
import { AppLayout } from '../components/AppLayout';
import { useAuth } from '../contexts/AuthContext';
import { motion, AnimatePresence } from 'framer-motion';
import {
  BuildingIcon, UsersIcon, BrainIcon, HardDriveIcon, AlertTriangleIcon,
  CheckCircleIcon, XCircleIcon, RefreshCwIcon, PlusIcon, ChevronDownIcon,
  ShieldCheckIcon, TrendingUpIcon, ActivityIcon, ClockIcon, TrashIcon,
  PauseCircleIcon, PlayCircleIcon, ChevronRightIcon, BarChart3Icon,
  CalendarIcon, ServerIcon, GlobeIcon, ZapIcon, EyeIcon
} from 'lucide-react';

// ── Plan badge colors ─────────────────────────────────────────────────────────
const PLAN_STYLES: Record<string, { bg: string; text: string }> = {
  trial:      { bg: 'bg-amber-500/15',  text: 'text-amber-500'  },
  starter:    { bg: 'bg-sky-500/15',    text: 'text-sky-400'    },
  business:   { bg: 'bg-indigo-500/15', text: 'text-indigo-400' },
  enterprise: { bg: 'bg-emerald-500/15',text: 'text-emerald-400'},
};

function PlanBadge({ plan }: { plan: string }) {
  const s = PLAN_STYLES[plan] || { bg: 'bg-slate-500/15', text: 'text-slate-400' };
  return (
    <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded ${s.bg} ${s.text}`}>
      {plan}
    </span>
  );
}

// ── Stat card ─────────────────────────────────────────────────────────────────
function StatCard({
  label, value, sub, icon: Icon, color = 'text-primary', trend
}: { label: string; value: string | number; sub?: string; icon: any; color?: string; trend?: 'up' | 'down' | 'warn' }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className="bg-white dark:bg-surface border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex items-start gap-4 shadow-sm"
    >
      <div className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${color.replace('text-', 'bg-')}/10`}>
        <Icon className={`w-6 h-6 ${color}`} />
      </div>
      <div className="min-w-0">
        <p className="text-sm text-textMuted font-medium">{label}</p>
        <p className="text-2xl font-bold text-textMain mt-0.5 tabular-nums">
          {typeof value === 'number' ? value.toLocaleString('es-AR') : value}
        </p>
        {sub && <p className="text-xs text-textMuted mt-0.5">{sub}</p>}
      </div>
      {trend && (
        <div className={`ml-auto text-xs font-bold px-2 py-1 rounded-lg ${
          trend === 'up'   ? 'bg-emerald-500/10 text-emerald-500' :
          trend === 'warn' ? 'bg-amber-500/10 text-amber-500' :
                             'bg-red-500/10 text-red-500'
        }`}>
          {trend === 'up' ? '↑' : trend === 'warn' ? '⚠' : '↓'}
        </div>
      )}
    </motion.div>
  );
}

// ── Create Tenant Modal ───────────────────────────────────────────────────────
function CreateTenantModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const { apiFetch } = useAuth();
  const [form, setForm] = useState({ nombre: '', slug: '', plan: 'trial', ia_engine: 'cloud', color_marca: '#4F46E5' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleCreate = async () => {
    if (!form.nombre.trim()) { setError('El nombre es obligatorio.'); return; }
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch(`${API_URL}/api/admin/tenants`, {
        method: 'POST', body: JSON.stringify(form)
      });
      if (res.ok) { onCreated(); onClose(); }
      else { const d = await res.json(); setError(d.detail || 'Error al crear.'); }
    } catch { setError('Error de red.'); }
    setLoading(false);
  };

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
        className="w-full max-w-md bg-white dark:bg-surface rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 overflow-hidden"
      >
        <div className="p-6 border-b border-slate-200 dark:border-slate-700">
          <h2 className="text-lg font-bold text-textMain flex items-center gap-2">
            <PlusIcon className="w-5 h-5 text-primary" /> Nueva Empresa
          </h2>
        </div>
        <div className="p-6 space-y-4">
          {error && <p className="text-sm text-red-500 bg-red-500/10 px-3 py-2 rounded-lg">{error}</p>}
          {[
            { label: 'Nombre de la empresa *', key: 'nombre', placeholder: 'Toyota Argentina' },
            { label: 'Slug (URL amigable)', key: 'slug', placeholder: 'toyota-arg' },
          ].map(({ label, key, placeholder }) => (
            <div key={key}>
              <label className="text-sm font-semibold text-textMain mb-1.5 block">{label}</label>
              <input type="text" value={(form as any)[key]} onChange={e => setForm(p => ({ ...p, [key]: e.target.value }))}
                placeholder={placeholder}
                className="w-full px-3 py-2.5 bg-slate-50 dark:bg-background border border-slate-200 dark:border-slate-700 rounded-lg text-sm text-textMain focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary"
              />
            </div>
          ))}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-sm font-semibold text-textMain mb-1.5 block">Plan</label>
              <select value={form.plan} onChange={e => setForm(p => ({ ...p, plan: e.target.value }))}
                className="w-full px-3 py-2.5 bg-slate-50 dark:bg-background border border-slate-200 dark:border-slate-700 rounded-lg text-sm text-textMain focus:outline-none focus:border-primary">
                {['trial', 'starter', 'business', 'enterprise'].map(p => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-sm font-semibold text-textMain mb-1.5 block">Motor IA</label>
              <select value={form.ia_engine} onChange={e => setForm(p => ({ ...p, ia_engine: e.target.value }))}
                className="w-full px-3 py-2.5 bg-slate-50 dark:bg-background border border-slate-200 dark:border-slate-700 rounded-lg text-sm text-textMain focus:outline-none focus:border-primary">
                <option value="cloud">Cloud</option>
                <option value="local">Local</option>
              </select>
            </div>
          </div>
          <div>
            <label className="text-sm font-semibold text-textMain mb-1.5 block">Color de marca</label>
            <div className="flex items-center gap-3">
              <input type="color" value={form.color_marca} onChange={e => setForm(p => ({ ...p, color_marca: e.target.value }))}
                className="w-10 h-10 rounded-lg border border-slate-300 cursor-pointer" />
              <input type="text" value={form.color_marca} onChange={e => setForm(p => ({ ...p, color_marca: e.target.value }))}
                className="flex-1 px-3 py-2.5 bg-slate-50 dark:bg-background border border-slate-200 dark:border-slate-700 rounded-lg text-sm font-mono text-textMain focus:outline-none focus:border-primary" />
            </div>
          </div>
        </div>
        <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-700 flex justify-end gap-3">
          <button onClick={onClose} className="px-4 py-2 text-sm font-semibold text-textMuted hover:text-textMain transition-colors">Cancelar</button>
          <button onClick={handleCreate} disabled={loading}
            className="px-6 py-2 bg-primary hover:bg-primary/90 text-white text-sm font-bold rounded-xl transition-all flex items-center gap-2 disabled:opacity-60">
            {loading && <RefreshCwIcon className="w-4 h-4 animate-spin" />}
            Crear Empresa
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}

// ── Main Admin Panel Page ─────────────────────────────────────────────────────
export function AdminPanelPage() {
  const { apiFetch } = useAuth();
  const [metrics, setMetrics] = useState<any>(null);
  const [tenants, setTenants] = useState<any[]>([]);
  const [logs, setLogs] = useState<any[]>([]);
  const [healthData, setHealthData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'metrics' | 'empresas' | 'logs'>('metrics');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [actionLoading, setActionLoading] = useState<number | null>(null);
  const [selectedTenant, setSelectedTenant] = useState<any | null>(null);

  const fetchAll = async () => {
    setLoading(true);
    try {
      const [mRes, tRes, lRes, hRes] = await Promise.all([
        apiFetch(`${API_URL}/api/admin/metrics`),
        apiFetch(`${API_URL}/api/admin/tenants?limit=50`),
        apiFetch(`${API_URL}/api/admin/logs?limit=50`),
        fetch(`${API_URL}/health`),
      ]);
      if (mRes.ok) setMetrics(await mRes.json());
      if (tRes.ok) setTenants(await tRes.json());
      if (lRes.ok) setLogs(await lRes.json());
      setHealthData(await hRes.json());
    } catch (e) { console.error(e); }
    setLoading(false);
  };

  useEffect(() => { fetchAll(); }, []);

  const doTenantAction = async (tenantId: number, action: 'suspend' | 'activate' | 'extend-trial') => {
    setActionLoading(tenantId);
    try {
      await apiFetch(`${API_URL}/api/admin/tenants/${tenantId}/${action}`, { method: 'POST' });
      await fetchAll();
    } catch { }
    setActionLoading(null);
  };

  const TABS = [
    { id: 'metrics',  label: 'Dashboard', icon: BarChart3Icon },
    { id: 'empresas', label: 'Empresas',   icon: BuildingIcon  },
    { id: 'logs',     label: 'Auditoría',  icon: ActivityIcon  },
  ] as const;

  return (
    <AppLayout breadcrumb="Inicio / Panel Master Admin" showChat={false}>
      <div className="flex flex-col gap-6 max-w-7xl mx-auto pb-12">

        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-6">
          <div>
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center shadow-lg shadow-indigo-500/30">
                <ShieldCheckIcon className="w-5 h-5 text-white" />
              </div>
              <div>
                <h1 className="text-2xl font-bold text-textMain">Panel Master Admin</h1>
                <p className="text-xs text-textMuted">Control global de todas las empresas BizLens AI</p>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button onClick={fetchAll} disabled={loading}
              className="flex items-center gap-2 px-4 py-2 text-sm font-semibold text-textMuted hover:text-textMain border border-slate-200 dark:border-slate-700 rounded-xl transition-colors hover:bg-slate-50 dark:hover:bg-slate-800">
              <RefreshCwIcon className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              Actualizar
            </button>
            <button onClick={() => setShowCreateModal(true)}
              className="flex items-center gap-2 px-5 py-2 bg-primary hover:bg-primary/90 text-white text-sm font-bold rounded-xl transition-all shadow-md shadow-primary/25">
              <PlusIcon className="w-4 h-4" /> Nueva Empresa
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 bg-slate-100 dark:bg-slate-800/60 p-1 rounded-xl w-fit">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button key={id} onClick={() => setActiveTab(id)}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-all ${
                activeTab === id
                  ? 'bg-white dark:bg-surface text-textMain shadow-sm'
                  : 'text-textMuted hover:text-textMain'
              }`}>
              <Icon className="w-4 h-4" />{label}
            </button>
          ))}
        </div>

        {loading && (
          <div className="flex items-center justify-center py-20">
            <div className="w-10 h-10 border-4 border-primary/20 border-t-primary rounded-full animate-spin" />
          </div>
        )}

        {/* ── TAB: DASHBOARD ── */}
        {!loading && activeTab === 'metrics' && metrics && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-6">

            {/* Alert: trials expiring */}
            {metrics.tenants.trials_expirando_7d > 0 && (
              <div className="flex items-center gap-3 bg-amber-500/10 border border-amber-500/30 rounded-xl px-5 py-3">
                <AlertTriangleIcon className="w-5 h-5 text-amber-500 shrink-0" />
                <p className="text-sm font-semibold text-amber-600 dark:text-amber-400">
                  {metrics.tenants.trials_expirando_7d} empresa{metrics.tenants.trials_expirando_7d !== 1 ? 's' : ''} en trial vence{metrics.tenants.trials_expirando_7d === 1 ? '' : 'n'} en los próximos 7 días.
                </p>
              </div>
            )}

            {/* Stat Grid */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <StatCard label="Empresas activas" value={metrics.tenants.activos} sub={`${metrics.tenants.total} total`} icon={BuildingIcon} color="text-indigo-500" />
              <StatCard label="Usuarios totales" value={metrics.usuarios.total} sub={`${metrics.usuarios.activos} activos`} icon={UsersIcon} color="text-sky-500" />
              <StatCard label="Consultas IA hoy" value={metrics.ia.queries_hoy} sub={`${metrics.ia.queries_mes.toLocaleString('es-AR')} este mes`} icon={BrainIcon} color="text-violet-500" />
              <StatCard label="Errores (24h)" value={metrics.sistema.errores_24h} icon={AlertTriangleIcon} color={metrics.sistema.errores_24h > 10 ? 'text-red-500' : 'text-emerald-500'} trend={metrics.sistema.errores_24h > 10 ? 'down' : 'up'} />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <StatCard label="Archivos almacenados" value={metrics.archivos.total} sub={`${metrics.archivos.total_gb} GB`} icon={HardDriveIcon} color="text-teal-500" />
              <StatCard label="Cloud vs Local" value={`${metrics.ia.cloud_tenants} / ${metrics.ia.local_tenants}`} sub="empresas usando Cloud / IA Local" icon={ServerIcon} color="text-amber-500" />
              <StatCard label="Trials activos" value={metrics.tenants.trial} sub={`${metrics.tenants.trials_expirando_7d} vencen pronto`} icon={ClockIcon} color="text-orange-500" trend={metrics.tenants.trials_expirando_7d > 0 ? 'warn' : undefined} />
            </div>

            {/* Distribución por plan */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white dark:bg-surface border border-slate-200 dark:border-slate-800 rounded-2xl p-6">
                <h3 className="text-base font-bold text-textMain mb-4 flex items-center gap-2">
                  <BarChart3Icon className="w-4 h-4 text-primary" /> Distribución por Plan
                </h3>
                <div className="space-y-3">
                  {Object.entries(metrics.tenants.por_plan).map(([plan, count]: [string, any]) => {
                    const total = metrics.tenants.total || 1;
                    const pct = Math.round((count / total) * 100);
                    const s = PLAN_STYLES[plan] || { bg: 'bg-slate-500/15', text: 'text-slate-400' };
                    return (
                      <div key={plan}>
                        <div className="flex justify-between text-sm mb-1.5">
                          <span className={`font-bold capitalize ${s.text}`}>{plan}</span>
                          <span className="text-textMuted font-semibold">{count} empresa{count !== 1 ? 's' : ''} ({pct}%)</span>
                        </div>
                        <div className="h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                          <motion.div
                            initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 0.8 }}
                            className={`h-full rounded-full ${s.text.replace('text-', 'bg-')}`}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Top tenants por uso */}
              <div className="bg-white dark:bg-surface border border-slate-200 dark:border-slate-800 rounded-2xl p-6">
                <h3 className="text-base font-bold text-textMain mb-4 flex items-center gap-2">
                  <ZapIcon className="w-4 h-4 text-violet-500" /> Top Empresas por Consultas IA
                </h3>
                {metrics.ia.top_tenants.length === 0 ? (
                  <p className="text-sm text-textMuted text-center py-6">Sin consultas este mes aún.</p>
                ) : (
                  <div className="space-y-3">
                    {metrics.ia.top_tenants.map((t: any, i: number) => (
                      <div key={i} className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <span className="w-6 h-6 rounded-full bg-primary/10 flex items-center justify-center text-xs font-bold text-primary">{i + 1}</span>
                          <span className="text-sm font-semibold text-textMain">{t.nombre}</span>
                        </div>
                        <span className="text-sm font-bold text-violet-500">{t.queries.toLocaleString('es-AR')} consultas</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* ── Infrastructure Status Panel ── */}
            {healthData && (
              <div className="bg-white dark:bg-surface border border-slate-200 dark:border-slate-800 rounded-2xl p-6">
                <h3 className="text-base font-bold text-textMain mb-4 flex items-center gap-2">
                  <ServerIcon className="w-4 h-4 text-emerald-500" />
                  Estado de Infraestructura
                  <span className={`ml-auto text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full ${
                    healthData.overall === 'ok' ? 'bg-emerald-500/15 text-emerald-500' : 'bg-amber-500/15 text-amber-500'
                  }`}>
                    {healthData.overall === 'ok' ? '✓ Operativo' : '⚠ Degradado'}
                  </span>
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {([
                    { key: 'postgresql', label: 'PostgreSQL',        icon: '🗄️' },
                    { key: 'redis',      label: 'Redis Broker',       icon: '⚡' },
                    { key: 'celery',     label: 'Celery Workers',     icon: '⚙️' },
                  ] as const).map(({ key, label, icon }) => {
                    const check = healthData.checks?.[key];
                    const isOk   = check?.status === 'ok';
                    const isWarn = check?.status === 'no_workers' || check?.status === 'unavailable';
                    return (
                      <div key={key} className={`rounded-xl p-3.5 border ${
                        isOk   ? 'border-emerald-500/30 bg-emerald-500/5' :
                        isWarn ? 'border-amber-500/30 bg-amber-500/5' :
                                 'border-red-500/30 bg-red-500/5'
                      }`}>
                        <div className="flex items-center gap-2 mb-1">
                          <span className="text-base">{icon}</span>
                          <span className="text-xs font-bold text-textMain">{label}</span>
                          <div className={`ml-auto w-2 h-2 rounded-full ${
                            isOk ? 'bg-emerald-500 animate-pulse' : isWarn ? 'bg-amber-500' : 'bg-red-500'
                          }`} />
                        </div>
                        <p className={`text-[11px] font-semibold ${
                          isOk   ? 'text-emerald-600 dark:text-emerald-400' :
                          isWarn ? 'text-amber-600 dark:text-amber-400' :
                                   'text-red-600 dark:text-red-400'
                        }`}>
                          {isOk
                            ? key === 'celery'
                              ? `${check.workers} worker${check.workers !== 1 ? 's' : ''} activo${check.workers !== 1 ? 's' : ''}`
                              : key === 'redis' ? `Redis ${check.version}` : 'Conectado'
                            : check?.status === 'no_workers' ? 'Sin workers — modo síncrono'
                            : check?.status === 'unavailable' ? 'No disponible'
                            : (check?.detail || 'Error').slice(0, 45)
                          }
                        </p>
                      </div>
                    );
                  })}
                </div>
                <p className="text-[10px] text-textMuted mt-3 text-right">
                  {healthData.version} · {new Date(healthData.timestamp).toLocaleTimeString('es-AR')}
                </p>
              </div>
            )}
          </motion.div>
        )}

        {/* ── TAB: EMPRESAS ── */}
        {!loading && activeTab === 'empresas' && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4">
            <div className="bg-white dark:bg-surface border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
              <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <h3 className="font-bold text-textMain">{tenants.length} empresas registradas</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
                      {['Empresa', 'Plan', 'Motor IA', 'Usuarios', 'Consultas IA/mes', 'Estado', 'Acciones'].map(h => (
                        <th key={h} className="text-left px-5 py-3 text-xs font-bold text-textMuted uppercase tracking-wider">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {tenants.map(t => (
                      <tr key={t.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                        <td className="px-5 py-4">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                              style={{ backgroundColor: t.color_marca || '#4F46E5' }}>
                              <BuildingIcon className="w-4 h-4 text-white" />
                            </div>
                            <div>
                              <p className="font-semibold text-textMain">{t.nombre}</p>
                              <p className="text-xs text-textMuted">{t.slug || `tenant-${t.id}`}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-5 py-4"><PlanBadge plan={t.plan} /></td>
                        <td className="px-5 py-4">
                          <span className={`text-xs font-semibold flex items-center gap-1 ${t.ia_engine === 'local' ? 'text-amber-500' : 'text-sky-500'}`}>
                            {t.ia_engine === 'local' ? <ServerIcon className="w-3 h-3" /> : <GlobeIcon className="w-3 h-3" />}
                            {t.ia_engine}
                          </span>
                        </td>
                        <td className="px-5 py-4 font-mono text-textMain">{t.usuarios}</td>
                        <td className="px-5 py-4 font-mono text-violet-500 font-semibold">{t.queries_mes.toLocaleString('es-AR')}</td>
                        <td className="px-5 py-4">
                          {t.activo
                            ? <span className="flex items-center gap-1 text-emerald-500 text-xs font-bold"><CheckCircleIcon className="w-3.5 h-3.5" />Activo</span>
                            : <span className="flex items-center gap-1 text-red-500 text-xs font-bold"><XCircleIcon className="w-3.5 h-3.5" />Suspendido</span>
                          }
                        </td>
                        <td className="px-5 py-4">
                          <div className="flex items-center gap-2">
                            {actionLoading === t.id
                              ? <RefreshCwIcon className="w-4 h-4 animate-spin text-textMuted" />
                              : (
                                <>
                                  {t.activo
                                    ? <button onClick={() => doTenantAction(t.id, 'suspend')} title="Suspender"
                                        className="p-1.5 rounded-lg hover:bg-red-500/10 text-red-500 transition-colors">
                                        <PauseCircleIcon className="w-4 h-4" />
                                      </button>
                                    : <button onClick={() => doTenantAction(t.id, 'activate')} title="Activar"
                                        className="p-1.5 rounded-lg hover:bg-emerald-500/10 text-emerald-500 transition-colors">
                                        <PlayCircleIcon className="w-4 h-4" />
                                      </button>
                                  }
                                  <button onClick={() => doTenantAction(t.id, 'extend-trial')} title="+7 días trial"
                                    className="p-1.5 rounded-lg hover:bg-amber-500/10 text-amber-500 transition-colors">
                                    <CalendarIcon className="w-4 h-4" />
                                  </button>
                                </>
                              )
                            }
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </motion.div>
        )}

        {/* ── TAB: LOGS ── */}
        {!loading && activeTab === 'logs' && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}
            className="bg-white dark:bg-surface border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="font-bold text-textMain">Auditoría Global — Últimas {logs.length} acciones</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
                    {['Timestamp', 'Usuario', 'Acción', 'Método', 'Status', 'IP', 'Duración'].map(h => (
                      <th key={h} className="text-left px-4 py-3 text-xs font-bold text-textMuted uppercase tracking-wider">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {logs.map(log => (
                    <tr key={log.id} className={`hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors ${log.status_code >= 500 ? 'bg-red-500/5' : log.status_code >= 400 ? 'bg-amber-500/5' : ''}`}>
                      <td className="px-4 py-3 text-xs font-mono text-textMuted whitespace-nowrap">{log.timestamp}</td>
                      <td className="px-4 py-3 text-xs font-semibold text-textMain max-w-[140px] truncate">{log.user_email || '—'}</td>
                      <td className="px-4 py-3 text-xs text-textMain max-w-[200px] truncate font-mono">{log.action}</td>
                      <td className="px-4 py-3">
                        <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                          log.method === 'GET'    ? 'bg-sky-500/10 text-sky-500'     :
                          log.method === 'POST'   ? 'bg-emerald-500/10 text-emerald-500' :
                          log.method === 'PUT'    ? 'bg-amber-500/10 text-amber-500' :
                          log.method === 'DELETE' ? 'bg-red-500/10 text-red-500'     :
                          'bg-slate-500/10 text-slate-500'
                        }`}>{log.method}</span>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`text-xs font-bold ${log.status_code >= 500 ? 'text-red-500' : log.status_code >= 400 ? 'text-amber-500' : 'text-emerald-500'}`}>
                          {log.status_code}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs font-mono text-textMuted">{log.ip_address}</td>
                      <td className="px-4 py-3 text-xs text-textMuted">{log.details}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </motion.div>
        )}
      </div>

      {/* Create Tenant Modal */}
      <AnimatePresence>
        {showCreateModal && (
          <CreateTenantModal onClose={() => setShowCreateModal(false)} onCreated={fetchAll} />
        )}
      </AnimatePresence>
    </AppLayout>
  );
}
