import { apiPost } from './api';

export const authService = {
  login: async (credentials: unknown) => {
    return apiPost<unknown>('/api/login', credentials);
  },
  
  logout: async () => {
    return apiPost<unknown>('/api/logout', {});
  },
  
  refreshToken: async (token: string) => {
    return apiPost<unknown>('/api/refresh', { refresh_token: token });
  }
};
