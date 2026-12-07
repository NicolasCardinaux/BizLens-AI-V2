import API_URL from '../config/api';
import React, { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AppLayout } from '../components/AppLayout';
import {
  XIcon,
  SparklesIcon,
  FactoryIcon,
  RefreshCwIcon,
  Maximize2Icon,
  BarChartIcon,
  LineChartIcon,
  PieChartIcon,
  PackageIcon,
  Trash2Icon,
  LayersIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  ActivityIcon,
  WalletIcon,
  HeartPulseIcon,
  CircleDotIcon,
  InfoIcon,
  DollarSignIcon,
  TrendingDownIcon,
  ArrowUpRightIcon,
  CompassIcon,
  UploadCloudIcon,
  SlidersIcon,
  BrainIcon,
  ArrowRightIcon,
  DatabaseIcon,
  FolderOpenIcon,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import ReactMarkdown from 'react-markdown';
import { useAuth } from '../contexts/AuthContext';
import type { ComputedKpi } from '../types/modules';
import { ModuleKpiMini } from '../components/modules/ModuleKpiMini';
import {
  LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip, Legend, ResponsiveContainer, ComposedChart, PieChart, Pie, Cell, Area,
} from 'recharts';

// Sub-components
import {
  DashboardHeader,
  DashboardHealthBanner,
  DashboardKPIGrid,
  DashboardCharts,
  DashboardProductsTable,
  CustomEvolutionTooltip,
  CustomDistributionTooltip,
} from '../components/dashboard';

// Hook
import { useDashboardReport } from '../hooks/useDashboardReport';

/* ── Helpers ─────────────────────────────────────────────────── */
const _titleCase = (s: string) =>
  s.replace(/[_-]/g, ' ').split(' ').filter(Boolean)
   .map((w: string) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
   .join(' ');

const MESES = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];

/* ═══════════════════════════════════════════════════════════════ */
export function DashboardPage() {
  const navigate    = useNavigate();
  const [searchParams]  = useSearchParams();
  const searchQuery     = searchParams.get('q')?.toLowerCase() || '';
  const { apiFetch, activeTenant, user } = useAuth();
  const isOperario = (user?.role || '').toLowerCase() === 'operario' || (user?.role || '').toLowerCase() === 'viewer';

  /* ── Date state (compartido y persistente) ── */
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

  /* ── Data state ── */
  const [loading,        setLoading]       = useState(true);
  const [data,           setData]          = useState<any>(null);
  const [kpiExtData,     setKpiExtData]    = useState<any>(null);
  const [diagnosticLine, setDiagnosticLine]= useState<string | null>(null);
  const [dynamicModules, setDynamicModules]= useState<any[]>([]);
  const [dynamicKpis,    setDynamicKpis]   = useState<ComputedKpi[]>([]);

  /* ── UI state ── */
  const [collapsedKpiCats,  setCollapsedKpiCats]  = useState<Record<string,boolean>>({});
  const [dismissedKpiCats,  setDismissedKpiCats]  = useState<Record<string,boolean>>(() => {
    try { return JSON.parse(localStorage.getItem('bizlens_dismissed_kpi_cats') || '{}'); } catch { return {}; }
  });
  const [modulesCollapsed,  setModulesCollapsed]  = useState(false);
  const [collapsedDynMods,  setCollapsedDynMods]  = useState<Record<string,boolean>>({});
  const [activeModal,       setActiveModal]        = useState<string | null>(null);
  const [evolutionChart,    setEvolutionChart]     = useState<'line'|'bar'>('line');
  const [distributionChart, setDistributionChart]  = useState<'pie'|'bar'>('pie');
  const [expandedChart,     setExpandedChart]      = useState<'evolution'|'distribution'|null>(null);
  const [aiReportModalOpen, setAiReportModalOpen]  = useState(false);
  const [aiReportContent,   setAiReportContent]    = useState('');
  const [aiGenerating,      setAiGenerating]       = useState(false);
  const [isGeneratingPDF,   setIsGeneratingPDF]    = useState(false);
  const [isAllProductsModalOpen, setIsAllProductsModalOpen] = useState(false);
  const [moduleToDelete,    setModuleToDelete]     = useState<{origen:string;nombre:string}|null>(null);

  /* ── Dismiss KPI cat ── */
  const dismissKpiCat = (cat: string) => {
    setDismissedKpiCats(prev => {
      const n = { ...prev, [cat]: true };
      localStorage.setItem('bizlens_dismissed_kpi_cats', JSON.stringify(n));
      return n;
    });
  };

  /* ── Formatters ── */
  const formatCurrency = (val: number) =>
    new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 }).format(val);
  const formatNumber = (val: number) =>
    new Intl.NumberFormat('es-AR').format(val);

  /* ── Computed ── */
  const ingresos  = data?.kpis?.ingresos  || 0;
  const costos    = data?.kpis?.costos    || 0;
  const produccion= data?.kpis?.produccion|| 0;
  const mermas    = data?.kpis?.mermas    || 0;
  const oee       = data?.kpis?.oee       || 0;
  const oeeTipo   = data?.kpis?.oee_tipo  || 'calidad';
  const oeeLabel  = data?.kpis?.oee_label || 'Tasa de Calidad';
  const oeeSub    = data?.kpis?.oee_sub   || 'Componente del OEE (Piezas conformes)';
  const prodTotal = produccion + mermas;
  const calidad   = data?.kpis?.calidad   ?? (prodTotal > 0 ? (produccion / prodTotal) * 100 : 0);
  const disponibilidad = data?.kpis?.disponibilidad ?? null;
  const rendimiento    = data?.kpis?.rendimiento ?? null;
  const alertas   = data?.kpis?.alertas_activas || 0;
  const ganancia  = ingresos - costos;
  const margenPct = ingresos > 0 ? (ganancia / ingresos) * 100 : 0;
  const mermaPct  = prodTotal > 0 ? (mermas / prodTotal) * 100 : 0;
  const costoUnit = produccion > 0 ? costos / produccion : 0;
  const ingresoUnit = produccion > 0 ? ingresos / produccion : 0;
  const isEmptyData = !loading && ingresos === 0 && costos === 0 && produccion === 0 && mermas === 0 && (!data?.top_productos || data.top_productos.length === 0) && dynamicModules.length === 0;

  /* ── Report hook ── */
  const reportData = data ? { ...data, mes, anio, kpis: data.kpis } : null;
  const { generatePDF, getCacheKey } = useDashboardReport(reportData);

  /* ── Chat bridge ── */
  const requestAIAnalysis = (productName: string) => {
    window.dispatchEvent(new CustomEvent('open-chat', {
      detail: { message: `Analizame este producto: ${productName}. Dame tu opinión basándote en los datos que tengas sobre su rendimiento y rentabilidad.` },
    }));
  };

  /* ── AI cache sync ── */
  useEffect(() => {
    const key = getCacheKey();
    if (key) {
      const cached = localStorage.getItem(key);
      if (cached) { setAiReportContent(cached); return; }
    }
    setAiReportContent('');
  }, [mes, anio, data]);

  /* ── AI report generator ── */
  const generateAIReport = async () => {
    setAiReportModalOpen(true);
    if (aiReportContent) return;
    setAiGenerating(true);
    try {
      const res = await apiFetch(`${API_URL}/api/reports/generate-ai-content`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      if (res.ok) {
        const json = await res.json();
        const content = json.content || json.response || 'Sin contenido generado.';
        setAiReportContent(content);
        const key = getCacheKey();
        if (key) localStorage.setItem(key, content);
      } else {
        setAiReportContent('Error al generar el reporte.');
      }
    } catch {
      setAiReportContent('Error de conexión al generar el reporte.');
    } finally {
      setAiGenerating(false);
    }
  };

  /* ── PDF handler ── */
  const handleDownloadPDF = async () => {
    setIsGeneratingPDF(true);
    try {
      const finalContent = await generatePDF(apiFetch, aiReportContent);
      if (finalContent && finalContent !== aiReportContent) setAiReportContent(finalContent);
    } finally {
      setIsGeneratingPDF(false);
    }
  };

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
            // Si el usuario aún no eligió fecha o tenía el default 3/2025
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

  /* ── Data fetches ── */
  useEffect(() => {
    const fetch = async () => {
      setLoading(true);
      try {
        const res = await apiFetch(`${API_URL}/api/dashboard/stats?mes=${mes}&anio=${anio}`);
        if (res.ok) setData(await res.json());
      } catch { /* silent */ } finally { setLoading(false); }
    };
    fetch();
  }, [mes, anio, activeTenant?.id]);

  useEffect(() => {
    const fetch = async () => {
      try {
        const res = await apiFetch(`${API_URL}/api/kpis?mes=${mes}&anio=${anio}`);
        if (res.ok) setKpiExtData(await res.json());
      } catch { /* silent */ }
    };
    fetch();
  }, [mes, anio, activeTenant?.id]);

  useEffect(() => {
    const fetch = async () => {
      try {
        const res = await apiFetch(`${API_URL}/api/intelligence?mes=${mes}&anio=${anio}`);
        if (res.ok) {
          const json = await res.json();
          if (json?.diagnostico) {
            setDiagnosticLine(json.diagnostico.split(/[.!?]/)[0]?.trim() || null);
          }
        }
      } catch { /* silent */ }
    };
    fetch();
  }, [mes, anio, activeTenant?.id]);

  useEffect(() => {
    apiFetch(`${API_URL}/api/dynamic/all-modules-context`)
      .then(r => r.ok ? r.json() : [])
      .then(d => setDynamicModules(Array.isArray(d) ? d : []))
      .catch(() => {});
  }, [(activeTenant as any)?.id]);

  useEffect(() => {
    apiFetch(`${API_URL}/api/dynamic/kpis`)
      .then(r => r.ok ? r.json() : [])
      .then((d: ComputedKpi[]) => setDynamicKpis(Array.isArray(d) ? d : []))
      .catch(() => {});
  }, [(activeTenant as any)?.id]);

  const getModuleKpis = React.useCallback(
    (origen: string): ComputedKpi[] => dynamicKpis.filter(k => k.origen === origen),
    [dynamicKpis]
  );

  /* ── Scroll to search result ── */
  useEffect(() => {
    if (searchQuery && data?.tableData) {
      setTimeout(() => {
        document.getElementById('product-search-results')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 300);
    }
  }, [searchQuery, data]);

  /* ── KPI category icons / labels ── */
  /* ── KPI category themes & formatters ── */
  const catTheme: Record<string, { label: string; icon: React.FC<any>; color: string; bgSoft: string }> = {
    produccion: {
      label: 'Producción & Rendimiento',
      icon: FactoryIcon,
      color: '#3b82f6',
      bgSoft: 'bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400'
    },
    finanzas: {
      label: 'Finanzas & Rentabilidad',
      icon: WalletIcon,
      color: '#10b981',
      bgSoft: 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400'
    },
    rrhh: {
      label: 'Recursos Humanos & Nómina',
      icon: HeartPulseIcon,
      color: '#8b5cf6',
      bgSoft: 'bg-purple-50 dark:bg-purple-950/50 text-purple-600 dark:text-purple-400'
    },
    energia: {
      label: 'Energía & Sustentabilidad',
      icon: ActivityIcon,
      color: '#f59e0b',
      bgSoft: 'bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400'
    },
    inventario: {
      label: 'Inventario & Stock',
      icon: PackageIcon,
      color: '#06b6d4',
      bgSoft: 'bg-cyan-50 dark:bg-cyan-950/50 text-cyan-600 dark:text-cyan-400'
    },
    mantenimiento: {
      label: 'Mantenimiento & Maquinaria',
      icon: CircleDotIcon,
      color: '#ec4899',
      bgSoft: 'bg-pink-50 dark:bg-pink-950/50 text-pink-600 dark:text-pink-400'
    },
  };

  const formatKpiValue = (valor: any, unidad: string) => {
    if (valor == null || valor === '') return '—';
    const num = typeof valor === 'number' ? valor : parseFloat(valor);
    if (isNaN(num)) return `${valor} ${unidad || ''}`.trim();

    const u = (unidad || '').trim().toLowerCase();

    if (u === '$' || u === 'ars' || u === 'usd') {
      return new Intl.NumberFormat('es-AR', {
        style: 'currency',
        currency: 'ARS',
        maximumFractionDigits: num % 1 === 0 ? 0 : 2
      }).format(num);
    }

    if (u.includes('$/') || u.includes('$/u') || u.includes('$/unidad')) {
      return `$${num.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} / u.`;
    }

    if (u === '%') {
      return `${num.toLocaleString('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 2 })}%`;
    }

    if (u.includes('unidad') || u.includes('pieza') || u === 'u' || u === 'u.') {
      return `${num.toLocaleString('es-AR')} u.`;
    }

    if (u.includes('hora') || u === 'hs' || u === 'h') {
      return `${num.toLocaleString('es-AR', { maximumFractionDigits: 1 })} hs`;
    }

    return `${num.toLocaleString('es-AR', { maximumFractionDigits: 2 })} ${unidad || ''}`.trim();
  };

  /* ════════════════════════ RENDER ════════════════════════════ */
  return (
    <AppLayout breadcrumb="Inicio / Dashboard General" showChat={true}>
      <style>{`
        @media print {
          body * { visibility: hidden; }
          .print-dashboard, .print-dashboard * { visibility: visible; }
          .print-dashboard { position: absolute; left: 0; top: 0; width: 100%; }
          .no-print { display: none !important; }
        }
      `}</style>

      <div id="print-dashboard" className="page-container print-dashboard">

        {/* ── Header ── */}
        <DashboardHeader
          mes={mes}
          anio={anio}
          onMesChange={setMes}
          onAnioChange={setAnio}
          onDownloadPDF={handleDownloadPDF}
          onGenerateAI={generateAIReport}
          isGeneratingPDF={isGeneratingPDF}
          aiGenerating={aiGenerating}
          diagnosticLine={isEmptyData ? 'Panel en espera de datos. Cargue su primer Excel para generar diagnósticos automáticos' : diagnosticLine}
          onViewAnalysis={() => navigate(isEmptyData ? (isOperario ? '/archivos' : '/ingesta') : (isOperario ? '/operaciones' : '/inteligencia'))}
          isOperario={isOperario}
        />

        {loading ? (
          /* ── Loading skeletons ── */
          <>
            <DashboardKPIGrid
              mes={mes} anio={anio}
              ingresos={0} costos={0} ganancia={0} margenPct={0}
              oee={0} produccion={0} mermas={0} mermaPct={0}
              loading={true}
              isOperario={isOperario}
              onCardClick={() => {}}
              formatCurrency={formatCurrency}
              formatNumber={formatNumber}
            />
            <DashboardCharts
              data={null} mes={mes} loading={true}
              isOperario={isOperario}
              evolutionChart={evolutionChart} setEvolutionChart={setEvolutionChart}
              distributionChart={distributionChart} setDistributionChart={setDistributionChart}
              onExpandEvolution={() => {}} onExpandDistribution={() => {}}
            />
          </>
        ) : (
          <>
            {/* ── Pending Audit Records Alert Banner (Solo Gerencia) ── */}
            {data?.staging_pendientes_total > 0 && !isOperario && (
              <motion.div
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                className="bg-gradient-to-r from-amber-500/10 via-amber-500/5 to-transparent border border-amber-300 dark:border-amber-500/30 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-sm"
              >
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-amber-100 dark:bg-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                    <SparklesIcon className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-xs font-bold text-amber-900 dark:text-amber-200">
                      ¡Tienes {data.staging_pendientes_total} registros extraídos pendientes de aprobación!
                    </p>
                    <p className="text-[11px] text-amber-700 dark:text-amber-300/80">
                      Tus archivos fueron procesados con éxito. Para que los datos impacten en todos los gráficos y KPIs, aprueba el lote en el módulo de Auditoría.
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => navigate('/validacion')}
                  className="px-3.5 py-1.5 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-xs font-bold transition-all shadow-sm shadow-amber-500/20 whitespace-nowrap self-end sm:self-auto flex items-center gap-1.5"
                >
                  <span>Revisar y Aprobar</span>
                  <ArrowRightIcon className="w-3.5 h-3.5" />
                </button>
              </motion.div>
            )}

            {/* ── Empty State / Onboarding Guide vs Health Banner ── */}
            {isEmptyData ? (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35, delay: 0.1 }}
                className="bg-white dark:bg-slate-900 border border-indigo-200/80 dark:border-indigo-500/30 rounded-3xl p-6 shadow-sm overflow-hidden"
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-slate-100 dark:border-slate-800">
                  <div className="flex items-center gap-3.5">
                    <div className="w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-500/10 border border-indigo-200 dark:border-indigo-500/20 flex items-center justify-center text-primary shrink-0">
                      <CompassIcon className="w-6 h-6" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h2 className="text-base font-bold text-textMain">Bienvenido a BizLens AI</h2>
                        <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300">
                          {isOperario ? 'Guía Operativa de Planta' : 'Guía de Primeros Pasos'}
                        </span>
                      </div>
                      <p className="text-xs text-textMuted mt-0.5">
                        {isOperario 
                          ? 'Aún no se registran datos operativos en este período. Siga estos pasos para iniciar:'
                          : 'Aún no se han cargado datos para este período. Siga estos 3 pasos para activar sus tableros analíticos en vivo:'}
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => navigate(isOperario ? '/archivos' : '/ingesta')}
                    className="px-4 py-2.5 rounded-xl text-xs font-bold bg-primary text-white hover:bg-primary/90 transition-all shadow-sm shadow-primary/20 flex items-center gap-2 shrink-0 self-start md:self-auto"
                  >
                    <UploadCloudIcon className="w-4 h-4" />
                    <span>{isOperario ? 'Subir Planilla en Bandeja' : 'Subir mi primer Excel'}</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 pt-5">
                  {/* Paso 1 */}
                  <div className="bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700/60 rounded-2xl p-4 flex flex-col justify-between space-y-3">
                    <div className="space-y-2">
                      <div className="flex items-center gap-2">
                        <span className="w-6 h-6 rounded-full bg-indigo-600 text-white font-bold flex items-center justify-center text-xs">1</span>
                        <h3 className="font-bold text-xs text-textMain">{isOperario ? 'Cargar Novedades' : 'Cargar Archivos'}</h3>
                      </div>
                      <p className="text-[11px] text-textMuted leading-relaxed">
                        {isOperario 
                          ? 'Suba planillas diarias, partes de turno y novedades operativas para revisión de la Gerencia.'
                          : 'Suba sus archivos de Producción, Finanzas, Ventas o RRHH. La IA extraerá y limpiará las tablas automáticamente.'}
                      </p>
                    </div>
                    <button
                      onClick={() => navigate(isOperario ? '/archivos' : '/ingesta')}
                      className="text-xs font-semibold text-primary hover:underline flex items-center gap-1 mt-2 self-start"
                    >
                      <span>{isOperario ? 'Ir a Bandeja de Archivos' : 'Ir a Ingesta de Datos'}</span>
                      <ArrowRightIcon className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Paso 2 */}
                  <div className="bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700/60 rounded-2xl p-4 flex flex-col justify-between space-y-3">
                    <div className="space-y-2">
                      <div className="flex items-center gap-2">
                        <span className="w-6 h-6 rounded-full bg-violet-600 text-white font-bold flex items-center justify-center text-xs">2</span>
                        <h3 className="font-bold text-xs text-textMain">{isOperario ? 'Métricas de Planta' : 'Calibrar Metas'}</h3>
                      </div>
                      <p className="text-[11px] text-textMuted leading-relaxed">
                        {isOperario
                          ? 'Supervise en tiempo real el OEE, las piezas conformes y el control de mermas.'
                          : 'Fije los límites de merma, metas de margen u OEE y conecte las columnas con el botón "Auto-Vincular con IA".'}
                      </p>
                    </div>
                    <button
                      onClick={() => navigate(isOperario ? '/operaciones' : '/parametros')}
                      className="text-xs font-semibold text-primary hover:underline flex items-center gap-1 mt-2 self-start"
                    >
                      <span>{isOperario ? 'Ver Piso de Planta' : 'Configurar Parámetros'}</span>
                      <ArrowRightIcon className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Paso 3 */}
                  <div className="bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700/60 rounded-2xl p-4 flex flex-col justify-between space-y-3">
                    <div className="space-y-2">
                      <div className="flex items-center gap-2">
                        <span className="w-6 h-6 rounded-full bg-emerald-600 text-white font-bold flex items-center justify-center text-xs">3</span>
                        <h3 className="font-bold text-xs text-textMain">{isOperario ? 'Disponibilidad de Líneas' : 'Auditar y Consultar'}</h3>
                      </div>
                      <p className="text-[11px] text-textMuted leading-relaxed">
                        {isOperario
                          ? 'Monitoree el estado de máquinas y puestos de trabajo para evitar paradas no programadas.'
                          : 'Visualice los tableros analíticos en vivo y consulte al Asistente Flotante para diagnósticos estratégicos.'}
                      </p>
                    </div>
                    <button
                      onClick={() => {
                        if (isOperario) {
                          navigate('/operaciones');
                        } else {
                          window.dispatchEvent(new CustomEvent('open-chat', {
                            detail: { message: '¿Cómo puedo empezar a utilizar BizLens AI con los datos de mi empresa?' }
                          }));
                        }
                      }}
                      className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1 mt-2 self-start"
                    >
                      <span>{isOperario ? 'Ir a Operaciones' : 'Abrir Asistente IA'}</span>
                      <ArrowRightIcon className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </motion.div>
            ) : (
              <DashboardHealthBanner
                mes={mes} anio={anio}
                alertas={alertas} oee={oee}
                oeeTipo={oeeTipo} oeeLabel={oeeLabel}
                margenPct={margenPct} mermaPct={mermaPct}
                produccion={produccion}
                isOperario={isOperario}
                onViewAlerts={() => navigate(isOperario ? '/operaciones' : '/alertas')}
              />
            )}

            {/* ── KPI Grid ── */}
            <DashboardKPIGrid
              mes={mes} anio={anio}
              ingresos={ingresos} costos={costos} ganancia={ganancia} margenPct={margenPct}
              oee={oee} oeeTipo={oeeTipo} oeeLabel={oeeLabel} oeeSub={oeeSub}
              produccion={produccion} mermas={mermas} mermaPct={mermaPct}
              loading={false}
              isOperario={isOperario}
              onCardClick={setActiveModal}
              formatCurrency={formatCurrency}
              formatNumber={formatNumber}
            />

            {/* ── Dynamic Modules (Solo Gerencia / Analistas) ── */}
            {!isOperario && dynamicModules.length > 0 && (
              <div className="no-print">
                <div
                  className="flex items-center gap-2 mb-4 cursor-pointer select-none group"
                  onClick={() => setModulesCollapsed(c => !c)}
                >
                  <LayersIcon className="w-4 h-4 text-indigo-500" />
                  <h3 className="text-sm font-bold text-[var(--color-text-main)]">Módulos Empresariales</h3>
                  <span className="text-[10px] bg-indigo-100 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 px-2 py-0.5 rounded-full font-bold ml-1">
                    {dynamicModules.length} activo{dynamicModules.length > 1 ? 's' : ''}
                  </span>
                  <ChevronDownIcon className={`w-3.5 h-3.5 text-[var(--dm-text-2)] ml-1 transition-transform duration-200 ${modulesCollapsed ? '-rotate-90' : ''}`} />
                  <button
                    onClick={e => { e.stopPropagation(); navigate('/departamentos'); }}
                    className="ml-auto text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                  >
                    Ver todos →
                  </button>
                </div>
                {!modulesCollapsed && (
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 items-start">
                    {dynamicModules.map((mod: any) => (
                      <ModuleKpiMini
                        key={mod.origen}
                        mod={mod}
                        realKpis={getModuleKpis(mod.origen)}
                        onClick={() => navigate(`/departamentos?origen=${encodeURIComponent(mod.origen)}`)}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* ── Extended KPIs ── */}
            {kpiExtData?.kpis && (() => {
              const grouped: Record<string, Array<[string, any]>> = {};
              Object.entries(kpiExtData.kpis as Record<string, any>).forEach(([key, kpi]) => {
                if (!kpi.disponible) return;
                if (dismissedKpiCats[kpi.categoria]) return;
                // Si es operario, solo mostrar categorías operativas y de planta
                if (isOperario && !['produccion', 'operaciones', 'mantenimiento', 'calidad'].includes((kpi.categoria || '').toLowerCase())) {
                  return;
                }
                if (!grouped[kpi.categoria]) grouped[kpi.categoria] = [];
                grouped[kpi.categoria].push([key, kpi]);
              });
              if (Object.keys(grouped).length === 0) return null;
              return (
                <div className="no-print">
                  <div className="flex items-center gap-2 mb-4">
                    <SparklesIcon className="w-5 h-5 text-violet-500" />
                    <h2 className="text-lg font-bold text-[var(--color-text-main)]">
                      {isOperario ? 'Indicadores de Planta Adicionales' : 'Indicadores Extendidos'}
                    </h2>
                    <span className="text-xs text-[var(--dm-text-2)] ml-auto bg-[var(--dm-bg-2)] px-2 py-0.5 rounded-full">
                      {MESES[mes - 1]} {anio}
                    </span>
                  </div>

                  {!isOperario && kpiExtData?.guia_datos?.length > 0 && (
                    <div className="mb-4 flex items-center gap-3 bg-gradient-to-r from-violet-50 to-indigo-50 dark:from-violet-950/30 dark:to-indigo-950/30 border border-violet-200 dark:border-violet-800/40 rounded-xl px-4 py-3">
                      <ArrowUpRightIcon className="w-4 h-4 text-violet-500 shrink-0" />
                      <p className="text-sm text-violet-700 dark:text-violet-300 flex-1">
                        Hay <strong>{kpiExtData.guia_datos.length}</strong> tipo{kpiExtData.guia_datos.length > 1 ? 's' : ''} de datos adicionales disponibles
                      </p>
                      <button onClick={() => navigate('/inteligencia')} className="text-xs font-semibold text-violet-600 dark:text-violet-400 hover:underline whitespace-nowrap">
                        Ver guía →
                      </button>
                    </div>
                  )}

                  <div className="flex flex-col gap-4">
                    {Object.entries(grouped).map(([cat, kpis]) => {
                      const theme = catTheme[cat] || {
                        label: _titleCase(cat),
                        icon: ChevronRightIcon,
                        color: '#6366f1',
                        bgSoft: 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400'
                      };
                      const Icon = theme.icon;
                      const isCollapsed = collapsedKpiCats[cat] ?? false;

                      return (
                        <div
                          key={cat}
                          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm hover:shadow-md transition-all duration-200"
                          style={{ borderTop: `3px solid ${theme.color}` }}
                        >
                          {/* Header Bar */}
                          <div
                            onClick={() => setCollapsedKpiCats(prev => ({ ...prev, [cat]: !prev[cat] }))}
                            className={`flex items-center justify-between px-4 py-3 cursor-pointer select-none transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/50 ${
                              isCollapsed ? 'border-b-0 py-2.5' : 'border-b border-slate-100 dark:border-slate-800'
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className={`w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0 ${theme.bgSoft}`}>
                                <Icon className="w-4 h-4" />
                              </div>
                              <div className="min-w-0">
                                <h4 className="text-sm font-black text-slate-900 dark:text-white truncate">
                                  {theme.label}
                                </h4>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                                {kpis.length} indicador{kpis.length > 1 ? 'es' : ''}
                              </span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setCollapsedKpiCats(prev => ({ ...prev, [cat]: !prev[cat] }));
                                }}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-all"
                                title={isCollapsed ? 'Expandir' : 'Colapsar'}
                              >
                                <ChevronDownIcon className={`w-4 h-4 transition-transform duration-200 ${isCollapsed ? '-rotate-90 text-primary font-bold' : ''}`} />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  dismissKpiCat(cat);
                                }}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-all"
                                title="Ocultar categoría"
                              >
                                <XIcon className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {/* Cards Grid */}
                          {!isCollapsed && (
                            <div className="p-4 bg-slate-50/40 dark:bg-slate-950/20">
                              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 items-stretch">
                                {kpis.map(([key, kpi]: [string, any]) => (
                                  <div
                                    key={key}
                                    className="group relative bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 transition-all duration-200 shadow-sm hover:shadow-md hover:border-primary/40 flex flex-col justify-between"
                                  >
                                    <div>
                                      <div className="flex items-start justify-between gap-2 mb-2">
                                        <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider leading-snug">
                                          {kpi.nombre}
                                        </span>
                                        <span className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                                          kpi.estado === 'bueno'
                                            ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400 ring-1 ring-emerald-500/20' :
                                          kpi.estado === 'advertencia'
                                            ? 'bg-amber-50 text-amber-600 dark:bg-amber-950/50 dark:text-amber-400 ring-1 ring-amber-500/20' :
                                          kpi.estado === 'critico'
                                            ? 'bg-rose-50 text-rose-600 dark:bg-rose-950/50 dark:text-rose-400 ring-1 ring-rose-500/20' :
                                            'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                                        }`}>
                                          {kpi.estado === 'bueno' ? '✓ Óptimo' : kpi.estado === 'advertencia' ? '⚠ Alerta' : kpi.estado === 'critico' ? '✕ Crítico' : '—'}
                                        </span>
                                      </div>

                                      <p className="text-2xl font-black text-slate-900 dark:text-white tabular-nums tracking-tight mb-2">
                                        {formatKpiValue(kpi.valor, kpi.unidad)}
                                      </p>
                                    </div>

                                    {kpi.descripcion && (
                                      <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug line-clamp-2 border-t border-slate-100 dark:border-slate-800/80 pt-2 mt-auto">
                                        {kpi.descripcion}
                                      </p>
                                    )}
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}

                    {/* Dynamic module extended sections (Solo Gerencia) */}
                    {!isOperario && dynamicModules.map((mod: any) => {
                      const realKpis = getModuleKpis(mod.origen).slice(0, 6);
                      const topKpis  = realKpis.length > 0 ? realKpis : (mod.kpis || []).slice(0, 6);
                      if (topKpis.length === 0 && !mod.conclusion_ai) return null;
                      const isDynCollapsed = collapsedDynMods[mod.origen] ?? false;

                      return (
                        <div
                          key={mod.origen}
                          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm hover:shadow-md transition-all duration-200"
                          style={{ borderTop: '3px solid #6366f1' }}
                        >
                          <div
                            onClick={() => setCollapsedDynMods(prev => ({ ...prev, [mod.origen]: !prev[mod.origen] }))}
                            className={`flex items-center justify-between px-4 py-3 cursor-pointer select-none transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/50 ${
                              isDynCollapsed ? 'border-b-0 py-2.5' : 'border-b border-slate-100 dark:border-slate-800'
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400">
                                <LayersIcon className="w-4 h-4" />
                              </div>
                              <div className="min-w-0">
                                <h4 className="text-sm font-black text-slate-900 dark:text-white truncate">
                                  {_titleCase(mod.nombre || mod.origen)}
                                </h4>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                                {(mod.registros || 0).toLocaleString()} reg.
                              </span>
                              <span className="text-[10px] bg-indigo-100 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 px-2 py-0.5 rounded-full font-bold">
                                Dinámico
                              </span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setCollapsedDynMods(prev => ({ ...prev, [mod.origen]: !prev[mod.origen] }));
                                }}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-all"
                                title={isDynCollapsed ? 'Expandir' : 'Colapsar'}
                              >
                                <ChevronDownIcon className={`w-4 h-4 transition-transform duration-200 ${isDynCollapsed ? '-rotate-90 text-primary font-bold' : ''}`} />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setModuleToDelete({ origen: mod.origen, nombre: mod.nombre || mod.origen });
                                }}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-all"
                                title="Eliminar módulo"
                              >
                                <Trash2Icon className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {!isDynCollapsed && (
                            <div className="p-4 bg-slate-50/40 dark:bg-slate-950/20">
                              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 items-stretch">
                                {topKpis.length > 0 ? topKpis.map((kpi: any, i: number) => (
                                  <div
                                    key={i}
                                    className="group relative bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 transition-all duration-200 shadow-sm hover:shadow-md hover:border-primary/40 flex flex-col justify-between"
                                  >
                                    <div>
                                      <div className="flex items-start justify-between gap-2 mb-2">
                                        <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider leading-snug">
                                          {_titleCase(kpi.nombre || kpi.columna || '')}
                                        </span>
                                        <span className="inline-flex items-center text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 bg-indigo-50 text-indigo-600 dark:bg-indigo-950/50 dark:text-indigo-400 ring-1 ring-indigo-500/20">
                                          ↗ Métrica
                                        </span>
                                      </div>

                                      <p className="text-2xl font-black text-slate-900 dark:text-white tabular-nums tracking-tight mb-2">
                                        {formatKpiValue(kpi.valor, kpi.unidad)}
                                      </p>
                                    </div>

                                    {kpi.unidad && (
                                      <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug border-t border-slate-100 dark:border-slate-800/80 pt-2 mt-auto">
                                        Unidad: {kpi.unidad}
                                      </p>
                                    )}
                                  </div>
                                )) : (
                                  <div className="col-span-3 p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl">
                                    <p className="text-xs text-slate-500 dark:text-slate-400 italic">{mod.conclusion_ai}</p>
                                  </div>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}

            {/* ── Charts ── */}
            <DashboardCharts
              data={data}
              mes={mes}
              anio={anio}
              costos={costos}
              loading={false}
              isOperario={isOperario}
              evolutionChart={evolutionChart}
              setEvolutionChart={setEvolutionChart}
              distributionChart={distributionChart}
              setDistributionChart={setDistributionChart}
              onExpandEvolution={() => setExpandedChart('evolution')}
              onExpandDistribution={() => setExpandedChart('distribution')}
            />

            {/* ── Products Table ── */}
            <DashboardProductsTable
              tableData={data?.tableData || []}
              searchQuery={searchQuery}
              loading={false}
              mes={mes}
              anio={anio}
              isOperario={isOperario}
              onRequestAI={requestAIAnalysis}
              onShowAll={() => setIsAllProductsModalOpen(true)}
              formatNumber={formatNumber}
              formatCurrency={formatCurrency}
            />

            {/* ── Quick Access ── */}
            <div className="no-print pt-2">
              <div className="flex items-center gap-2.5 mb-4">
                <div className="w-6 h-6 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                  <SparklesIcon className="w-3.5 h-3.5" />
                </div>
                <h2 className="text-lg font-black tracking-tight text-slate-900 dark:text-white">Accesos Rápidos</h2>
                <span className="text-xs text-slate-400 font-medium ml-auto">Navegación directa</span>
              </div>
              <div className={`grid grid-cols-1 ${isOperario ? 'sm:grid-cols-2' : 'sm:grid-cols-3'} gap-4`}>
                {(isOperario ? [
                  { 
                    path: '/operaciones', 
                    icon: <FactoryIcon className="w-5 h-5" />, 
                    bg: 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 group-hover:bg-indigo-100 dark:group-hover:bg-indigo-900/60', 
                    title: 'Operaciones & OEE', 
                    desc: 'Piso de planta, disponibilidad, mermas y tiempos de ciclo.' 
                  },
                  { 
                    path: '/archivos',     
                    icon: <FolderOpenIcon className="w-5 h-5" />, 
                    bg: 'bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 group-hover:bg-amber-100 dark:group-hover:bg-amber-900/60', 
                    title: 'Bandeja de Archivos', 
                    desc: 'Cargar planillas, borradores y partes de turno para revisión gerencial.' 
                  },
                ] : [
                  { 
                    path: '/operaciones', 
                    icon: <FactoryIcon className="w-5 h-5" />, 
                    bg: 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 group-hover:bg-indigo-100 dark:group-hover:bg-indigo-900/60', 
                    title: 'Operaciones & OEE', 
                    desc: 'Piso de planta, disponibilidad, mermas y tiempos de ciclo.' 
                  },
                  { 
                    path: '/alertas',     
                    icon: <HeartPulseIcon className="w-5 h-5" />, 
                    bg: 'bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 group-hover:bg-blue-100 dark:group-hover:bg-blue-900/60', 
                    title: 'Monitoreo de Alertas', 
                    desc: 'Salud empresarial, desvíos críticos y planes de acción.' 
                  },
                  { 
                    path: null,           
                    icon: <SparklesIcon className="w-5 h-5" />, 
                    bg: 'bg-violet-50 dark:bg-violet-950/60 text-violet-600 dark:text-violet-400 group-hover:bg-violet-100 dark:group-hover:bg-violet-900/60', 
                    title: 'Reporte con IA', 
                    desc: 'Diagnóstico analítico ejecutivo con inteligencia de negocios.', 
                    onClick: generateAIReport 
                  },
                ]).map((item, i) => (
                  <button
                    key={i}
                    onClick={item.onClick ?? (() => item.path && navigate(item.path))}
                    className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-5 text-left transition-all duration-200 hover:shadow-lg hover:border-slate-300 dark:hover:border-slate-700 group flex flex-col justify-between"
                  >
                    <div className="flex items-center gap-3 mb-2.5">
                      <div className={`w-10 h-10 rounded-xl flex items-center justify-center transition-all ${item.bg}`}>
                        {item.icon}
                      </div>
                      <div className="min-w-0 flex-1">
                        <h4 className="font-bold text-sm text-slate-900 dark:text-white group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">
                          {item.title}
                        </h4>
                      </div>
                      <ChevronRightIcon className="w-4 h-4 text-slate-400 group-hover:text-indigo-500 group-hover:translate-x-0.5 transition-all shrink-0" />
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">{item.desc}</p>
                  </button>
                ))}
              </div>
            </div>
          </>
        )}
      </div>

      {/* ════════ MODALS ════════ */}

      {/* KPI Detail Modals */}
      <AnimatePresence>
        {activeModal && (
          <div className="fixed inset-0 z-[var(--z-modal)] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm" onClick={() => setActiveModal(null)}>
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-[var(--color-surface)] rounded-2xl shadow-[var(--shadow-modal)] w-full max-w-lg overflow-hidden border border-[var(--dm-border-1)]"
              onClick={e => e.stopPropagation()}
            >
              <div className={`p-6 border-b border-white/20 flex justify-between items-start ${
                activeModal === 'ingresos'   ? 'bg-gradient-to-br from-emerald-500 to-teal-600' :
                activeModal === 'costos'     ? 'bg-gradient-to-br from-rose-500 to-red-600' :
                activeModal === 'ganancia'   ? 'bg-gradient-to-br from-indigo-500 to-violet-600' :
                activeModal === 'margen'     ? 'bg-gradient-to-br from-blue-500 to-cyan-600' :
                activeModal === 'produccion' ? 'bg-gradient-to-br from-emerald-500 to-teal-600' :
                activeModal === 'mermas'     ? 'bg-gradient-to-br from-rose-500 to-red-600' :
                activeModal === 'calidad'    ? 'bg-gradient-to-br from-indigo-500 to-violet-600' :
                activeModal === 'volumen'    ? 'bg-gradient-to-br from-sky-500 to-blue-600' :
                activeModal === 'estado'     ? 'bg-gradient-to-br from-teal-500 to-emerald-600' :
                'bg-gradient-to-br from-indigo-500 to-blue-600'
              }`}>
                <div>
                  <h3 className="text-xl font-bold text-white mb-1">
                    {activeModal === 'ingresos'   && 'Detalle de Ingresos'}
                    {activeModal === 'costos'     && 'Detalle de Costos Operativos'}
                    {activeModal === 'ganancia'   && 'Ganancia Bruta'}
                    {activeModal === 'margen'     && 'Margen de Rentabilidad'}
                    {activeModal === 'oee'        && 'Eficiencia General OEE'}
                    {activeModal === 'produccion' && 'Piezas Conformes (Producción OK)'}
                    {activeModal === 'mermas'     && 'Mermas y Scrap de Planta'}
                    {activeModal === 'calidad'    && 'Conformidad de Calidad'}
                    {activeModal === 'volumen'    && 'Total Materia Procesada'}
                    {activeModal === 'estado'     && 'Disponibilidad de Líneas'}
                  </h3>
                  <p className="text-white/80 text-sm font-medium">{MESES[mes-1]} {anio}</p>
                </div>
                <button onClick={() => setActiveModal(null)} className="text-white/60 hover:text-white transition-colors bg-white/10 hover:bg-white/20 rounded-full p-1.5">
                  <XIcon className="w-5 h-5" />
                </button>
              </div>

              <div className="p-6 bg-[var(--dm-bg-2)] max-h-[65vh] overflow-y-auto space-y-5">
                {activeModal === 'ingresos' && (
                  <>
                    <p className="text-[var(--dm-text-2)] text-sm leading-relaxed">Los <strong>ingresos totales</strong> representan la suma de todas las ventas brutas registradas durante el período.</p>
                    <div className="bg-[var(--color-surface)] p-5 rounded-xl border border-emerald-100 shadow-sm">
                      <span className="text-emerald-600 text-xs font-bold uppercase tracking-wider mb-2 block">Monto Total Facturado</span>
                      <div className="flex items-center gap-3">
                        <DollarSignIcon className="w-8 h-8 text-emerald-500" />
                        <span className="font-bold text-3xl text-[var(--color-text-main)] tracking-tight">{formatCurrency(ingresos)}</span>
                      </div>
                    </div>
                    {produccion > 0 && (
                      <div className="grid grid-cols-2 gap-3">
                        <div className="bg-emerald-50 rounded-lg p-3 text-center">
                          <p className="text-xs text-emerald-600 font-medium">Ingreso por unidad</p>
                          <p className="text-lg font-bold text-emerald-700">{formatCurrency(ingresoUnit)}</p>
                        </div>
                        <div className="bg-[var(--dm-bg-2)] rounded-lg p-3 text-center">
                          <p className="text-xs text-[var(--dm-text-2)] font-medium">Unidades vendidas</p>
                          <p className="text-lg font-bold text-[var(--color-text-main)]">{formatNumber(produccion)}</p>
                        </div>
                      </div>
                    )}
                    <div className="bg-emerald-50 border border-emerald-100 rounded-lg p-3 flex items-start gap-2">
                      <InfoIcon className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
                      <p className="text-xs text-emerald-700 leading-relaxed"><strong>¿Cómo se calcula?</strong> Suma de todas las transacciones de venta del mes y año seleccionado.</p>
                    </div>
                  </>
                )}

                {activeModal === 'costos' && (
                  <>
                    <p className="text-[var(--dm-text-2)] text-sm leading-relaxed">Los <strong>costos operativos</strong> incluyen materia prima, mano de obra, energía y mantenimiento.</p>
                    <div className="bg-[var(--color-surface)] p-5 rounded-xl border border-rose-100 shadow-sm">
                      <span className="text-rose-600 text-xs font-bold uppercase tracking-wider mb-2 block">Total Costos del Período</span>
                      <div className="flex items-center gap-3">
                        <TrendingDownIcon className="w-8 h-8 text-rose-500" />
                        <span className="font-bold text-3xl text-[var(--color-text-main)] tracking-tight">{formatCurrency(costos)}</span>
                      </div>
                    </div>
                    {produccion > 0 && (
                      <div className="bg-[var(--color-surface)] p-4 rounded-xl border border-[var(--dm-border-1)]">
                        <p className="text-xs text-[var(--dm-text-2)] font-semibold uppercase tracking-wider mb-3">Análisis de Costos</p>
                        <div className="flex justify-between text-sm mb-1">
                          <span className="text-[var(--dm-text-2)]">Costo por unidad producida</span>
                          <span className="font-bold text-rose-600">{formatCurrency(costoUnit)}</span>
                        </div>
                        <div className="w-full bg-[var(--dm-bg-3)] rounded-full h-2">
                          <div className="bg-rose-500 h-2 rounded-full" style={{ width: `${ingresoUnit > 0 ? Math.min((costoUnit / ingresoUnit) * 100, 100) : 0}%` }} />
                        </div>
                      </div>
                    )}
                  </>
                )}

                {activeModal === 'ganancia' && (
                  <>
                    <p className="text-[var(--dm-text-2)] text-sm leading-relaxed">La <strong>ganancia bruta</strong> es la diferencia entre ingresos y costos operativos.</p>
                    <div className="bg-[var(--color-surface)] p-5 rounded-xl border border-indigo-100 shadow-sm space-y-2">
                      <div className="bg-emerald-50 rounded-lg p-3 flex justify-between items-center"><span className="text-sm text-emerald-700 font-medium">Ingresos Totales</span><span className="font-bold text-emerald-700">{formatCurrency(ingresos)}</span></div>
                      <div className="bg-red-50 rounded-lg p-3 flex justify-between items-center"><span className="text-sm text-red-700 font-medium">Costos Operativos</span><span className="font-bold text-red-700">− {formatCurrency(costos)}</span></div>
                      <div className={`${ganancia >= 0 ? 'bg-indigo-50' : 'bg-red-50'} rounded-lg p-3 flex justify-between items-center`}>
                        <span className={`text-sm font-bold ${ganancia >= 0 ? 'text-indigo-700' : 'text-red-700'}`}>Ganancia Bruta</span>
                        <span className={`font-bold text-xl ${ganancia >= 0 ? 'text-indigo-700' : 'text-red-700'}`}>{formatCurrency(ganancia)}</span>
                      </div>
                    </div>
                  </>
                )}

                {activeModal === 'margen' && (
                  <>
                    <p className="text-[var(--dm-text-2)] text-sm leading-relaxed">El <strong>margen de rentabilidad</strong> mide qué porcentaje de cada peso vendido queda como ganancia.</p>
                    <div className="bg-[var(--color-surface)] p-5 rounded-xl border border-[var(--dm-border-1)] shadow-sm flex flex-col items-center">
                      <div className="relative w-32 h-32 mb-3">
                        <svg className="w-32 h-32 transform -rotate-90" viewBox="0 0 120 120">
                          <circle cx="60" cy="60" r="50" fill="none" stroke="var(--dm-bg-3)" strokeWidth="10" />
                          <circle cx="60" cy="60" r="50" fill="none" stroke={margenPct >= 20 ? '#10B981' : margenPct >= 10 ? '#F59E0B' : '#EF4444'} strokeWidth="10" strokeDasharray={`${(Math.min(Math.max(margenPct, 0), 100) / 100) * 314} 314`} strokeLinecap="round" />
                        </svg>
                        <div className="absolute inset-0 flex items-center justify-center">
                          <span className="text-2xl font-bold text-[var(--color-text-main)]">{margenPct.toFixed(1)}%</span>
                        </div>
                      </div>
                      <span className={`text-xs font-bold px-3 py-1 rounded-full ${margenPct >= 20 ? 'bg-emerald-100 text-emerald-700' : margenPct >= 10 ? 'bg-blue-100 text-blue-700' : 'bg-red-100 text-red-700'}`}>
                        {margenPct >= 20 ? 'Saludable' : margenPct >= 10 ? 'Ajustado' : 'Crítico'}
                      </span>
                    </div>
                  </>
                )}

                {activeModal === 'oee' && (
                  <>
                    <p className="text-[var(--dm-text-2)] text-sm leading-relaxed">
                      El <strong>OEE (Overall Equipment Effectiveness)</strong> es el estándar industrial que sintetiza la productividad multiplicando <strong>Disponibilidad × Rendimiento × Calidad</strong>.
                    </p>
                    
                    <div className="bg-[var(--color-surface)] p-5 rounded-xl border border-[var(--dm-border-1)] shadow-sm flex flex-col items-center gap-3">
                      <div className="relative w-32 h-32">
                        <svg className="w-32 h-32 transform -rotate-90" viewBox="0 0 120 120">
                          <circle cx="60" cy="60" r="50" fill="none" stroke="var(--dm-bg-3)" strokeWidth="10" />
                          <circle cx="60" cy="60" r="50" fill="none" stroke={oee >= 85 ? '#10B981' : oee >= 70 ? '#3B82F6' : '#EF4444'} strokeWidth="10" strokeDasharray={`${(Math.min(oee, 100) / 100) * 314} 314`} strokeLinecap="round" />
                        </svg>
                        <div className="absolute inset-0 flex flex-col items-center justify-center">
                          <span className="text-2xl font-bold text-[var(--color-text-main)]">{oee}%</span>
                          <span className="text-[10px] text-[var(--dm-text-2)] uppercase font-semibold">{oeeTipo === 'completo' ? 'OEE Total' : 'Calidad'}</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className={`text-xs font-bold px-3 py-1 rounded-full ${oeeTipo === 'completo' ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400' : 'bg-blue-100 dark:bg-blue-500/20 text-blue-700 dark:text-blue-400'}`}>
                          {oeeTipo === 'completo' ? '✓ OEE Industrial Completo (D × R × C)' : 'Tasa de Calidad (Pilar del OEE)'}
                        </span>
                      </div>
                    </div>

                    {/* Desglose de los 3 Factores del OEE */}
                    <div className="space-y-2">
                      <p className="text-xs font-semibold text-[var(--dm-text-2)] uppercase tracking-wider">Pilares del OEE Industrial</p>
                      <div className="grid grid-cols-3 gap-2">
                        <div className="p-3 bg-[var(--dm-bg-2)] border border-[var(--dm-border-1)] rounded-xl text-center">
                          <p className="text-[10px] font-semibold text-[var(--dm-text-2)] uppercase">Disponibilidad</p>
                          <p className="text-sm font-bold text-[var(--color-text-main)] mt-1">
                            {disponibilidad !== null ? `${disponibilidad.toFixed(1)}%` : 'No disponible'}
                          </p>
                          <p className="text-[9px] text-[var(--dm-text-2)] mt-0.5">
                            {disponibilidad !== null ? 'H. Operativas / Plan' : 'Requiere Mantenimiento'}
                          </p>
                        </div>
                        <div className="p-3 bg-[var(--dm-bg-2)] border border-[var(--dm-border-1)] rounded-xl text-center">
                          <p className="text-[10px] font-semibold text-[var(--dm-text-2)] uppercase">Rendimiento</p>
                          <p className="text-sm font-bold text-[var(--color-text-main)] mt-1">
                            {rendimiento !== null ? `${rendimiento.toFixed(1)}%` : 'No disponible'}
                          </p>
                          <p className="text-[9px] text-[var(--dm-text-2)] mt-0.5">
                            {rendimiento !== null ? 'Velocidad real / nominal' : 'Requiere velocidad nominal'}
                          </p>
                        </div>
                        <div className="p-3 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-100 dark:border-emerald-500/20 rounded-xl text-center">
                          <p className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 uppercase">Calidad</p>
                          <p className="text-sm font-bold text-emerald-700 dark:text-emerald-300 mt-1">
                            {calidad.toFixed(1)}%
                          </p>
                          <p className="text-[9px] text-emerald-600/80 dark:text-emerald-400/80 mt-0.5">OK / Total fabricado</p>
                        </div>
                      </div>
                    </div>

                    {oeeTipo !== 'completo' && (
                      <div className="bg-slate-100 dark:bg-slate-800/60 border border-[var(--dm-border-1)] rounded-xl p-3 text-xs text-[var(--dm-text-2)] leading-relaxed space-y-1">
                        <p className="font-semibold text-[var(--color-text-main)]">📐 Fundamento Arquitectónico:</p>
                        <p>
                          Actualmente, la fuente de datos cargada proviene del registro de producción, permitiendo calcular la <strong>Tasa de Calidad ({calidad.toFixed(1)}%)</strong> con exactitud matemática.
                        </p>
                        <p>
                          La arquitectura en estrella de BizLens AI está preparada para calcular el <strong>OEE completo ($D \times R \times C$)</strong> cruzando automáticamente las dimensiones de Disponibilidad (Mantenimiento) y Rendimiento (Velocidad nominal) en cuanto se incorporen sus fuentes de datos.
                        </p>
                      </div>
                    )}
                  </>
                )}

                {activeModal === 'produccion' && (
                  <>
                    <p className="text-[var(--dm-text-2)] text-sm leading-relaxed">
                      Resumen de la <strong>actividad productiva</strong>: unidades aprobadas y conformes fabricadas en el período.
                    </p>
                    <div className="bg-[var(--color-surface)] p-5 rounded-xl border border-emerald-100 dark:border-emerald-900/30 shadow-sm">
                      <p className="text-xs text-emerald-600 dark:text-emerald-400 font-bold uppercase tracking-wider mb-2">Piezas Conformes (Aprobadas)</p>
                      <p className="font-black text-3xl text-[var(--color-text-main)]">{formatNumber(produccion)} u.</p>
                      <p className="text-xs text-[var(--dm-text-2)] mt-1 mb-4">Unidades aprobadas listas para entrega o siguiente estación</p>
                      <div className="w-full bg-slate-100 dark:bg-slate-800 rounded-full h-3 overflow-hidden flex">
                        <div className="bg-emerald-500 h-3 transition-all" style={{ width: `${prodTotal > 0 ? (produccion / prodTotal) * 100 : 100}%` }} />
                        <div className="bg-rose-500 h-3 transition-all" style={{ width: `${prodTotal > 0 ? (mermas / prodTotal) * 100 : 0}%` }} />
                      </div>
                      <div className="flex justify-between mt-2">
                        <span className="text-xs text-emerald-600 font-medium">OK: {formatNumber(produccion)} ({prodTotal > 0 ? ((produccion/prodTotal)*100).toFixed(1) : 100}%)</span>
                        <span className="text-xs text-rose-500 font-medium">Mermas: {formatNumber(mermas)} ({mermaPct.toFixed(1)}%)</span>
                      </div>
                    </div>

                    <div className="bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-xl p-3 flex items-start gap-2.5">
                      <InfoIcon className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
                      <p className="text-xs text-emerald-700 dark:text-emerald-300 leading-relaxed">
                        <strong>Definición:</strong> Corresponde a todas las unidades terminadas que pasaron satisfactoriamente los controles de calidad del período.
                      </p>
                    </div>
                  </>
                )}

                {activeModal === 'mermas' && (
                  <>
                    <p className="text-[var(--dm-text-2)] text-sm leading-relaxed">
                      El indicador de <strong>Mermas y Scrap</strong> contabiliza las piezas o materias primas descartadas durante el proceso de producción debido a defectos, roturas o desvíos técnicos.
                    </p>

                    <div className="bg-[var(--color-surface)] p-5 rounded-xl border border-rose-100 dark:border-rose-900/30 shadow-sm space-y-4">
                      <div>
                        <span className="text-rose-600 dark:text-rose-400 text-xs font-bold uppercase tracking-wider mb-1 block">Unidades Descartadas</span>
                        <div className="flex items-center gap-3">
                          <TrendingDownIcon className="w-8 h-8 text-rose-500" />
                          <span className="font-bold text-3xl text-[var(--color-text-main)] tracking-tight">{formatNumber(mermas)} u.</span>
                        </div>
                      </div>

                      <div className="border-t border-slate-100 dark:border-slate-800 pt-3">
                        <div className="flex justify-between text-xs font-semibold mb-1.5">
                          <span className="text-slate-600 dark:text-slate-400">Tasa de Descarte sobre el Total:</span>
                          <span className={`font-bold ${mermaPct <= 3 ? 'text-emerald-600 dark:text-emerald-400' : mermaPct <= 5 ? 'text-amber-600 dark:text-amber-400' : 'text-rose-600 dark:text-rose-400'}`}>
                            {mermaPct.toFixed(1)}%
                          </span>
                        </div>
                        <div className="w-full bg-slate-100 dark:bg-slate-800 rounded-full h-2.5 overflow-hidden">
                          <div className={`h-full rounded-full ${mermaPct <= 3 ? 'bg-emerald-500' : mermaPct <= 5 ? 'bg-amber-500' : 'bg-rose-500'}`} style={{ width: `${Math.min(mermaPct * 5, 100)}%` }} />
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-100 dark:border-emerald-900/30 rounded-xl p-3 text-center">
                        <p className="text-xs text-emerald-700 dark:text-emerald-300 font-semibold">Piezas Conformes</p>
                        <p className="text-lg font-black text-emerald-800 dark:text-emerald-200 mt-0.5">{formatNumber(produccion)} u.</p>
                        <p className="text-[10px] text-emerald-600 dark:text-emerald-400">{prodTotal > 0 ? ((produccion/prodTotal)*100).toFixed(1) : 100}% del lote</p>
                      </div>
                      <div className="bg-rose-50 dark:bg-rose-950/40 border border-rose-100 dark:border-rose-900/30 rounded-xl p-3 text-center">
                        <p className="text-xs text-rose-700 dark:text-rose-300 font-semibold">Piezas con Scrap</p>
                        <p className="text-lg font-black text-rose-800 dark:text-rose-200 mt-0.5">{formatNumber(mermas)} u.</p>
                        <p className="text-[10px] text-rose-600 dark:text-rose-400">{mermaPct.toFixed(1)}% del lote</p>
                      </div>
                    </div>

                    <div className="bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-xl p-3 flex items-start gap-2.5">
                      <InfoIcon className="w-4 h-4 text-slate-500 mt-0.5 shrink-0" />
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        <strong>Control Operativo:</strong> Se considera un nivel óptimo de merma cuando no supera el <strong>3.0%</strong>. Por encima del <strong>5.0%</strong> se recomienda una auditoría de calibración de herramental y control de materias primas.
                      </p>
                    </div>
                  </>
                )}

                {activeModal === 'calidad' && (
                  <>
                    <p className="text-[var(--dm-text-2)] text-sm leading-relaxed">
                      La <strong>Conformidad de Calidad</strong> representa el ratio de unidades fabricadas que cumplen rigurosamente con las especificaciones técnicas y tolerancias requeridas sin requerir retrabajo.
                    </p>

                    <div className="bg-[var(--color-surface)] p-5 rounded-xl border border-indigo-100 dark:border-indigo-900/30 shadow-sm flex flex-col items-center gap-3">
                      <div className="relative w-32 h-32">
                        <svg className="w-32 h-32 transform -rotate-90" viewBox="0 0 120 120">
                          <circle cx="60" cy="60" r="50" fill="none" stroke="var(--dm-bg-3, #334155)" strokeWidth="10" />
                          <circle cx="60" cy="60" r="50" fill="none" stroke={calidad >= 95 ? '#10B981' : calidad >= 90 ? '#3B82F6' : '#EF4444'} strokeWidth="10" strokeDasharray={`${(Math.min(calidad, 100) / 100) * 314} 314`} strokeLinecap="round" />
                        </svg>
                        <div className="absolute inset-0 flex flex-col items-center justify-center">
                          <span className="text-2xl font-black text-[var(--color-text-main)]">{calidad.toFixed(1)}%</span>
                          <span className="text-[10px] text-[var(--dm-text-2)] uppercase font-semibold">Conforme</span>
                        </div>
                      </div>
                      <span className={`text-xs font-bold px-3 py-1 rounded-full ${calidad >= 95 ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300' : 'bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300'}`}>
                        {calidad >= 95 ? '✓ Nivel de Calidad Excelente' : '⚠ Nivel con Desvíos Menores'}
                      </span>
                    </div>

                    <div className="space-y-2">
                      <div className="bg-[var(--dm-bg-2)] border border-[var(--dm-border-1)] rounded-xl p-3 flex justify-between items-center text-sm">
                        <span className="text-[var(--dm-text-2)]">Unidades Conformes (Aprobadas):</span>
                        <strong className="text-emerald-600 dark:text-emerald-400">{formatNumber(produccion)} u.</strong>
                      </div>
                      <div className="bg-[var(--dm-bg-2)] border border-[var(--dm-border-1)] rounded-xl p-3 flex justify-between items-center text-sm">
                        <span className="text-[var(--dm-text-2)]">Unidades No Conformes (Mermas):</span>
                        <strong className="text-rose-600 dark:text-rose-400">{formatNumber(mermas)} u.</strong>
                      </div>
                      <div className="bg-[var(--dm-bg-2)] border border-[var(--dm-border-1)] rounded-xl p-3 flex justify-between items-center text-sm">
                        <span className="text-[var(--dm-text-2)]">Total Lote Procesado:</span>
                        <strong className="text-[var(--color-text-main)]">{formatNumber(prodTotal)} u.</strong>
                      </div>
                    </div>
                  </>
                )}

                {activeModal === 'volumen' && (
                  <>
                    <p className="text-[var(--dm-text-2)] text-sm leading-relaxed">
                      El <strong>Total de Materia Procesada</strong> refleja la suma consolidada de todas las piezas ingresadas al flujo de producción durante el período seleccionado.
                    </p>

                    <div className="bg-[var(--color-surface)] p-5 rounded-xl border border-sky-100 dark:border-sky-900/30 shadow-sm">
                      <span className="text-sky-600 dark:text-sky-400 text-xs font-bold uppercase tracking-wider mb-2 block">Volumen Total en Planta</span>
                      <div className="flex items-center gap-3">
                        <PackageIcon className="w-8 h-8 text-sky-500" />
                        <span className="font-bold text-3xl text-[var(--color-text-main)] tracking-tight">{formatNumber(prodTotal)} u.</span>
                      </div>
                      <p className="text-xs text-[var(--dm-text-2)] mt-2">Piezas totales procesadas en las líneas de trabajo</p>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-100 dark:border-emerald-900/30 rounded-xl p-3 text-center">
                        <p className="text-xs text-emerald-700 dark:text-emerald-300 font-semibold">Piezas OK (Aprobadas)</p>
                        <p className="text-lg font-black text-emerald-800 dark:text-emerald-200 mt-0.5">{formatNumber(produccion)} u.</p>
                      </div>
                      <div className="bg-rose-50 dark:bg-rose-950/40 border border-rose-100 dark:border-rose-900/30 rounded-xl p-3 text-center">
                        <p className="text-xs text-rose-700 dark:text-rose-300 font-semibold">Mermas / Scrap</p>
                        <p className="text-lg font-black text-rose-800 dark:text-rose-200 mt-0.5">{formatNumber(mermas)} u.</p>
                      </div>
                    </div>

                    <div className="bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-xl p-3 flex items-start gap-2.5">
                      <InfoIcon className="w-4 h-4 text-slate-500 mt-0.5 shrink-0" />
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        <strong>Cálculo:</strong> Sumatoria directa de todas las unidades terminadas correctamente más el descarte generado en el período.
                      </p>
                    </div>
                  </>
                )}

                {activeModal === 'estado' && (
                  <>
                    <p className="text-[var(--dm-text-2)] text-sm leading-relaxed">
                      La <strong>Disponibilidad de Líneas</strong> sintetiza el estado operativo general de los puestos de trabajo y maquinaria de planta durante el turno.
                    </p>

                    <div className="bg-[var(--color-surface)] p-5 rounded-xl border border-teal-100 dark:border-teal-900/30 shadow-sm space-y-3">
                      <div className="flex items-center gap-3">
                        <div className="w-3.5 h-3.5 rounded-full bg-emerald-500 animate-pulse" />
                        <div>
                          <p className="text-xs font-bold uppercase text-teal-600 dark:text-teal-400">Estado de Operación</p>
                          <p className="text-2xl font-black text-[var(--color-text-main)]">Normal / Activo</p>
                        </div>
                      </div>
                      <p className="text-xs text-[var(--dm-text-2)] leading-relaxed">
                        Todas las líneas principales reportan funcionamiento regular sin paradas no programadas críticas registradas.
                      </p>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl p-3 text-center">
                        <p className="text-xs text-slate-500 dark:text-slate-400 font-semibold">Paradas Críticas</p>
                        <p className="text-lg font-black text-emerald-600 dark:text-emerald-400 mt-0.5">0 detectadas</p>
                      </div>
                      <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl p-3 text-center">
                        <p className="text-xs text-slate-500 dark:text-slate-400 font-semibold">Alertas de Planta</p>
                        <p className="text-lg font-black text-blue-600 dark:text-blue-400 mt-0.5">{alertas} activas</p>
                      </div>
                    </div>
                  </>
                )}
              </div>

              <div className="p-4 border-t border-[var(--dm-border-1)] bg-[var(--color-surface)] flex justify-end rounded-b-2xl">
                <button onClick={() => setActiveModal(null)} className="px-5 py-2.5 bg-slate-800 text-white rounded-xl text-sm font-semibold hover:bg-slate-700 transition-colors shadow-sm">
                  Cerrar Detalles
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* AI Report Modal */}
      <AnimatePresence>
        {aiReportModalOpen && (
          <div className="fixed inset-0 z-[var(--z-modal)] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-[var(--color-surface)] rounded-2xl shadow-[var(--shadow-modal)] w-full max-w-2xl overflow-hidden flex flex-col max-h-[80vh] border border-[var(--dm-border-1)]"
            >
              <div className="p-5 border-b border-[var(--dm-border-1)] flex justify-between items-center bg-[var(--color-primary)] text-white rounded-t-2xl">
                <div className="flex items-center gap-2">
                  <SparklesIcon className="w-5 h-5" />
                  <h3 className="text-lg font-bold">Reporte de BizLens AI</h3>
                </div>
                <button onClick={() => setAiReportModalOpen(false)} className="text-white/80 hover:text-white transition-colors">
                  <XIcon className="w-5 h-5" />
                </button>
              </div>
              <div className="p-6 overflow-y-auto flex-1 bg-[var(--dm-bg-2)]">
                {aiGenerating ? (
                  <div className="flex flex-col items-center justify-center py-10 gap-4">
                    <RefreshCwIcon className="w-10 h-10 text-[var(--color-primary)] animate-spin" />
                    <p className="text-[var(--dm-text-2)] font-medium animate-pulse">BizLens AI está analizando los datos...</p>
                  </div>
                ) : (
                  <div className="prose prose-sm max-w-none dark:prose-invert prose-p:leading-relaxed">
                    <ReactMarkdown>
                      {aiReportContent.indexOf('## ') > 0
                        ? aiReportContent.substring(aiReportContent.indexOf('## '))
                        : aiReportContent}
                    </ReactMarkdown>
                  </div>
                )}
              </div>
              <div className="p-4 border-t border-[var(--dm-border-1)] bg-[var(--color-surface)] flex justify-end rounded-b-2xl">
                <button onClick={() => setAiReportModalOpen(false)} className="px-5 py-2 bg-[var(--dm-bg-3)] text-[var(--color-text-main)] rounded-xl text-sm font-medium hover:bg-[var(--dm-bg-3)] transition-colors">
                  Cerrar
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Expanded Chart Modal */}
      <AnimatePresence>
        {expandedChart && (
          <div className="fixed inset-0 z-[var(--z-modal)] flex items-center justify-center p-4 sm:p-6 bg-slate-950/80 backdrop-blur-md">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              className="bg-white dark:bg-slate-900 rounded-3xl shadow-2xl w-full max-w-6xl h-[85vh] overflow-hidden flex flex-col border border-slate-200 dark:border-slate-800"
            >
              {/* Modal Header */}
              <div className="p-5 sm:px-8 border-b border-slate-200 dark:border-slate-800 flex justify-between items-center bg-slate-50/80 dark:bg-slate-800/50">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                    <Maximize2Icon className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white">
                      {expandedChart === 'evolution' ? 'Evolución de Ingresos vs. Costos' : 'Estructura y Distribución de Costos'}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Período activo: {MESES[mes-1]} {anio}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setExpandedChart(null)}
                  className="p-2 text-slate-400 hover:text-slate-700 dark:hover:text-white bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-full transition-colors shadow-sm border border-slate-200 dark:border-slate-700"
                >
                  <XIcon className="w-5 h-5" />
                </button>
              </div>

              {/* Modal Body */}
              <div className="p-6 sm:p-8 flex-1 flex flex-col bg-white dark:bg-slate-900 w-full h-full min-h-0">
                {expandedChart === 'evolution' && (
                  <>
                    <div className="flex gap-2 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl mb-4 self-end border border-slate-200/60 dark:border-slate-700/60">
                      <button
                        onClick={() => setEvolutionChart('line')}
                        className={`px-3.5 py-1.5 flex items-center gap-1.5 rounded-lg font-bold text-xs transition-all ${
                          evolutionChart === 'line'
                            ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-sm'
                            : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        <LineChartIcon className="w-3.5 h-3.5" /> Línea
                      </button>
                      <button
                        onClick={() => setEvolutionChart('bar')}
                        className={`px-3.5 py-1.5 flex items-center gap-1.5 rounded-lg font-bold text-xs transition-all ${
                          evolutionChart === 'bar'
                            ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-sm'
                            : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        <BarChartIcon className="w-3.5 h-3.5" /> Barras
                      </button>
                    </div>

                    <div className="flex-1 w-full min-h-0">
                      <ResponsiveContainer width="100%" height="100%">
                        <ComposedChart data={data ? data.chartData : []} margin={{ top: 20, right: 30, bottom: 20, left: 10 }}>
                          <defs>
                            <linearGradient id="modalIngresosGrad" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor="#6366f1" stopOpacity={0.4} />
                              <stop offset="100%" stopColor="#6366f1" stopOpacity={0.0} />
                            </linearGradient>
                            <linearGradient id="modalCostosGrad" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor="#f43f5e" stopOpacity={0.9} />
                              <stop offset="100%" stopColor="#e11d48" stopOpacity={0.7} />
                            </linearGradient>
                          </defs>
                          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="currentColor" className="text-slate-100 dark:text-slate-800" />
                          <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: '#94a3b8', fontSize: 13, fontWeight: 500 }} dy={10} />
                          <YAxis tickFormatter={(v) => `$${v/1000}k`} axisLine={false} tickLine={false} tick={{ fill: '#94a3b8', fontSize: 12 }} dx={-10} />
                          <Tooltip content={<CustomEvolutionTooltip />} cursor={{ stroke: '#6366f1', strokeWidth: 1, strokeDasharray: '4 4' }} />
                          <Legend wrapperStyle={{ paddingTop: '20px', fontSize: '14px' }} formatter={(val) => <span className="font-bold text-slate-700 dark:text-slate-300 ml-1 mr-4">{val}</span>} />
                          {evolutionChart === 'line' ? (
                            <>
                              <Bar dataKey="costos" name="Costos Operativos" fill="url(#modalCostosGrad)" radius={[6,6,0,0]} maxBarSize={50} />
                              <Area type="monotone" dataKey="ingresos" name="Ingresos" stroke="#6366f1" strokeWidth={4} fill="url(#modalIngresosGrad)" dot={{ r: 5, strokeWidth: 2, fill: '#fff', stroke: '#6366f1' }} activeDot={{ r: 8, fill: '#6366f1' }} />
                            </>
                          ) : (
                            <>
                              <Bar dataKey="costos" name="Costos Operativos" fill="#f43f5e" radius={[6,6,0,0]} maxBarSize={45} />
                              <Bar dataKey="ingresos" name="Ingresos" fill="#6366f1" radius={[6,6,0,0]} maxBarSize={45} />
                            </>
                          )}
                        </ComposedChart>
                      </ResponsiveContainer>
                    </div>
                  </>
                )}

                {expandedChart === 'distribution' && (
                  <>
                    <div className="flex gap-2 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl mb-4 self-end border border-slate-200/60 dark:border-slate-700/60">
                      <button
                        onClick={() => setDistributionChart('pie')}
                        className={`px-3.5 py-1.5 flex items-center gap-1.5 rounded-lg font-bold text-xs transition-all ${
                          distributionChart === 'pie'
                            ? 'bg-white dark:bg-slate-900 text-purple-600 dark:text-purple-400 shadow-sm'
                            : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        <PieChartIcon className="w-3.5 h-3.5" /> Donut
                      </button>
                      <button
                        onClick={() => setDistributionChart('bar')}
                        className={`px-3.5 py-1.5 flex items-center gap-1.5 rounded-lg font-bold text-xs transition-all ${
                          distributionChart === 'bar'
                            ? 'bg-white dark:bg-slate-900 text-purple-600 dark:text-purple-400 shadow-sm'
                            : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        <BarChartIcon className="w-3.5 h-3.5" /> Barras
                      </button>
                    </div>

                    <div className="flex-1 w-full min-h-0 flex items-center justify-center relative">
                      {distributionChart === 'pie' ? (
                        <>
                          <ResponsiveContainer width="100%" height="100%">
                            <PieChart>
                              <Pie
                                data={data?.pieData || []}
                                cx="50%"
                                cy="50%"
                                innerRadius="55%"
                                outerRadius="82%"
                                paddingAngle={3}
                                dataKey="value"
                                stroke="none"
                              >
                                {(data?.pieData || []).map((e: any, i: number) => (
                                  <Cell key={i} fill={e.color || ['#3b82f6','#10b981','#f59e0b','#ec4899','#8b5cf6'][i % 5]} />
                                ))}
                              </Pie>
                              <Tooltip content={<CustomDistributionTooltip />} />
                            </PieChart>
                          </ResponsiveContainer>
                          {/* Center cost information in modal */}
                          <div className="absolute inset-0 flex items-center justify-center flex-col pointer-events-none">
                            <span className="text-xs font-bold tracking-widest text-slate-400 uppercase">Costos Totales</span>
                            <span className="text-3xl sm:text-4xl font-black text-slate-900 dark:text-white tabular-nums tracking-tight my-1">
                              ${Number(costos).toLocaleString('es-AR')}
                            </span>
                            <span className="text-xs font-semibold text-slate-400">
                              {MESES[mes-1]} {anio}
                            </span>
                          </div>
                        </>
                      ) : (
                        <ResponsiveContainer width="80%" height="100%">
                          <BarChart data={data?.pieData || []} layout="vertical" margin={{ top: 20, right: 40, bottom: 20, left: 100 }}>
                            <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="currentColor" className="text-slate-100 dark:text-slate-800" />
                            <XAxis type="number" hide />
                            <YAxis type="category" dataKey="name" axisLine={false} tickLine={false} tick={{ fill: '#94a3b8', fontSize: 14, fontWeight: 600 }} />
                            <Tooltip content={<CustomDistributionTooltip />} cursor={{ fill: 'transparent' }} />
                            <Bar dataKey="value" radius={[0,8,8,0]} barSize={40}>
                              {(data?.pieData || []).map((e: any, i: number) => (
                                <Cell key={i} fill={e.color || ['#3b82f6','#10b981','#f59e0b','#ec4899','#8b5cf6'][i % 5]} />
                              ))}
                            </Bar>
                          </BarChart>
                        </ResponsiveContainer>
                      )}
                    </div>

                    {/* Modal Legend */}
                    <div className="flex justify-center gap-3 mt-4 flex-wrap border-t border-slate-100 dark:border-slate-800/80 pt-4">
                      {(data?.pieData || []).map((item: any, i: number) => (
                        <div key={i} className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/60 px-3 py-1.5 rounded-xl border border-slate-200/60 dark:border-slate-700/60">
                          <div className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: item.color || ['#3b82f6','#10b981','#f59e0b','#ec4899','#8b5cf6'][i % 5] }} />
                          <span>{item.name}</span>
                          <strong className="text-slate-900 dark:text-white tabular-nums">({item.value}%)</strong>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* All Products Modal */}
      <AnimatePresence>
        {isAllProductsModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[var(--z-modal)] flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm"
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-[var(--color-surface)] rounded-2xl shadow-[var(--shadow-modal)] w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden border border-[var(--dm-border-1)]"
            >
              <div className="flex items-center justify-between p-6 border-b border-[var(--dm-border-1)]">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-[var(--color-primary-light)] rounded-lg">
                    <PackageIcon className="w-6 h-6 text-[var(--color-primary)]" />
                  </div>
                  <div>
                    <h2 className="text-xl font-bold text-[var(--color-text-main)]">Listado Completo de Productos</h2>
                    <p className="text-sm text-[var(--dm-text-2)]">Márgenes, unidades y rendimiento por SKU en {MESES[mes - 1]} {anio}.</p>
                  </div>
                </div>
                <button onClick={() => setIsAllProductsModalOpen(false)} className="p-2 text-[var(--dm-text-3)] hover:text-[var(--color-text-main)] hover:bg-[var(--dm-bg-2)] rounded-lg transition-colors">
                  <XIcon className="w-5 h-5" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-6 custom-scrollbar bg-[var(--dm-bg-2)]">
                <DashboardProductsTable
                  tableData={data?.tableData || []}
                  loading={false}
                  mes={mes}
                  anio={anio}
                  onRequestAI={(name) => { setIsAllProductsModalOpen(false); requestAIAnalysis(name); }}
                  onShowAll={() => {}}
                  formatNumber={formatNumber}
                  formatCurrency={formatCurrency}
                />
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Delete Module Modal */}
      <AnimatePresence>
        {moduleToDelete && (
          <div className="fixed inset-0 z-[var(--z-modal)] flex items-center justify-center p-4">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setModuleToDelete(null)} />
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="relative bg-[var(--color-surface)] border border-[var(--dm-border-1)] rounded-2xl shadow-[var(--shadow-modal)] w-full max-w-md p-6"
            >
              <div className="flex items-start gap-4 mb-4">
                <div className="w-12 h-12 rounded-full bg-rose-500/10 flex items-center justify-center shrink-0">
                  <Trash2Icon className="w-6 h-6 text-rose-500" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-[var(--color-text-main)]">Eliminar módulo</h3>
                  <p className="text-sm text-[var(--dm-text-2)] mt-1 leading-relaxed">
                    ¿Estás seguro de que deseas eliminar el módulo <strong>{moduleToDelete.nombre}</strong> y todos sus datos? Esta acción no se puede deshacer.
                  </p>
                </div>
              </div>
              <div className="flex justify-end gap-3 mt-6">
                <button onClick={() => setModuleToDelete(null)} className="px-4 py-2 rounded-xl text-sm font-semibold text-[var(--dm-text-2)] hover:bg-[var(--dm-bg-2)] transition-colors">Cancelar</button>
                <button
                  onClick={async () => {
                    try {
                      const r = await apiFetch(`${API_URL}/api/dynamic/origenes/${encodeURIComponent(moduleToDelete.origen)}`, { method: 'DELETE' });
                      if (r.ok) setDynamicModules(prev => prev.filter(m => m.origen !== moduleToDelete.origen));
                      setModuleToDelete(null);
                    } catch {}
                  }}
                  className="px-4 py-2 rounded-xl text-sm font-semibold bg-rose-500 hover:bg-rose-600 text-white transition-colors"
                >
                  Sí, eliminar
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </AppLayout>
  );
}
