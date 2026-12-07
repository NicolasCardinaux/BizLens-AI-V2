import API_URL from '../config/api';
import React, { useState, useEffect, useRef } from 'react';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import {
  LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
  AreaChart, Area,
} from 'recharts';
import { apiGet } from '../services/api';
import { AppLayout } from '../components/AppLayout';
import { useAuth } from '../contexts/AuthContext';
import {
  ActivityIcon, AlertTriangleIcon, ZapIcon, CheckCircle2Icon, DownloadIcon,
  WifiIcon, XCircleIcon, FilterIcon, RefreshCwIcon, ClockIcon, ServerIcon,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

// ─── Types ───────────────────────────────────────────────────────────────────

interface LogItem {
  id: number;
  action: string;
  user_email: string | null;
  endpoint: string | null;
  method: string | null;
  status_code: number | null;
  ip_address: string | null;
  details: string | null;
  timestamp: string;
}

interface LogsResponse {
  items: LogItem[];
  total: number;
  page: number;
  pages: number;
}

interface Metrics {
  total_events_24h: number;
  total_errors_24h: number;
  etl_jobs_today: number;
  success_rate_pct: number;
  archivos_procesados_total: number;
  events_by_hour: { hour: string; events: number }[];
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function getEventIcon(log: LogItem): string {
  if (log.status_code && log.status_code >= 500) return '🔴';
  if (log.status_code && log.status_code >= 400) return '🟠';
  if (log.action?.toLowerCase().includes('etl') || log.action?.toLowerCase().includes('carga')) return '⚡';
  if (log.action?.toLowerCase().includes('login') || log.action?.toLowerCase().includes('auth')) return '🔐';
  if (log.action?.toLowerCase().includes('config') || log.action?.toLowerCase().includes('ia')) return '⚙️';
  if (log.action?.toLowerCase().includes('export')) return '📤';
  return '✅';
}

function getStatusColor(status: number | null): string {
  if (!status) return '#64748b';
  if (status >= 500) return '#ef4444';
  if (status >= 400) return '#f97316';
  if (status >= 300) return '#eab308';
  return '#22c55e';
}

function getMethodColor(method: string | null): string {
  switch (method?.toUpperCase()) {
    case 'GET':    return 'text-emerald-500 bg-emerald-500/10';
    case 'POST':   return 'text-blue-500 bg-blue-500/10';
    case 'PUT':    return 'text-amber-500 bg-amber-500/10';
    case 'DELETE': return 'text-red-500 bg-red-500/10';
    case 'PATCH':  return 'text-purple-500 bg-purple-500/10';
    default:       return 'text-slate-400 bg-slate-400/10';
  }
}

function formatTs(ts: string): string {
  try {
    const d = new Date(ts);
    return d.toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'medium' });
  } catch { return ts; }
}

// ─── Stat Card ────────────────────────────────────────────────────────────────

function StatCard({
  label, value, sub, icon: Icon, colorClass, trend,
}: {
  label: string;
  value: string | number;
  sub?: string;
  icon: React.ElementType;
  colorClass: string;
  trend?: 'up' | 'down' | 'neutral';
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="bg-white dark:bg-surface border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm relative overflow-hidden hover:shadow-md transition-shadow"
    >
      <div className={`absolute top-0 right-0 w-20 h-20 rounded-bl-[40px] opacity-5 ${colorClass}`} style={{ background: 'currentColor' }} />
      <div className="flex items-start justify-between">
        <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${colorClass} bg-current/10`}>
          <Icon className="w-5 h-5" style={{ color: 'inherit' }} />
        </div>
        {trend && (
          <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${
            trend === 'up' ? 'bg-emerald-100 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-400'
            : trend === 'down' ? 'bg-red-100 text-red-600 dark:bg-red-500/20 dark:text-red-400'
            : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
          }`}>
            {trend === 'up' ? '↑' : trend === 'down' ? '↓' : '→'}
          </span>
        )}
      </div>
      <div className="mt-3">
        <div className={`text-3xl font-bold tabular-nums ${colorClass}`}>{value}</div>
        <div className="text-sm text-textMuted mt-1 font-medium">{label}</div>
        {sub && <div className="text-xs text-slate-400 mt-0.5">{sub}</div>}
      </div>
    </motion.div>
  );
}

// ─── Live Feed Badge ──────────────────────────────────────────────────────────

function LiveBadge({ connected }: { connected: boolean }) {
  return (
    <div className="flex items-center gap-1.5">
      <span className={`relative flex h-2.5 w-2.5 ${connected ? '' : 'opacity-50'}`}>
        {connected && <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />}
        <span className={`relative inline-flex rounded-full h-2.5 w-2.5 ${connected ? 'bg-emerald-500' : 'bg-slate-500'}`} />
      </span>
      <span className={`text-xs font-bold ${connected ? 'text-emerald-500' : 'text-slate-500'}`}>
        {connected ? 'EN VIVO' : 'DESCONECTADO'}
      </span>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function HistorialLogsPage() {
  const { apiFetch } = useAuth();
  const [filters, setFilters] = useState({
    action: '', user_email: '', start_date: '', end_date: '', severity: '',
  });
  const [page, setPage] = useState(0);
  const [liveEvents, setLiveEvents] = useState<LogItem[]>([]);
  const [wsConnected, setWsConnected] = useState(false);
  const [showLive, setShowLive] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);
  const limit = 50;

  // ── Metrics ──────────────────────────────────────────────────────────────────
  const { data: metrics, isLoading: metricsLoading, refetch: refetchMetrics } = useQuery<Metrics>({
    queryKey: ['logs-metrics'],
    queryFn: () => apiGet('/api/logs/metrics'),
    refetchInterval: 30_000,
  });

  // ── Logs ──────────────────────────────────────────────────────────────────────
  const queryParams = new URLSearchParams({
    skip: String(page * limit),
    limit: String(limit),
    ...(filters.action     && { action: filters.action }),
    ...(filters.user_email && { user_email: filters.user_email }),
    ...(filters.start_date && { start_date: filters.start_date }),
    ...(filters.end_date   && { end_date: filters.end_date }),
    ...(filters.severity   && { severity: filters.severity }),
  });

  const { data: logsData, isLoading, refetch } = useQuery<LogsResponse>({
    queryKey: ['logs', filters, page],
    queryFn: () => apiGet<LogsResponse>(`/api/logs?${queryParams}`),
    placeholderData: keepPreviousData,
  });

  // ── P95 latency (computed from events_by_hour as proxy) ───────────────────
  const p95 = (() => {
    if (!metrics?.events_by_hour?.length) return null;
    const sorted = [...metrics.events_by_hour].map(e => e.events).sort((a, b) => a - b);
    const idx = Math.ceil(sorted.length * 0.95) - 1;
    return sorted[idx];
  })();

  // ── WebSocket live feed ───────────────────────────────────────────────────
  useEffect(() => {
    if (!showLive) return;
    const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
    const host  = window.location.hostname;
    const port  = '8000';
    const ws = new WebSocket(`${proto}://${host}:${port}/api/logs/live`);
    ws.onopen    = () => setWsConnected(true);
    ws.onclose   = () => setWsConnected(false);
    ws.onerror   = () => setWsConnected(false);
    ws.onmessage = (e) => {
      try {
        const msg = JSON.parse(e.data);
        if (msg.type === 'event') {
          setLiveEvents(prev => [msg.data, ...prev].slice(0, 30));
        }
      } catch { /* */ }
    };
    wsRef.current = ws;
    return () => { ws.close(); setWsConnected(false); };
  }, [showLive]);

  // ── CSV export (authenticated) ────────────────────────────────────────────
  const handleExport = async () => {
    setIsExporting(true);
    try {
      const params = new URLSearchParams();
      if (filters.action)     params.set('action',     filters.action);
      if (filters.user_email) params.set('user_email', filters.user_email);
      if (filters.start_date) params.set('start_date', filters.start_date);
      if (filters.end_date)   params.set('end_date',   filters.end_date);
      if (filters.severity)   params.set('severity',   filters.severity);

      const res = await apiFetch(`${API_URL}/api/logs/export?${params}`);
      if (!res.ok) throw new Error('Export failed');

      const blob = await res.blob();
      const url  = URL.createObjectURL(blob);
      const a    = document.createElement('a');
      a.href     = url;
      a.download = `bizlens-logs-${new Date().toISOString().slice(0,10)}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (e) { console.error('CSV export error:', e); }
    setIsExporting(false);
  };

  const hasFilters = Object.values(filters).some(Boolean);

  return (
    <AppLayout breadcrumb="Inicio / Audit & Observabilidad" showChat={false}>
      <div className="flex flex-col gap-6 max-w-7xl mx-auto pb-12">

        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-6">
          <div>
            <h1 className="text-2xl font-bold text-textMain flex items-center gap-3">
              <div className="w-10 h-10 bg-indigo-500/10 rounded-xl flex items-center justify-center">
                <ActivityIcon className="w-5 h-5 text-indigo-500" />
              </div>
              Audit &amp; Observabilidad
            </h1>
            <p className="text-sm text-textMuted mt-2">
              Monitoreo en tiempo real del sistema BizLens — eventos, errores y pipeline ETL.
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <LiveBadge connected={wsConnected} />
            <button
              onClick={() => setShowLive(v => !v)}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold border transition-all ${
                showLive
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                  : 'border-slate-200 dark:border-slate-700 text-textMuted hover:text-textMain hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <WifiIcon className="w-4 h-4" />
              {showLive ? 'Ocultar Feed' : 'Feed en Vivo'}
            </button>
            <button
              onClick={handleExport}
              disabled={isExporting}
              className="flex items-center gap-2 px-4 py-2 bg-indigo-500 hover:bg-indigo-600 text-white rounded-xl text-sm font-bold shadow-md shadow-indigo-500/20 transition-all disabled:opacity-60"
            >
              {isExporting ? <RefreshCwIcon className="w-4 h-4 animate-spin" /> : <DownloadIcon className="w-4 h-4" />}
              {isExporting ? 'Exportando...' : 'Exportar CSV'}
            </button>
          </div>
        </div>

        {/* ── Metric Cards ── */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          <StatCard
            label="Eventos (24h)"
            value={metricsLoading ? '…' : (metrics?.total_events_24h ?? 0)}
            icon={ActivityIcon}
            colorClass="text-indigo-500"
            sub="Últimas 24 horas"
          />
          <StatCard
            label="Errores (24h)"
            value={metricsLoading ? '…' : (metrics?.total_errors_24h ?? 0)}
            icon={AlertTriangleIcon}
            colorClass="text-red-500"
            sub="4xx / 5xx"
            trend={(metrics?.total_errors_24h ?? 0) > 0 ? 'down' : 'neutral'}
          />
          <StatCard
            label="ETL Jobs Hoy"
            value={metricsLoading ? '…' : (metrics?.etl_jobs_today ?? 0)}
            icon={ZapIcon}
            colorClass="text-cyan-500"
            sub="Desde medianoche"
          />
          <StatCard
            label="Success Rate"
            value={metricsLoading ? '…' : `${metrics?.success_rate_pct ?? 100}%`}
            icon={CheckCircle2Icon}
            colorClass="text-emerald-500"
            sub={`${metrics?.archivos_procesados_total ?? 0} archivos procesados`}
            trend={(metrics?.success_rate_pct ?? 100) >= 95 ? 'up' : 'down'}
          />
          <StatCard
            label="P95 Actividad"
            value={metricsLoading ? '…' : (p95 !== null ? `${p95} ev/h` : '—')}
            icon={ClockIcon}
            colorClass="text-amber-500"
            sub="Percentil 95 / hora"
          />
        </div>

        {/* ── Activity Chart + Live Feed ── */}
        <div className={`grid gap-4 ${showLive ? 'grid-cols-1 lg:grid-cols-3' : 'grid-cols-1'}`}>
          <div className={`bg-white dark:bg-surface border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm ${showLive ? 'lg:col-span-2' : ''}`}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-textMain flex items-center gap-2">
                <ActivityIcon className="w-4 h-4 text-indigo-500" />
                Actividad — Últimas 24 horas
              </h3>
              <button onClick={() => refetchMetrics()} className="p-1.5 text-textMuted hover:text-primary rounded-lg transition-colors"><RefreshCwIcon className="w-4 h-4" /></button>
            </div>
            <ResponsiveContainer width="100%" height={180}>
              <AreaChart data={metrics?.events_by_hour ?? []} margin={{ top: 0, right: 4, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#818cf8" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#818cf8" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.08)" />
                <XAxis dataKey="hour" tick={{ fill: '#64748b', fontSize: 10 }} tickLine={false} />
                <YAxis tick={{ fill: '#64748b', fontSize: 10 }} tickLine={false} axisLine={false} />
                <Tooltip
                  contentStyle={{ background: '#1e293b', border: '1px solid rgba(148,163,184,0.2)', borderRadius: 8, fontSize: 12 }}
                  labelStyle={{ color: '#94a3b8' }}
                  itemStyle={{ color: '#818cf8' }}
                />
                <Area type="monotone" dataKey="events" stroke="#818cf8" strokeWidth={2} fill="url(#areaGrad)" dot={false} activeDot={{ r: 4, fill: '#818cf8' }} />
              </AreaChart>
            </ResponsiveContainer>
          </div>

          {/* Live Feed */}
          <AnimatePresence>
            {showLive && (
              <motion.div initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 20 }}
                className="bg-white dark:bg-surface border border-emerald-200 dark:border-emerald-500/30 rounded-2xl p-5 shadow-sm flex flex-col">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-sm font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-2">
                    <ServerIcon className="w-4 h-4" />
                    Feed en Vivo
                  </h3>
                  <LiveBadge connected={wsConnected} />
                </div>
                <div className="flex-1 overflow-y-auto space-y-2 max-h-48">
                  {liveEvents.length === 0 ? (
                    <div className="text-center py-8 text-textMuted text-sm">
                      <WifiIcon className="w-8 h-8 mx-auto mb-2 opacity-20" />
                      <p>Esperando eventos…</p>
                    </div>
                  ) : liveEvents.map((ev, i) => (
                    <motion.div key={ev.id ?? i} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }}
                      className="flex items-start gap-2 p-2 rounded-lg bg-slate-50 dark:bg-slate-800/30">
                      <span className="text-sm mt-0.5">{getEventIcon(ev)}</span>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-semibold text-textMain truncate">{ev.action}</p>
                        <p className="text-[10px] text-textMuted">{ev.user_email ?? 'Sistema'} · {formatTs(ev.timestamp)}</p>
                      </div>
                      {ev.status_code && (
                        <span className="text-[10px] font-bold shrink-0" style={{ color: getStatusColor(ev.status_code) }}>
                          {ev.status_code}
                        </span>
                      )}
                    </motion.div>
                  ))}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* ── Filters ── */}
        <div className="bg-white dark:bg-surface border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm">
          <div className="flex flex-wrap gap-3 items-center">
            <div className="flex items-center gap-2 text-sm font-bold text-textMuted">
              <FilterIcon className="w-4 h-4" />Filtros:
            </div>
            <input
              placeholder="Acción…"
              value={filters.action}
              onChange={e => { setFilters(f => ({ ...f, action: e.target.value })); setPage(0); }}
              className="px-3 py-1.5 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:border-primary text-textMain placeholder:text-slate-400"
            />
            <input
              placeholder="Email usuario…"
              value={filters.user_email}
              onChange={e => { setFilters(f => ({ ...f, user_email: e.target.value })); setPage(0); }}
              className="px-3 py-1.5 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:border-primary text-textMain placeholder:text-slate-400"
            />
            <input
              type="datetime-local"
              value={filters.start_date}
              onChange={e => { setFilters(f => ({ ...f, start_date: e.target.value })); setPage(0); }}
              className="px-3 py-1.5 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:border-primary text-textMain [color-scheme:light] dark:[color-scheme:dark]"
            />
            <input
              type="datetime-local"
              value={filters.end_date}
              onChange={e => { setFilters(f => ({ ...f, end_date: e.target.value })); setPage(0); }}
              className="px-3 py-1.5 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:border-primary text-textMain [color-scheme:light] dark:[color-scheme:dark]"
            />
            <select
              value={filters.severity}
              onChange={e => { setFilters(f => ({ ...f, severity: e.target.value })); setPage(0); }}
              className="px-3 py-1.5 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:border-primary text-textMain cursor-pointer"
            >
              <option value="">Todos los niveles</option>
              <option value="info">✅ Info (2xx)</option>
              <option value="warning">⚠️ Warning (3xx)</option>
              <option value="error">🔴 Error (4xx/5xx)</option>
            </select>
            <AnimatePresence>
              {hasFilters && (
                <motion.button initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }}
                  onClick={() => { setFilters({ action: '', user_email: '', start_date: '', end_date: '', severity: '' }); setPage(0); }}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-sm text-red-500 border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10 rounded-lg hover:bg-red-100 dark:hover:bg-red-500/20 transition-colors font-medium"
                >
                  <XCircleIcon className="w-3.5 h-3.5" /> Limpiar
                </motion.button>
              )}
            </AnimatePresence>
            <button onClick={() => refetch()} className="ml-auto p-1.5 text-textMuted hover:text-primary transition-colors" title="Actualizar">
              <RefreshCwIcon className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* ── Table ── */}
        <div className="bg-white dark:bg-surface border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/30 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  {['', 'Acción', 'Usuario', 'Endpoint', 'Código', 'IP', 'Timestamp', 'Detalles'].map(h => (
                    <th key={h} className="px-4 py-3 text-left text-xs font-bold text-textMuted uppercase tracking-wider whitespace-nowrap">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/50">
                {isLoading ? (
                  Array.from({ length: 8 }).map((_, i) => (
                    <tr key={i}>
                      {Array.from({ length: 8 }).map((_, j) => (
                        <td key={j} className="px-4 py-3">
                          <div className="h-4 bg-slate-100 dark:bg-slate-800 rounded animate-pulse" style={{ width: j === 0 ? 24 : '70%' }} />
                        </td>
                      ))}
                    </tr>
                  ))
                ) : logsData?.items.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-12 text-center text-textMuted text-sm">
                      📋 No hay logs que coincidan con los filtros seleccionados.
                    </td>
                  </tr>
                ) : logsData?.items.map(log => (
                  <tr
                    key={log.id}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/20 transition-colors group"
                  >
                    <td className="px-4 py-3 text-lg">{getEventIcon(log)}</td>
                    <td className="px-4 py-3 text-sm font-semibold text-textMain max-w-[180px] truncate">{log.action}</td>
                    <td className="px-4 py-3 text-xs text-textMuted max-w-[140px] truncate">{log.user_email ?? <span className="italic opacity-50">Sistema</span>}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        {log.method && (
                          <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded font-mono ${getMethodColor(log.method)}`}>
                            {log.method}
                          </span>
                        )}
                        <span className="text-xs font-mono text-textMuted truncate max-w-[180px]">{log.endpoint ?? '—'}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {log.status_code ? (
                        <span className="text-sm font-bold font-mono" style={{ color: getStatusColor(log.status_code) }}>
                          {log.status_code}
                        </span>
                      ) : '—'}
                    </td>
                    <td className="px-4 py-3 text-xs font-mono text-textMuted">{log.ip_address ?? '—'}</td>
                    <td className="px-4 py-3 text-xs text-textMuted whitespace-nowrap">{formatTs(log.timestamp)}</td>
                    <td className="px-4 py-3 text-xs text-slate-400 max-w-[200px]">
                      <span title={log.details ?? ''}>
                        {(log.details ?? '').slice(0, 50)}{(log.details?.length ?? 0) > 50 ? '…' : ''}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="flex justify-between items-center px-4 py-3 border-t border-slate-100 dark:border-slate-800/50">
            <span className="text-xs text-textMuted">
              {logsData?.total ?? 0} eventos · Página {(logsData?.page ?? 1)} de {logsData?.pages ?? 1}
            </span>
            <div className="flex gap-2">
              <button
                disabled={page === 0}
                onClick={() => setPage(p => Math.max(0, p - 1))}
                className="px-4 py-1.5 text-sm border border-slate-200 dark:border-slate-700 rounded-lg text-textMuted hover:text-textMain disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >← Anterior</button>
              <button
                disabled={page + 1 >= (logsData?.pages ?? 1)}
                onClick={() => setPage(p => p + 1)}
                className="px-4 py-1.5 text-sm border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50 dark:bg-indigo-500/10 rounded-lg text-indigo-600 dark:text-indigo-400 hover:bg-indigo-100 dark:hover:bg-indigo-500/20 disabled:opacity-40 disabled:cursor-not-allowed transition-colors font-medium"
              >Siguiente →</button>
            </div>
          </div>
        </div>

      </div>
    </AppLayout>
  );
}
