import API_URL from '../config/api';
import React, { useState, useEffect, useRef } from 'react';
import { AppLayout } from '../components/AppLayout';
import { useAuth } from '../contexts/AuthContext';
import { ExtraDimensionsAnalytics } from '../components/ExtraDimensionsAnalytics';
import {
  DollarSignIcon,
  TrendingDownIcon,
  TrendingUpIcon,
  RefreshCwIcon,
  InfoIcon,
  CalendarIcon,
  ChevronDownIcon,
  XIcon,
  WalletIcon,
  TargetIcon,
  PackageIcon,
  BarChartIcon,
  LineChartIcon,
  PieChartIcon,
  BarChart3Icon,
  Maximize2Icon,
  ArrowUpRightIcon,
  ShieldCheckIcon,
  AlertTriangleIcon,
  SparklesIcon,
  TrendingDown,
  CheckCircle2Icon,
  PercentIcon,
  CoinsIcon
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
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
  AreaChart,
  Area
} from 'recharts';

export function FinanzasPage() {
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
  
  const [activeModal, setActiveModal] = useState<string | null>(null);
  const [isAllProductsModalOpen, setIsAllProductsModalOpen] = useState(false);
  const [chartType, setChartType] = useState<'composed' | 'area' | 'bar'>('composed');
  const [expandedChart, setExpandedChart] = useState(false);
  const [costsBreakdown, setCostsBreakdown] = useState<any>(null);
  const [breakEven, setBreakEven] = useState<any>(null);
  const { apiFetch, activeTenant } = useAuth();

  const meses = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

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
        console.error("Error fetching stats", e);
      } finally {
        setLoading(false);
      }
    };
    const fetchCostsData = async () => {
      try {
        const [breakdownRes, breakEvenRes] = await Promise.all([
          apiFetch(`${API_URL}/api/costs/breakdown?mes=${mes}&anio=${anio}`),
          apiFetch(`${API_URL}/api/costs/break-even?mes=${mes}&anio=${anio}`),
        ]);
        if (breakdownRes.ok) setCostsBreakdown(await breakdownRes.json());
        if (breakEvenRes.ok) setBreakEven(await breakEvenRes.json());
      } catch {}
    };
    fetchStats();
    fetchCostsData();
  }, [mes, anio, activeTenant?.id, apiFetch]);

  const formatCurrency = (val: number) => new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 }).format(val);
  const formatNumber = (val: number) => new Intl.NumberFormat('es-AR').format(val);

  // === Computed KPIs ===
  const ingresos = data?.kpis?.ingresos || 0;
  const costos = data?.kpis?.costos || 0;
  const produccion = data?.kpis?.produccion || 0;
  const ganancia = ingresos - costos;
  const margenPct = ingresos > 0 ? (ganancia / ingresos) * 100 : 0;
  const costoPct = ingresos > 0 ? (costos / ingresos) * 100 : 0;
  const costoUnit = produccion > 0 ? costos / produccion : 0;
  const ingresoUnit = produccion > 0 ? ingresos / produccion : 0;
  const gananciaUnit = ingresoUnit - costoUnit;

  // Monthly chart data with ganancia computed
  const chartData = (data?.chartData || []).map((d: any) => ({
    ...d,
    ganancia: (d.ingresos || 0) - (d.costos || 0)
  }));

  // Accumulative data
  const chartDataAccum = chartData.reduce((acc: any[], d: any, i: number) => {
    const prev = i > 0 ? acc[i - 1] : { ingresosAcum: 0, costosAcum: 0 };
    acc.push({
      ...d,
      ingresosAcum: prev.ingresosAcum + (d.ingresos || 0),
      costosAcum: prev.costosAcum + (d.costos || 0),
      gananciaAcum: (prev.ingresosAcum + (d.ingresos || 0)) - (prev.costosAcum + (d.costos || 0))
    });
    return acc;
  }, []);

  // Best/worst month
  const bestMonth = chartData.reduce((best: any, d: any) => (!best || d.ganancia > best.ganancia) ? d : best, null);
  const worstMonth = chartData.filter((d: any) => d.ingresos > 0 || d.costos > 0).reduce((worst: any, d: any) => (!worst || d.ganancia < worst.ganancia) ? d : worst, null);

  // Pie data for cost breakdown
  const pieColors = ['#4F46E5', '#0EA5E9', '#10B981', '#F59E0B', '#EF4444'];

  return (
    <AppLayout breadcrumb="Inicio / Finanzas" showChat={true}>
      <div className="flex flex-col gap-8 max-w-7xl mx-auto">
        {/* === HEADER === */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-textMain">Análisis Financiero</h1>
            <p className="text-sm text-textMuted mt-1">Rentabilidad, costos y rendimiento económico de la operación.</p>
          </div>
          <div className="flex items-center gap-3">
            {/* Date Selector */}
            <div className="relative" ref={dateMenuRef}>
              <button 
                onClick={() => setIsDateMenuOpen(!isDateMenuOpen)}
                className="flex items-center gap-2 bg-white border border-slate-200 px-4 py-2.5 rounded-xl hover:border-slate-300 transition-all text-sm font-medium shadow-sm"
              >
                <CalendarIcon className="w-4 h-4 text-primary" />
                <span>{meses[mes-1]} {anio}</span>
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
                        {meses.map((m, i) => (
                          <button
                            key={i}
                            onClick={() => setMes(i + 1)}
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
                            className={`text-xs py-1.5 rounded-lg transition-all font-medium ${anio === y ? 'bg-primary text-white shadow-sm' : 'hover:bg-slate-100 text-textMain'}`}
                          >{y}</button>
                        ))}
                      </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>

        {loading ? (
          <div className="flex flex-col items-center justify-center py-20 gap-3">
            <RefreshCwIcon className="w-8 h-8 text-primary animate-spin" />
            <p className="text-sm text-textMuted">Cargando análisis financiero...</p>
          </div>
        ) : (
          <>
            {/* === SECCIÓN 1: Estado Financiero Rápido === */}
            <div className={`rounded-2xl p-5 flex items-center gap-4 border shadow-sm ${
              margenPct >= 20
                ? 'bg-gradient-to-r from-emerald-50 to-teal-50 border-emerald-200'
                : margenPct >= 10
                ? 'bg-gradient-to-r from-amber-50 to-orange-50 border-amber-200'
                : 'bg-gradient-to-r from-red-50 to-rose-50 border-red-200'
            }`}>
              <div className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${
                margenPct >= 20 ? 'bg-emerald-100' : margenPct >= 10 ? 'bg-amber-100' : 'bg-red-100'
              }`}>
                {margenPct >= 20 
                  ? <ShieldCheckIcon className="w-6 h-6 text-emerald-500" />
                  : <AlertTriangleIcon className="w-6 h-6 text-amber-600" />
                }
              </div>
              <div className="flex-1">
                <h3 className={`font-bold text-sm ${margenPct >= 20 ? 'text-emerald-800' : margenPct >= 10 ? 'text-amber-800' : 'text-red-800'}`}>
                  {margenPct >= 20 ? 'Rentabilidad saludable' : margenPct >= 10 ? 'Margen ajustado — Monitorear de cerca' : 'Margen crítico — Se requiere acción inmediata'}
                </h3>
                <p className={`text-xs ${margenPct >= 20 ? 'text-emerald-600' : margenPct >= 10 ? 'text-amber-600' : 'text-red-600'}`}>
                  {meses[mes-1]} {anio} • Margen: {margenPct.toFixed(1)}% • Ganancia: {formatCurrency(ganancia)} • Ratio Costo/Ingreso: {costoPct.toFixed(1)}%
                </p>
              </div>
              <span className={`text-xs font-bold px-3 py-1.5 rounded-full shrink-0 ${
                margenPct >= 20 ? 'bg-emerald-100 text-emerald-700' : margenPct >= 10 ? 'bg-amber-100 text-amber-700' : 'bg-red-100 text-red-700'
              }`}>
                {margenPct >= 20 ? 'Saludable' : margenPct >= 10 ? 'Ajustado' : 'Crítico'}
              </span>
            </div>

            {/* === SECCIÓN 2: KPIs Financieros — 6 tarjetas === */}
            <div>
              <div className="flex items-center gap-2 mb-4">
                <BarChart3Icon className="w-5 h-5 text-primary" />
                <h2 className="text-lg font-bold text-textMain">Indicadores Financieros</h2>
                <span className="text-xs text-textMuted ml-auto bg-slate-100 px-2 py-0.5 rounded-full">{meses[mes-1]} {anio}</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {/* Ingresos */}
                <div className="bg-emerald-50 border border-emerald-100 rounded-xl p-5 cursor-pointer transition-all hover:shadow-md" onClick={() => setActiveModal('ingresos')}>
                  <div className="flex items-center gap-3 mb-3">
                    <div className="p-2 rounded-lg bg-emerald-100 text-emerald-600"><DollarSignIcon className="w-5 h-5" /></div>
                    <p className="text-xs text-textMuted font-semibold uppercase tracking-wider">Ingresos por Ventas</p>
                    <InfoIcon className="w-3.5 h-3.5 text-slate-300 ml-auto" />
                  </div>
                  <p className="text-2xl font-bold text-textMain">{formatCurrency(ingresos)}</p>
                  <p className="text-xs text-emerald-600 mt-1">Total facturado en el período</p>
                </div>

                {/* Costos */}
                <div className="bg-red-50 border border-red-100 rounded-xl p-5 cursor-pointer transition-all hover:shadow-md" onClick={() => setActiveModal('costos')}>
                  <div className="flex items-center gap-3 mb-3">
                    <div className="p-2 rounded-lg bg-red-100 text-red-600"><TrendingDownIcon className="w-5 h-5" /></div>
                    <p className="text-xs text-textMuted font-semibold uppercase tracking-wider">Costos Directos</p>
                    <InfoIcon className="w-3.5 h-3.5 text-slate-300 ml-auto" />
                  </div>
                  <p className="text-2xl font-bold text-textMain">{formatCurrency(costos)}</p>
                  <p className="text-xs text-red-600 mt-1">{costoPct.toFixed(1)}% de los ingresos</p>
                </div>

                {/* Ganancia */}
                <div className={`${ganancia >= 0 ? 'bg-indigo-50 border-indigo-100' : 'bg-red-50 border-red-100'} border rounded-xl p-5 cursor-pointer transition-all hover:shadow-md`} onClick={() => setActiveModal('ganancia')}>
                  <div className="flex items-center gap-3 mb-3">
                    <div className={`p-2 rounded-lg ${ganancia >= 0 ? 'bg-indigo-100 text-indigo-600' : 'bg-red-100 text-red-600'}`}><WalletIcon className="w-5 h-5" /></div>
                    <p className="text-xs text-textMuted font-semibold uppercase tracking-wider">Ganancia Bruta</p>
                    <InfoIcon className="w-3.5 h-3.5 text-slate-300 ml-auto" />
                  </div>
                  <p className={`text-2xl font-bold ${ganancia >= 0 ? 'text-indigo-700' : 'text-red-700'}`}>{formatCurrency(ganancia)}</p>
                  <p className={`text-xs mt-1 ${ganancia >= 0 ? 'text-indigo-500' : 'text-red-500'}`}>Ingresos − Costos directos</p>
                </div>

                {/* Margen */}
                <div className={`${margenPct >= 20 ? 'bg-emerald-50 border-emerald-100' : 'bg-amber-50 border-amber-100'} border rounded-xl p-5 cursor-pointer transition-all hover:shadow-md`} onClick={() => setActiveModal('margen')}>
                  <div className="flex items-center gap-3 mb-3">
                    <div className={`p-2 rounded-lg ${margenPct >= 20 ? 'bg-emerald-100 text-emerald-600' : 'bg-amber-100 text-amber-600'}`}><TargetIcon className="w-5 h-5" /></div>
                    <p className="text-xs text-textMuted font-semibold uppercase tracking-wider">Margen Bruto</p>
                    <InfoIcon className="w-3.5 h-3.5 text-slate-300 ml-auto" />
                  </div>
                  <p className="text-2xl font-bold text-textMain">{margenPct.toFixed(1)}%</p>
                  <p className={`text-xs mt-1 ${margenPct >= 20 ? 'text-emerald-600' : 'text-amber-600'}`}>
                    {margenPct >= 20 ? 'Dentro del objetivo (≥ 20%)' : 'Por debajo del objetivo'}
                  </p>
                </div>

                {/* Costo por Unidad */}
                <div className="bg-sky-50 border border-sky-100 rounded-xl p-5 cursor-pointer transition-all hover:shadow-md" onClick={() => setActiveModal('unitario')}>
                  <div className="flex items-center gap-3 mb-3">
                    <div className="p-2 rounded-lg bg-sky-100 text-sky-600"><CoinsIcon className="w-5 h-5" /></div>
                    <p className="text-xs text-textMuted font-semibold uppercase tracking-wider">Economía Unitaria</p>
                    <InfoIcon className="w-3.5 h-3.5 text-slate-300 ml-auto" />
                  </div>
                  <p className="text-2xl font-bold text-textMain">{formatCurrency(gananciaUnit)}</p>
                  <p className="text-xs text-sky-600 mt-1">Ganancia por unidad producida</p>
                </div>

                {/* Ratio Costo/Ingreso */}
                <div className={`${costoPct < 80 ? 'bg-emerald-50 border-emerald-100' : 'bg-amber-50 border-amber-100'} border rounded-xl p-5 cursor-pointer transition-all hover:shadow-md`} onClick={() => setActiveModal('ratio')}>
                  <div className="flex items-center gap-3 mb-3">
                    <div className={`p-2 rounded-lg ${costoPct < 80 ? 'bg-emerald-100 text-emerald-600' : 'bg-amber-100 text-amber-600'}`}><PercentIcon className="w-5 h-5" /></div>
                    <p className="text-xs text-textMuted font-semibold uppercase tracking-wider">Ratio Costo/Ingreso</p>
                    <InfoIcon className="w-3.5 h-3.5 text-slate-300 ml-auto" />
                  </div>
                  <p className="text-2xl font-bold text-textMain">{costoPct.toFixed(1)}%</p>
                  <div className="w-full bg-white/60 rounded-full h-1.5 mt-2">
                    <div className={`h-1.5 rounded-full ${costoPct < 80 ? 'bg-emerald-500' : 'bg-amber-500'}`} style={{ width: `${Math.min(costoPct, 100)}%` }}></div>
                  </div>
                </div>
              </div>
            </div>

            {/* === SECCIÓN 3: Gráfico principal === */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
              <div className="flex items-center justify-between mb-6">
                <div className="flex items-center gap-2">
                  <LineChartIcon className="w-4 h-4 text-primary" />
                  <h3 className="text-sm font-bold text-textMain uppercase tracking-wider">Evolución Financiera — {anio}</h3>
                </div>
                <div className="flex items-center gap-2">
                  <div className="flex bg-slate-100 rounded-lg p-0.5">
                    <button onClick={() => setChartType('composed')} className={`text-xs px-2.5 py-1.5 rounded-md transition-all font-medium flex items-center gap-1 ${chartType === 'composed' ? 'bg-white shadow-sm text-primary' : 'text-textMuted'}`}><BarChartIcon className="w-3.5 h-3.5" /> Combinado</button>
                    <button onClick={() => setChartType('area')} className={`text-xs px-2.5 py-1.5 rounded-md transition-all font-medium flex items-center gap-1 ${chartType === 'area' ? 'bg-white shadow-sm text-primary' : 'text-textMuted'}`}><LineChartIcon className="w-3.5 h-3.5" /> Área</button>
                    <button onClick={() => setChartType('bar')} className={`text-xs px-2.5 py-1.5 rounded-md transition-all font-medium flex items-center gap-1 ${chartType === 'bar' ? 'bg-white shadow-sm text-primary' : 'text-textMuted'}`}><BarChart3Icon className="w-3.5 h-3.5" /> Barras</button>
                  </div>
                  <button onClick={() => setExpandedChart(true)} className="p-1.5 text-slate-400 hover:text-primary transition-colors bg-slate-50 rounded-lg hover:bg-primary/5"><Maximize2Icon className="w-4 h-4" /></button>
                </div>
              </div>
              <div className="h-[350px]">
                {chartData.length > 0 && chartData.some((d: any) => d.ingresos > 0 || d.costos > 0) ? (
                  <ResponsiveContainer width="100%" height="100%">
                    {chartType === 'composed' ? (
                      <ComposedChart data={chartData} margin={{ top: 5, right: 20, bottom: 5, left: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                        <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: '#64748B', fontSize: 12 }} dy={10} />
                        <YAxis axisLine={false} tickLine={false} tick={{ fill: '#64748B', fontSize: 12 }} tickFormatter={(v) => `$${v/1000}k`} />
                        <Tooltip contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.1)' }} formatter={(value: number) => formatCurrency(value)} />
                        <Legend wrapperStyle={{ paddingTop: '20px' }} />
                        <Bar dataKey="ingresos" name="Ingresos" fill="#4F46E5" radius={[4, 4, 0, 0]} maxBarSize={40} />
                        <Line type="monotone" dataKey="costos" name="Costos" stroke="#EF4444" strokeWidth={3} dot={{ r: 4, strokeWidth: 2 }} />
                        <Line type="monotone" dataKey="ganancia" name="Ganancia" stroke="#10B981" strokeWidth={2} strokeDasharray="5 5" dot={{ r: 3 }} />
                      </ComposedChart>
                    ) : chartType === 'area' ? (
                      <AreaChart data={chartData} margin={{ top: 5, right: 20, bottom: 5, left: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                        <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: '#64748B', fontSize: 12 }} dy={10} />
                        <YAxis axisLine={false} tickLine={false} tick={{ fill: '#64748B', fontSize: 12 }} tickFormatter={(v) => `$${v/1000}k`} />
                        <Tooltip contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.1)' }} formatter={(value: number) => formatCurrency(value)} />
                        <Legend wrapperStyle={{ paddingTop: '20px' }} />
                        <Area type="monotone" dataKey="ingresos" name="Ingresos" stroke="#4F46E5" fill="#4F46E5" fillOpacity={0.1} strokeWidth={2} />
                        <Area type="monotone" dataKey="costos" name="Costos" stroke="#EF4444" fill="#EF4444" fillOpacity={0.1} strokeWidth={2} />
                        <Area type="monotone" dataKey="ganancia" name="Ganancia" stroke="#10B981" fill="#10B981" fillOpacity={0.15} strokeWidth={2} />
                      </AreaChart>
                    ) : (
                      <BarChart data={chartData} margin={{ top: 5, right: 20, bottom: 5, left: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                        <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: '#64748B', fontSize: 12 }} dy={10} />
                        <YAxis axisLine={false} tickLine={false} tick={{ fill: '#64748B', fontSize: 12 }} tickFormatter={(v) => `$${v/1000}k`} />
                        <Tooltip contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.1)' }} formatter={(value: number) => formatCurrency(value)} />
                        <Legend wrapperStyle={{ paddingTop: '20px' }} />
                        <Bar dataKey="ingresos" name="Ingresos" fill="#4F46E5" radius={[4, 4, 0, 0]} maxBarSize={40} />
                        <Bar dataKey="costos" name="Costos" fill="#EF4444" radius={[4, 4, 0, 0]} maxBarSize={40} />
                        <Bar dataKey="ganancia" name="Ganancia" fill="#10B981" radius={[4, 4, 0, 0]} maxBarSize={40} />
                      </BarChart>
                    )}
                  </ResponsiveContainer>
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-slate-400 text-sm">No hay datos financieros para este período.</div>
                )}
              </div>
            </div>

            {/* === SECCIÓN 4: Análisis Detallado (3 paneles) === */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Cascada de resultados */}
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
                <p className="text-xs text-textMuted font-bold uppercase tracking-wider mb-4 flex items-center gap-1.5"><DollarSignIcon className="w-3.5 h-3.5 text-primary" /> Cascada de Resultados</p>
                <div className="space-y-2">
                  <div className="bg-emerald-50 rounded-lg p-3 flex justify-between items-center">
                    <span className="text-sm text-emerald-700 font-medium">Ingresos</span>
                    <span className="font-bold text-emerald-700">{formatCurrency(ingresos)}</span>
                  </div>
                  <div className="bg-red-50 rounded-lg p-3 flex justify-between items-center">
                    <span className="text-sm text-red-700 font-medium">Costos</span>
                    <span className="font-bold text-red-700">−{formatCurrency(costos)}</span>
                  </div>
                  <div className="border-t-2 border-dashed border-slate-200 pt-2">
                    <div className={`${ganancia >= 0 ? 'bg-primary/5' : 'bg-red-50'} rounded-lg p-3 flex justify-between items-center`}>
                      <span className={`text-sm font-bold ${ganancia >= 0 ? 'text-primary' : 'text-red-700'}`}>Resultado</span>
                      <span className={`font-bold text-lg ${ganancia >= 0 ? 'text-primary' : 'text-red-700'}`}>{formatCurrency(ganancia)}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Gauge de Margen */}
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 flex flex-col items-center">
                <p className="text-xs text-textMuted font-bold uppercase tracking-wider mb-4 self-start flex items-center gap-1.5"><TargetIcon className="w-3.5 h-3.5 text-primary" /> Margen Bruto</p>
                <div className="relative w-28 h-28 mb-3">
                  <svg className="w-28 h-28 transform -rotate-90" viewBox="0 0 120 120">
                    <circle cx="60" cy="60" r="50" fill="none" stroke="#e2e8f0" strokeWidth="10" />
                    <circle cx="60" cy="60" r="50" fill="none" stroke={margenPct >= 20 ? '#10B981' : margenPct >= 10 ? '#F59E0B' : '#EF4444'} strokeWidth="10" strokeDasharray={`${(Math.min(Math.max(margenPct, 0), 100) / 100) * 314} 314`} strokeLinecap="round" />
                  </svg>
                  <div className="absolute inset-0 flex items-center justify-center">
                    <span className="text-xl font-bold text-textMain">{margenPct.toFixed(1)}%</span>
                  </div>
                </div>
                <span className={`text-xs font-bold px-3 py-1 rounded-full ${margenPct >= 20 ? 'bg-emerald-100 text-emerald-700' : margenPct >= 10 ? 'bg-amber-100 text-amber-700' : 'bg-red-100 text-red-700'}`}>
                  {margenPct >= 20 ? 'Saludable' : margenPct >= 10 ? 'Ajustado' : 'Crítico'}
                </span>
                <p className="text-xs text-textMuted mt-2">Objetivo: ≥ 20%</p>
              </div>

              {/* Highlights */}
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
                <p className="text-xs text-textMuted font-bold uppercase tracking-wider mb-4 flex items-center gap-1.5"><SparklesIcon className="w-3.5 h-3.5 text-primary" /> Resumen del Año</p>
                <div className="space-y-3">
                  {bestMonth && bestMonth.ganancia > 0 && (
                    <div className="bg-emerald-50 rounded-lg p-3">
                      <p className="text-[10px] text-emerald-600 uppercase font-bold mb-0.5">Mejor mes</p>
                      <p className="text-sm font-bold text-emerald-700">{bestMonth.name} — {formatCurrency(bestMonth.ganancia)}</p>
                    </div>
                  )}
                  {worstMonth && (
                    <div className="bg-red-50 rounded-lg p-3">
                      <p className="text-[10px] text-red-500 uppercase font-bold mb-0.5">{worstMonth.ganancia < 0 ? 'Mes con pérdida' : 'Menor ganancia'}</p>
                      <p className="text-sm font-bold text-red-600">{worstMonth.name} — {formatCurrency(worstMonth.ganancia)}</p>
                    </div>
                  )}
                  <div className="bg-slate-50 rounded-lg p-3">
                    <p className="text-[10px] text-textMuted uppercase font-bold mb-0.5">Economía unitaria</p>
                    <p className="text-sm font-bold text-textMain">{formatCurrency(ingresoUnit)} ingreso − {formatCurrency(costoUnit)} costo</p>
                    <p className="text-xs text-primary font-bold mt-0.5">= {formatCurrency(gananciaUnit)} ganancia/unidad</p>
                  </div>
                </div>
              </div>
            </div>

            {/* === SECCIÓN 5: Tabla de Productos === */}
            <div>
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <PackageIcon className="w-5 h-5 text-primary" />
                  <h2 className="text-lg font-bold text-textMain">Productos Más Rentables</h2>
                </div>
                <button 
                  onClick={() => setIsAllProductsModalOpen(true)}
                  className="flex items-center gap-2 text-sm font-medium text-primary bg-primary/5 hover:bg-primary/10 px-3 py-1.5 rounded-lg transition-colors"
                >
                  <Maximize2Icon className="w-4 h-4" />
                  Ver todos
                </button>
              </div>
              <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200">
                      <th className="text-left py-3.5 px-6 font-semibold text-textMuted text-xs uppercase tracking-wider">SKU</th>
                      <th className="text-left py-3.5 px-6 font-semibold text-textMuted text-xs uppercase tracking-wider">Producto</th>
                      <th className="text-center py-3.5 px-6 font-semibold text-textMuted text-xs uppercase tracking-wider">Margen</th>
                      <th className="text-center py-3.5 px-6 font-semibold text-textMuted text-xs uppercase tracking-wider">Unidades</th>
                      <th className="text-center py-3.5 px-6 font-semibold text-textMuted text-xs uppercase tracking-wider">Rendimiento</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(data?.tableData || []).slice(0, 5).map((row: any, i: number) => {
                      const marginVal = parseFloat(row.margin?.replace('%', '') || '0');
                      return (
                        <tr key={i} className="hover:bg-slate-50/50 transition-colors">
                          <td className="py-3.5 px-6 font-medium text-slate-500 text-xs">{row.sku}</td>
                          <td className="py-3.5 px-6 font-bold text-textMain">{row.name}</td>
                          <td className="py-3.5 px-6 text-center">
                            <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold ${marginVal >= 40 ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
                              {row.margin}
                            </span>
                          </td>
                          <td className="py-3.5 px-6 text-center font-medium text-textMain">{formatNumber(row.units)}</td>
                          <td className="py-3.5 px-6 text-center">
                            <div className="w-full bg-slate-100 rounded-full h-1.5 max-w-[80px] mx-auto">
                              <div className={`h-1.5 rounded-full ${marginVal >= 40 ? 'bg-emerald-500' : 'bg-amber-500'}`} style={{ width: `${Math.min(marginVal * 1.5, 100)}%` }}></div>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {(data?.tableData || []).length === 0 && (
                      <tr><td colSpan={5} className="text-center py-8 text-textMuted text-sm">No hay datos de productos para este período.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
            {/* === SECCIÓN A: Estructura de Costos por Unidad === */}
            <div>
              <div className="flex items-center gap-2 mb-4">
                <PieChartIcon className="w-5 h-5 text-primary" />
                <h2 className="text-lg font-bold text-textMain">Estructura de Costos por Unidad</h2>
              </div>
              {costsBreakdown?.disponible ? (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <div className="bg-white dark:bg-surface rounded-xl border border-slate-200 dark:border-slate-700 p-6 shadow-sm">
                    <p className="text-xs text-textMuted font-bold uppercase tracking-wider mb-2">Costo Total por Unidad</p>
                    <p className="text-4xl font-bold text-textMain mb-1">
                      {formatCurrency(costsBreakdown.costo_total_unitario || 0)}
                    </p>
                    <p className="text-xs text-textMuted mb-6">por unidad producida</p>
                    <div className="space-y-3">
                      {Object.entries(costsBreakdown.porcentajes || {}).map(([key, pct]: [string, any]) => (
                        <div key={key}>
                          <div className="flex justify-between text-sm mb-1">
                            <span className="text-textMain font-medium capitalize">{key.replace(/_/g, ' ')}</span>
                            <span className="font-bold text-textMain">{Number(pct).toFixed(1)}%</span>
                          </div>
                          <div className="w-full bg-slate-100 dark:bg-slate-800 rounded-full h-2">
                            <div className="h-2 rounded-full bg-primary" style={{ width: `${Math.min(Number(pct), 100)}%` }}></div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="bg-white dark:bg-surface rounded-xl border border-slate-200 dark:border-slate-700 p-6 shadow-sm flex flex-col items-center justify-center">
                    <p className="text-xs text-textMuted font-bold uppercase tracking-wider mb-4">Distribución de Costos</p>
                    <ResponsiveContainer width="100%" height={220}>
                      <PieChart>
                        <Pie
                          data={Object.entries(costsBreakdown.porcentajes || {}).map(([name, value]: [string, any]) => ({ name: name.replace(/_/g, ' '), value: Number(value) }))}
                          cx="50%" cy="50%" outerRadius={80} dataKey="value"
                          label={({ value }) => `${Number(value).toFixed(0)}%`}
                        >
                          {Object.keys(costsBreakdown.porcentajes || {}).map((_: string, index: number) => (
                            <Cell key={index} fill={pieColors[index % pieColors.length]} />
                          ))}
                        </Pie>
                        <Tooltip formatter={(v: any) => `${Number(v).toFixed(1)}%`} />
                        <Legend />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              ) : (
                <div className="bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-xl p-8 text-center">
                  <PieChartIcon className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
                  <p className="text-sm text-textMuted">Para ver la estructura de costos, cargá datos de RRHH y Energía además de Producción y Finanzas.</p>
                </div>
              )}
            </div>

            {/* === SECCIÓN B: Punto de Equilibrio === */}
            <div>
              <div className="flex items-center gap-2 mb-4">
                <TargetIcon className="w-5 h-5 text-primary" />
                <h2 className="text-lg font-bold text-textMain">Punto de Equilibrio</h2>
              </div>
              {breakEven?.disponible ? (
                <div className="bg-white dark:bg-surface rounded-xl border border-slate-200 dark:border-slate-700 p-6 shadow-sm">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-6">
                    <div>
                      <p className="text-xs text-textMuted font-bold uppercase tracking-wider mb-1">Punto de Equilibrio</p>
                      <p className="text-3xl font-bold text-textMain">
                        {formatCurrency(breakEven.punto_equilibrio || 0)}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-textMuted font-bold uppercase tracking-wider mb-1">Ingresos Actuales</p>
                      <p className="text-3xl font-bold text-textMain">
                        {formatCurrency(breakEven.ingresos_actuales || 0)}
                      </p>
                    </div>
                    <div className="flex items-center">
                      <span className={`px-4 py-2 rounded-full text-sm font-bold ${
                        (breakEven.ingresos_actuales || 0) >= (breakEven.punto_equilibrio || 0)
                          ? 'bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400'
                          : 'bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-400'
                      }`}>
                        {(breakEven.ingresos_actuales || 0) >= (breakEven.punto_equilibrio || 0)
                          ? '✓ Cubrís el punto de equilibrio'
                          : '✗ Aún no alcanzás el punto de equilibrio'
                        }
                      </span>
                    </div>
                  </div>
                  <div>
                    <div className="flex justify-between text-xs text-textMuted mb-2">
                      <span>$0</span>
                      <span>PE: {formatCurrency(breakEven.punto_equilibrio || 0)}</span>
                    </div>
                    <div className="w-full bg-slate-100 dark:bg-slate-800 rounded-full h-4 overflow-hidden relative">
                      <div
                        className={`h-4 rounded-full transition-all ${
                          (breakEven.ingresos_actuales || 0) >= (breakEven.punto_equilibrio || 0) ? 'bg-emerald-500' : 'bg-red-500'
                        }`}
                        style={{ width: `${Math.min(((breakEven.ingresos_actuales || 0) / Math.max(breakEven.punto_equilibrio || 1, breakEven.ingresos_actuales || 1)) * 100, 100)}%` }}
                      />
                    </div>
                  </div>
                  <p className="text-xs text-textMuted mt-3">Nota: Los costos fijos son estimados al 30% del costo total.</p>
                </div>
              ) : (
                <div className="bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-xl p-8 text-center">
                  <TargetIcon className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
                  <p className="text-sm text-textMuted">No hay datos suficientes para calcular el punto de equilibrio.</p>
                </div>
              )}
            </div>

            {/* === SECCIÓN C: Rentabilidad por Producto === */}
            {(data?.tableData?.length > 0) && (
              <div>
                <div className="flex items-center gap-2 mb-4">
                  <BarChart3Icon className="w-5 h-5 text-primary" />
                  <h2 className="text-lg font-bold text-textMain">Rentabilidad por Producto</h2>
                </div>
                <div className="bg-white dark:bg-surface rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700">
                        <th className="text-left py-3.5 px-6 font-semibold text-textMuted text-xs uppercase tracking-wider">Producto</th>
                        <th className="text-right py-3.5 px-6 font-semibold text-textMuted text-xs uppercase tracking-wider">Ingresos Est.</th>
                        <th className="text-right py-3.5 px-6 font-semibold text-textMuted text-xs uppercase tracking-wider">Costos Est.</th>
                        <th className="text-center py-3.5 px-6 font-semibold text-textMuted text-xs uppercase tracking-wider">Margen %</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {(data.tableData || []).map((row: any, i: number) => {
                        const marginVal = parseFloat(row.margin?.replace('%', '') || '0');
                        const estIngresos = ingresos > 0 ? (row.units / Math.max(produccion, 1)) * ingresos : 0;
                        const estCostos = estIngresos * (1 - marginVal / 100);
                        return (
                          <tr key={i} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/50 transition-colors">
                            <td className="py-3.5 px-6 font-bold text-textMain">{row.name}</td>
                            <td className="py-3.5 px-6 text-right text-emerald-600 dark:text-emerald-400 font-medium">
                              {formatCurrency(estIngresos)}
                            </td>
                            <td className="py-3.5 px-6 text-right text-red-600 dark:text-red-400 font-medium">
                              {formatCurrency(estCostos)}
                            </td>
                            <td className="py-3.5 px-6 text-center">
                              <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold ${
                                marginVal >= 40 ? 'bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400' : 'bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400'
                              }`}>
                                {row.margin}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* === SECCIÓN: Dimensiones y Datos Adicionales Detectados === */}
            <ExtraDimensionsAnalytics modulo="finanzas" mes={mes} anio={anio} />
          </>
        )}
      </div>

      {/* === KPI MODALS === */}
      <AnimatePresence>
        {activeModal && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm" onClick={() => setActiveModal(null)}>
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className={`p-6 flex justify-between items-start ${
                activeModal === 'ingresos' ? 'bg-gradient-to-br from-emerald-500 to-teal-600' :
                activeModal === 'costos' ? 'bg-gradient-to-br from-rose-500 to-red-600' :
                activeModal === 'ganancia' ? 'bg-gradient-to-br from-indigo-500 to-violet-600' :
                activeModal === 'margen' ? 'bg-gradient-to-br from-amber-500 to-orange-600' :
                activeModal === 'unitario' ? 'bg-gradient-to-br from-sky-500 to-cyan-600' :
                'bg-gradient-to-br from-emerald-500 to-teal-600'
              }`}>
                <div>
                  <h3 className="text-xl font-bold text-white mb-1">
                    {activeModal === 'ingresos' && 'Detalle de Ingresos'}
                    {activeModal === 'costos' && 'Detalle de Costos'}
                    {activeModal === 'ganancia' && 'Ganancia Bruta'}
                    {activeModal === 'margen' && 'Margen de Rentabilidad'}
                    {activeModal === 'unitario' && 'Economía Unitaria'}
                    {activeModal === 'ratio' && 'Ratio Costo/Ingreso'}
                  </h3>
                  <p className="text-white/80 text-sm">{meses[mes-1]} {anio}</p>
                </div>
                <button onClick={() => setActiveModal(null)} className="text-white/60 hover:text-white bg-white/10 hover:bg-white/20 rounded-full p-1.5"><XIcon className="w-5 h-5" /></button>
              </div>

              <div className="p-6 bg-slate-50 max-h-[65vh] overflow-y-auto">
                {activeModal === 'ingresos' && (
                  <div className="space-y-5">
                    <p className="text-slate-600 text-sm leading-relaxed">Los <strong>ingresos por ventas</strong> representan el total facturado por la empresa durante el período. Incluye todas las líneas de producto y servicios.</p>
                    <div className="bg-white p-5 rounded-xl border border-emerald-100 shadow-sm">
                      <span className="text-emerald-600 text-xs font-bold uppercase tracking-wider mb-2 block">Total Facturado</span>
                      <div className="flex items-center gap-3"><DollarSignIcon className="w-8 h-8 text-emerald-500" /><span className="font-bold text-3xl text-textMain">{formatCurrency(ingresos)}</span></div>
                    </div>
                    {produccion > 0 && (
                      <div className="grid grid-cols-2 gap-3">
                        <div className="bg-white p-3 rounded-xl border border-slate-200 text-center"><p className="text-[10px] text-textMuted font-semibold uppercase">Ingreso/Unidad</p><p className="text-lg font-bold text-emerald-600 mt-1">{formatCurrency(ingresoUnit)}</p></div>
                        <div className="bg-white p-3 rounded-xl border border-slate-200 text-center"><p className="text-[10px] text-textMuted font-semibold uppercase">Unidades</p><p className="text-lg font-bold text-textMain mt-1">{formatNumber(produccion)}</p></div>
                      </div>
                    )}
                    <div className="bg-emerald-50 border border-emerald-100 rounded-lg p-3 flex items-start gap-2"><InfoIcon className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" /><p className="text-xs text-emerald-700 leading-relaxed"><strong>Cálculo:</strong> Suma de todos los campos ingreso_venta registrados para el mes y año seleccionados.</p></div>
                  </div>
                )}

                {activeModal === 'costos' && (
                  <div className="space-y-5">
                    <p className="text-slate-600 text-sm leading-relaxed">Los <strong>costos directos</strong> incluyen materia prima, materiales de producción y otros costos directamente asociados a la fabricación.</p>
                    <div className="bg-white p-5 rounded-xl border border-rose-100 shadow-sm">
                      <span className="text-rose-600 text-xs font-bold uppercase tracking-wider mb-2 block">Total Costos Directos</span>
                      <div className="flex items-center gap-3"><TrendingDownIcon className="w-8 h-8 text-rose-500" /><span className="font-bold text-3xl text-textMain">{formatCurrency(costos)}</span></div>
                    </div>
                    <div className="bg-white p-4 rounded-xl border border-slate-200">
                      <p className="text-xs text-textMuted font-bold uppercase tracking-wider mb-3">Análisis</p>
                      <div className="space-y-2">
                        <div className="flex justify-between text-sm"><span className="text-textMuted">Costo por unidad</span><span className="font-bold text-rose-600">{formatCurrency(costoUnit)}</span></div>
                        <div className="flex justify-between text-sm"><span className="text-textMuted">% sobre ingresos</span><span className={`font-bold ${costoPct < 80 ? 'text-emerald-600' : 'text-amber-600'}`}>{costoPct.toFixed(1)}%</span></div>
                      </div>
                    </div>
                    <div className="bg-rose-50 border border-rose-100 rounded-lg p-3 flex items-start gap-2"><InfoIcon className="w-4 h-4 text-rose-600 mt-0.5 shrink-0" /><p className="text-xs text-rose-700 leading-relaxed"><strong>Recomendación:</strong> Mantener el ratio costo/ingreso por debajo del 80% para asegurar márgenes saludables.</p></div>
                  </div>
                )}

                {activeModal === 'ganancia' && (
                  <div className="space-y-5">
                    <p className="text-slate-600 text-sm leading-relaxed">La <strong>ganancia bruta</strong> es la diferencia entre ingresos y costos directos. Indica la capacidad de generación de valor de la operación.</p>
                    <div className="bg-white p-5 rounded-xl border border-indigo-100 shadow-sm">
                      <p className="text-xs text-textMuted font-bold uppercase tracking-wider mb-3">Fórmula</p>
                      <div className="space-y-2">
                        <div className="bg-emerald-50 rounded-lg p-3 flex justify-between"><span className="text-sm text-emerald-700">Ingresos</span><span className="font-bold text-emerald-700">{formatCurrency(ingresos)}</span></div>
                        <div className="bg-red-50 rounded-lg p-3 flex justify-between"><span className="text-sm text-red-700">Costos</span><span className="font-bold text-red-700">− {formatCurrency(costos)}</span></div>
                        <div className="border-t-2 border-dashed border-slate-200 pt-2"><div className={`${ganancia >= 0 ? 'bg-indigo-50' : 'bg-red-50'} rounded-lg p-3 flex justify-between`}><span className={`text-sm font-bold ${ganancia >= 0 ? 'text-indigo-700' : 'text-red-700'}`}>Resultado</span><span className={`font-bold text-xl ${ganancia >= 0 ? 'text-indigo-700' : 'text-red-700'}`}>{formatCurrency(ganancia)}</span></div></div>
                      </div>
                    </div>
                    <div className="bg-indigo-50 border border-indigo-100 rounded-lg p-3 flex items-start gap-2"><InfoIcon className="w-4 h-4 text-indigo-600 mt-0.5 shrink-0" /><p className="text-xs text-indigo-700 leading-relaxed"><strong>Interpretación:</strong> {ganancia >= 0 ? 'La operación genera valor. Optimice costos para incrementar el margen.' : 'Operación a pérdida. Revise precios y estructura de costos.'}</p></div>
                  </div>
                )}

                {activeModal === 'margen' && (
                  <div className="space-y-5">
                    <p className="text-slate-600 text-sm leading-relaxed">El <strong>margen bruto</strong> mide qué porcentaje de cada peso vendido queda como ganancia. Es el indicador clave de eficiencia financiera.</p>
                    <div className="bg-white p-5 rounded-xl border border-slate-200 flex flex-col items-center">
                      <div className="relative w-32 h-32 mb-3"><svg className="w-32 h-32 transform -rotate-90" viewBox="0 0 120 120"><circle cx="60" cy="60" r="50" fill="none" stroke="#e2e8f0" strokeWidth="10" /><circle cx="60" cy="60" r="50" fill="none" stroke={margenPct >= 20 ? '#10B981' : margenPct >= 10 ? '#F59E0B' : '#EF4444'} strokeWidth="10" strokeDasharray={`${(Math.min(Math.max(margenPct, 0), 100) / 100) * 314} 314`} strokeLinecap="round" /></svg><div className="absolute inset-0 flex items-center justify-center"><span className="text-2xl font-bold text-textMain">{margenPct.toFixed(1)}%</span></div></div>
                      <span className={`text-xs font-bold px-3 py-1 rounded-full ${margenPct >= 20 ? 'bg-emerald-100 text-emerald-700' : margenPct >= 10 ? 'bg-amber-100 text-amber-700' : 'bg-red-100 text-red-700'}`}>{margenPct >= 20 ? 'Saludable' : margenPct >= 10 ? 'Ajustado' : 'Crítico'}</span>
                    </div>
                    <div className="bg-white p-4 rounded-xl border border-slate-200"><p className="text-xs text-textMuted font-bold uppercase mb-2">Fórmula</p><div className="bg-slate-50 rounded-lg p-3 text-center"><p className="text-sm"><strong>Margen</strong> = (Ingresos − Costos) ÷ Ingresos × 100</p><p className="text-xs text-textMuted mt-1">= <strong>{margenPct.toFixed(1)}%</strong></p></div></div>
                    <div className="bg-white p-4 rounded-xl border border-slate-200"><p className="text-xs text-textMuted font-bold uppercase mb-2">Rangos</p><div className="space-y-1.5"><div className="flex items-center gap-2"><div className="w-3 h-3 rounded-full bg-emerald-500"></div><span className="text-xs"><strong>≥ 20%</strong> Saludable</span></div><div className="flex items-center gap-2"><div className="w-3 h-3 rounded-full bg-amber-500"></div><span className="text-xs"><strong>10-19%</strong> Ajustado</span></div><div className="flex items-center gap-2"><div className="w-3 h-3 rounded-full bg-red-500"></div><span className="text-xs"><strong>&lt;10%</strong> Crítico</span></div></div></div>
                  </div>
                )}

                {activeModal === 'unitario' && (
                  <div className="space-y-5">
                    <p className="text-slate-600 text-sm leading-relaxed">La <strong>economía unitaria</strong> descompone los ingresos y costos a nivel de cada unidad producida. Permite entender cuánto gana la empresa por cada producto fabricado.</p>
                    <div className="space-y-3">
                      <div className="bg-white p-4 rounded-xl border border-emerald-100"><div className="flex justify-between"><span className="text-sm text-emerald-700">Ingreso por unidad</span><span className="font-bold text-emerald-700 text-lg">{formatCurrency(ingresoUnit)}</span></div></div>
                      <div className="bg-white p-4 rounded-xl border border-red-100"><div className="flex justify-between"><span className="text-sm text-red-600">Costo por unidad</span><span className="font-bold text-red-600 text-lg">{formatCurrency(costoUnit)}</span></div></div>
                      <div className="border-t-2 border-dashed border-slate-200 pt-2"><div className="bg-white p-4 rounded-xl border border-primary/20"><div className="flex justify-between"><span className="text-sm font-bold text-primary">Ganancia por unidad</span><span className="font-bold text-primary text-lg">{formatCurrency(gananciaUnit)}</span></div></div></div>
                    </div>
                    <div className="bg-sky-50 border border-sky-100 rounded-lg p-3 flex items-start gap-2"><InfoIcon className="w-4 h-4 text-sky-600 mt-0.5 shrink-0" /><p className="text-xs text-sky-700 leading-relaxed"><strong>Producción del período:</strong> {formatNumber(produccion)} unidades. Cada unidad genera una ganancia bruta de {formatCurrency(gananciaUnit)}.</p></div>
                  </div>
                )}

                {activeModal === 'ratio' && (
                  <div className="space-y-5">
                    <p className="text-slate-600 text-sm leading-relaxed">El <strong>ratio costo/ingreso</strong> indica qué porcentaje de cada peso de ingreso se destina a cubrir costos directos. Cuanto más bajo, más eficiente es la operación.</p>
                    <div className="bg-white p-5 rounded-xl border border-slate-200">
                      <div className="flex justify-between items-end mb-3"><span className="text-xs font-bold text-textMuted uppercase">Ratio Actual</span><span className="text-3xl font-bold text-textMain">{costoPct.toFixed(1)}%</span></div>
                      <div className="w-full bg-slate-100 rounded-full h-4 overflow-hidden"><div className={`h-4 rounded-full transition-all ${costoPct < 80 ? 'bg-emerald-500' : 'bg-amber-500'}`} style={{ width: `${Math.min(costoPct, 100)}%` }}></div></div>
                      <div className="flex justify-between text-[10px] text-slate-400 mt-1"><span>0%</span><span>Umbral: 80%</span><span>100%</span></div>
                    </div>
                    <div className={`${costoPct < 80 ? 'bg-emerald-50 border-emerald-100' : 'bg-amber-50 border-amber-100'} border rounded-lg p-3 flex items-start gap-2`}><InfoIcon className={`w-4 h-4 mt-0.5 shrink-0 ${costoPct < 80 ? 'text-emerald-600' : 'text-amber-600'}`} /><p className={`text-xs leading-relaxed ${costoPct < 80 ? 'text-emerald-700' : 'text-amber-700'}`}><strong>{costoPct < 80 ? 'Eficiente:' : 'Atención:'}</strong> {costoPct < 80 ? `El ratio está en ${costoPct.toFixed(1)}%, por debajo del umbral del 80%. La estructura de costos es saludable.` : `El ratio alcanza ${costoPct.toFixed(1)}%, superando el umbral del 80%. Revise proveedores y eficiencia operativa.`}</p></div>
                  </div>
                )}
              </div>

              <div className="p-4 border-t border-slate-200 bg-white flex justify-end rounded-b-2xl">
                <button onClick={() => setActiveModal(null)} className="px-5 py-2.5 bg-slate-800 text-white rounded-xl text-sm font-semibold hover:bg-slate-700 transition-colors shadow-sm">Cerrar Detalles</button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* === EXPANDED CHART MODAL === */}
      <AnimatePresence>
        {expandedChart && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-6 bg-slate-900/80 backdrop-blur-sm">
            <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }} className="bg-white rounded-2xl shadow-2xl w-full max-w-[90vw] h-[85vh] overflow-hidden flex flex-col">
              <div className="p-5 border-b border-slate-100 flex justify-between items-center bg-slate-50">
                <div className="flex items-center gap-3"><Maximize2Icon className="w-5 h-5 text-primary" /><h3 className="text-xl font-bold text-textMain">Evolución Financiera — {anio}</h3></div>
                <button onClick={() => setExpandedChart(false)} className="p-2 text-slate-400 hover:text-slate-600 bg-white hover:bg-slate-100 rounded-full transition-colors shadow-sm border border-slate-200"><XIcon className="w-5 h-5" /></button>
              </div>
              <div className="p-8 flex-1 flex flex-col">
                <div className="flex gap-2 bg-slate-100 p-1.5 rounded-lg mb-6 self-end">
                  <button onClick={() => setChartType('composed')} className={`px-4 py-2 flex items-center gap-2 rounded-md font-medium text-sm transition-all ${chartType === 'composed' ? 'bg-white shadow text-primary' : 'text-slate-500'}`}><BarChartIcon className="w-4 h-4" /> Combinado</button>
                  <button onClick={() => setChartType('area')} className={`px-4 py-2 flex items-center gap-2 rounded-md font-medium text-sm transition-all ${chartType === 'area' ? 'bg-white shadow text-primary' : 'text-slate-500'}`}><LineChartIcon className="w-4 h-4" /> Área</button>
                  <button onClick={() => setChartType('bar')} className={`px-4 py-2 flex items-center gap-2 rounded-md font-medium text-sm transition-all ${chartType === 'bar' ? 'bg-white shadow text-primary' : 'text-slate-500'}`}><BarChart3Icon className="w-4 h-4" /> Barras</button>
                </div>
                <div className="flex-1 min-h-0">
                  <ResponsiveContainer width="100%" height="100%">
                    {chartType === 'composed' ? (
                      <ComposedChart data={chartData} margin={{ top: 20, right: 30, bottom: 20, left: 20 }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                        <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: '#64748B', fontSize: 14 }} dy={10} />
                        <YAxis axisLine={false} tickLine={false} tick={{ fill: '#64748B', fontSize: 14 }} tickFormatter={(v) => `$${v/1000}k`} />
                        <Tooltip contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 10px 15px rgba(0,0,0,0.1)', padding: '16px' }} formatter={(value: number) => formatCurrency(value)} />
                        <Legend wrapperStyle={{ paddingTop: '30px', fontSize: '16px' }} iconSize={16} />
                        <Bar dataKey="ingresos" name="Ingresos" fill="#4F46E5" radius={[6, 6, 0, 0]} maxBarSize={60} />
                        <Line type="monotone" dataKey="costos" name="Costos" stroke="#EF4444" strokeWidth={4} dot={{ r: 6 }} />
                        <Line type="monotone" dataKey="ganancia" name="Ganancia" stroke="#10B981" strokeWidth={3} strokeDasharray="5 5" dot={{ r: 4 }} />
                      </ComposedChart>
                    ) : chartType === 'area' ? (
                      <AreaChart data={chartData} margin={{ top: 20, right: 30, bottom: 20, left: 20 }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                        <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: '#64748B', fontSize: 14 }} dy={10} />
                        <YAxis axisLine={false} tickLine={false} tick={{ fill: '#64748B', fontSize: 14 }} tickFormatter={(v) => `$${v/1000}k`} />
                        <Tooltip contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 10px 15px rgba(0,0,0,0.1)' }} formatter={(value: number) => formatCurrency(value)} />
                        <Legend wrapperStyle={{ paddingTop: '30px', fontSize: '16px' }} />
                        <Area type="monotone" dataKey="ingresos" name="Ingresos" stroke="#4F46E5" fill="#4F46E5" fillOpacity={0.1} strokeWidth={3} />
                        <Area type="monotone" dataKey="costos" name="Costos" stroke="#EF4444" fill="#EF4444" fillOpacity={0.1} strokeWidth={3} />
                        <Area type="monotone" dataKey="ganancia" name="Ganancia" stroke="#10B981" fill="#10B981" fillOpacity={0.15} strokeWidth={3} />
                      </AreaChart>
                    ) : (
                      <BarChart data={chartData} margin={{ top: 20, right: 30, bottom: 20, left: 20 }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                        <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: '#64748B', fontSize: 14 }} dy={10} />
                        <YAxis axisLine={false} tickLine={false} tick={{ fill: '#64748B', fontSize: 14 }} tickFormatter={(v) => `$${v/1000}k`} />
                        <Tooltip contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 10px 15px rgba(0,0,0,0.1)' }} formatter={(value: number) => formatCurrency(value)} />
                        <Legend wrapperStyle={{ paddingTop: '30px', fontSize: '16px' }} />
                        <Bar dataKey="ingresos" name="Ingresos" fill="#4F46E5" radius={[6, 6, 0, 0]} maxBarSize={60} />
                        <Bar dataKey="costos" name="Costos" fill="#EF4444" radius={[6, 6, 0, 0]} maxBarSize={60} />
                        <Bar dataKey="ganancia" name="Ganancia" fill="#10B981" radius={[6, 6, 0, 0]} maxBarSize={60} />
                      </BarChart>
                    )}
                  </ResponsiveContainer>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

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
                    <PackageIcon className="w-6 h-6 text-primary" />
                  </div>
                  <div>
                    <h2 className="text-xl font-bold text-slate-800">Listado Completo de Productos</h2>
                    <p className="text-sm text-slate-500">Márgenes, unidades y rendimiento por SKU en {meses[mes - 1]} {anio}.</p>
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
                        <th className="text-center py-3.5 px-6 font-semibold text-textMuted text-xs uppercase tracking-wider sticky top-0 bg-slate-50">Margen</th>
                        <th className="text-center py-3.5 px-6 font-semibold text-textMuted text-xs uppercase tracking-wider sticky top-0 bg-slate-50">Unidades</th>
                        <th className="text-center py-3.5 px-6 font-semibold text-textMuted text-xs uppercase tracking-wider sticky top-0 bg-slate-50">Rendimiento</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(data?.tableData || []).map((row: any, i: number) => {
                        const marginVal = parseFloat(row.margin?.replace('%', '') || '0');
                        return (
                          <tr key={i} className="hover:bg-slate-50/50 transition-colors">
                            <td className="py-3.5 px-6 font-medium text-slate-500 text-xs">{row.sku}</td>
                            <td className="py-3.5 px-6 font-bold text-textMain">{row.name}</td>
                            <td className="py-3.5 px-6 text-center">
                              <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold ${marginVal >= 40 ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
                                {row.margin}
                              </span>
                            </td>
                            <td className="py-3.5 px-6 text-center font-medium text-textMain">{formatNumber(row.units)}</td>
                            <td className="py-3.5 px-6 text-center">
                              <div className="w-full bg-slate-100 rounded-full h-1.5 max-w-[80px] mx-auto">
                                <div className={`h-1.5 rounded-full ${marginVal >= 40 ? 'bg-emerald-500' : 'bg-amber-500'}`} style={{ width: `${Math.min(marginVal * 1.5, 100)}%` }}></div>
                              </div>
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