// ============================================================
// BizLens — Tipos del Sistema de Módulos Empresariales
// Fase 0: Contrato de datos para config_ui de MetadatosGraficos
// ============================================================

export type KpiTipo = 'suma' | 'promedio' | 'conteo' | 'max' | 'min';
export type KpiFormato = 'numero' | 'porcentaje' | 'moneda' | 'dias';

export interface KpiConfig {
  nombre: string;          // "Total de Empleados"
  columna: string;         // "Dias_Trabajados"
  tipo: KpiTipo;
  unidad?: string;         // "días", "horas", "ud"
  formato?: KpiFormato;
  icono?: string;          // emoji
  prioridad?: number;
}

export type ChartType =
  | 'bar'
  | 'bar_horizontal'
  | 'line'
  | 'area'
  | 'pie'
  | 'donut'
  | 'composed'
  | 'radar'
  | 'tendencia';

export type AggregationType = 'sum' | 'avg' | 'count' | 'max' | 'none';

export interface ChartConfig {
  type: ChartType;
  title: string;
  xKey: string;
  dataKey: string;
  secondaryDataKey?: string | null;
  agregacion?: AggregationType;
  descripcion?: string;
  insight_ai?: string;     // "Las ausencias se concentran en 3 empleados"
  prioridad?: number;
  precomputed_data?: Record<string, unknown>[];
}

export interface RankingConfig {
  titulo: string;
  columna_entidad: string;
  columna_valor: string;
  orden: 'asc' | 'desc';
  descripcion?: string;
  top_n: number;
}

export type AlertaSeveridad = 'info' | 'advertencia' | 'critico';

export interface AlertaConfig {
  tipo: 'anomalia' | 'tendencia' | 'umbral';
  mensaje: string;
  severidad: AlertaSeveridad;
}

export interface ModuleConfigUI {
  origen?: string;
  dominio?: string;
  descripcion?: string;
  conclusion_ai?: string;
  recomendaciones?: string[];
  columna_fecha?: string | null;
  original_filename?: string;
  kpis: KpiConfig[];
  charts: ChartConfig[];
  // Campos nuevos (opcionales para backward-compat con módulos existentes en DB)
  rankings?: RankingConfig[];
  alertas_datos?: AlertaConfig[];
}

export interface ModuleOrigen {
  origen: string;
  config_ui: ModuleConfigUI;
  registros: number;
  updated_at: string | null;
}

/** KPI con valor real calculado desde /api/dynamic/kpis */
export interface ComputedKpi {
  nombre: string;
  valor: number;
  unidad: string;
  origen: string;
  icono?: string;
  color?: string;
}

// ─── Helpers de formato ────────────────────────────────────────────────────

/** Mapa de colores por dominio de negocio */
export const DOMAIN_COLORS: Record<string, string> = {
  asistencia:    '#6366f1',
  rrhh:          '#8b5cf6',
  contabilidad:  '#10b981',
  inventario:    '#06b6d4',
  logistica:     '#f59e0b',
  ventas:        '#0ea5e9',
  compras:       '#ec4899',
  calidad:       '#22c55e',
  produccion:    '#f97316',
  otro:          '#64748b',
};

/** Primera letra mayúscula en cada palabra */
export function titleCase(s: string): string {
  if (!s) return s;
  return s
    .replace(/[_-]/g, ' ')
    .split(' ')
    .filter(Boolean)
    .map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
}

/** Formatear número con K/M según magnitud */
export function fmtNum(v: number | null | undefined, decimals = 1): string {
  if (v == null || isNaN(Number(v))) return '—';
  const n = Number(v);
  if (Math.abs(n) >= 1_000_000_000) return (n / 1_000_000_000).toFixed(decimals) + 'B';
  if (Math.abs(n) >= 1_000_000)     return (n / 1_000_000).toFixed(decimals) + 'M';
  if (Math.abs(n) >= 1_000)         return (n / 1_000).toFixed(decimals) + 'K';
  return Number.isInteger(n) ? n.toString() : n.toFixed(decimals);
}

/** Agregar datos client-side cuando no hay precomputed_data */
export function aggregateClientSide(
  datos: Record<string, unknown>[],
  xKey: string,
  dataKey: string,
  agg: AggregationType,
): Record<string, unknown>[] {
  if (agg === 'none' || !datos.length) return datos;

  // Para 'count', contar filas por categoría sin necesitar un dataKey numérico
  if (agg === 'count') {
    const counts: Record<string, number> = {};
    for (const row of datos) {
      const key = String(row[xKey] ?? 'Sin categoría').trim();
      counts[key] = (counts[key] || 0) + 1;
    }
    return Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .map(([name, count]) => ({ [xKey]: name, [dataKey]: count }));
  }

  const groups: Record<string, number[]> = {};
  for (const row of datos) {
    const key = String(row[xKey] ?? 'Sin categoría').trim();
    const val = parseFloat(String(row[dataKey] ?? ''));
    if (!groups[key]) groups[key] = [];
    if (!isNaN(val)) {
      groups[key].push(val);
    }
  }

  return Object.entries(groups)
    .filter(([, vals]) => vals.length > 0)
    .map(([name, vals]) => {
      let value: number;
      switch (agg) {
        case 'sum':   value = vals.reduce((a, b) => a + b, 0); break;
        case 'avg':   value = vals.reduce((a, b) => a + b, 0) / vals.length; break;
        case 'max':   value = Math.max(...vals); break;
        default:      value = vals[0];
      }
      return { [xKey]: name, [dataKey]: parseFloat(value.toFixed(2)) };
    });
}
