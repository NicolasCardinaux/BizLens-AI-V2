/**
 * API Client Registry
 *
 * Patrón: al montar AuthProvider, registra su función `apiFetch` aquí.
 * Los hooks de React Query usan `getRegisteredApiFetch()` para obtenerla.
 *
 * Ventajas:
 *  - Los hooks usan el apiFetch de AuthContext (con 401 + refresh automático)
 *  - Cero dependencias circulares (este módulo no importa nada de React)
 *  - Fallback al token directo del storage si el contexto aún no montó
 */

import { API_URL } from "../config/api";

type ApiFetchFn = (url: string, options?: RequestInit) => Promise<Response>;

let _registeredApiFetch: ApiFetchFn | null = null;

/** Llamar desde AuthProvider.useEffect para registrar el apiFetch del contexto */
export function registerApiFetch(fn: ApiFetchFn): void {
  _registeredApiFetch = fn;
}

/** Limpiar al desmontar (logout) */
export function clearApiFetch(): void {
  _registeredApiFetch = null;
}

// ─── Token helper de fallback (antes de que monte AuthProvider) ───────────────
function getFallbackToken(): string | null {
  const storage =
    localStorage.getItem("bizlens_remember_me") === "true"
      ? localStorage
      : sessionStorage;
  return storage.getItem("bizlens_access_token");
}

// ─── Función core que todos los hooks usan ────────────────────────────────────
/**
 * Realiza un fetch autenticado a la API.
 * Si AuthProvider ya montó, usa su apiFetch (con 401 + refresh).
 * Si todavía no montó, usa el token directo del storage como fallback.
 */
export async function apiFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const fullUrl = `${API_URL}${path}`;

  if (_registeredApiFetch) {
    // Ruta principal: usa AuthContext (maneja refresh automático)
    const res = await _registeredApiFetch(fullUrl, options);
    if (!res.ok) {
      const text = await res.text().catch(() => res.statusText);
      throw new Error(`[${res.status}] ${text}`);
    }
    const text = await res.text();
    return text ? (JSON.parse(text) as T) : (undefined as T);
  }

  // Fallback: fetch directo con token del storage
  const token = getFallbackToken();
  const headers = new Headers(options.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (!headers.has("Content-Type") && !(options.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(fullUrl, { ...options, headers });
  if (!res.ok) {
    const text = await res.text().catch(() => res.statusText);
    throw new Error(`[${res.status}] ${text}`);
  }
  const text = await res.text();
  return text ? (JSON.parse(text) as T) : (undefined as T);
}

// ─── Helpers tipados para uso en servicios ────────────────────────────────────
export const apiGet = <T>(path: string): Promise<T> =>
  apiFetch<T>(path, { method: "GET" });

export const apiPost = <T>(path: string, body?: unknown): Promise<T> =>
  apiFetch<T>(path, {
    method: "POST",
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

export const apiPut = <T>(path: string, body?: unknown): Promise<T> =>
  apiFetch<T>(path, {
    method: "PUT",
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

export const apiDelete = <T = void>(path: string): Promise<T> =>
  apiFetch<T>(path, { method: "DELETE" });

export const apiPatch = <T>(path: string, body?: unknown): Promise<T> =>
  apiFetch<T>(path, {
    method: "PATCH",
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
