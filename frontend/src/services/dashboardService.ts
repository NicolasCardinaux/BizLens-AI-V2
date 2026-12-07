import { apiGet, apiPost, apiDelete } from './api';

export interface DashboardStatsResponse {
  [key: string]: unknown;
}

export interface KpiResponse {
  [key: string]: unknown;
}

export interface IntelligenceResponse {
  [key: string]: unknown;
}

export const dashboardService = {
  getStats: async (mes: number, anio: number) => {
    return apiGet<DashboardStatsResponse>(`/api/dashboard/stats?mes=${mes}&anio=${anio}`);
  },

  getKpis: async (mes: number, anio: number) => {
    return apiGet<KpiResponse>(`/api/kpis?mes=${mes}&anio=${anio}`);
  },

  getIntelligence: async (mes: number, anio: number) => {
    return apiGet<IntelligenceResponse>(`/api/intelligence?mes=${mes}&anio=${anio}`);
  },

  getAllModulesContext: async () => {
    return apiGet<unknown>('/api/dynamic/all-modules-context');
  },

  getDynamicKpis: async () => {
    return apiGet<unknown>('/api/dynamic/kpis');
  },

  generateAiContent: async (body: unknown) => {
    return apiPost<unknown>('/api/reports/generate-ai-content', body);
  },

  deleteModule: async (origen: string) => {
    return apiDelete<unknown>(`/api/dynamic/origenes/${encodeURIComponent(origen)}`);
  }
};
