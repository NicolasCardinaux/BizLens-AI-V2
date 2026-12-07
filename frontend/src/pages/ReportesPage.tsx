import API_URL from '../config/api';
import React, { useState, useEffect, useRef } from 'react';
import { AppLayout } from '../components/AppLayout';
import { useAuth } from '../contexts/AuthContext';
import { ReportWizard, ReportConfig } from '../components/ReportWizard';
import {
  FileTextIcon, DownloadIcon, RefreshCwIcon, BrainIcon,
  XIcon, BarChart3Icon, DollarSignIcon, FactoryIcon,
  AlertTriangleIcon, ShieldCheckIcon,
  TargetIcon, PieChartIcon, ActivityIcon,
  SparklesIcon, FileSpreadsheetIcon, PresentationIcon,
  Loader2Icon, ZapIcon,
  PlayCircleIcon, ChevronRightIcon,
  HeartPulseIcon
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import html2pdf from 'html2pdf.js';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  Legend, ResponsiveContainer
} from 'recharts';
import { useToast } from '../components/Toast';

// ─── Constants ────────────────────────────────────────────────────────────────

const MESES = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatCurrency(val: number) {
  return new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 }).format(val);
}

function mdToHtml(md: string): string {
  return md
    .replace(/^#### (.*$)/gm, '<h4 style="font-size:13px;color:#1e293b;margin:12px 0 5px;font-weight:700;">$1</h4>')
    .replace(/^### (.*$)/gm, '<h3 style="font-size:14px;color:#0f172a;margin:18px 0 8px;font-weight:800;text-transform:uppercase;letter-spacing:0.4px;border-left:3px solid #6366f1;padding-left:8px;">$1</h3>')
    .replace(/^## (.*$)/gm, '<h2 style="font-size:16px;color:#0f172a;margin:24px 0 10px;font-weight:800;padding-bottom:6px;border-bottom:2px solid #e2e8f0;">$1</h2>')
    .replace(/\*\*(.*?)\*\*/g, '<strong style="color:#0f172a;">$1</strong>')
    .replace(/\*(.*?)\*/g, '<em>$1</em>')
    .replace(/^\d+\. (.*$)/gm, '<div style="display:flex;margin:6px 0 6px 14px;line-height:1.7;font-size:12px;color:#334155;"><span style="margin-right:8px;font-weight:800;color:#4f46e5;">&bull;</span><div>$1</div></div>')
    .replace(/^- (.*$)/gm, '<div style="display:flex;margin:5px 0 5px 14px;line-height:1.7;font-size:12px;color:#334155;"><span style="margin-right:8px;color:#6366f1;">•</span><div>$1</div></div>')
    .replace(/^(?!<[h\d]|<div)(.*$)/gm, (m) => m.trim() ? `<p style="margin:6px 0;line-height:1.8;color:#334155;font-size:12px;">${m}</p>` : '')
    .replace(/\n{2,}/g, '');
}

// ─── KPI Badge ────────────────────────────────────────────────────────────────

function KpiBadge({ estado }: { estado: string }) {
  const map: Record<string, string> = {
    bueno: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400',
    advertencia: 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400',
    critico: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400',
  };
  const label: Record<string, string> = { bueno: '✓ OK', advertencia: '⚠ Atención', critico: '✗ Crítico' };
  return (
    <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${map[estado] || 'bg-slate-100 text-slate-500'}`}>
      {label[estado] || '—'}
    </span>
  );
}

// ─── Slides Preview ───────────────────────────────────────────────────────────

function SlidesPreview({ slides }: { slides: string[] }) {
  return (
    <div className="flex flex-col gap-1.5">
      {slides.map((s, i) => (
        <div key={i} className="flex items-center gap-2 text-xs">
          <span className="w-5 h-5 rounded bg-indigo-600/20 text-indigo-400 flex items-center justify-center font-bold text-[10px] shrink-0">{i + 1}</span>
          <span className="text-slate-300">{s}</span>
        </div>
      ))}
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export function ReportesPage() {
  const { apiFetch, activeTenant } = useAuth();
  const { error } = useToast();

  const [wizardOpen, setWizardOpen] = useState(false);
  const [currentConfig, setCurrentConfig] = useState<ReportConfig | null>(null);

  const [data, setData] = useState<any>(null);
  const [params, setParams] = useState<any>(null);
  const [kpisExtended, setKpisExtended] = useState<any>(null);
  const [intelligenceData, setIntelligenceData] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  const [aiContent, setAiContent] = useState('');
  const [aiGenerating, setAiGenerating] = useState(false);

  const [isGeneratingPDF, setIsGeneratingPDF] = useState(false);
  const [isGeneratingPPTX, setIsGeneratingPPTX] = useState(false);
  const [isGeneratingPremium, setIsGeneratingPremium] = useState(false);
  const [generatingAll, setGeneratingAll] = useState(false);

  const [slidesInfo, setSlidesInfo] = useState<string[]>([]);
  const [mes] = useState(new Date().getMonth() + 1);
  const [anio] = useState(new Date().getFullYear());
  const [dynamicModules, setDynamicModules] = useState<any[]>([]);
  const [modulosUsados, setModulosUsados] = useState<string[]>([]);

  // Cargar módulos dinámicos al iniciar (para RAG info)
  useEffect(() => {
    apiFetch(`${API_URL}/api/dynamic/all-modules-context`)
      .then(r => r.ok ? r.json() : [])
      .then(d => setDynamicModules(Array.isArray(d) ? d : []))
      .catch(() => {});
  }, [(activeTenant as any)?.id]);


  useEffect(() => {
    if (!currentConfig) return;
    const m = currentConfig.mes;
    const a = currentConfig.anio;
    setLoading(true);
    setAiContent('');
    Promise.all([
      apiFetch(`${API_URL}/api/dashboard/stats?mes=${m}&anio=${a}`),
      apiFetch(`${API_URL}/api/parametros`),
      apiFetch(`${API_URL}/api/kpis?mes=${m}&anio=${a}`),
      apiFetch(`${API_URL}/api/intelligence?mes=${m}&anio=${a}`),
    ]).then(async ([statsRes, paramsRes, kpisRes, intelRes]) => {
      if (statsRes.ok) setData(await statsRes.json());
      if (paramsRes.ok) setParams(await paramsRes.json());
      if (kpisRes.ok) setKpisExtended(await kpisRes.json());
      if (intelRes.ok) setIntelligenceData(await intelRes.json());
    }).catch(console.error).finally(() => setLoading(false));
  }, [currentConfig?.mes, currentConfig?.anio, (activeTenant as any)?.id]);

  // ── Computed ─────────────────────────────────────────────────────────────────
  const kpis = data?.kpis || {};
  const ingresos = kpis.ingresos || 0;
  const costos = kpis.costos || 0;
  const ganancia = ingresos - costos;
  const margenPct = ingresos > 0 ? (ganancia / ingresos) * 100 : 0;
  const produccionOK = kpis.total_ok || kpis.produccion || 0;
  const mermasTotal = kpis.total_merma || kpis.mermas || 0;
  const prodTotal = produccionOK + mermasTotal;
  const mermasPct = prodTotal > 0 ? (mermasTotal / prodTotal) * 100 : 0;
  const oeeVal = kpis.oee || 0;
  const chartData = (data?.chartData || []).slice(0, currentConfig?.mes || mes);
  const objMargen = params?.objetivo_margen_neto || 20;
  const objOEE = params?.objetivo_oee || 85;
  const limMerma = params?.limite_merma_tolerable || 5;

  const kpisDisponibles = kpisExtended?.kpis
    ? Object.entries(kpisExtended.kpis as Record<string, any>).filter(([, v]) => v.disponible)
    : [];

  const alertasIntel = intelligenceData?.alertas || [];
  const recomendacionesIntel = intelligenceData?.recomendaciones || [];

  const mesActual = currentConfig?.mes || mes;
  const anioActual = currentConfig?.anio || anio;

  // ── Generar contenido IA ──────────────────────────────────────────────────────
  const generateAIContent = async (config: ReportConfig) => {
    if (aiContent) return aiContent;
    setAiGenerating(true);
    try {
      const kpisPayload: Record<string, any> = {};
      kpisDisponibles.forEach(([k, v]: [string, any]) => {
        kpisPayload[k] = { nombre: v.nombre, valor: v.valor, unidad: v.unidad, estado: v.estado };
      });
      const res = await apiFetch(`${API_URL}/api/reports/generate-ai-content`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tipo: config.tipo, mes: config.mes, anio: config.anio,
          kpis: kpisPayload, alertas: alertasIntel.slice(0, 5),
          idioma: config.idioma, nivel_detalle: config.nivelDetalle,
        }),
      });
      if (res.ok) {
        const json = await res.json();
        const content = json.content || '';
        if (json.modulos_usados?.length) setModulosUsados(json.modulos_usados);
        setAiContent(content);
        return content;
      }
    } catch (e) {
      console.error('AI content error', e);
    } finally {
      setAiGenerating(false);
    }
    return '';
  };

  // ── Wizard ────────────────────────────────────────────────────────────────────
  const handleWizardGenerate = async (config: ReportConfig) => {
    setWizardOpen(false);
    setCurrentConfig(config);
    setAiContent('');
    setTimeout(() => generateAIContent(config), 800);
  };

  // ── PDF Premium ───────────────────────────────────────────────────────────────
  const handleDownloadPDF = async (config: ReportConfig) => {
    setIsGeneratingPDF(true);
    let finalAI = aiContent;
    if (!finalAI) finalAI = await generateAIContent(config);

    const today = new Date().toLocaleDateString('es-AR', { day: '2-digit', month: 'long', year: 'numeric' });
    const reportLabel = config.label || 'Informe Ejecutivo';
    const periodoLabel = `${MESES[config.mes - 1]} ${config.anio}`;
    const empresa = (activeTenant as any)?.nombre || 'BizLens Manufacturing';

    // Estilos de celda reutilizables
    const th = 'padding:8px 12px;text-align:left;font-size:10px;text-transform:uppercase;letter-spacing:0.5px;color:#475569;font-weight:700;border-bottom:2px solid #cbd5e1;background:#f1f5f9;';
    const thC = th + 'text-align:center;';
    const td0 = 'padding:8px 12px;border-bottom:1px solid #e2e8f0;font-size:12px;';

    // Estado semáforo global
    const kpisTotal = kpisDisponibles.length;
    const kpisOK = kpisDisponibles.filter(([, v]: [string, any]) => v.estado === 'bueno').length;
    const kpisAdv = kpisDisponibles.filter(([, v]: [string, any]) => v.estado === 'advertencia').length;
    const kpisCrit = kpisDisponibles.filter(([, v]: [string, any]) => v.estado === 'critico').length;
    const estadoGeneral = kpisCrit > 0 ? 'ATENCIÓN REQUERIDA' : kpisAdv > 0 ? 'ESTABLE CON OBSERVACIONES' : kpisTotal > 0 ? 'SALUDABLE' : 'SIN DATOS';
    const estadoColor = kpisCrit > 0 ? '#dc2626' : kpisAdv > 0 ? '#d97706' : '#16a34a';
    const estadoColorLight = kpisCrit > 0 ? '#fca5a5' : kpisAdv > 0 ? '#fcd34d' : '#86efac';

    // Filas de KPIs
    const kpiRows = kpisDisponibles.slice(0, 20).map(([key, kpi]: [string, any]) => {
      const col = kpi.estado === 'bueno' ? '#166534' : kpi.estado === 'advertencia' ? '#92400e' : kpi.estado === 'critico' ? '#991b1b' : '#334155';
      const bg = kpi.estado === 'bueno' ? '#f0fdf4' : kpi.estado === 'advertencia' ? '#fffbeb' : kpi.estado === 'critico' ? '#fef2f2' : '#f8fafc';
      const badge = kpi.estado === 'bueno' ? '✓ OK' : kpi.estado === 'advertencia' ? '⚠ Atención' : kpi.estado === 'critico' ? '✗ Crítico' : '—';
      return `<tr style="background:${bg};"><td style="${td0}font-weight:600;color:#1e293b;">${kpi.nombre}</td><td style="${td0}text-align:center;font-weight:800;font-size:13px;color:${col};">${kpi.valor != null ? `${kpi.valor}${kpi.unidad ? ' ' + kpi.unidad : ''}` : '—'}</td><td style="${td0}text-align:center;font-size:10px;color:${col};font-weight:700;text-transform:uppercase;">${badge}</td><td style="${td0}font-size:11px;color:#64748b;">${kpi.descripcion || ''}</td></tr>`;
    }).join('');

    // Filas de alertas
    const alertaRows = alertasIntel.slice(0, 6).map((a: any) => {
      const col = a.severidad === 'critico' ? '#991b1b' : a.severidad === 'advertencia' ? '#92400e' : '#1e40af';
      const bg = a.severidad === 'critico' ? '#fef2f2' : a.severidad === 'advertencia' ? '#fffbeb' : '#eff6ff';
      const icon = a.severidad === 'critico' ? '✗' : a.severidad === 'advertencia' ? '⚠' : 'ℹ';
      return `<tr style="background:${bg};"><td style="${td0}text-align:center;font-weight:800;color:${col};width:30px;">${icon}</td><td style="${td0}text-transform:uppercase;font-size:9px;font-weight:700;color:${col};width:80px;">${a.severidad}</td><td style="${td0}font-weight:700;color:#1e293b;">${a.titulo}</td><td style="${td0}color:#475569;font-size:11px;">${a.descripcion || '—'}</td></tr>`;
    }).join('') || `<tr><td colspan="4" style="${td0}text-align:center;color:#16a34a;font-weight:600;padding:14px;">✓ Sin alertas críticas en este período</td></tr>`;

    // Filas de recomendaciones
    const recRows = recomendacionesIntel.slice(0, 6).map((r: any, i: number) =>
      `<tr style="background:${i % 2 === 0 ? '#fff' : '#f8fafc'};"><td style="${td0}font-weight:900;color:#6366f1;font-size:15px;text-align:center;width:34px;">${String(i + 1).padStart(2, '0')}</td><td style="${td0}font-weight:700;color:#1e293b;">${r.titulo}</td><td style="${td0}color:#475569;font-size:11px;">${r.descripcion || '—'}</td><td style="${td0}font-weight:700;color:#059669;font-size:11px;text-align:center;width:100px;">${r.impacto_estimado || '—'}</td></tr>`
    ).join('') || `<tr><td colspan="4" style="${td0}text-align:center;color:#475569;">Sin recomendaciones disponibles para este período</td></tr>`;

    // Filas de evolución mensual
    const evRows = chartData.map((r: any, i: number) => {
      const gan = r.ingresos - r.costos;
      const mg = r.ingresos > 0 ? ((gan / r.ingresos) * 100).toFixed(1) : '0';
      const ganCol = gan >= 0 ? '#166534' : '#991b1b';
      return `<tr style="background:${i % 2 === 0 ? '#fff' : '#f8fafc'};"><td style="${td0}font-weight:600;color:#334155;">${r.name}</td><td style="${td0}text-align:right;">${formatCurrency(r.ingresos)}</td><td style="${td0}text-align:right;">${formatCurrency(r.costos)}</td><td style="${td0}text-align:right;font-weight:700;color:${ganCol};">${formatCurrency(gan)}</td><td style="${td0}text-align:center;font-weight:600;color:${parseFloat(mg) >= objMargen ? '#166534' : '#991b1b'};">${mg}%</td></tr>`;
    }).join('');

    // Fallback narrativo si no hay IA
    const fallback = `
      <p style="margin:0 0 10px;line-height:1.8;font-size:12px;color:#334155;">El presente informe corresponde al período <strong>${periodoLabel}</strong> para <strong>${empresa}</strong>. Se analizaron <strong>${kpisTotal} indicadores</strong> de gestión disponibles en el sistema.</p>
      <p style="margin:0 0 10px;line-height:1.8;font-size:12px;color:#334155;"><strong>Estado general: <span style="color:${estadoColor};">${estadoGeneral}</span>.</strong> ${kpisOK > 0 ? `${kpisOK} indicadores dentro del objetivo` : ''}${kpisAdv > 0 ? `, ${kpisAdv} requieren atención` : ''}${kpisCrit > 0 ? `, ${kpisCrit} en estado crítico` : ''}.</p>
      ${ingresos > 0 ? `<p style="margin:0 0 10px;line-height:1.8;font-size:12px;color:#334155;"><strong>Resultado financiero:</strong> Ingresos de <strong>${formatCurrency(ingresos)}</strong>, costos de <strong>${formatCurrency(costos)}</strong>, ganancia de <strong style="color:${ganancia >= 0 ? '#166534' : '#991b1b'}">${formatCurrency(ganancia)}</strong> con margen del <strong>${margenPct.toFixed(1)}%</strong> ${margenPct >= objMargen ? `(por encima del objetivo de ${objMargen}%)` : `(por debajo del objetivo de ${objMargen}%)`}.</p>` : ''}
      ${alertasIntel.length > 0 ? `<p style="margin:0;line-height:1.8;font-size:12px;color:#334155;"><strong>Alertas detectadas:</strong> ${alertasIntel.length} alerta(s) en el período. ${kpisCrit > 0 ? 'Se recomienda atención inmediata.' : 'Son de carácter preventivo.'}</p>` : '<p style="margin:0;line-height:1.8;font-size:12px;color:#16a34a;font-weight:600;">✓ No se detectaron alertas críticas en este período.</p>'}
    `;

    // Encabezado de sección
    const sec = (num: string, titulo: string, color: string, desc: string) =>
      `<div style="display:flex;align-items:center;gap:10px;margin-bottom:10px;"><div style="width:4px;height:20px;background:${color};border-radius:2px;"></div><p style="margin:0;font-size:12px;font-weight:800;color:${color};text-transform:uppercase;letter-spacing:1.5px;">${num} · ${titulo}</p></div>${desc ? `<p style="margin:0 0 10px;font-size:12px;color:#475569;line-height:1.7;">${desc}</p>` : ''}`;

    const pdfHTML = `<div style="font-family:'Segoe UI',Arial,sans-serif;color:#1e293b;background:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact;">

<!-- PORTADA -->
<div style="background:linear-gradient(150deg,#0f172a 0%,#1e1b4b 55%,#312e81 100%);color:white;padding:48px 44px 36px;page-break-after:always;">
  <p style="margin:0;font-size:10px;text-transform:uppercase;letter-spacing:4px;opacity:0.4;font-weight:600;">BizLens AI · Centro de Inteligencia Ejecutiva</p>
  <h1 style="margin:12px 0 6px;font-size:28px;font-weight:900;letter-spacing:-0.5px;line-height:1.1;max-width:460px;">${reportLabel}</h1>
  <p style="margin:0 0 28px;font-size:12px;opacity:0.5;">Informe de gestión generado automáticamente con datos reales</p>
  <div style="border-top:1px solid rgba(255,255,255,0.1);padding-top:18px;display:flex;gap:32px;flex-wrap:wrap;">
    <div><p style="margin:0;font-size:9px;opacity:0.35;text-transform:uppercase;letter-spacing:1px;">Período</p><p style="margin:4px 0 0;font-size:14px;font-weight:700;">${periodoLabel}</p></div>
    <div><p style="margin:0;font-size:9px;opacity:0.35;text-transform:uppercase;letter-spacing:1px;">Empresa</p><p style="margin:4px 0 0;font-size:14px;font-weight:700;">${empresa}</p></div>
    <div><p style="margin:0;font-size:9px;opacity:0.35;text-transform:uppercase;letter-spacing:1px;">Generado</p><p style="margin:4px 0 0;font-size:14px;font-weight:700;">${today}</p></div>
    <div><p style="margin:0;font-size:9px;opacity:0.35;text-transform:uppercase;letter-spacing:1px;">Estado</p><p style="margin:4px 0 0;font-size:14px;font-weight:700;color:${estadoColorLight};">${estadoGeneral}</p></div>
  </div>
</div>

${ingresos > 0 ? `<!-- BARRA MÉTRICAS -->
<div style="background:#4f46e5;display:flex;">
  ${[
    {l:'Ingresos',v:formatCurrency(ingresos),c:'white'},
    {l:'Costos',v:formatCurrency(costos),c:'white'},
    {l:'Ganancia',v:formatCurrency(ganancia),c:ganancia>=0?'#86efac':'#fca5a5'},
    {l:'Margen',v:`${margenPct.toFixed(1)}%`,c:margenPct>=objMargen?'#86efac':'#fca5a5'},
    {l:'OEE',v:`${oeeVal}%`,c:oeeVal>=objOEE?'#86efac':'#fca5a5'},
    {l:'Mermas',v:`${mermasPct.toFixed(1)}%`,c:mermasPct<=limMerma?'#86efac':'#fca5a5'},
  ].map(k=>`<div style="flex:1;padding:12px 2px;border-right:1px solid rgba(255,255,255,0.1);text-align:center;"><p style="margin:0;font-size:8px;text-transform:uppercase;letter-spacing:0.6px;color:rgba(255,255,255,0.5);font-weight:600;">${k.l}</p><p style="margin:3px 0 0;font-size:14px;font-weight:800;color:${k.c};">${k.v}</p></div>`).join('')}
</div>` : ''}

<!-- SECCIÓN 1: ANÁLISIS EJECUTIVO -->
<div style="padding:22px 44px 18px;">
  ${sec('01', `Análisis Ejecutivo${finalAI ? ' — IA' : ''}`, '#6366f1', '')}
  <div style="background:#fafafa;border:1px solid #e2e8f0;border-left:4px solid #6366f1;padding:16px 20px;border-radius:0 6px 6px 0;">${finalAI ? mdToHtml(finalAI) : fallback}</div>
</div>

${kpisDisponibles.length > 0 ? `<!-- SECCIÓN 2: KPIs -->
<div style="padding:0 44px 18px;page-break-inside:avoid;">
  ${sec('02', 'Panel de Indicadores de Gestión', '#0891b2', `${kpisTotal} indicadores analizados. ${kpisOK} en objetivo${kpisAdv > 0 ? `, ${kpisAdv} en atención` : ''}${kpisCrit > 0 ? `, ${kpisCrit} críticos` : ''}.`)}
  <table style="width:100%;border-collapse:collapse;font-size:12px;border:1px solid #e2e8f0;">
    <thead><tr><th style="${th}">Indicador</th><th style="${thC}">Valor</th><th style="${thC}">Estado</th><th style="${th}">Descripción</th></tr></thead>
    <tbody>${kpiRows}</tbody>
  </table>
</div>` : ''}

${chartData.length > 0 ? `<!-- SECCIÓN 3: EVOLUCIÓN -->
<div style="padding:0 44px 18px;page-break-inside:avoid;">
  ${sec('03', `Evolución Financiera — ${anioActual}`, '#059669', `Desempeño mes a mes de ingresos, costos y rentabilidad durante ${anioActual}.`)}
  <table style="width:100%;border-collapse:collapse;font-size:12px;border:1px solid #e2e8f0;">
    <thead><tr><th style="${th}">Mes</th><th style="${thC}">Ingresos</th><th style="${thC}">Costos</th><th style="${thC}">Ganancia</th><th style="${thC}">Margen %</th></tr></thead>
    <tbody>${evRows}</tbody>
  </table>
</div>` : ''}

<!-- SECCIÓN 4: ALERTAS -->
<div style="padding:0 44px 18px;page-break-inside:avoid;">
  ${sec('04', 'Alertas y Riesgos Detectados', '#d97706', `El motor de inteligencia detectó ${alertasIntel.length} alerta(s) comparando con el período anterior.`)}
  <table style="width:100%;border-collapse:collapse;font-size:12px;border:1px solid #e2e8f0;">
    <thead><tr><th style="${thC}width:30px;">&nbsp;</th><th style="${th}width:70px;">Nivel</th><th style="${th}">Alerta</th><th style="${th}">Descripción</th></tr></thead>
    <tbody>${alertaRows}</tbody>
  </table>
</div>

<!-- SECCIÓN 5: RECOMENDACIONES -->
<div style="padding:0 44px 18px;page-break-inside:avoid;">
  ${sec('05', 'Recomendaciones Estratégicas', '#7c3aed', 'Acciones priorizadas por impacto estimado en los resultados operativos y financieros.')}
  <table style="width:100%;border-collapse:collapse;font-size:12px;border:1px solid #e2e8f0;">
    <thead><tr><th style="${thC}width:34px;">#</th><th style="${th}">Acción</th><th style="${th}">Descripción</th><th style="${thC}width:100px;">Impacto</th></tr></thead>
    <tbody>${recRows}</tbody>
  </table>
</div>

<!-- PIE -->
<div style="background:#0f172a;color:rgba(255,255,255,0.4);padding:14px 44px;display:flex;justify-content:space-between;align-items:center;font-size:10px;margin-top:6px;">
  <span style="color:rgba(255,255,255,0.65);font-weight:600;">BizLens AI · Centro de Inteligencia Ejecutiva</span>
  <span>${reportLabel} · ${periodoLabel}</span>
  <span>Generado: ${today}</span>
</div>
</div>`;

    const el = document.createElement('div');
    el.innerHTML = pdfHTML;
    document.body.appendChild(el);

    const opt = {
      margin: [6, 0, 6, 0] as [number, number, number, number],
      filename: `BizLens_${config.tipo}_${MESES[config.mes - 1]}_${config.anio}.pdf`,
      image: { type: 'jpeg' as const, quality: 0.97 },
      html2canvas: { scale: 2, useCORS: true, letterRendering: true, scrollX: 0, scrollY: 0, windowWidth: 794 },
      jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' as const },
      pagebreak: { mode: ['avoid-all', 'css', 'legacy'] },
    };

    try {
      await html2pdf().set(opt).from(el).save();
    } finally {
      document.body.removeChild(el);
      setIsGeneratingPDF(false);
    }
  };

  // ── PPTX v2 ───────────────────────────────────────────────────────────────────
  const handleDownloadPPTX = async (config: ReportConfig) => {
    setIsGeneratingPPTX(true);
    let finalAI = aiContent;
    if (!finalAI) finalAI = await generateAIContent(config);

    const kpisPayload: Record<string, any> = {};
    kpisDisponibles.forEach(([k, v]: [string, any]) => { kpisPayload[k] = v; });

    try {
      const res = await apiFetch(`${API_URL}/api/reports/pptx-v2`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tipo: config.tipo,
          mes: config.mes,
          anio: config.anio,
          empresa_nombre: (activeTenant as any)?.nombre || 'BizLens Manufacturing',
          nivel_detalle: config.nivelDetalle,
          idioma: config.idioma,
          incluir_graficos: config.incluirGraficos,
          incluir_recomendaciones: config.incluirRecomendaciones,
          incluir_alertas: config.incluirAlerts,
          kpis_extendidos: kpisPayload,
          alertas: alertasIntel,
          recomendaciones: recomendacionesIntel,
          diagnostico: intelligenceData?.diagnostico || '',
          ai_content: finalAI,
        }),
      });

      if (res.ok) {
        const slidesHeader = res.headers.get('X-Sections') || '';
        if (slidesHeader) setSlidesInfo(slidesHeader.split(','));
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `BizLens_${config.tipo}_${MESES[config.mes - 1]}_${config.anio}.pptx`;
        a.click();
        URL.revokeObjectURL(url);
      } else {
        error('Error al generar la presentación', 'Error al generar la presentación PPTX.');
      }
    } catch (err) {
      console.error(err);
      error('Error de conexión', 'Error de conexión al generar PPTX.');
    } finally {
      setIsGeneratingPPTX(false);
    }
  };

  // ── PPTX Premium ──────────────────────────────────────────────────────────────
  const handleDownloadPPTXPremium = async (config: ReportConfig) => {
    setIsGeneratingPremium(true);
    try {
      const res = await apiFetch(`${API_URL}/api/reports/pptx-premium`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mes: config.mes,
          anio: config.anio,
          empresa_nombre: (activeTenant as any)?.nombre || 'BizLens Manufacturing',
          incluir_finanzas: true,
          incluir_produccion: true,
          incluir_costos: true,
          incluir_alertas: true,
          incluir_conclusiones_ia: true,
        }),
      });

      if (res.ok) {
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `BizLens_Executive_Premium_${MESES[config.mes - 1]}_${config.anio}.pptx`;
        a.click();
        URL.revokeObjectURL(url);
      } else {
        const errData = await res.json().catch(() => ({}));
        error('Error en generación', `Error al generar el PPT Premium: ${errData.detail || res.statusText}`);
      }
    } catch (err: any) {
      console.error(err);
      error('Error de conexión', 'Error de conexión al generar PPT Premium.');
    } finally {
      setIsGeneratingPremium(false);
    }
  };

  // ── Generar todo ──────────────────────────────────────────────────────────────
  const handleGenerateAll = async (config: ReportConfig) => {
    setGeneratingAll(true);
    try {
      await handleDownloadPDF(config);
      await handleDownloadPPTX(config);
    } finally {
      setGeneratingAll(false);
    }
  };

  // ─── Render: Landing ──────────────────────────────────────────────────────────
  if (!currentConfig) {
    return (
      <AppLayout breadcrumb="Inicio / Centro de Inteligencia Ejecutiva" showChat={true}>
        <div className="flex flex-col gap-8 max-w-6xl mx-auto">

          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-violet-600 to-indigo-600 flex items-center justify-center shadow-xl shadow-violet-500/30">
              <FileSpreadsheetIcon className="w-6 h-6 text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-textMain">Centro de Inteligencia Ejecutiva</h1>
              <p className="text-sm text-textMuted mt-0.5">Informes profesionales · PDF · PowerPoint · Análisis IA</p>
            </div>
          </div>

          {/* Hero */}
          <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#0f172a] to-[#1e1b4b] border border-slate-700 p-8">
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_50%,rgba(99,102,241,0.15),transparent_70%)]" />
            <div className="relative flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-violet-400 mb-2">15+ tipos de informe disponibles</p>
                <h2 className="text-2xl font-bold text-white mb-2">Generá tu primer informe</h2>
                <p className="text-slate-400 text-sm max-w-md">Seleccioná el tipo, período y formato. La IA genera el análisis narrativo automáticamente con los datos reales de tu empresa.</p>
              </div>
              <button
                onClick={() => setWizardOpen(true)}
                className="flex items-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 text-white font-bold hover:from-violet-500 hover:to-indigo-500 transition-all shadow-xl shadow-violet-600/30 shrink-0"
              >
                <PlayCircleIcon className="w-5 h-5" /> Configurar informe
              </button>
            </div>
          </div>

          {/* Tipos */}
          <div>
            <p className="text-sm font-bold text-textMuted uppercase tracking-wider mb-4">Tipos de informe</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {[
                { label: 'Resumen Ejecutivo', desc: 'Vista completa para directivos con FODA y proyecciones', icon: <FileTextIcon className="w-5 h-5" />, color: 'from-violet-600 to-indigo-600', audiencia: 'Directores · Inversores' },
                { label: 'Balance Financiero', desc: 'Ingresos, costos, márgenes y punto de equilibrio', icon: <DollarSignIcon className="w-5 h-5" />, color: 'from-emerald-600 to-teal-600', audiencia: 'CFO · Control de Gestión' },
                { label: 'Informe Operativo', desc: 'OEE, producción, eficiencia y paradas de planta', icon: <FactoryIcon className="w-5 h-5" />, color: 'from-blue-600 to-cyan-600', audiencia: 'Gerente de Planta' },
                { label: 'Panel de KPIs', desc: 'Todos los indicadores con semáforo y tendencias', icon: <TargetIcon className="w-5 h-5" />, color: 'from-amber-600 to-orange-600', audiencia: 'Dirección General' },
                { label: 'Informe de Calidad', desc: 'Mermas, defectos, FPY y control de proceso', icon: <ShieldCheckIcon className="w-5 h-5" />, color: 'from-blue-600 to-cyan-600', audiencia: 'Jefe de Calidad' },
                { label: 'Informe de RRHH', desc: 'Ausentismo, rotación y productividad por empleado', icon: <HeartPulseIcon className="w-5 h-5" />, color: 'from-rose-600 to-pink-600', audiencia: 'RRHH · Dirección' },
                { label: 'Informe de Costos', desc: 'Estructura de costos y punto de equilibrio', icon: <PieChartIcon className="w-5 h-5" />, color: 'from-emerald-600 to-teal-600', audiencia: 'CFO · Control de Gestión' },
                { label: 'Informe Energético', desc: 'Consumo, costo por unidad y tendencias de energía', icon: <ActivityIcon className="w-5 h-5" />, color: 'from-blue-600 to-cyan-600', audiencia: 'Operaciones · Gerencia' },
                { label: 'Informe Comparativo', desc: 'Período actual vs anterior vs objetivo', icon: <BarChart3Icon className="w-5 h-5" />, color: 'from-amber-600 to-orange-600', audiencia: 'Dirección · Gerencia' },
              ].map((t, i) => (
                <button key={i} onClick={() => setWizardOpen(true)}
                  className="flex items-start gap-3 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-indigo-400 hover:shadow-md hover:shadow-indigo-500/10 transition-all text-left group">
                  <div className={`w-9 h-9 rounded-lg bg-gradient-to-br ${t.color} flex items-center justify-center text-white shrink-0 shadow-md`}>{t.icon}</div>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-textMain group-hover:text-primary transition-colors">{t.label}</p>
                    <p className="text-[11px] text-textMuted mt-0.5 line-clamp-2">{t.desc}</p>
                    <p className="text-[10px] text-slate-400 mt-1">{t.audiencia}</p>
                  </div>
                  <ChevronRightIcon className="w-4 h-4 text-slate-400 shrink-0 mt-0.5 group-hover:text-primary transition-colors" />
                </button>
              ))}
            </div>
          </div>

          {/* Formatos */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {[
              { icon: <FileTextIcon className="w-6 h-6" />, label: 'PDF Ejecutivo', desc: 'Portada premium, análisis IA, KPIs, alertas y recomendaciones. Listo para imprimir.', color: 'text-rose-500', bg: 'bg-rose-500/10' },
              { icon: <PresentationIcon className="w-6 h-6" />, label: 'PowerPoint', desc: 'Slides dinámicas según datos disponibles. Listo para reuniones de directorio.', color: 'text-orange-500', bg: 'bg-orange-500/10' },
              { icon: <SparklesIcon className="w-6 h-6" />, label: 'Análisis IA', desc: 'Narrativa ejecutiva diferenciada por tipo. No es una copia del Dashboard.', color: 'text-violet-500', bg: 'bg-violet-500/10' },
            ].map((f, i) => (
              <div key={i} className="flex flex-col gap-3 p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                <div className={`w-10 h-10 rounded-xl ${f.bg} flex items-center justify-center ${f.color}`}>{f.icon}</div>
                <p className="text-sm font-bold text-textMain">{f.label}</p>
                <p className="text-xs text-textMuted leading-relaxed">{f.desc}</p>
              </div>
            ))}
          </div>
        </div>

        <ReportWizard open={wizardOpen} onClose={() => setWizardOpen(false)} onGenerate={handleWizardGenerate} loading={false} />
      </AppLayout>
    );
  }

  // ─── Render: Preview ──────────────────────────────────────────────────────────
  const periodoLabel = `${MESES[mesActual - 1]} ${anioActual}`;

  return (
    <AppLayout breadcrumb="Inicio / Centro de Inteligencia Ejecutiva" showChat={true}>
      <div className="flex flex-col gap-6 max-w-7xl mx-auto">

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-violet-600 to-indigo-600 flex items-center justify-center shadow-lg shadow-violet-500/25">
              <FileSpreadsheetIcon className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-textMain">{currentConfig.label}</h1>
              <p className="text-sm text-textMuted">{periodoLabel} · {currentConfig.nivelDetalle === 'ejecutivo' ? 'Ejecutivo' : currentConfig.nivelDetalle === 'detallado' ? 'Detallado' : 'Completo'}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button onClick={() => { setCurrentConfig(null); setAiContent(''); }}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-textMuted hover:text-textMain hover:bg-slate-100 dark:hover:bg-slate-800 transition-all border border-slate-200 dark:border-slate-700">
              <XIcon className="w-3.5 h-3.5" /> Nuevo informe
            </button>
            <button onClick={() => setWizardOpen(true)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/30 transition-all border border-indigo-200 dark:border-indigo-800">
              <RefreshCwIcon className="w-3.5 h-3.5" /> Reconfigurar
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-[1fr_280px] gap-6">

          {/* Panel principal */}
          <div className="flex flex-col gap-5">

            {loading && (
              <div className="flex items-center justify-center py-16 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                <Loader2Icon className="w-8 h-8 animate-spin text-primary" />
              </div>
            )}

            {/* Análisis IA */}
            {!loading && (
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-slate-800">
                  <div className="flex items-center gap-2">
                    <SparklesIcon className="w-4 h-4 text-violet-500" />
                    <p className="text-sm font-bold text-textMain">Análisis Ejecutivo IA</p>
                    <span className="text-[10px] bg-violet-100 text-violet-600 dark:bg-violet-900/30 dark:text-violet-400 px-1.5 py-0.5 rounded font-bold uppercase">Nuevo</span>
                  </div>
                  {!aiContent && !aiGenerating && (
                    <button onClick={() => generateAIContent(currentConfig)}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-600 text-white text-xs font-semibold hover:bg-violet-500 transition-all">
                      <BrainIcon className="w-3.5 h-3.5" /> Generar análisis
                    </button>
                  )}
                </div>
                <div className="p-5">
                  {aiGenerating ? (
                    <div className="flex items-center gap-3 py-8 justify-center">
                      <Loader2Icon className="w-5 h-5 animate-spin text-violet-500" />
                      <span className="text-sm text-textMuted">Generando análisis con IA…</span>
                    </div>
                  ) : aiContent ? (
                    <div className="prose prose-sm max-w-none dark:prose-invert">
                      <ReactMarkdown>{aiContent}</ReactMarkdown>
                      {/* RAG sources indicator */}
                      {modulosUsados.length > 0 && (
                        <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2">
                          <span className="text-[10px] font-bold text-textMuted uppercase tracking-wider">Datos reales usados (RAG):</span>
                          {modulosUsados.map(m => (
                            <span key={m} className="text-[10px] bg-indigo-100 text-indigo-600 dark:bg-indigo-900/30 dark:text-indigo-400 px-2 py-0.5 rounded-full font-bold">
                              {m.charAt(0).toUpperCase() + m.slice(1)}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="flex flex-col items-center gap-3 py-10 text-center">
                      <div className="w-12 h-12 rounded-xl bg-violet-100 dark:bg-violet-900/20 flex items-center justify-center">
                        <BrainIcon className="w-6 h-6 text-violet-500" />
                      </div>
                      <p className="text-sm font-semibold text-textMain">Análisis IA listo para generar</p>
                      <p className="text-xs text-textMuted max-w-xs">El análisis es específico para "{currentConfig.label}" y diferente al diagnóstico del Centro de Inteligencia.</p>
                      {/* RAG preview — módulos que se van a incluir */}
                      {dynamicModules.length > 0 && (
                        <div className="mt-2 p-3 bg-indigo-50 dark:bg-indigo-900/20 rounded-xl border border-indigo-200 dark:border-indigo-800 text-left w-full max-w-sm">
                          <p className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 uppercase tracking-wider mb-1.5">Módulos que enriquecerán el reporte (RAG):</p>
                          <div className="flex flex-wrap gap-1.5">
                            {dynamicModules.map((m: any) => (
                              <span key={m.origen} className="text-[10px] bg-white dark:bg-slate-800 border border-indigo-200 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 px-2 py-0.5 rounded-full font-semibold">
                                {m.nombre} · {m.registros} reg.
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}


            {/* KPIs */}
            {!loading && kpisDisponibles.length > 0 && (
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2">
                  <TargetIcon className="w-4 h-4 text-primary" />
                  <p className="text-sm font-bold text-textMain">Panel de KPIs — {periodoLabel}</p>
                  <span className="text-xs bg-slate-100 dark:bg-slate-800 text-textMuted px-2 py-0.5 rounded-full ml-auto">{kpisDisponibles.length} indicadores</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 p-4">
                  {kpisDisponibles.map(([key, kpi]: [string, any]) => (
                    <div key={key} className="bg-slate-50 dark:bg-slate-800/50 rounded-xl p-3">
                      <div className="flex items-start justify-between mb-1.5">
                        <p className="text-[11px] font-semibold text-textMuted leading-snug">{kpi.nombre}</p>
                        <KpiBadge estado={kpi.estado} />
                      </div>
                      <p className="text-lg font-bold text-textMain">{kpi.valor != null ? `${kpi.valor} ${kpi.unidad}` : '—'}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Gráfico evolución */}
            {!loading && chartData.length > 0 && (
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2">
                  <BarChart3Icon className="w-4 h-4 text-primary" />
                  <p className="text-sm font-bold text-textMain">Evolución Mensual — {anioActual}</p>
                </div>
                <div className="p-4">
                  <ResponsiveContainer width="100%" height={220}>
                    <BarChart data={chartData} margin={{ top: 5, right: 10, left: 0, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border, #e2e8f0)" opacity={0.5} />
                      <XAxis dataKey="name" tick={{ fontSize: 11, fill: 'var(--color-textMuted, #94a3b8)' }} tickLine={false} />
                      <YAxis tick={{ fontSize: 10, fill: 'var(--color-textMuted, #94a3b8)' }} tickLine={false} tickFormatter={(v) => `$${(v/1000).toFixed(0)}k`} />
                      <Tooltip formatter={(val: any) => formatCurrency(val)} />
                      <Legend wrapperStyle={{ fontSize: '11px' }} />
                      <Bar dataKey="ingresos" name="Ingresos" fill="#6366f1" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="costos" name="Costos" fill="#06b6d4" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            {/* Alertas */}
            {!loading && alertasIntel.length > 0 && (
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2">
                  <AlertTriangleIcon className="w-4 h-4 text-amber-500" />
                  <p className="text-sm font-bold text-textMain">Alertas Detectadas</p>
                  <span className="text-xs bg-red-100 text-red-600 dark:bg-red-900/20 dark:text-red-400 px-2 py-0.5 rounded-full ml-auto font-semibold">{alertasIntel.length}</span>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {alertasIntel.slice(0, 5).map((a: any, i: number) => {
                    const sevColor = a.severidad === 'critico' ? 'text-red-500 bg-red-100 dark:bg-red-900/20' : a.severidad === 'advertencia' ? 'text-amber-600 bg-amber-100 dark:bg-amber-900/20' : 'text-blue-500 bg-blue-100 dark:bg-blue-900/20';
                    return (
                      <div key={i} className="flex items-start gap-3 px-5 py-3">
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 mt-0.5 uppercase ${sevColor}`}>{a.severidad}</span>
                        <div>
                          <p className="text-sm font-semibold text-textMain">{a.titulo}</p>
                          <p className="text-xs text-textMuted mt-0.5">{a.descripcion}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Sidebar exportación */}
          <div className="flex flex-col gap-4">
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden sticky top-6">
              <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800">
                <p className="text-sm font-bold text-textMain">Exportar Informe</p>
                <p className="text-xs text-textMuted mt-0.5">{currentConfig.label} · {periodoLabel}</p>
              </div>

              <div className="p-4 flex flex-col gap-3">
                {/* PDF */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 p-4">
                  <div className="flex items-center gap-2 mb-1">
                    <FileTextIcon className="w-4 h-4 text-rose-500" />
                    <p className="text-sm font-bold text-textMain">PDF Ejecutivo</p>
                  </div>
                  <p className="text-[11px] text-textMuted mb-3 leading-relaxed">Portada · Análisis IA · KPIs · Alertas · Recomendaciones · A4</p>
                  <button onClick={() => handleDownloadPDF(currentConfig)} disabled={isGeneratingPDF || loading}
                    className="w-full flex items-center justify-center gap-2 py-2 rounded-lg bg-rose-600 text-white text-xs font-bold hover:bg-rose-500 transition-all disabled:opacity-50 shadow-md shadow-rose-600/20">
                    {isGeneratingPDF ? <><Loader2Icon className="w-3.5 h-3.5 animate-spin" />Generando…</> : <><DownloadIcon className="w-3.5 h-3.5" />Descargar PDF</>}
                  </button>
                </div>

                {/* PPTX */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 p-4">
                  <div className="flex items-center gap-2 mb-1">
                    <PresentationIcon className="w-4 h-4 text-orange-500" />
                    <p className="text-sm font-bold text-textMain">PowerPoint</p>
                  </div>
                  <p className="text-[11px] text-textMuted mb-1 leading-relaxed">Slides dinámicas · 16:9 · Dark premium</p>
                  {slidesInfo.length > 0 && (
                    <div className="mb-3 mt-2 bg-slate-100 dark:bg-slate-700/50 rounded-lg p-2.5">
                      <p className="text-[10px] font-bold text-textMuted uppercase mb-1.5">Estructura ({slidesInfo.length} slides)</p>
                      <SlidesPreview slides={slidesInfo} />
                    </div>
                  )}
                  <button onClick={() => handleDownloadPPTX(currentConfig)} disabled={isGeneratingPPTX || loading}
                    className="w-full flex items-center justify-center gap-2 py-2 rounded-lg bg-orange-600 text-white text-xs font-bold hover:bg-orange-500 transition-all disabled:opacity-50 shadow-md shadow-orange-600/20">
                    {isGeneratingPPTX ? <><Loader2Icon className="w-3.5 h-3.5 animate-spin" />Generando…</> : <><DownloadIcon className="w-3.5 h-3.5" />Descargar PPTX</>}
                  </button>
                </div>

                {/* PPTX Premium ⭐ */}
                <div className="rounded-xl border border-indigo-400/40 dark:border-indigo-500/30 bg-gradient-to-br from-indigo-950/60 to-violet-950/60 p-4 relative overflow-hidden">
                  {/* Glow background */}
                  <div className="absolute inset-0 bg-gradient-to-br from-indigo-600/5 to-violet-600/10 pointer-events-none" />
                  <div className="flex items-center gap-2 mb-1">
                    <SparklesIcon className="w-4 h-4 text-indigo-400" />
                    <p className="text-sm font-bold text-white">PPT Premium</p>
                    <span className="ml-auto text-[9px] font-bold bg-indigo-600 text-white px-1.5 py-0.5 rounded-full uppercase tracking-wide">⭐ Nuevo</span>
                  </div>
                  <p className="text-[11px] text-indigo-300/80 mb-3 leading-relaxed">
                    8 slides · KPI deltas · Gauge OEE · Cascada costos · Conclusiones IA
                  </p>
                  <button
                    onClick={() => handleDownloadPPTXPremium(currentConfig)}
                    disabled={isGeneratingPremium || loading}
                    className="w-full flex items-center justify-center gap-2 py-2 rounded-lg bg-gradient-to-r from-indigo-600 to-violet-600 text-white text-xs font-bold hover:from-indigo-500 hover:to-violet-500 transition-all disabled:opacity-50 shadow-lg shadow-indigo-600/30">
                    {isGeneratingPremium
                      ? <><Loader2Icon className="w-3.5 h-3.5 animate-spin" />Generando Premium…</>
                      : <><SparklesIcon className="w-3.5 h-3.5" />Descargar PPT Premium</>}
                  </button>
                </div>

                {/* Ambos */}
                <button onClick={() => handleGenerateAll(currentConfig)} disabled={generatingAll || loading}
                  className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 text-white text-sm font-bold hover:from-violet-500 hover:to-indigo-500 transition-all disabled:opacity-50 shadow-lg shadow-violet-600/20">
                  {generatingAll ? <><Loader2Icon className="w-4 h-4 animate-spin" />Generando ambos…</> : <><FileSpreadsheetIcon className="w-4 h-4" />Generar PDF + PPTX</>}
                </button>
              </div>

              {/* Config resumen */}
              <div className="px-5 py-4 border-t border-slate-100 dark:border-slate-800">
                <p className="text-[10px] font-bold text-textMuted uppercase tracking-wider mb-2">Configuración</p>
                <div className="flex flex-col gap-1.5">
                  {[
                    { label: 'Tipo', val: currentConfig.label },
                    { label: 'Período', val: periodoLabel },
                    { label: 'Detalle', val: currentConfig.nivelDetalle },
                    { label: 'Idioma', val: currentConfig.idioma === 'es' ? 'Español' : 'English' },
                    { label: 'KPIs', val: `${kpisDisponibles.length} disponibles` },
                    { label: 'Alertas', val: `${alertasIntel.length}` },
                  ].map((c, i) => (
                    <div key={i} className="flex justify-between text-xs">
                      <span className="text-textMuted">{c.label}</span>
                      <span className="font-semibold text-textMain truncate max-w-[130px] text-right">{c.val}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Recomendaciones */}
            {recomendacionesIntel.length > 0 && (
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2">
                  <ZapIcon className="w-4 h-4 text-emerald-500" />
                  <p className="text-xs font-bold text-textMain">Recomendaciones Estratégicas</p>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {recomendacionesIntel.slice(0, 4).map((r: any, i: number) => (
                    <div key={i} className="px-4 py-3 flex items-start gap-2">
                      <span className="text-xs font-bold text-emerald-500 shrink-0 mt-0.5">{String(i+1).padStart(2,'0')}</span>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-textMain leading-snug">{r.titulo}</p>
                        {r.impacto_estimado && <p className="text-[10px] text-emerald-600 dark:text-emerald-400 mt-0.5 font-medium">{r.impacto_estimado}</p>}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <ReportWizard
        open={wizardOpen}
        onClose={() => setWizardOpen(false)}
        onGenerate={handleWizardGenerate}
        loading={false}
      />
    </AppLayout>
  );
}
