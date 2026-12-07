import API_URL from '../config/api';
import React, { useState, useEffect, useCallback } from 'react';
import { AppLayout } from '../components/AppLayout';

import { useAuth } from '../contexts/AuthContext';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useToast } from '../components/Toast';
import { motion, AnimatePresence } from 'framer-motion';
import {
  UploadCloudIcon, RefreshCwIcon, TrashIcon,
  BarChart3Icon, AlertTriangleIcon, XIcon,
  FileTextIcon, SparklesIcon, LayersIcon,
  PlusIcon, DownloadIcon, FolderOpenIcon,
  UsersIcon, WrenchIcon, PackageIcon, ShieldCheckIcon,
  BookOpenIcon, ZapIcon, FactoryIcon, DollarSignIcon,
  TruckIcon, TargetIcon, HeartPulseIcon, FileBarChart2Icon,
  Loader2Icon, PresentationIcon, TrendingUp, PencilIcon,
} from 'lucide-react';

import {
  BarChart, Bar, LineChart, Line, PieChart, Pie, Cell,
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Legend, ComposedChart,
  RadarChart, Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis,
  ReferenceLine,
} from 'recharts';

import { EnterpriseChart } from '../components/modules/EnterpriseChart';
import { KpiCard } from '../components/modules/KpiCard';
import { RankingTable } from '../components/modules/RankingTable';
import { SmartDataView } from '../components/modules/SmartDataView';
import type { ModuleConfigUI, RankingConfig, AlertaConfig } from '../types/modules';
import { DOMAIN_COLORS } from '../types/modules';

// ─── Paleta neutra de acento ──────────────────────────────────────────────────
const PALETTE = [
  '#6366f1', '#0ea5e9', '#10b981', '#f59e0b',
  '#ef4444', '#8b5cf6', '#ec4899', '#14b8a6',
  '#f97316', '#84cc16', '#06b6d4', '#a78bfa',
];

// ─── Helpers ──────────────────────────────────────────────────────────────────
function fmtNum(v: number): string {
  if (Math.abs(v) >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (Math.abs(v) >= 1_000)     return `${(v / 1_000).toFixed(1)}K`;
  return v.toLocaleString('es-AR', { maximumFractionDigits: 2 });
}

// ─── Tooltip premium ─────────────────────────────────────────────────────────
const PremiumTooltip = ({ active, payload, label }: any) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-surface/95 backdrop-blur-xl border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2.5 shadow-2xl text-xs">
      <p className="font-bold text-textMuted mb-1.5 uppercase tracking-wider">{label}</p>
      {payload.map((p: any, i: number) => (
        <p key={i} className="font-black text-textMain" style={{ color: p.color }}>
          {fmtNum(Number(p.value))} {p.unit || ''}
        </p>
      ))}
    </div>
  );
};

// ─── (KpiCard, TrendBadge, DynamicChart) → importados desde components/modules/ ──



// ─── Descarga de reporte Excel (.xlsx) ─────────────────────────────────────────
async function downloadExcel(origen: string, apiFetchFn: typeof fetch, errorToast: (title: string, msg?: string) => void) {
  try {
    const res = await apiFetchFn(`${API_URL}/api/dynamic/excel/${encodeURIComponent(origen)}` as any);
    if (!res.ok) throw new Error('Error al generar archivo Excel');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${origen}_${new Date().toISOString().split('T')[0]}.xlsx`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  } catch (e: any) {
    errorToast('Error al descargar', 'Error al descargar Excel: ' + (e?.message || 'desconocido'));
  }
}

// ─── Descarga de reporte CSV ──────────────────────────────────────────────────
async function downloadCSV(origen: string, apiFetchFn: typeof fetch, errorToast: (title: string, msg?: string) => void) {
  try {
    const res = await apiFetchFn(`${API_URL}/api/dynamic/csv/${encodeURIComponent(origen)}` as any);
    if (!res.ok) throw new Error('Error al generar CSV');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${origen}_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  } catch (e: any) {
    errorToast('Error al descargar', 'Error al descargar CSV: ' + (e?.message || 'desconocido'));
  }
}

// ─── Module style helpers ─────────────────────────────────────────────────────
type ModuleStyle = { icon: React.ElementType; color: string; bg: string; border: string };
function getModuleStyle(origen: string): ModuleStyle {
  const name = origen.toLowerCase();
  if (name.includes('asistencia') || name.includes('personal'))
    return { icon: UsersIcon, color: '#6366f1', bg: 'bg-indigo-500/10', border: 'border-indigo-500/20' };
  if (name.includes('rrhh') || name.includes('recursos'))
    return { icon: HeartPulseIcon, color: '#8b5cf6', bg: 'bg-violet-500/10', border: 'border-violet-500/20' };
  if (name.includes('venta') || name.includes('comercial'))
    return { icon: TargetIcon, color: '#0ea5e9', bg: 'bg-sky-500/10', border: 'border-sky-500/20' };
  if (name.includes('logistic') || name.includes('distribuc'))
    return { icon: TruckIcon, color: '#10b981', bg: 'bg-emerald-500/10', border: 'border-emerald-500/20' };
  if (name.includes('mant'))
    return { icon: WrenchIcon, color: '#f59e0b', bg: 'bg-amber-500/10', border: 'border-amber-500/20' };
  if (name.includes('inventario') || name.includes('stock'))
    return { icon: PackageIcon, color: '#06b6d4', bg: 'bg-cyan-500/10', border: 'border-cyan-500/20' };
  if (name.includes('calidad'))
    return { icon: ShieldCheckIcon, color: '#22c55e', bg: 'bg-green-500/10', border: 'border-green-500/20' };
  if (name.includes('contab') || name.includes('finanz'))
    return { icon: DollarSignIcon, color: '#10b981', bg: 'bg-emerald-500/10', border: 'border-emerald-500/20' };
  if (name.includes('produc') || name.includes('operac'))
    return { icon: FactoryIcon, color: '#6366f1', bg: 'bg-indigo-500/10', border: 'border-indigo-500/20' };
  if (name.includes('energ'))
    return { icon: ZapIcon, color: '#f59e0b', bg: 'bg-amber-500/10', border: 'border-amber-500/20' };
  return { icon: LayersIcon, color: '#6366f1', bg: 'bg-indigo-500/10', border: 'border-indigo-500/20' };
}
function capitalizeModuleName(name: string): string {
  return name.split(/[\s_-]+/).map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}

// ─── Página principal ─────────────────────────────────────────────────────────
export function DepartamentosPage() {
  const { apiFetch, activeTenant } = useAuth();
  const { error, info } = useToast();
  const navigate = useNavigate();

  const [origenes,      setOrigenes]      = useState<any[]>([]);
  const [activeOrigen,  setActiveOrigen]  = useState<string | null>(null);
  const [datosActivos,  setDatosActivos]  = useState<any[]>([]);
  const [loading,       setLoading]       = useState(true);
  const [datosLoading,  setDatosLoading]  = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);
  const [reportLoading, setReportLoading] = useState(false);
  const [searchParams] = useSearchParams();

  // Estado para renombrar módulo
  const [renamingOrigen, setRenamingOrigen] = useState<string | null>(null);
  const [renameValue,    setRenameValue]    = useState('');
  const [renameLoading,  setRenameLoading]  = useState(false);

  const startRename = (origen: string, currentName: string) => {
    setRenamingOrigen(origen);
    setRenameValue(currentName);
  };

  const submitRename = async () => {
    if (!renamingOrigen || !renameValue.trim()) return;
    setRenameLoading(true);
    try {
      const res = await apiFetch(
        `${API_URL}/api/dynamic/origenes/${encodeURIComponent(renamingOrigen)}/rename`,
        { method: 'PATCH', body: JSON.stringify({ nombre_display: renameValue.trim() }) }
      );
      if (res.ok) {
        setOrigenes(prev => prev.map(o =>
          o.origen === renamingOrigen ? { ...o, nombre_display: renameValue.trim() } : o
        ));
      }
    } catch { /* noop */ } finally {
      setRenamingOrigen(null);
      setRenameLoading(false);
    }
  };

  const generateReport = async (origen: string) => {
    setReportLoading(true);
    try {
      const res = await apiFetch(`${API_URL}/api/dynamic/report/${encodeURIComponent(origen)}`);
      if (!res.ok) throw new Error(await res.text());
      const { content, nombre, kpis: reportKpis } = await res.json();

      const html2pdf = (await import('html2pdf.js' as any)).default;

      // ─── Sección de KPIs calculados ────────────────────────────────────────
      const kpisHtml = reportKpis && reportKpis.length > 0
        ? `<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin:24px 0;">
            ${reportKpis.slice(0, 6).map((kpi: any) => `
              <div style="background:#f8faff;border:1.5px solid #e0e7ff;border-radius:12px;padding:14px;text-align:center;">
                <p style="font-size:9px;font-weight:700;color:#6366f1;text-transform:uppercase;letter-spacing:1px;margin:0 0 6px;">${kpi.nombre || kpi.columna || ''}</p>
                <p style="font-size:22px;font-weight:900;color:#0f172a;margin:0;">${
                  typeof kpi.valor === 'number'
                    ? kpi.valor.toLocaleString('es-AR')
                    : (kpi.tipo || '—')
                }</p>
                ${kpi.unidad ? `<p style="font-size:9px;color:#64748b;margin:4px 0 0;">${kpi.unidad}</p>` : ''}
              </div>`).join('')}
           </div>` : '';

      // ─── Alertas críticas desde configUI ────────────────────────────────────
      const alertasData = (configUI as any).alertas_datos?.filter((a: any) => a.severidad !== 'info') || [];
      const alertasHtml = alertasData.length > 0
        ? `<div style="margin:20px 0;">
            <p style="font-size:11px;font-weight:700;color:#ef4444;text-transform:uppercase;letter-spacing:1px;margin:0 0 10px;">⚠ Alertas Detectadas</p>
            ${alertasData.map((a: any) => `
              <div style="display:flex;gap:10px;padding:10px 14px;border-radius:8px;margin-bottom:8px;background:${a.severidad === 'critico' ? '#fef2f2' : '#fffbeb'};border:1px solid ${a.severidad === 'critico' ? '#fecaca' : '#fde68a'};">
                <span style="font-size:14px;">${a.severidad === 'critico' ? '🚨' : '⚠️'}</span>
                <p style="font-size:11px;color:#374151;margin:0;line-height:1.5;">${a.mensaje}</p>
              </div>`).join('')}
           </div>` : '';

      // ─── Markdown → HTML ─────────────────────────────────────────────────────
      const mdHtml = content
        .replace(/^## (.+)$/gm, '<h2 style="font-size:16px;font-weight:800;color:#0f172a;margin:24px 0 8px;border-bottom:2px solid #6366f1;padding-bottom:6px;">$1</h2>')
        .replace(/^### (.+)$/gm, '<h3 style="font-size:13px;font-weight:700;color:#1e293b;margin:18px 0 6px;padding-left:10px;border-left:3px solid #6366f1;">$1</h3>')
        .replace(/^\d+\. (.+)$/gm, '<li style="margin:5px 0 5px 20px;color:#334155;font-size:11.5px;line-height:1.6;">$1</li>')
        .replace(/^- (.+)$/gm, '<li style="margin:4px 0 4px 20px;color:#334155;font-size:11.5px;">$1</li>')
        .replace(/\*\*(.+?)\*\*/g, '<strong style="color:#0f172a;">$1</strong>')
        .replace(/^(?!<[hl]|<li)(.+)$/gm, (m: string) =>
          m.trim() ? `<p style="margin:6px 0;line-height:1.75;color:#475569;font-size:11.5px;">${m}</p>` : '');

      const wrapper = document.createElement('div');
      wrapper.innerHTML = `
        <div style="font-family:'Segoe UI',Arial,sans-serif;padding:48px 40px;max-width:800px;color:#0f172a;">
          <!-- Portada -->
          <div style="background:linear-gradient(135deg,#4f46e5 0%,#7c3aed 100%);padding:36px 40px;border-radius:16px;margin-bottom:32px;position:relative;overflow:hidden;">
            <div style="position:absolute;top:-30px;right:-30px;width:140px;height:140px;background:rgba(255,255,255,0.08);border-radius:50%;"></div>
            <p style="color:rgba(255,255,255,0.65);font-size:10px;text-transform:uppercase;letter-spacing:2px;margin:0 0 10px;font-weight:600;">BizLens AI — Reporte Ejecutivo</p>
            <h1 style="color:#fff;font-size:30px;font-weight:900;margin:0 0 12px;line-height:1.2;">${nombre}</h1>
            <p style="color:rgba(255,255,255,0.75);font-size:11px;margin:0;">Generado: ${new Date().toLocaleDateString('es-AR', { day: '2-digit', month: 'long', year: 'numeric' })} · Datos reales via RAG</p>
          </div>

          <!-- KPIs -->
          ${kpisHtml}

          <!-- Alertas -->
          ${alertasHtml}

          <!-- Contenido del reporte -->
          <div style="margin-top:8px;">
            ${mdHtml}
          </div>

          <!-- Footer -->
          <div style="margin-top:40px;padding-top:16px;border-top:1px solid #e2e8f0;display:flex;justify-content:space-between;align-items:center;">
            <p style="font-size:9px;color:#94a3b8;margin:0;">BizLens AI · Sistema de Business Intelligence</p>
            <p style="font-size:9px;color:#94a3b8;margin:0;">Análisis generado con arquitectura RAG · Datos reales</p>
          </div>
        </div>`;

      document.body.appendChild(wrapper);
      await html2pdf().set({
        margin: [8, 10, 8, 10] as [number, number, number, number],
        filename: `reporte_${origen}_${new Date().toISOString().slice(0, 10)}.pdf`,
        image:     { type: 'jpeg', quality: 0.98 },
        html2canvas: { scale: 2, useCORS: true, letterRendering: true },
        jsPDF:     { unit: 'mm', format: 'a4', orientation: 'portrait' },
      }).from(wrapper).save();
      document.body.removeChild(wrapper);
    } catch (e: any) {
      error('Error al generar reporte', e?.message || 'Error desconocido');
    } finally {
      setReportLoading(false);
    }
  };


  const loadOrigenes = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch(`${API_URL}/api/dynamic/origenes`);
      if (res.ok) {
        const data = await res.json();
        setOrigenes(data);
        setActiveOrigen(prev => !prev && data.length > 0 ? data[0].origen : prev);
      }
    } catch { /* noop */ }
    setLoading(false);
  }, [apiFetch]);

  const loadDatos = useCallback(async (origen: string) => {
    setDatosLoading(true);
    try {
      const res = await apiFetch(`${API_URL}/api/dynamic/datos/${encodeURIComponent(origen)}`);
      if (res.ok) {
        const d = await res.json();
        setDatosActivos(d.datos || []);
      }
    } catch { /* noop */ }
    setDatosLoading(false);
  }, [apiFetch]);

  useEffect(() => { loadOrigenes(); }, [loadOrigenes, activeTenant?.id]);
  useEffect(() => { if (activeOrigen) loadDatos(activeOrigen); }, [activeOrigen, loadDatos]);

  // Pre-seleccionar módulo si viene desde URL query param ?origen=xxx
  useEffect(() => {
    if (!origenes.length) return;
    const preselect = searchParams.get('origen');
    if (preselect && origenes.some((o: any) => o.origen === preselect)) {
      setActiveOrigen(preselect);
    }
  }, [origenes, searchParams]);

  const [historico, setHistorico] = React.useState<any>(null);
  const [historicoExpanded, setHistoricoExpanded] = React.useState(false);
  const [historicoType, setHistoricoType] = React.useState<'composed' | 'bar' | 'line'>('composed');
  const HISTORICO_TYPES: Array<'composed' | 'bar' | 'line'> = ['composed', 'bar', 'line'];

  // ── Company parameters (loaded once, applied to all modules) ──────────────
  const [empresaParams, setEmpresaParams] = React.useState<Record<string, unknown>>({});
  React.useEffect(() => {
    apiFetch(`${API_URL}/api/parametros/resumen`)
      .then(r => r.ok ? r.json() : {})
      .then(d => setEmpresaParams(d || {}))
      .catch(() => {});
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!activeOrigen) return;
    apiFetch(`${API_URL}/api/dynamic/historico/${encodeURIComponent(activeOrigen)}`)
      .then(r => r.ok ? r.json() : null)
      .then(d => setHistorico(d))
      .catch(() => {});
  }, [activeOrigen, apiFetch]);


  const confirmDelete = async () => {
    if (!deleteConfirm) return;
    const origen = deleteConfirm;
    setDeleteConfirm(null);
    await apiFetch(`${API_URL}/api/dynamic/origen/${encodeURIComponent(origen)}`, { method: 'DELETE' });
    setOrigenes(prev => prev.filter(o => o.origen !== origen));
    if (activeOrigen === origen) { setActiveOrigen(null); setDatosActivos([]); }
  };

  const activeData  = React.useMemo(
    () => origenes.find(o => o.origen === activeOrigen),
    [origenes, activeOrigen]
  );
  const configUI    = activeData?.config_ui || {};
  const configCharts = React.useMemo(() => (configUI as ModuleConfigUI).charts || [], [configUI]);
  const kpis        = React.useMemo(() => (configUI as ModuleConfigUI).kpis   || [], [configUI]);
  const dominio = (configUI as ModuleConfigUI).dominio || 'otro';
  const moduleColor = DOMAIN_COLORS[dominio] || '#6366f1';

  // ── param_mappings: user-validated KPI → param links ────────────────────────────
  // MUST be after activeData — reads config_ui.param_mappings
  const [localMappings, setLocalMappings] = React.useState<Record<string, string>>({});
  React.useEffect(() => {
    const saved = (activeData?.config_ui as any)?.param_mappings;
    setLocalMappings(saved && typeof saved === 'object' ? { ...saved } : {});
  }, [activeData]);

  const handleParamMap = React.useCallback(async (kpiNombre: string, paramKey: string | null) => {
    if (!activeOrigen) return;
    setLocalMappings(prev => {
      const next = { ...prev };
      if (paramKey === null) delete next[kpiNombre];
      else next[kpiNombre] = paramKey;
      return next;
    });
    try {
      await apiFetch(
        `${API_URL}/api/dynamic/param-mapping/${encodeURIComponent(activeOrigen)}`,
        { method: 'PUT', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ kpi_nombre: kpiNombre, param_key: paramKey }) }
      );
    } catch { /* optimistic — ignore errors */ }
  }, [activeOrigen, apiFetch]);

  // Auto-chart: si no hay charts de la IA O todos están vacíos, generarlos desde los datos
  const charts = React.useMemo(() => {
    if (configCharts.length > 0) return configCharts;
    if (!datosActivos.length) return [];

    const cols = Object.keys(datosActivos[0]);
    const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[\s_-]+/g, '');

    // Clasificar columnas en numéricas y categóricas
    const numCols = cols.filter(c => {
      const vals = datosActivos.slice(0, 20).map(r => parseFloat(String(r[c] ?? '')));
      return vals.filter(v => !isNaN(v)).length >= Math.floor(vals.length * 0.5);
    });
    const catCols = cols.filter(c => {
      if (numCols.includes(c)) return false;
      const uniq = new Set(datosActivos.slice(0, 50).map(r => String(r[c] ?? '')).filter(Boolean));
      return uniq.size >= 2 && uniq.size <= 30;
    });

    // Detectar columna de fecha
    const dateCols = cols.filter(c => {
      const name = norm(c);
      return name.includes('fecha') || name.includes('date') || name.includes('mes') || name.includes('anio') || name.includes('periodo');
    });

    const autoCharts: any[] = [];
    const usedNumCols = new Set<string>();

    // Chart 1: Bar - primera col categórica × primer métrica numérica
    if (catCols.length > 0 && numCols.length > 0) {
      const xKey = catCols[0];
      const dataKey = numCols.find(c => !usedNumCols.has(c)) || numCols[0];
      usedNumCols.add(dataKey);
      autoCharts.push({
        type: 'bar',
        title: `${dataKey} por ${xKey}`,
        xKey,
        dataKey,
        agregacion: 'sum',
        descripcion: `Distribución de ${dataKey} agrupado por ${xKey}.`,
        insight_ai: null,
        prioridad: 1,
      });
    }

    // Chart 2: Donut - segunda col categórica × segunda métrica O proporción
    if (catCols.length > 0 && numCols.length > 1) {
      const xKey = catCols[Math.min(1, catCols.length - 1)];
      const dataKey = numCols.find(c => !usedNumCols.has(c)) || numCols[1];
      usedNumCols.add(dataKey);
      autoCharts.push({
        type: 'donut',
        title: `Distribución de ${dataKey}`,
        xKey,
        dataKey,
        agregacion: 'sum',
        descripcion: `Proporción de ${dataKey} por ${xKey}.`,
        insight_ai: null,
        prioridad: 2,
      });
    }

    // Chart 3: Line - si hay col de fecha × métrica
    if (dateCols.length > 0 && numCols.length > 0) {
      const xKey = dateCols[0];
      const dataKey = numCols.find(c => !usedNumCols.has(c)) || numCols[0];
      usedNumCols.add(dataKey);
      autoCharts.push({
        type: 'line',
        title: `Evolución de ${dataKey}`,
        xKey,
        dataKey,
        agregacion: 'sum',
        descripcion: `Tendencia temporal de ${dataKey}.`,
        insight_ai: null,
        prioridad: 3,
      });
    }

    // Chart 4: Bar horizontal - ranking si hay col de nombre/entidad
    if (catCols.length > 0 && numCols.length > 0 && autoCharts.length < 3) {
      const entityCol = catCols.find(c => {
        const n = norm(c);
        return n.includes('nombre') || n.includes('empleado') || n.includes('sector') || n.includes('area');
      }) || catCols[catCols.length - 1];
      const dataKey = numCols.find(c => !usedNumCols.has(c)) || numCols[0];
      usedNumCols.add(dataKey);
      if (entityCol !== autoCharts[0]?.xKey || dataKey !== autoCharts[0]?.dataKey) {
        autoCharts.push({
          type: 'bar_horizontal',
          title: `Ranking de ${dataKey} por ${entityCol}`,
          xKey: entityCol,
          dataKey,
          agregacion: 'sum',
          descripcion: `Ranking de los registros con mayor ${dataKey}.`,
          insight_ai: null,
          prioridad: 4,
        });
      }
    }

    return autoCharts;
  }, [configCharts, datosActivos]);


  const totalRegistros = React.useMemo(
    () => origenes.reduce((s, o) => s + (o.registros || 0), 0),
    [origenes]
  );

  return (
    <AppLayout breadcrumb="Módulos Empresariales">
      <div className="flex flex-col gap-6 max-w-7xl mx-auto pb-14">

        {/* ── Header ─────────────────────────────────────────────────────────── */}
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-indigo-600 via-violet-600 to-purple-700 p-7 shadow-2xl shadow-indigo-500/20">
          <div className="absolute -top-12 -right-12 w-52 h-52 bg-white/10 rounded-full blur-3xl pointer-events-none" />
          <div className="absolute bottom-0 left-20 w-36 h-36 bg-white/5 rounded-full blur-2xl pointer-events-none" />

          <div className="relative flex flex-col sm:flex-row items-start sm:items-center justify-between gap-5">
            <div className="flex items-center gap-4">
              <div className="w-14 h-14 bg-white/15 backdrop-blur rounded-2xl flex items-center justify-center shrink-0 ring-1 ring-white/20">
                <LayersIcon className="w-7 h-7 text-white" />
              </div>
              <div>
                <h1 className="text-2xl font-black text-white">Módulos Empresariales</h1>
                <p className="text-indigo-200 text-sm mt-0.5">
                  Los archivos subidos en <strong className="text-white">Ingesta de Datos</strong> aparecen aquí con dashboards generados automáticamente por IA.
                </p>
              </div>
            </div>

            {origenes.length > 0 && (
              <div className="flex items-center gap-5 bg-white/10 backdrop-blur rounded-2xl px-5 py-3 ring-1 ring-white/15 shrink-0">
                <div className="text-center">
                  <p className="text-2xl font-black text-white">{origenes.length}</p>
                  <p className="text-[10px] text-indigo-200 font-semibold uppercase tracking-wider">Módulos</p>
                </div>
                <div className="w-px h-8 bg-white/20" />
                <div className="text-center">
                  <p className="text-2xl font-black text-white">{totalRegistros.toLocaleString()}</p>
                  <p className="text-[10px] text-indigo-200 font-semibold uppercase tracking-wider">Registros</p>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* ── Toolbar ─────────────────────────────────────────────────────────── */}
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <button
            onClick={loadOrigenes}
            className="flex items-center gap-2 px-4 py-2 text-sm font-semibold text-textMuted hover:text-textMain border border-slate-200 dark:border-slate-700 rounded-xl transition-colors hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <RefreshCwIcon className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /> Actualizar
          </button>

          <div className="flex items-center gap-2">
            {/* Subir archivo → va directo a Ingesta de Datos */}
            <button
              onClick={() => navigate('/ingesta', { state: { autoOpenFilePicker: true } })}
              className="flex items-center gap-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold rounded-xl transition-all shadow-lg shadow-indigo-500/25"
            >
              <UploadCloudIcon className="w-4 h-4" />
              Ingestar nuevo archivo
            </button>

            {/* Ver archivos guardados */}
            <button
              onClick={() => navigate('/archivos')}
              className="flex items-center gap-2 px-4 py-2.5 text-sm font-bold text-textMuted hover:text-textMain border border-slate-200 dark:border-slate-700 rounded-xl transition-colors hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <FolderOpenIcon className="w-4 h-4" />
              Ver archivos
            </button>
          </div>
        </div>

        {/* ── Contenido ───────────────────────────────────────────────────────── */}
        {loading ? (
          <div className="flex items-center justify-center py-32">
            <div className="flex flex-col items-center gap-4">
              <div className="w-12 h-12 border-4 border-indigo-200 border-t-indigo-600 rounded-full animate-spin" />
              <p className="text-sm text-textMuted">Cargando módulos...</p>
            </div>
          </div>

        ) : origenes.length === 0 ? (
          <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }}
            className="text-center py-28 bg-white dark:bg-surface border border-slate-200 dark:border-slate-800 rounded-3xl">
            <div className="w-24 h-24 bg-indigo-50 dark:bg-indigo-900/20 rounded-3xl flex items-center justify-center mx-auto mb-6">
              <LayersIcon className="w-12 h-12 text-indigo-400" />
            </div>
            <h3 className="text-xl font-black text-textMain mb-2">Sin módulos aún</h3>
            <p className="text-sm text-textMuted max-w-sm mx-auto mb-8 leading-relaxed">
              Subí un Excel desde <strong>Ingesta de Datos</strong> — RRHH, Logística, Ventas, Producción — y el motor ETL con IA generará automáticamente KPIs, gráficos y conclusiones acá.
            </p>
            <button
              onClick={() => navigate('/ingesta', { state: { autoOpenFilePicker: true } })}
              className="inline-flex items-center gap-2 px-8 py-3.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-2xl transition-all shadow-xl shadow-indigo-500/30"
            >
              <UploadCloudIcon className="w-5 h-5" /> Ir a Ingesta de Datos
            </button>
          </motion.div>

        ) : (
          <div className="flex flex-col gap-6">

            {/* ── Tabs de módulos (sin emojis, sin colores por módulo) ─────── */}
            <div className="flex items-center gap-2 flex-wrap border-b border-slate-200 dark:border-slate-800 pb-3">
              {origenes.map((o) => {
                const isActive = activeOrigen === o.origen;
                const mStyle = getModuleStyle(o.origen);
                const ModIcon = mStyle.icon;
                return (
                  <button
                    key={o.origen}
                    onClick={() => setActiveOrigen(o.origen)}
                    className={`group relative flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold transition-all ${
                      isActive
                        ? 'bg-indigo-600 text-white shadow-md shadow-indigo-500/25'
                        : 'text-textMuted hover:text-textMain hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <ModIcon className="w-3.5 h-3.5 shrink-0" style={{ color: isActive ? 'white' : mStyle.color }} />
                    <span>{o.nombre_display || capitalizeModuleName(o.origen)}</span>
                    <span className={`text-[10px] font-black px-1.5 py-0.5 rounded-md ${
                      isActive ? 'bg-white/20 text-white' : 'bg-slate-100 dark:bg-slate-700 text-textMuted'
                    }`}>
                      {(o.registros || 0).toLocaleString()}
                    </span>
                    {/* Botón eliminar al hover */}
                    <div
                      role="button"
                      onClick={e => { e.stopPropagation(); setDeleteConfirm(o.origen); }}
                      className={`opacity-0 group-hover:opacity-100 p-0.5 rounded transition-opacity ml-0.5 ${
                        isActive ? 'text-white/60 hover:text-white' : 'text-textMuted hover:text-red-500'
                      }`}
                    >
                      <XIcon className="w-3 h-3" />
                    </div>
                  </button>
                );
              })}

              <button
                onClick={() => navigate('/ingesta', { state: { autoOpenFilePicker: true } })}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-bold text-indigo-600 dark:text-indigo-400 border border-dashed border-indigo-300 dark:border-indigo-700 hover:bg-indigo-50 dark:hover:bg-indigo-900/20 transition-colors"
              >
                <PlusIcon className="w-4 h-4" /> Agregar
              </button>
            </div>

            {/* ── Panel del módulo activo ───────────────────────────────────── */}
            {activeOrigen && (
              <AnimatePresence mode="wait">
                <motion.div
                  key={activeOrigen}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.2 }}
                  className="flex flex-col gap-6"
                >
                  {/* Encabezado del módulo */}
                  <div className="flex items-start justify-between gap-4 flex-wrap">
                    <div className="flex items-start gap-3">
                      {(() => {
                        const ms = getModuleStyle(activeOrigen);
                        const HeaderIcon = ms.icon;
                        return (
                          <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${ms.bg} ${ms.border}`}>
                            <HeaderIcon className="w-5 h-5" style={{ color: ms.color }} />
                          </div>
                        );
                      })()}
                      <div>
                        {renamingOrigen === activeOrigen ? (
                          <div className="flex items-center gap-2">
                            <input
                              autoFocus
                              value={renameValue}
                              onChange={e => setRenameValue(e.target.value)}
                              onKeyDown={e => { if (e.key === 'Enter') submitRename(); if (e.key === 'Escape') setRenamingOrigen(null); }}
                              className="text-xl font-black bg-transparent border-b-2 border-primary outline-none text-textMain w-64"
                            />
                            <button onClick={submitRename} disabled={renameLoading} className="px-3 py-1 text-xs font-bold bg-primary text-white rounded-lg hover:bg-primary/90 transition-colors">
                              {renameLoading ? '...' : 'Guardar'}
                            </button>
                            <button onClick={() => setRenamingOrigen(null)} className="px-3 py-1 text-xs font-bold text-textMuted border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors">
                              Cancelar
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2">
                            <h2 className="text-xl font-black text-textMain">{activeData?.nombre_display || capitalizeModuleName(activeOrigen)}</h2>
                            <button
                              onClick={() => startRename(activeOrigen, activeData?.nombre_display || capitalizeModuleName(activeOrigen))}
                              className="p-1 rounded-lg text-textMuted hover:text-primary hover:bg-primary/10 transition-all"
                              title="Renombrar módulo"
                            >
                              <PencilIcon className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                        <p className="text-sm text-textMuted mt-1 max-w-2xl leading-relaxed">
                          {configUI.descripcion || 'Análisis generado automáticamente por el motor ETL con IA.'}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {/* Origen del archivo */}
                      {configUI.original_filename && (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-textMuted border border-slate-200 dark:border-slate-700">
                          <FileTextIcon className="w-3.5 h-3.5 shrink-0" />
                          {configUI.original_filename}
                        </span>
                      )}
                      {/* Descargar reporte CSV */}
                      {datosActivos.length > 0 && (
                        <button
                          onClick={() => downloadCSV(activeOrigen!, apiFetch as any, error)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-bold text-textMuted hover:text-textMain hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                        >
                          <DownloadIcon className="w-3.5 h-3.5" /> Descargar CSV
                        </button>
                      )}
                      {/* Generar Reporte PDF con IA (RAG) */}
                      <button
                        onClick={() => activeOrigen && generateReport(activeOrigen)}
                        disabled={reportLoading}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-xs font-bold text-white transition-colors shadow-sm shadow-indigo-500/25"
                      >
                        {reportLoading
                          ? <><Loader2Icon className="w-3.5 h-3.5 animate-spin" /> Generando...</>
                          : <><FileBarChart2Icon className="w-3.5 h-3.5" /> Generar Reporte PDF</>
                        }
                      </button>
                      {/* Exportar PPTX del módulo */}
                      {activeOrigen && (
                        <a
                          href={`${API_URL}/api/dynamic/pptx/${encodeURIComponent(activeOrigen)}`}
                          download
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-700 text-xs font-bold text-white transition-colors shadow-sm shadow-violet-500/25"
                        >
                          <PresentationIcon className="w-3.5 h-3.5" /> Exportar PPTX
                        </a>
                      )}

                    </div>
                  </div>

                  {datosLoading ? (
                    <div className="flex justify-center py-20">
                      <div className="w-10 h-10 border-4 border-indigo-100 border-t-indigo-600 rounded-full animate-spin" />
                    </div>
                  ) : (
                    <>
                      {/* Alertas inteligentes */}
                      {(configUI as ModuleConfigUI).alertas_datos?.filter((a: AlertaConfig) => a.severidad !== 'info').map((alerta: AlertaConfig, i: number) => (
                        <div key={i} className={`flex items-start gap-3 rounded-xl p-3.5 border ${
                          alerta.severidad === 'critico'
                            ? 'bg-red-500/5 border-red-500/20 text-red-600 dark:text-red-400'
                            : 'bg-amber-500/5 border-amber-500/20 text-amber-600 dark:text-amber-400'
                        }`}>
                          {alerta.severidad === 'critico'
                            ? <ShieldCheckIcon className="w-4 h-4 shrink-0 mt-0.5" />
                            : <AlertTriangleIcon className="w-4 h-4 shrink-0 mt-0.5" />}
                          <p className="text-xs leading-relaxed">{alerta.mensaje}</p>
                        </div>
                      ))}

                      {/* KPIs con sparklines */}
                      {kpis.length > 0 && (
                        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-4">
                          {kpis.map((kpi: any, i: number) => (
                            <KpiCard key={i} kpi={kpi} datos={datosActivos} color={moduleColor} index={i}
                              insight={(kpi as any).insight_ai || undefined}
                              params={empresaParams}
                              savedMapping={localMappings[(kpi as any).nombre]}
                              onMapParam={handleParamMap}
                            />
                          ))}
                        </div>
                      )}

                      {/* Conclusión IA */}
                      {configUI.conclusion_ai && (
                        <motion.div
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          transition={{ delay: 0.2 }}
                          className="bg-white dark:bg-surface border border-indigo-200 dark:border-indigo-800/50 rounded-2xl p-5 flex items-start gap-4 shadow-sm"
                        >
                          <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-900/40 flex items-center justify-center shrink-0">
                            <SparklesIcon className="w-5 h-5 text-indigo-500" />
                          </div>
                          <div>
                            <p className="text-xs font-bold text-indigo-500 uppercase tracking-wider mb-1">Análisis de BizLens AI</p>
                            <p className="text-sm text-textMain leading-relaxed">{configUI.conclusion_ai}</p>
                          </div>
                        </motion.div>
                      )}

                      {/* Recomendaciones IA */}
                      {configUI.recomendaciones && Array.isArray(configUI.recomendaciones) && configUI.recomendaciones.length > 0 && (
                        <div className="bg-white dark:bg-surface border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
                          <p className="text-xs font-bold text-textMuted uppercase tracking-wider mb-3">Recomendaciones</p>
                          <ul className="flex flex-col gap-2">
                            {configUI.recomendaciones.map((rec: string, i: number) => (
                              <li key={i} className="flex items-start gap-2 text-sm text-textMain">
                                <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-indigo-500 shrink-0" />
                                {rec}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {/* Gráficos premium */}
                      {charts.length > 0 ? (
                        <div className="flex flex-col gap-3">
                          {configCharts.length === 0 && datosActivos.length > 0 && (
                            <div className="flex items-center gap-2 px-3 py-2 bg-blue-50 dark:bg-blue-900/10 border border-blue-200 dark:border-blue-800/30 rounded-xl text-xs text-blue-700 dark:text-blue-400 font-medium">
                              <BookOpenIcon className="w-3.5 h-3.5 shrink-0" />
                              Gráficos generados automáticamente desde los datos. Re-subí el archivo para obtener gráficos optimizados por IA.
                            </div>
                          )}
                          <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
                            {charts.map((chart: any, i: number) => (
                              <EnterpriseChart key={i} chart={chart} datos={datosActivos} chartIndex={i} params={empresaParams} />
                            ))}
                          </div>
                        </div>
                      ) : datosActivos.length === 0 ? (
                        <div className="bg-white dark:bg-surface border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center">
                          <BarChart3Icon className="w-10 h-10 text-slate-300 mx-auto mb-3" />
                          <p className="text-textMuted text-sm">Sin datos cargados en este módulo.</p>
                          <p className="text-xs text-textMuted mt-1">Subí un archivo Excel desde Ingesta de Datos.</p>
                        </div>
                      ) : null}

                      {/* Rankings inteligentes */}
                      {(configUI as ModuleConfigUI).rankings && (configUI as ModuleConfigUI).rankings!.length > 0 && (
                        <div>
                          <h3 className="text-sm font-semibold text-textMain mb-3 flex items-center gap-2">
                            <TrendingUp className="w-4 h-4 text-amber-500" />
                            <span>Rankings</span>
                          </h3>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {(configUI as ModuleConfigUI).rankings!.map((ranking: RankingConfig, i: number) => (
                              <RankingTable key={i} ranking={ranking} datos={datosActivos} color={moduleColor} />
                            ))}
                          </div>
                        </div>
                      )}

                      {/* ── Comparación histórica de KPIs ───────────────────── */}
                      {configUI && (() => {
                        if (!historico?.periodos?.length || historico.periodos.length < 2) return null;

                        const kpiKeys = Object.keys(historico.periodos[0]).filter(
                          k => !['periodo', 'registros'].includes(k)
                        );
                        const agrupacion = historico.agrupado_por;
                        const esFechaReal = agrupacion === 'mes_anio' || agrupacion === 'mes_anio_autodetectado';

                        /** Shared chart renderer */
                        const HistoricoChart = ({ height }: { height: number }) => (
                          <ResponsiveContainer width="100%" height={height}>
                            {historicoType === 'line' ? (
                              <LineChart data={historico.periodos} margin={{ top: 8, right: 20, left: 0, bottom: 5 }}>
                                <CartesianGrid strokeDasharray="4 4" stroke="var(--color-border)" opacity={0.4} vertical={false} />
                                <XAxis dataKey="periodo" tick={{ fontSize: 11, fill: 'var(--color-textMuted)' }} axisLine={false} tickLine={false} />
                                <YAxis tick={{ fontSize: 11, fill: 'var(--color-textMuted)' }} axisLine={false} tickLine={false} width={48} />
                                <Tooltip content={<PremiumTooltip />} />
                                <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11 }} />
                                {kpiKeys.map((k, i) => (
                                  <Line key={k} type="monotone" dataKey={k} stroke={PALETTE[i % PALETTE.length]}
                                    strokeWidth={2.5} dot={{ r: 3, strokeWidth: 0 }} activeDot={{ r: 5 }} />
                                ))}
                              </LineChart>
                            ) : historicoType === 'bar' ? (
                              <BarChart data={historico.periodos} margin={{ top: 8, right: 20, left: 0, bottom: 5 }} barCategoryGap="25%">
                                <CartesianGrid strokeDasharray="4 4" stroke="var(--color-border)" opacity={0.4} vertical={false} />
                                <XAxis dataKey="periodo" tick={{ fontSize: 11, fill: 'var(--color-textMuted)' }} axisLine={false} tickLine={false} />
                                <YAxis tick={{ fontSize: 11, fill: 'var(--color-textMuted)' }} axisLine={false} tickLine={false} width={48} />
                                <Tooltip content={<PremiumTooltip />} />
                                <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11 }} />
                                {kpiKeys.map((k, i) => (
                                  <Bar key={k} dataKey={k} fill={PALETTE[i % PALETTE.length]} fillOpacity={0.85} radius={[5,5,0,0]} maxBarSize={44} />
                                ))}
                              </BarChart>
                            ) : (
                              <ComposedChart data={historico.periodos} margin={{ top: 8, right: 20, left: 0, bottom: 5 }} barCategoryGap="25%">
                                <CartesianGrid strokeDasharray="4 4" stroke="var(--color-border)" opacity={0.4} vertical={false} />
                                <XAxis dataKey="periodo" tick={{ fontSize: 11, fill: 'var(--color-textMuted)' }} axisLine={false} tickLine={false} />
                                <YAxis yAxisId="left" tick={{ fontSize: 11, fill: 'var(--color-textMuted)' }} axisLine={false} tickLine={false} width={48} />
                                {kpiKeys.length > 1 && (
                                  <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11, fill: 'var(--color-textMuted)' }} axisLine={false} tickLine={false} width={40} />
                                )}
                                <Tooltip content={<PremiumTooltip />} />
                                <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11 }} />
                                {kpiKeys[0] && <Bar yAxisId="left" dataKey={kpiKeys[0]} fill={PALETTE[0]} fillOpacity={0.85} radius={[5,5,0,0]} maxBarSize={44} />}
                                {kpiKeys[1] && <Line yAxisId="right" type="monotone" dataKey={kpiKeys[1]} stroke={PALETTE[1]} strokeWidth={2.5} dot={{ r: 3, fill: PALETTE[1], strokeWidth: 0 }} activeDot={{ r: 5 }} />}
                                {kpiKeys[2] && <Line yAxisId="right" type="monotone" dataKey={kpiKeys[2]} stroke={PALETTE[3]} strokeWidth={2} strokeDasharray="4 3" dot={{ r: 2.5, fill: PALETTE[3], strokeWidth: 0 }} activeDot={{ r: 4 }} />}
                              </ComposedChart>
                            )}
                          </ResponsiveContainer>
                        );

                        return (
                          <>
                            <div className="bg-white dark:bg-surface border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
                              {/* Header with toggle + expand */}
                              <div className="flex items-center gap-2 mb-3">
                                <TrendingUp className="w-4 h-4 text-indigo-500 shrink-0" />
                                <p className="text-sm font-bold text-textMain">Evolución Histórica de KPIs</p>
                                <span
                                  className={`ml-1 text-[10px] font-bold px-2 py-0.5 rounded-full cursor-help ${
                                    esFechaReal
                                      ? 'bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400'
                                      : 'bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400'
                                  }`}
                                  title={esFechaReal
                                    ? `Agrupado por fecha real usando la columna "${historico.columna_fecha}"`
                                    : 'No se detectó columna de fecha. Los registros se agruparon por lote de carga.'}
                                >
                                  {esFechaReal ? '📅 Por fecha real' : '📦 Por lote de carga'}
                                </span>
                                <span className="text-[10px] bg-slate-100 dark:bg-slate-800 text-textMuted px-2 py-0.5 rounded-full">
                                  {historico.periodos.length} períodos{historico.columna_fecha && ` · ${historico.columna_fecha}`}
                                </span>
                                <div className="ml-auto flex items-center gap-1">
                                  <button
                                    onClick={() => setHistoricoType(t => {
                                      const idx = HISTORICO_TYPES.indexOf(t);
                                      return HISTORICO_TYPES[(idx + 1) % HISTORICO_TYPES.length];
                                    })}
                                    className="p-1.5 rounded-lg text-textMuted hover:text-textMain hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                                    title={`Vista: ${historicoType} → siguiente`}
                                  >
                                    <BarChart3Icon className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    onClick={() => setHistoricoExpanded(true)}
                                    className="p-1.5 rounded-lg text-textMuted hover:text-textMain hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                                    title="Expandir gráfico"
                                  >
                                    <PresentationIcon className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                              {!esFechaReal && (
                                <div className="flex items-start gap-3 mb-3 px-3 py-3 bg-amber-50/70 dark:bg-amber-900/10 border border-amber-200/60 dark:border-amber-700/30 rounded-xl">
                                  <AlertTriangleIcon className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                                  <div>
                                    <p className="text-xs font-semibold text-amber-700 dark:text-amber-300 mb-0.5">Sin columna de fecha detectada</p>
                                    <p className="text-[11px] text-amber-600/80 dark:text-amber-400/80 leading-relaxed">
                                      Los datos se agrupan por lote de carga. Para ver la <strong>evolución temporal real</strong> el archivo debe incluir una columna con nombre <strong>"Fecha"</strong>, <strong>"Período"</strong> o <strong>"Mes"</strong>.
                                    </p>
                                  </div>
                                </div>
                              )}
                              {esFechaReal && agrupacion === 'mes_anio_autodetectado' && (
                                <p className="text-[10px] text-emerald-600 dark:text-emerald-400 mb-3 pl-6">
                                  Columna de fecha detectada automáticamente: <strong>{historico.columna_fecha}</strong>
                                </p>
                              )}
                              <HistoricoChart height={260} />
                            </div>

                            {/* ── Expand Modal ── */}
                            <AnimatePresence>
                              {historicoExpanded && (
                                <div className="fixed inset-0 z-50 flex items-start justify-center p-4 md:p-8 pt-8">
                                  <motion.div
                                    initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                                    className="absolute inset-0 bg-black/70 backdrop-blur-sm"
                                    onClick={() => setHistoricoExpanded(false)}
                                  />
                                  <motion.div
                                    initial={{ opacity: 0, scale: 0.95, y: 16 }}
                                    animate={{ opacity: 1, scale: 1, y: 0 }}
                                    exit={{ opacity: 0, scale: 0.95, y: 16 }}
                                    transition={{ type: 'spring', damping: 25, stiffness: 300 }}
                                    className="relative w-full max-w-5xl bg-surface border border-border rounded-2xl shadow-2xl flex flex-col"
                                    style={{ maxHeight: '88vh' }}
                                  >
                                    <div className="flex items-center gap-3 px-6 pt-6 pb-4 border-b border-border flex-none">
                                      <TrendingUp className="w-5 h-5 text-indigo-500 shrink-0" />
                                      <div className="flex-1">
                                        <h2 className="font-bold text-textMain text-base">Evolución Histórica de KPIs</h2>
                                        <p className="text-xs text-textMuted mt-0.5">{historico.periodos.length} períodos · {kpiKeys.length} indicadores</p>
                                      </div>
                                      <button
                                        onClick={() => setHistoricoType(t => {
                                          const idx = HISTORICO_TYPES.indexOf(t);
                                          return HISTORICO_TYPES[(idx + 1) % HISTORICO_TYPES.length];
                                        })}
                                        className="p-2 rounded-lg text-textMuted hover:text-textMain hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                                        title="Cambiar tipo de gráfico"
                                      >
                                        <BarChart3Icon className="w-4 h-4" />
                                      </button>
                                      <button
                                        onClick={() => setHistoricoExpanded(false)}
                                        className="p-2 rounded-lg text-textMuted hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-900/20 transition-colors"
                                      >
                                        <XIcon className="w-4 h-4" />
                                      </button>
                                    </div>
                                    <div className="flex-1 overflow-y-auto min-h-0 px-6 py-5">
                                      <HistoricoChart height={440} />
                                    </div>
                                  </motion.div>
                                </div>
                              )}
                            </AnimatePresence>
                          </>
                        );
                      })()}

                      {/* Vista de datos — SmartDataView con búsqueda, orden y heatmap */}
                      {datosActivos.length > 0 && (
                        <div className="bg-white dark:bg-surface border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
                          <div className="flex items-center justify-between mb-4">
                            <p className="font-bold text-textMain text-sm">Vista de datos del módulo</p>
                            <div className="flex items-center gap-2">
                              <span className="text-xs text-textMuted bg-slate-100 dark:bg-slate-800 px-2.5 py-1 rounded-lg font-semibold">
                                {datosActivos.length.toLocaleString()} filas
                              </span>
                            </div>
                          </div>
                          <SmartDataView 
                            datos={datosActivos} 
                            kpis={(configUI as ModuleConfigUI).kpis || []} 
                            onExportExcel={() => downloadExcel(activeOrigen!, apiFetch as any, error)}
                            onExport={() => downloadCSV(activeOrigen!, apiFetch as any, error)}
                          />
                        </div>
                      )}
                    </>
                  )}
                </motion.div>
              </AnimatePresence>
            )}
          </div>
        )}
      </div>

      {/* ── Modal: Confirmar Eliminación ────────────────────────────────────── */}
      <AnimatePresence>
        {deleteConfirm && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="absolute inset-0 bg-black/60 backdrop-blur-sm"
              onClick={() => setDeleteConfirm(null)}
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="relative bg-white dark:bg-surface border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-2xl max-w-md w-full"
            >
              <div className="flex items-center gap-4 mb-4">
                <div className="w-12 h-12 rounded-full bg-red-100 dark:bg-red-900/40 flex items-center justify-center shrink-0">
                  <AlertTriangleIcon className="w-6 h-6 text-red-600" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-textMain">¿Eliminar módulo?</h3>
                  <p className="text-sm text-textMuted mt-0.5">Estás a punto de eliminar <strong>"{deleteConfirm}"</strong>.</p>
                </div>
              </div>
              <p className="text-sm text-textMuted bg-slate-50 dark:bg-slate-800/50 p-3 rounded-xl mb-5">
                Esta acción borra todos los datos y gráficos asociados. No se puede deshacer.
              </p>
              <div className="flex justify-end gap-3">
                <button onClick={() => setDeleteConfirm(null)}
                  className="px-5 py-2.5 text-sm font-semibold text-textMuted hover:text-textMain hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors">
                  Cancelar
                </button>
                <button onClick={confirmDelete}
                  className="flex items-center gap-2 px-5 py-2.5 bg-red-600 hover:bg-red-700 text-white text-sm font-bold rounded-xl transition-colors shadow-md shadow-red-500/25">
                  <TrashIcon className="w-4 h-4" /> Eliminar
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

    </AppLayout>
  );
}
