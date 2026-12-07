import API_URL from '../config/api';
import React, { useEffect, useState, useRef } from 'react';
import { useNavigate, useSearchParams, useLocation, NavLink } from 'react-router-dom';
import {
  BellIcon,
  MessageSquareIcon,
  SearchIcon,
  AlertTriangleIcon,
  CheckCircle2Icon,
  BrainIcon,
  UserIcon,
  ShieldIcon,
  LogOutIcon,
  XIcon,
  ArrowRightIcon,
  InfoIcon,
  MenuIcon,
  ActivityIcon,
  DollarSignIcon,
  BarChartIcon,
  TrendingDownIcon,
  ChevronDownIcon,
  LayoutDashboardIcon,
  SparklesIcon,
  FactoryIcon,
  SettingsIcon,
  DatabaseIcon,
  FileTextIcon,
  SlidersIcon,
  FolderOpenIcon,
  UploadCloudIcon,
  PaletteIcon,
  SlidersHorizontalIcon,
  UsersIcon,
  ListIcon,
  CrownIcon,
  BarChart3Icon,
  LayersIcon,
  RefreshCwIcon,
  XCircleIcon,
  ClockIcon,
  ClipboardListIcon,
  CheckIcon,
  BarChart2Icon,
  AlertOctagonIcon,
  BotIcon,
  UserPlusIcon,
  BellOffIcon,
  ShieldCheckIcon,
  CpuIcon,
  TrendingUpIcon,
  FileCheck2Icon,
  ShieldAlertIcon,
  PackageIcon,
  FileBarChart2Icon,
  ZapIcon,
  CircleCheckIcon,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth } from '../contexts/AuthContext';
import { TenantSwitcher } from './TenantSwitcher';

interface TopbarProps {
  breadcrumb: string;
  onToggleChat?: () => void;
  isChatOpen?: boolean;
  onToggleSidebar?: () => void;
  onLogoutRequest?: () => void;
}

function NavDropdown({ label, icon: Icon, items, isAction = false, actionPath = '', onClickAction = undefined, badge = false }: any) {
  const [isOpen, setIsOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const location = useLocation();

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setIsOpen(false);
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  if (isAction) {
    if (onClickAction) {
      return (
        <button onClick={onClickAction} className="group flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors text-textMuted hover:text-primary hover:bg-primary/10 relative">
          <Icon className="w-4 h-4 transition-transform group-hover:scale-110 duration-200" />
          <span className="hidden 2xl:block">{label}</span>
          <div className="absolute top-full left-1/2 -translate-x-1/2 mt-2 px-2.5 py-1.5 bg-slate-800 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-bold rounded shadow-lg hidden group-hover:block pointer-events-none whitespace-nowrap z-[100] 2xl:hidden">
            {label}
          </div>
          {badge && (
            <span className="absolute top-1 right-1 flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-red-500"></span>
            </span>
          )}
        </button>
      );
    }
    return (
      <NavLink to={actionPath} className={({isActive}) => `group flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors relative ${isActive ? 'text-primary bg-primary/10' : 'text-textMuted hover:text-primary hover:bg-primary/10'}`}>
        <Icon className="w-4 h-4 transition-transform group-hover:scale-110 duration-200" />
        <span className="hidden 2xl:block">{label}</span>
        <div className="absolute top-full left-1/2 -translate-x-1/2 mt-2 px-2.5 py-1.5 bg-slate-800 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-bold rounded shadow-lg hidden group-hover:block pointer-events-none whitespace-nowrap z-[100] 2xl:hidden">
          {label}
        </div>
        {badge && (
          <span className="absolute top-1 right-1 flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-2 w-2 bg-red-500"></span>
          </span>
        )}
      </NavLink>
    );
  }

  const isActive = items?.some((item: any) => location.pathname.startsWith(item.path));

  return (
    <div className="relative" ref={ref}>
      <button 
        onClick={() => setIsOpen(!isOpen)}
        className={`group flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors relative ${isActive || isOpen ? 'text-primary bg-primary/10' : 'text-textMuted hover:text-textMain hover:bg-slate-100 dark:hover:bg-slate-800'}`}
      >
        <Icon className="w-4 h-4 transition-transform group-hover:scale-110 duration-200" />
        <span className="hidden 2xl:block">{label}</span>
        <div className="absolute top-full left-1/2 -translate-x-1/2 mt-2 px-2.5 py-1.5 bg-slate-800 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-bold rounded shadow-lg hidden group-hover:block pointer-events-none whitespace-nowrap z-[100] 2xl:hidden">
          {label}
        </div>
        {badge && (
          <span className="absolute top-1 right-1 flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-2 w-2 bg-red-500"></span>
          </span>
        )}
        <ChevronDownIcon className={`w-3 h-3 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
      </button>
      
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: 5 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 5 }}
            transition={{ duration: 0.15 }}
            className="absolute top-full mt-2 left-0 w-56 bg-surface border border-slate-100 dark:border-slate-700 rounded-xl shadow-[0_10px_25px_-5px_rgba(0,0,0,0.1)] z-50 overflow-hidden"
          >
            <div className="py-1.5 p-1">
              {items.map((item: any, idx: number) => {
                if (item.isHeader) {
                  return (
                    <div key={idx} className="px-3 pt-3 pb-1 mt-1 first:mt-0 first:pt-1 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                      {item.label}
                    </div>
                  );
                }
                const isItemActive = location.pathname.startsWith(item.path);
                return (
                  <NavLink
                    key={idx}
                    to={item.path}
                    onClick={() => setIsOpen(false)}
                    className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors ${isItemActive ? 'bg-primary/10 text-primary font-bold' : 'text-textMain hover:bg-slate-50 dark:hover:bg-slate-800/50'}`}
                  >
                    <div className="relative">
                      <item.icon className={`w-4 h-4 ${item.path === '/admin' ? 'text-amber-500' : (isItemActive ? 'text-primary' : 'text-textMuted')}`} />
                      {item.badge && (
                        <span className="absolute -top-1 -right-1 flex h-2 w-2">
                          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
                          <span className="relative inline-flex rounded-full h-2 w-2 bg-red-500"></span>
                        </span>
                      )}
                    </div>
                    <span className={item.path === '/admin' ? 'text-amber-500 font-bold' : ''}>{item.label}</span>
                    {item.badge && (
                      <span className="ml-auto text-[10px] font-bold bg-red-100 text-red-600 px-1.5 py-0.5 rounded-md">
                        {item.badge}
                      </span>
                    )}
                  </NavLink>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ── Notification Dropdown ──
// ── Tipos de notificación del backend ──────────────────────────────────────────
const NOTIF_CONFIG: Record<string, { icon: React.ElementType; colorClass: string; bgClass: string; borderClass: string }> = {
  // ETL — pipeline de datos
  etl_inicio:           { icon: CpuIcon,         colorClass: 'text-blue-400',    bgClass: 'bg-blue-500/10',    borderClass: 'border-blue-500/20' },
  etl_completado:       { icon: CircleCheckIcon,  colorClass: 'text-emerald-400', bgClass: 'bg-emerald-500/10', borderClass: 'border-emerald-500/20' },
  etl_error:            { icon: ShieldAlertIcon,  colorClass: 'text-red-400',     bgClass: 'bg-red-500/10',     borderClass: 'border-red-500/20' },
  etl_warning:          { icon: AlertTriangleIcon,colorClass: 'text-amber-400',   bgClass: 'bg-amber-500/10',   borderClass: 'border-amber-500/20' },
  etl_timeout:          { icon: ClockIcon,        colorClass: 'text-orange-400',  bgClass: 'bg-orange-500/10',  borderClass: 'border-orange-500/20' },
  // Auditoría
  validacion_pendiente: { icon: FileCheck2Icon,   colorClass: 'text-violet-400',  bgClass: 'bg-violet-500/10',  borderClass: 'border-violet-500/20' },
  auditoria_pendiente:  { icon: FileCheck2Icon,   colorClass: 'text-violet-400',  bgClass: 'bg-violet-500/10',  borderClass: 'border-violet-500/20' },
  registro_aprobado:    { icon: ShieldCheckIcon,  colorClass: 'text-emerald-400', bgClass: 'bg-emerald-500/10', borderClass: 'border-emerald-500/20' },
  registro_rechazado:   { icon: XCircleIcon,      colorClass: 'text-red-400',     bgClass: 'bg-red-500/10',     borderClass: 'border-red-500/20' },
  // KPIs y alertas
  alerta_kpi:           { icon: TrendingUpIcon,   colorClass: 'text-pink-400',    bgClass: 'bg-pink-500/10',    borderClass: 'border-pink-500/20' },
  alerta_critica:       { icon: AlertOctagonIcon, colorClass: 'text-red-400',     bgClass: 'bg-red-500/10',     borderClass: 'border-red-500/20' },
  alerta_info:          { icon: ActivityIcon,     colorClass: 'text-sky-400',     bgClass: 'bg-sky-500/10',     borderClass: 'border-sky-500/20' },
  // Módulos dinámicos
  modulo_nuevo:         { icon: PackageIcon,      colorClass: 'text-indigo-400',  bgClass: 'bg-indigo-500/10',  borderClass: 'border-indigo-500/20' },
  modulo_procesado:     { icon: PackageIcon,      colorClass: 'text-indigo-400',  bgClass: 'bg-indigo-500/10',  borderClass: 'border-indigo-500/20' },
  // Reportes e IA
  reporte_listo:        { icon: FileBarChart2Icon,colorClass: 'text-teal-400',    bgClass: 'bg-teal-500/10',    borderClass: 'border-teal-500/20' },
  ia_analisis:          { icon: ZapIcon,          colorClass: 'text-purple-400',  bgClass: 'bg-purple-500/10',  borderClass: 'border-purple-500/20' },
  // Usuarios y configuración
  usuario_nuevo:        { icon: UserPlusIcon,     colorClass: 'text-amber-400',   bgClass: 'bg-amber-500/10',   borderClass: 'border-amber-500/20' },
  config_actualizada:   { icon: SlidersHorizontalIcon, colorClass: 'text-slate-400', bgClass: 'bg-slate-500/10', borderClass: 'border-slate-500/20' },
  sistema_info:         { icon: BellIcon,         colorClass: 'text-slate-400',   bgClass: 'bg-slate-500/10',   borderClass: 'border-slate-500/20' },
};
const DEFAULT_NOTIF = { icon: BellIcon, colorClass: 'text-slate-400', bgClass: 'bg-slate-500/10', borderClass: 'border-slate-500/20' };

const NOTIF_ROUTES: Record<string, string> = {
  etl_completado:       '/archivos',
  etl_error:            '/archivos',
  etl_warning:          '/archivos',
  etl_inicio:           '/archivos',
  etl_timeout:          '/archivos',
  validacion_pendiente: '/validacion',
  auditoria_pendiente:  '/validacion',
  registro_aprobado:    '/validacion',
  registro_rechazado:   '/validacion',
  alerta_kpi:           '/alertas',
  alerta_critica:       '/alertas',
  alerta_info:          '/alertas',
  modulo_nuevo:         '/departamentos',
  modulo_procesado:     '/departamentos',
  reporte_listo:        '/reportes',
  ia_analisis:          '/inteligencia',
  usuario_nuevo:        '/admin',
  config_actualizada:   '/configuracion',
};

function timeAgoStr(dateStr: string): string {
  const diff = Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000);
  if (diff < 60) return 'Ahora';
  if (diff < 3600) return `Hace ${Math.floor(diff / 60)}m`;
  if (diff < 86400) return `Hace ${Math.floor(diff / 3600)}h`;
  return `Hace ${Math.floor(diff / 86400)}d`;
}

interface BackendNotif {
  id: number;
  tipo: string;
  titulo: string;
  mensaje?: string;
  meta_data?: Record<string, any>;
  leida: boolean;
  created_at: string;
}

function NotificationDropdown({ onClose, apiFetchFn }: { onClose: () => void; apiFetchFn: (path: string, opts?: RequestInit) => Promise<Response> }) {
  const ref = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const [notifs, setNotifs] = useState<BackendNotif[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState<number | null>(null);

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [onClose]);

  useEffect(() => {
    const fetchNotifs = async () => {
      try {
        const res = await apiFetchFn(`${API_URL}/api/notifications?limit=25`);
        if (res.ok) {
          const data: BackendNotif[] = await res.json();
          setNotifs(data);
        }
      } catch (e) {
        console.error(e);
      } finally {
        setLoading(false);
      }
    };
    fetchNotifs();
  }, [apiFetchFn]);

  const archiveToHistory = (toArchive: BackendNotif[]) => {
    const items = toArchive.map(n => ({
      id: n.id, tipo: n.tipo, titulo: n.titulo, mensaje: n.mensaje,
      created_at: n.created_at, archived_at: new Date().toISOString(),
    }));
    const existing = JSON.parse(localStorage.getItem('bizlens_notif_history') || '[]');
    const merged = [...items, ...existing].slice(0, 100);
    localStorage.setItem('bizlens_notif_history', JSON.stringify(merged));
  };

  const deleteNotif = async (id: number, e: React.MouseEvent) => {
    e.stopPropagation();
    const notif = notifs.find(n => n.id === id);
    if (notif) archiveToHistory([notif]);
    await apiFetchFn(`${API_URL}/api/notifications/${id}`, { method: 'DELETE' });
    setNotifs(prev => prev.filter(n => n.id !== id));
  };

  const deleteAll = async () => {
    archiveToHistory(notifs);
    await apiFetchFn(`${API_URL}/api/notifications/all`, { method: 'DELETE' });
    setNotifs([]);
  };

  const handleClick = (notif: BackendNotif) => {
    // Mark as read
    if (!notif.leida) {
      apiFetchFn(`${API_URL}/api/notifications/${notif.id}/read`, { method: 'POST' });
      setNotifs(prev => prev.map(n => n.id === notif.id ? { ...n, leida: true } : n));
    }
    // Toggle expand or navigate
    if (expandedId === notif.id) {
      const route = NOTIF_ROUTES[notif.tipo];
      if (route) { navigate(route); onClose(); }
    } else {
      setExpandedId(notif.id);
    }
  };

  const unread = notifs.filter(n => !n.leida).length;

  return (
    <motion.div
      ref={ref}
      initial={{ opacity: 0, y: 8, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 8, scale: 0.97 }}
      transition={{ duration: 0.15 }}
      className="absolute right-0 top-full mt-2 w-[400px] bg-[#141927] rounded-2xl z-50 border border-slate-700/60 overflow-hidden"
      style={{ boxShadow: '0 16px 48px rgba(0,0,0,0.6)' }}
    >
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-700/60">
        <div className="flex items-center gap-2.5">
          <h3 className="font-bold text-white text-sm tracking-wide">Notificaciones</h3>
          {unread > 0 && (
            <span className="bg-red-500 text-white text-[10px] font-bold px-2 py-0.5 rounded-full leading-none">
              {unread} nueva{unread > 1 ? 's' : ''}
            </span>
          )}
        </div>
        {notifs.length > 0 && (
          <button
            onClick={deleteAll}
            className="text-xs font-medium text-slate-400 hover:text-red-400 transition-colors"
          >
            Limpiar todo
          </button>
        )}
      </div>

      {/* Items */}
      <div className="divide-y divide-slate-700/30 max-h-[440px] overflow-y-auto">
        {loading && (
          <div className="px-5 py-8 text-center text-slate-500 text-sm">Cargando...</div>
        )}
        {!loading && notifs.length === 0 && (
          <div className="px-5 py-12 text-center">
            <div className="w-12 h-12 rounded-full bg-slate-800 flex items-center justify-center mx-auto mb-3">
              <BellOffIcon className="w-5 h-5 text-slate-500" />
            </div>
            <p className="text-slate-400 text-sm font-medium">Sin notificaciones</p>
            <p className="text-slate-600 text-xs mt-1">Los eventos del sistema aparecerán aquí</p>
          </div>
        )}
        <AnimatePresence initial={false}>
          {!loading && notifs.map(notif => {
            const cfg = NOTIF_CONFIG[notif.tipo] || DEFAULT_NOTIF;
            const isExpanded = expandedId === notif.id;
            const isClickable = !!NOTIF_ROUTES[notif.tipo];
            return (
              <motion.div
                key={notif.id}
                layout
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.15 }}
              >
                <div
                  className={`flex gap-3 px-5 py-3.5 transition-colors relative group ${
                    notif.leida ? 'opacity-55' : 'bg-white/[0.03]'
                  } hover:bg-white/[0.06]`}
                >
                  {!notif.leida && (
                    <div className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-8 rounded-r-full bg-indigo-500" />
                  )}
                  <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${cfg.bgClass} ${cfg.borderClass} mt-0.5`}>
                    {React.createElement(cfg.icon, { className: `w-[17px] h-[17px] ${cfg.colorClass}`, strokeWidth: 1.75 })}
                  </div>
                  <div className="flex-1 min-w-0 pr-10">
                    <div 
                      className="flex justify-between items-start gap-2 cursor-pointer"
                      onClick={() => handleClick(notif)}
                    >
                      <p className={`text-xs font-semibold leading-snug ${
                        isExpanded ? 'break-all whitespace-normal' : 'truncate'
                      } ${
                        notif.leida ? 'text-slate-400' : 'text-white'
                      }`}>{notif.titulo.replace(/[\u2700-\u27BF]|[\uE000-\uF8FF]|\uD83C[\uDC00-\uDFFF]|\uD83D[\uDC00-\uDFFF]|[\u2011-\u26FF]|\uD83E[\uDD10-\uDDFF]/g, '').trim()}</p>
                      <span className="text-[10px] text-slate-500 shrink-0">{timeAgoStr(notif.created_at)}</span>
                    </div>
                    {notif.mensaje && (
                      <AnimatePresence initial={false}>
                        {isExpanded ? (
                          <motion.p
                            key="expanded"
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: 'auto', opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            transition={{ duration: 0.18 }}
                            className="text-[11px] text-slate-400 mt-1 leading-relaxed overflow-hidden break-all whitespace-pre-wrap"
                          >
                            {notif.mensaje.replace(/[\u2700-\u27BF]|[\uE000-\uF8FF]|\uD83C[\uDC00-\uDFFF]|\uD83D[\uDC00-\uDFFF]|[\u2011-\u26FF]|\uD83E[\uDD10-\uDDFF]/g, '').trim()}
                            {isClickable && (
                              <span 
                                onClick={() => {
                                  if (NOTIF_ROUTES[notif.tipo]) { navigate(NOTIF_ROUTES[notif.tipo]); onClose(); }
                                }}
                                className="block mt-1.5 text-indigo-400 text-[10px] font-semibold cursor-pointer hover:text-indigo-300"
                              >
                                Click para ir → {NOTIF_ROUTES[notif.tipo]}
                              </span>
                            )}
                          </motion.p>
                        ) : (
                          <motion.p
                            key="collapsed"
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            className="text-[11px] text-slate-500 mt-0.5 truncate cursor-pointer"
                            onClick={() => handleClick(notif)}
                          >
                            {notif.mensaje.replace(/[\u2700-\u27BF]|[\uE000-\uF8FF]|\uD83C[\uDC00-\uDFFF]|\uD83D[\uDC00-\uDFFF]|[\u2011-\u26FF]|\uD83E[\uDD10-\uDDFF]/g, '').trim()}
                          </motion.p>
                        )}
                      </AnimatePresence>
                    )}
                  </div>
                  
                  {/* Actions sidebar */}
                  <div className="absolute top-2.5 right-2 flex flex-col items-center gap-1">
                    <button
                      onClick={(e) => deleteNotif(notif.id, e)}
                      className="p-1 text-slate-600 hover:text-red-400 rounded-md opacity-0 group-hover:opacity-100 transition-all"
                      title="Eliminar"
                    >
                      <XIcon className="w-3.5 h-3.5" />
                    </button>
                    {notif.mensaje && (
                      <button
                        onClick={(e) => { e.stopPropagation(); setExpandedId(isExpanded ? null : notif.id); }}
                        className="p-1 text-slate-500 hover:text-white rounded-md transition-all"
                        title={isExpanded ? "Contraer" : "Expandir"}
                      >
                        <ChevronDownIcon className={`w-4 h-4 transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`} />
                      </button>
                    )}
                  </div>
                </div>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>

      {/* Footer */}
      <div className="border-t border-slate-700/60 p-2.5">
        <button
          onClick={() => { onClose(); navigate('/alertas'); }}
          className="w-full text-center text-xs font-semibold text-indigo-400 hover:text-indigo-300 hover:bg-indigo-500/10 py-2 rounded-xl transition-colors"
        >
          Ver Alertas y Monitoreo →
        </button>
      </div>
    </motion.div>
  );
}


// ── Profile Dropdown ──
function ProfileDropdown({ onClose, onLogoutRequest }: { onClose: () => void, onLogoutRequest?: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const { user, logout } = useAuth();

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [onClose]);

  const initials = user?.name.split(' ').map(n => n[0]).join('').substring(0,2).toUpperCase() || 'U';

  return (
    <motion.div
      ref={ref}
      initial={{ opacity: 0, y: 8, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 8, scale: 0.97 }}
      transition={{ duration: 0.15 }}
      className="absolute right-0 top-full mt-2 w-[250px] bg-surface rounded-lg z-50 border border-slate-100 dark:border-slate-700"
      style={{
        boxShadow: '0 10px 15px -3px rgba(0,0,0,0.1), 0 4px 6px -4px rgba(0,0,0,0.1)'
      }}
    >
      {/* User Info */}
      <div className="flex items-center gap-3 px-4 py-4 border-b border-slate-100 dark:border-slate-700">
        <div className="w-10 h-10 rounded-full bg-primary/20 border border-primary/30 flex items-center justify-center text-primary font-bold text-sm shrink-0">
          {initials}
        </div>
        <div className="min-w-0">
          <p className="font-semibold text-textMain text-sm truncate">
            {user?.name || 'Usuario'}
          </p>
          <p className="text-xs text-textMuted capitalize">{user?.role || 'Operario'}</p>
        </div>
      </div>

      {/* Menu Items */}
      <div className="py-1.5">
        <button 
          onClick={() => { onClose(); navigate('/perfil'); }}
          className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-textMain hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
        >
          <UserIcon className="w-4 h-4 text-textMuted" />
          Mi Perfil y Preferencias
        </button>
        
        {['gerente', 'superadmin_global'].includes(user?.role || '') && (
          <button
            onClick={() => { onClose(); navigate('/gestion-usuarios'); }}
            className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-textMain hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
          >
            <ShieldIcon className="w-4 h-4 text-primary" />
            <span className="flex-1 text-left">Gestión de Usuarios</span>
          </button>
        )}
      </div>

      <div className="border-t border-slate-200 dark:border-slate-700 mx-3"></div>

      <div className="py-1.5">
        <button
          onClick={() => {
            onClose();
            if (onLogoutRequest) onLogoutRequest();
            else { logout(); navigate('/login'); }
          }}
          className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-danger hover:bg-danger/5 transition-colors"
        >
          <LogOutIcon className="w-4 h-4" />
          Cerrar Sesión
        </button>
      </div>
    </motion.div>
  );
}

export function Topbar({ breadcrumb, onToggleChat, isChatOpen, onToggleSidebar, onLogoutRequest }: TopbarProps) {
  const [showNotifications, setShowNotifications] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [stagingCount, setStagingCount] = useState(0);
  const [pendingFilesCount, setPendingFilesCount] = useState(0);
  const navigate = useNavigate();
  const location = useLocation();
  const [localQuery, setLocalQuery] = useState('');
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [availableProducts, setAvailableProducts] = useState<string[]>([]);
  const { user, activeTenant, apiFetch } = useAuth();

  // Poll unread count, staging counts and pending files count each 30s
  useEffect(() => {
    const fetchCounts = async () => {
      try {
        const [notifRes, stagingRes, filesRes] = await Promise.all([
          apiFetch(`${API_URL}/api/notifications/unread-count`),
          apiFetch(`${API_URL}/api/staging/counts`),
          apiFetch(`${API_URL}/api/files/pending_count`)
        ]);
        if (notifRes.ok) {
          const data = await notifRes.json();
          setUnreadCount(data.count ?? 0);
        }
        if (stagingRes.ok) {
          const data = await stagingRes.json();
          const totalStaging = Object.values(data).reduce((a: any, b: any) => a + (typeof b === 'number' ? b : 0), 0);
          setStagingCount(totalStaging as number);
        }
        if (filesRes.ok) {
          const data = await filesRes.json();
          setPendingFilesCount(data.pending_count ?? 0);
        }
      } catch (e) {}
    };
    fetchCounts();
    const interval = setInterval(fetchCounts, 30_000);
    const handleFilesUpdated = () => fetchCounts();
    window.addEventListener('files-updated', handleFilesUpdated);
    return () => {
      clearInterval(interval);
      window.removeEventListener('files-updated', handleFilesUpdated);
    };
  }, [apiFetch]);


  const initials = user?.name.split(' ').map(n => n[0]).join('').substring(0,2).toUpperCase() || 'U';

  useEffect(() => {
    const fetchProducts = async () => {
      try {
        const res = await apiFetch(`${API_URL}/api/data/products`);
        if (res.ok) {
          setAvailableProducts(await res.json());
        }
      } catch(e) {}
    };
    fetchProducts();
  }, [apiFetch, activeTenant?.id]);



  const SEARCH_ROUTES = [
    { path: '/dashboard', label: 'Dashboard', Icon: ActivityIcon },
    { path: '/alertas', label: 'Alertas y Monitoreo', Icon: AlertTriangleIcon },
    { path: '/operaciones', label: 'Operaciones', Icon: ActivityIcon },
    { path: '/ingesta', label: 'Ingesta de Datos', Icon: TrendingDownIcon },
    { path: '/validacion', label: 'Auditoría', Icon: ShieldIcon },
    { path: '/finanzas', label: 'Finanzas', Icon: DollarSignIcon },
    { path: '/reportes', label: 'Reportes', Icon: BarChartIcon },
    { path: '/archivos', label: 'Archivos', Icon: CheckCircle2Icon },
    { path: '/chat-ia', label: 'Chat IA', Icon: MessageSquareIcon },
    { path: '/config-ia', label: 'Configuración IA', Icon: BrainIcon },
    { path: '/parametros', label: 'Parámetros', Icon: InfoIcon },
    { path: '/gestion-usuarios', label: 'Gestión de Usuarios', Icon: UserIcon },
    { path: '/perfil', label: 'Mi Perfil', Icon: UserIcon }
  ];

  const matchedRoutes = SEARCH_ROUTES.filter(route => 
    route.label.toLowerCase().includes(localQuery.toLowerCase()) || 
    route.path.toLowerCase().includes(localQuery.toLowerCase())
  );

  const matchedProducts = availableProducts.filter(p => 
    p.toLowerCase().includes(localQuery.toLowerCase())
  );

  const searchRef = useRef<HTMLDivElement>(null);
  
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setIsSearchOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <header className="h-16 bg-surface/90 backdrop-blur-md border-b border-slate-200/60 dark:border-slate-700/60 flex items-center justify-between px-4 shrink-0 z-50 sticky top-0 transition-all shadow-sm">
      <div className="flex items-center gap-6 min-w-0 flex-1">
        
        {/* LOGO AREA (Tweaked Logo Design) */}
        <div className="flex items-center gap-3 shrink-0 cursor-pointer" onClick={() => navigate('/')}>
          <div className="w-11 h-11 rounded-[12px] flex items-center justify-center relative overflow-hidden shrink-0" style={{ backgroundColor: activeTenant?.color_marca || 'var(--color-primary, #4F46E5)' }}>
            {activeTenant?.logo_url ? (
              <img src={`${API_URL}${activeTenant.logo_url}`} alt="Logo" className="w-full h-full object-cover" />
            ) : (
              <BrainIcon className="w-6 h-6 text-white" strokeWidth={2.5} />
            )}
          </div>
          <div className="hidden md:flex flex-col justify-center">
            <div className="flex items-baseline gap-1 leading-none mb-1">
              <span className="text-[22px] font-bold tracking-tight text-textMain">BizLens</span>
              <span className="text-[24px] font-black text-indigo-500 tracking-tight">AI</span>
            </div>
            <span className="text-[11px] text-slate-500 font-medium tracking-wide truncate max-w-[150px] leading-none">
              {activeTenant?.nombre || 'BizLens Demo'}
            </span>
          </div>
        </div>

        {/* BREADCRUMB (Mobile Only) */}
        <div className="md:hidden flex items-center gap-2 text-sm text-textMuted font-medium truncate">
          <span className="truncate">{breadcrumb}</span>
        </div>

        {/* TOP NAVIGATION (Desktop Only - Role Aware) */}
        {(() => {
          const rawRole = (user?.role || '').toLowerCase();
          const isGerente = rawRole === 'gerente' || rawRole === 'admin' || rawRole.includes('superadmin');
          const isAnalista = rawRole === 'analista_it' || rawRole === 'analista';
          const isOperario = !isGerente && !isAnalista;

          const adminItems: any[] = [];
          if (isGerente) {
            adminItems.push(
              { isHeader: true, label: 'Datos y Control' },
              { label: 'Alertas y Monitoreo', path: '/alertas', icon: BellIcon },
              { label: 'Ingesta de Datos', path: '/ingesta', icon: UploadCloudIcon },
              { label: 'Auditoría', path: '/validacion', icon: ShieldIcon, badge: stagingCount > 0 ? stagingCount : undefined },
              { label: 'Archivos', path: '/archivos', icon: FolderOpenIcon, badge: pendingFilesCount > 0 ? pendingFilesCount : undefined },
              { label: 'Explorador de Datos', path: '/explorador-datos', icon: DatabaseIcon },
              { isHeader: true, label: 'Motor IA' },
              { label: 'Configuración IA', path: '/config-ia', icon: BrainIcon },
              { label: 'Parámetros', path: '/parametros', icon: SlidersHorizontalIcon },
              { isHeader: true, label: 'Sistema' },
              { label: 'Gestión de Usuarios', path: '/gestion-usuarios', icon: UsersIcon },
              { label: 'Historial de Logs', path: '/logs', icon: ListIcon }
            );
          } else if (isAnalista) {
            adminItems.push(
              { isHeader: true, label: 'Datos y Control' },
              { label: 'Ingesta de Datos', path: '/ingesta', icon: UploadCloudIcon },
              { label: 'Explorador de Datos', path: '/explorador-datos', icon: DatabaseIcon },
              { isHeader: true, label: 'Motor IA & Parámetros' },
              { label: 'Configuración IA', path: '/config-ia', icon: BrainIcon },
              { label: 'Parámetros', path: '/parametros', icon: SlidersHorizontalIcon },
              { isHeader: true, label: 'Sistema' },
              { label: 'Historial de Logs', path: '/logs', icon: ListIcon }
            );
          }

          return (
            <div className="hidden md:flex items-center gap-1 flex-1 pr-4">
              <NavDropdown isAction label="Dashboard" actionPath="/dashboard" icon={LayoutDashboardIcon} />
              <NavDropdown isAction label="Operaciones" actionPath="/operaciones" icon={FactoryIcon} />
              
              {isOperario && (
                <NavDropdown isAction label="Bandeja de Archivos" actionPath="/archivos" icon={FolderOpenIcon} />
              )}

              {isGerente && (
                <NavDropdown isAction label="Finanzas" actionPath="/finanzas" icon={DollarSignIcon} />
              )}
              
              {(isGerente || isAnalista) && (
                <NavDropdown isAction label="Módulos" actionPath="/departamentos" icon={LayersIcon} />
              )}
              
              {(isGerente || isAnalista) && (
                <NavDropdown label="Inteligencia" icon={SparklesIcon} items={[
                  { isHeader: true, label: 'Análisis Core' },
                  { label: 'Centro de Inteligencia', path: '/inteligencia', icon: SparklesIcon },
                  { label: 'Reportes', path: '/reportes', icon: FileTextIcon },
                  { isHeader: true, label: 'Herramientas Avanzadas' },
                  { label: 'Simulador', path: '/simulador', icon: SlidersIcon },
                ]} />
              )}
              
              {!isOperario && (
                <>
                  <div className="w-px h-6 bg-slate-200 dark:bg-slate-700 mx-1"></div>
                  <NavDropdown isAction label="Chat IA" actionPath="/chat-ia" icon={MessageSquareIcon} />
                </>
              )}
              
              {adminItems.length > 0 && (
                <NavDropdown 
                  label="Administración" 
                  icon={SettingsIcon} 
                  badge={isGerente && (stagingCount > 0 || pendingFilesCount > 0)} 
                  items={adminItems} 
                />
              )}
            </div>
          );
        })()}
      </div>

      <div className="flex items-center gap-3 shrink-0">
        {/* Badge de empresa activa (solo lectura) */}
        {activeTenant && (
          <div className="hidden lg:flex items-center px-3 py-1.5 bg-slate-100 dark:bg-slate-700/50 rounded-full text-xs font-medium text-textMain">
            <span className="truncate max-w-[120px]">{activeTenant.nombre}</span>
          </div>
        )}

        <div className="relative hidden lg:block" ref={searchRef}>
          <SearchIcon className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-textMuted" />
          <input
            type="text"
            name="globalSearch"
            id="globalSearch"
            autoComplete="off"
            spellCheck="false"
            placeholder="Buscar..."
            value={localQuery}
            onFocus={() => setIsSearchOpen(true)}
            onChange={(e) => {
              setLocalQuery(e.target.value);
              setIsSearchOpen(true);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && localQuery) {
                navigate(`/dashboard?q=${localQuery}`);
                setIsSearchOpen(false);
              }
            }}
            className="pl-9 pr-4 py-1.5 bg-slate-100 dark:bg-slate-700 border-transparent rounded-full text-sm focus:bg-white dark:focus:bg-slate-800 focus:border-primary focus:ring-2 focus:ring-primary/20 outline-none transition-all w-48 xl:w-64 text-textMain"
          />
          
          <AnimatePresence>
            {isSearchOpen && localQuery && (
              <motion.div
                initial={{ opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 5 }}
                className="absolute top-full right-0 w-64 mt-2 bg-surface rounded-xl shadow-lg border border-slate-100 dark:border-slate-700 overflow-hidden z-50"
              >
                <div className="max-h-[300px] overflow-y-auto py-2">
                  <div className="px-3 py-1.5 text-xs font-semibold text-slate-400 uppercase tracking-wider">
                    Acciones Rápidas
                  </div>
                  
                  {matchedRoutes.map((route) => (
                    <button 
                      key={route.path}
                      onClick={() => {
                        navigate(route.path);
                        setIsSearchOpen(false);
                        setLocalQuery('');
                      }}
                      className="w-full text-left px-4 py-2 text-sm text-slate-700 hover:bg-slate-50 hover:text-primary flex items-center gap-2 transition-colors"
                    >
                      <route.Icon className="w-4 h-4 text-slate-400" />
                      Ir a {route.label}
                    </button>
                  ))}
                  {matchedRoutes.length === 0 && (
                    <div className="px-4 py-2 text-sm text-slate-500 italic">
                      No se encontraron atajos
                    </div>
                  )}
                  
                  <div className="border-t border-slate-100 my-1"></div>
                  
                  {matchedProducts.length > 0 && (
                    <>
                      <div className="px-3 py-1.5 text-xs font-semibold text-slate-400 uppercase tracking-wider">
                        Resultados en Dashboard
                      </div>
                      
                      {matchedProducts.map((p, idx) => (
                        <button 
                          key={idx}
                          onClick={() => {
                            navigate(`/dashboard?q=${p}`);
                            setIsSearchOpen(false);
                          }}
                          className="w-full text-left px-4 py-2 text-sm text-slate-700 hover:bg-slate-50 hover:text-primary flex items-center gap-2"
                        >
                          <CheckCircle2Icon className="w-4 h-4 text-slate-400" />
                          Producto: {p}
                        </button>
                      ))}
                      <div className="border-t border-slate-100 my-1"></div>
                    </>
                  )}

                  <button 
                    onClick={() => {
                       navigate(`/dashboard?q=${localQuery}`);
                       setIsSearchOpen(false);
                    }}
                    className="w-full text-left px-4 py-2 text-sm text-slate-700 hover:bg-slate-50 hover:text-primary flex items-center gap-2"
                  >
                    <SearchIcon className="w-4 h-4 text-slate-400" />
                    Filtrar tabla por "{localQuery}"
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <div className="relative">
          <button
            onMouseDown={(e) => e.stopPropagation()}
            onClick={() => {
              setShowNotifications(!showNotifications);
              setShowProfile(false);
            }}
            onDoubleClick={() => {
              navigate('/alertas');
              setShowNotifications(false);
            }}
            className={`relative p-2 transition-colors rounded-full ${
              showNotifications ? 'bg-primary/10 text-primary' : 'text-textMuted hover:text-textMain hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <BellIcon className="w-5 h-5" />
            {unreadCount > 0 ? (
              <span className="absolute -top-1 -right-1 h-[18px] min-w-[18px] px-1 bg-red-500 rounded-full border-2 border-surface flex items-center justify-center text-[10px] text-white font-bold shadow-sm">
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            ) : stagingCount > 0 ? (
              <span className="absolute top-1 right-1 flex h-2.5 w-2.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-red-500 border-2 border-surface"></span>
              </span>
            ) : null}
          </button>
          <AnimatePresence>
            {showNotifications && <NotificationDropdown
              onClose={() => { setShowNotifications(false); }}
              apiFetchFn={apiFetch}
            />}
          </AnimatePresence>
        </div>

        {/* Profile Avatar */}
        <div className="relative">
          <button
            onMouseDown={(e) => e.stopPropagation()}
            onClick={() => {
              setShowProfile(!showProfile);
              setShowNotifications(false);
            }}
            className={`w-9 h-9 rounded-full flex items-center justify-center text-sm font-bold ml-1 cursor-pointer transition-all shadow-sm ring-1 ring-white/10 dark:ring-white/20 ${
              showProfile ? 'bg-indigo-700 text-white ring-2 ring-indigo-500/50' : 'bg-indigo-600 text-white hover:bg-indigo-500 hover:ring-2 hover:ring-indigo-400/50'
            }`}
          >
            {initials}
          </button>
          <AnimatePresence>
            {showProfile && (
              <ProfileDropdown 
                onClose={() => setShowProfile(false)} 
                onLogoutRequest={onLogoutRequest}
              />
            )}
          </AnimatePresence>
        </div>
      </div>
    </header>
  );
}