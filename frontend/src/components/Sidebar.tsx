import API_URL from '../config/api';
import React, { useState, useEffect, useRef } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  LayoutDashboardIcon,
  UploadCloudIcon,
  ShieldCheckIcon,
  FactoryIcon,
  DollarSignIcon,
  BrainIcon,
  SlidersHorizontalIcon,
  LogOutIcon,
  UsersIcon,
  BellIcon,
  FileTextIcon,
  FolderOpenIcon,
  ListIcon,
  MessageSquareIcon,
  DatabaseIcon,
  PanelLeftCloseIcon,
  PanelLeftOpenIcon,
  CrownIcon,
  BarChart3Icon,
  LayersIcon,
  PaletteIcon,
  SparklesIcon,
  SlidersIcon,
  SettingsIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  ShieldAlertIcon,
  TrendingUpIcon,
  GanttChartSquareIcon,
} from 'lucide-react';

import { useAuth } from '../contexts/AuthContext';

type NavItem = {
  path: string;
  labelKey: string;
  fallback: string;
  icon: any;
  roles: string[];
};

type NavGroup = {
  isGroup: true;
  groupId: string;
  labelKey: string;
  fallback: string;
  icon: any;
  roles: string[];
  items: NavItem[];
};

const mainNavigation: (NavItem | NavGroup)[] = [
  { path: '/dashboard', labelKey: 'dashboard', fallback: 'Dashboard', icon: LayoutDashboardIcon, roles: ['gerente', 'operario'] },
  {
    isGroup: true,
    groupId: 'inteligencia',
    labelKey: 'inteligencia_group',
    fallback: 'Inteligencia & Reportes',
    icon: SparklesIcon,
    roles: ['gerente'],
    items: [
      { path: '/inteligencia', labelKey: 'inteligencia', fallback: 'Centro de Inteligencia', icon: SparklesIcon, roles: ['gerente'] },
      { path: '/reportes', labelKey: 'reportes', fallback: 'Reportes', icon: FileTextIcon, roles: ['gerente'] },
      { path: '/reportes-ejecutivos', labelKey: 'reportes_exec', fallback: 'Intelligence Engine', icon: TrendingUpIcon, roles: ['gerente'] },
      { path: '/simulador', labelKey: 'simulador', fallback: 'Simulador', icon: SlidersIcon, roles: ['gerente'] },
    ]
  },
  { path: '/operaciones', labelKey: 'operaciones', fallback: 'Operaciones', icon: FactoryIcon, roles: ['gerente', 'operario'] },
  { path: '/archivos', labelKey: 'archivos', fallback: 'Bandeja de Archivos', icon: FolderOpenIcon, roles: ['gerente', 'operario'] },
  { path: '/finanzas', labelKey: 'finanzas', fallback: 'Finanzas', icon: DollarSignIcon, roles: ['gerente'] },
  { path: '/departamentos', labelKey: 'modulos', fallback: 'Módulos Empresariales', icon: LayersIcon, roles: ['gerente', 'analista_it', 'superadmin_tenant'] },
];

const adminGroup: NavGroup = {
  isGroup: true,
  groupId: 'admin',
  labelKey: 'admin_group',
  fallback: 'Administración',
  icon: SettingsIcon,
  roles: ['gerente', 'superadmin_global'],
  items: [
    { path: '/alertas', labelKey: 'alertas', fallback: 'Alertas y Monitoreo', icon: BellIcon, roles: ['gerente'] },
    { path: '/ingesta', labelKey: 'ingesta', fallback: 'Ingesta de Datos', icon: UploadCloudIcon, roles: ['gerente'] },
    { path: '/archivos', labelKey: 'archivos', fallback: 'Archivos', icon: FolderOpenIcon, roles: ['gerente'] },
    { path: '/validacion', labelKey: 'auditoria', fallback: 'Auditoría', icon: ShieldCheckIcon, roles: ['gerente'] },
    { path: '/explorador-datos', labelKey: 'explorador', fallback: 'Explorador de Datos', icon: DatabaseIcon, roles: ['gerente'] },
    { path: '/chat-ia', labelKey: 'chat', fallback: 'Chat IA', icon: MessageSquareIcon, roles: ['gerente'] },
    { path: '/config-ia', labelKey: 'config', fallback: 'Configuración IA', icon: BrainIcon, roles: ['gerente'] },
    { path: '/parametros', labelKey: 'parametros', fallback: 'Parámetros', icon: SlidersHorizontalIcon, roles: ['gerente'] },
    { path: '/gestion-usuarios', labelKey: 'usuarios', fallback: 'Usuarios', icon: UsersIcon, roles: ['gerente'] },
    { path: '/logs', labelKey: 'logs', fallback: 'Historial de Logs', icon: ListIcon, roles: ['gerente'] },
  ]
};

export function Sidebar({ onClose, onLogoutRequest }: { onClose?: () => void, onLogoutRequest?: () => void }) {
  const { user, logout, activeTenant, apiFetch } = useAuth();
  const { t } = useTranslation();
  const location = useLocation();
  const currentRole = user?.role || 'gerente';
  const scrollRef = useRef<HTMLDivElement>(null);
  
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const [pendingFilesCount, setPendingFilesCount] = useState(0);

  useEffect(() => {
    const fetchPending = async () => {
      try {
        const res = await apiFetch(`${API_URL}/api/files/pending_count`);
        if (res.ok) {
          const data = await res.json();
          setPendingFilesCount(data.pending_count ?? 0);
        }
      } catch (e) {}
    };
    fetchPending();
    const interval = setInterval(fetchPending, 30_000);
    const handleFilesUpdated = () => fetchPending();
    window.addEventListener('files-updated', handleFilesUpdated);
    return () => {
      clearInterval(interval);
      window.removeEventListener('files-updated', handleFilesUpdated);
    };
  }, [apiFetch]);

  // Filtrar items según rol
  const filterByRole = (roles: string[]) => roles.includes(currentRole) || currentRole === 'superadmin_global';
  
  const filteredMain = mainNavigation.map(item => {
    if ('isGroup' in item) {
      return { ...item, items: item.items.filter(sub => filterByRole(sub.roles)) };
    }
    return item;
  }).filter(item => {
    if ('isGroup' in item) return item.items.length > 0 && filterByRole(item.roles);
    return filterByRole(item.roles);
  });

  const filteredAdminGroup = {
    ...adminGroup,
    items: adminGroup.items.filter(sub => filterByRole(sub.roles))
  };

  // Autodesplegar el grupo activo según la ruta actual al montar
  useEffect(() => {
    const currentPath = location.pathname;
    const newExpanded = { ...expandedGroups };
    
    // Check main groups
    mainNavigation.forEach(item => {
      if ('isGroup' in item && item.items.some(sub => currentPath.startsWith(sub.path))) {
        newExpanded[item.groupId] = true;
      }
    });
    // Check admin group
    if (adminGroup.items.some(sub => currentPath.startsWith(sub.path))) {
      newExpanded[adminGroup.groupId] = true;
    }
    
    setExpandedGroups(newExpanded);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);

  // Mantener scroll
  useEffect(() => {
    const savedScrollPosition = sessionStorage.getItem('sidebarScrollPos');
    if (savedScrollPosition && scrollRef.current) {
      scrollRef.current.scrollTop = parseInt(savedScrollPosition, 10);
    }
    return () => {
      if (scrollRef.current) {
        sessionStorage.setItem('sidebarScrollPos', scrollRef.current.scrollTop.toString());
      }
    };
  }, []);

  const handleLinkClick = () => {
    if (scrollRef.current) {
      sessionStorage.setItem('sidebarScrollPos', scrollRef.current.scrollTop.toString());
    }
    if (window.innerWidth < 768 && onClose) onClose();
  };

  const toggleGroup = (groupId: string) => {
    if (isCollapsed) {
      setIsCollapsed(false);
      setExpandedGroups(prev => ({ ...prev, [groupId]: true }));
    } else {
      setExpandedGroups(prev => ({ ...prev, [groupId]: !prev[groupId] }));
    }
  };

  return (
    <aside className={`bg-surface border-r border-slate-200 dark:border-slate-700 flex flex-col h-full shrink-0 z-20 transition-all duration-300 relative ${isCollapsed ? 'w-[80px]' : 'w-[260px]'}`}>
      <div className={`h-16 flex items-center border-b border-slate-100 dark:border-slate-700 shrink-0 relative ${isCollapsed ? 'justify-center px-2' : 'px-6 justify-between gap-4'}`}>
        <div onClick={() => isCollapsed && setIsCollapsed(false)} className={`flex items-center gap-2 text-primary font-bold text-xl ${isCollapsed ? 'cursor-pointer group relative' : ''}`}>
          <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 relative overflow-hidden"
            style={{ backgroundColor: activeTenant?.color_marca || 'var(--color-primary, #4F46E5)' }}>
            {activeTenant?.logo_url ? (
              <img src={`${API_URL}${activeTenant.logo_url}`} alt="Logo" className="w-full h-full object-cover" />
            ) : isCollapsed ? (
              <>
                <BrainIcon className="w-5 h-5 text-white absolute transition-opacity duration-200 group-hover:opacity-0" />
                <PanelLeftOpenIcon className="w-5 h-5 text-white absolute opacity-0 transition-opacity duration-200 group-hover:opacity-100" />
              </>
            ) : (
              <BrainIcon className="w-5 h-5 text-white" />
            )}
          </div>
          {!isCollapsed && (
            <div className="flex flex-col">
              <div className="flex items-center gap-1.5">
                <span className="whitespace-nowrap leading-tight text-[15px]">BizLens</span>
                <span className="px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-900/30 text-[9px] font-black uppercase text-indigo-600 dark:text-indigo-400">AI</span>
              </div>
              {activeTenant && (
                <span className="text-[10px] font-normal text-textMuted truncate max-w-[140px] leading-tight">
                  {activeTenant.nombre}
                </span>
              )}
            </div>
          )}

          {/* Tooltip */}
          {isCollapsed && (
            <div className="absolute left-full top-1/2 -translate-y-1/2 ml-4 px-3 py-2 bg-slate-800 text-white text-xs font-medium rounded-lg shadow-lg opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none whitespace-nowrap z-[100]">
              {t('sidebar.expandir', 'Abrir menú')}
            </div>
          )}
        </div>

        {!isCollapsed && (
          <button onClick={() => setIsCollapsed(true)} className="p-1.5 rounded-md text-textMuted hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-textMain transition-colors shrink-0 group relative w-8 h-8 flex items-center justify-center">
            <PanelLeftCloseIcon className="w-5 h-5 opacity-70 group-hover:opacity-100 transition-opacity" />
          </button>
        )}
      </div>

      <div ref={scrollRef} className="flex-1 overflow-y-auto py-5 flex flex-col gap-1 px-3 custom-scrollbar">

        <div className={`text-[10px] font-bold text-slate-400 tracking-widest mb-1 mt-1 ${isCollapsed ? 'text-center' : 'px-3'}`}>
          {isCollapsed ? '•••' : 'PRINCIPAL'}
        </div>

        {/* NAVEGACIÓN PRINCIPAL */}
        {filteredMain.map((item, idx) => {
          if ('isGroup' in item) {
            const isOpen = expandedGroups[item.groupId];
            const isActiveGroup = item.items.some(sub => location.pathname.startsWith(sub.path));
            
            return (
              <div key={item.groupId} className="flex flex-col mb-1.5">
                <button
                  onClick={() => toggleGroup(item.groupId)}
                  className={`
                    group relative flex items-center justify-between py-2.5 rounded-xl transition-all duration-200 text-sm font-medium w-full
                    ${isCollapsed ? 'px-0 justify-center mx-2' : 'px-3 mx-0'}
                    ${isActiveGroup && !isOpen && isCollapsed ? 'bg-primary text-white shadow-md shadow-primary/20' : 
                      isActiveGroup && !isCollapsed ? 'text-primary bg-indigo-50 dark:bg-indigo-900/10' :
                      'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-200'}
                  `}
                >
                  <div className="flex items-center gap-3">
                    <item.icon className={`w-5 h-5 shrink-0 ${isCollapsed && !isActiveGroup ? 'mx-auto' : ''}`} />
                    {!isCollapsed && <span className="truncate">{t(`sidebar.${item.labelKey}`, item.fallback)}</span>}
                  </div>
                  {!isCollapsed && (
                    <ChevronDownIcon className={`w-4 h-4 shrink-0 transition-transform duration-200 ${isOpen ? 'rotate-180 text-primary' : 'text-slate-400'}`} />
                  )}
                  {isCollapsed && (
                    <div className="absolute left-full top-1/2 -translate-y-1/2 ml-4 px-3 py-1.5 bg-slate-800 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-bold rounded shadow-lg opacity-0 group-hover:opacity-100 transition-all duration-200 pointer-events-none whitespace-nowrap z-[100] hidden group-hover:block">
                      {t(`sidebar.${item.labelKey}`, item.fallback)}
                    </div>
                  )}
                </button>
                
                {/* Items del grupo (Submenú) */}
                {isOpen && !isCollapsed && (
                  <div className="flex flex-col gap-1 mt-1 pl-4 relative">
                    {/* Línea conectora */}
                    <div className="absolute left-[22px] top-0 bottom-2 w-px bg-slate-200 dark:bg-slate-700"></div>
                    
                    {item.items.map(subItem => (
                      <NavLink
                        key={subItem.path}
                        to={subItem.path}
                        onClick={handleLinkClick}
                        className={({ isActive }) => `
                          flex items-center gap-2 py-2 pl-6 pr-3 rounded-xl transition-all duration-200 text-[13px] font-medium relative z-10
                          ${isActive ? 'text-primary bg-indigo-50 dark:bg-indigo-900/20 font-bold' : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/50'}
                        `}
                      >
                        {({ isActive }) => (
                          <>
                            {/* Puntito activo o inactivo */}
                            <div className={`absolute left-[-3px] top-1/2 -translate-y-1/2 w-1.5 h-1.5 rounded-full ${isActive ? 'bg-primary scale-125' : 'bg-slate-300 dark:bg-slate-600'} transition-all`}></div>
                            <span className="truncate">{t(`sidebar.${subItem.labelKey}`, subItem.fallback)}</span>
                          </>
                        )}
                      </NavLink>
                    ))}
                  </div>
                )}
              </div>
            );
          }

          // Ítem suelto normal (Dashboard, Operaciones, etc)
          return (
            <NavLink
              key={item.path}
              to={item.path}
              onClick={handleLinkClick}
              className={({ isActive }) => `
                group relative flex items-center justify-between py-2.5 rounded-xl transition-all duration-200 text-sm font-medium mb-1.5
                ${isCollapsed ? 'px-0 justify-center mx-2' : 'px-3 mx-0'}
                ${isActive ? 'bg-primary text-white shadow-md shadow-primary/20' : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-200'}
              `}
            >
              {({ isActive }) => (
                <>
                  <div className="flex items-center gap-3">
                    <item.icon className="w-5 h-5 shrink-0" />
                    {!isCollapsed && <span className="truncate">{t(`sidebar.${item.labelKey}`, item.fallback)}</span>}
                  </div>
                  {/* Badge simulado para alertas en el dashboard (ejemplo hardcoded para UX mockup) */}
                  {item.path === '/dashboard' && !isCollapsed && (
                    <div className="w-5 h-5 rounded-full bg-orange-500 text-white flex items-center justify-center text-[10px] font-black shrink-0">
                      3
                    </div>
                  )}
                  {item.path === '/dashboard' && isCollapsed && (
                    <div className="absolute top-1 right-1 w-2.5 h-2.5 rounded-full bg-orange-500 border-2 border-white dark:border-slate-900"></div>
                  )}

                  {/* Badge de Archivos Recibidos pendientes para Gerencia */}
                  {item.path === '/archivos' && currentRole !== 'operario' && pendingFilesCount > 0 && !isCollapsed && (
                    <div className="w-5 h-5 rounded-full bg-rose-500 text-white flex items-center justify-center text-[10px] font-black shrink-0 animate-pulse">
                      {pendingFilesCount}
                    </div>
                  )}
                  {item.path === '/archivos' && currentRole !== 'operario' && pendingFilesCount > 0 && isCollapsed && (
                    <div className="absolute top-1 right-1 w-2.5 h-2.5 rounded-full bg-rose-500 border-2 border-white dark:border-slate-900 animate-ping"></div>
                  )}
                  {isCollapsed && (
                    <div className="absolute left-full top-1/2 -translate-y-1/2 ml-4 px-3 py-1.5 bg-slate-800 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-bold rounded shadow-lg opacity-0 group-hover:opacity-100 transition-all duration-200 pointer-events-none whitespace-nowrap z-[100] hidden group-hover:block">
                      {t(`sidebar.${item.labelKey}`, item.fallback)}
                    </div>
                  )}
                </>
              )}
            </NavLink>
          );
        })}

        <div className={`my-3 ${isCollapsed ? 'px-2' : 'px-3'}`}>
          <div className="h-px bg-slate-200 dark:bg-slate-700 w-full"></div>
        </div>

        {/* ADMINISTRACIÓN (Colapsable) */}
        {filteredAdminGroup.items.length > 0 && (
          <div className="flex flex-col mb-1.5">
            <button
              onClick={() => toggleGroup(adminGroup.groupId)}
              className={`
                group relative flex items-center justify-between py-2.5 rounded-xl transition-all duration-200 text-sm font-medium w-full
                ${isCollapsed ? 'px-0 justify-center mx-2' : 'px-3 mx-0'}
                ${expandedGroups[adminGroup.groupId] && !isCollapsed ? 'text-slate-900 dark:text-white bg-slate-100 dark:bg-slate-800/80' : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-200'}
              `}
            >
              <div className="flex items-center gap-3">
                <adminGroup.icon className="w-5 h-5 shrink-0" />
                {!isCollapsed && <span className="truncate">{t(`sidebar.${adminGroup.labelKey}`, adminGroup.fallback)}</span>}
                {pendingFilesCount > 0 && currentRole !== 'operario' && !isCollapsed && (
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-rose-500"></span>
                  </span>
                )}
              </div>
              {!isCollapsed && (
                <ChevronDownIcon className={`w-4 h-4 shrink-0 transition-transform duration-200 ${expandedGroups[adminGroup.groupId] ? 'rotate-180' : 'text-slate-400'}`} />
              )}
              {isCollapsed && (
                <div className="absolute left-full top-1/2 -translate-y-1/2 ml-4 px-3 py-1.5 bg-slate-800 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-bold rounded shadow-lg opacity-0 group-hover:opacity-100 transition-all duration-200 pointer-events-none whitespace-nowrap z-[100] hidden group-hover:block">
                  {t(`sidebar.${adminGroup.labelKey}`, adminGroup.fallback)}
                </div>
              )}
            </button>
            
            {expandedGroups[adminGroup.groupId] && !isCollapsed && (
              <div className="flex flex-col gap-1 mt-1 pl-4 relative">
                <div className="absolute left-[22px] top-0 bottom-2 w-px bg-slate-200 dark:bg-slate-700"></div>
                {filteredAdminGroup.items.map(subItem => (
                  <NavLink
                    key={subItem.path}
                    to={subItem.path}
                    onClick={handleLinkClick}
                    className={({ isActive }) => `
                      flex items-center gap-2 py-2 pl-6 pr-3 rounded-xl transition-all duration-200 text-[13px] font-medium relative z-10
                      ${isActive ? 'text-primary bg-indigo-50 dark:bg-indigo-900/20 font-bold' : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/50'}
                      ${subItem.roles.includes('superadmin_global') ? 'text-amber-600 dark:text-amber-500 hover:text-amber-700 dark:hover:text-amber-400' : ''}
                    `}
                  >
                    {({ isActive }) => (
                      <>
                        <div className={`absolute left-[-3px] top-1/2 -translate-y-1/2 w-1.5 h-1.5 rounded-full ${isActive ? 'bg-primary scale-125' : subItem.roles.includes('superadmin_global') ? 'bg-amber-500' : 'bg-slate-300 dark:bg-slate-600'} transition-all`}></div>
                        <span className="truncate flex-1">{t(`sidebar.${subItem.labelKey}`, subItem.fallback)}</span>
                        {subItem.path === '/archivos' && currentRole !== 'operario' && pendingFilesCount > 0 && (
                          <span className="text-[10px] font-bold bg-rose-500 text-white px-1.5 py-0.5 rounded-full">
                            {pendingFilesCount}
                          </span>
                        )}
                        {subItem.roles.includes('superadmin_global') && <CrownIcon className="w-3.5 h-3.5 shrink-0" />}
                      </>
                    )}
                  </NavLink>
                ))}
              </div>
            )}
          </div>
        )}

      </div>

      <div className={`p-4 border-t border-slate-200 dark:border-slate-700 shrink-0 ${isCollapsed ? 'px-2 flex flex-col gap-2' : 'px-4 flex flex-col gap-2'}`}>
        <NavLink
          to="/"
          onClick={(e) => { 
            e.preventDefault(); 
            if (onLogoutRequest) onLogoutRequest(); 
            else { logout(); } 
            if (onClose) onClose(); 
          }}
          title={isCollapsed ? t('sidebar.cerrar', 'Cerrar Sesión') : undefined}
          className={`flex items-center gap-3 py-2 rounded-md text-textMuted hover:bg-rose-50 dark:hover:bg-rose-900/20 hover:text-rose-600 dark:hover:text-rose-400 transition-colors text-sm font-medium ${isCollapsed ? 'justify-center px-0' : 'px-3'}`}
        >
          <LogOutIcon className="w-5 h-5 shrink-0" />
          {!isCollapsed && <span className="truncate">{t('sidebar.cerrar', 'Cerrar Sesión')}</span>}
        </NavLink>
      </div>
    </aside>
  );
}