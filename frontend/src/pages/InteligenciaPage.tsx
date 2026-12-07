import API_URL from '../config/api';
import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppLayout } from '../components/AppLayout';
import {
  BrainIcon,
  SparklesIcon,
  AlertTriangleIcon,
  AlertCircleIcon,
  InfoIcon,
  CheckCircle2Icon,
  CalendarIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  RefreshCwIcon,
  TrendingUpIcon,
  TrendingDownIcon,
  DollarSignIcon,
  TargetIcon,
  FileTextIcon,
  UploadCloudIcon,
  XCircleIcon,
  ZapIcon,
  ArrowUpIcon,
  ArrowDownIcon,
  ActivityIcon,
  FactoryIcon,
  WalletIcon,
  HeartPulseIcon,
  PackageIcon,
  CircleDotIcon
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth } from '../contexts/AuthContext';

const meses = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];

// ─── Types ────────────────────────────────────────────────────────────────────

interface Alerta {
  severidad: 'critico' | 'advertencia' | 'info';
  titulo: string;
  descripcion: string;
  kpi_afectado?: string;
  valor_actual?: number;
  valor_anterior?: number;
  desvio_pct?: number;
  unidad?: string;
  categoria?: string;
}

interface Recomendacion {
  titulo: string;
  descripcion: string;
  impacto_estimado?: string;
  kpis_relacionados?: string[];
  prioridad: 'alta' | 'media' | 'baja';
}

interface Resumen {
  total_alertas: number;
  criticas: number;
  advertencias: number;
  estado_general: string;
}

interface IntelligenceData {
  alertas: Alerta[];
  recomendaciones: Recomendacion[];
  diagnostico: string;
  resumen: Resumen;
}

interface GuiaDato {
  tipo: string;
  descripcion: string;
  kpis_que_desbloquea: string[];
  ejemplo?: string;
}

interface KpiEntry {
  nombre: string;
  valor: number | null;
  unidad: string;
  categoria: string;
  disponible: boolean;
  descripcion?: string;
  interpretacion?: string;
  estado: 'bueno' | 'advertencia' | 'critico' | 'sin_datos';
  objetivo?: number;
}

interface KpiData {
  periodo: { mes: number; anio: number };
  kpis: Record<string, KpiEntry>;
  guia_datos: GuiaDato[];
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function severidadColor(s: string) {
  if (s === 'critico') return { bg: 'bg-red-500/20 border-red-500/40', icon: 'text-red-400', badge: 'bg-red-500/30 text-red-300', dot: 'bg-red-500' };
  if (s === 'advertencia') return { bg: 'bg-amber-500/20 border-amber-500/40', icon: 'text-amber-400', badge: 'bg-amber-500/30 text-amber-300', dot: 'bg-amber-500' };
  return { bg: 'bg-blue-500/20 border-blue-500/40', icon: 'text-blue-400', badge: 'bg-blue-500/30 text-blue-300', dot: 'bg-blue-400' };
}

function prioridadColor(p: string) {
  if (p === 'alta') return 'bg-red-500/20 text-red-300 border-red-500/30';
  if (p === 'media') return 'bg-amber-500/20 text-amber-300 border-amber-500/30';
  return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30';
}

function estadoKpi(e: string) {
  if (e === 'bueno') return 'bg-emerald-500/20 text-emerald-300';
  if (e === 'advertencia') return 'bg-amber-500/20 text-amber-300';
  if (e === 'critico') return 'bg-red-500/20 text-red-300';
  return 'bg-slate-500/20 text-slate-400';
}

function SeveridadIcon({ s }: { s: string }) {
  const cls = severidadColor(s);
  if (s === 'critico') return <XCircleIcon className={`w-5 h-5 shrink-0 ${cls.icon}`} />;
  if (s === 'advertencia') return <AlertTriangleIcon className={`w-5 h-5 shrink-0 ${cls.icon}`} />;
  return <InfoIcon className={`w-5 h-5 shrink-0 ${cls.icon}`} />;
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export function InteligenciaPage() {
  const { apiFetch, activeTenant } = useAuth();
  const navigate = useNavigate();

  const [mes, setMes] = useState(3);
  const [anio, setAnio] = useState(2025);
  const [isDateMenuOpen, setIsDateMenuOpen] = useState(false);
  const dateMenuRef = useRef<HTMLDivElement>(null);

  const [loadingIntel, setLoadingIntel] = useState(true);
  const [loadingKpis, setLoadingKpis] = useState(true);
  const [intel, setIntel] = useState<IntelligenceData | null>(null);
  const [kpiData, setKpiData] = useState<KpiData | null>(null);
  const [guiaOpen, setGuiaOpen] = useState(false);
  const [collapsedCategories, setCollapsedCategories] = useState<Record<string, boolean>>({});

  // ── Click outside for date menu
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (dateMenuRef.current && !dateMenuRef.current.contains(e.target as Node)) {
        setIsDateMenuOpen(false);
      }
    }
    if (isDateMenuOpen) document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isDateMenuOpen]);

  // ── Fetch intelligence
  useEffect(() => {
    const fetch = async () => {
      setLoadingIntel(true);
      try {
        const res = await apiFetch(`${API_URL}/api/intelligence?mes=${mes}&anio=${anio}`);
        if (res.ok) setIntel(await res.json());
        else setIntel(null);
      } catch { setIntel(null); }
      finally { setLoadingIntel(false); }
    };
    fetch();
  }, [mes, anio, activeTenant?.id]);

  // ── Fetch KPIs
  useEffect(() => {
    const fetch = async () => {
      setLoadingKpis(true);
      try {
        const res = await apiFetch(`${API_URL}/api/kpis?mes=${mes}&anio=${anio}`);
        if (res.ok) setKpiData(await res.json());
        else setKpiData(null);
      } catch { setKpiData(null); }
      finally { setLoadingKpis(false); }
    };
    fetch();
  }, [mes, anio, activeTenant?.id]);

  const loading = loadingIntel || loadingKpis;

  // ── Group KPIs by category (only available)
  const kpisByCat = React.useMemo(() => {
    if (!kpiData?.kpis) return {};
    const grouped: Record<string, Array<[string, KpiEntry]>> = {};
    Object.entries(kpiData.kpis).forEach(([key, kpi]) => {
      if (!kpi.disponible) return;
      if (!grouped[kpi.categoria]) grouped[kpi.categoria] = [];
      grouped[kpi.categoria].push([key, kpi]);
    });
    return grouped;
  }, [kpiData]);

  const catLabels: Record<string, string> = {
    produccion: 'Producción',
    finanzas: 'Finanzas',
    rrhh: 'RRHH',
    energia: 'Energía',
    inventario: 'Inventario',
    mantenimiento: 'Mantenimiento',
  };

  const catIcons: Record<string, any> = {
    produccion: FactoryIcon,
    finanzas: WalletIcon,
    rrhh: HeartPulseIcon,
    energia: ActivityIcon,
    inventario: PackageIcon,
    mantenimiento: CircleDotIcon,
  };

  const toggleCat = (cat: string) => {
    setCollapsedCategories(prev => ({ ...prev, [cat]: !prev[cat] }));
  };

  // Sort alertas: critico first
  const sortedAlertas = intel?.alertas?.slice().sort((a, b) => {
    const order = { critico: 0, advertencia: 1, info: 2 };
    return (order[a.severidad] ?? 3) - (order[b.severidad] ?? 3);
  }) ?? [];

  return (
    <AppLayout breadcrumb="Inicio / Centro de Inteligencia" showChat={true}>
      <div className="flex flex-col gap-8 max-w-7xl mx-auto">

        {/* ── Header ── */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-violet-600 to-indigo-600 flex items-center justify-center shadow-lg shadow-violet-500/25">
              <BrainIcon className="w-6 h-6 text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-textMain">Centro de Inteligencia</h1>
              <p className="text-sm text-textMuted mt-0.5">Diagnóstico IA · Alertas · Recomendaciones estratégicas</p>
            </div>
          </div>

          {/* Date selector */}
          <div className="relative" ref={dateMenuRef}>
            <button
              onClick={() => setIsDateMenuOpen(!isDateMenuOpen)}
              className="flex items-center gap-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-4 py-2.5 rounded-xl hover:border-slate-300 dark:hover:border-slate-600 transition-all text-sm font-medium shadow-sm"
            >
              <CalendarIcon className="w-4 h-4 text-primary" />
              <span className="text-textMain">{meses[mes - 1]} {anio}</span>
              <ChevronDownIcon className={`w-4 h-4 text-slate-400 transition-transform ${isDateMenuOpen ? 'rotate-180' : ''}`} />
            </button>
            <AnimatePresence>
              {isDateMenuOpen && (
                <motion.div
                  initial={{ opacity: 0, y: 8, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 8, scale: 0.96 }}
                  transition={{ duration: 0.15 }}
                  className="absolute right-0 top-12 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl z-50 p-4 w-[280px]"
                >
                  <p className="text-xs font-semibold text-textMuted uppercase mb-2">Mes</p>
                  <div className="grid grid-cols-3 gap-1.5 mb-4">
                    {meses.map((m, i) => (
                      <button key={i} onClick={() => setMes(i + 1)}
                        className={`text-xs py-1.5 rounded-lg transition-all font-medium ${mes === i + 1 ? 'bg-primary text-white shadow-sm' : 'hover:bg-slate-100 dark:hover:bg-slate-700 text-textMain'}`}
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

        {loading ? (
          <div className="flex flex-col items-center justify-center py-24 gap-3">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-violet-600 to-indigo-600 flex items-center justify-center animate-pulse shadow-lg shadow-violet-500/25">
              <BrainIcon className="w-6 h-6 text-white" />
            </div>
            <p className="text-sm text-textMuted">Analizando datos operativos...</p>
          </div>
        ) : (
          <div className="flex flex-col gap-6">

            {/* ── Resumen rápido badges ── */}
            {intel?.resumen && (
              <div className="flex flex-wrap gap-3">
                <div className={`flex items-center gap-2 px-4 py-2 rounded-full border text-sm font-semibold ${
                  intel.resumen.estado_general === 'critico' ? 'bg-red-500/10 border-red-500/30 text-red-600 dark:text-red-400' :
                  intel.resumen.estado_general === 'advertencia' ? 'bg-amber-500/10 border-amber-500/30 text-amber-600 dark:text-amber-400' :
                  'bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-400'
                }`}>
                  <ActivityIcon className="w-4 h-4" />
                  Estado: {intel.resumen.estado_general === 'critico' ? 'Crítico' : intel.resumen.estado_general === 'advertencia' ? 'Atención requerida' : 'Normal'}
                </div>
                {intel.resumen.criticas > 0 && (
                  <div className="flex items-center gap-2 px-4 py-2 rounded-full border bg-red-500/10 border-red-500/30 text-red-600 dark:text-red-400 text-sm font-semibold">
                    <XCircleIcon className="w-4 h-4" />
                    {intel.resumen.criticas} crítica{intel.resumen.criticas > 1 ? 's' : ''}
                  </div>
                )}
                {intel.resumen.advertencias > 0 && (
                  <div className="flex items-center gap-2 px-4 py-2 rounded-full border bg-amber-500/10 border-amber-500/30 text-amber-600 dark:text-amber-400 text-sm font-semibold">
                    <AlertTriangleIcon className="w-4 h-4" />
                    {intel.resumen.advertencias} advertencia{intel.resumen.advertencias > 1 ? 's' : ''}
                  </div>
                )}
                <div className="flex items-center gap-2 px-4 py-2 rounded-full border bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-textMuted text-sm font-medium">
                  <CalendarIcon className="w-4 h-4" />
                  {meses[mes - 1]} {anio}
                </div>
              </div>
            )}

            {/* ── Panel de Diagnóstico Ejecutivo ── */}
            {intel?.diagnostico && (
              <div className="relative overflow-hidden rounded-2xl border border-violet-500/30 bg-gradient-to-br from-violet-950/80 via-indigo-950/80 to-slate-900/90 p-6 shadow-2xl shadow-violet-900/20">
                {/* Decorative glow */}
                <div className="absolute -top-8 -right-8 w-48 h-48 bg-violet-600/20 rounded-full blur-3xl pointer-events-none" />
                <div className="absolute -bottom-8 -left-8 w-40 h-40 bg-indigo-600/20 rounded-full blur-3xl pointer-events-none" />
                <div className="relative">
                  <div className="flex items-center gap-3 mb-4">
                    <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-violet-500 to-indigo-500 flex items-center justify-center shadow-lg shadow-violet-500/30">
                      <SparklesIcon className="w-5 h-5 text-white" />
                    </div>
                    <div>
                      <p className="text-xs font-bold uppercase tracking-widest text-violet-300">Diagnóstico Ejecutivo</p>
                      <p className="text-xs text-violet-400/70">Generado por IA · {meses[mes - 1]} {anio}</p>
                    </div>
                  </div>
                  <p className="text-white/90 text-sm leading-relaxed font-light whitespace-pre-line">{intel.diagnostico}</p>
                </div>
              </div>
            )}

            {/* ── Grid: Alertas + Recomendaciones ── */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

              {/* Alertas */}
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2">
                  <AlertTriangleIcon className="w-4 h-4 text-amber-500" />
                  <h2 className="font-bold text-textMain text-sm">Alertas Operativas</h2>
                  {sortedAlertas.length > 0 && (
                    <span className="ml-auto text-xs font-bold bg-amber-500/15 text-amber-600 dark:text-amber-400 px-2 py-0.5 rounded-full border border-amber-500/20">
                      {sortedAlertas.length}
                    </span>
                  )}
                </div>
                <div className="p-4 flex flex-col gap-3 max-h-[480px] overflow-y-auto">
                  {sortedAlertas.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-12 gap-2">
                      <CheckCircle2Icon className="w-10 h-10 text-emerald-400" />
                      <p className="text-sm font-semibold text-emerald-600 dark:text-emerald-400">Sin alertas activas</p>
                      <p className="text-xs text-textMuted">Todos los indicadores dentro de parámetros</p>
                    </div>
                  ) : sortedAlertas.map((alerta, i) => {
                    const clr = severidadColor(alerta.severidad);
                    return (
                      <motion.div
                        key={i}
                        initial={{ opacity: 0, x: -10 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: i * 0.05 }}
                        className={`flex gap-3 p-3.5 rounded-xl border ${clr.bg}`}
                      >
                        <SeveridadIcon s={alerta.severidad} />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap mb-1">
                            <span className={`text-xs font-bold px-2 py-0.5 rounded-full border ${clr.badge}`}>
                              {alerta.severidad === 'critico' ? 'CRÍTICO' : alerta.severidad === 'advertencia' ? 'ADVERTENCIA' : 'INFO'}
                            </span>
                            {alerta.categoria && (
                              <span className="text-xs text-textMuted bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-full">
                                {alerta.categoria}
                              </span>
                            )}
                          </div>
                          <p className="text-sm font-semibold text-textMain">{alerta.titulo}</p>
                          <p className="text-xs text-textMuted mt-0.5 leading-relaxed">{alerta.descripcion}</p>
                          {alerta.desvio_pct != null && alerta.valor_anterior != null && (
                            <div className="flex items-center gap-2 mt-2 flex-wrap">
                              <span className="text-xs text-textMuted">
                                Anterior: <strong>{alerta.valor_anterior}{alerta.unidad}</strong>
                              </span>
                              <span className="text-xs font-bold text-red-500 flex items-center gap-0.5">
                                <ArrowUpIcon className="w-3 h-3" />
                                +{alerta.desvio_pct.toFixed(1)}%
                              </span>
                              <span className="text-xs text-textMuted">
                                Actual: <strong className="text-textMain">{alerta.valor_actual}{alerta.unidad}</strong>
                              </span>
                            </div>
                          )}
                        </div>
                      </motion.div>
                    );
                  })}
                </div>
              </div>

              {/* Recomendaciones */}
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2">
                  <ZapIcon className="w-4 h-4 text-primary" />
                  <h2 className="font-bold text-textMain text-sm">Recomendaciones Estratégicas</h2>
                  {(intel?.recomendaciones?.length ?? 0) > 0 && (
                    <span className="ml-auto text-xs font-bold bg-primary/10 text-primary px-2 py-0.5 rounded-full border border-primary/20">
                      {intel!.recomendaciones!.length}
                    </span>
                  )}
                </div>
                <div className="p-4 flex flex-col gap-3 max-h-[480px] overflow-y-auto">
                  {(!intel?.recomendaciones || intel.recomendaciones.length === 0) ? (
                    <div className="flex flex-col items-center justify-center py-12 gap-2">
                      <CheckCircle2Icon className="w-10 h-10 text-emerald-400" />
                      <p className="text-sm font-semibold text-emerald-600 dark:text-emerald-400">Sin recomendaciones</p>
                      <p className="text-xs text-textMuted">El sistema está operando correctamente</p>
                    </div>
                  ) : intel.recomendaciones.map((rec, i) => (
                    <motion.div
                      key={i}
                      initial={{ opacity: 0, x: 10 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: i * 0.05 }}
                      className="bg-slate-50 dark:bg-slate-800/50 rounded-xl border border-slate-200 dark:border-slate-700 p-4"
                    >
                      <div className="flex items-start gap-3">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-2 flex-wrap">
                            <span className={`text-xs font-bold px-2 py-0.5 rounded-full border uppercase ${prioridadColor(rec.prioridad)}`}>
                              {rec.prioridad}
                            </span>
                          </div>
                          <p className="text-sm font-bold text-textMain mb-1">{rec.titulo}</p>
                          <p className="text-xs text-textMuted leading-relaxed mb-2">{rec.descripcion}</p>
                          {rec.impacto_estimado && (
                            <div className="flex items-center gap-1.5 bg-emerald-500/10 border border-emerald-500/20 rounded-lg px-3 py-1.5 w-fit mb-2">
                              <DollarSignIcon className="w-3.5 h-3.5 text-emerald-500" />
                              <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">{rec.impacto_estimado}</span>
                            </div>
                          )}
                          {rec.kpis_relacionados && rec.kpis_relacionados.length > 0 && (
                            <div className="flex flex-wrap gap-1 mt-1">
                              {rec.kpis_relacionados.map((k, j) => (
                                <span key={j} className="text-xs bg-primary/10 text-primary px-2 py-0.5 rounded-full border border-primary/20">
                                  {k}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    </motion.div>
                  ))}
                </div>
              </div>
            </div>

            {/* ── Guía de Datos ── */}
            {kpiData?.guia_datos && kpiData.guia_datos.length > 0 && (
              <div className="bg-gradient-to-r from-indigo-50 to-violet-50 dark:from-indigo-950/30 dark:to-violet-950/30 rounded-2xl border border-indigo-200 dark:border-indigo-800/50 overflow-hidden">
                <button
                  onClick={() => setGuiaOpen(o => !o)}
                  className="w-full flex items-center gap-3 px-5 py-4 text-left hover:bg-indigo-50/50 dark:hover:bg-indigo-900/20 transition-colors"
                >
                  <div className="w-8 h-8 rounded-xl bg-indigo-500/20 flex items-center justify-center shrink-0">
                    <UploadCloudIcon className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  </div>
                  <div className="flex-1">
                    <p className="font-bold text-indigo-700 dark:text-indigo-300 text-sm">
                      Datos que podés cargar para más análisis
                    </p>
                    <p className="text-xs text-indigo-600/70 dark:text-indigo-400/70">
                      {kpiData.guia_datos.length} tipo{kpiData.guia_datos.length > 1 ? 's' : ''} de datos disponibles · Desbloquea nuevos KPIs automáticamente
                    </p>
                  </div>
                  <ChevronDownIcon className={`w-5 h-5 text-indigo-500 transition-transform ${guiaOpen ? 'rotate-180' : ''}`} />
                </button>
                <AnimatePresence>
                  {guiaOpen && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.2 }}
                      className="overflow-hidden"
                    >
                      <div className="px-5 pb-5 grid grid-cols-1 md:grid-cols-2 gap-4">
                        {kpiData.guia_datos.map((guia, i) => (
                          <div key={i} className="bg-white dark:bg-slate-900 rounded-xl border border-indigo-100 dark:border-indigo-800/30 p-4">
                            <div className="flex items-start gap-3">
                              <div className="w-8 h-8 rounded-lg bg-indigo-100 dark:bg-indigo-900/50 flex items-center justify-center shrink-0">
                                <FileTextIcon className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                              </div>
                              <div className="flex-1 min-w-0">
                                <p className="font-bold text-textMain text-sm">{guia.tipo}</p>
                                <p className="text-xs text-textMuted mt-0.5 leading-relaxed">{guia.descripcion}</p>
                                {guia.ejemplo && (
                                  <p className="text-xs text-indigo-600 dark:text-indigo-400 mt-1.5 bg-indigo-50 dark:bg-indigo-950/50 rounded-lg p-2">
                                    <span className="font-semibold">Ejemplo:</span> {guia.ejemplo}
                                  </p>
                                )}
                                {guia.kpis_que_desbloquea && guia.kpis_que_desbloquea.length > 0 && (
                                  <div className="mt-2">
                                    <p className="text-xs font-semibold text-textMuted mb-1">KPIs que desbloquea:</p>
                                    <div className="flex flex-wrap gap-1">
                                      {guia.kpis_que_desbloquea.map((k, j) => (
                                        <span key={j} className="text-xs bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400 px-2 py-0.5 rounded-full font-medium">
                                          ✓ {k}
                                        </span>
                                      ))}
                                    </div>
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                        ))}
                        <div className="md:col-span-2 flex justify-center mt-1">
                          <button
                            onClick={() => navigate('/ingesta')}
                            className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-5 py-2.5 rounded-xl text-sm font-semibold transition-all shadow-md shadow-indigo-500/20 hover:-translate-y-0.5"
                          >
                            <UploadCloudIcon className="w-4 h-4" />
                            Ir a Ingesta de Datos
                          </button>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )}

            {/* ── Comparativa de KPIs ── */}
            {Object.keys(kpisByCat).length > 0 && (
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2">
                  <TargetIcon className="w-4 h-4 text-primary" />
                  <h2 className="font-bold text-textMain text-sm">Comparativa de Indicadores</h2>
                  <span className="ml-auto text-xs text-textMuted bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-full">
                    {meses[mes - 1]} {anio}
                  </span>
                </div>

                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {Object.entries(kpisByCat).map(([cat, kpis]) => {
                    const Icon = catIcons[cat] || ChevronRightIcon;
                    return (
                    <div key={cat}>
                      {/* Category header */}
                      <button
                        onClick={() => toggleCat(cat)}
                        className="w-full flex items-center gap-2 px-5 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors text-left"
                      >
                        <Icon className="w-4 h-4 text-slate-400" />
                        <span className="text-sm font-bold text-textMain">{catLabels[cat] || cat}</span>
                        <span className="text-xs text-textMuted bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-full ml-1">{kpis.length}</span>
                        <ChevronDownIcon className={`w-4 h-4 text-slate-400 ml-auto transition-transform ${collapsedCategories[cat] ? '-rotate-90' : ''}`} />
                      </button>

                      <AnimatePresence>
                        {!collapsedCategories[cat] && (
                          <motion.div
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: 'auto', opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            transition={{ duration: 0.15 }}
                            className="overflow-hidden"
                          >
                            <div className="overflow-x-auto">
                              <table className="w-full text-xs">
                                <thead>
                                  <tr className="bg-slate-50 dark:bg-slate-800/50">
                                    <th className="text-left py-2 px-5 font-semibold text-textMuted uppercase tracking-wider">KPI</th>
                                    <th className="text-center py-2 px-4 font-semibold text-textMuted uppercase tracking-wider">Valor actual</th>
                                    <th className="text-center py-2 px-4 font-semibold text-textMuted uppercase tracking-wider">Objetivo</th>
                                    <th className="text-center py-2 px-4 font-semibold text-textMuted uppercase tracking-wider">Estado</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                  {kpis.map(([key, kpi]) => (
                                    <tr key={key} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors">
                                      <td className="py-3 px-5">
                                        <p className="font-semibold text-textMain text-xs">{kpi.nombre}</p>
                                        {kpi.descripcion && (
                                          <p className="text-textMuted text-[10px] mt-0.5 leading-relaxed max-w-[240px]">{kpi.descripcion}</p>
                                        )}
                                      </td>
                                      <td className="py-3 px-4 text-center font-bold text-textMain">
                                        {kpi.valor != null ? `${kpi.valor} ${kpi.unidad}` : '—'}
                                      </td>
                                      <td className="py-3 px-4 text-center text-textMuted">
                                        {kpi.objetivo != null ? `${kpi.objetivo} ${kpi.unidad}` : '—'}
                                      </td>
                                      <td className="py-3 px-4 text-center">
                                        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${estadoKpi(kpi.estado)}`}>
                                          {kpi.estado === 'bueno' ? '✓ Bueno' : kpi.estado === 'advertencia' ? '⚠ Atención' : kpi.estado === 'critico' ? '✗ Crítico' : '— Sin datos'}
                                        </span>
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Empty state when no data at all */}
            {!intel && !kpiData && (
              <div className="flex flex-col items-center justify-center py-20 gap-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800">
                <div className="w-16 h-16 rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center">
                  <BrainIcon className="w-8 h-8 text-slate-400" />
                </div>
                <div className="text-center">
                  <p className="font-bold text-textMain">Sin datos para este período</p>
                  <p className="text-sm text-textMuted mt-1">Cargá datos operativos para activar el análisis de inteligencia</p>
                </div>
                <button
                  onClick={() => navigate('/ingesta')}
                  className="flex items-center gap-2 bg-primary text-white px-5 py-2.5 rounded-xl text-sm font-semibold hover:bg-primary-hover transition-all shadow-md shadow-primary/20"
                >
                  <UploadCloudIcon className="w-4 h-4" />
                  Cargar datos
                </button>
              </div>
            )}

          </div>
        )}
      </div>
    </AppLayout>
  );
}
