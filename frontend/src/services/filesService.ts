import { apiGet, apiPost, apiPut } from './api';

export const filesService = {
  storeFiles: async (body: unknown) => {
    return apiPost<unknown>('/api/files/store', body);
  },

  getArchivos: async (limit = 100) => {
    return apiGet<unknown>(`/api/archivos?limit=${limit}`);
  },

  getStoredFiles: async (limit = 100) => {
    return apiGet<unknown>(`/api/files/stored?limit=${limit}`);
  },

  customAction: async (urlPath: string, body?: unknown) => {
    if (body) {
      return apiPost<unknown>(urlPath, body);
    }
    return apiGet<unknown>(urlPath);
  },

  rollbackAudited: async (id: number, body: unknown) => {
    return apiPost<unknown>(`/api/files/rollback_audited/${id}`, body);
  },

  updateFile: async (id: number, body: unknown) => {
    return apiPut<unknown>(`/api/files/${id}`, body);
  },
  
  genericGet: async (urlPath: string) => {
    return apiGet<unknown>(urlPath);
  }
};
