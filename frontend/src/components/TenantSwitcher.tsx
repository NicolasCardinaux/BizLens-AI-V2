import API_URL from '../config/api';
import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { BuildingIcon, ChevronDownIcon, CheckIcon, ArrowLeftRightIcon, PlusIcon, XIcon } from 'lucide-react';
import { useAuth, TenantInfo } from '../contexts/AuthContext';

interface TenantSwitcherProps {
  compact?: boolean;
}

export function TenantSwitcher({ compact = false }: TenantSwitcherProps) {
  const { tenants, activeTenant, switchTenant, apiFetch } = useAuth();
  const [isOpen,            setIsOpen]            = useState(false);
  const [switching,         setSwitching]          = useState(false);
  const [showCreateModal,   setShowCreateModal]    = useState(false);
  const [newWorkspaceName,  setNewWorkspaceName]   = useState('');
  const [creatingWorkspace, setCreatingWorkspace]  = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const handleSwitch = async (tenantId: number) => {
    if (tenantId === activeTenant?.id || switching) return;
    setSwitching(true);
    const ok = await switchTenant(tenantId);
    setSwitching(false);
    setIsOpen(false);
    if (ok) window.location.reload();
  };

  const createWorkspace = async () => {
    if (!newWorkspaceName.trim()) return;
    setCreatingWorkspace(true);
    try {
      const res = await apiFetch(`${API_URL}/api/onboarding/create-workspace`, {
        method: 'POST',
        body: JSON.stringify({ nombre: newWorkspaceName }),
      });
      const data = await res.json();
      if (res.ok) {
        // Guardar nuevo token y recargar para entrar al nuevo workspace
        const storage = localStorage.getItem('bizlens_remember_me') === 'true' ? localStorage : sessionStorage;
        storage.setItem('bizlens_access_token', data.access_token);
        
        // Actualizar tenants en storage local
        const currentTenantsStr = storage.getItem('bizlens_tenants');
        const currentTenants = currentTenantsStr ? JSON.parse(currentTenantsStr) : [];
        const newTenant = { ...data.tenant, role_en_tenant: 'superadmin_tenant' };
        currentTenants.push(newTenant);
        
        storage.setItem('bizlens_tenants', JSON.stringify(currentTenants));
        storage.setItem('bizlens_active_tenant', JSON.stringify(newTenant));
        
        window.location.reload();
      }
    } catch { }
    setCreatingWorkspace(false);
  };

  const planColors: Record<string, string> = {
    trial:      'text-amber-500',
    starter:    'text-sky-400',
    business:   'text-indigo-400',
    enterprise: 'text-emerald-400',
  };

  // Si no hay tenants cargados, igual renderizar (para mostrar el botón de crear)
  const hasTenants = tenants && tenants.length > 0;

  if (!hasTenants) return null;

  return (
    <>
      <div ref={ref} className="relative">
        {/* Botón disparador */}
        <button
          onClick={() => setIsOpen(!isOpen)}
          className="flex items-center gap-2.5 px-2 py-1.5 rounded-md hover:bg-white/5 transition-all duration-200 group"
          title="Cambiar empresa activa"
        >
          <div
            className="w-5 h-5 rounded flex items-center justify-center shrink-0 opacity-90 group-hover:opacity-100 transition-opacity"
            style={{ backgroundColor: activeTenant?.color_marca || '#4F46E5' }}
          >
            {activeTenant?.logo_url ? (
              <img src={`${API_URL}${activeTenant.logo_url}`} alt="" className="w-full h-full object-cover rounded" />
            ) : (
              <BuildingIcon className="w-3 h-3 text-white" />
            )}
          </div>

          {!compact && (
            <span className="text-[13px] font-medium text-slate-300 group-hover:text-white transition-colors max-w-[130px] truncate">
              {activeTenant?.nombre || 'Sin empresa'}
            </span>
          )}

          <ArrowLeftRightIcon className="w-3 h-3 text-slate-500 group-hover:text-slate-300 transition-colors ml-1" />
        </button>

        {/* Dropdown */}
        <AnimatePresence>
          {isOpen && (
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: -8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: -8 }}
              transition={{ duration: 0.15 }}
              className="absolute top-full mt-2 right-0 w-72 z-50 rounded-xl border border-white/10 shadow-2xl overflow-hidden"
              style={{
                background: 'linear-gradient(135deg, rgba(15,23,42,0.98) 0%, rgba(30,41,59,0.98) 100%)',
                backdropFilter: 'blur(20px)',
              }}
            >
              {/* Header */}
              <div className="px-4 py-3 border-b border-white/10">
                <p className="text-xs font-bold uppercase tracking-widest text-textMuted">Mis Empresas</p>
                <p className="text-xs text-textMuted mt-0.5 opacity-60">
                  Seleccioná una empresa para cambiar el contexto
                </p>
              </div>

              {/* Lista de tenants */}
              <div className="p-2 max-h-64 overflow-y-auto">
                {tenants.map((tenant) => {
                  const isActive = tenant.id === activeTenant?.id;
                  return (
                    <button
                      key={tenant.id}
                      onClick={() => handleSwitch(tenant.id)}
                      disabled={switching}
                      className={`w-full flex items-center gap-3 p-3 rounded-lg transition-all duration-200 text-left ${
                        isActive
                          ? 'bg-primary/15 border border-primary/30'
                          : 'hover:bg-white/5 border border-transparent hover:border-white/10'
                      } ${switching ? 'opacity-50 cursor-wait' : ''}`}
                    >
                      <div
                        className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 shadow-sm"
                        style={{ backgroundColor: tenant.color_marca || '#4F46E5' }}
                      >
                        {tenant.logo_url ? (
                          <img src={`${API_URL}${tenant.logo_url}`} alt="" className="w-full h-full object-cover rounded-lg" />
                        ) : (
                          <BuildingIcon className="w-5 h-5 text-white" />
                        )}
                      </div>

                      <div className="flex-1 min-w-0">
                        <p className={`text-sm font-semibold truncate ${isActive ? 'text-primary' : 'text-textMain'}`}>
                          {tenant.nombre}
                        </p>
                        <div className="flex items-center gap-2 mt-0.5">
                          <span className={`text-[10px] font-bold uppercase tracking-wider ${planColors[tenant.plan] || 'text-textMuted'}`}>
                            {tenant.plan}
                          </span>
                          <span className="text-textMuted opacity-40">·</span>
                          <span className="text-[10px] text-textMuted capitalize">{tenant.role_en_tenant}</span>
                        </div>
                      </div>

                      {isActive && (
                        <div className="w-5 h-5 rounded-full bg-primary/20 flex items-center justify-center shrink-0">
                          <CheckIcon className="w-3 h-3 text-primary" />
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Footer: crear nueva empresa */}
              <div className="border-t border-white/10">
                <button
                  onClick={() => { setIsOpen(false); setShowCreateModal(true); }}
                  className="w-full flex items-center gap-2 px-4 py-3 text-sm font-semibold text-primary hover:bg-primary/10 transition-colors"
                >
                  <PlusIcon className="w-4 h-4" />
                  Crear nueva empresa
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Modal: Crear workspace */}
      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {showCreateModal && (
            <div
              className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
              onClick={e => e.target === e.currentTarget && setShowCreateModal(false)}
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: 16 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="bg-white dark:bg-surface border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl w-full max-w-sm p-6"
              >
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h3 className="text-base font-bold text-textMain">Nueva empresa / workspace</h3>
                    <p className="text-xs text-textMuted mt-0.5">
                      Entorno completamente aislado, mismo usuario.
                    </p>
                  </div>
                  <button onClick={() => setShowCreateModal(false)} className="text-textMuted hover:text-textMain">
                    <XIcon className="w-5 h-5" />
                  </button>
                </div>

                <input
                  type="text"
                  value={newWorkspaceName}
                  onChange={e => setNewWorkspaceName(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && createWorkspace()}
                  placeholder="Ej: Mi Segunda Empresa SA"
                  autoFocus
                  className="w-full px-4 py-2.5 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-textMain mb-4 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 bg-white dark:bg-background transition-all"
                />

                <div className="flex gap-3">
                  <button
                    onClick={() => setShowCreateModal(false)}
                    className="flex-1 py-2.5 text-sm font-semibold text-textMuted hover:text-textMain border border-slate-200 dark:border-slate-700 rounded-xl transition-colors hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    Cancelar
                  </button>
                  <button
                    onClick={createWorkspace}
                    disabled={!newWorkspaceName.trim() || creatingWorkspace}
                    className="flex-1 py-2.5 text-sm font-bold bg-primary hover:bg-primary/90 text-white rounded-xl transition-colors disabled:opacity-50 flex items-center justify-center gap-2 shadow-md shadow-primary/25"
                  >
                    {creatingWorkspace
                      ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      : <PlusIcon className="w-4 h-4" />
                    }
                    {creatingWorkspace ? 'Creando…' : 'Crear'}
                  </button>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>,
        document.body
      )}
    </>
  );
}
