import React, { useState, useEffect } from 'react';
import API_URL from '../config/api';
import { useAuth } from '../contexts/AuthContext';
import {
  LayersIcon,
  BarChart3Icon,
  PieChartIcon,
  TrendingUpIcon,
  InfoIcon,
  RefreshCwIcon,
  SparklesIcon,
  TableIcon,
  ListFilterIcon,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Legend,
} from 'recharts';

interface ExtraDimensionsProps {
  modulo: 'operaciones' | 'finanzas';
  mes?: number;
  anio?: number;
}

const COLORS = [
  '#6366F1', // Indigo
  '#10B981', // Emerald
  '#F59E0B', // Amber
  '#3B82F6', // Blue
  '#EC4899', // Pink
  '#8B5CF6', // Purple
  '#14B8A6', // Teal
  '#F97316', // Orange
  '#64748B', // Slate
];

export function ExtraDimensionsAnalytics({ modulo, mes, anio }: ExtraDimensionsProps) {
  const { apiFetch } = useAuth();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [selectedDimKey, setSelectedDimKey] = useState<string>('');
  const [chartType, setChartType] = useState<'bar' | 'pie'>('bar');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const fetchExtraDimensions = async () => {
    setLoading(true);
    try {
      let url = `${API_URL}/api/data/extra-dimensions?modulo=${modulo}`;
      if (mes) url += `&mes=${mes}`;
      if (anio) url += `&anio=${anio}`;

      const res = await apiFetch(url);
      if (res.ok) {
        const json = await res.json();
        setData(json);
        if (json.dimensions && json.dimensions.length > 0) {
          setSelectedDimKey(json.dimensions[0].key);
        }
      }
    } catch (err) {
      console.error('Error fetching extra dimensions:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchExtraDimensions();
  }, [modulo, mes, anio]);

  if (loading) {
    return (
      <div className="bg-white dark:bg-surface border border-slate-200 dark:border-slate-800 rounded-2xl p-8 flex flex-col items-center justify-center text-center shadow-sm">
        <RefreshCwIcon className="w-6 h-6 text-primary animate-spin mb-3" />
        <p className="text-sm font-semibold text-textMain">Analizando dimensiones adicionales del Excel...</p>
        <p className="text-xs text-textMuted mt-1">Escaneando atributos extendidos del período seleccionado</p>
      </div>
    );
  }

  if (!data || !data.has_extra_data || !data.dimensions || data.dimensions.length === 0) {
    return (
      <div className="bg-white dark:bg-surface border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 shrink-0">
            <InfoIcon className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-sm font-bold text-textMain">Datos y Dimensiones Personalizadas del Excel</h4>
            <p className="text-xs text-textMuted mt-1 leading-relaxed">
              En este período todos los datos corresponden a las dimensiones estándar del sistema ({modulo === 'operaciones' ? 'Máquinas, Productos y Mermas' : 'Productos, Costos y Precios'}).
              Cuando cargue un archivo con columnas adicionales (como <em>Turno</em>, <em>Operario</em>, <em>Lote</em>, <em>Línea</em>, <em>Vendedor</em> o <em>Segmento</em>), el sistema generará automáticamente sus gráficos y desgloses aquí abajo.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const currentDim = data.dimensions.find((d: any) => d.key === selectedDimKey) || data.dimensions[0];
  const distributionData = currentDim?.distribution || [];
  const filteredDistribution = distributionData.filter((item: any) =>
    item.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="bg-white dark:bg-surface border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-5">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 shrink-0">
            <LayersIcon className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-bold text-textMain">
                Dimensiones y Datos Adicionales Detectados
              </h3>
              <span className="text-[10px] font-bold bg-indigo-100 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 px-2 py-0.5 rounded-full flex items-center gap-1">
                <SparklesIcon className="w-3 h-3" />
                {data.dimensions.length} campo{data.dimensions.length !== 1 ? 's' : ''} extra
              </span>
            </div>
            <p className="text-xs text-textMuted mt-0.5">
              Visualización y cruce analítico de columnas específicas detectadas en sus Excels de {modulo === 'operaciones' ? 'planta' : 'finanzas'}
            </p>
          </div>
        </div>

        {/* Dimension selector pills */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-xs text-textMuted font-semibold mr-1 flex items-center gap-1">
            <ListFilterIcon className="w-3.5 h-3.5" /> Explorar:
          </span>
          {data.dimensions.map((dim: any) => (
            <button
              key={dim.key}
              onClick={() => setSelectedDimKey(dim.key)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all border ${
                selectedDimKey === dim.key
                  ? 'bg-primary text-white border-primary shadow-sm shadow-primary/20'
                  : 'bg-slate-50 dark:bg-slate-800/60 text-textMuted border-slate-200 dark:border-slate-700 hover:text-textMain hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {dim.label}
              <span className="ml-1.5 opacity-70 text-[10px]">({dim.total_distinct})</span>
            </button>
          ))}
        </div>
      </div>

      {/* Main Analytics Cards Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Interactive Visual Chart */}
        <div className="lg:col-span-7 bg-slate-50/50 dark:bg-slate-900/40 border border-slate-200/80 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h4 className="text-sm font-bold text-textMain flex items-center gap-2">
                <span>Distribución por {currentDim.label}</span>
              </h4>
              <p className="text-xs text-textMuted">
                Frecuencia y proporción de registros en base a {currentDim.label}
              </p>
            </div>
            <div className="flex items-center gap-1 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg p-0.5">
              <button
                onClick={() => setChartType('bar')}
                className={`p-1.5 rounded-md text-xs font-medium transition-all ${
                  chartType === 'bar'
                    ? 'bg-primary text-white shadow-xs'
                    : 'text-textMuted hover:text-textMain'
                }`}
                title="Gráfico de Barras"
              >
                <BarChart3Icon className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => setChartType('pie')}
                className={`p-1.5 rounded-md text-xs font-medium transition-all ${
                  chartType === 'pie'
                    ? 'bg-primary text-white shadow-xs'
                    : 'text-textMuted hover:text-textMain'
                }`}
                title="Gráfico Circular"
              >
                <PieChartIcon className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="h-[280px] w-full">
            {chartType === 'bar' ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={distributionData} margin={{ top: 10, right: 10, left: -20, bottom: 25 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.2)" />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 11, fill: '#94a3b8' }}
                    interval={0}
                    angle={-20}
                    textAnchor="end"
                  />
                  <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderRadius: '0.75rem',
                      border: '1px solid #334155',
                      color: '#f8fafc',
                      fontSize: '12px',
                      boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.6)',
                      padding: '8px 12px',
                    }}
                    itemStyle={{ color: '#f8fafc', fontWeight: 600, fontSize: '12px' }}
                    labelStyle={{ color: '#94a3b8', fontWeight: 500, fontSize: '11px', marginBottom: '4px' }}
                    cursor={{ fill: 'rgba(255, 255, 255, 0.05)' }}
                    formatter={(val: any) => [
                      `${val} registros (${distributionData.find((d: any) => d.count === val)?.percentage || 0}%)`,
                      'Frecuencia',
                    ]}
                  />
                  <Bar dataKey="count" radius={[6, 6, 0, 0]}>
                    {distributionData.map((d: any, index: number) => (
                      <Cell 
                        key={`cell-${index}`} 
                        fill={d.name === 'Otros' ? '#64748b' : COLORS[index % COLORS.length]} 
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={distributionData}
                    cx="50%"
                    cy="50%"
                    innerRadius={55}
                    outerRadius={95}
                    paddingAngle={3}
                    dataKey="count"
                  >
                    {distributionData.map((d: any, index: number) => (
                      <Cell 
                        key={`cell-${index}`} 
                        fill={d.name === 'Otros' ? '#64748b' : COLORS[index % COLORS.length]} 
                      />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderRadius: '0.75rem',
                      border: '1px solid #334155',
                      color: '#f8fafc',
                      fontSize: '12px',
                      boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.6)',
                      padding: '8px 12px',
                    }}
                    itemStyle={{ color: '#f8fafc', fontWeight: 600, fontSize: '12px' }}
                    labelStyle={{ color: '#94a3b8', fontWeight: 500, fontSize: '11px', marginBottom: '4px' }}
                    formatter={(val: any, _: any, item: any) => [
                      `${val} registros (${item.payload.percentage}%)`,
                      item.payload.name,
                    ]}
                  />
                  <Legend
                    wrapperStyle={{ fontSize: '11px', paddingTop: '10px' }}
                    formatter={(value: any) => <span className="text-slate-700 dark:text-slate-300 font-medium">{value}</span>}
                  />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Right: Breakdown Table & Metric Share */}
        <div className="lg:col-span-5 flex flex-col bg-slate-50/50 dark:bg-slate-900/40 border border-slate-200/80 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <h4 className="text-sm font-bold text-textMain flex items-center gap-1.5">
              <TableIcon className="w-4 h-4 text-primary" />
              <span>Desglose por {currentDim.label}</span>
            </h4>
            <span className="text-xs text-textMuted font-medium">
              {currentDim.total_distinct} valor{currentDim.total_distinct !== 1 ? 'es' : ''} distintos
            </span>
          </div>

          <div className="mb-3">
            <input
              type="text"
              placeholder={`Filtrar ${currentDim.label.toLowerCase()}...`}
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs rounded-lg px-3 py-2 text-textMain focus:outline-none focus:ring-1 focus:ring-primary"
            />
          </div>

          <div className="flex-1 overflow-y-auto max-h-[220px] space-y-2 pr-1 divide-y divide-slate-100 dark:divide-slate-800/60">
            {filteredDistribution.map((item: any, i: number) => {
              const color = COLORS[i % COLORS.length];
              return (
                <div key={item.name} className="pt-2 first:pt-0 flex items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: color }} />
                    <span className="font-semibold text-textMain truncate" title={item.name}>
                      {item.name}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 text-right shrink-0">
                    <span className="text-textMuted tabular-nums">
                      {item.count} reg.
                    </span>
                    <span className="font-bold text-textMain tabular-nums w-12 text-right">
                      {item.percentage}%
                    </span>
                  </div>
                </div>
              );
            })}
            {filteredDistribution.length === 0 && (
              <p className="text-xs text-textMuted italic py-4 text-center">No se encontraron coincidencias</p>
            )}
          </div>

          {/* Metric impact footnote */}
          <div className="mt-4 pt-3 border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-between text-xs text-textMuted">
            <span>Total registros evaluados:</span>
            <span className="font-bold text-textMain tabular-nums">{currentDim.total_items}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
