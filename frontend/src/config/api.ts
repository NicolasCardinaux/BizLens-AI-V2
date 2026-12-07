/**
 * src/config/api.ts — BizLens AI Enterprise
 * 
 * Punto único de verdad para la URL base de la API.
 * Usar esta constante en TODOS los fetch/calls en lugar de import.meta.env directamente.
 * 
 * Prioridad:
 * 1. Variable de entorno VITE_API_URL (del .env del frontend)
 * 2. Fallback a localhost:8000 para desarrollo local
 */

export const API_URL: string =
  (import.meta.env.VITE_API_URL as string) || 'http://localhost:8000';

export const API_BASE = API_URL;

export default API_URL;
