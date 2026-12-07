import API_URL from '../config/api';
import React, { useState, useEffect, useRef } from 'react';
import { AppLayout } from '../components/AppLayout';
import { useAuth } from '../contexts/AuthContext';
import { ExtraDimensionsAnalytics } from '../components/ExtraDimensionsAnalytics';
import { motion, AnimatePresence } from 'framer-motion';
import {
  WrenchIcon,
  ActivityIcon,
  AlertTriangleIcon,
  CheckCircle2Icon,
  RefreshCwIcon,
  InfoIcon,
  FactoryIcon,
  TrendingUpIcon,
  TrendingDownIcon,
  TargetIcon,
  ShieldCheckIcon,
  PackageIcon,
  BarChart3Icon,
  PieChartIcon,
  ArrowUpRightIcon,
  SparklesIcon,
  LightbulbIcon,
  CalendarIcon,
  ChevronDownIcon,
  GaugeIcon,
  ZapIcon,
  LayersIcon,
  AlertCircleIcon,
  CircleDotIcon,
  ClipboardListIcon,
  XIcon,
  Maximize2Icon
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
  AreaChart,
  Area
} from 'recharts';

const MONTHS = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

export function OperacionesPage() {
  const [mes, setMesState] = useState<number>(() => {
    const saved = localStorage.getItem('bizlens_selected_mes');
    return saved ? parseInt(saved, 10) : 3;
  });
  const [anio, setAnioState] = useState<number>(() => {
    const saved = localStorage.getItem('bizlens_selected_anio');
    return saved ? parseInt(saved, 10) : 2025;
  });

  const setMes = (m: number) => {
    setMesState(m);
    localStorage.setItem('bizlens_selected_mes', String(m));
  };
  const setAnio = (a: number) => {
    setAnioState(a);
    localStorage.setItem('bizlens_selected_anio', String(a));
  };
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<any>(null);
  const [isDateMenuOpen, setIsDateMenuOpen] = useState(false);
  const dateMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dateMenuRef.current && !dateMenuRef.current.contains(event.target as Node)) {
        setIsDateMenuOpen(false);
      }
    }
    if (isDateMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isDateMenuOpen]);
  
  const [chartType, setChartType] = useState<'pie' | 'bar'>('pie');
  const [isAllProductsModalOpen, setIsAllProductsModalOpen] = useState(false);
  const { apiFetch, activeTenant } = useAuth();

  /* ── Auto-sync con el período más reciente con datos ── */
  useEffect(() => {
    const checkLatest = async () => {
      try {
        const res = await apiFetch(`${API_URL}/api/dashboard/latest-period`);
        if (res.ok) {
          const lp = await res.json();
          if (lp.has_data) {
            const savedMes = localStorage.getItem('bizlens_selected_mes');
            const savedAnio = localStorage.getItem('bizlens_selected_anio');
            if (!savedMes || (parseInt(savedMes, 10) === 3 && parseInt(savedAnio || '2025', 10) === 2025)) {
              setMes(lp.mes);
              setAnio(lp.anio);
            }
          }
        }
      } catch { /* silent */ }
    };
    checkLatest();
  }, [activeTenant?.id]);

  useEffect(() => {
    const fetchStats = async () => {
      setLoading(true);
      try {
        const res = await apiFetch(`${API_URL}/api/dashboard/stats?mes=${mes}&anio=${anio}`);
        if (res.ok) {
          setData(await res.json());
        }
      } catch (e) {
        console.error("Error fetching operations stats", e);
      } finally {
        setLoading(false);
      }
    };
    fetchStats();
  }, [mes, anio, activeTenant?.id, apiFetch]);

  const formatNumber = (val: number) => new Intl.NumberFormat('es-AR').format(val);
  const formatCurrency = (val: number) => new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 }).format(val);

  // --- KPIs ---
  const totalOk = data?.kpis?.produccion || data?.kpis?.total_ok || 0;
  const totalMerma = data?.kpis?.mermas || data?.kpis?.total_merma || 0;
  const produccionTotal = totalOk + totalMerma;
  const eficiencia = produccionTotal > 0 ? (totalOk / produccionTotal) * 100 : 0;
  const mermaPct = produccionTotal > 0 ? (totalMerma / produccionTotal) * 100 : 0;
  const oee = data?.kpis?.oee || 0;
  const ingresos = data?.kpis?.ingresos || 0;
  const costos = data?.kpis?.costos || 0;
  const costoMateria = data?.kpis?.costo_materia_prima || 0;
  const costoUnitario = totalOk > 0 ? costos / totalOk : 0;
  const ingresoUnitario = totalOk > 0 ? ingresos / totalOk : 0;

  // --- Pie Chart Data ---
  const pieData = [
    { name: 'Aprobadas', value: totalOk, color: '#10B981' },
    { name: 'Mermas', value: totalMerma, color: '#EF4444' }
  ];

  // --- Bar Chart: Producción por producto ---
  const productBarData = (data?.tableData || []).map((p: any) => ({
    name: p.name.length > 12 ? p.name.substring(0, 12) + '...' : p.name,
    fullName: p.name,
    units: p.units || 0,
    sku: p.sku
  }));

  // --- Indicadores de piso de planta ---
  const floorIndicators = [
    {
      label: 'Producción Total',
      value: formatNumber(produccionTotal),
      sub: 'Unidades fabricadas',
      icon: <FactoryIcon className="w-5 h-5" />,
      color: 'indigo'
    },
    {
      label: 'Unidades Aprobadas',
      value: formatNumber(totalOk),
      sub: `${eficiencia.toFixed(1)}% de aprobación`,
      icon: <CheckCircle2Icon className="w-5 h-5" />,
      color: 'emerald'
    },
    {
      label: 'Mermas / Rechazos',
      value: formatNumber(totalMerma),
      sub: `${mermaPct.toFixed(1)}% del total`,
      icon: <AlertTriangleIcon className="w-5 h-5" />,
      color: mermaPct > 5 ? 'red' : 'amber'
    },
    {
      label: data?.kpis?.oee_label || 'Tasa de Calidad',
      value: `${oee}%`,
      sub: data?.kpis?.oee_sub || (data?.kpis?.oee_tipo === 'completo' ? 'D × R × C (Completo)' : 'Componente del OEE (Piezas OK)'),
      icon: <GaugeIcon className="w-5 h-5" />,
      color: oee >= 85 ? 'emerald' : oee >= 70 ? 'amber' : 'red'
    },
    {
      label: 'Costo Unitario Prom.',
      value: formatCurrency(costoUnitario),
      sub: 'Por unidad producida',
      icon: <ZapIcon className="w-5 h-5" />,
      color: 'sky'
    },
    {
      label: 'Ingreso Unitario Prom.',
      value: formatCurrency(ingresoUnitario),
      sub: 'Por unidad vendida',
      icon: <TrendingUpIcon className="w-5 h-5" />,
      color: 'violet'
    }
  ];

  const colorMap: any = {
    indigo: { bg: 'bg-indigo-50 dark:bg-slate-800/50', border: 'border-indigo-100 dark:border-slate-800/50', icon: 'bg-indigo-100 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-400' },
    emerald: { bg: 'bg-emerald-50 dark:bg-slate-800/50', border: 'border-emerald-100 dark:border-slate-800/50', icon: 'bg-emerald-100 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-400' },
    amber: { bg: 'bg-amber-50 dark:bg-slate-800/50', border: 'border-amber-100 dark:border-slate-800/50', icon: 'bg-amber-100 text-amber-600 dark:bg-amber-500/20 dark:text-amber-400' },
    red: { bg: 'bg-red-50 dark:bg-slate-800/50', border: 'border-red-100 dark:border-slate-800/50', icon: 'bg-red-100 text-red-600 dark:bg-red-500/20 dark:text-red-400' },
    sky: { bg: 'bg-sky-50 dark:bg-slate-800/50', border: 'border-sky-100 dark:border-slate-800/50', icon: 'bg-sky-100 text-sky-600 dark:bg-sky-500/20 dark:text-sky-400' },
    violet: { bg: 'bg-violet-50 dark:bg-slate-800/50', border: 'border-violet-100 dark:border-slate-800/50', icon: 'bg-violet-100 text-violet-600 dark:bg-violet-500/20 dark:text-violet-400' }
  };

  // --- Análisis de mermas por producto ---
  const mermaAnalysis = (data?.tableData || []).map((p: any) => {
    // Simulamos merma proporcional al margen (productos de menor margen = más merma probablemente)
    const marginNum = parseFloat(p.margin?.replace('%', '') || '0');
    const estimatedMerma = marginNum < 40 ? 'Alto' : marginNum < 50 ? 'Medio' : 'Bajo';
    const estimatedColor = marginNum < 40 ? 'red' : marginNum < 50 ? 'amber' : 'emerald';
    return {
      sku: p.sku,
      name: p.name,
      units: p.units,
      margin: p.margin,
      riskLevel: estimatedMerma,
      riskColor: estimatedColor
    };
  });

  // --- Recomendaciones operativas ---
  const recommendations: any[] = [];

  if (data && data.kpis) {
    if (eficiencia >= 95) {
      recommendations.push({
        type: 'success', icon: <ShieldCheckIcon className="w-5 h-5 text-emerald-600" />,
        title: 'Eficiencia de producción excelente',
        desc: `La tasa de aprobación es del ${eficiencia.toFixed(1)}%. Los protocolos de calidad están funcionando correctamente. Mantenga los estándares actuales.`
      });
    } else if (eficiencia >= 90) {
      recommendations.push({
        type: 'info', icon: <InfoIcon className="w-5 h-5 text-primary" />,
        title: 'Eficiencia aceptable, con margen de mejora',
        desc: `La tasa de aprobación es del ${eficiencia.toFixed(1)}%. Revise las líneas con mayor tasa de rechazo para identificar oportunidades de optimización.`
      });
    } else {
      recommendations.push({
        type: 'warning', icon: <AlertTriangleIcon className="w-5 h-5 text-amber-600" />,
        title: 'Eficiencia por debajo del estándar',
        desc: `La tasa de aprobación es del ${eficiencia.toFixed(1)}%. Es necesario realizar un análisis profundo de las causas raíz de los rechazos y mermas.`
      });
    }

    if (mermaPct > 5) {
      recommendations.push({
        type: 'warning', icon: <AlertCircleIcon className="w-5 h-5 text-red-500" />,
        title: 'Nivel de mermas crítico',
        desc: `Las mermas representan el ${mermaPct.toFixed(1)}% del total producido (umbral: 5%). Programe una auditoría de calidad urgente y revise los procesos de las líneas más afectadas.`
      });
    } else {
      recommendations.push({
        type: 'success', icon: <TargetIcon className="w-5 h-5 text-emerald-600" />,
        title: 'Mermas bajo control',
        desc: `Las mermas están en ${mermaPct.toFixed(1)}%, dentro del umbral del 5%. Continúe monitoreando para mantener la estabilidad operativa.`
      });
    }

    if (costoUnitario > 0 && ingresoUnitario > 0) {
      const margenUnit = ((ingresoUnitario - costoUnitario) / ingresoUnitario) * 100;
      recommendations.push({
        type: margenUnit >= 20 ? 'success' : 'warning',
        icon: margenUnit >= 20 ? <TrendingUpIcon className="w-5 h-5 text-emerald-600" /> : <TrendingDownIcon className="w-5 h-5 text-amber-600" />,
        title: margenUnit >= 20 ? 'Margen unitario saludable' : 'Margen unitario ajustado',
        desc: margenUnit >= 20 
          ? `El margen por unidad es de ${margenUnit.toFixed(1)}%. Los costos de producción están bien controlados en relación a los ingresos por venta.`
          : `El margen por unidad es de ${margenUnit.toFixed(1)}%. Considere negociar mejores precios con proveedores o buscar eficiencias en el proceso productivo.`
      });
    }

    recommendations.push({
      type: 'tip', icon: <LightbulbIcon className="w-5 h-5 text-primary" />,
      title: 'Mejora continua',
      desc: 'Implemente ciclos de revisión semanal de indicadores de piso de planta. Utilice los reportes de IA para anticipar tendencias en mermas y eficiencia antes de que afecten la rentabilidad.'
    });
  }

  return (
    <AppLayout breadcrumb="Inicio / Operaciones" showChat={true}>
      <div className="flex flex-col gap-8 max-w-7xl mx-auto">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-textMain">Control de Piso de Planta y Mermas</h1>
            <p className="text-sm text-textMuted mt-1">Supervisión detallada de producción, calidad y eficiencia operativa.</p>
          </div>
          <div className="flex items-center gap-3">
            {/* Date Selector */}
            <div className="relative" ref={dateMenuRef}>
              <button 
                onClick={() => setIsDateMenuOpen(!isDateMenuOpen)}
                className="flex items-center gap-2 bg-white border border-slate-200 px-4 py-2.5 rounded-xl hover:border-slate-300 transition-all text-sm font-medium shadow-sm"
              >
                <CalendarIcon className="w-4 h-4 text-primary" />
                <span>{MONTHS[mes - 1]} {anio}</span>
                <ChevronDownIcon className={`w-4 h-4 text-slate-400 transition-transform ${isDateMenuOpen ? 'rotate-180' : ''}`} />
              </button>
              <AnimatePresence>
                {isDateMenuOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 10, scale: 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 10, scale: 0.95 }}
                    transition={{ duration: 0.15 }}
                    className="absolute right-0 top-12 bg-white border border-slate-200 rounded-xl shadow-xl z-50 p-4 w-[280px]"
                  >
                  <p className="text-xs font-semibold text-textMuted uppercase mb-2">Mes</p>
                  <div className="grid grid-cols-3 gap-1.5 mb-4">
                    {MONTHS.map((m, i) => (
                      <button
                        key={i}
                        onClick={() => { setMes(i + 1); }}
                        className={`text-xs py-1.5 rounded-lg transition-all font-medium ${mes === i + 1 ? 'bg-primary text-white shadow-sm' : 'hover:bg-slate-100 text-textMain'}`}
                      >{m.substring(0, 3)}</button>
                    ))}
                  </div>
                  <p className="text-xs font-semibold text-textMuted uppercase mb-2">Año</p>
                  <div className="grid grid-cols-3 gap-1.5 max-h-[120px] overflow-y-auto pr-1" style={{ scrollbarWidth: 'thin' }}>
                    {Array.from({ length: 15 }, (_, i) => new Date().getFullYear() - 10 + i).map(y => (
                      <button
                        key={y}
                        onClick={() => { setAnio(y); setIsDateMenuOpen(false); }}
                        className={`text-xs py-1.5 rounded-lg transition-all font-medium ${anio === y ? 'bg-primary text-white shadow-sm' : 'hover:bg-slate-100 dark:hover:bg-slate-700 text-textMain'}`}
                      >{y}</button>
                    ))}
                  </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
            <button onClick={() => window.location.reload()} className="flex items-center gap-2 bg-white border border-slate-200 text-textMain px-4 py-2.5 rounded-xl hover:bg-slate-50 hover:border-slate-300 transition-all text-sm font-medium shadow-sm">
              <RefreshCwIcon className="w-4 h-4" />
              Actualizar
            </button>
          </div>
        </div>

        {loading ? (
          <div className="flex flex-col items-center justify-center py-20 gap-3">
            <RefreshCwIcon className="w-8 h-8 text-primary animate-spin" />
            <p className="text-sm text-textMuted">Cargando indicadores operativos...</p>
          </div>
        ) : (
          <>
            {/* === SECCIÓN 1: KPIs de Piso de Planta === */}
            <div>
              <div className="flex items-center gap-2 mb-4">
                <FactoryIcon className="w-5 h-5 text-primary" />
                <h2 className="text-lg font-bold text-textMain">Indicadores de Piso de Planta</h2>
                <span className="text-xs text-textMuted ml-auto bg-slate-100 px-2 py-0.5 rounded-full">{MONTHS[mes - 1]} {anio}</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {floorIndicators.map((ind, i) => {
                  const c = colorMap[ind.color];
                  return (
                    <div key={i} className={`${c.bg} ${c.border} border rounded-xl p-5 transition-all hover:shadow-md`}>
                      <div className="flex items-center gap-3 mb-3">
                        <div className={`p-2 rounded-lg ${c.icon}`}>{ind.icon}</div>
                        <p className="text-xs text-textMuted font-semibold uppercase tracking-wider">{ind.label}</p>
                      </div>
                      <p className="text-2xl font-bold text-textMain mb-1">{ind.value}</p>
                      <p className="text-xs text-textMuted">{ind.sub}</p>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* === SECCIÓN 2: Gráficos === */}
            <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
              {/* Distribución de Calidad */}
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 lg:col-span-2">
                <div className="flex items-center justify-between mb-6">
                  <div className="flex items-center gap-2">
                    <PieChartIcon className="w-4 h-4 text-primary" />
                    <h3 className="text-sm font-bold text-textMain uppercase tracking-wider">Distribución de Calidad</h3>
                  </div>
                  <div className="flex bg-slate-100 rounded-lg p-0.5">
                    <button onClick={() => setChartType('pie')} className={`text-xs px-2.5 py-1 rounded-md transition-all font-medium ${chartType === 'pie' ? 'bg-white shadow-sm text-primary' : 'text-textMuted'}`}>Torta</button>
                    <button onClick={() => setChartType('bar')} className={`text-xs px-2.5 py-1 rounded-md transition-all font-medium ${chartType === 'bar' ? 'bg-white shadow-sm text-primary' : 'text-textMuted'}`}>Barras</button>
                  </div>
                </div>
                <div className="h-[250px]">
                  {produccionTotal > 0 ? (
                    <ResponsiveContainer width="100%" height="100%">
                      {chartType === 'pie' ? (
                        <PieChart>
                          <Pie data={pieData} cx="50%" cy="50%" innerRadius={55} outerRadius={80} paddingAngle={5} dataKey="value" stroke="none">
                            {pieData.map((entry, index) => (<Cell key={`cell-${index}`} fill={entry.color} />))}
                          </Pie>
                          <Tooltip formatter={(value: number) => formatNumber(value)} />
                          <Legend verticalAlign="bottom" height={36} />
                        </PieChart>
                      ) : (
                        <BarChart data={pieData}>
                          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                          <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                          <YAxis tick={{ fontSize: 12 }} />
                          <Tooltip formatter={(value: number) => formatNumber(value)} />
                          <Bar dataKey="value" radius={[6, 6, 0, 0]}>
                            {pieData.map((entry, index) => (<Cell key={`cell-${index}`} fill={entry.color} />))}
                          </Bar>
                        </BarChart>
                      )}
                    </ResponsiveContainer>
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center text-slate-400">
                      <WrenchIcon className="w-8 h-8 mb-2 opacity-50" />
                      <span className="text-sm">Sin datos de producción</span>
                    </div>
                  )}
                </div>
                {produccionTotal > 0 && (
                  <div className="mt-4 grid grid-cols-2 gap-3">
                    <div className="bg-emerald-50 rounded-lg p-3 text-center">
                      <p className="text-xs text-emerald-600 font-medium">Aprobación</p>
                      <p className="text-lg font-bold text-emerald-700">{eficiencia.toFixed(1)}%</p>
                    </div>
                    <div className="bg-red-50 rounded-lg p-3 text-center">
                      <p className="text-xs text-red-600 font-medium">Rechazo</p>
                      <p className="text-lg font-bold text-red-700">{mermaPct.toFixed(1)}%</p>
                    </div>
                  </div>
                )}
              </div>

              {/* Producción por Producto */}
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 lg:col-span-3">
                <div className="flex items-center gap-2 mb-6">
                  <BarChart3Icon className="w-4 h-4 text-primary" />
                  <h3 className="text-sm font-bold text-textMain uppercase tracking-wider">Producción por Producto</h3>
                </div>
                <div className="h-[300px]">
                  {productBarData.length > 0 ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={productBarData} layout="vertical" margin={{ left: 10 }}>
                        <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e2e8f0" />
                        <XAxis type="number" tick={{ fontSize: 11 }} tickFormatter={(v: number) => formatNumber(v)} />
                        <YAxis type="category" dataKey="name" tick={{ fontSize: 11 }} width={110} />
                        <Tooltip formatter={(value: number) => formatNumber(value)} labelFormatter={(label: string) => {
                          const item = productBarData.find((p: any) => p.name === label);
                          return item ? `${item.fullName} (${item.sku})` : label;
                        }} />
                        <Bar dataKey="units" fill="#4F46E5" radius={[0, 6, 6, 0]} name="Unidades" />
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center text-slate-400">
                      <PackageIcon className="w-8 h-8 mb-2 opacity-50" />
                      <span className="text-sm">Sin productos registrados</span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* === SECCIÓN 3: Tabla Detallada de Productos === */}
            <div>
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <ClipboardListIcon className="w-5 h-5 text-primary" />
                  <h2 className="text-lg font-bold text-textMain">Detalle de Producción por Producto</h2>
                </div>
                <button 
                  onClick={() => setIsAllProductsModalOpen(true)}
                  className="flex items-center gap-2 text-sm font-medium text-primary bg-primary/5 hover:bg-primary/10 px-3 py-1.5 rounded-lg transition-colors"
                >
                  <Maximize2Icon className="w-4 h-4" />
                  Ver todos
                </button>
              </div>
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200">
                      <th className="text-left py-3.5 px-6 font-semibold text-textMuted text-xs uppercase tracking-wider">SKU</th>
                      <th className="text-left py-3.5 px-6 font-semibold text-textMuted text-xs uppercase tracking-wider">Producto</th>
                      <th className="text-center py-3.5 px-6 font-semibold text-textMuted text-xs uppercase tracking-wider">Unidades</th>
                      <th className="text-center py-3.5 px-6 font-semibold text-textMuted text-xs uppercase tracking-wider">Margen</th>
                      <th className="text-center py-3.5 px-6 font-semibold text-textMuted text-xs uppercase tracking-wider">Riesgo Merma</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {mermaAnalysis.length > 0 ? (
                      mermaAnalysis.slice(0, 5).map((prod: any, idx: number) => {
                        const riskColors: any = {
                          red: 'bg-red-100 text-red-700',
                          amber: 'bg-amber-100 text-amber-700',
                          emerald: 'bg-emerald-100 text-emerald-700'
                        };
                        return (
                          <tr key={idx} className="hover:bg-slate-50/50 transition-colors">
                            <td className="py-3.5 px-6 font-medium text-slate-500 text-xs">{prod.sku}</td>
                            <td className="py-3.5 px-6 font-bold text-textMain">{prod.name}</td>
                            <td className="py-3.5 px-6 text-center font-medium text-textMain">{formatNumber(prod.units)}</td>
                            <td className="py-3.5 px-6 text-center">
                              <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold ${parseFloat(prod.margin) >= 40 ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
                                {prod.margin}
                              </span>
                            </td>
                            <td className="py-3.5 px-6 text-center">
                              <span className={`inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-full ${riskColors[prod.riskColor]}`}>
                                <CircleDotIcon className="w-3 h-3" />
                                {prod.riskLevel}
                              </span>
                            </td>
                          </tr>
                        );
                      })
                    ) : (
                      <tr><td colSpan={5} className="py-8 text-center text-slate-400">No hay productos registrados para este período.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* === SECCIÓN 4: Eficiencia & Costos === */}
            <div>
              <div className="flex items-center gap-2 mb-4">
                <GaugeIcon className="w-5 h-5 text-primary" />
                <h2 className="text-lg font-bold text-textMain">Análisis de Eficiencia y Costos</h2>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {/* OEE Gauge */}
                <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 flex flex-col items-center">
                  <p className="text-xs text-textMuted font-semibold uppercase tracking-wider mb-4">Eficiencia OEE</p>
                  <div className="relative w-32 h-32 mb-4">
                    <svg className="w-32 h-32 transform -rotate-90" viewBox="0 0 120 120">
                      <circle cx="60" cy="60" r="50" fill="none" stroke="#e2e8f0" strokeWidth="10" />
                      <circle cx="60" cy="60" r="50" fill="none" stroke={oee >= 85 ? '#10B981' : oee >= 70 ? '#F59E0B' : '#EF4444'} strokeWidth="10" strokeDasharray={`${(oee / 100) * 314} 314`} strokeLinecap="round" />
                    </svg>
                    <div className="absolute inset-0 flex items-center justify-center">
                      <span className="text-2xl font-bold text-textMain">{oee}%</span>
                    </div>
                  </div>
                  <span className={`text-xs font-bold px-3 py-1 rounded-full ${oee >= 85 ? 'bg-emerald-100 text-emerald-700' : oee >= 70 ? 'bg-amber-100 text-amber-700' : 'bg-red-100 text-red-700'}`}>
                    {oee >= 85 ? 'Objetivo Cumplido' : oee >= 70 ? 'Mejorable' : 'Crítico'}
                  </span>
                  <p className="text-xs text-textMuted mt-2">Objetivo: ≥ 85%</p>
                </div>

                {/* Costos Breakdown */}
                <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
                  <p className="text-xs text-textMuted font-semibold uppercase tracking-wider mb-4">Desglose de Costos</p>
                  <div className="space-y-4">
                    <div>
                      <div className="flex justify-between text-sm mb-1">
                        <span className="text-textMuted">Costo Total</span>
                        <span className="font-bold text-textMain">{formatCurrency(costos)}</span>
                      </div>
                      <div className="w-full bg-slate-100 rounded-full h-2">
                        <div className="bg-indigo-500 h-2 rounded-full" style={{ width: '100%' }}></div>
                      </div>
                    </div>
                    <div>
                      <div className="flex justify-between text-sm mb-1">
                        <span className="text-textMuted">Materia Prima</span>
                        <span className="font-bold text-textMain">{formatCurrency(costoMateria)}</span>
                      </div>
                      <div className="w-full bg-slate-100 rounded-full h-2">
                        <div className="bg-sky-500 h-2 rounded-full" style={{ width: `${costos > 0 ? (costoMateria / costos) * 100 : 0}%` }}></div>
                      </div>
                    </div>
                    <div>
                      <div className="flex justify-between text-sm mb-1">
                        <span className="text-textMuted">Otros Costos</span>
                        <span className="font-bold text-textMain">{formatCurrency(Math.max(costos - costoMateria, 0))}</span>
                      </div>
                      <div className="w-full bg-slate-100 rounded-full h-2">
                        <div className="bg-violet-500 h-2 rounded-full" style={{ width: `${costos > 0 ? ((costos - costoMateria) / costos) * 100 : 0}%` }}></div>
                      </div>
                    </div>
                  </div>
                  <div className="mt-4 pt-4 border-t border-slate-100">
                    <div className="flex justify-between text-sm">
                      <span className="text-textMuted">Costo por Unidad</span>
                      <span className="font-bold text-primary">{formatCurrency(costoUnitario)}</span>
                    </div>
                  </div>
                </div>

                {/* Rentabilidad por unidad */}
                <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
                  <p className="text-xs text-textMuted font-semibold uppercase tracking-wider mb-4">Rentabilidad por Unidad</p>
                  <div className="space-y-3">
                    <div className="bg-emerald-50 rounded-lg p-3 flex justify-between items-center">
                      <span className="text-sm text-emerald-700 font-medium">Ingreso Unit.</span>
                      <span className="font-bold text-emerald-700">{formatCurrency(ingresoUnitario)}</span>
                    </div>
                    <div className="bg-red-50 rounded-lg p-3 flex justify-between items-center">
                      <span className="text-sm text-red-700 font-medium">Costo Unit.</span>
                      <span className="font-bold text-red-700">-{formatCurrency(costoUnitario)}</span>
                    </div>
                    <div className="border-t-2 border-dashed border-slate-200 pt-3">
                      <div className="bg-primary/5 rounded-lg p-3 flex justify-between items-center">
                        <span className="text-sm text-primary font-bold">Ganancia Unit.</span>
                        <span className="font-bold text-primary text-lg">{formatCurrency(Math.max(ingresoUnitario - costoUnitario, 0))}</span>
                      </div>
                    </div>
                    {ingresoUnitario > 0 && (
                      <p className="text-xs text-textMuted text-center mt-1">
                        Margen: <span className="font-bold">{(((ingresoUnitario - costoUnitario) / ingresoUnitario) * 100).toFixed(1)}%</span> por unidad
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* === SECCIÓN 5: Recomendaciones Operativas === */}
            <div>
              <div className="flex items-center gap-2 mb-4">
                <SparklesIcon className="w-5 h-5 text-primary" />
                <h2 className="text-lg font-bold text-textMain">Recomendaciones Operativas</h2>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {recommendations.map((rec, i) => (
                  <div key={i} className={`bg-white rounded-xl border p-5 transition-all hover:shadow-md ${
                    rec.type === 'success' ? 'border-emerald-100' :
                    rec.type === 'warning' ? 'border-amber-100' : 'border-primary/10'
                  }`}>
                    <div className="flex items-start gap-3">
                      <div className={`p-2 rounded-lg shrink-0 ${
                        rec.type === 'success' ? 'bg-emerald-50' :
                        rec.type === 'warning' ? 'bg-amber-50' : 'bg-primary/5'
                      }`}>{rec.icon}</div>
                      <div>
                        <h4 className="font-bold text-sm text-textMain mb-1">{rec.title}</h4>
                        <p className="text-sm text-textMuted leading-relaxed">{rec.desc}</p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* === SECCIÓN 6: Dimensiones y Datos Adicionales Detectados === */}
            <ExtraDimensionsAnalytics modulo="operaciones" mes={mes} anio={anio} />
          </>
        )}
      </div>

      {/* --- MODAL TODOS LOS PRODUCTOS --- */}
      <AnimatePresence>
        {isAllProductsModalOpen && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm"
          >
            <motion.div 
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden"
            >
              <div className="flex items-center justify-between p-6 border-b border-slate-100">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-primary/10 rounded-lg">
                    <ClipboardListIcon className="w-6 h-6 text-primary" />
                  </div>
                  <div>
                    <h2 className="text-xl font-bold text-slate-800">Listado Completo de Productos</h2>
                    <p className="text-sm text-slate-500">Rendimiento, márgenes y mermas por SKU en {MONTHS[mes - 1]} {anio}.</p>
                  </div>
                </div>
                <button 
                  onClick={() => setIsAllProductsModalOpen(false)}
                  className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"
                >
                  <XIcon className="w-5 h-5" />
                </button>
              </div>
              
              <div className="flex-1 overflow-y-auto p-6 custom-scrollbar bg-slate-50/50">
                <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200">
                        <th className="text-left py-3.5 px-6 font-semibold text-textMuted text-xs uppercase tracking-wider sticky top-0 bg-slate-50">SKU</th>
                        <th className="text-left py-3.5 px-6 font-semibold text-textMuted text-xs uppercase tracking-wider sticky top-0 bg-slate-50">Producto</th>
                        <th className="text-center py-3.5 px-6 font-semibold text-textMuted text-xs uppercase tracking-wider sticky top-0 bg-slate-50">Unidades</th>
                        <th className="text-center py-3.5 px-6 font-semibold text-textMuted text-xs uppercase tracking-wider sticky top-0 bg-slate-50">Margen</th>
                        <th className="text-center py-3.5 px-6 font-semibold text-textMuted text-xs uppercase tracking-wider sticky top-0 bg-slate-50">Riesgo Merma</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {mermaAnalysis.map((prod: any, idx: number) => {
                        const riskColors: any = {
                          red: 'bg-red-100 text-red-700',
                          amber: 'bg-amber-100 text-amber-700',
                          emerald: 'bg-emerald-100 text-emerald-700'
                        };
                        return (
                          <tr key={idx} className="hover:bg-slate-50/50 transition-colors">
                            <td className="py-3.5 px-6 font-medium text-slate-500 text-xs">{prod.sku}</td>
                            <td className="py-3.5 px-6 font-bold text-textMain">{prod.name}</td>
                            <td className="py-3.5 px-6 text-center font-medium text-textMain">{formatNumber(prod.units)}</td>
                            <td className="py-3.5 px-6 text-center">
                              <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold ${parseFloat(prod.margin) >= 40 ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
                                {prod.margin}
                              </span>
                            </td>
                            <td className="py-3.5 px-6 text-center">
                              <span className={`inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-full ${riskColors[prod.riskColor]}`}>
                                <CircleDotIcon className="w-3 h-3" />
                                {prod.riskLevel}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </AppLayout>
  );
}