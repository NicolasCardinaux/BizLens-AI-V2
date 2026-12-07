import API_URL from '../config/api';
import React, { useState, useEffect } from 'react';
import { AppLayout } from '../components/AppLayout';
import { useAuth } from '../contexts/AuthContext';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  BellIcon, 
  AlertTriangleIcon, 
  CheckCircle2Icon, 
  RefreshCwIcon,
  ActivityIcon,
  TrendingDownIcon,
  TrendingUpIcon,
  ShieldCheckIcon,
  LightbulbIcon,
  TargetIcon,
  HeartPulseIcon,
  FactoryIcon,
  BarChart3Icon,
  ArrowUpRightIcon,
  InfoIcon,
  SparklesIcon,
  ChevronRightIcon,
  Maximize2Icon,
  XIcon,
  Trash2Icon,
  HistoryIcon,
  ClockIcon,
} from 'lucide-react';

export function AlertasPage() {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<any>(null);
  const [systemAlerts, setSystemAlerts] = useState<any[]>([]);
  const [backendNotifs, setBackendNotifs] = useState<any[]>([]);
  const [dismissedKpiAlerts, setDismissedKpiAlerts] = useState<number[]>([]);
  const [isAllMetricsModalOpen, setIsAllMetricsModalOpen] = useState(false);
  const [intelligenceData, setIntelligenceData] = useState<any>(null);
  const [notifHistory, setNotifHistory] = useState<any[]>([]);
  const { apiFetch, activeTenant } = useAuth();
  const navigate = useNavigate();

  // Cargar historial desde localStorage
  useEffect(() => {
    const raw = localStorage.getItem('bizlens_notif_history');
    if (raw) {
      try { setNotifHistory(JSON.parse(raw)); } catch {}
    }
  }, []);

  useEffect(() => {
    const fetchStats = async () => {
      setLoading(true);
      try {
        const res = await apiFetch(`${API_URL}/api/dashboard/stats?mes=3&anio=2025`);
        if (res.ok) {
          setData(await res.json());
        }

        // Fetch System Alerts
        const resStaging = await apiFetch(`${API_URL}/api/staging/counts`);
        const stagingCounts = resStaging.ok ? await resStaging.json() : {};
        let pendingAudits = 0;
        Object.values(stagingCounts).forEach((v: any) => { pendingAudits += v; });

        const resArchivos = await apiFetch(`${API_URL}/api/files/stored?limit=100`);
        const archivosGuardados = resArchivos.ok ? await resArchivos.json() : [];
        const pendingIngesta = archivosGuardados.length;
        
        const dismissedAudit = parseInt(localStorage.getItem('dismissed_audit_count') || '0');
        const dismissedIngesta = parseInt(localStorage.getItem('dismissed_ingesta_count') || '0');
        
        const newNotifs = [];
        if (pendingAudits > 0 && pendingAudits !== dismissedAudit) {
          newNotifs.push({
            id: 'audit_sys',
            type: 'warning',
            title: 'Auditoría Pendiente',
            message: `Hay ${pendingAudits} registros extraídos por IA esperando ser validados.`,
            action: 'Ir a Auditoría para revisar y aprobar.',
            link: '/validacion',
            icon: <ShieldCheckIcon className="w-5 h-5" />,
            count: pendingAudits
          });
        }
        if (pendingIngesta > 0 && pendingIngesta !== dismissedIngesta) {
          newNotifs.push({
            id: 'ingesta_sys',
            type: 'warning',
            title: 'Ingesta Incompleta',
            message: `Tienes ${pendingIngesta} borradores esperando procesamiento en el Centro de Archivos.`,
            action: 'Procesar los archivos para incorporarlos a la base de datos.',
            link: '/archivos',
            icon: <AlertTriangleIcon className="w-5 h-5" />,
            count: pendingIngesta
          });
        }
        setSystemAlerts(newNotifs);

        // Fetch Intelligence Engine data
        try {
          const resIntelligence = await apiFetch(`${API_URL}/api/intelligence?mes=3&anio=2025`);
          if (resIntelligence.ok) {
            setIntelligenceData(await resIntelligence.json());
          }
        } catch {}

        // Fetch Backend Notifications
        try {
          const resNotifs = await apiFetch(`${API_URL}/api/notifications?limit=50`);
          if (resNotifs.ok) {
            const notifData = await resNotifs.json();
            const backendAlerts = notifData
              .filter((n: any) => !n.leida && ['alerta_kpi', 'alerta_critica', 'etl_warning', 'etl_error'].includes(n.tipo))
              .map((n: any) => ({
                id: `notif_${n.id}`,
                db_id: n.id,
                type: n.tipo.includes('critica') || n.tipo.includes('error') ? 'critical' : 'warning',
                title: n.titulo.replace(/[\u2700-\u27BF]|[\uE000-\uF8FF]|\uD83C[\uDC00-\uDFFF]|\uD83D[\uDC00-\uDFFF]|[\u2011-\u26FF]|\uD83E[\uDD10-\uDDFF]/g, '').trim(),
                message: (n.mensaje || 'Revise el sistema para más detalles.').replace(/[\u2700-\u27BF]|[\uE000-\uF8FF]|\uD83C[\uDC00-\uDFFF]|\uD83D[\uDC00-\uDFFF]|[\u2011-\u26FF]|\uD83E[\uDD10-\uDDFF]/g, '').trim(),
                action: 'Atender notificación.',
                icon: n.tipo.includes('critica') ? <AlertTriangleIcon className="w-5 h-5" /> : <InfoIcon className="w-5 h-5" />
              }));
            setBackendNotifs(backendAlerts);
          }
        } catch {}

      } catch (e) {
        console.error("Error fetching stats for alerts", e);
      } finally {
        setLoading(false);
      }
    };
    fetchStats();
  }, [activeTenant?.id, apiFetch]);

  const formatCurrency = (val: number) => new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 }).format(val);
  const formatNumber = (val: number) => new Intl.NumberFormat('es-AR').format(val);

  // --- Cálculos de KPIs ---
  const totalOk = data?.kpis?.produccion || 0;
  const totalMerma = data?.kpis?.mermas || 0;
  const prodTotal = totalOk + totalMerma;
  const mermaPct = prodTotal > 0 ? (totalMerma / prodTotal) * 100 : 0;

  const ingresos = data?.kpis?.ingresos || 0;
  const costos = data?.kpis?.costos || 0;
  const margenValor = ingresos - costos;
  const margenPct = ingresos > 0 ? (margenValor / ingresos) * 100 : 0;
  const oee = data?.kpis?.oee || 0;

  // --- Generar Alertas Dinámicas ---
  const alerts: any[] = [...systemAlerts, ...backendNotifs];
  
  if (data && data.kpis) {
    if (mermaPct > 5 && !dismissedKpiAlerts.includes(1)) {
      alerts.push({
        id: 1,
        type: 'critical',
        title: 'Mermas Excedidas',
        message: `El nivel de mermas actual es de ${mermaPct.toFixed(1)}%, superando el umbral límite del 5.0%.`,
        action: 'Revise las maquinarias en operación y los protocolos de control de calidad.',
        icon: <AlertTriangleIcon className="w-5 h-5" />
      });
    }

    if (ingresos > 0 && margenPct < 20 && !dismissedKpiAlerts.includes(2)) {
      alerts.push({
        id: 2,
        type: 'warning',
        title: 'Margen de Rentabilidad Bajo',
        message: `El margen bruto se encuentra en ${margenPct.toFixed(1)}%, por debajo del objetivo corporativo del 20%.`,
        action: 'Considere renegociar costos de materia prima o revisar la estrategia de precios.',
        icon: <TrendingDownIcon className="w-5 h-5" />
      });
    }

    if (prodTotal > 0 && oee < 85 && !dismissedKpiAlerts.includes(3)) {
      alerts.push({
        id: 3,
        type: 'critical',
        title: 'Eficiencia OEE Baja',
        message: `La eficiencia general de los equipos está en ${oee}%, por debajo del objetivo del 85%.`,
        action: 'Analice los tiempos de parada no planificados y programe mantenimiento preventivo.',
        icon: <ActivityIcon className="w-5 h-5" />
      });
    }
  }

  // Agregar alertas del intelligence_engine
  if (intelligenceData?.alertas?.length > 0) {
    intelligenceData.alertas.forEach((ia: any, idx: number) => {
      const typeMap: Record<string, string> = { 'critico': 'critical', 'advertencia': 'warning', 'info': 'info' };
      alerts.push({
        id: `intel_${idx}`,
        type: typeMap[ia.severidad] || 'warning',
        title: ia.titulo,
        message: ia.descripcion,
        action: `KPI: ${ia.kpi_afectado} — Valor actual: ${ia.valor_actual}${ia.unidad || ''}`,
        icon: ia.severidad === 'critico' ? <AlertTriangleIcon className="w-5 h-5" /> : <InfoIcon className="w-5 h-5" />,
        isIntelligence: true,
      });
    });
  }

  const handleDismissAlert = (alert: any) => {
    // Archivar al historial antes de descartar
    const histItem = {
      id: alert.id, tipo: alert.type, titulo: alert.title, mensaje: alert.message,
      created_at: new Date().toISOString(), archived_at: new Date().toISOString(),
    };
    const existing = JSON.parse(localStorage.getItem('bizlens_notif_history') || '[]');
    const merged = [histItem, ...existing].slice(0, 100);
    localStorage.setItem('bizlens_notif_history', JSON.stringify(merged));
    setNotifHistory(merged);

    if (alert.id === 'audit_sys') {
      localStorage.setItem('dismissed_audit_count', alert.count.toString());
      setSystemAlerts(prev => prev.filter(a => a.id !== 'audit_sys'));
    } else if (alert.id === 'ingesta_sys') {
      localStorage.setItem('dismissed_ingesta_count', alert.count.toString());
      setSystemAlerts(prev => prev.filter(a => a.id !== 'ingesta_sys'));
    } else if (typeof alert.id === 'string' && alert.id.startsWith('notif_')) {
      apiFetch(`${API_URL}/api/notifications/${alert.db_id}`, { method: 'DELETE' });
      setBackendNotifs(prev => prev.filter(a => a.id !== alert.id));
    } else {
      setDismissedKpiAlerts(prev => [...prev, alert.id]);
    }
  };

  const handleDismissAll = () => {
    alerts.forEach(a => handleDismissAlert(a));
  };

  const clearHistory = () => {
    localStorage.removeItem('bizlens_notif_history');
    setNotifHistory([]);
  };

  // --- Indicadores de salud ---
  const getHealthStatus = (value: number, goodThreshold: number, badThreshold: number, inverse = false) => {
    if (inverse) {
      if (value <= goodThreshold) return { status: 'healthy', label: 'Saludable', color: 'emerald' };
      if (value <= badThreshold) return { status: 'caution', label: 'Precaución', color: 'amber' };
      return { status: 'critical', label: 'Crítico', color: 'red' };
    }
    if (value >= goodThreshold) return { status: 'healthy', label: 'Saludable', color: 'emerald' };
    if (value >= badThreshold) return { status: 'caution', label: 'Precaución', color: 'amber' };
    return { status: 'critical', label: 'Crítico', color: 'red' };
  };

  const healthIndicators = [
    {
      name: 'Rentabilidad',
      value: margenPct,
      display: `${margenPct.toFixed(1)}%`,
      target: '≥ 20%',
      ...getHealthStatus(margenPct, 20, 10),
      icon: <TrendingUpIcon className="w-5 h-5" />,
      max: 60
    },
    {
      name: 'Producción',
      value: totalOk,
      display: totalOk.toLocaleString(),
      target: 'Estable',
      ...getHealthStatus(totalOk, 1, 0),
      icon: <FactoryIcon className="w-5 h-5" />,
      max: Math.max(totalOk * 1.5, 1)
    },
    {
      name: 'Control de Mermas',
      value: mermaPct,
      display: `${mermaPct.toFixed(1)}%`,
      target: '≤ 5%',
      ...getHealthStatus(mermaPct, 5, 10, true),
      icon: <TargetIcon className="w-5 h-5" />,
      max: 15
    },
    {
      name: 'Eficiencia (OEE)',
      value: oee,
      display: `${oee}%`,
      target: '≥ 85%',
      ...getHealthStatus(oee, 85, 70),
      icon: <HeartPulseIcon className="w-5 h-5" />,
      max: 100
    }
  ];

  // --- Recomendaciones inteligentes ---
  const recommendations: any[] = [];

  if (data && data.kpis) {
    // Siempre dar una recomendación de contexto
    if (mermaPct <= 5) {
      recommendations.push({
        type: 'success',
        icon: <ShieldCheckIcon className="w-5 h-5 text-emerald-600" />,
        title: 'Excelente control de mermas',
        description: `Las mermas están en ${mermaPct.toFixed(1)}%, dentro del rango aceptable. Mantenga los protocolos actuales de control de calidad para sostener este rendimiento.`
      });
    } else {
      recommendations.push({
        type: 'warning',
        icon: <AlertTriangleIcon className="w-5 h-5 text-amber-600" />,
        title: 'Reducir mermas de producción',
        description: `Las mermas están en ${mermaPct.toFixed(1)}%. Revise los procesos de producción, identifique los SKU con mayor desperdicio y programe capacitaciones para el personal operativo.`
      });
    }

    if (margenPct >= 20) {
      recommendations.push({
        type: 'success',
        icon: <TrendingUpIcon className="w-5 h-5 text-emerald-600" />,
        title: 'Rentabilidad en buen nivel',
        description: `El margen bruto es de ${margenPct.toFixed(1)}%. Buen momento para evaluar la expansión de líneas de productos o la inversión en mejoras de infraestructura.`
      });
    } else {
      recommendations.push({
        type: 'warning',
        icon: <TrendingDownIcon className="w-5 h-5 text-amber-600" />,
        title: 'Mejorar margen de rentabilidad',
        description: `El margen está en ${margenPct.toFixed(1)}%. Considere renegociar con proveedores de materia prima, optimizar los procesos productivos o ajustar la estrategia de precios.`
      });
    }

    if (oee >= 85) {
      recommendations.push({
        type: 'success',
        icon: <HeartPulseIcon className="w-5 h-5 text-emerald-600" />,
        title: 'Eficiencia operativa óptima',
        description: `El OEE está en ${oee}%, por encima del objetivo. Continúe con los planes de mantenimiento preventivo y monitoreo de equipos para sostener la eficiencia.`
      });
    } else {
      recommendations.push({
        type: 'warning',
        icon: <ActivityIcon className="w-5 h-5 text-amber-600" />,
        title: 'Optimizar eficiencia de equipos',
        description: `El OEE está en ${oee}%. Analice los tiempos de parada no planificados, reduzca los cambios de formato innecesarios y mejore la capacitación del personal técnico.`
      });
    }

    // Tip general siempre presente
    recommendations.push({
      type: 'tip',
      icon: <LightbulbIcon className="w-5 h-5 text-primary" />,
      title: 'Consejo estratégico',
      description: 'Revise periódicamente los reportes generados por IA en la sección de Reportes. Identificar tendencias anticipadamente permite tomar decisiones preventivas antes de que se conviertan en alertas.'
    });
  }

  // --- Tabla de métricas vs objetivos ---
  const metricsTable = [
    { metric: 'Margen Bruto', current: `${margenPct.toFixed(1)}%`, target: '≥ 20%', met: margenPct >= 20 },
    { metric: 'Control de Mermas', current: `${mermaPct.toFixed(1)}%`, target: '≤ 5%', met: mermaPct <= 5 },
    { metric: 'Eficiencia OEE', current: `${oee}%`, target: '≥ 85%', met: oee >= 85 },
    { metric: 'Ingresos del Período', current: formatCurrency(ingresos), target: '—', met: true },
    { metric: 'Costos de Producción', current: formatCurrency(costos), target: '—', met: true },
    { metric: 'Unidades Producidas', current: formatNumber(totalOk), target: '—', met: true },
  ];

  const overallHealthy = alerts.length === 0;

  return (
    <AppLayout breadcrumb="Inicio / Alertas y Monitoreo" showChat={true}>
      <div className="flex flex-col gap-8 max-w-7xl mx-auto">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-textMain">
              Centro de Alertas y Monitoreo
            </h1>
            <p className="text-sm text-textMuted mt-1">Supervisión integral del rendimiento operativo y financiero de la empresa.</p>
          </div>
          <button onClick={() => window.location.reload()} className="flex items-center gap-2 bg-white border border-slate-200 text-textMain px-4 py-2.5 rounded-xl hover:bg-slate-50 hover:border-slate-300 transition-all text-sm font-medium shadow-sm">
            <RefreshCwIcon className="w-4 h-4" />
            Actualizar
          </button>
        </div>

        {/* === Panel de Diagnóstico IA === */}
        {intelligenceData?.diagnostico && (
          <div className="bg-indigo-950/40 dark:bg-indigo-950/60 border border-indigo-500/30 rounded-2xl p-6 flex items-start gap-4">
            <div className="p-2.5 bg-indigo-500/20 rounded-xl shrink-0">
              <SparklesIcon className="w-5 h-5 text-indigo-400" />
            </div>
            <div className="flex-1">
              <div className="flex items-center gap-3 mb-2">
                <h2 className="text-sm font-bold text-indigo-300 uppercase tracking-wider">Diagnóstico Ejecutivo IA</h2>
                {intelligenceData?.resumen?.criticas > 0 && (
                  <span className="bg-red-500 text-white text-xs font-bold px-2.5 py-1 rounded-full">
                    {intelligenceData.resumen.criticas} crítica{intelligenceData.resumen.criticas > 1 ? 's' : ''}
                  </span>
                )}
              </div>
              <p className="text-sm text-indigo-100/80 leading-relaxed">{intelligenceData.diagnostico}</p>
            </div>
          </div>
        )}

        {loading ? (
          <div className="flex flex-col items-center justify-center py-20 gap-3">
            <RefreshCwIcon className="w-8 h-8 text-primary animate-spin" />
            <p className="text-sm text-textMuted">Analizando indicadores...</p>
          </div>
        ) : (
          <>
            {/* === SECCIÓN 1: Estado General + Alertas === */}
            {overallHealthy ? (
              <div className="bg-gradient-to-br from-emerald-50 to-teal-50 border border-emerald-200 rounded-2xl p-8 flex flex-col items-center justify-center text-center shadow-sm">
                <div className="w-16 h-16 bg-emerald-100 rounded-full flex items-center justify-center mb-4">
                  <CheckCircle2Icon className="w-8 h-8 text-emerald-500" />
                </div>
                <h3 className="text-xl font-bold text-emerald-800 mb-2">Todos los sistemas en parámetros normales</h3>
                <p className="text-emerald-600 max-w-lg text-sm leading-relaxed">
                  Actualmente no hay alertas activas. Los niveles de producción, mermas y rentabilidad se encuentran operando dentro de los rangos objetivos de la empresa.
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-2">
                    <BellIcon className="w-5 h-5 text-red-500" />
                    <h2 className="text-lg font-bold text-textMain">Alertas Activas ({alerts.length})</h2>
                  </div>
                  <button 
                    onClick={handleDismissAll}
                    className="text-sm font-medium text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 transition-colors"
                  >
                    Borrar todas
                  </button>
                </div>
                {alerts.map(alert => (
                  <div 
                    key={alert.id} 
                    onClick={(e) => {
                      if (alert.link) {
                        e.stopPropagation();
                        navigate(alert.link);
                      }
                    }}
                    className={`flex items-start gap-4 p-5 rounded-xl border shadow-sm transition-all hover:shadow-md relative group ${alert.link ? 'cursor-pointer' : ''} ${
                      alert.type === 'critical' ? 'bg-red-50/80 dark:bg-red-900/10 border-red-200 dark:border-red-900/30' : 'bg-amber-50/80 dark:bg-amber-900/10 border-amber-200 dark:border-amber-900/30'
                    }`}
                  >
                    <button
                      onClick={() => handleDismissAlert(alert)}
                      className="absolute top-3 right-3 p-1.5 text-slate-400 hover:text-red-500 rounded-full hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors opacity-0 group-hover:opacity-100"
                      title="Eliminar alerta"
                    >
                      <XIcon className="w-4 h-4" />
                    </button>
                    <div className={`p-2.5 rounded-xl shrink-0 ${
                      alert.type === 'critical' ? 'bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400' : 'bg-amber-100 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400'
                    }`}>
                      {alert.icon}
                    </div>
                    <div className="flex-1 pr-6">
                      <h3 className={`font-bold mb-1 ${
                        alert.type === 'critical' ? 'text-red-800 dark:text-red-400' : 'text-amber-800 dark:text-amber-400'
                      }`}>
                        {alert.title}
                      </h3>
                      <p className={`text-sm mb-2 ${
                        alert.type === 'critical' ? 'text-red-600 dark:text-red-300/80' : 'text-amber-700 dark:text-amber-300/80'
                      }`}>
                        {alert.message}
                      </p>
                      <div className={`flex items-center gap-1.5 text-xs font-medium ${
                        alert.type === 'critical' ? 'text-red-500 dark:text-red-400' : 'text-amber-600 dark:text-amber-400'
                      }`}>
                        <ArrowUpRightIcon className="w-3.5 h-3.5" />
                        <span>Acción sugerida: {alert.action}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* === SECCIÓN 2: Panel de Salud Empresarial === */}
            <div>
              <div className="flex items-center gap-2 mb-4">
                <HeartPulseIcon className="w-5 h-5 text-primary" />
                <h2 className="text-lg font-bold text-textMain">Salud Empresarial</h2>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                {healthIndicators.map((ind, i) => {
                  const barPct = Math.min((ind.value / ind.max) * 100, 100);
                  const colorMap: any = {
                    emerald: { bg: 'bg-emerald-50', border: 'border-emerald-200', bar: 'bg-emerald-500', badge: 'bg-emerald-100 text-emerald-700', icon: 'text-emerald-500' },
                    amber: { bg: 'bg-amber-50', border: 'border-amber-200', bar: 'bg-amber-500', badge: 'bg-amber-100 text-amber-700', icon: 'text-amber-500' },
                    red: { bg: 'bg-red-50', border: 'border-red-200', bar: 'bg-red-500', badge: 'bg-red-100 text-red-700', icon: 'text-red-500' }
                  };
                  const c = colorMap[ind.color];
                  return (
                    <div key={i} className={`${c.bg} ${c.border} border rounded-xl p-5 transition-all hover:shadow-md`}>
                      <div className="flex items-center justify-between mb-3">
                        <div className={`p-2 rounded-lg ${c.badge}`}>
                          {ind.icon}
                        </div>
                        <span className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${c.badge}`}>{ind.label}</span>
                      </div>
                      <p className="text-xs text-textMuted font-medium mb-1">{ind.name}</p>
                      <p className="text-2xl font-bold text-textMain mb-3">{ind.display}</p>
                      <div className="w-full bg-white/60 rounded-full h-2 mb-1.5">
                        <div className={`${c.bar} h-2 rounded-full transition-all duration-700`} style={{ width: `${barPct}%` }}></div>
                      </div>
                      <p className="text-[11px] text-textMuted">Objetivo: {ind.target}</p>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* === SECCIÓN 3: Recomendaciones Inteligentes === */}
            <div>
              <div className="flex items-center gap-2 mb-4">
                <SparklesIcon className="w-5 h-5 text-primary" />
                <h2 className="text-lg font-bold text-textMain">Recomendaciones Inteligentes</h2>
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
                      }`}>
                        {rec.icon}
                      </div>
                      <div>
                        <h4 className="font-bold text-sm text-textMain mb-1">{rec.title}</h4>
                        <p className="text-sm text-textMuted leading-relaxed">{rec.description}</p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* === SECCIÓN 4: Métricas vs Objetivos === */}
            <div>
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <BarChart3Icon className="w-5 h-5 text-primary" />
                  <h2 className="text-lg font-bold text-textMain">Métricas vs Objetivos Corporativos</h2>
                </div>
                <button 
                  onClick={() => setIsAllMetricsModalOpen(true)}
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
                      <th className="text-left py-3.5 px-6 font-semibold text-textMuted text-xs uppercase tracking-wider">Métrica</th>
                      <th className="text-left py-3.5 px-6 font-semibold text-textMuted text-xs uppercase tracking-wider">Valor Actual</th>
                      <th className="text-left py-3.5 px-6 font-semibold text-textMuted text-xs uppercase tracking-wider">Objetivo</th>
                      <th className="text-center py-3.5 px-6 font-semibold text-textMuted text-xs uppercase tracking-wider">Estado</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {metricsTable.map((row, i) => (
                      <tr key={i} className="hover:bg-slate-50/50 transition-colors">
                        <td className="py-3.5 px-6 font-medium text-textMain">{row.metric}</td>
                        <td className="py-3.5 px-6 font-bold text-textMain">
                          {row.target !== '—' ? (
                            <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold ${row.met ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>
                              {row.current}
                            </span>
                          ) : (
                            row.current
                          )}
                        </td>
                        <td className="py-3.5 px-6 text-textMuted">{row.target}</td>
                        <td className="py-3.5 px-6 text-center">
                          {row.target === '—' ? (
                            <span className="inline-flex items-center gap-1 bg-slate-100 text-slate-500 text-xs font-medium px-2.5 py-1 rounded-full">
                              <BarChart3Icon className="w-3 h-3" /> Referencia
                            </span>
                          ) : row.met ? (
                            <span className="inline-flex items-center gap-1 bg-emerald-100 text-emerald-700 text-xs font-bold px-2.5 py-1 rounded-full">
                              <CheckCircle2Icon className="w-3 h-3" /> Cumple
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 bg-red-100 text-red-700 text-xs font-bold px-2.5 py-1 rounded-full">
                              <AlertTriangleIcon className="w-3 h-3" /> No Cumple
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            {/* === SECCIÓN 5: Recomendaciones del Intelligence Engine === */}
            {intelligenceData?.recomendaciones?.length > 0 && (
              <div>
                <div className="flex items-center gap-2 mb-4">
                  <SparklesIcon className="w-5 h-5 text-indigo-500" />
                  <h2 className="text-lg font-bold text-textMain">Recomendaciones del Motor de IA</h2>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {intelligenceData.recomendaciones.map((rec: any, i: number) => (
                    <div key={i} className="bg-white dark:bg-surface rounded-xl border border-slate-200 dark:border-slate-700 p-5 hover:shadow-md transition-all">
                      <div className="flex items-start gap-3 mb-3">
                        <span className={`px-2.5 py-1 rounded-full text-xs font-bold shrink-0 ${
                          rec.prioridad === 'alta' ? 'bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-400' :
                          rec.prioridad === 'media' ? 'bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400' :
                          'bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400'
                        }`}>
                          {(rec.prioridad || 'media').toUpperCase()}
                        </span>
                        <h4 className="font-bold text-sm text-textMain leading-snug">{rec.titulo || rec.accion}</h4>
                      </div>
                      <p className="text-sm text-textMuted leading-relaxed mb-3">{rec.descripcion || rec.detalle}</p>
                      {rec.impacto_estimado && (
                        <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 text-xs font-medium mb-3">
                          <ChevronRightIcon className="w-3.5 h-3.5" />
                          <span>Impacto estimado: {rec.impacto_estimado}</span>
                        </div>
                      )}
                      {rec.kpis_relacionados?.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {rec.kpis_relacionados.map((kpi: string, j: number) => (
                            <span key={j} className="bg-primary/10 text-primary text-[10px] font-bold px-2 py-0.5 rounded-full">{kpi}</span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* === HISTORIAL DE ALERTAS (no invasivo) === */}
            {notifHistory.length > 0 && (
              <div>
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <HistoryIcon className="w-4 h-4 text-slate-400" />
                    <h2 className="text-sm font-semibold text-textMuted">Historial de Alertas</h2>
                    <span className="text-[10px] bg-slate-100 dark:bg-slate-800 text-slate-500 px-2 py-0.5 rounded-full font-bold">{notifHistory.length}</span>
                  </div>
                  <button
                    onClick={clearHistory}
                    className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-red-400 transition-colors"
                  >
                    <Trash2Icon className="w-3.5 h-3.5" />
                    Limpiar historial
                  </button>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-slate-700/60 overflow-hidden divide-y divide-slate-100 dark:divide-slate-800">
                  {notifHistory.slice(0, 20).map((item: any, i: number) => (
                    <div key={i} className="flex items-start gap-3 px-4 py-3 bg-white dark:bg-surface/40 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                      <div className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 shrink-0 mt-0.5">
                        <ClockIcon className="w-3.5 h-3.5 text-slate-400" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-semibold text-textMuted truncate">{item.titulo}</p>
                        {item.mensaje && <p className="text-[11px] text-slate-400 mt-0.5 truncate">{item.mensaje}</p>}
                      </div>
                      <span className="text-[10px] text-slate-400 shrink-0">
                        {item.archived_at ? new Date(item.archived_at).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : ''}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* --- MODAL TODAS LAS METRICAS --- */}
      <AnimatePresence>
        {isAllMetricsModalOpen && (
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
                    <BarChart3Icon className="w-6 h-6 text-primary" />
                  </div>
                  <div>
                    <h2 className="text-xl font-bold text-slate-800">Métricas vs Objetivos Corporativos</h2>
                    <p className="text-sm text-slate-500">Listado completo de indicadores clave y su estado de cumplimiento.</p>
                  </div>
                </div>
                <button 
                  onClick={() => setIsAllMetricsModalOpen(false)}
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
                        <th className="text-left py-3.5 px-6 font-semibold text-textMuted text-xs uppercase tracking-wider sticky top-0 bg-slate-50">Métrica</th>
                        <th className="text-left py-3.5 px-6 font-semibold text-textMuted text-xs uppercase tracking-wider sticky top-0 bg-slate-50">Valor Actual</th>
                        <th className="text-left py-3.5 px-6 font-semibold text-textMuted text-xs uppercase tracking-wider sticky top-0 bg-slate-50">Objetivo</th>
                        <th className="text-center py-3.5 px-6 font-semibold text-textMuted text-xs uppercase tracking-wider sticky top-0 bg-slate-50">Estado</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {metricsTable.map((row, i) => (
                        <tr key={i} className="hover:bg-slate-50/50 transition-colors">
                          <td className="py-3.5 px-6 font-medium text-textMain">{row.metric}</td>
                          <td className="py-3.5 px-6 font-bold text-textMain">
                            {row.target !== '—' ? (
                              <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold ${row.met ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>
                                {row.current}
                              </span>
                            ) : (
                              row.current
                            )}
                          </td>
                          <td className="py-3.5 px-6 text-textMuted">{row.target}</td>
                          <td className="py-3.5 px-6 text-center">
                            {row.target === '—' ? (
                              <span className="inline-flex items-center gap-1 bg-slate-100 text-slate-500 text-xs font-medium px-2.5 py-1 rounded-full">
                                <BarChart3Icon className="w-3 h-3" /> Referencia
                              </span>
                            ) : row.met ? (
                              <span className="inline-flex items-center gap-1 bg-emerald-100 text-emerald-700 text-xs font-bold px-2.5 py-1 rounded-full">
                                <CheckCircle2Icon className="w-3 h-3" /> Cumple
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 bg-red-100 text-red-700 text-xs font-bold px-2.5 py-1 rounded-full">
                                <AlertTriangleIcon className="w-3 h-3" /> No Cumple
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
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
