import API_URL from '../config/api';
import { useCallback } from 'react';

export interface DashboardReportData {
  kpis: any;
  pieData: any[];
  tableData: any[];
  chartData: any[];
  mes: number;
  anio: number;
}

const MESES = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];

const formatCurrency = (val: number) =>
  new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 }).format(val);

const formatNumber = (val: number) =>
  new Intl.NumberFormat('es-AR').format(val);

/**
 * Hook encargado de la lógica de generación de reportes del Dashboard.
 * Incluye generación de PDF con html2pdf.js y reporte AI.
 */
export function useDashboardReport(data: DashboardReportData | null) {
  const mes    = data?.mes  ?? new Date().getMonth() + 1;
  const anio   = data?.anio ?? new Date().getFullYear();
  const kpis   = data?.kpis;

  const ingresos  = kpis?.ingresos  || 0;
  const costos    = kpis?.costos    || 0;
  const produccion= kpis?.produccion|| 0;
  const mermas    = kpis?.mermas    || 0;
  const oee       = kpis?.oee       || 0;
  const alertas   = kpis?.alertas_activas || 0;
  const ganancia  = ingresos - costos;
  const margen    = ingresos > 0 ? ((ganancia / ingresos) * 100).toFixed(1) : '0.0';
  const prodTotal = produccion + mermas;
  const mermasPct = prodTotal > 0 ? ((mermas / prodTotal) * 100).toFixed(1) : '0.0';

  const getCacheKey = useCallback(() => {
    if (!kpis) return null;
    return `bizlens_report_${mes}_${anio}_${kpis.ingresos}_${kpis.costos}_${kpis.mermas}`;
  }, [mes, anio, kpis]);

  const generateAIPrompt = useCallback(() => {
    const today = new Date().toLocaleDateString('es-AR');
    return `IDIOMA: Español. RESPONDE ÚNICAMENTE EN ESPAÑOL.

Eres un consultor senior de negocios. Genera un reporte ejecutivo profesional para el período ${MESES[mes-1]} ${anio}.

DATOS DEL PERÍODO:
- Ingresos: $${ingresos}
- Costos operativos: $${costos}
- Producción OK: ${produccion} unidades
- Mermas: ${mermas} unidades
- OEE: ${oee}%
- Alertas activas: ${alertas}

FORMATO OBLIGATORIO (Markdown):
## Reporte Ejecutivo — Análisis Financiero y Operativo (${MESES[mes-1]} ${anio})

**Fecha del Reporte:** ${today}
**Período Analizado:** ${MESES[mes-1]} ${anio}

### Resumen Ejecutivo
(Párrafo de resumen general)

### Indicadores Financieros
(Análisis de ingresos, costos, ganancia bruta y margen)

### Indicadores Operativos
(Análisis de OEE, producción y mermas)

### Conclusiones
(Conclusiones clave)

### Recomendaciones Estratégicas
1. (Primera recomendación detallada)
2. (Segunda recomendación detallada)

REGLAS ESTRICTAS:
- NO escribas NADA en inglés. Ni una sola palabra.
- NO escribas introducciones como "Finally..." o "I will...".
- Comienza DIRECTAMENTE con "## Reporte Ejecutivo".
- Usa tono formal y corporativo.
- Calcula la ganancia bruta (Ingresos - Costos) y el margen de rentabilidad.`;
  }, [mes, anio, ingresos, costos, produccion, mermas, oee, alertas]);

  /** Converts markdown text to inline-styled HTML for PDF */
  const mdToHtml = useCallback((md: string) => {
    return md
      .replace(/^#### (.*$)/gm, '<h4 style="font-size:13px;color:#1e293b;margin:14px 0 6px 0;font-weight:700;">$1</h4>')
      .replace(/^### (.*$)/gm,  '<h3 style="font-size:14px;color:#1e293b;margin:20px 0 8px 0;font-weight:700;text-transform:uppercase;letter-spacing:0.3px;">$1</h3>')
      .replace(/^## (.*$)/gm,   '<h2 style="font-size:16px;color:#1e293b;margin:28px 0 12px 0;font-weight:700;border-bottom:1px solid #cbd5e1;padding-bottom:8px;">$1</h2>')
      .replace(/^# (.*$)/gm,    '<h1 style="font-size:18px;color:#1e293b;margin:24px 0 12px 0;font-weight:800;">$1</h1>')
      .replace(/\*\*(.*?)\*\*/g, '<strong style="color:#0f172a;">$1</strong>')
      .replace(/\*(.*?)\*/g,     '<em>$1</em>')
      .replace(/^\d+\. (.*$)/gm, '<div style="display:flex;margin:6px 0 6px 16px;line-height:1.7;font-size:13px;color:#334155;"><span style="margin-right:8px;font-weight:700;color:#1e293b;">&bull;</span><div>$1</div></div>')
      .replace(/^- (.*$)/gm,     '<div style="display:flex;margin:6px 0 6px 16px;line-height:1.7;font-size:13px;color:#334155;"><span style="margin-right:8px;font-weight:700;color:#1e293b;">&bull;</span><div>$1</div></div>')
      .replace(/^(?!<[hulod])(.*$)/gm, (match) => {
        return match.trim() ? `<p style="margin:6px 0;line-height:1.7;color:#334155;font-size:13px;">${match}</p>` : '';
      });
  }, []);

  /**
   * Generates a PDF report. If aiReportContent is empty, first fetches it from the API.
   * Returns the final AI content string for state update.
   */
  const generatePDF = useCallback(async (
    apiFetch: (url: string, opts?: RequestInit) => Promise<Response>,
    existingAiContent: string,
  ): Promise<string> => {
    const today = new Date().toLocaleDateString('es-AR');
    let finalAiReport = existingAiContent;

    if (!finalAiReport) {
      try {
        const res = await apiFetch(`${API_URL}/api/reports/generate-ai-content`, {
          method: 'POST',
          body: JSON.stringify({}),
        });
        if (res.ok) {
          const json = await res.json();
          finalAiReport = json.content || json.response || JSON.stringify(json);
          const key = getCacheKey();
          if (key) localStorage.setItem(key, finalAiReport);
        }
      } catch {
        finalAiReport = 'Error al generar el reporte automático de IA.';
      }
    }

    // Strip leading English text before ## heading
    if (finalAiReport) {
      const reportStart = finalAiReport.indexOf('## ');
      if (reportStart > 0) finalAiReport = finalAiReport.substring(reportStart);
    }

    // Extract chart SVGs
    const extractSVG = (id: string) => {
      const el = document.getElementById(id);
      if (!el) return '';
      const svg = el.querySelector('svg');
      return svg ? svg.outerHTML : '';
    };

    let evolutionSVG = '', distributionSVG = '';
    try {
      evolutionSVG   = extractSVG('chart-evolution-container');
      distributionSVG= extractSVG('chart-distribution-container');
    } catch { /* silent */ }

    const pieLegendHTML = (data?.pieData || []).map((item: any) => `
      <div style="display:flex;align-items:center;gap:6px;font-size:11px;color:#475569;">
        <div style="width:8px;height:8px;border-radius:50%;background-color:${item.color};flex-shrink:0;"></div>
        <span style="line-height:1;">${item.name} (${item.value}%)</span>
      </div>
    `).join('');

    const monthlyRows = (data?.chartData || []).slice(0, mes).map((row: any) => {
      const diff    = (row.ingresos || 0) - (row.costos || 0);
      const isProfit= diff >= 0;
      return `<tr>
        <td style="padding:8px 16px;border-bottom:1px solid #e2e8f0;">${row.name}</td>
        <td style="padding:8px 16px;border-bottom:1px solid #e2e8f0;text-align:center;">${formatCurrency(row.ingresos || 0)}</td>
        <td style="padding:8px 16px;border-bottom:1px solid #e2e8f0;text-align:center;">${formatCurrency(row.costos || 0)}</td>
        <td style="padding:8px 16px;border-bottom:1px solid #e2e8f0;text-align:center;font-weight:700;color:${isProfit ? '#166534' : '#991b1b'};">${formatCurrency(diff)}</td>
      </tr>`;
    }).join('');

    const productRows = (data?.tableData || []).slice(0, 5).map((row: any) => {
      const marginVal = parseFloat(row.margin?.replace('%','') || '0');
      return `<tr>
        <td style="padding:8px 16px;border-bottom:1px solid #e2e8f0;color:#64748b;font-size:11px;">${row.sku}</td>
        <td style="padding:8px 16px;border-bottom:1px solid #e2e8f0;font-weight:600;">${row.name}</td>
        <td style="padding:8px 16px;border-bottom:1px solid #e2e8f0;text-align:center;"><span style="background:${marginVal >= 40 ? '#d1fae5' : '#dbeafe'};color:${marginVal >= 40 ? '#065f46' : '#1e40af'};padding:3px 8px;border-radius:999px;font-size:11px;font-weight:700;">${row.margin}</span></td>
        <td style="padding:8px 16px;border-bottom:1px solid #e2e8f0;text-align:center;">${formatNumber(row.units)}</td>
      </tr>`;
    }).join('');

    const pdfHTML = `
<div style="font-family:'Segoe UI',Arial,sans-serif;color:#1e293b;padding:0;">
  <div style="background:#1e293b;color:white;padding:32px 40px;margin-bottom:32px;">
    <div style="display:flex;justify-content:space-between;align-items:flex-end;">
      <div>
        <p style="margin:0;font-size:11px;text-transform:uppercase;letter-spacing:2px;opacity:0.6;font-weight:600;">Informe Ejecutivo</p>
        <h1 style="margin:6px 0 0 0;font-size:24px;font-weight:700;letter-spacing:-0.3px;">BizLens — Reporte de Gestión</h1>
      </div>
      <div style="text-align:right;">
        <p style="margin:0;font-size:12px;opacity:0.6;">Período</p>
        <p style="margin:4px 0 0 0;font-size:18px;font-weight:700;">${MESES[mes-1]} ${anio}</p>
        <p style="margin:6px 0 0 0;font-size:11px;opacity:0.5;">Emitido: ${today}</p>
      </div>
    </div>
  </div>

  <div style="margin:0 40px 28px 40px;">
    <p style="margin:0 0 14px 0;font-size:11px;text-transform:uppercase;letter-spacing:1.5px;color:#64748b;font-weight:700;">Indicadores Clave del Período</p>
    <table style="width:100%;border-collapse:collapse;font-size:13px;">
      <tr>
        <td style="padding:16px 20px;border:1px solid #e2e8f0;width:50%;vertical-align:top;">
          <p style="margin:0;font-size:10px;text-transform:uppercase;letter-spacing:1px;color:#64748b;font-weight:600;">Ingresos Totales</p>
          <p style="margin:8px 0 0 0;font-size:26px;font-weight:800;color:#1e293b;">${formatCurrency(ingresos)}</p>
        </td>
        <td style="padding:16px 20px;border:1px solid #e2e8f0;width:50%;vertical-align:top;">
          <p style="margin:0;font-size:10px;text-transform:uppercase;letter-spacing:1px;color:#64748b;font-weight:600;">Costos Operativos</p>
          <p style="margin:8px 0 0 0;font-size:26px;font-weight:800;color:#1e293b;">${formatCurrency(costos)}</p>
        </td>
      </tr>
      <tr>
        <td style="padding:16px 20px;border:1px solid #e2e8f0;vertical-align:top;">
          <p style="margin:0;font-size:10px;text-transform:uppercase;letter-spacing:1px;color:#64748b;font-weight:600;">Ganancia Bruta</p>
          <p style="margin:8px 0 0 0;font-size:26px;font-weight:800;color:${ganancia >= 0 ? '#166534' : '#991b1b'};">${formatCurrency(ganancia)}</p>
          <p style="margin:4px 0 0 0;font-size:11px;color:#64748b;">Margen: ${margen}%</p>
        </td>
        <td style="padding:16px 20px;border:1px solid #e2e8f0;vertical-align:top;">
          <p style="margin:0;font-size:10px;text-transform:uppercase;letter-spacing:1px;color:#64748b;font-weight:600;">OEE / Alertas</p>
          <p style="margin:8px 0 0 0;font-size:22px;font-weight:800;color:#1e293b;">${oee}% / ${alertas}</p>
        </td>
      </tr>
      <tr>
        <td style="padding:16px 20px;border:1px solid #e2e8f0;vertical-align:top;">
          <p style="margin:0;font-size:10px;text-transform:uppercase;letter-spacing:1px;color:#64748b;font-weight:600;">Producción OK</p>
          <p style="margin:8px 0 0 0;font-size:22px;font-weight:800;color:#1e293b;">${formatNumber(produccion)} <span style="font-size:12px;color:#64748b;font-weight:500;">unidades</span></p>
        </td>
        <td style="padding:16px 20px;border:1px solid #e2e8f0;vertical-align:top;">
          <p style="margin:0;font-size:10px;text-transform:uppercase;letter-spacing:1px;color:#64748b;font-weight:600;">Mermas</p>
          <p style="margin:8px 0 0 0;font-size:22px;font-weight:800;color:#1e293b;">${formatNumber(mermas)} <span style="font-size:12px;color:#64748b;font-weight:500;">unidades (${mermasPct}%)</span></p>
        </td>
      </tr>
    </table>
  </div>

  <div style="margin:0 40px 28px 40px;">
    <p style="margin:0 0 12px 0;font-size:11px;text-transform:uppercase;letter-spacing:1.5px;color:#64748b;font-weight:700;">Evolución Mensual — ${anio}</p>
    <table style="width:100%;border-collapse:collapse;font-size:13px;border:1px solid #e2e8f0;">
      <thead><tr style="background:#f1f5f9;">
        <th style="padding:10px 16px;text-align:left;font-size:10px;text-transform:uppercase;letter-spacing:0.5px;color:#475569;font-weight:700;border-bottom:2px solid #cbd5e1;">Mes</th>
        <th style="padding:10px 16px;text-align:center;font-size:10px;text-transform:uppercase;letter-spacing:0.5px;color:#475569;font-weight:700;border-bottom:2px solid #cbd5e1;">Ingresos</th>
        <th style="padding:10px 16px;text-align:center;font-size:10px;text-transform:uppercase;letter-spacing:0.5px;color:#475569;font-weight:700;border-bottom:2px solid #cbd5e1;">Costos</th>
        <th style="padding:10px 16px;text-align:center;font-size:10px;text-transform:uppercase;letter-spacing:0.5px;color:#475569;font-weight:700;border-bottom:2px solid #cbd5e1;">Resultado</th>
      </tr></thead>
      <tbody>${monthlyRows}</tbody>
    </table>
  </div>

  <div style="margin:0 40px 28px 40px;">
    <p style="margin:0 0 12px 0;font-size:11px;text-transform:uppercase;letter-spacing:1.5px;color:#64748b;font-weight:700;">Top 5 — Productos más rentables</p>
    <table style="width:100%;border-collapse:collapse;font-size:13px;border:1px solid #e2e8f0;">
      <thead><tr style="background:#f1f5f9;">
        <th style="padding:10px 16px;text-align:left;font-size:10px;text-transform:uppercase;color:#475569;font-weight:700;border-bottom:2px solid #cbd5e1;">SKU</th>
        <th style="padding:10px 16px;text-align:left;font-size:10px;text-transform:uppercase;color:#475569;font-weight:700;border-bottom:2px solid #cbd5e1;">Producto</th>
        <th style="padding:10px 16px;text-align:center;font-size:10px;text-transform:uppercase;color:#475569;font-weight:700;border-bottom:2px solid #cbd5e1;">Margen</th>
        <th style="padding:10px 16px;text-align:center;font-size:10px;text-transform:uppercase;color:#475569;font-weight:700;border-bottom:2px solid #cbd5e1;">Unidades</th>
      </tr></thead>
      <tbody>${productRows}</tbody>
    </table>
  </div>

  <div style="margin:0 40px 28px 40px;">
    <p style="margin:0 0 12px 0;font-size:11px;text-transform:uppercase;letter-spacing:1.5px;color:#64748b;font-weight:700;">Análisis Gráfico</p>
    <table style="width:100%;border-collapse:collapse;border:1px solid #e2e8f0;background:#ffffff;">
      <tr>
        <td style="width:60%;padding:16px;border-right:1px solid #e2e8f0;vertical-align:top;">
          <p style="margin:0 0 12px 0;font-size:12px;font-weight:600;color:#334155;text-align:center;">Evolución Ingresos vs Costos</p>
          <div style="width:100%;height:200px;display:flex;justify-content:center;align-items:center;">
            ${evolutionSVG || '<p style="color:#94a3b8;font-size:11px;">Gráfico no disponible</p>'}
          </div>
        </td>
        <td style="width:40%;padding:16px;vertical-align:top;">
          <p style="margin:0 0 12px 0;font-size:12px;font-weight:600;color:#334155;text-align:center;">Distribución de Costos</p>
          <div style="width:100%;height:180px;display:flex;justify-content:center;align-items:center;">
            ${distributionSVG || '<p style="color:#94a3b8;font-size:11px;">Gráfico no disponible</p>'}
          </div>
          <div style="display:flex;flex-wrap:wrap;justify-content:center;gap:8px;margin-top:12px;">${pieLegendHTML}</div>
        </td>
      </tr>
    </table>
  </div>

  <div style="page-break-before:always;"></div>
  <div style="background:#1e293b;color:white;padding:28px 40px;margin-bottom:28px;">
    <p style="margin:0;font-size:11px;text-transform:uppercase;letter-spacing:2px;opacity:0.6;font-weight:600;">Análisis de Inteligencia Artificial</p>
    <h1 style="margin:6px 0 0 0;font-size:20px;font-weight:700;">Reporte Ejecutivo — ${MESES[mes-1]} ${anio}</h1>
    <p style="margin:8px 0 0 0;font-size:11px;opacity:0.5;">Generado por BizLens AI | ${today}</p>
  </div>
  <div style="margin:0 40px 10px 40px;font-size:13px;line-height:1.7;color:#334155;">
    ${finalAiReport ? mdToHtml(finalAiReport) : '<p style="color:#94a3b8;">El reporte de inteligencia artificial no está disponible para este período.</p>'}
  </div>
</div>`;

    // Dynamically import html2pdf
    const html2pdf = (await import('html2pdf.js')).default;
    const container = document.createElement('div');
    container.innerHTML = pdfHTML;
    document.body.appendChild(container);

    await html2pdf(container, {
      margin: 0,
      filename: `BizLens_Reporte_${MESES[mes-1]}_${anio}.pdf`,
      image:    { type: 'jpeg', quality: 0.95 },
      html2canvas: { scale: 2, useCORS: true, logging: false },
      jsPDF:    { unit: 'mm', format: 'a4', orientation: 'portrait' },
    });

    document.body.removeChild(container);
    return finalAiReport;
  }, [data, mes, anio, ingresos, costos, produccion, mermas, oee, alertas, ganancia, margen, mermasPct, getCacheKey, mdToHtml]);

  return { generatePDF, generateAIPrompt, getCacheKey };
}
