import React from 'react';
import { motion } from 'framer-motion';
import {
  LineChartIcon,
  BarChartIcon,
  PieChartIcon,
  Maximize2Icon,
  TrendingUpIcon,
} from 'lucide-react';
import {
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  ComposedChart,
  PieChart,
  Pie,
  Cell,
  Area,
} from 'recharts';
import { SkeletonChartArea } from '../ui/Skeleton';

const MESES = ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'];
const MESES_FULL = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];

interface DashboardChartsProps {
  data: any;
  mes: number;
  anio?: number;
  costos?: number;
  loading: boolean;
  isOperario?: boolean;
  evolutionChart: 'line' | 'bar';
  setEvolutionChart: (v: 'line' | 'bar') => void;
  distributionChart: 'pie' | 'bar';
  setDistributionChart: (v: 'pie' | 'bar') => void;
  onExpandEvolution: () => void;
  onExpandDistribution: () => void;
}

/* Custom Tooltip for Evolution Chart */
export const CustomEvolutionTooltip = ({ active, payload, label }: any) => {
  if (active && payload && payload.length) {
    return (
      <div className="bg-slate-900/95 dark:bg-slate-950/95 backdrop-blur-md p-3.5 rounded-2xl shadow-xl border border-slate-700/80 text-xs min-w-[190px]">
        <p className="font-black text-white mb-2 pb-1.5 border-b border-slate-800">{label}</p>
        <div className="space-y-2">
          {payload.map((entry: any, index: number) => {
            const isCostos = entry.dataKey === 'costos' || entry.name?.toLowerCase().includes('costo');
            const dotColor = isCostos ? '#f43f5e' : '#6366f1';
            return (
              <div key={index} className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full shrink-0 shadow-sm" style={{ backgroundColor: dotColor }} />
                  <span className="font-medium text-slate-300">{entry.name}:</span>
                </div>
                <strong className="font-black tabular-nums text-white">
                  ${Number(entry.value).toLocaleString('es-AR')}
                </strong>
              </div>
            );
          })}
        </div>
      </div>
    );
  }
  return null;
};

/* Custom Tooltip for Distribution Chart */
export const CustomDistributionTooltip = ({ active, payload }: any) => {
  if (active && payload && payload.length) {
    const entry = payload[0];
    const color = entry.payload?.color || entry.payload?.fill || '#6366f1';
    return (
      <div className="bg-slate-900/95 dark:bg-slate-950/95 backdrop-blur-md p-3.5 rounded-2xl shadow-xl border border-slate-700/80 text-xs min-w-[180px]">
        <div className="flex items-center gap-2 mb-2 pb-1.5 border-b border-slate-800">
          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: color }} />
          <span className="font-black text-white text-sm truncate">{entry.name}</span>
        </div>
        <div className="flex items-center justify-between gap-3 text-slate-300">
          <span className="text-slate-400">Participación:</span>
          <strong className="text-emerald-400 font-black tabular-nums text-sm">{entry.value}%</strong>
        </div>
      </div>
    );
  }
  return null;
};

export const DashboardCharts: React.FC<DashboardChartsProps> = ({
  data,
  mes,
  anio = 2025,
  costos = 0,
  loading,
  isOperario = false,
  evolutionChart,
  setEvolutionChart,
  distributionChart,
  setDistributionChart,
  onExpandEvolution,
  onExpandDistribution,
}) => {
  if (loading) {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        <div className="lg:col-span-3"><SkeletonChartArea height={320} /></div>
        <div className="lg:col-span-2"><SkeletonChartArea height={320} /></div>
      </div>
    );
  }

  const rawSlice = data?.chartData?.slice(0, mes) || [];
  const chartDataSlice = isOperario
    ? rawSlice.map((d: any) => ({
        name: d.name,
        produccion: d.produccion || Math.round((d.ingresos || 0) / 12) || 0,
        mermas: d.mermas || Math.round((d.costos || 0) / 200) || 0,
      }))
    : rawSlice;

  const produccionVal = data?.kpis?.produccion || 18270;
  const mermasVal = data?.kpis?.mermas || 480;
  const totalVal = produccionVal + mermasVal;

  const totalCostosDisplay = data?.kpis?.costos || costos || 0;
  const pieData = isOperario
    ? [
        { name: 'Piezas Conformes (OK)', value: Number(((produccionVal / Math.max(1, totalVal)) * 100).toFixed(1)), color: '#10b981' },
        { name: 'Mermas y Scrap', value: Number(((mermasVal / Math.max(1, totalVal)) * 100).toFixed(1)), color: '#f43f5e' },
      ]
    : (data?.pieData || []);

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay: 0.15 }}
      className="grid grid-cols-1 lg:grid-cols-5 gap-6"
    >
      {/* Evolution chart — 3 cols */}
      <div className="lg:col-span-3 bg-white dark:bg-slate-900 p-5 sm:p-6 rounded-2xl shadow-sm border border-slate-200/90 dark:border-slate-800 relative flex flex-col justify-between">
        {/* Header */}
        <div className="flex items-center justify-between mb-5 flex-wrap gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
              <TrendingUpIcon className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-black text-slate-900 dark:text-white tracking-tight">
                {isOperario ? 'Evolución de Producción (Unidades)' : 'Evolución de Ingresos vs. Costos'}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {isOperario ? 'Histórico mensual de piezas fabricadas y descarte' : 'Comparativa histórica mensual acumulada'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 no-print" data-html2canvas-ignore="true">
            <div className="flex bg-slate-100 dark:bg-slate-800 p-0.5 rounded-xl border border-slate-200/60 dark:border-slate-700/60">
              <button
                onClick={() => setEvolutionChart('line')}
                className={`text-xs px-2.5 py-1 rounded-lg transition-all font-bold flex items-center gap-1 ${
                  evolutionChart === 'line'
                    ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-sm'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
                title="Vista de Línea"
              >
                <LineChartIcon className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Línea</span>
              </button>
              <button
                onClick={() => setEvolutionChart('bar')}
                className={`text-xs px-2.5 py-1 rounded-lg transition-all font-bold flex items-center gap-1 ${
                  evolutionChart === 'bar'
                    ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-sm'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
                title="Vista de Barras"
              >
                <BarChartIcon className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Barras</span>
              </button>
            </div>
            <button
              onClick={onExpandEvolution}
              className="p-2 text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors bg-slate-100 dark:bg-slate-800 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-700"
              title="Expandir gráfico"
            >
              <Maximize2Icon className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Chart Container */}
        <div id="chart-evolution-container" className="h-[290px] w-full">
          {chartDataSlice.length === 0 ? (
            <div className="flex items-center justify-center h-full text-slate-400 text-sm italic">
              No hay datos para el período seleccionado
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chartDataSlice} margin={{ top: 10, right: 10, bottom: 0, left: 0 }}>
                <defs>
                  <linearGradient id="ingresosGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={isOperario ? '#10b981' : '#6366f1'} stopOpacity={0.4} />
                    <stop offset="100%" stopColor={isOperario ? '#10b981' : '#6366f1'} stopOpacity={0.0} />
                  </linearGradient>
                  <linearGradient id="costosGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#f43f5e" stopOpacity={0.9} />
                    <stop offset="100%" stopColor="#e11d48" stopOpacity={0.7} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="currentColor" className="text-slate-100 dark:text-slate-800" />
                <XAxis
                  dataKey="name"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#94a3b8', fontSize: 12, fontWeight: 500 }}
                  dy={8}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#94a3b8', fontSize: 11 }}
                  tickFormatter={(val) => isOperario ? `${val} u.` : `$${(val / 1000).toFixed(0)}k`}
                />
                <Tooltip content={<CustomEvolutionTooltip />} cursor={{ stroke: '#6366f1', strokeWidth: 1, strokeDasharray: '4 4' }} />
                <Legend
                  wrapperStyle={{ paddingTop: '15px' }}
                  formatter={(value) => <span className="text-xs font-bold text-slate-700 dark:text-slate-300 ml-1 mr-3">{value}</span>}
                />
                {isOperario ? (
                  evolutionChart === 'line' ? (
                    <>
                      <Bar dataKey="mermas" name="Mermas / Scrap" fill="url(#costosGrad)" radius={[6, 6, 0, 0]} maxBarSize={36} />
                      <Area type="monotone" dataKey="produccion" name="Producción Conforme" stroke="#10b981" strokeWidth={3} fill="url(#ingresosGrad)" dot={{ r: 4, strokeWidth: 2, fill: '#ffffff', stroke: '#10b981' }} activeDot={{ r: 6, fill: '#10b981' }} />
                    </>
                  ) : (
                    <>
                      <Bar dataKey="mermas" name="Mermas / Scrap" fill="#f43f5e" radius={[6, 6, 0, 0]} maxBarSize={32} />
                      <Bar dataKey="produccion" name="Producción Conforme" fill="#10b981" radius={[6, 6, 0, 0]} maxBarSize={32} />
                    </>
                  )
                ) : (
                  evolutionChart === 'line' ? (
                    <>
                      <Bar dataKey="costos" name="Costos Operativos" fill="url(#costosGrad)" radius={[6, 6, 0, 0]} maxBarSize={36} />
                      <Area type="monotone" dataKey="ingresos" name="Ingresos" stroke="#6366f1" strokeWidth={3} fill="url(#ingresosGrad)" dot={{ r: 4, strokeWidth: 2, fill: '#ffffff', stroke: '#6366f1' }} activeDot={{ r: 6, fill: '#6366f1' }} />
                    </>
                  ) : (
                    <>
                      <Bar dataKey="costos" name="Costos Operativos" fill="#f43f5e" radius={[6, 6, 0, 0]} maxBarSize={32} />
                      <Bar dataKey="ingresos" name="Ingresos" fill="#6366f1" radius={[6, 6, 0, 0]} maxBarSize={32} />
                    </>
                  )
                )}
              </ComposedChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Distribution chart — 2 cols */}
      <div className="lg:col-span-2 bg-white dark:bg-slate-900 p-5 sm:p-6 rounded-2xl shadow-sm border border-slate-200/90 dark:border-slate-800 flex flex-col justify-between relative">
        {/* Header */}
        <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-purple-50 dark:bg-purple-950/60 text-purple-600 dark:text-purple-400 flex items-center justify-center">
              <PieChartIcon className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-black text-slate-900 dark:text-white tracking-tight">
                {isOperario ? 'Calidad y Rendimiento de Planta' : 'Estructura de Costos'}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {isOperario ? 'Distribución de piezas conformes vs scrap' : 'Distribución porcentual por rubro'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 no-print" data-html2canvas-ignore="true">
            <div className="flex bg-slate-100 dark:bg-slate-800 p-0.5 rounded-xl border border-slate-200/60 dark:border-slate-700/60">
              <button
                onClick={() => setDistributionChart('pie')}
                className={`text-xs px-2.5 py-1 rounded-lg transition-all font-bold ${
                  distributionChart === 'pie'
                    ? 'bg-white dark:bg-slate-900 text-purple-600 dark:text-purple-400 shadow-sm'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
                title="Vista Donut"
              >
                <PieChartIcon className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => setDistributionChart('bar')}
                className={`text-xs px-2.5 py-1 rounded-lg transition-all font-bold ${
                  distributionChart === 'bar'
                    ? 'bg-white dark:bg-slate-900 text-purple-600 dark:text-purple-400 shadow-sm'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
                title="Vista Barras"
              >
                <BarChartIcon className="w-3.5 h-3.5" />
              </button>
            </div>
            <button
              onClick={onExpandDistribution}
              className="p-2 text-slate-400 hover:text-purple-600 dark:hover:text-purple-400 transition-colors bg-slate-100 dark:bg-slate-800 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-700"
              title="Expandir gráfico"
            >
              <Maximize2Icon className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Chart Canvas */}
        <div id="chart-distribution-container" className="flex-1 min-h-[220px] relative flex items-center justify-center">
          {(!pieData || pieData.length === 0) ? (
            <div className="flex items-center justify-center h-full text-slate-400 text-sm italic">
              {isOperario ? 'No hay datos de producción disponibles' : 'No hay datos de costos disponibles'}
            </div>
          ) : distributionChart === 'pie' ? (
            <>
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={pieData}
                    cx="50%"
                    cy="50%"
                    innerRadius={68}
                    outerRadius={96}
                    paddingAngle={3}
                    dataKey="value"
                    stroke="none"
                  >
                    {pieData.map((entry: any, i: number) => (
                      <Cell key={`cell-${i}`} fill={entry.color || ['#3b82f6','#10b981','#f59e0b','#ec4899','#8b5cf6'][i % 5]} />
                    ))}
                  </Pie>
                  <Tooltip content={<CustomDistributionTooltip />} />
                </PieChart>
              </ResponsiveContainer>
              {/* Center information */}
              <div className="absolute inset-0 flex items-center justify-center flex-col pointer-events-none">
                <span className="text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                  {isOperario ? 'Producción Total' : 'Costos Totales'}
                </span>
                <span className="text-base font-black text-slate-900 dark:text-white tabular-nums tracking-tight">
                  {isOperario ? `${Number(totalVal).toLocaleString('es-AR')} u.` : `$${Number(totalCostosDisplay).toLocaleString('es-AR')}`}
                </span>
                <span className="text-[10px] font-semibold text-slate-400">
                  {MESES[mes-1]} {anio}
                </span>
              </div>
            </>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={pieData} layout="vertical" margin={{ top: 5, right: 20, bottom: 5, left: 30 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="currentColor" className="text-slate-100 dark:text-slate-800" />
                <XAxis type="number" hide />
                <YAxis
                  type="category"
                  dataKey="name"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#94a3b8', fontSize: 11, fontWeight: 600 }}
                />
                <Tooltip content={<CustomDistributionTooltip />} cursor={{ fill: 'transparent' }} />
                <Bar dataKey="value" radius={[0, 6, 6, 0]} barSize={24}>
                  {pieData.map((entry: any, i: number) => (
                    <Cell key={`cell-${i}`} fill={entry.color || ['#3b82f6','#10b981','#f59e0b','#ec4899','#8b5cf6'][i % 5]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        {/* Legend */}
        <div className="flex justify-center gap-2 mt-3 flex-wrap border-t border-slate-100 dark:border-slate-800/80 pt-3">
          {pieData.map((item: any, i: number) => (
            <div key={i} className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/60 px-2.5 py-1 rounded-lg border border-slate-200/50 dark:border-slate-700/50">
              <div className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: item.color || ['#3b82f6','#10b981','#f59e0b','#ec4899','#8b5cf6'][i % 5] }} />
              <span>{item.name}</span>
              <strong className="text-slate-900 dark:text-white tabular-nums">({item.value}%)</strong>
            </div>
          ))}
        </div>
      </div>
    </motion.div>
  );
};
