import API_URL from '../config/api';
import React, { useState, useRef, useEffect } from 'react';
import { AppLayout } from '../components/AppLayout';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { motion, AnimatePresence } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { useToast } from '../components/Toast';
import { 
  UserIcon, 
  SettingsIcon, 
  ShieldIcon, 
  CameraIcon,
  MoonIcon,
  SunIcon,
  BellIcon,
  GlobeIcon,
  KeyIcon,
  SmartphoneIcon,
  ClockIcon,
  XIcon,
  CheckCircle2Icon,
  SaveIcon,
  ImageIcon,
  MailIcon,
  PhoneIcon,
  BuildingIcon,
  MapPinIcon,
  BriefcaseIcon,
  ChevronDownIcon,
  EyeIcon,
  EyeOffIcon,
  AlertTriangleIcon
} from 'lucide-react';

export function PerfilPage() {
  const { user, login, tenants, activeTenant, switchTenant, apiFetch } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const { t, i18n } = useTranslation();
  const { error, success } = useToast();
  
  const [notifEnabled, setNotifEnabled] = useState(true);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [toastType, setToastType] = useState<'success'|'error'>('success');
  
  const showToast = (msg: string, type: 'success'|'error' = 'success') => {
    setToastMessage(msg);
    setToastType(type);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Language Dropdown
  const [isLangDropdownOpen, setIsLangDropdownOpen] = useState(false);
  const langDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (langDropdownRef.current && !langDropdownRef.current.contains(event.target as Node)) {
        setIsLangDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const changeLang = (lang: string) => {
    i18n.changeLanguage(lang);
    try {
      localStorage.setItem('bizlens_lang', lang);
      localStorage.setItem('i18nextLng', lang);
    } catch { /* ignore */ }
    setIsLangDropdownOpen(false);
    const langNames: Record<string, string> = {
      es: 'Español (Latinoamérica)',
      en: 'English (US)',
      pt: 'Português (Brasil)',
    };
    success(
      lang === 'es' ? 'Idioma actualizado' : lang === 'pt' ? 'Idioma atualizado' : 'Language updated',
      lang === 'es' 
        ? `La plataforma ahora está en ${langNames[lang] || lang}` 
        : lang === 'pt' 
        ? `A plataforma agora está em ${langNames[lang] || lang}` 
        : `The platform is now in ${langNames[lang] || lang}`
    );
  };

  // Editable profile fields
  const [nombre, setNombre] = useState(user?.name || '');
  const [emailField, setEmailField] = useState(user?.email || '');
  const [telefono, setTelefono] = useState('');
  const [cargo, setCargo] = useState('');
  const [empresa, setEmpresa] = useState('');
  const [ubicacion, setUbicacion] = useState('');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);

  // Password fields
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [showOld, setShowOld] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  // Workspace Management
  const [showCreateWorkspaceModal, setShowCreateWorkspaceModal] = useState(false);
  const [showDeleteWorkspaceModal, setShowDeleteWorkspaceModal] = useState(false);
  const [workspaceToDelete, setWorkspaceToDelete] = useState<any>(null);
  const [newWorkspaceName, setNewWorkspaceName] = useState('');
  const [creatingWorkspace, setCreatingWorkspace] = useState(false);
  const [deleteConfirmName, setDeleteConfirmName] = useState('');
  const [deletingWorkspace, setDeletingWorkspace] = useState(false);
  const [isGestionesOpen, setIsGestionesOpen] = useState(true);
  const [showActiveSessions, setShowActiveSessions] = useState(false);
  const [showApiKeys, setShowApiKeys] = useState(false);
  const [ubicacionResultados, setUbicacionResultados] = useState<any[]>([]);
  const [isSearchingUbicacion, setIsSearchingUbicacion] = useState(false);
  const [showUbicacionDropdown, setShowUbicacionDropdown] = useState(false);

  useEffect(() => {
    if (!showUbicacionDropdown || ubicacion.length < 3) {
      setUbicacionResultados([]);
      return;
    }
    
    const timeoutId = setTimeout(async () => {
      setIsSearchingUbicacion(true);
      try {
        const response = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(ubicacion)}&limit=5`);
        const data = await response.json();
        setUbicacionResultados(data || []);
      } catch (error) {
        console.error("Error buscando ubicación:", error);
      } finally {
        setIsSearchingUbicacion(false);
      }
    }, 500);
    
    return () => clearTimeout(timeoutId);
  }, [ubicacion, showUbicacionDropdown]);

  useEffect(() => {
    const fetchMe = async () => {
      try {
        const res = await apiFetch(`${API_URL}/api/auth/me`);
        if (res.ok) {
          const data = await res.json();
          setNombre(data.nombre || '');
          setEmailField(data.email || '');
          setTelefono(data.telefono || '');
          setCargo(data.departamento || '');
          setEmpresa(data.empresa || '');
          setUbicacion(data.ubicacion || '');
        }
      } catch (e) {
        console.error(e);
      }
    };
    fetchMe();
  }, [apiFetch]);

  const closePasswordModal = () => {
    setShowPasswordModal(false);
    setOldPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setPasswordError('');
    setShowOld(false);
    setShowNew(false);
    setShowConfirm(false);
  };

  const handleSwitchWorkspace = async (tenantId: number) => {
    if (tenantId === activeTenant?.id) return;
    try {
      const ok = await switchTenant(tenantId);
      if (ok) {
        window.location.reload();
      } else {
        error("Error de acceso", "Hubo un problema al intentar ingresar a la empresa. Por favor, revisá la consola para más detalles.");
      }
    } catch (e) {
      console.error(e);
      error("Error", "Error al intentar cambiar de empresa.");
    }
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
        const storage = localStorage.getItem('bizlens_remember_me') === 'true' ? localStorage : sessionStorage;
        storage.setItem('bizlens_access_token', data.access_token);
        
        const currentTenantsStr = storage.getItem('bizlens_tenants');
        const currentTenants = currentTenantsStr ? JSON.parse(currentTenantsStr) : [];
        const newTenant = { ...data.tenant, role_en_tenant: 'gerente' };
        currentTenants.push(newTenant);
        
        storage.setItem('bizlens_tenants', JSON.stringify(currentTenants));
        storage.setItem('bizlens_active_tenant', JSON.stringify(newTenant));
        
        window.location.reload();
      } else {
        showToast(data.detail || 'Error al crear empresa', 'error');
      }
    } catch {
      showToast('Error de conexión', 'error');
    }
    setCreatingWorkspace(false);
    setShowCreateWorkspaceModal(false);
    setNewWorkspaceName('');
  };

  const deleteWorkspace = async () => {
    if (!workspaceToDelete) return;
    if (deleteConfirmName !== workspaceToDelete.nombre) {
      showToast('El nombre no coincide', 'error');
      return;
    }
    setDeletingWorkspace(true);
    try {
      const res = await apiFetch(`${API_URL}/api/onboarding/workspace/${workspaceToDelete.id}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        showToast(`Empresa eliminada exitosamente.`, 'success');
        
        // Remove tenant from local storage
        const storage = localStorage.getItem('bizlens_remember_me') === 'true' ? localStorage : sessionStorage;
        const currentTenantsStr = storage.getItem('bizlens_tenants');
        let currentTenants = currentTenantsStr ? JSON.parse(currentTenantsStr) : [];
        currentTenants = currentTenants.filter((t: any) => t.id !== workspaceToDelete.id);
        storage.setItem('bizlens_tenants', JSON.stringify(currentTenants));
        
        if (activeTenant?.id === workspaceToDelete.id) {
            // Deleted active tenant
            if (currentTenants.length > 0) {
               const newActive = currentTenants[0];
               storage.setItem('bizlens_active_tenant', JSON.stringify(newActive));
               // get new token for this tenant
               await switchTenant(newActive.id);
               window.location.reload();
            } else {
               // No tenants left
               localStorage.removeItem('bizlens_access_token');
               sessionStorage.removeItem('bizlens_access_token');
               window.location.href = '/login';
            }
        } else {
            // Deleted a non-active tenant, just reload to reflect UI
            window.location.reload();
        }
      } else {
        const data = await res.json();
        showToast(data.detail || 'Error al eliminar empresa', 'error');
      }
    } catch (err) {
      showToast('Error al conectar con el servidor', 'error');
    }
    setDeletingWorkspace(false);
    setShowDeleteWorkspaceModal(false);
    setDeleteConfirmName('');
    setWorkspaceToDelete(null);
  };


  const initials = nombre.split(' ').map(n => n[0]).join('').substring(0,2).toUpperCase() || 'U';

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (ev) => {
        setAvatarUrl(ev.target?.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSave = async () => {
    if (!user?.id) return;
    try {
      const res = await apiFetch(`${API_URL}/api/users/${user.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nombre,
          email: emailField,
          telefono,
          departamento: cargo,
          empresa,
          ubicacion
        })
      });

      let tenantRenamed = false;
      if (activeTenant && empresa.trim() && empresa !== activeTenant.nombre) {
        const tRes = await apiFetch(`${API_URL}/api/onboarding/workspace/${activeTenant.id}`, {
          method: 'PUT',
          body: JSON.stringify({ nombre: empresa.trim() })
        });
        if (tRes.ok) {
          const data = await tRes.json();
          const storage = localStorage.getItem('bizlens_remember_me') === 'true' ? localStorage : sessionStorage;
          const currentTenantsStr = storage.getItem('bizlens_tenants');
          let currentTenants = currentTenantsStr ? JSON.parse(currentTenantsStr) : [];
          currentTenants = currentTenants.map((t: any) => t.id === activeTenant.id ? { ...t, nombre: data.tenant.nombre } : t);
          storage.setItem('bizlens_tenants', JSON.stringify(currentTenants));
          storage.setItem('bizlens_active_tenant', JSON.stringify(currentTenants.find((t: any) => t.id === activeTenant.id)));
          tenantRenamed = true;
        } else {
          showToast("Perfil guardado, pero no tenés permisos para renombrar la empresa.", "error");
        }
      }

      if (res.ok || tenantRenamed) {
        showToast("Cambios guardados correctamente", "success");
        if (tenantRenamed) {
          setTimeout(() => window.location.reload(), 1000);
        }
      } else {
        showToast("Error al guardar perfil.", "error");
      }
    } catch (e) {
      console.error(e);
      showToast("Error de conexión", "error");
    }
  };

  const handlePasswordSave = async () => {
    setPasswordError('');
    if (newPassword !== confirmPassword) {
      setPasswordError('Las contraseñas nuevas no coinciden.');
      return;
    }
    if (newPassword.length < 6) {
      setPasswordError('La contraseña debe tener al menos 6 caracteres.');
      return;
    }
    
    try {
      const res = await apiFetch(`${API_URL}/api/auth/change-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          old_password: oldPassword,
          new_password: newPassword
        })
      });
      
      if (res.ok) {
        showToast("Contraseña actualizada exitosamente.", "success");
        closePasswordModal();
      } else {
        const data = await res.json();
        setPasswordError(data.detail || 'Error al cambiar contraseña.');
      }
    } catch (e) {
      setPasswordError('Error de conexión.');
    }
  };

  // ── Fase 5: Seguridad ──────────────────────────────────────────────────────
  const [sessions,        setSessions]        = useState<any[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [apiKeys,         setApiKeys]         = useState<any[]>([]);
  const [showApiKeyModal, setShowApiKeyModal] = useState(false);
  const [newKeyName,      setNewKeyName]      = useState('');
  const [newKeyPermisos,  setNewKeyPermisos]  = useState<string[]>(['read']);
  const [createdKey,      setCreatedKey]      = useState<string | null>(null);
  const [gdprExporting,   setGdprExporting]   = useState(false);

  const loadSessions = async () => {
    setSessionsLoading(true);
    try {
      const res = await apiFetch(`${API_URL}/api/security/sessions`);
      if (res.ok) setSessions(await res.json());
    } catch { }
    setSessionsLoading(false);
  };

  const revokeSession = async (id: number) => {
    try {
      await apiFetch(`${API_URL}/api/security/sessions/${id}`, { method: 'DELETE' });
      setSessions(prev => prev.filter(s => s.id !== id));
      showToast('Sesión cerrada remotamente.', 'success');
    } catch { showToast('Error al revocar sesión.', 'error'); }
  };

  const loadApiKeys = async () => {
    try {
      const res = await apiFetch(`${API_URL}/api/security/api-keys`);
      if (res.ok) setApiKeys(await res.json());
    } catch { }
  };

  const revokeApiKey = async (id: number) => {
    try {
      await apiFetch(`${API_URL}/api/security/api-keys/${id}`, { method: 'DELETE' });
      setApiKeys(prev => prev.filter(k => k.id !== id));
      showToast('API Key revocada.', 'success');
    } catch { showToast('Error al revocar API Key.', 'error'); }
  };

  const createApiKey = async () => {
    if (!newKeyName.trim()) return;
    try {
      const res = await apiFetch(`${API_URL}/api/security/api-keys`, {
        method: 'POST',
        body: JSON.stringify({ nombre: newKeyName, permisos: newKeyPermisos }),
      });
      const data = await res.json();
      if (res.ok) { setCreatedKey(data.api_key); loadApiKeys(); setNewKeyName(''); }
      else showToast(data.detail || 'Error.', 'error');
    } catch { showToast('Error de conexión.', 'error'); }
  };

  const exportGdprData = async () => {
    setGdprExporting(true);
    try {
      const token = sessionStorage.getItem('bizlens_access_token') || localStorage.getItem('bizlens_access_token');
      const res = await fetch(`${API_URL}/api/security/export-data`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const blob = await res.blob();
        const url  = URL.createObjectURL(blob);
        const a    = document.createElement('a');
        a.href = url; a.download = `bizlens_export_${new Date().toISOString().slice(0,10)}.zip`;
        a.click(); URL.revokeObjectURL(url);
        showToast('Datos exportados exitosamente.', 'success');
      } else { showToast('Error al exportar datos.', 'error'); }
    } catch { showToast('Error de conexión.', 'error'); }
    setGdprExporting(false);
  };

  useEffect(() => { loadSessions(); loadApiKeys(); }, []);


  return (
    <AppLayout breadcrumb="Mi Perfil y Preferencias">
      <div className="max-w-5xl mx-auto space-y-6 pb-12">
        
        {/* Header */}
        <div>
          <h1 className="text-2xl font-bold text-textMain">Mi Perfil y Preferencias</h1>
          <p className="text-sm text-textMuted mt-1">Administre su información personal, configuración visual y seguridad de la cuenta.</p>
        </div>

        <div className="flex flex-col md:flex-row gap-6">
          
          {/* === LEFT COLUMN === */}
          <div className="w-full md:w-1/3 space-y-6">
            <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-8 flex flex-col items-center text-center relative overflow-hidden">
              {/* Top gradient accent removed per request */}
              
              <div className="relative mt-6 mb-4">
                {avatarUrl ? (
                  <img src={avatarUrl} alt="Avatar" className="w-28 h-28 rounded-full object-cover border-4 border-white shadow-lg" />
                ) : (
                  <div className="w-28 h-28 rounded-full bg-indigo-600 border-4 border-white shadow-lg flex items-center justify-center text-white font-bold text-5xl ring-1 ring-white/10 dark:ring-white/20">
                    {initials}
                  </div>
                )}
                <button 
                  onClick={() => fileInputRef.current?.click()}
                  className="absolute bottom-1 right-1 w-9 h-9 bg-primary text-white rounded-full shadow-md flex items-center justify-center hover:bg-primary-hover transition-colors"
                  title="Cambiar foto de perfil"
                >
                  <CameraIcon className="w-4 h-4" />
                </button>
                <input 
                  type="file" 
                  ref={fileInputRef}
                  className="hidden" 
                  accept="image/*"
                  onChange={handleFileChange}
                />
              </div>
              
              <h2 className="text-xl font-bold text-textMain mb-1">{nombre}</h2>
              <div className="flex items-center gap-2 mb-1">
                <span className="px-3 py-1 bg-primary text-white text-[10px] font-bold rounded-full uppercase tracking-wider">
                  {user?.role || 'Operario'}
                </span>
              </div>
              <p className="text-sm text-textMuted mb-5">{emailField}</p>
              
              <div className="w-full border-t border-slate-200 pt-4 space-y-2">
                <div className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs text-textMuted">
                  <CheckCircle2Icon className="w-4 h-4 text-emerald-500" />
                  <span className="font-medium text-emerald-600">Cuenta activa y verificada</span>
                </div>
                <div className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs text-textMuted">
                  <ClockIcon className="w-4 h-4 text-textMuted" />
                  <span>Miembro desde Enero 2025</span>
                </div>
              </div>
            </div>
          </div>

          {/* === RIGHT COLUMN === */}
          <div className="w-full md:w-2/3 space-y-6">
            
            {/* 1. Datos Personales */}
            <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center">
                  <UserIcon className="w-4 h-4 text-primary" />
                </div>
                <h3 className="font-bold text-textMain">Datos Personales</h3>
              </div>
              <div className="p-6">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 mb-6">
                  <div className="space-y-2">
                    <label className="text-[11px] font-bold text-textMuted uppercase tracking-wider flex items-center gap-1.5">
                      <UserIcon className="w-3 h-3" /> Nombre Completo
                    </label>
                    <input type="text" value={nombre} onChange={e => setNombre(e.target.value)} className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20" />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[11px] font-bold text-textMuted uppercase tracking-wider flex items-center gap-1.5">
                      <MailIcon className="w-3 h-3" /> Correo Electrónico
                    </label>
                    <input type="email" value={emailField} onChange={e => setEmailField(e.target.value)} className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20" />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[11px] font-bold text-textMuted uppercase tracking-wider flex items-center gap-1.5">
                      <PhoneIcon className="w-3 h-3" /> Teléfono
                    </label>
                    <input type="tel" value={telefono} onChange={e => setTelefono(e.target.value)} placeholder="Ej: +54 9 11 1234 5678" className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20" />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[11px] font-bold text-textMuted uppercase tracking-wider flex items-center gap-1.5">
                      <BriefcaseIcon className="w-3 h-3" /> Cargo / Departamento
                    </label>
                    <input type="text" value={cargo} onChange={e => setCargo(e.target.value)} className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20" />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[11px] font-bold text-textMuted uppercase tracking-wider flex items-center gap-1.5">
                      <BuildingIcon className="w-3 h-3" /> Empresa
                    </label>
                    <input type="text" value={empresa} onChange={e => setEmpresa(e.target.value)} className="w-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1120] rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 text-textMain" />
                  </div>
                  <div className="space-y-2 relative">
                    <label className="text-[11px] font-bold text-textMuted uppercase tracking-wider flex items-center gap-1.5">
                      <MapPinIcon className="w-3 h-3" /> Ubicación
                    </label>
                    <input 
                      type="text" 
                      value={ubicacion} 
                      onChange={e => {
                        setUbicacion(e.target.value);
                        setShowUbicacionDropdown(true);
                      }} 
                      onFocus={() => {
                        if (ubicacion.length >= 3) setShowUbicacionDropdown(true);
                      }}
                      onBlur={() => setTimeout(() => setShowUbicacionDropdown(false), 200)}
                      className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20" 
                    />
                    
                    <AnimatePresence>
                      {showUbicacionDropdown && (ubicacionResultados.length > 0 || isSearchingUbicacion) && (
                        <motion.div 
                          initial={{ opacity: 0, y: -5 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -5 }}
                          className="absolute z-50 top-full left-0 right-0 mt-1 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-[0_10px_25px_-5px_rgba(0,0,0,0.1)] overflow-hidden"
                        >
                          {isSearchingUbicacion ? (
                            <div className="p-3 text-center text-sm text-textMuted flex justify-center items-center gap-2">
                               <div className="w-4 h-4 border-2 border-primary/20 border-t-primary rounded-full animate-spin" /> Buscando...
                            </div>
                          ) : (
                            <ul className="max-h-60 overflow-y-auto">
                              {ubicacionResultados.map((res: any, idx: number) => (
                                <li 
                                  key={idx} 
                                  className="px-4 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-700/50 cursor-pointer text-sm text-textMain border-b border-slate-100 dark:border-slate-700/50 last:border-0 transition-colors"
                                  onClick={() => {
                                    setUbicacion(res.display_name);
                                    setShowUbicacionDropdown(false);
                                  }}
                                >
                                  {res.display_name}
                                </li>
                              ))}
                            </ul>
                          )}
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                  <div className="space-y-2 sm:col-span-2">
                    <label className="text-[11px] font-bold text-textMuted uppercase tracking-wider flex items-center gap-1.5">
                      <ShieldIcon className="w-3 h-3" /> Rol de Sistema
                    </label>
                    <input type="text" value={user?.role?.toUpperCase() || 'OPERARIO'} disabled className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm cursor-not-allowed font-semibold" />
                    <p className="text-[10px] text-textMuted">El rol es asignado por un administrador y no puede ser modificado.</p>
                  </div>
                </div>
                <div className="flex justify-end border-t border-slate-200 pt-5">
                  <button onClick={handleSave} className="px-6 py-2.5 bg-primary text-white rounded-xl text-sm font-semibold hover:bg-primary-hover transition-colors shadow-sm flex items-center gap-2">
                    <SaveIcon className="w-4 h-4" />
                    Guardar Cambios
                  </button>
                </div>
              </div>
            </div>

            {/* 2. Preferencias Visuales */}
            <div className="bg-white rounded-xl shadow-sm border border-slate-200">
              <div className="px-6 py-4 border-b border-slate-200 flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center">
                  <SettingsIcon className="w-4 h-4 text-primary" />
                </div>
                <h3 className="font-bold text-textMain">Preferencias Visuales</h3>
              </div>
              <div className="divide-y divide-slate-200">
                {/* Dark Mode */}
                <div className="p-6 flex items-center justify-between">
                  <div className="flex items-center gap-4">
                    <div className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${isDark ? 'bg-indigo-50 text-primary' : 'bg-amber-50 text-amber-500'}`}>
                      {isDark ? <MoonIcon className="w-6 h-6" /> : <SunIcon className="w-6 h-6" />}
                    </div>
                    <div>
                      <p className="font-bold text-textMain text-sm">Modo Oscuro</p>
                      <p className="text-xs text-textMuted mt-0.5">Cambia la interfaz a tonos oscuros para mayor comodidad visual.</p>
                    </div>
                  </div>
                  <button 
                    onClick={toggleTheme}
                    className={`w-12 h-7 rounded-full relative shrink-0 transition-colors ${isDark ? 'bg-primary' : 'bg-slate-300'}`}
                  >
                    <div className={`w-6 h-6 bg-white rounded-full absolute top-0.5 shadow-sm transition-transform ${isDark ? 'translate-x-5' : 'translate-x-0.5'}`}></div>
                  </button>
                </div>

                {/* Notifications */}
                <div className="p-6 flex items-center justify-between">
                  <div className="flex items-center gap-4">
                    <div className="w-12 h-12 rounded-xl bg-sky-50 text-sky-500 flex items-center justify-center shrink-0">
                      <BellIcon className="w-6 h-6" />
                    </div>
                    <div>
                      <p className="font-bold text-textMain text-sm">Notificaciones Push</p>
                      <p className="text-xs text-textMuted mt-0.5">Recibir alertas críticas y actualizaciones en el navegador.</p>
                    </div>
                  </div>
                  <button 
                    onClick={() => setNotifEnabled(!notifEnabled)}
                    className={`w-12 h-7 rounded-full relative shrink-0 transition-colors ${notifEnabled ? 'bg-primary' : 'bg-slate-300'}`}
                  >
                    <div className={`w-6 h-6 bg-white rounded-full absolute top-0.5 shadow-sm transition-transform ${notifEnabled ? 'translate-x-5' : 'translate-x-0.5'}`}></div>
                  </button>
                </div>

                {/* Language Preferences */}
                <div className="p-6">
                  <div className="flex items-center gap-4 mb-4">
                    <div className="w-12 h-12 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-500 flex items-center justify-center shrink-0 border border-emerald-100 dark:border-emerald-800/40">
                      <GlobeIcon className="w-6 h-6" />
                    </div>
                    <div>
                      <p className="font-bold text-textMain text-sm">{t('config.language', 'Idioma de la Plataforma')}</p>
                      <p className="text-xs text-textMuted mt-0.5">{t('config.lang_desc', 'Seleccione el idioma principal para la navegación y reportes.')}</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                    {[
                      { code: 'es', label: 'Español', flag: '🇦🇷', desc: 'Latinoamérica / Argentina' },
                      { code: 'en', label: 'English', flag: '🇺🇸', desc: 'United States' },
                      { code: 'pt', label: 'Português', flag: '🇧🇷', desc: 'Brasil' },
                    ].map(lang => {
                      const isSelected = i18n.language === lang.code || (lang.code === 'es' && !['en', 'pt'].includes(i18n.language));
                      return (
                        <button
                          key={lang.code}
                          type="button"
                          onClick={() => changeLang(lang.code)}
                          className={`flex items-center gap-3 p-3.5 rounded-xl border transition-all text-left group relative ${
                            isSelected
                              ? 'bg-primary/10 border-primary shadow-sm shadow-primary/20 ring-1 ring-primary'
                              : 'bg-slate-50/70 dark:bg-slate-800/40 border-slate-200 dark:border-slate-700/60 hover:bg-slate-100 dark:hover:bg-slate-800 hover:border-slate-300'
                          }`}
                        >
                          <span className="text-2xl shrink-0 group-hover:scale-110 transition-transform">{lang.flag}</span>
                          <div className="min-w-0 flex-1">
                            <p className={`text-sm font-bold truncate ${isSelected ? 'text-primary' : 'text-textMain'}`}>
                              {lang.label}
                            </p>
                            <p className="text-[10px] text-textMuted truncate">{lang.desc}</p>
                          </div>
                          {isSelected && (
                            <div className="w-5 h-5 rounded-full bg-primary text-white flex items-center justify-center shrink-0 shadow-xs">
                              <CheckCircle2Icon className="w-3.5 h-3.5" />
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            {/* 3. Seguridad */}
            <div className="bg-white dark:bg-surface rounded-xl shadow-sm border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center">
                  <ShieldIcon className="w-4 h-4 text-primary" />
                </div>
                <h3 className="font-bold text-textMain">Seguridad de la Cuenta</h3>
              </div>
              <div className="divide-y divide-slate-200 dark:divide-slate-800">

                {/* Gestión de Empresas */}
                <div className="p-6">
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-4 cursor-pointer flex-1" onClick={() => setIsGestionesOpen(!isGestionesOpen)}>
                      <div className="w-12 h-12 rounded-xl bg-purple-50 dark:bg-purple-900/20 text-purple-600 flex items-center justify-center shrink-0">
                        <BuildingIcon className="w-6 h-6" />
                      </div>
                      <div className="flex-1 flex items-center gap-2">
                        <div>
                          <p className="font-bold text-textMain text-sm">Gestión de Empresas</p>
                          <p className="text-xs text-textMuted mt-0.5">Cambiá, creá o eliminá tus espacios de trabajo.</p>
                        </div>
                        <ChevronDownIcon className={`w-5 h-5 text-textMuted transition-transform duration-300 ${isGestionesOpen ? 'rotate-180' : ''}`} />
                      </div>
                    </div>
                    <button onClick={(e) => { e.stopPropagation(); setShowCreateWorkspaceModal(true); }}
                      className="px-4 py-2 border border-slate-200 dark:border-slate-700 text-textMain rounded-xl text-sm font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors shrink-0 ml-4">
                      + Nueva Empresa
                    </button>
                  </div>
                  
                  <AnimatePresence initial={false}>
                    {isGestionesOpen && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.3, ease: 'easeInOut' }}
                        className="overflow-hidden"
                      >
                  
                  {tenants && tenants.length > 0 ? (
                    <div className="grid grid-cols-1 gap-4 mt-4">
                      {tenants.map((t: any) => {
                        const isActive = activeTenant?.id === t.id;
                        const isSuperAdmin = t.role_en_tenant === 'superadmin_tenant' || user?.role === 'gerente';
                        const displayRole = t.role_en_tenant === 'superadmin_tenant' ? 'Propietario / Admin' : t.role_en_tenant.replace('_', ' ');
                        return (
                          <div key={t.id} className={`group relative flex flex-col sm:flex-row sm:items-center justify-between p-4 rounded-2xl border transition-all duration-300 hover:shadow-md ${isActive ? 'bg-gradient-to-r from-primary/10 to-primary/5 border-primary/30' : 'bg-white dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'}`}>
                            <div className="flex items-center gap-4 mb-4 sm:mb-0">
                              <div className="w-12 h-12 rounded-xl flex items-center justify-center shrink-0 text-white shadow-sm ring-4 ring-white dark:ring-slate-900 transition-transform group-hover:scale-105" style={{ backgroundColor: t.color_marca || '#4F46E5' }}>
                                {t.logo_url ? (
                                  <img src={`${API_URL}${t.logo_url}`} alt="" className="w-full h-full object-cover rounded-xl" />
                                ) : (
                                  <BuildingIcon className="w-6 h-6" />
                                )}
                              </div>
                              <div>
                                <div className="flex items-center gap-2 mb-1">
                                  <p className="text-base font-bold text-textMain leading-none">{t.nombre}</p>
                                  {isActive && <span className="text-[10px] px-2 py-0.5 rounded-full bg-primary text-white uppercase font-bold tracking-wide shadow-sm">Activa</span>}
                                </div>
                                <div className="flex items-center gap-2 text-xs text-textMuted capitalize">
                                  <span className="flex items-center gap-1"><ShieldIcon className="w-3 h-3" /> {displayRole}</span>
                                  <span className="w-1 h-1 rounded-full bg-slate-300 dark:bg-slate-600"></span>
                                  <span className="flex items-center gap-1">Plan {t.plan}</span>
                                </div>
                              </div>
                            </div>
                            
                            <div className="flex items-center gap-2 self-end sm:self-auto opacity-100 sm:opacity-80 sm:group-hover:opacity-100 transition-opacity">
                              {!isActive && (
                                <button onClick={() => handleSwitchWorkspace(t.id)} className="px-4 py-2 text-xs font-bold text-textMain bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-600 hover:text-primary transition-colors shadow-sm">
                                  Ingresar
                                </button>
                              )}
                              {isSuperAdmin && (
                                <button onClick={() => { setWorkspaceToDelete(t); setShowDeleteWorkspaceModal(true); }} className="px-4 py-2 text-xs font-bold text-danger border border-danger/20 hover:bg-danger hover:text-white rounded-xl transition-colors shadow-sm">
                                  Eliminar
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-sm text-textMuted text-center py-6 bg-slate-50 dark:bg-slate-800/30 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700">No perteneces a ninguna empresa.</p>
                  )}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                {/* Contraseña */}
                <div className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <div className="w-12 h-12 rounded-xl bg-red-50 dark:bg-red-900/20 text-danger flex items-center justify-center shrink-0">
                      <KeyIcon className="w-6 h-6" />
                    </div>
                    <div>
                      <p className="font-bold text-textMain text-sm">Contraseña</p>
                      <p className="text-xs text-textMuted mt-0.5">Recomendamos cambiarla cada 90 días.</p>
                    </div>
                  </div>
                  <button onClick={() => setShowPasswordModal(true)}
                    className="px-4 py-2 border border-slate-200 dark:border-slate-700 text-textMain rounded-xl text-sm font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors shrink-0">
                    Cambiar Contraseña
                  </button>
                </div>

                {/* Sesiones activas */}
                <div className="p-6">
                  <div 
                    className="flex items-center justify-between mb-2 cursor-pointer group"
                    onClick={() => setShowActiveSessions(!showActiveSessions)}
                  >
                    <div className="flex items-center gap-4">
                      <div className="w-12 h-12 rounded-xl bg-indigo-50 dark:bg-indigo-900/20 text-primary flex items-center justify-center shrink-0">
                        <SmartphoneIcon className="w-6 h-6" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <p className="font-bold text-textMain text-sm group-hover:text-primary transition-colors">Sesiones Activas</p>
                          <ChevronDownIcon className={`w-4 h-4 text-textMuted transition-transform ${showActiveSessions ? 'rotate-180' : ''}`} />
                        </div>
                        <p className="text-xs text-textMuted mt-0.5">Dispositivos con sesión iniciada en tu cuenta.</p>
                      </div>
                    </div>
                    <button 
                      onClick={(e) => { e.stopPropagation(); loadSessions(); }}
                      className="text-xs text-primary hover:underline font-semibold"
                    >
                      Actualizar
                    </button>
                  </div>
                  
                  <AnimatePresence>
                    {showActiveSessions && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        className="overflow-hidden"
                      >
                        <div className="pt-2">
                          {sessionsLoading ? (
                            <div className="flex justify-center py-4"><div className="w-6 h-6 border-2 border-primary/20 border-t-primary rounded-full animate-spin" /></div>
                          ) : sessions.length === 0 ? (
                            <p className="text-sm text-textMuted text-center py-3">No hay sesiones activas registradas.</p>
                          ) : (
                            <div className="space-y-2">
                              {sessions.map((s: any) => (
                                <div key={s.id} className="flex items-center justify-between p-3 bg-slate-50 dark:bg-slate-800/50 rounded-xl">
                                  <div>
                                    <p className="text-xs font-semibold text-textMain">{s.ip_address || 'IP desconocida'}</p>
                                    <p className="text-[10px] text-textMuted mt-0.5 truncate max-w-[220px]">{s.user_agent ? s.user_agent.substring(0,50)+'...' : 'Dispositivo desconocido'}</p>
                                    <p className="text-[10px] text-textMuted">{s.last_seen_at ? new Date(s.last_seen_at).toLocaleString('es-AR') : ''}</p>
                                  </div>
                                  <button onClick={() => revokeSession(s.id)}
                                    className="p-1.5 text-red-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg transition-colors">
                                    <XIcon className="w-4 h-4" />
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                {/* API Keys */}
                <div className="p-6">
                  <div 
                    className="flex items-center justify-between mb-2 cursor-pointer group"
                    onClick={() => setShowApiKeys(!showApiKeys)}
                  >
                    <div className="flex items-center gap-4">
                      <div className="w-12 h-12 rounded-xl bg-emerald-50 dark:bg-emerald-900/20 text-emerald-600 flex items-center justify-center shrink-0">
                        <KeyIcon className="w-6 h-6" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <p className="font-bold text-textMain text-sm group-hover:text-emerald-600 transition-colors">API Keys — Integraciones</p>
                          <ChevronDownIcon className={`w-4 h-4 text-textMuted transition-transform ${showApiKeys ? 'rotate-180' : ''}`} />
                        </div>
                        <p className="text-xs text-textMuted mt-0.5">Claves para conectar ERP, scripts o servicios externos.</p>
                      </div>
                    </div>
                    <button 
                      onClick={(e) => { e.stopPropagation(); setShowApiKeyModal(true); }}
                      className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-semibold transition-colors flex items-center gap-1.5"
                    >
                      + Nueva Clave
                    </button>
                  </div>
                  
                  <AnimatePresence>
                    {showApiKeys && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        className="overflow-hidden"
                      >
                        <div className="pt-2">
                          {apiKeys.length === 0 ? (
                            <p className="text-sm text-textMuted text-center py-3">No hay API Keys creadas.</p>
                          ) : (
                            <div className="space-y-2">
                              {apiKeys.map((k: any) => (
                                <div key={k.id} className="flex items-center justify-between p-3 bg-slate-50 dark:bg-slate-800/50 rounded-xl">
                                  <div>
                                    <p className="text-xs font-bold text-textMain">{k.nombre}</p>
                                    <p className="text-[10px] font-mono text-textMuted mt-0.5">{k.key_prefix}</p>
                                    <p className="text-[10px] text-textMuted">
                                      Permisos: {(k.permisos || []).join(', ')} 
                                      {k.ultimo_uso ? ` · Último uso: ${new Date(k.ultimo_uso).toLocaleDateString('es-AR')}` : ' · Nunca usada'}
                                    </p>
                                  </div>
                                  <button onClick={() => revokeApiKey(k.id)}
                                    className="p-1.5 text-red-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg transition-colors">
                                    <XIcon className="w-4 h-4" />
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                {/* GDPR Export */}
                <div className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <div className="w-12 h-12 rounded-xl bg-sky-50 dark:bg-sky-900/20 text-sky-600 flex items-center justify-center shrink-0">
                      <ClockIcon className="w-6 h-6" />
                    </div>
                    <div>
                      <p className="font-bold text-textMain text-sm">Exportar mis datos (GDPR)</p>
                      <p className="text-xs text-textMuted mt-0.5">Descargá un ZIP con todos los datos de tu empresa. Derecho a la portabilidad.</p>
                    </div>
                  </div>
                  <button onClick={exportGdprData} disabled={gdprExporting}
                    className="px-4 py-2 border border-slate-200 dark:border-slate-700 text-textMain rounded-xl text-sm font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors shrink-0 flex items-center gap-2 disabled:opacity-60">
                    {gdprExporting ? <div className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" /> : null}
                    {gdprExporting ? 'Generando ZIP...' : 'Descargar ZIP'}
                  </button>
                </div>
              </div>
            </div>

          </div>
        </div>
      </div>

      {/* Global Toast */}
      <AnimatePresence>
        {toastMessage && (
          <motion.div
            initial={{ opacity: 0, y: 50 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 50 }}
            className={`fixed bottom-8 left-1/2 -translate-x-1/2 z-50 text-white px-6 py-3 rounded-xl shadow-xl flex items-center gap-2 text-sm font-semibold ${toastType === 'success' ? 'bg-emerald-600' : 'bg-red-600'}`}
          >
            {toastType === 'success' ? <CheckCircle2Icon className="w-5 h-5" /> : <XIcon className="w-5 h-5" />}
            {toastMessage}
          </motion.div>
        )}
      </AnimatePresence>

      {/* API Key Modal */}
      <AnimatePresence>
        {showApiKeyModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
            onMouseDown={e => e.target === e.currentTarget && !createdKey && setShowApiKeyModal(false)}>
            <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white dark:bg-surface rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
              <div className="p-5 bg-gradient-to-br from-emerald-600 to-teal-600 flex justify-between items-start">
                <div>
                  <h3 className="text-lg font-bold text-white">Nueva API Key</h3>
                  <p className="text-emerald-100 text-xs mt-0.5">Para integraciones externas (ERP, scripts, etc.)</p>
                </div>
                <button onClick={() => { setShowApiKeyModal(false); setCreatedKey(null); setNewKeyName(''); }}
                  className="text-white/70 hover:text-white bg-white/10 rounded-full p-1.5">
                  <XIcon className="w-4 h-4" />
                </button>
              </div>
              <div className="p-6 space-y-4">
                {createdKey ? (
                  <div className="space-y-3">
                    <div className="flex items-center gap-2 text-amber-600 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-xl p-3">
                      <span className="text-lg">⚠️</span>
                      <p className="text-xs font-semibold">Guardá esta clave ahora. <strong>No podrás verla de nuevo.</strong></p>
                    </div>
                    <div className="bg-slate-900 rounded-xl p-3">
                      <p className="text-xs font-mono text-emerald-400 break-all select-all">{createdKey}</p>
                    </div>
                    <button onClick={() => { navigator.clipboard.writeText(createdKey); showToast('¡Copiada al portapapeles!', 'success'); }}
                      className="w-full py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-sm font-semibold text-textMain rounded-xl transition-colors">
                      📋 Copiar al portapapeles
                    </button>
                    <button onClick={() => { setShowApiKeyModal(false); setCreatedKey(null); setNewKeyName(''); }}
                      className="w-full py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-xl transition-colors">
                      ✓ Ya la guardé, cerrar
                    </button>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div>
                      <label className="text-xs font-bold text-textMuted uppercase tracking-wider mb-1.5 block">Nombre de la integración</label>
                      <input type="text" value={newKeyName} onChange={e => setNewKeyName(e.target.value)}
                        placeholder="Ej: Integración SAP, Script Python..."
                        className="w-full px-4 py-2.5 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-textMain focus:outline-none focus:border-primary bg-white dark:bg-background" />
                    </div>
                    <div>
                      <label className="text-xs font-bold text-textMuted uppercase tracking-wider mb-2 block">Permisos</label>
                      <div className="grid grid-cols-2 gap-2">
                        {['read', 'write', 'chat', 'admin'].map(p => (
                          <label key={p} className={`flex items-center gap-2 p-2.5 border-2 rounded-xl cursor-pointer transition-all ${newKeyPermisos.includes(p) ? 'border-primary bg-primary/5' : 'border-slate-200 dark:border-slate-700 hover:border-primary/40'}`}>
                            <input type="checkbox" checked={newKeyPermisos.includes(p)}
                              onChange={e => setNewKeyPermisos(prev => e.target.checked ? [...prev, p] : prev.filter(x => x !== p))}
                              className="w-4 h-4 accent-primary" />
                            <span className="text-xs font-semibold text-textMain capitalize">{p}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                    <button onClick={createApiKey} disabled={!newKeyName.trim()}
                      className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold rounded-xl transition-colors">
                      Generar API Key
                    </button>
                  </div>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Create Workspace Modal */}
      <AnimatePresence>
        {showCreateWorkspaceModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4" onMouseDown={e => e.target === e.currentTarget && setShowCreateWorkspaceModal(false)}>
            <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} className="bg-white dark:bg-surface rounded-2xl shadow-2xl w-full max-w-md overflow-hidden p-6 text-center">
              <h3 className="text-xl font-bold text-textMain mb-2">Crear Nueva Empresa</h3>
              <p className="text-sm text-textMuted mb-6">Ingresa el nombre del nuevo espacio de trabajo.</p>
              <input type="text" value={newWorkspaceName} onChange={e => setNewWorkspaceName(e.target.value)} placeholder="Ej: Acme Corp" className="w-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1120] rounded-xl px-4 py-2.5 mb-6 text-sm focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 text-textMain" autoFocus />
              <div className="flex gap-3 justify-end">
                <button onClick={() => setShowCreateWorkspaceModal(false)} className="px-5 py-2.5 text-sm font-semibold text-textMain hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors">Cancelar</button>
                <button onClick={createWorkspace} disabled={creatingWorkspace || !newWorkspaceName.trim()} className="px-5 py-2.5 text-sm font-semibold text-white bg-primary hover:bg-primary-hover disabled:opacity-50 rounded-xl transition-colors">{creatingWorkspace ? 'Creando...' : 'Crear'}</button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Delete Workspace Modal */}
      <AnimatePresence>
        {showDeleteWorkspaceModal && workspaceToDelete && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4" onMouseDown={e => e.target === e.currentTarget && setShowDeleteWorkspaceModal(false)}>
            <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} className="bg-white dark:bg-surface rounded-2xl shadow-2xl w-full max-w-md overflow-hidden p-6">
              <div className="flex items-center gap-3 mb-4 text-danger">
                <div className="w-10 h-10 rounded-full bg-danger/10 flex items-center justify-center shrink-0">
                  <AlertTriangleIcon className="w-5 h-5" />
                </div>
                <h3 className="text-xl font-bold text-textMain">Eliminar Empresa</h3>
              </div>
              <p className="text-sm text-textMuted mb-4">
                Estás a punto de eliminar la empresa <strong className="text-textMain">{workspaceToDelete.nombre}</strong> de forma permanente. 
                <span className="text-danger font-semibold block mt-1">Esta acción borrará todos los datos, archivos e integraciones. No se puede deshacer.</span>
              </p>
              <div className="mb-6">
                <label className="block text-xs font-bold text-textMain mb-2 uppercase tracking-wider">Para confirmar, escribe "{workspaceToDelete.nombre}"</label>
                <input type="text" value={deleteConfirmName} onChange={e => setDeleteConfirmName(e.target.value)} placeholder={workspaceToDelete.nombre} className="w-full border border-danger/50 bg-white dark:bg-[#0B1120] rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-danger focus:ring-2 focus:ring-danger/20 text-textMain" autoFocus />
              </div>
              <div className="flex gap-3 justify-end">
                <button onClick={() => setShowDeleteWorkspaceModal(false)} className="px-5 py-2.5 text-sm font-semibold text-textMain hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors">Cancelar</button>
                <button onClick={deleteWorkspace} disabled={deletingWorkspace || deleteConfirmName !== workspaceToDelete.nombre} className="px-5 py-2.5 text-sm font-semibold text-white bg-danger hover:bg-red-700 disabled:opacity-50 disabled:bg-slate-400 rounded-xl transition-colors">{deletingWorkspace ? 'Eliminando...' : 'Sí, eliminar empresa'}</button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Password Change Modal */}
      <AnimatePresence>
        {showPasswordModal && (
          <div 
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4" 
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) closePasswordModal();
            }}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden"
              onClick={e => e.stopPropagation()}
            >
              <div className="p-6 bg-gradient-to-br from-primary to-indigo-600 flex justify-between items-start">
                <div>
                  <h3 className="text-xl font-bold text-white mb-1">Cambiar Contraseña</h3>
                  <p className="text-indigo-200 text-sm">Ingresá tu contraseña actual y la nueva.</p>
                </div>
                <button 
                  onClick={closePasswordModal}
                  className="text-white/60 hover:text-white bg-white/10 hover:bg-white/20 rounded-full p-1.5 transition-colors"
                >
                  <XIcon className="w-5 h-5" />
                </button>
              </div>
              
              <div className="p-6 space-y-4">
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-textMuted uppercase tracking-wider">Contraseña Actual</label>
                  <div className="relative">
                    <input type={showOld ? "text" : "password"} value={oldPassword} onChange={e => setOldPassword(e.target.value)} placeholder="••••••••" className="w-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1120] rounded-xl px-4 py-2.5 pr-10 text-sm focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 text-textMain [&::-ms-reveal]:hidden [&::-ms-clear]:hidden" />
                    <button type="button" onClick={() => setShowOld(!showOld)} className="absolute right-3 top-1/2 -translate-y-1/2 text-textMuted hover:text-textMain">
                      {showOld ? <EyeIcon className="w-4 h-4" /> : <EyeOffIcon className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-textMuted uppercase tracking-wider">Nueva Contraseña</label>
                  <div className="relative">
                    <input type={showNew ? "text" : "password"} value={newPassword} onChange={e => setNewPassword(e.target.value)} placeholder="••••••••" className="w-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1120] rounded-xl px-4 py-2.5 pr-10 text-sm focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 text-textMain [&::-ms-reveal]:hidden [&::-ms-clear]:hidden" />
                    <button type="button" onClick={() => setShowNew(!showNew)} className="absolute right-3 top-1/2 -translate-y-1/2 text-textMuted hover:text-textMain">
                      {showNew ? <EyeIcon className="w-4 h-4" /> : <EyeOffIcon className="w-4 h-4" />}
                    </button>
                  </div>
                  <p className="text-[10px] text-textMuted mt-1">Mínimo 6 caracteres.</p>
                </div>
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-textMuted uppercase tracking-wider">Confirmar Nueva Contraseña</label>
                  <div className="relative">
                    <input type={showConfirm ? "text" : "password"} value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} placeholder="••••••••" className="w-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1120] rounded-xl px-4 py-2.5 pr-10 text-sm focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 text-textMain [&::-ms-reveal]:hidden [&::-ms-clear]:hidden" />
                    <button type="button" onClick={() => setShowConfirm(!showConfirm)} className="absolute right-3 top-1/2 -translate-y-1/2 text-textMuted hover:text-textMain">
                      {showConfirm ? <EyeIcon className="w-4 h-4" /> : <EyeOffIcon className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                
                {passwordError && (
                  <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-lg text-red-500 text-sm font-medium text-center">
                    {passwordError}
                  </div>
                )}
              </div>

              <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-3">
                <button 
                  onClick={closePasswordModal} 
                  className="px-5 py-2.5 text-sm font-semibold text-textMain hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors"
                >
                  Cancelar
                </button>
                <button 
                  onClick={handlePasswordSave} 
                  className="px-5 py-2.5 text-sm font-semibold text-white bg-primary hover:bg-primary-hover rounded-xl transition-colors shadow-sm flex items-center gap-2"
                >
                  <SaveIcon className="w-4 h-4" />
                  Guardar Contraseña
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </AppLayout>
  );
}
