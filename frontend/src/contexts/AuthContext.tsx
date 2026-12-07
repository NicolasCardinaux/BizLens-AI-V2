import API_URL from '../config/api';
import { registerApiFetch, clearApiFetch } from '../services/api';
import React, { createContext, useContext, useState, ReactNode, useEffect, useCallback } from 'react';

export type Role = 'gerente' | 'operario' | 'analista_it' | 'superadmin' | 'superadmin_global' | 'superadmin_tenant';

interface User {
  id?: number;
  name: string;
  email?: string;
  role: Role;
  empresa?: string;
}

export interface TenantInfo {
  id: number;
  nombre: string;
  slug?: string;
  plan: string;
  ia_engine: string;
  logo_url?: string;
  color_marca?: string;
  role_en_tenant: string;
  es_primario: boolean;
}

interface AuthContextType {
  user: User | null;
  activeTenant: TenantInfo | null;
  tenants: TenantInfo[];
  login: (email: string, password: string, rememberMe?: boolean) => Promise<boolean>;
  logout: () => void;
  switchTenant: (tenantId: number) => Promise<boolean>;
  getToken: () => string | null;
  apiFetch: (url: string, options?: RequestInit) => Promise<Response>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const isRememberMe = () => localStorage.getItem('bizlens_remember_me') === 'true';
const getStorageInstance = () => isRememberMe() ? localStorage : sessionStorage;

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<User | null>(() => {
    const savedUser = getStorageInstance().getItem('bizlens_user');
    return savedUser ? JSON.parse(savedUser) : null;
  });

  const [tenants, setTenants] = useState<TenantInfo[]>(() => {
    const saved = getStorageInstance().getItem('bizlens_tenants');
    return saved ? JSON.parse(saved) : [];
  });

  const [activeTenant, setActiveTenant] = useState<TenantInfo | null>(() => {
    const saved = getStorageInstance().getItem('bizlens_active_tenant');
    return saved ? JSON.parse(saved) : null;
  });

  const getStorage = useCallback(() => {
    return getStorageInstance();
  }, []);

  useEffect(() => {
    const storage = getStorage();
    if (user) {
      storage.setItem('bizlens_user', JSON.stringify(user));
    } else {
      localStorage.removeItem('bizlens_user');
      localStorage.removeItem('bizlens_access_token');
      localStorage.removeItem('bizlens_refresh_token');
      localStorage.removeItem('bizlens_remember_me');
      localStorage.removeItem('bizlens_tenants');
      localStorage.removeItem('bizlens_active_tenant');
      sessionStorage.removeItem('bizlens_user');
      sessionStorage.removeItem('bizlens_access_token');
      sessionStorage.removeItem('bizlens_refresh_token');
      sessionStorage.removeItem('bizlens_tenants');
      sessionStorage.removeItem('bizlens_active_tenant');
    }
  }, [user]);

  useEffect(() => {
    if (tenants.length > 0) {
      const storage = getStorage();
      storage.setItem('bizlens_tenants', JSON.stringify(tenants));
    }
  }, [tenants]);

  useEffect(() => {
    if (activeTenant) {
      const storage = getStorage();
      storage.setItem('bizlens_active_tenant', JSON.stringify(activeTenant));
    }
  }, [activeTenant]);

  // Verificar sesión al montar (GET /me)
  useEffect(() => {
    const token = getStorageInstance().getItem('bizlens_access_token');
    if (token && user) {
      fetch(`${API_URL}/api/auth/me`, {
        headers: { 'Authorization': `Bearer ${token}` }
      }).then(res => {
        if (!res.ok) {
          tryRefresh();
        }
      }).catch(() => {});
    }
  }, []);

  const tryRefresh = async (): Promise<string | null> => {
    const refreshToken = getStorageInstance().getItem('bizlens_refresh_token');
    if (!refreshToken) {
      setUser(null);
      return null;
    }
    try {
      const res = await fetch(`${API_URL}/api/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: refreshToken })
      });
      if (res.ok) {
        const data = await res.json();
        const storage = getStorage();
        storage.setItem('bizlens_access_token', data.access_token);
        return data.access_token;
      } else {
        setUser(null);
        return null;
      }
    } catch {
      setUser(null);
      return null;
    }
  };

  // ── Monitoreo de actividad del usuario (Sliding Session) ───────────────────
  // Tiempo de inactividad máxima antes de caducar la sesión: 45 minutos
  const INACTIVITY_TIMEOUT_MS = 45 * 60 * 1000;
  const lastActivityRef = React.useRef<number>(Date.now());

  useEffect(() => {
    if (!user) return;

    let lastThrottled = 0;
    const updateActivity = () => {
      const now = Date.now();
      if (now - lastThrottled > 2000) { // throttle 2s
        lastThrottled = now;
        lastActivityRef.current = now;
      }
    };

    window.addEventListener('mousemove', updateActivity, { passive: true });
    window.addEventListener('mousedown', updateActivity, { passive: true });
    window.addEventListener('keydown', updateActivity, { passive: true });
    window.addEventListener('scroll', updateActivity, { passive: true });
    window.addEventListener('touchstart', updateActivity, { passive: true });

    // Chequeo periódico cada 5 minutos:
    // 1. Si el usuario está activo (movió el mouse, clickeó o escribió), renueva el token en segundo plano.
    // 2. Si estuvo inactivo por más de 45 minutos continuos sin tocar nada, caduca la sesión por seguridad.
    const interval = setInterval(() => {
      const idleTime = Date.now() - lastActivityRef.current;
      if (idleTime >= INACTIVITY_TIMEOUT_MS) {
        setUser(null);
        if (window.location.pathname !== '/login' && window.location.pathname !== '/') {
          window.location.href = '/login?expired=inactivity';
        }
      } else {
        tryRefresh();
      }
    }, 5 * 60 * 1000);

    return () => {
      window.removeEventListener('mousemove', updateActivity);
      window.removeEventListener('mousedown', updateActivity);
      window.removeEventListener('keydown', updateActivity);
      window.removeEventListener('scroll', updateActivity);
      window.removeEventListener('touchstart', updateActivity);
      clearInterval(interval);
    };
  }, [user]);

  const getToken = useCallback(() => {
    return getStorageInstance().getItem('bizlens_access_token');
  }, []);

  // Fetch wrapper que incluye Bearer token automáticamente
  const apiFetch = useCallback(async (url: string, options: RequestInit = {}): Promise<Response> => {
    const token = getStorageInstance().getItem('bizlens_access_token');
    const headers = new Headers(options.headers || {});
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
    if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
      headers.set('Content-Type', 'application/json');
    }

    let res = await fetch(url, { ...options, headers });

    // Si responde 401, intentar refresh y reintentar una vez
    if (res.status === 401) {
      if (token) {
        const newToken = await tryRefresh();
        if (newToken) {
          headers.set('Authorization', `Bearer ${newToken}`);
          res = await fetch(url, { ...options, headers });
        } else {
          // Token expirado y no se pudo renovar -> limpiar sesión y redirigir
          setUser(null);
          if (window.location.pathname !== '/login' && window.location.pathname !== '/') {
            window.location.href = '/login?expired=1';
          }
        }
      } else if (window.location.pathname !== '/login' && window.location.pathname !== '/') {
        setUser(null);
        window.location.href = '/login?expired=1';
      }
    }

    return res;
  }, []);

  // ── Registrar apiFetch en el módulo de servicios para que React Query lo use ─
  useEffect(() => {
    registerApiFetch(apiFetch);
    return () => clearApiFetch(); // limpiar al desmontar
  }, [apiFetch]);


  const login = async (email: string, password: string, rememberMe = false): Promise<boolean> => {
    try {
      const res = await fetch(`${API_URL}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password })
      });
      if (res.ok) {
        const data = await res.json();
        
        if (rememberMe) {
          localStorage.setItem('bizlens_remember_me', 'true');
          localStorage.setItem('bizlens_remembered_email', email);
        } else {
          localStorage.removeItem('bizlens_remember_me');
        }
        
        const storage = rememberMe ? localStorage : sessionStorage;
        storage.setItem('bizlens_access_token', data.access_token);
        storage.setItem('bizlens_refresh_token', data.refresh_token);
        
        // Guardar tenants y tenant activo
        const tenantsList: TenantInfo[] = data.tenants || [];
        const activeTenantId = data.active_tenant_id;
        const active = tenantsList.find(t => t.id === activeTenantId) || tenantsList[0] || null;
        
        setTenants(tenantsList);
        setActiveTenant(active);
        
        setUser({ 
          id: data.user.id,
          name: data.user.nombre, 
          email: data.user.email,
          role: (active?.role_en_tenant || data.user.role) as Role,
          empresa: data.user.empresa
        });
        return true;
      }
      return false;
    } catch (e) {
      console.error("Login error", e);
      return false;
    }
  };

  /**
   * Cambia el tenant activo del usuario.
   * Llama a /api/auth/switch-tenant, obtiene un nuevo token con el tenant_id inyectado
   * y actualiza el estado global.
   */
  const switchTenant = async (tenantId: number): Promise<boolean> => {
    try {
      const token = getToken();
      const res = await fetch(`${API_URL}/api/auth/switch-tenant`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ tenant_id: tenantId })
      });

      if (res.ok) {
        const data = await res.json();
        const storage = getStorage();
        storage.setItem('bizlens_access_token', data.access_token);

        const newActive = tenants.find(t => t.id === tenantId) || null;
        setActiveTenant(newActive);
        
        if (newActive) {
          storage.setItem('bizlens_active_tenant', JSON.stringify(newActive));
        }

        // Actualizar rol del usuario según el rol en el nuevo tenant
        if (newActive) {
          setUser(prev => prev ? { ...prev, role: data.role_en_tenant as Role } : prev);
        }

        return true;
      }
      return false;
    } catch (e) {
      console.error("Switch tenant error", e);
      return false;
    }
  };

  const logout = () => {
    setUser(null);
    setTenants([]);
    setActiveTenant(null);
  };

  return (
    <AuthContext.Provider value={{ user, activeTenant, tenants, login, logout, switchTenant, getToken, apiFetch } as any}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
