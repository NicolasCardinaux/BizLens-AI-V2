import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiGet, apiPost, apiPut, apiDelete } from '../services/api';

// ─── Types ───────────────────────────────────────────────────────────────────

interface KPIThreshold {
  id: number;
  nivel: 'verde' | 'amarillo' | 'rojo';
  operador: string;
  valor_min: number | null;
  valor_max: number | null;
  mensaje_alerta: string | null;
}

interface KPI {
  id: number;
  nombre: string;
  area: string | null;
  columna_fuente: string | null;
  agregacion: string;
  unidad: string | null;
  icono: string | null;
  descripcion: string | null;
  activo: boolean;
  thresholds: KPIThreshold[];
}

interface EvalResult {
  kpi: { id: number; nombre: string; area: string; icono: string; unidad: string };
  valor_actual: number | null;
  nivel: string;
  mensaje: string;
  color: string;
}

// ─── Const ───────────────────────────────────────────────────────────────────

const NIVEL_COLORS: Record<string, { bg: string; text: string; border: string }> = {
  verde:   { bg: 'rgba(34,197,94,0.12)',   text: '#22c55e', border: 'rgba(34,197,94,0.35)' },
  amarillo:{ bg: 'rgba(234,179,8,0.12)',   text: '#eab308', border: 'rgba(234,179,8,0.35)' },
  rojo:    { bg: 'rgba(239,68,68,0.12)',   text: '#ef4444', border: 'rgba(239,68,68,0.35)' },
  sin_datos:{ bg: 'rgba(100,116,139,0.12)', text: '#64748b', border: 'rgba(100,116,139,0.2)' },
};

const OPERADORES = [
  { value: 'gt', label: '> Mayor que' },
  { value: 'gte', label: '≥ Mayor o igual' },
  { value: 'lt', label: '< Menor que' },
  { value: 'lte', label: '≤ Menor o igual' },
  { value: 'eq', label: '= Igual a' },
  { value: 'between', label: '↔ Entre (rango)' },
];

const AGREGACIONES = [
  { value: 'sum', label: 'Σ Suma' },
  { value: 'avg', label: '⌀ Promedio' },
  { value: 'count', label: '# Conteo' },
  { value: 'max', label: '↑ Máximo' },
  { value: 'min', label: '↓ Mínimo' },
];

const EMOJIS = ['📊','💰','🏭','👥','📦','⚡','🎯','💹','🔧','📈','🚛','💡','🌿','⏱️','🔍'];

// ─── Helpers ─────────────────────────────────────────────────────────────────

const inputStyle: React.CSSProperties = {
  background: 'rgba(30,41,59,0.8)',
  border: '1px solid rgba(148,163,184,0.2)',
  borderRadius: 8,
  padding: '9px 12px',
  color: '#e2e8f0',
  fontSize: 13,
  outline: 'none',
  width: '100%',
  boxSizing: 'border-box',
};

const selectStyle: React.CSSProperties = { ...inputStyle, cursor: 'pointer' };

function NivelBadge({ nivel }: { nivel: string }) {
  const c = NIVEL_COLORS[nivel] ?? NIVEL_COLORS['sin_datos'];
  return (
    <span style={{
      padding: '3px 10px', borderRadius: 20, fontSize: 11, fontWeight: 700,
      background: c.bg, color: c.text, border: `1px solid ${c.border}`,
      textTransform: 'uppercase', letterSpacing: '0.05em',
    }}>
      {nivel === 'verde' ? '🟢' : nivel === 'amarillo' ? '🟡' : nivel === 'rojo' ? '🔴' : '⚫'} {nivel}
    </span>
  );
}

// ─── Threshold Row ────────────────────────────────────────────────────────────

function ThresholdRow({ t, onDelete }: { t: KPIThreshold; onDelete: () => void }) {
  const c = NIVEL_COLORS[t.nivel] ?? NIVEL_COLORS['sin_datos'];
  const opLabel = OPERADORES.find(o => o.value === t.operador)?.label ?? t.operador;
  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px',
      background: c.bg, border: `1px solid ${c.border}`, borderRadius: 10,
      marginBottom: 8,
    }}>
      <NivelBadge nivel={t.nivel} />
      <span style={{ color: '#94a3b8', fontSize: 12 }}>{opLabel}</span>
      <span style={{ color: c.text, fontWeight: 700, fontSize: 14 }}>
        {t.valor_min !== null ? t.valor_min : ''}
        {t.operador === 'between' && t.valor_max !== null ? ` — ${t.valor_max}` : ''}
      </span>
      {t.mensaje_alerta && (
        <span style={{ color: '#64748b', fontSize: 12, flex: 1 }}>"{t.mensaje_alerta}"</span>
      )}
      <button
        onClick={onDelete}
        style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', fontSize: 16, padding: 0 }}
        title="Eliminar umbral"
      >✕</button>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function BusinessRulesPage() {
  const qc = useQueryClient();
  const [selectedKpi, setSelectedKpi] = useState<KPI | null>(null);
  const [showNewKpiModal, setShowNewKpiModal] = useState(false);
  const [showNewThreshold, setShowNewThreshold] = useState(false);
  const [simulateValue, setSimulateValue] = useState('');
  const [simulateResult, setSimulateResult] = useState<any>(null);
  const [newKpi, setNewKpi] = useState({ nombre: '', area: '', columna_fuente: '', agregacion: 'sum', unidad: '', icono: '📊', descripcion: '' });
  const [newThreshold, setNewThreshold] = useState({ nivel: 'rojo', operador: 'gt', valor_min: '', valor_max: '', mensaje_alerta: '' });

  const { data: kpis = [], isLoading } = useQuery<KPI[]>({
    queryKey: ['kpis'],
    queryFn: () => apiGet('/api/rules/kpis'),
  });

  const { data: evalData } = useQuery<{ resultados: EvalResult[] }>({
    queryKey: ['kpis-eval'],
    queryFn: () => apiGet('/api/rules/evaluate'),
    refetchInterval: 60_000,
  });

  const createKpiMutation = useMutation({
    mutationFn: (data: typeof newKpi) => apiPost('/api/rules/kpis', data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['kpis'] }); setShowNewKpiModal(false); setNewKpi({ nombre: '', area: '', columna_fuente: '', agregacion: 'sum', unidad: '', icono: '📊', descripcion: '' }); },
  });

  const deleteKpiMutation = useMutation({
    mutationFn: (id: number) => apiDelete(`/api/rules/kpis/${id}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['kpis'] }); setSelectedKpi(null); },
  });

  const createThresholdMutation = useMutation({
    mutationFn: ({ kpiId, data }: { kpiId: number; data: any }) =>
      apiPost(`/api/rules/kpis/${kpiId}/thresholds`, {
        ...data,
        valor_min: data.valor_min !== '' ? parseFloat(data.valor_min) : null,
        valor_max: data.valor_max !== '' ? parseFloat(data.valor_max) : null,
      }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['kpis'] }); setShowNewThreshold(false); setNewThreshold({ nivel: 'rojo', operador: 'gt', valor_min: '', valor_max: '', mensaje_alerta: '' }); },
  });

  const deleteThresholdMutation = useMutation({
    mutationFn: (id: number) => apiDelete(`/api/rules/thresholds/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['kpis'] }),
  });

  const simulateMutation = useMutation({
    mutationFn: (data: { kpi_id: number; value: number }) => apiPost('/api/rules/simulate', data),
    onSuccess: (res) => setSimulateResult(res),
  });

  // Group KPIs by area
  const kpisByArea = kpis.reduce<Record<string, KPI[]>>((acc, kpi) => {
    const area = kpi.area || 'Sin área';
    (acc[area] ??= []).push(kpi);
    return acc;
  }, {});

  // Sync selectedKpi with updated data
  React.useEffect(() => {
    if (selectedKpi) {
      const updated = kpis.find(k => k.id === selectedKpi.id);
      if (updated) setSelectedKpi(updated);
    }
  }, [kpis]);

  return (
    <div style={{ minHeight: '100vh', padding: '32px 24px', fontFamily: 'Inter, system-ui, sans-serif' }}>
      <style>{`
        .kpi-item { transition: all 0.15s; cursor: pointer; }
        .kpi-item:hover { background: rgba(79,70,229,0.1) !important; }
        .kpi-item.active { background: rgba(79,70,229,0.2) !important; border-color: rgba(79,70,229,0.5) !important; }
        @keyframes modal-in { from{opacity:0;transform:scale(0.96)} to{opacity:1;transform:scale(1)} }
        @keyframes fade-in { from{opacity:0;transform:translateY(8px)} to{opacity:1;transform:translateY(0)} }
      `}</style>

      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 32 }}>
        <div>
          <h1 style={{ fontSize: 28, fontWeight: 800, color: '#e2e8f0', margin: '0 0 6px' }}>
            Business Rules Engine
          </h1>
          <p style={{ color: '#64748b', fontSize: 14, margin: 0 }}>
            Configurá KPIs y umbrales de alerta para tu negocio
          </p>
        </div>
        <button
          onClick={() => setShowNewKpiModal(true)}
          style={{
            padding: '11px 22px', borderRadius: 10, border: 'none',
            background: 'linear-gradient(135deg, #4F46E5, #7c3aed)',
            color: '#fff', cursor: 'pointer', fontSize: 14, fontWeight: 700,
            boxShadow: '0 4px 20px rgba(79,70,229,0.4)',
          }}
        >+ Nuevo KPI</button>
      </div>

      {/* Alert Evaluations */}
      {(evalData?.resultados?.filter(r => r.nivel !== 'verde' && r.nivel !== 'sin_datos') ?? []).length > 0 && (
        <div style={{
          background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.25)',
          borderRadius: 12, padding: '14px 20px', marginBottom: 24,
          animation: 'fade-in 0.3s ease',
        }}>
          <div style={{ color: '#f87171', fontWeight: 700, marginBottom: 8 }}>🔔 Alertas Activas</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            {evalData!.resultados.filter(r => r.nivel !== 'verde' && r.nivel !== 'sin_datos').map(r => (
              <div key={r.kpi.id} style={{
                background: NIVEL_COLORS[r.nivel]?.bg, border: `1px solid ${NIVEL_COLORS[r.nivel]?.border}`,
                borderRadius: 8, padding: '8px 14px',
              }}>
                <span style={{ marginRight: 6 }}>{r.kpi.icono ?? '📊'}</span>
                <span style={{ color: '#e2e8f0', fontWeight: 600, fontSize: 13 }}>{r.kpi.nombre}</span>
                <span style={{ color: NIVEL_COLORS[r.nivel]?.text, marginLeft: 8, fontSize: 12 }}>
                  {r.valor_actual !== null ? `${r.valor_actual} ${r.kpi.unidad ?? ''}` : 'N/D'}
                </span>
                <span style={{ color: '#64748b', marginLeft: 6, fontSize: 11 }}>— {r.mensaje}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Main layout */}
      <div style={{ display: 'grid', gridTemplateColumns: '280px 1fr', gap: 20 }}>
        {/* Left: KPI Tree */}
        <div style={{
          background: 'linear-gradient(180deg, rgba(30,41,59,0.9) 0%, rgba(15,23,42,0.95) 100%)',
          border: '1px solid rgba(148,163,184,0.1)', borderRadius: 16, padding: 16,
          maxHeight: '70vh', overflowY: 'auto',
        }}>
          {isLoading ? (
            Array.from({ length: 4 }).map((_, i) => (
              <div key={i} style={{ height: 48, background: 'rgba(148,163,184,0.08)', borderRadius: 8, marginBottom: 8, animation: 'pulse 1.5s infinite' }} />
            ))
          ) : kpis.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '40px 0', color: '#475569' }}>
              <div style={{ fontSize: 32, marginBottom: 8 }}>🎯</div>
              <div style={{ fontSize: 13 }}>No hay KPIs configurados</div>
              <div style={{ fontSize: 12, color: '#334155', marginTop: 4 }}>Creá el primero →</div>
            </div>
          ) : (
            Object.entries(kpisByArea).map(([area, areaKpis]) => (
              <div key={area} style={{ marginBottom: 16 }}>
                <div style={{ color: '#475569', fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 6, paddingLeft: 4 }}>
                  {area}
                </div>
                {areaKpis.map(kpi => {
                  const evalResult = evalData?.resultados?.find(r => r.kpi.id === kpi.id);
                  const nivel = evalResult?.nivel ?? 'sin_datos';
                  return (
                    <div
                      key={kpi.id}
                      className={`kpi-item${selectedKpi?.id === kpi.id ? ' active' : ''}`}
                      onClick={() => setSelectedKpi(kpi)}
                      style={{
                        display: 'flex', alignItems: 'center', gap: 10,
                        padding: '10px 12px', borderRadius: 10, marginBottom: 4,
                        border: '1px solid transparent',
                        background: selectedKpi?.id === kpi.id ? 'rgba(79,70,229,0.15)' : 'transparent',
                      }}
                    >
                      <span style={{ fontSize: 20 }}>{kpi.icono ?? '📊'}</span>
                      <div style={{ flex: 1 }}>
                        <div style={{ color: '#e2e8f0', fontSize: 13, fontWeight: 600 }}>{kpi.nombre}</div>
                        {kpi.unidad && <div style={{ color: '#475569', fontSize: 11 }}>{kpi.unidad}</div>}
                      </div>
                      <NivelBadge nivel={nivel} />
                    </div>
                  );
                })}
              </div>
            ))
          )}
        </div>

        {/* Right: KPI Detail */}
        <div>
          {!selectedKpi ? (
            <div style={{
              height: '100%', display: 'flex', flexDirection: 'column',
              alignItems: 'center', justifyContent: 'center',
              background: 'rgba(15,23,42,0.5)', border: '1px dashed rgba(148,163,184,0.15)',
              borderRadius: 16, minHeight: 400,
            }}>
              <div style={{ fontSize: 48, marginBottom: 12 }}>🎯</div>
              <div style={{ color: '#475569', fontSize: 15 }}>Seleccioná un KPI para ver sus detalles</div>
            </div>
          ) : (
            <div style={{ animation: 'fade-in 0.3s ease' }}>
              {/* KPI Info */}
              <div style={{
                background: 'linear-gradient(135deg, rgba(30,41,59,0.9), rgba(15,23,42,0.95))',
                border: '1px solid rgba(148,163,184,0.1)', borderRadius: 16, padding: '20px 24px', marginBottom: 16,
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                    <span style={{ fontSize: 36 }}>{selectedKpi.icono ?? '📊'}</span>
                    <div>
                      <h2 style={{ color: '#e2e8f0', margin: '0 0 4px', fontSize: 20, fontWeight: 700 }}>{selectedKpi.nombre}</h2>
                      <div style={{ display: 'flex', gap: 10 }}>
                        <span style={{ color: '#64748b', fontSize: 12 }}>{selectedKpi.area ?? 'Sin área'}</span>
                        <span style={{ color: '#475569' }}>·</span>
                        <span style={{ color: '#818cf8', fontSize: 12, fontFamily: 'monospace' }}>{selectedKpi.agregacion}({selectedKpi.columna_fuente ?? '?'})</span>
                        {selectedKpi.unidad && <><span style={{ color: '#475569' }}>·</span><span style={{ color: '#64748b', fontSize: 12 }}>{selectedKpi.unidad}</span></>}
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={() => { if (window.confirm(`¿Eliminar KPI "${selectedKpi.nombre}"?`)) deleteKpiMutation.mutate(selectedKpi.id); }}
                    style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', color: '#ef4444', borderRadius: 8, padding: '6px 14px', cursor: 'pointer', fontSize: 12 }}
                  >🗑️ Eliminar</button>
                </div>
                {selectedKpi.descripcion && (
                  <p style={{ color: '#64748b', fontSize: 13, marginTop: 12, marginBottom: 0 }}>{selectedKpi.descripcion}</p>
                )}
              </div>

              {/* Thresholds */}
              <div style={{
                background: 'linear-gradient(135deg, rgba(30,41,59,0.9), rgba(15,23,42,0.95))',
                border: '1px solid rgba(148,163,184,0.1)', borderRadius: 16, padding: '20px 24px', marginBottom: 16,
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                  <h3 style={{ color: '#e2e8f0', margin: 0, fontSize: 15, fontWeight: 700 }}>🚨 Umbrales de Alerta</h3>
                  <button
                    onClick={() => setShowNewThreshold(v => !v)}
                    style={{ background: 'rgba(79,70,229,0.15)', border: '1px solid rgba(79,70,229,0.3)', color: '#818cf8', borderRadius: 8, padding: '6px 14px', cursor: 'pointer', fontSize: 12, fontWeight: 600 }}
                  >+ Agregar Umbral</button>
                </div>

                {selectedKpi.thresholds.length === 0 && !showNewThreshold && (
                  <div style={{ color: '#475569', fontSize: 13, textAlign: 'center', padding: '20px 0' }}>Sin umbrales configurados.</div>
                )}

                {selectedKpi.thresholds.map(t => (
                  <ThresholdRow key={t.id} t={t} onDelete={() => deleteThresholdMutation.mutate(t.id)} />
                ))}

                {showNewThreshold && (
                  <div style={{ background: 'rgba(30,41,59,0.6)', border: '1px solid rgba(148,163,184,0.15)', borderRadius: 12, padding: 16, marginTop: 8, animation: 'fade-in 0.2s ease' }}>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 10 }}>
                      <div>
                        <label style={{ color: '#94a3b8', fontSize: 12, display: 'block', marginBottom: 4 }}>Nivel</label>
                        <select style={selectStyle} value={newThreshold.nivel} onChange={e => setNewThreshold(p => ({ ...p, nivel: e.target.value }))}>
                          <option value="verde">🟢 Verde</option>
                          <option value="amarillo">🟡 Amarillo</option>
                          <option value="rojo">🔴 Rojo</option>
                        </select>
                      </div>
                      <div>
                        <label style={{ color: '#94a3b8', fontSize: 12, display: 'block', marginBottom: 4 }}>Operador</label>
                        <select style={selectStyle} value={newThreshold.operador} onChange={e => setNewThreshold(p => ({ ...p, operador: e.target.value }))}>
                          {OPERADORES.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                        </select>
                      </div>
                      <div>
                        <label style={{ color: '#94a3b8', fontSize: 12, display: 'block', marginBottom: 4 }}>Valor {newThreshold.operador === 'between' ? 'Mín' : ''}</label>
                        <input style={inputStyle} type="number" placeholder="0" value={newThreshold.valor_min} onChange={e => setNewThreshold(p => ({ ...p, valor_min: e.target.value }))} />
                      </div>
                      {newThreshold.operador === 'between' && (
                        <div>
                          <label style={{ color: '#94a3b8', fontSize: 12, display: 'block', marginBottom: 4 }}>Valor Máx</label>
                          <input style={inputStyle} type="number" placeholder="100" value={newThreshold.valor_max} onChange={e => setNewThreshold(p => ({ ...p, valor_max: e.target.value }))} />
                        </div>
                      )}
                    </div>
                    <div style={{ marginBottom: 12 }}>
                      <label style={{ color: '#94a3b8', fontSize: 12, display: 'block', marginBottom: 4 }}>Mensaje de alerta</label>
                      <input style={inputStyle} placeholder="Ej: Producción por debajo del mínimo diario" value={newThreshold.mensaje_alerta} onChange={e => setNewThreshold(p => ({ ...p, mensaje_alerta: e.target.value }))} />
                    </div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button
                        onClick={() => createThresholdMutation.mutate({ kpiId: selectedKpi.id, data: newThreshold })}
                        disabled={createThresholdMutation.isPending}
                        style={{ padding: '8px 20px', borderRadius: 8, border: 'none', background: 'linear-gradient(135deg, #4F46E5, #7c3aed)', color: '#fff', cursor: 'pointer', fontSize: 13, fontWeight: 600 }}
                      >{createThresholdMutation.isPending ? '…' : 'Guardar Umbral'}</button>
                      <button onClick={() => setShowNewThreshold(false)} style={{ padding: '8px 16px', borderRadius: 8, border: '1px solid rgba(148,163,184,0.2)', background: 'transparent', color: '#94a3b8', cursor: 'pointer', fontSize: 13 }}>Cancelar</button>
                    </div>
                  </div>
                )}
              </div>

              {/* Simulador */}
              <div style={{
                background: 'linear-gradient(135deg, rgba(30,41,59,0.9), rgba(15,23,42,0.95))',
                border: '1px solid rgba(148,163,184,0.1)', borderRadius: 16, padding: '20px 24px',
              }}>
                <h3 style={{ color: '#e2e8f0', margin: '0 0 14px', fontSize: 15, fontWeight: 700 }}>🧪 Simulador de Valor</h3>
                <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end' }}>
                  <div style={{ flex: 1 }}>
                    <label style={{ color: '#94a3b8', fontSize: 12, display: 'block', marginBottom: 4 }}>
                      Valor a simular {selectedKpi.unidad ? `(${selectedKpi.unidad})` : ''}
                    </label>
                    <input
                      style={inputStyle}
                      type="number"
                      placeholder="Ej: 1500"
                      value={simulateValue}
                      onChange={e => setSimulateValue(e.target.value)}
                      onKeyDown={e => e.key === 'Enter' && simulateValue && simulateMutation.mutate({ kpi_id: selectedKpi.id, value: parseFloat(simulateValue) })}
                    />
                  </div>
                  <button
                    onClick={() => simulateValue && simulateMutation.mutate({ kpi_id: selectedKpi.id, value: parseFloat(simulateValue) })}
                    disabled={!simulateValue || simulateMutation.isPending}
                    style={{ padding: '10px 24px', borderRadius: 8, border: 'none', background: 'linear-gradient(135deg, #06b6d4, #0284c7)', color: '#fff', cursor: 'pointer', fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap' }}
                  >⚡ Simular</button>
                </div>

                {simulateResult && (
                  <div style={{
                    marginTop: 16, padding: '14px 18px', borderRadius: 10, animation: 'fade-in 0.3s ease',
                    background: NIVEL_COLORS[simulateResult.nivel]?.bg ?? 'rgba(100,116,139,0.1)',
                    border: `1px solid ${NIVEL_COLORS[simulateResult.nivel]?.border ?? 'rgba(100,116,139,0.2)'}`,
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <NivelBadge nivel={simulateResult.nivel} />
                      <span style={{ color: NIVEL_COLORS[simulateResult.nivel]?.text ?? '#94a3b8', fontWeight: 700, fontSize: 18 }}>
                        {simulateResult.valor_simulado} {selectedKpi.unidad ?? ''}
                      </span>
                    </div>
                    <div style={{ color: '#94a3b8', fontSize: 13, marginTop: 8 }}>{simulateResult.mensaje}</div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* New KPI Modal */}
      {showNewKpiModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}>
          <div style={{
            background: 'linear-gradient(135deg, #1e293b, #0f172a)',
            border: '1px solid rgba(148,163,184,0.2)', borderRadius: 20, padding: 28,
            width: 520, maxHeight: '90vh', overflowY: 'auto',
            boxShadow: '0 25px 60px rgba(0,0,0,0.5)',
            animation: 'modal-in 0.25s ease',
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 22 }}>
              <h2 style={{ color: '#e2e8f0', margin: 0, fontSize: 18, fontWeight: 700 }}>+ Nuevo KPI</h2>
              <button onClick={() => setShowNewKpiModal(false)} style={{ background: 'none', border: 'none', color: '#64748b', fontSize: 22, cursor: 'pointer' }}>✕</button>
            </div>

            <div style={{ display: 'grid', gap: 14 }}>
              {[
                { label: 'Nombre del KPI *', key: 'nombre', placeholder: 'Ej: Producción Diaria' },
                { label: 'Área / Departamento', key: 'area', placeholder: 'Ej: Producción, Finanzas, RRHH' },
                { label: 'Columna Fuente', key: 'columna_fuente', placeholder: 'Nombre exacto de la columna en los datos' },
                { label: 'Unidad de medida', key: 'unidad', placeholder: 'Ej: kg, $, horas, %, unidades' },
                { label: 'Descripción', key: 'descripcion', placeholder: 'Breve descripción del KPI…' },
              ].map(f => (
                <div key={f.key}>
                  <label style={{ color: '#94a3b8', fontSize: 12, display: 'block', marginBottom: 5 }}>{f.label}</label>
                  <input
                    style={inputStyle}
                    placeholder={f.placeholder}
                    value={(newKpi as any)[f.key]}
                    onChange={e => setNewKpi(p => ({ ...p, [f.key]: e.target.value }))}
                  />
                </div>
              ))}

              <div>
                <label style={{ color: '#94a3b8', fontSize: 12, display: 'block', marginBottom: 5 }}>Agregación</label>
                <select style={selectStyle} value={newKpi.agregacion} onChange={e => setNewKpi(p => ({ ...p, agregacion: e.target.value }))}>
                  {AGREGACIONES.map(a => <option key={a.value} value={a.value}>{a.label}</option>)}
                </select>
              </div>

              <div>
                <label style={{ color: '#94a3b8', fontSize: 12, display: 'block', marginBottom: 5 }}>Ícono</label>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {EMOJIS.map(emoji => (
                    <button
                      key={emoji}
                      onClick={() => setNewKpi(p => ({ ...p, icono: emoji }))}
                      style={{
                        fontSize: 22, padding: '6px 10px', borderRadius: 8, cursor: 'pointer',
                        background: newKpi.icono === emoji ? 'rgba(79,70,229,0.3)' : 'rgba(30,41,59,0.8)',
                        border: `1px solid ${newKpi.icono === emoji ? 'rgba(79,70,229,0.6)' : 'rgba(148,163,184,0.2)'}`,
                      }}
                    >{emoji}</button>
                  ))}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 10, marginTop: 22 }}>
              <button
                onClick={() => createKpiMutation.mutate(newKpi)}
                disabled={!newKpi.nombre || createKpiMutation.isPending}
                style={{ flex: 1, padding: '11px', borderRadius: 10, border: 'none', background: 'linear-gradient(135deg, #4F46E5, #7c3aed)', color: '#fff', cursor: 'pointer', fontSize: 14, fontWeight: 700, boxShadow: '0 4px 16px rgba(79,70,229,0.35)' }}
              >{createKpiMutation.isPending ? 'Creando…' : 'Crear KPI'}</button>
              <button onClick={() => setShowNewKpiModal(false)} style={{ padding: '11px 20px', borderRadius: 10, border: '1px solid rgba(148,163,184,0.2)', background: 'transparent', color: '#94a3b8', cursor: 'pointer', fontSize: 14 }}>Cancelar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
