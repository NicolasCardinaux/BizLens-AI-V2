/**
 * BizLens AI — React Query Hooks
 *
 * Capa de data fetching unificada usando TanStack Query v5.
 * Usa el registry de api.ts para acceder al apiFetch de AuthContext
 * (con manejo automático de 401 + refresh token).
 *
 * Uso:
 *   const { data, isLoading, error } = useDashboardData(6);
 *   const mutation = useGenerateAIReport();
 *   mutation.mutate(); // dispara el request
 */

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiGet, apiPost, apiDelete, apiPut } from "../services/api";

// ═══════════════════════════════════════════════════════════════
// QUERY KEYS — centralizados para invalidación precisa
// ═══════════════════════════════════════════════════════════════
export const queryKeys = {
  dashboard:      (mes: number)                         => ["dashboard", mes]        as const,
  files: {
    stored:                                                ["files", "stored"]        as const,
    processed:                                             ["files", "processed"]     as const,
    detail:       (id: number)                         => ["files", id]              as const,
  },
  users: {
    list:                                                  ["users"]                  as const,
    detail:       (id: number)                         => ["users", id]              as const,
  },
  kpis:           (mes: number)                         => ["kpis", mes]             as const,
  aiReport:                                                ["ai-report"]              as const,
  auditLogs:      (filters?: Record<string, unknown>)   => ["audit-logs", filters]   as const,
  departamentos:                                           ["departamentos"]           as const,
  parametros:                                              ["parametros"]              as const,
  alertas:                                                 ["alertas"]                as const,
  iaConfig:                                                ["ia-config"]              as const,
  tenants:                                                 ["tenants"]                as const,
};

// ═══════════════════════════════════════════════════════════════
// DASHBOARD
// ═══════════════════════════════════════════════════════════════

export interface KPIs {
  ingresos?: number;
  costos?: number;
  produccion?: number;
  mermas?: number;
  operarios?: number;
  [key: string]: unknown;
}

export interface DashboardData {
  kpis?: KPIs;
  chartData?: Array<{ name: string; [key: string]: unknown }>;
  tableData?: Array<{ [key: string]: unknown }>;
  alerts?: Array<{ id: number; type: string; message: string; severity: string }>;
  [key: string]: unknown;
}

export function useDashboardData(mes: number) {
  return useQuery<DashboardData>({
    queryKey: queryKeys.dashboard(mes),
    queryFn: () => apiGet<DashboardData>(`/api/reports/dashboard?mes=${mes}`),
    staleTime: 1000 * 60 * 5, // 5 min — el dashboard no cambia tan seguido
  });
}

// ═══════════════════════════════════════════════════════════════
// AI REPORT
// ═══════════════════════════════════════════════════════════════

export interface AIReportResponse {
  content?: string;
  response?: string;
  [key: string]: unknown;
}

export function useGenerateAIReport() {
  return useMutation<AIReportResponse, Error, Record<string, unknown> | undefined>({
    mutationFn: (payload = {}) =>
      apiPost<AIReportResponse>("/api/reports/generate-ai-content", payload),
  });
}

// ═══════════════════════════════════════════════════════════════
// FILES
// ═══════════════════════════════════════════════════════════════

export interface StoredFile {
  id: number;
  nombre_archivo: string;
  tipo_archivo?: string;
  tamano_bytes?: number;
  descripcion?: string;
  prioridad?: string;
  estado: string;
  created_at: string;
  uploaded_by_name?: string;
}

export interface ProcessedFile {
  id_carga: number;
  nombre_archivo: string;
  fecha_carga: string;
  estado: string;
  registros_extraidos: number;
  mensaje?: string;
}

export function useStoredFiles() {
  return useQuery<StoredFile[]>({
    queryKey: queryKeys.files.stored,
    queryFn: () => apiGet<StoredFile[]>("/api/files/stored"),
  });
}

export function useProcessedFiles() {
  return useQuery<ProcessedFile[]>({
    queryKey: queryKeys.files.processed,
    queryFn: () => apiGet<ProcessedFile[]>("/api/files/history"),
  });
}

export function useDeleteStoredFile() {
  const qc = useQueryClient();
  return useMutation<void, Error, number>({
    mutationFn: (id) => apiDelete(`/api/files/stored/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.files.stored }),
  });
}

export function useDeleteProcessedFile() {
  const qc = useQueryClient();
  return useMutation<void, Error, number>({
    mutationFn: (id) => apiDelete(`/api/files/history/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.files.processed }),
  });
}

// ═══════════════════════════════════════════════════════════════
// USERS
// ═══════════════════════════════════════════════════════════════

export interface UserData {
  id: number;
  nombre: string;
  email: string;
  role: string;
  empresa?: string;
  telefono?: string;
  departamento?: string;
  ubicacion?: string;
  is_active: number;
  created_at: string;
}

export function useUsers() {
  return useQuery<UserData[]>({
    queryKey: queryKeys.users.list,
    queryFn: () => apiGet<UserData[]>("/api/users"),
  });
}

export function useCreateUser() {
  const qc = useQueryClient();
  return useMutation<UserData, Error, Partial<UserData> & { password: string }>({
    mutationFn: (data) => apiPost<UserData>("/api/users", data),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.users.list }),
  });
}

export function useUpdateUser() {
  const qc = useQueryClient();
  return useMutation<UserData, Error, { id: number; data: Partial<UserData> }>({
    mutationFn: ({ id, data }) => apiPut<UserData>(`/api/users/${id}`, data),
    onSuccess: (_, { id }) => {
      qc.invalidateQueries({ queryKey: queryKeys.users.list });
      qc.invalidateQueries({ queryKey: queryKeys.users.detail(id) });
    },
  });
}

export function useDeleteUser() {
  const qc = useQueryClient();
  return useMutation<void, Error, number>({
    mutationFn: (id) => apiDelete(`/api/users/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.users.list }),
  });
}

// ═══════════════════════════════════════════════════════════════
// DEPARTAMENTOS
// ═══════════════════════════════════════════════════════════════

export interface Departamento {
  id: number;
  nombre: string;
  descripcion?: string;
  color?: string;
  icono?: string;
  activo: boolean;
  created_at: string;
}

export function useDepartamentos() {
  return useQuery<Departamento[]>({
    queryKey: queryKeys.departamentos,
    queryFn: () => apiGet<Departamento[]>("/api/departamentos"),
    staleTime: 1000 * 60 * 10,
  });
}

export function useCreateDepartamento() {
  const qc = useQueryClient();
  return useMutation<Departamento, Error, Partial<Departamento>>({
    mutationFn: (data) => apiPost<Departamento>("/api/departamentos", data),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.departamentos }),
  });
}

export function useUpdateDepartamento() {
  const qc = useQueryClient();
  return useMutation<Departamento, Error, { id: number; data: Partial<Departamento> }>({
    mutationFn: ({ id, data }) => apiPut<Departamento>(`/api/departamentos/${id}`, data),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.departamentos }),
  });
}

export function useDeleteDepartamento() {
  const qc = useQueryClient();
  return useMutation<void, Error, number>({
    mutationFn: (id) => apiDelete(`/api/departamentos/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.departamentos }),
  });
}

// ═══════════════════════════════════════════════════════════════
// AUDIT LOGS
// ═══════════════════════════════════════════════════════════════

export interface AuditLog {
  id: number;
  user_id?: number;
  user_email?: string;
  action: string;
  endpoint?: string;
  method?: string;
  status_code?: number;
  ip_address?: string;
  details?: string;
  timestamp?: string;
}

export function useAuditLogs(filters?: Record<string, string>) {
  const params = filters ? `?${new URLSearchParams(filters).toString()}` : "";
  return useQuery<AuditLog[]>({
    queryKey: queryKeys.auditLogs(filters),
    queryFn: () => apiGet<AuditLog[]>(`/api/logs${params}`),
  });
}

// ═══════════════════════════════════════════════════════════════
// IA CONFIG
// ═══════════════════════════════════════════════════════════════

export interface IAConfig {
  id: number;
  modelo_activo: string;
  temperatura: number;
  chunk_size: number;
  chunk_overlap: number;
  embedding_dimensions: number;
  system_prompt?: string;
  custom_instructions?: string;
  use_local_model: number;
  has_api_key: boolean;
}

export function useIAConfig() {
  return useQuery<IAConfig>({
    queryKey: queryKeys.iaConfig,
    queryFn: () => apiGet<IAConfig>("/api/ia/config"),
    staleTime: 1000 * 60 * 5,
  });
}

export function useUpdateIAConfig() {
  const qc = useQueryClient();
  return useMutation<IAConfig, Error, Partial<IAConfig>>({
    mutationFn: (data) => apiPut<IAConfig>("/api/ia/config", data),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.iaConfig }),
  });
}

// ═══════════════════════════════════════════════════════════════
// ALERTAS
// ═══════════════════════════════════════════════════════════════

export interface Alerta {
  id: number;
  tipo: string;
  mensaje: string;
  severidad: "info" | "warning" | "error" | "success";
  leida: boolean;
  created_at: string;
  [key: string]: unknown;
}

export function useAlertas() {
  return useQuery<Alerta[]>({
    queryKey: queryKeys.alertas,
    queryFn: () => apiGet<Alerta[]>("/api/alertas"),
    refetchInterval: 1000 * 60 * 2, // auto-refetch cada 2 min
  });
}

export function useMarcarAlertaLeida() {
  const qc = useQueryClient();
  return useMutation<void, Error, number>({
    mutationFn: (id) => apiPut<void>(`/api/alertas/${id}/leer`, {}),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.alertas }),
  });
}
