import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer, LineChart, Line, BarChart, Bar, AreaChart, Area,
  PieChart, Pie, Cell, ComposedChart, RadarChart, Radar, PolarGrid,
  PolarAngleAxis, PolarRadiusAxis, XAxis, YAxis, CartesianGrid, Tooltip,
  Legend, ReferenceLine, LabelList
} from 'recharts';
import { SparklesIcon, Maximize2Icon, XIcon, BarChart2Icon, TrendingUpIcon, AreaChartIcon } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import type { ChartConfig, ChartType } from '../../types/modules';
import { aggregateClientSide, fmtNum } from '../../types/modules';

const PALETTE = [
  '#6366f1', '#0ea5e9', '#10b981', '#f59e0b',
  '#ef4444', '#8b5cf6', '#ec4899', '#14b8a6',
  '#f97316', '#84cc16', '#06b6d4', '#a78bfa',
];

// Chart types that support toggling (bar/line/area)
const TYPE_ICONS: Record<string, React.ReactNode> = {
  bar:  <BarChart2Icon className="w-3.5 h-3.5" />,
  line: <TrendingUpIcon className="w-3.5 h-3.5" />,
  area: <AreaChartIcon className="w-3.5 h-3.5" />,
};

function PremiumTooltip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div style={{
      background: '#0f172a',
      border: '1px solid rgba(99,102,241,0.35)',
      borderRadius: 12,
      padding: '10px 14px',
      minWidth: 140,
      boxShadow: '0 8px 32px rgba(0,0,0,0.55)',
    }}>
      {label != null && (
        <p style={{ fontSize: 11, fontWeight: 700, color: '#94a3b8', marginBottom: 8, letterSpacing: '0.04em' }}>
          {String(label)}
        </p>
      )}
      {payload.map((p: any, i: number) => (
        <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: i < payload.length - 1 ? 6 : 0 }}>
          <div style={{ width: 8, height: 8, borderRadius: '50%', background: p.color, flexShrink: 0 }} />
          <span style={{ fontSize: 11, color: '#94a3b8' }}>{p.name}:</span>
          <span style={{ fontSize: 11, fontWeight: 800, color: '#f1f5f9', marginLeft: 'auto', paddingLeft: 8 }}>
            {typeof p.value === 'number' ? fmtNum(p.value) : p.value}
          </span>
        </div>
      ))}
    </div>
  );
}

interface EnterpriseChartProps {
  chart: ChartConfig;
  datos: Record<string, unknown>[];
  chartIndex: number;
  /** When true, renders at full height (used inside expand modal) */
  expanded?: boolean;
  /** All company parameters for threshold reference lines */
  params?: Record<string, unknown>;
}

function ChartRenderer({ chart, datos, chartIndex, expanded = false, params }: EnterpriseChartProps) {
  const accentColor = PALETTE[chartIndex % PALETTE.length];
  const accentColor2 = PALETTE[(chartIndex + 4) % PALETTE.length];
  const gradId = `grad-ec-${chartIndex}${expanded ? '-ex' : ''}`;
  const axisStyle = { fontSize: 11, fill: 'var(--color-textMuted)', fontWeight: 500 };
  const gridProps = { strokeDasharray: '3 6', stroke: 'var(--color-border)', opacity: 0.35 };
  const margin = { top: 12, right: 20, left: 4, bottom: 8 };
  const chartHeight = expanded ? 450 : 270;

  const availableColumns = datos.length > 0 ? Object.keys(datos[0]) : [];

  const fuzzyMatch = (target: string, cols: string[]): string => {
    if (!target || !cols.length) return target;
    if (cols.includes(target)) return target;
    const norm = (s: string) => s.toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[\s_.-]+/g, '');
    const normTarget = norm(target);
    const exactNorm = cols.find(c => norm(c) === normTarget);
    if (exactNorm) return exactNorm;
    const partial = cols.find(c => norm(c).includes(normTarget) || normTarget.includes(norm(c)));
    if (partial) return partial;
    return target;
  };

  const resolveDataKey = (key: string, cols: string[]): string => {
    const matched = fuzzyMatch(key, cols);
    if (matched !== key || cols.includes(key)) return matched;
    const numCol = cols.find(c => {
      const sample = datos.slice(0, 5).map(r => parseFloat(String(r[c] ?? '')));
      return sample.filter(v => !isNaN(v)).length >= 2;
    });
    return numCol || cols[1] || cols[0] || key;
  };

  const resolveXKey = (key: string, cols: string[]): string => {
    const matched = fuzzyMatch(key, cols);
    if (matched !== key || cols.includes(key)) return matched;
    const strCol = cols.find(c => {
      const sample = datos.slice(0, 5).map(r => parseFloat(String(r[c] ?? '')));
      return sample.filter(v => isNaN(v)).length >= 2;
    });
    return strCol || cols[0] || key;
  };

  const xKey = resolveXKey(chart.xKey || 'name', availableColumns);
  const dataKey = resolveDataKey(chart.dataKey || 'value', availableColumns);
  const dataKey2 = chart.secondaryDataKey ? fuzzyMatch(chart.secondaryDataKey, availableColumns) : null;

  const processedData = useMemo(() => {
    if (chart.precomputed_data && chart.precomputed_data.length > 0) {
      return chart.precomputed_data.map(row => ({
        ...row,
        [dataKey]: typeof row[dataKey] === 'number' ? row[dataKey] : parseFloat(String(row[dataKey] ?? 0)) || 0,
      }));
    }
    const agg = chart.agregacion;
    if (agg && agg !== 'none') {
      return aggregateClientSide(
        datos as Record<string, unknown>[],
        xKey, dataKey, agg
      ).map(row => ({
        ...row,
        [dataKey]: typeof row[dataKey] === 'number' ? row[dataKey] : parseFloat(String(row[dataKey] ?? 0)) || 0,
      }));
    }
    return datos.slice(0, 60).map(row => ({
      ...row,
      [dataKey]: isNaN(parseFloat(String(row[dataKey]))) ? row[dataKey] : parseFloat(String(row[dataKey])),
      ...(dataKey2 ? {
        [dataKey2]: isNaN(parseFloat(String(row[dataKey2]))) ? row[dataKey2] : parseFloat(String(row[dataKey2]))
      } : {}),
    }));
  }, [chart.type, chart.xKey, chart.dataKey, chart.agregacion, chart.precomputed_data, datos]);

  const numericVals = processedData.map(r => r[dataKey] as number).filter(v => typeof v === 'number' && !isNaN(v));
  const avg = numericVals.length ? numericVals.reduce((a, b) => a + b, 0) / numericVals.length : null;

  if (!processedData.length) {
    return <p className="text-sm text-textMuted text-center py-8">Sin datos disponibles.</p>;
  }

  switch (chart.type) {
    case 'line':
    case 'tendencia':
      return (
        <ResponsiveContainer width="100%" height={chartHeight}>
          <LineChart data={processedData} margin={margin}>
            <defs>
              <filter id={`line-glow-${chartIndex}`} x="-30%" y="-30%" width="160%" height="160%">
                <feDropShadow dx="0" dy="0" stdDeviation="4" floodColor={accentColor} floodOpacity="0.4" />
              </filter>
              <linearGradient id={`line-area-${chartIndex}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={accentColor} stopOpacity={0.15} />
                <stop offset="100%" stopColor={accentColor} stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid {...gridProps} />
            <XAxis dataKey={xKey} tick={axisStyle} axisLine={false} tickLine={false} interval="preserveStartEnd" />
            <YAxis tick={axisStyle} axisLine={false} tickLine={false} width={52} tickFormatter={(v: number) => fmtNum(v)} />
            <Tooltip content={<PremiumTooltip />} />
            {avg !== null && <ReferenceLine y={avg} stroke={accentColor} strokeDasharray="5 4" opacity={0.4}
              label={{ value: `Ø ${avg.toFixed(1)}`, fill: accentColor, fontSize: 10, position: 'insideTopRight' }} />}
            <Line
              type="monotoneX"
              dataKey={dataKey}
              stroke={accentColor}
              strokeWidth={2.5}
              dot={{ r: 3, fill: accentColor, stroke: 'var(--color-surface)', strokeWidth: 2 }}
              activeDot={{ r: 6, fill: accentColor, stroke: '#fff', strokeWidth: 2, filter: `url(#line-glow-${chartIndex})` }}
            />
            {dataKey2 && <Line type="monotoneX" dataKey={dataKey2} stroke={accentColor2} strokeWidth={2}
              strokeDasharray="6 3" dot={false} />}
          </LineChart>
        </ResponsiveContainer>
      );

    case 'area':
      return (
        <ResponsiveContainer width="100%" height={chartHeight}>
          <AreaChart data={processedData} margin={margin}>
            <defs>
              <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor={accentColor} stopOpacity={0.45} />
                <stop offset="60%" stopColor={accentColor} stopOpacity={0.12} />
                <stop offset="100%" stopColor={accentColor} stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid {...gridProps} />
            <XAxis dataKey={xKey} tick={axisStyle} axisLine={false} tickLine={false} interval="preserveStartEnd" />
            <YAxis tick={axisStyle} axisLine={false} tickLine={false} width={52} tickFormatter={(v: number) => fmtNum(v)} />
            <Tooltip content={<PremiumTooltip />} />
            <Area
              type="monotoneX"
              dataKey={dataKey}
              stroke={accentColor}
              strokeWidth={2.5}
              fill={`url(#${gradId})`}
              dot={false}
              activeDot={{ r: 5, fill: accentColor, stroke: '#fff', strokeWidth: 2 }}
            />
          </AreaChart>
        </ResponsiveContainer>
      );

    case 'pie':
    case 'donut': {
      const isDonut = chart.type === 'donut';
      const groupedMap: Record<string, number> = {};
      processedData.forEach(row => {
        const key = String(row[xKey] ?? 'Sin categoría').trim();
        const val = parseFloat(String(row[dataKey] ?? '0')) || 0;
        groupedMap[key] = (groupedMap[key] || 0) + val;
      });
      const sorted = Object.entries(groupedMap)
        .filter(([, v]) => v > 0)
        .sort((a, b) => b[1] - a[1]);

      const MAX_SLICES = expanded ? 10 : 7;
      let pieData: { name: string; value: number }[] = [];
      if (sorted.length <= MAX_SLICES) {
        pieData = sorted.map(([name, value]) => ({ name, value: parseFloat(value.toFixed(2)) }));
      } else {
        const top = sorted.slice(0, MAX_SLICES);
        const otrosTotal = sorted.slice(MAX_SLICES).reduce((s, [, v]) => s + v, 0);
        pieData = [
          ...top.map(([name, value]) => ({ name, value: parseFloat(value.toFixed(2)) })),
          { name: 'Otros', value: parseFloat(otrosTotal.toFixed(2)) },
        ];
      }

      if (!pieData.length) return <p className="text-sm text-textMuted text-center py-8">Sin datos.</p>;
      const totalPie = pieData.reduce((s, r) => s + r.value, 0);
      const outerR = expanded ? 160 : 100;
      const innerR = expanded ? 100 : 60;
      const pieHeight = expanded ? chartHeight : 300;

      const legendH = 40; // approximate legend height in px
      const chartAreaH = pieHeight - legendH;
      const centerTop = chartAreaH / 2; // px from top of container

      return (
        <div style={{ position: 'relative', width: '100%', height: pieHeight }}>
          <ResponsiveContainer width="100%" height={pieHeight}>
            <PieChart margin={{ top: 0, right: 0, bottom: legendH, left: 0 }}>
              <defs>
                {pieData.map((_, i) => (
                  <radialGradient key={i} id={`pie-eg-${chartIndex}-${i}${expanded ? 'x' : ''}`} cx="50%" cy="50%" r="50%">
                    <stop offset="0%" stopColor={PALETTE[i % PALETTE.length]} stopOpacity={1} />
                    <stop offset="100%" stopColor={PALETTE[i % PALETTE.length]} stopOpacity={0.7} />
                  </radialGradient>
                ))}
              </defs>
              <Pie
                data={pieData}
                dataKey="value"
                nameKey="name"
                cx="50%"
                cy="50%"
                outerRadius={outerR}
                innerRadius={isDonut ? innerR : 0}
                paddingAngle={pieData.length > 1 ? 3 : 0}
                label={false}
                labelLine={false}
                strokeWidth={0}
              >
                {pieData.map((_, i) => (
                  <Cell key={i} fill={`url(#pie-eg-${chartIndex}-${i}${expanded ? 'x' : ''})`} />
                ))}
              </Pie>
              <Tooltip content={<PremiumTooltip />} />
              <Legend
                iconType="circle"
                iconSize={8}
                layout="horizontal"
                align="center"
                verticalAlign="bottom"
                formatter={(value: string) => (
                  <span style={{ fontSize: 11, color: 'var(--color-textMuted)', lineHeight: 1.6 }}>
                    {value.length > 20 ? value.substring(0, 20) + '\u2026' : value}
                  </span>
                )}
              />
            </PieChart>
          </ResponsiveContainer>
          {/* Donut center label — precisely positioned at the chart area center */}
          {isDonut && (
            <div
              style={{
                position: 'absolute',
                left: '50%',
                top: centerTop,
                transform: 'translate(-50%, -50%)',
                pointerEvents: 'none',
                textAlign: 'center',
                maxWidth: innerR * 1.6,
                overflow: 'hidden',
              }}
            >
              <span style={{
                fontSize: Math.min(expanded ? 32 : 22, expanded ? 32 : Math.max(14, 22 - String(Math.round(totalPie)).length)),
                fontWeight: 800,
                color: '#a5b4fc',
                lineHeight: 1,
                display: 'block',
                whiteSpace: 'nowrap',
              }}>
                {fmtNum(totalPie)}
              </span>
              <span style={{
                fontSize: 8,
                color: 'var(--color-textMuted)',
                display: 'block',
                marginTop: 3,
                letterSpacing: '0.1em',
                textTransform: 'uppercase',
                fontWeight: 700,
              }}>
                Total
              </span>
            </div>
          )}
        </div>
      );
    }

    case 'bar_horizontal': {
      const MAX_ROWS = expanded ? 999 : 8;
      const sortedHoriz = [...processedData]
        .sort((a, b) => (b[dataKey] as number) - (a[dataKey] as number))
        .slice(0, MAX_ROWS);
      const maxVal = sortedHoriz.length > 0 ? (sortedHoriz[0][dataKey] as number) : 1;
      const horizHeight = expanded
        ? Math.max(340, sortedHoriz.length * 34)
        : Math.max(220, sortedHoriz.length * 34);
      return (
        <ResponsiveContainer width="100%" height={horizHeight}>
          <BarChart
            data={sortedHoriz}
            layout="vertical"
            margin={{ top: 4, right: 64, left: 4, bottom: 4 }}
            barCategoryGap="18%"
          >
            <defs>
              {sortedHoriz.map((_, i) => {
                const clr = i === 0 ? '#fbbf24' : i === 1 ? '#94a3b8' : i === 2 ? '#cd7c3a' : accentColor;
                const opacity1 = i === 0 ? 1 : Math.max(0.5, 1 - i * 0.04);
                const opacity2 = i === 0 ? 0.7 : Math.max(0.3, 0.7 - i * 0.03);
                return (
                  <linearGradient key={i} id={`bh-bar-${chartIndex}-${i}`} x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0%" stopColor={clr} stopOpacity={opacity1} />
                    <stop offset="100%" stopColor={clr} stopOpacity={opacity2} />
                  </linearGradient>
                );
              })}
            </defs>
            <CartesianGrid {...gridProps} horizontal={false} />
            <XAxis
              type="number"
              tick={axisStyle}
              axisLine={false}
              tickLine={false}
              domain={[0, maxVal * 1.15]}
              tickFormatter={(v: number) => fmtNum(v)}
            />
            <YAxis
              type="category"
              dataKey={xKey}
              tick={{ ...axisStyle, fontSize: 10, width: 100 }}
              axisLine={false}
              tickLine={false}
              width={100}
              tickFormatter={(v: string) => String(v).length > 16 ? String(v).substring(0, 16) + '…' : String(v)}
            />
            <Tooltip content={<PremiumTooltip />} cursor={{ fill: 'var(--color-border)', opacity: 0.15 }} />
            <Bar
              dataKey={dataKey}
              radius={[0, 6, 6, 0]}
              maxBarSize={24}
            >
              {sortedHoriz.map((_, i) => (
                <Cell key={i} fill={`url(#bh-bar-${chartIndex}-${i})`} />
              ))}
              <LabelList
                dataKey={dataKey}
                position="right"
                formatter={(v: number) => fmtNum(v)}
                style={{ fontSize: 10, fontWeight: 600, fill: 'var(--color-textMuted)' }}
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      );
    }

    case 'composed':
      return (
        <ResponsiveContainer width="100%" height={chartHeight}>
          <ComposedChart data={processedData} margin={margin} barCategoryGap="25%">
            <defs>
              <linearGradient id={`comp-grad-${chartIndex}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={accentColor} stopOpacity={0.9} />
                <stop offset="100%" stopColor={accentColor} stopOpacity={0.5} />
              </linearGradient>
            </defs>
            <CartesianGrid {...gridProps} vertical={false} />
            <XAxis dataKey={xKey} tick={axisStyle} axisLine={false} tickLine={false} />
            <YAxis yAxisId="left" tick={axisStyle} axisLine={false} tickLine={false} width={48} />
            {dataKey2 && <YAxis yAxisId="right" orientation="right" tick={axisStyle} axisLine={false} tickLine={false} width={40} />}
            <Tooltip content={<PremiumTooltip />} cursor={{ fill: 'var(--color-border)', opacity: 0.2 }} />
            <Legend wrapperStyle={{ fontSize: 11 }} />
            <Bar yAxisId="left" dataKey={dataKey} fill={`url(#comp-grad-${chartIndex})`}
              radius={[6, 6, 0, 0]} maxBarSize={52} />
            {dataKey2 && <Line yAxisId="right" type="monotone" dataKey={dataKey2}
              stroke={accentColor2} strokeWidth={2.5} dot={false}
              activeDot={{ r: 4, fill: accentColor2, stroke: '#fff', strokeWidth: 2 }} />}
          </ComposedChart>
        </ResponsiveContainer>
      );

    case 'radar': {
      const radarData = Object.keys(processedData[0] || {})
        .filter(k => k !== xKey && !isNaN(Number((processedData[0] as any)[k])))
        .map(key => ({
          subject: key,
          value: processedData.reduce((s, r) => s + (Number(r[key]) || 0), 0) / processedData.length,
        })).slice(0, 8);
      if (radarData.length < 3) {
        return <ChartRenderer chart={{ ...chart, type: 'bar' }} datos={datos} chartIndex={chartIndex} expanded={expanded} />;
      }
      return (
        <ResponsiveContainer width="100%" height={chartHeight}>
          <RadarChart cx="50%" cy="50%" outerRadius={expanded ? 140 : 100} data={radarData}>
            <PolarGrid stroke="var(--color-border)" />
            <PolarAngleAxis dataKey="subject" tick={{ fontSize: 11, fill: 'var(--color-textMuted)' }} />
            <PolarRadiusAxis tick={{ fontSize: 9, fill: 'var(--color-textMuted)' }} />
            <Radar name="Promedio" dataKey="value" stroke={accentColor}
              fill={accentColor} fillOpacity={0.25} strokeWidth={2} />
            <Tooltip content={<PremiumTooltip />} />
          </RadarChart>
        </ResponsiveContainer>
      );
    }

    default: {
      const MAX_BARS = expanded ? 999 : 8;
      const barData = (() => {
        if (processedData.length <= MAX_BARS) return processedData;
        return [...processedData]
          .sort((a, b) => ((b[dataKey] as number) || 0) - ((a[dataKey] as number) || 0))
          .slice(0, MAX_BARS);
      })();
      const barAvg = barData.length
        ? barData.map(r => r[dataKey] as number).filter(v => !isNaN(v)).reduce((a, b) => a + b, 0) / barData.length
        : null;

      // Find best matching parameter threshold for this chart's dataKey
      const paramThreshold = (() => {
        if (!params) return null;
        const normalize = (s: string) =>
          s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
           .replace(/[_. -]+/g, ' ').split(' ').filter(w => w.length > 2);
        const searchWords = [...new Set([...normalize(dataKey), ...normalize(chart.title || '')])];
        let best: { key: string; value: number; label: string } | null = null;
        let bestScore = 0;
        for (const [key, val] of Object.entries(params)) {
          if (typeof val !== 'number' || val <= 0) continue;
          const paramWords = normalize(key);
          const score = searchWords.filter(w => paramWords.some(pw => pw.includes(w) || w.includes(pw))).length;
          if (score > bestScore) {
            bestScore = score;
            best = { key, value: val, label: key.split('.').pop()?.replace(/_/g, ' ') || key };
          }
        }
        return bestScore > 0 ? best : null;
      })();

      return (
        <ResponsiveContainer width="100%" height={chartHeight}>
          <BarChart data={barData} margin={{ ...margin, bottom: 16 }} barCategoryGap="30%">
            <defs>
              <linearGradient id={`bar-eg-${chartIndex}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={accentColor} stopOpacity={1} />
                <stop offset="100%" stopColor={accentColor} stopOpacity={0.4} />
              </linearGradient>
            </defs>
            <CartesianGrid {...gridProps} vertical={false} />
            <XAxis
              dataKey={xKey}
              tick={{ ...axisStyle, fontSize: 10 }}
              axisLine={false}
              tickLine={false}
              tickFormatter={(v: string) => String(v).length > 12 ? String(v).substring(0, 12) + '…' : String(v)}
            />
            <YAxis tick={axisStyle} axisLine={false} tickLine={false} width={52} tickFormatter={(v: number) => fmtNum(v)} />
            <Tooltip content={<PremiumTooltip />} cursor={{ fill: 'var(--color-border)', opacity: 0.15 }} />
            {barAvg !== null && <ReferenceLine y={barAvg} stroke={accentColor} strokeDasharray="5 4" opacity={0.4}
              label={{ value: `Ø ${barAvg.toFixed(1)}`, fill: accentColor, fontSize: 10, position: 'insideTopRight' }} />}
            {/* Parameter threshold reference line */}
            {paramThreshold && (
              <ReferenceLine
                y={paramThreshold.value}
                stroke="#f59e0b"
                strokeDasharray="6 3"
                strokeWidth={1.5}
                opacity={0.9}
                label={{ value: `Límite ${paramThreshold.label}: ${fmtNum(paramThreshold.value)}`, fill: '#d97706', fontSize: 9, position: 'insideTopLeft' }}
              />
            )}
            <Bar dataKey={dataKey} fill={`url(#bar-eg-${chartIndex})`} radius={[6, 6, 0, 0]} maxBarSize={52} />
          </BarChart>
        </ResponsiveContainer>
      );
    }
  }
}

// ── Chart type toggle config ───────────────────────────────────────────────────
// All chart types can be toggled. Donut/pie can switch to bar views.
const TOGGLE_SEQUENCE: Record<string, string[]> = {
  bar:            ['bar', 'line', 'area'],
  line:           ['line', 'bar', 'area'],
  tendencia:      ['line', 'bar', 'area'],
  area:           ['area', 'line', 'bar'],
  donut:          ['donut', 'pie', 'bar', 'bar_horizontal'],
  pie:            ['pie', 'donut', 'bar', 'bar_horizontal'],
  composed:       ['composed', 'bar', 'line', 'area'],
  radar:          ['radar', 'bar', 'bar_horizontal'],
  bar_horizontal: ['bar_horizontal', 'bar'],
};

export const EnterpriseChart = React.memo(function EnterpriseChart({
  chart, datos, chartIndex, params
}: EnterpriseChartProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const [activeType, setActiveType] = useState<string>(chart.type);

  if (!datos?.length && !chart.precomputed_data?.length) return null;

  const toggleSequence = TOGGLE_SEQUENCE[chart.type] ?? null;
  const canToggle = toggleSequence !== null;
  const cycleType = () => {
    if (!toggleSequence) return;
    const idx = toggleSequence.indexOf(activeType);
    setActiveType(toggleSequence[(idx + 1) % toggleSequence.length]);
  };

  const chartWithType: ChartConfig = { ...chart, type: activeType as ChartType };

  return (
    <>
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: chartIndex * 0.08, duration: 0.3 }}
        className="bg-surface border border-border rounded-2xl p-5 shadow-sm"
      >
        {/* Header */}
        <div className="flex items-start gap-3 mb-4">
          <div className="flex-1 min-w-0">
            <h3 className="font-semibold text-textMain text-sm leading-tight">{chart.title}</h3>
            {chart.descripcion && (
              <p className="text-xs text-textMuted mt-1 leading-relaxed line-clamp-2">{chart.descripcion}</p>
            )}
            {chart.insight_ai && (
              <div className="flex items-start gap-1.5 mt-2 bg-indigo-500/5 border border-indigo-500/15 rounded-lg px-2.5 py-2">
                <SparklesIcon className="w-3 h-3 text-indigo-500 mt-0.5 flex-shrink-0" />
                <p className="text-[11px] text-indigo-600 dark:text-indigo-400 leading-relaxed">{chart.insight_ai}</p>
              </div>
            )}
          </div>
          {/* Actions */}
          <div className="flex items-center gap-1 shrink-0">
            {canToggle && (
              <button
                onClick={cycleType}
                title="Cambiar tipo de gráfico"
                className="p-1.5 rounded-lg text-textMuted hover:text-textMain hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                {TYPE_ICONS[activeType] ?? <BarChart2Icon className="w-3.5 h-3.5" />}
              </button>
            )}
            <button
              onClick={() => setIsExpanded(true)}
              title="Expandir gráfico"
              className="p-1.5 rounded-lg text-textMuted hover:text-textMain hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <Maximize2Icon className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Chart (compact view) */}
        <ChartRenderer chart={chartWithType} datos={datos} chartIndex={chartIndex} expanded={false} params={params} />

        {/* "Ver todos" hint for horizontal bar limited data */}
        {chart.type === 'bar_horizontal' && processedDataCount(chart, datos) > 8 && (
          <button
            onClick={() => setIsExpanded(true)}
            className="mt-2 text-[11px] text-indigo-500 hover:text-indigo-400 font-semibold flex items-center gap-1 mx-auto"
          >
            <Maximize2Icon className="w-3 h-3" />
            Ver los {processedDataCount(chart, datos)} registros completos
          </button>
        )}
      </motion.div>

      {/* ── Expand Modal ──────────────────────────────────────────────────────── */}
      <AnimatePresence>
        {isExpanded && (
          <div className="fixed inset-0 z-50 flex items-start justify-center p-4 md:p-8 pt-8">
            <motion.div
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="absolute inset-0 bg-black/70 backdrop-blur-sm"
              onClick={() => setIsExpanded(false)}
            />
            {/* Modal card — flex column so header is sticky and only chart scrolls */}
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 16 }}
              transition={{ type: 'spring', damping: 25, stiffness: 300 }}
              className="relative w-full max-w-4xl bg-surface border border-border rounded-2xl shadow-2xl flex flex-col"
              style={{ maxHeight: '88vh' }}
            >
              {/* ── Sticky modal header ── */}
              <div className="flex items-start gap-3 px-6 pt-6 pb-4 border-b border-border flex-none">
                <div className="flex-1 min-w-0">
                  <h2 className="font-bold text-textMain text-base leading-tight">{chart.title}</h2>
                  {chart.descripcion && (
                    <p className="text-sm text-textMuted mt-1 leading-relaxed">{chart.descripcion}</p>
                  )}
                  {chart.insight_ai && (
                    <div className="flex items-start gap-1.5 mt-2 bg-indigo-500/5 border border-indigo-500/15 rounded-lg px-3 py-2">
                      <SparklesIcon className="w-3.5 h-3.5 text-indigo-500 mt-0.5 flex-shrink-0" />
                      <p className="text-sm text-indigo-600 dark:text-indigo-400 leading-relaxed">{chart.insight_ai}</p>
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {canToggle && (
                    <button
                      onClick={cycleType}
                      title="Cambiar tipo de gráfico"
                      className="p-2 rounded-lg text-textMuted hover:text-textMain hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                    >
                      {TYPE_ICONS[activeType] ?? <BarChart2Icon className="w-4 h-4" />}
                    </button>
                  )}
                  <button
                    onClick={() => setIsExpanded(false)}
                    className="p-2 rounded-lg text-textMuted hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-900/20 transition-colors"
                  >
                    <XIcon className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* ── Scrollable chart body ── */}
              <div className="flex-1 overflow-y-auto min-h-0 px-6 py-5">
                <ChartRenderer chart={chartWithType} datos={datos} chartIndex={chartIndex + 100} expanded={true} />
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
});

/** Helper: count how many rows the bar_horizontal would have (for "ver todos" hint) */
function processedDataCount(chart: ChartConfig, datos: Record<string, unknown>[]): number {
  if (chart.precomputed_data?.length) return chart.precomputed_data.length;
  return datos.length;
}

