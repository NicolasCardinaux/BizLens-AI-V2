import React, { useMemo, useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { TrendingUpIcon, TrendingDownIcon, MinusIcon, InfoIcon, SparklesIcon, Link2Icon, Link2OffIcon } from 'lucide-react';
import { SparklineWidget } from '../SparklineWidget';
import type { KpiConfig } from '../../types/modules';

function fmtNum(v: number): string {
  if (Math.abs(v) >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (Math.abs(v) >= 1_000)     return `${(v / 1_000).toFixed(1)}K`;
  return v.toLocaleString('es-AR', { maximumFractionDigits: 2 });
}

// ── Keyword matching fallback ─────────────────────────────────────────────────
function normWords(s: string): string[] {
  return s.toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[_.+\-\s]+/g, ' ')
    .split(' ').filter(w => w.length > 2);
}
interface ThresholdMatch { key: string; value: number; score: number; displayKey: string }
function matchThreshold(colName: string, kpiName: string, params: Record<string, unknown>): ThresholdMatch | null {
  const searchWords = [...new Set([...normWords(colName), ...normWords(kpiName)])];
  let best: ThresholdMatch | null = null;
  for (const [key, val] of Object.entries(params)) {
    if (typeof val !== 'number' || val <= 0) continue;
    const paramWords = normWords(key);
    const score = searchWords.filter(w => paramWords.some(pw => pw.includes(w) || w.includes(pw))).length;
    if (score > 0 && (!best || score > best.score)) {
      const displayKey = key.split('.').pop()?.replace(/_/g, ' ') || key;
      best = { key, value: val, score, displayKey };
    }
  }
  return best;
}

// ── Sub-components ─────────────────────────────────────────────────────────────
function TrendBadge({ pct }: { pct: number | null }) {
  if (pct === null) return null;
  const flat = Math.abs(pct) < 0.5;
  const up   = pct > 0;
  if (flat) return (
    <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-slate-400 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded-full">
      <MinusIcon className="w-2.5 h-2.5" /> {Math.abs(pct)}%
    </span>
  );
  return (
    <span className={`inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded-full ${
      up ? 'text-emerald-600 bg-emerald-50 dark:bg-emerald-900/30 dark:text-emerald-400'
         : 'text-red-500 bg-red-50 dark:bg-red-900/30 dark:text-red-400'
    }`}>
      {up ? <TrendingUpIcon className="w-2.5 h-2.5" /> : <TrendingDownIcon className="w-2.5 h-2.5" />}
      {Math.abs(pct)}%
    </span>
  );
}

// ── Param linking popover ─────────────────────────────────────────────────────
interface ParamPopoverProps {
  params: Record<string, unknown>;
  currentMapping: string | null;
  suggestedKey: string | null;
  onSelect: (paramKey: string | null) => void;
  color: string;
}
function ParamPopover({ params, currentMapping, suggestedKey, onSelect, color }: ParamPopoverProps) {
  const entries = Object.entries(params)
    .filter(([, v]) => typeof v === 'number' && (v as number) > 0)
    .sort(([a], [b]) => {
      // Suggested key first
      if (a === suggestedKey) return -1;
      if (b === suggestedKey) return 1;
      return a.localeCompare(b);
    });

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.95, y: -4 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.95, y: -4 }}
      transition={{ duration: 0.12 }}
      className="absolute right-0 top-full mt-1 z-50 w-64 rounded-xl border shadow-2xl overflow-hidden"
      style={{
        background: '#0f172a',
        borderColor: 'rgba(99,102,241,0.3)',
        boxShadow: '0 16px 48px rgba(0,0,0,0.6)',
      }}
    >
      <div className="px-3 py-2 border-b" style={{ borderColor: 'rgba(255,255,255,0.07)' }}>
        <p style={{ fontSize: 10, fontWeight: 700, color: '#94a3b8', letterSpacing: '0.08em', textTransform: 'uppercase' }}>
          Vincular con parámetro
        </p>
      </div>
      <div className="max-h-52 overflow-y-auto">
        {/* No mapping option */}
        <button
          onClick={() => onSelect(null)}
          className="w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-white/5 transition-colors"
        >
          <Link2OffIcon className="w-3 h-3 flex-shrink-0" style={{ color: '#64748b' }} />
          <span style={{ fontSize: 11, color: currentMapping === null ? '#f1f5f9' : '#64748b', fontWeight: currentMapping === null ? 700 : 400 }}>
            Sin vinculación
          </span>
          {currentMapping === null && <span style={{ marginLeft: 'auto', fontSize: 9, color: '#6366f1' }}>✓</span>}
        </button>
        {entries.map(([key, val]) => {
          const displayKey = key.split('.').pop()?.replace(/_/g, ' ') || key;
          const isSelected = currentMapping === key;
          const isSuggested = key === suggestedKey && currentMapping === null;
          return (
            <button
              key={key}
              onClick={() => onSelect(key)}
              className="w-full flex items-center gap-2 px-3 py-2 text-left transition-colors"
              style={{ background: isSelected ? `${color}18` : undefined }}
              onMouseEnter={e => { if (!isSelected) (e.currentTarget as HTMLElement).style.background = 'rgba(255,255,255,0.05)'; }}
              onMouseLeave={e => { if (!isSelected) (e.currentTarget as HTMLElement).style.background = 'transparent'; }}
            >
              <Link2Icon className="w-3 h-3 flex-shrink-0" style={{ color: isSelected ? color : '#64748b' }} />
              <div className="min-w-0 flex-1">
                <p style={{ fontSize: 11, color: isSelected ? '#f1f5f9' : '#cbd5e1', fontWeight: isSelected ? 700 : 400 }}>
                  {displayKey}
                  {isSuggested && (
                    <span style={{ marginLeft: 6, fontSize: 9, color: '#f59e0b', fontWeight: 700 }}>sugerido</span>
                  )}
                </p>
                <p style={{ fontSize: 9, color: '#64748b' }}>
                  {key} = {fmtNum(val as number)}
                </p>
              </div>
              {isSelected && <span style={{ fontSize: 9, color, marginLeft: 'auto' }}>✓</span>}
            </button>
          );
        })}
      </div>
    </motion.div>
  );
}

// ── Props ──────────────────────────────────────────────────────────────────────
interface KpiCardProps {
  kpi: KpiConfig;
  datos: Record<string, unknown>[];
  color: string;
  index: number;
  insight?: string;
  /** Flat dict of all company parameters { key → numeric value } */
  params?: Record<string, unknown>;
  /** Saved user-validated mapping for THIS KPI (param_key or undefined) */
  savedMapping?: string;
  /** Called when user selects a parameter to link/unlink */
  onMapParam?: (kpiNombre: string, paramKey: string | null) => void;
}

const TIPO_LABEL: Record<string, string> = {
  suma: 'Total', promedio: 'Promedio', max: 'Máximo', min: 'Mínimo', conteo: 'Registros'
};

// ── Component ─────────────────────────────────────────────────────────────────
function KpiCardComponent({ kpi, datos, color, index, insight, params, savedMapping, onMapParam }: KpiCardProps) {
  const [showInfo, setShowInfo] = useState(false);

  const values = useMemo(
    () => datos.map(r => parseFloat(String(r[kpi.columna] ?? ''))).filter(v => !isNaN(v)),
    [datos, kpi.columna]
  );
  const valor = useMemo(() => {
    if (!values.length) return datos.length;
    if (kpi.tipo === 'suma')     return values.reduce((a, b) => a + b, 0);
    if (kpi.tipo === 'promedio') return values.reduce((a, b) => a + b, 0) / values.length;
    if (kpi.tipo === 'max')      return Math.max(...values);
    if (kpi.tipo === 'min')      return Math.min(...values);
    return datos.length;
  }, [values, kpi.tipo, datos.length]);

  const sparkData = useMemo(
    () => values.slice(-12).map((v, i) => ({ fecha: `P${i + 1}`, valor: v })),
    [values]
  );
  const tendencia = useMemo((): number | null => {
    if (sparkData.length < 4) return null;
    const h  = Math.floor(sparkData.length / 2);
    const p1 = sparkData.slice(0, h).reduce((a, b) => a + b.valor, 0) / h;
    const p2 = sparkData.slice(h).reduce((a, b) => a + b.valor, 0) / (sparkData.length - h);
    if (p1 === 0) return null;
    return parseFloat(((p2 - p1) / Math.abs(p1) * 100).toFixed(1));
  }, [sparkData]);

  // ── Parameter threshold ───────────────────────────────────────────────────
  // Priority: 1. savedMapping (user-validated) 2. keyword matching (fallback)
  const keywordMatch = useMemo(() =>
    params ? matchThreshold(kpi.columna, kpi.nombre, params) : null,
    [params, kpi.columna, kpi.nombre]
  );

  const effectiveParamKey = savedMapping ?? keywordMatch?.key ?? null;
  const effectiveParamValue = effectiveParamKey && params
    ? (params[effectiveParamKey] as number | undefined) ?? null
    : null;
  const effectiveParamDisplayKey = effectiveParamKey
    ? effectiveParamKey.split('.').pop()?.replace(/_/g, ' ') || effectiveParamKey
    : null;

  const thresholdStatus: 'over' | 'ok' | null = useMemo(() => {
    if (effectiveParamValue === null) return null;
    return valor > effectiveParamValue ? 'over' : 'ok';
  }, [valor, effectiveParamValue]);

  // Auto-insight from param comparison
  const autoInsight = useMemo(() => {
    if (effectiveParamValue === null || effectiveParamDisplayKey === null) return undefined;
    const dir = valor > effectiveParamValue ? '⚠️ supera' : '✅ está dentro de';
    const un = kpi.unidad ? ` ${kpi.unidad}` : '';
    return `${TIPO_LABEL[kpi.tipo] || 'Valor'} actual: ${fmtNum(valor)}${un} — ${dir} el parámetro "${effectiveParamDisplayKey}" (límite: ${fmtNum(effectiveParamValue)}${un}).`;
  }, [effectiveParamValue, effectiveParamDisplayKey, valor, kpi]);

  const descripcion = (kpi as any).descripcion as string | undefined;
  const effectiveInsight = insight || autoInsight;
  const hasInfo = !!(effectiveInsight || descripcion || thresholdStatus !== null);
  const unidadDisplay = kpi.unidad
    ? kpi.unidad.charAt(0).toUpperCase() + kpi.unidad.slice(1)
    : null;
  const hasParams = params && Object.keys(params).length > 0;
  const isMappedByUser = savedMapping !== undefined && savedMapping !== null;

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.07 }}
      className="relative overflow-hidden flex flex-col rounded-2xl shadow-sm hover:shadow-xl hover:-translate-y-0.5 transition-all"
      style={{
        background: `linear-gradient(135deg, color-mix(in srgb, ${color} 8%, var(--color-surface) 92%) 0%, var(--color-surface) 100%)`,
        border: `1px solid color-mix(in srgb, ${color} 25%, var(--color-border) 75%)`,
      }}
    >
      {/* Accent glow */}
      <div className="absolute -top-6 -left-6 w-24 h-24 rounded-full opacity-20 blur-2xl pointer-events-none" style={{ backgroundColor: color }} />
      {/* Accent bar left */}
      <div className="absolute left-0 top-0 bottom-0 w-[3px] rounded-l-2xl" style={{ backgroundColor: color }} />
      {/* Threshold top bar */}
      {thresholdStatus && (
        <div
          className="absolute top-0 left-[3px] right-0 h-[2px] rounded-tr-2xl"
          style={{ backgroundColor: thresholdStatus === 'over' ? '#ef4444' : '#10b981' }}
        />
      )}

      <div className="relative p-5 flex flex-col gap-3">
        {/* Header */}
        <div className="flex items-start justify-between gap-2 pl-1">
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-textMuted uppercase tracking-wider leading-tight">{kpi.nombre}</p>
            {kpi.tipo && (
              <p className="text-[9px] font-bold mt-0.5 uppercase tracking-widest" style={{ color: `${color}cc` }}>
                {TIPO_LABEL[kpi.tipo] ?? kpi.tipo}
              </p>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <TrendBadge pct={tendencia} />

            {/* Threshold dot */}
            {thresholdStatus && (
              <span
                title={`${thresholdStatus === 'over' ? '⚠️ Supera' : '✅ Dentro de'}: ${effectiveParamDisplayKey} = ${effectiveParamValue}${isMappedByUser ? ' (vinculado manualmente)' : ' (sugerido)'}`}
                className={`w-2 h-2 rounded-full flex-shrink-0 ${thresholdStatus === 'over' ? 'bg-red-500' : 'bg-emerald-500'}`}
              />
            )}

            {/* Info button */}
            {hasInfo && (
              <button
                onClick={() => setShowInfo(v => !v)}
                title="Ver información"
                className={`p-1 rounded-lg transition-colors ${showInfo
                  ? 'text-indigo-400 bg-indigo-500/15'
                  : 'text-textMuted hover:text-indigo-400 hover:bg-indigo-500/10'}`}
              >
                <InfoIcon className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Value row */}
        <div className="flex items-end justify-between gap-3 pl-1">
          <div>
            <p className="text-3xl font-black tabular-nums leading-none" style={{ color }}>{fmtNum(valor)}</p>
            {unidadDisplay && <p className="text-xs text-textMuted mt-1.5 font-semibold tracking-wide">{unidadDisplay}</p>}
          </div>
          {sparkData.length >= 2 && (
            <div className="flex-1 max-w-[100px]">
              <SparklineWidget data={sparkData} color={color} height={44} />
            </div>
          )}
        </div>

        {/* Info panel */}
        <AnimatePresence>
          {showInfo && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.2 }}
              className="overflow-hidden"
            >
              <div
                className="mt-1 rounded-xl p-3 border flex flex-col gap-2"
                style={{
                  background: `color-mix(in srgb, ${color} 6%, var(--color-surface) 94%)`,
                  borderColor: `color-mix(in srgb, ${color} 30%, var(--color-border) 70%)`,
                }}
              >
                {/* AI / static insight */}
                {effectiveInsight && (
                  <div className="flex items-start gap-2">
                    <SparklesIcon className="w-3 h-3 mt-0.5 shrink-0" style={{ color }} />
                    <p className="text-[11px] leading-relaxed text-textMuted">{effectiveInsight}</p>
                  </div>
                )}
                {/* Description from LLM at upload */}
                {descripcion && (
                  <p className="text-[10px] text-textMuted leading-relaxed opacity-80">{descripcion}</p>
                )}
                {/* Threshold block */}
                {effectiveParamValue !== null && effectiveParamDisplayKey && (
                  <div
                    className="flex items-center justify-between gap-2 pt-2 border-t"
                    style={{ borderColor: `${color}30` }}
                  >
                    <span className="text-[10px] text-textMuted flex items-center gap-1">
                      {isMappedByUser ? <Link2Icon className="w-2.5 h-2.5 text-amber-400" /> : null}
                      Parámetro: <strong>{effectiveParamDisplayKey}</strong>
                    </span>
                    <span
                      className="text-[10px] font-bold px-2 py-0.5 rounded-full"
                      style={{
                        backgroundColor: thresholdStatus === 'over' ? '#fef2f2' : '#f0fdf4',
                        color: thresholdStatus === 'over' ? '#ef4444' : '#16a34a',
                      }}
                    >
                      {thresholdStatus === 'over' ? '⚠️ Supera' : '✅ OK'} {fmtNum(effectiveParamValue)}
                    </span>
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  );
}

export const KpiCard = React.memo(KpiCardComponent);
