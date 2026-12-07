import React, { useState } from 'react';
import { useQuery, useMutation } from '@tanstack/react-query';
import {
  BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid,
  Tooltip, Legend, ResponsiveContainer, RadarChart, Radar,
  PolarGrid, PolarAngleAxis, PolarRadiusAxis,
} from 'recharts';
import { AppLayout } from '../components/AppLayout';
import { apiGet, apiPost } from '../services/api';

// ─── Types ───────────────────────────────────────────────────────────────────

interface ComparativaItem {
  periodo: string;
  valor: number;
  variacion_pct?: number;
  variacion_abs?: number;
}

interface KPISummary {
  kpi: { id: number; nombre: string; icono: string; unidad: string; area: string };
  valor_actual: number | null;
  nivel: string;
  mensaje: string;
  color: string;
}

interface ExecutiveReport {
  tenant: string;
  generado_en: string;
  kpis_resumen: KPISummary[];
  recomendaciones_ia?: string;
  alertas_criticas: KPISummary[];
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

const NIVEL_COLORS: Record<string, string> = {
  verde: '#22c55e', amarillo: '#eab308', rojo: '#ef4444', sin_datos: '#64748b',
};

const TAB_ITEMS = [
  { id: 'overview', label: '🏢 Resumen Ejecutivo', icon: '🏢' },
  { id: 'mom', label: '📅 MoM', icon: '📅' },
  { id: 'qoq', label: '📆 QoQ', icon: '📆' },
  { id: 'yoy', label: '📊 YoY', icon: '📊' },
  { id: 'exportar', label: '⬇️ Exportar', icon: '⬇️' },
];

function formatDate(s: string) {
  try { return new Date(s).toLocaleString('es-AR', { dateStyle: 'medium', timeStyle: 'short' }); }
  catch { return s; }
}

function VariacionBadge({ pct }: { pct?: number }) {
  if (pct === undefined || pct === null) return null;
  const up = pct >= 0;
  return (
    <span style={{
      padding: '2px 8px', borderRadius: 20, fontSize: 11, fontWeight: 700,
      background: up ? 'rgba(34,197,94,0.15)' : 'rgba(239,68,68,0.15)',
      color: up ? '#22c55e' : '#ef4444',
    }}>
      {up ? '▲' : '▼'} {Math.abs(pct).toFixed(1)}%
    </span>
  );
}

// ─── Metric Card ─────────────────────────────────────────────────────────────

function KPICard({ summary }: { summary: KPISummary }) {
  const hue = summary.nivel === 'verde' ? '#22c55e' : summary.nivel === 'amarillo' ? '#eab308' : summary.nivel === 'rojo' ? '#ef4444' : '#64748b';
  return (
    <div style={{
      background: 'linear-gradient(135deg, rgba(30,41,59,0.9), rgba(15,23,42,0.95))',
      border: `1px solid ${hue}33`,
      borderRadius: 14, padding: '18px 20px',
      transition: 'transform 0.2s, box-shadow 0.2s',
      cursor: 'default',
    }}
      onMouseEnter={e => { (e.currentTarget as HTMLDivElement).style.transform = 'translateY(-2px)'; (e.currentTarget as HTMLDivElement).style.boxShadow = `0 8px 24px ${hue}22`; }}
      onMouseLeave={e => { (e.currentTarget as HTMLDivElement).style.transform = ''; (e.currentTarget as HTMLDivElement).style.boxShadow = ''; }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10 }}>
        <span style={{ fontSize: 26 }}>{summary.kpi.icono ?? '📊'}</span>
        <span style={{
          padding: '3px 10px', borderRadius: 20, fontSize: 10, fontWeight: 700,
          background: `${hue}22`, color: hue, textTransform: 'uppercase',
        }}>{summary.nivel}</span>
      </div>
      <div style={{ fontSize: 26, fontWeight: 800, color: hue, fontVariantNumeric: 'tabular-nums' }}>
        {summary.valor_actual !== null && summary.valor_actual !== undefined
          ? `${summary.valor_actual.toLocaleString('es-AR')} ${summary.kpi.unidad ?? ''}`
          : 'Sin datos'}
      </div>
      <div style={{ color: '#e2e8f0', fontSize: 13, fontWeight: 600, marginTop: 4 }}>{summary.kpi.nombre}</div>
      <div style={{ color: '#64748b', fontSize: 11, marginTop: 2 }}>{summary.kpi.area}</div>
      {summary.mensaje && (
        <div style={{ color: '#475569', fontSize: 11, marginTop: 6, fontStyle: 'italic' }}>{summary.mensaje}</div>
      )}
    </div>
  );
}

// ─── Comparativa Tab ─────────────────────────────────────────────────────────

function ComparativaTab({ tipo }: { tipo: 'mom' | 'qoq' | 'yoy' }) {
  const [kpiId, setKpiId] = useState<number | null>(null);
  const [periodos, setPeriodos] = useState(6);

  const { data: kpis = [] } = useQuery<KPISummary[]>({
    queryKey: ['exec-kpis'],
    queryFn: () => apiGet<ExecutiveReport>('/api/reports/executive/summary').then(r => r.kpis_resumen ?? []),
  });

  const { data: comparativa, isLoading } = useQuery<{ comparativa: ComparativaItem[] }>({
    queryKey: ['comparativa', tipo, kpiId, periodos],
    queryFn: () => apiGet(`/api/reports/comparativa/${tipo}?kpi_id=${kpiId}&periodos=${periodos}`),
    enabled: !!kpiId,
  });

  const labelMap = { mom: 'Mes', qoq: 'Trimestre', yoy: 'Año' };

  return (
    <div>
      <div style={{ display: 'flex', gap: 14, marginBottom: 24, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <div>
          <label style={{ color: '#94a3b8', fontSize: 12, display: 'block', marginBottom: 5 }}>KPI</label>
          <select
            style={{ background: 'rgba(30,41,59,0.8)', border: '1px solid rgba(148,163,184,0.2)', borderRadius: 8, padding: '9px 14px', color: '#e2e8f0', fontSize: 13, cursor: 'pointer', outline: 'none', minWidth: 240 }}
            value={kpiId ?? ''}
            onChange={e => setKpiId(Number(e.target.value) || null)}
          >
            <option value="">— Seleccioná un KPI —</option>
            {kpis.map(s => (
              <option key={s.kpi.id} value={s.kpi.id}>{s.kpi.icono} {s.kpi.nombre}</option>
            ))}
          </select>
        </div>
        <div>
          <label style={{ color: '#94a3b8', fontSize: 12, display: 'block', marginBottom: 5 }}>Períodos</label>
          <select
            style={{ background: 'rgba(30,41,59,0.8)', border: '1px solid rgba(148,163,184,0.2)', borderRadius: 8, padding: '9px 14px', color: '#e2e8f0', fontSize: 13, cursor: 'pointer', outline: 'none' }}
            value={periodos}
            onChange={e => setPeriodos(Number(e.target.value))}
          >
            {tipo === 'yoy' ? [2,3,4,5].map(n => <option key={n} value={n}>{n} años</option>) :
             tipo === 'qoq' ? [4,6,8].map(n => <option key={n} value={n}>{n} trimestres</option>) :
             [3,6,9,12].map(n => <option key={n} value={n}>{n} meses</option>)}
          </select>
        </div>
      </div>

      {!kpiId ? (
        <div style={{ textAlign: 'center', padding: '60px 0', color: '#475569' }}>
          <div style={{ fontSize: 40, marginBottom: 10 }}>📈</div>
          <div>Seleccioná un KPI para ver la comparativa</div>
        </div>
      ) : isLoading ? (
        <div style={{ textAlign: 'center', padding: '60px 0', color: '#64748b' }}>Cargando datos…</div>
      ) : !comparativa?.comparativa?.length ? (
        <div style={{ textAlign: 'center', padding: '60px 0', color: '#475569' }}>
          <div style={{ fontSize: 40, marginBottom: 10 }}>🔍</div>
          <div>No hay datos históricos suficientes para esta comparativa.</div>
        </div>
      ) : (
        <div style={{ animation: 'fade-in 0.3s ease' }}>
          {/* Table */}
          <div style={{ background: 'rgba(15,23,42,0.8)', borderRadius: 12, overflow: 'hidden', marginBottom: 24 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: 'rgba(79,70,229,0.12)' }}>
                  {[labelMap[tipo], 'Valor', 'Variación %', 'Variación Abs.'].map(h => (
                    <th key={h} style={{ padding: '11px 16px', textAlign: 'left', color: '#818cf8', fontSize: 11, fontWeight: 700, letterSpacing: '0.05em', textTransform: 'uppercase' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {comparativa.comparativa.map((item, i) => (
                  <tr key={i} style={{ borderBottom: '1px solid rgba(148,163,184,0.06)' }}>
                    <td style={{ padding: '10px 16px', color: '#94a3b8', fontSize: 13 }}>{item.periodo}</td>
                    <td style={{ padding: '10px 16px', color: '#e2e8f0', fontWeight: 700, fontSize: 14, fontVariantNumeric: 'tabular-nums' }}>
                      {item.valor.toLocaleString('es-AR')} {kpis.find(k => k.kpi.id === kpiId)?.kpi.unidad ?? ''}
                    </td>
                    <td style={{ padding: '10px 16px' }}><VariacionBadge pct={item.variacion_pct} /></td>
                    <td style={{ padding: '10px 16px', color: '#64748b', fontSize: 13 }}>
                      {item.variacion_abs !== undefined ? item.variacion_abs.toLocaleString('es-AR') : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Chart */}
          <div style={{ background: 'rgba(15,23,42,0.8)', borderRadius: 12, padding: '20px 24px' }}>
            <h4 style={{ color: '#e2e8f0', margin: '0 0 16px', fontSize: 14, fontWeight: 600 }}>
              Evolución — {kpis.find(k => k.kpi.id === kpiId)?.kpi.nombre}
            </h4>
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={comparativa.comparativa} barCategoryGap="30%">
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.1)" />
                <XAxis dataKey="periodo" tick={{ fill: '#64748b', fontSize: 11 }} />
                <YAxis tick={{ fill: '#64748b', fontSize: 11 }} />
                <Tooltip
                  contentStyle={{ background: '#1e293b', border: '1px solid rgba(148,163,184,0.2)', borderRadius: 8 }}
                  labelStyle={{ color: '#94a3b8' }}
                  itemStyle={{ color: '#818cf8' }}
                />
                <Bar dataKey="valor" fill="#818cf8" radius={[4, 4, 0, 0]} name="Valor" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Export Tab ───────────────────────────────────────────────────────────────

function ExportTab() {
  const [exportStatus, setExportStatus] = useState<Record<string, 'idle' | 'loading' | 'done' | 'error'>>({});
  const [notes, setNotes] = useState('');
  const [kpiIds, setKpiIds] = useState<string>('');

  const { data: kpis = [] } = useQuery<KPISummary[]>({
    queryKey: ['exec-kpis'],
    queryFn: () => apiGet<ExecutiveReport>('/api/reports/executive/summary').then(r => r.kpis_resumen ?? []),
  });

  const handleExport = async (formato: 'pdf' | 'pptx') => {
    setExportStatus(p => ({ ...p, [formato]: 'loading' }));
    try {
      const token = localStorage.getItem('access_token') || sessionStorage.getItem('access_token') || '';
      const body: any = { formato, notas_adicionales: notes };
      if (kpiIds.trim()) body.kpi_ids = kpiIds.split(',').map(s => parseInt(s.trim())).filter(Boolean);

      const res = await fetch('/api/reports/executive/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      });

      if (!res.ok) throw new Error('Error generando reporte');

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `reporte_ejecutivo.${formato}`;
      a.click();
      URL.revokeObjectURL(url);
      setExportStatus(p => ({ ...p, [formato]: 'done' }));
      setTimeout(() => setExportStatus(p => ({ ...p, [formato]: 'idle' })), 3000);
    } catch {
      setExportStatus(p => ({ ...p, [formato]: 'error' }));
    }
  };

  return (
    <div style={{ maxWidth: 600 }}>
      <h3 style={{ color: '#e2e8f0', margin: '0 0 20px', fontSize: 16, fontWeight: 700 }}>
        ⬇️ Exportar Reporte Ejecutivo
      </h3>

      <div style={{ marginBottom: 20 }}>
        <label style={{ color: '#94a3b8', fontSize: 12, display: 'block', marginBottom: 6 }}>
          KPIs a incluir (opcional — dejar vacío = todos)
        </label>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
          {kpis.map(s => (
            <label key={s.kpi.id} style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', padding: '5px 10px', borderRadius: 8, background: 'rgba(30,41,59,0.8)', border: '1px solid rgba(148,163,184,0.2)' }}>
              <input
                type="checkbox"
                style={{ accentColor: '#818cf8' }}
                checked={kpiIds.split(',').map(s => s.trim()).includes(String(s.kpi.id))}
                onChange={e => {
                  const current = kpiIds.split(',').map(s => s.trim()).filter(Boolean);
                  if (e.target.checked) setKpiIds([...current, String(s.kpi.id)].join(','));
                  else setKpiIds(current.filter(id => id !== String(s.kpi.id)).join(','));
                }}
              />
              <span style={{ fontSize: 12, color: '#e2e8f0' }}>{s.kpi.icono} {s.kpi.nombre}</span>
            </label>
          ))}
        </div>
      </div>

      <div style={{ marginBottom: 24 }}>
        <label style={{ color: '#94a3b8', fontSize: 12, display: 'block', marginBottom: 6 }}>Notas adicionales</label>
        <textarea
          rows={4}
          placeholder="Comentarios o contexto a incluir en el reporte…"
          value={notes}
          onChange={e => setNotes(e.target.value)}
          style={{ width: '100%', boxSizing: 'border-box', background: 'rgba(30,41,59,0.8)', border: '1px solid rgba(148,163,184,0.2)', borderRadius: 8, padding: '10px 14px', color: '#e2e8f0', fontSize: 13, resize: 'vertical', outline: 'none' }}
        />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
        {[
          { formato: 'pdf' as const, label: 'PDF', icon: '📄', color: '#ef4444', gradient: 'linear-gradient(135deg, #ef4444, #dc2626)' },
          { formato: 'pptx' as const, label: 'PowerPoint', icon: '📊', color: '#f97316', gradient: 'linear-gradient(135deg, #f97316, #ea580c)' },
        ].map(btn => {
          const st = exportStatus[btn.formato] ?? 'idle';
          return (
            <button
              key={btn.formato}
              onClick={() => handleExport(btn.formato)}
              disabled={st === 'loading'}
              style={{
                padding: '20px', borderRadius: 14, border: `1px solid ${btn.color}44`,
                background: st === 'done' ? 'rgba(34,197,94,0.1)' : st === 'error' ? 'rgba(239,68,68,0.08)' : 'rgba(15,23,42,0.8)',
                color: st === 'done' ? '#22c55e' : btn.color,
                cursor: st === 'loading' ? 'not-allowed' : 'pointer',
                display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8,
                transition: 'all 0.2s',
              }}
            >
              <span style={{ fontSize: 32 }}>
                {st === 'loading' ? '⏳' : st === 'done' ? '✅' : st === 'error' ? '❌' : btn.icon}
              </span>
              <span style={{ fontWeight: 700, fontSize: 15 }}>
                {st === 'loading' ? 'Generando…' : st === 'done' ? '¡Descargado!' : st === 'error' ? 'Error — reintentar' : `Exportar ${btn.label}`}
              </span>
              <span style={{ fontSize: 11, color: '#64748b' }}>
                Reporte ejecutivo completo en {btn.label}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function ReportesEjecutivosPage() {
  const [activeTab, setActiveTab] = useState<string>('overview');

  const { data: summary, isLoading } = useQuery<ExecutiveReport>({
    queryKey: ['executive-summary'],
    queryFn: () => apiGet('/api/reports/executive/summary'),
    refetchInterval: 120_000,
  });

  const kpisResumen = summary?.kpis_resumen ?? [];
  const alertasCriticas = kpisResumen.filter(k => k.nivel === 'rojo');
  const alertasWarning = kpisResumen.filter(k => k.nivel === 'amarillo');
  const kpisOk = kpisResumen.filter(k => k.nivel === 'verde');

  return (
    <AppLayout breadcrumb="Intelligence Engine">
      <div style={{ minHeight: '100vh', padding: '32px 24px', fontFamily: 'Inter, system-ui, sans-serif' }}>
        <style>{`
          @keyframes fade-in{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:translateY(0)}}
          @keyframes pulse{0%,100%{opacity:1}50%{opacity:0.5}}
        `}</style>

        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 32 }}>
          <div>
            <h1 style={{ fontSize: 28, fontWeight: 800, color: '#e2e8f0', margin: '0 0 6px' }}>
              🧠 Executive Intelligence Engine
            </h1>
            <p style={{ color: '#64748b', fontSize: 14, margin: 0 }}>
              Inteligencia estratégica, comparativas históricas y exportación ejecutiva
            </p>
          </div>
          {summary?.generado_en && (
            <div style={{ color: '#475569', fontSize: 12, textAlign: 'right' }}>
              <div style={{ color: '#64748b', marginBottom: 2 }}>Última actualización</div>
              <div>{formatDate(summary.generado_en)}</div>
            </div>
          )}
        </div>

        {/* Alert banners */}
        {alertasCriticas.length > 0 && (
          <div style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: 12, padding: '12px 18px', marginBottom: 16, display: 'flex', gap: 12, alignItems: 'center' }}>
            <span style={{ fontSize: 20 }}>🚨</span>
            <div>
              <span style={{ color: '#ef4444', fontWeight: 700, fontSize: 13 }}>{alertasCriticas.length} KPI{alertasCriticas.length !== 1 ? 's' : ''} en estado crítico: </span>
              <span style={{ color: '#fca5a5', fontSize: 13 }}>{alertasCriticas.map(k => k.kpi.nombre).join(', ')}</span>
            </div>
          </div>
        )}
        {alertasWarning.length > 0 && (
          <div style={{ background: 'rgba(234,179,8,0.1)', border: '1px solid rgba(234,179,8,0.25)', borderRadius: 12, padding: '12px 18px', marginBottom: 16, display: 'flex', gap: 12, alignItems: 'center' }}>
            <span style={{ fontSize: 20 }}>⚠️</span>
            <div>
              <span style={{ color: '#eab308', fontWeight: 700, fontSize: 13 }}>{alertasWarning.length} KPI{alertasWarning.length !== 1 ? 's' : ''} requieren atención: </span>
              <span style={{ color: '#fde68a', fontSize: 13 }}>{alertasWarning.map(k => k.kpi.nombre).join(', ')}</span>
            </div>
          </div>
        )}

        {/* Tabs */}
        <div style={{ display: 'flex', gap: 4, marginBottom: 28, borderBottom: '1px solid rgba(148,163,184,0.1)', paddingBottom: 0, overflowX: 'auto' }}>
          {TAB_ITEMS.map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              style={{
                padding: '10px 18px', background: 'transparent', border: 'none',
                borderBottom: activeTab === tab.id ? '2px solid #818cf8' : '2px solid transparent',
                color: activeTab === tab.id ? '#818cf8' : '#64748b',
                fontWeight: activeTab === tab.id ? 700 : 500,
                cursor: 'pointer', fontSize: 13, whiteSpace: 'nowrap', transition: 'all 0.15s',
              }}
            >{tab.label}</button>
          ))}
        </div>

        {/* Tab Content */}
        {activeTab === 'overview' && (
          <div style={{ animation: 'fade-in 0.3s ease' }}>
            {/* Summary stats */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 28 }}>
              {[
                { label: 'KPIs Total', value: kpisResumen.length, color: '#818cf8', icon: '📊' },
                { label: 'OK', value: kpisOk.length, color: '#22c55e', icon: '✅' },
                { label: 'Atención', value: alertasWarning.length, color: '#eab308', icon: '⚠️' },
                { label: 'Críticos', value: alertasCriticas.length, color: '#ef4444', icon: '🚨' },
              ].map(stat => (
                <div key={stat.label} style={{
                  background: 'linear-gradient(135deg, rgba(30,41,59,0.9), rgba(15,23,42,0.95))',
                  border: `1px solid ${stat.color}22`, borderRadius: 14, padding: '16px 20px',
                }}>
                  <div style={{ fontSize: 22 }}>{stat.icon}</div>
                  <div style={{ fontSize: 28, fontWeight: 800, color: stat.color, marginTop: 4 }}>{stat.value}</div>
                  <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>{stat.label}</div>
                </div>
              ))}
            </div>

            {/* KPI Grid */}
            {isLoading ? (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 14 }}>
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} style={{ height: 140, background: 'rgba(148,163,184,0.06)', borderRadius: 14, animation: 'pulse 1.5s infinite' }} />
                ))}
              </div>
            ) : kpisResumen.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '60px 0', color: '#475569' }}>
                <div style={{ fontSize: 48, marginBottom: 12 }}>🎯</div>
                <div style={{ fontSize: 15 }}>No hay KPIs configurados aún.</div>
                <div style={{ fontSize: 13, color: '#334155', marginTop: 6 }}>
                  Andá a <strong style={{ color: '#818cf8' }}>Business Rules</strong> para crear tus KPIs.
                </div>
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 14 }}>
                {kpisResumen.map(s => <KPICard key={s.kpi.id} summary={s} />)}
              </div>
            )}

            {/* AI Recommendations */}
            {summary?.recomendaciones_ia && (
              <div style={{
                background: 'linear-gradient(135deg, rgba(79,70,229,0.1), rgba(30,41,59,0.95))',
                border: '1px solid rgba(79,70,229,0.3)', borderRadius: 16, padding: '20px 24px', marginTop: 24,
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
                  <span style={{ fontSize: 20 }}>🤖</span>
                  <h3 style={{ color: '#818cf8', margin: 0, fontSize: 15, fontWeight: 700 }}>Recomendaciones IA</h3>
                </div>
                <div style={{ color: '#94a3b8', fontSize: 13, lineHeight: 1.8, whiteSpace: 'pre-wrap' }}>
                  {summary.recomendaciones_ia}
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === 'mom' && <ComparativaTab tipo="mom" />}
        {activeTab === 'qoq' && <ComparativaTab tipo="qoq" />}
        {activeTab === 'yoy' && <ComparativaTab tipo="yoy" />}
        {activeTab === 'exportar' && <ExportTab />}
      </div>
    </AppLayout>
  );
}
