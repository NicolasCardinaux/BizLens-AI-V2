import API_URL from '../config/api';
import React, { useState, useEffect, useRef } from 'react';
import { AppLayout } from '../components/AppLayout';
import { useAuth } from '../contexts/AuthContext';
import {
  SearchIcon, PlusIcon, PencilIcon, Trash2Icon, ChevronDownIcon,
  XIcon, UsersIcon, ShieldIcon, UserCheckIcon, LaptopIcon,
  AlertTriangleIcon, EyeIcon, EyeOffIcon, CheckCircleIcon, XCircleIcon,
  ShieldCheckIcon, SmartphoneIcon, KeyIcon, ClockIcon, SquareCheckBigIcon,
  SquareIcon, ChevronRightIcon, BookOpenIcon, CheckIcon, MinusIcon,
  LockIcon, LayersIcon, SparklesIcon, DatabaseIcon, FileTextIcon,
  DollarSignIcon, FactoryIcon, ActivityIcon,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

// ─── Types ───────────────────────────────────────────────────────────────────

type Role = 'Gerente' | 'Operario' | 'Analista IT';

interface UserRow {
  id: number;
  name: string;
  email: string;
  role: Role;
  modules: string;
  active: boolean;
  is_2fa_enabled?: boolean;
  created_at?: string;
}

interface AuditLog {
  id: number;
  action: string;
  endpoint: string | null;
  method: string | null;
  status_code: number | null;
  ip_address: string | null;
  timestamp: string;
}

interface TwoFASetup {
  secret: string;
  qr_uri: string;
  qr_image_b64: string;
}

// ─── Constants ───────────────────────────────────────────────────────────────

const roleBadgeStyles: Record<string, string> = {
  Gerente: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-500/20',
  Operario: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/20',
  'Analista IT': 'bg-purple-100 text-purple-700 dark:bg-purple-500/20 dark:text-purple-400 border border-purple-200 dark:border-purple-500/20',
};

const modulesByRole: Record<Role, string> = {
  Gerente: 'Todo el sistema (Lectura/Escritura)',
  Operario: 'Solo Ingesta y Operaciones',
  'Analista IT': 'Configuración IA, Parámetros, Ingesta',
};

const ROLE_PERMISSIONS_MATRIX = [
  {
    category: 'Visualización & Dashboards',
    feature: 'Dashboard Ejecutivo y Métricas Principales',
    desc: 'Acceso al panel consolidado con KPIs de producción y ventas.',
    gerente: true,
    analista: true,
    operario: true,
  },
  {
    category: 'Visualización & Dashboards',
    feature: 'Módulo de Finanzas & Márgenes Monetarios',
    desc: 'Visualización de ingresos, costos unitarios, EBITDA y márgenes.',
    gerente: true,
    analista: false,
    operario: false,
  },
  {
    category: 'Visualización & Dashboards',
    feature: 'Módulo de Operaciones & Producción de Planta',
    desc: 'Detalle de turnos, máquinas, tiempos de ciclo y paradas.',
    gerente: true,
    analista: true,
    operario: true,
  },
  {
    category: 'Gestión de Datos',
    feature: 'Carga e Ingesta de Archivos Excel / CSV',
    desc: 'Subida de nuevas planillas de datos a la plataforma.',
    gerente: true,
    analista: true,
    operario: true,
  },
  {
    category: 'Gestión de Datos',
    feature: 'Auditoría y Aprobación de Lotes (Staging)',
    desc: 'Validación antes de la inserción definitiva en la base de datos.',
    gerente: true,
    analista: false,
    operario: false,
  },
  {
    category: 'Gestión de Datos',
    feature: 'Módulos Empresariales Dinámicos',
    desc: 'Creación de tablas y esquemas para RRHH, Logística, Almacén, etc.',
    gerente: true,
    analista: true,
    operario: false,
  },
  {
    category: 'Inteligencia & Análisis',
    feature: 'Centro de Inteligencia & Chat IA',
    desc: 'Consultas en lenguaje natural con modelos Gemini.',
    gerente: true,
    analista: true,
    operario: true,
  },
  {
    category: 'Inteligencia & Análisis',
    feature: 'Reportes Ejecutivos IA & Descarga PDF',
    desc: 'Generación de informes de gestión mensuales automatizados.',
    gerente: true,
    analista: false,
    operario: false,
  },
  {
    category: 'Inteligencia & Análisis',
    feature: 'Simulador What-If & Matriz de Reglas',
    desc: 'Modelado predictivo de escenarios y límites de merma.',
    gerente: true,
    analista: false,
    operario: false,
  },
  {
    category: 'Administración & Seguridad',
    feature: 'Gestión de Usuarios, Roles y 2FA TOTP',
    desc: 'Alta, baja, suspensión y auditoría de accesos de personal.',
    gerente: true,
    analista: false,
    operario: false,
  },
  {
    category: 'Administración & Seguridad',
    feature: 'Webhooks Salientes & Ecosistema',
    desc: 'Integración en tiempo real con Slack, Teams, Zapier y ERP.',
    gerente: true,
    analista: true,
    operario: false,
  },
  {
    category: 'Administración & Seguridad',
    feature: 'Configuración de Parámetros & Modelos IA',
    desc: 'Ajuste de claves API, tokens y umbrales de tolerancia.',
    gerente: true,
    analista: true,
    operario: false,
  },
];

const ROLE_DETAILS: Record<Role, {
  title: string;
  badge: string;
  badgeColor: string;
  summary: string;
  allowed: string[];
  restricted: string[];
}> = {
  Gerente: {
    title: 'Gerente / Administrador',
    badge: 'Acceso Total (Lectura & Escritura)',
    badgeColor: 'bg-indigo-500/10 text-indigo-400 border-indigo-500/20',
    summary: 'Máxima autoridad dentro de la organización. Tiene control completo sobre métricas financieras, aprobación de lotes, inteligencia artificial y gobierno de usuarios.',
    allowed: [
      'Visualizar balances financieros, costos monetarios y márgenes de ganancia',
      'Aprobar o rechazar lotes de datos en la etapa de Auditoría (Staging)',
      'Crear, editar y suspender usuarios, y forzar autenticación en dos pasos (2FA)',
      'Generar reportes ejecutivos con IA, usar el Simulador What-If y reglas de negocio',
      'Configurar alertas operativas y webhooks salientes hacia Slack/ERP',
    ],
    restricted: [
      'Aprovisionamiento de nuevos tenants/organizaciones (reservado a Superadmin Global)',
    ],
  },
  'Analista IT': {
    title: 'Analista IT / Ingeniero de Datos',
    badge: 'Técnico & Datos',
    badgeColor: 'bg-purple-500/10 text-purple-400 border-purple-500/20',
    summary: 'Diseñado para los equipos de sistemas y análisis. Permite administrar fuentes de datos dinámicas, esquemas de tablas no estructuradas y configuración técnica.',
    allowed: [
      'Crear y gestionar nuevos Módulos Empresariales (RRHH, Logística, Almacén, Ventas)',
      'Consultar la base de datos a través del Explorador SQL y metadata de gráficos',
      'Configurar modelos de IA (Gemini), claves de API de respaldo y parámetros',
      'Monitorear logs técnicos y configurar Webhooks hacia ERPs o Zapier',
    ],
    restricted: [
      'Aprobar lotes financieros definitivos en el ERP',
      'Crear o eliminar otros usuarios administradores',
      'Acceder a balances financieros y márgenes confidenciales',
    ],
  },
  Operario: {
    title: 'Operario de Planta',
    badge: 'Operativo (Carga & Monitoreo)',
    badgeColor: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
    summary: 'Orientado a supervisores de línea y personal de planta que registran la producción diaria, turnos de máquinas y control de paradas.',
    allowed: [
      'Subir planillas Excel y CSV de producción diaria y mermas de planta',
      'Ver el tablero operativo de planta (unidades producidas, tiempos, paradas)',
      'Consultar el chat IA para dudas operativas sobre las fórmulas de producción',
    ],
    restricted: [
      'Aprobar datos directamente a producción sin auditoría previa',
      'Ver balances financieros ni costos monetarios de la empresa',
      'Acceder a la configuración de usuarios ni parámetros del sistema',
    ],
  },
};

const roleIcons = {
  Gerente: <ShieldIcon className="w-4 h-4 text-indigo-500" />,
  Operario: <UserCheckIcon className="w-4 h-4 text-emerald-500" />,
  'Analista IT': <LaptopIcon className="w-4 h-4 text-purple-500" />,
  Todos: <UsersIcon className="w-4 h-4 text-slate-500" />,
};

function formatTs(ts: string) {
  try { return new Date(ts).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' }); }
  catch { return ts; }
}

// ─── Component ───────────────────────────────────────────────────────────────

export function GestionUsuariosPage() {
  const { apiFetch, user: currentUser } = useAuth();
  const [users, setUsers] = useState<UserRow[]>([]);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('Todos');

  // Modal CRUD
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserRow | null>(null);
  const [formData, setFormData] = useState<Partial<UserRow> & { password?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  // Toast
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [toastType, setToastType] = useState<'success' | 'error'>('success');

  // Delete Modal
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [userToDelete, setUserToDelete] = useState<UserRow | null>(null);
  const [deleteConfirmationText, setDeleteConfirmationText] = useState('');

  // ── 2FA Modal ─────────────────────────────────────────────────────────────
  const [twoFAModal, setTwoFAModal] = useState<{ userId: number; userName: string } | null>(null);
  const [twoFASetup, setTwoFASetup] = useState<TwoFASetup | null>(null);
  const [twoFACode, setTwoFACode] = useState('');
  const [twoFAStatus, setTwoFAStatus] = useState<'idle' | 'loading' | 'ready' | 'verifying' | 'success' | 'error'>('idle');
  const [twoFAError, setTwoFAError] = useState('');

  // ── Roles & Permissions Modal ─────────────────────────────────────────────
  const [showRolesModal, setShowRolesModal] = useState(false);
  const [roleModalTab, setRoleModalTab] = useState<'matrix' | 'details'>('matrix');

  // ── Audit Log Modal ────────────────────────────────────────────────────────
  const [auditModal, setAuditModal] = useState<{ userId: number; userName: string } | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [auditLoading, setAuditLoading] = useState(false);

  // ── Bulk Actions ──────────────────────────────────────────────────────────
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [bulkAction, setBulkAction] = useState<'suspend' | 'activate' | 'role' | null>(null);
  const [bulkRole, setBulkRole] = useState<Role>('Operario');
  const [bulkLoading, setBulkLoading] = useState(false);

  // Dropdowns
  const [isFilterDropdownOpen, setIsFilterDropdownOpen] = useState(false);
  const [isModalDropdownOpen, setIsModalDropdownOpen] = useState(false);
  const filterDropdownRef = useRef<HTMLDivElement>(null);
  const modalDropdownRef = useRef<HTMLDivElement>(null);

  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToastMessage(message);
    setToastType(type);
    setTimeout(() => setToastMessage(null), 3500);
  };

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (filterDropdownRef.current && !filterDropdownRef.current.contains(event.target as Node))
        setIsFilterDropdownOpen(false);
      if (modalDropdownRef.current && !modalDropdownRef.current.contains(event.target as Node))
        setIsModalDropdownOpen(false);
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // ── Fetch Users ───────────────────────────────────────────────────────────
  const fetchUsers = async () => {
    try {
      const params = new URLSearchParams();
      if (search) params.append('q', search);
      if (roleFilter !== 'Todos') params.append('role', roleFilter.toLowerCase());
      const res = await apiFetch(`${API_URL}/api/users?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setUsers(data.map((u: any) => {
          const rawRole = (u.role || '').toLowerCase();
          const normalizedRole: Role = (rawRole === 'gerente' || rawRole === 'admin' || rawRole.includes('superadmin'))
            ? 'Gerente'
            : (rawRole === 'analista_it' || rawRole === 'analista')
            ? 'Analista IT'
            : 'Operario';
          return {
            id: u.id,
            name: u.nombre,
            email: u.email,
            role: normalizedRole,
            modules: modulesByRole[normalizedRole],
            active: u.is_active === 1,
            is_2fa_enabled: u.is_2fa_enabled ?? false,
            created_at: u.created_at,
          };
        }));
      }
    } catch (e) { console.error('Error fetching users:', e); }
  };

  useEffect(() => { fetchUsers(); }, [search, roleFilter]);

  const filteredUsers = users.filter(u => {
    const matchesSearch = u.name.toLowerCase().includes(search.toLowerCase()) || u.email.toLowerCase().includes(search.toLowerCase());
    const matchesRole = roleFilter === 'Todos' || u.role === roleFilter;
    return matchesSearch && matchesRole;
  });

  // ── Toggle Active ─────────────────────────────────────────────────────────
  const toggleActive = async (id: number) => {
    if (currentUser?.id === id) { showToast('Por seguridad, no podés suspender tu propia cuenta.', 'error'); return; }
    const user = users.find(u => u.id === id);
    if (!user) return;
    const endpoint = user.active ? `/api/users/${id}/suspend` : `/api/users/${id}/restore`;
    const res = await apiFetch(`${API_URL}${endpoint}`, { method: 'PUT' });
    if (res.ok) { fetchUsers(); showToast(`Usuario ${user.active ? 'suspendido' : 'activado'}.`); }
    else showToast('Error al cambiar el estado.', 'error');
  };

  // ── Delete ────────────────────────────────────────────────────────────────
  const handleDeleteClick = (user: UserRow) => {
    if (currentUser?.id === user.id) { showToast('No podés eliminar tu propia cuenta.', 'error'); return; }
    setUserToDelete(user);
    setDeleteConfirmationText('');
    setDeleteModalOpen(true);
  };

  const confirmDelete = async () => {
    if (!userToDelete) return;
    try {
      const res = await apiFetch(`${API_URL}/api/users/${userToDelete.id}`, { method: 'DELETE' });
      if (res.ok) {
        fetchUsers();
        showToast('Usuario eliminado correctamente.');
        setDeleteModalOpen(false);
        setUserToDelete(null);
      } else {
        const err = await res.json();
        showToast(`Error al eliminar: ${err.detail}`, 'error');
      }
    } catch { showToast('Error de conexión al eliminar usuario.', 'error'); }
  };

  // ── Modal CRUD ────────────────────────────────────────────────────────────
  const openModal = (user?: UserRow) => {
    if (user) {
      setEditingUser(user);
      setFormData({ name: user.name, email: user.email, role: user.role, active: user.active });
    } else {
      setEditingUser(null);
      setFormData({ name: '', email: '', role: 'Operario', active: true });
    }
    setError(null);
    setShowPassword(false);
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setEditingUser(null);
    setFormData({});
    setError(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault(); setError(null);
    if (!formData.name || !formData.email || !formData.role) return;
    try {
      if (editingUser) {
        const body: any = { nombre: formData.name, email: formData.email, role: formData.role.toLowerCase().replace(' ', '_'), is_active: formData.active ? 1 : 0 };
        if (formData.password) body.password = formData.password;
        const res = await apiFetch(`${API_URL}/api/users/${editingUser.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        if (res.ok) { fetchUsers(); showToast('Usuario actualizado.'); closeModal(); }
        else showToast('Error al actualizar.', 'error');
      } else {
        if (!formData.password || formData.password.length < 6) { setError('La contraseña debe tener al menos 6 caracteres.'); return; }
        const res = await apiFetch(`${API_URL}/api/users`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nombre: formData.name, email: formData.email, password: formData.password, role: formData.role.toLowerCase().replace(' ', '_') }) });
        if (res.ok) { fetchUsers(); showToast('Usuario creado.'); closeModal(); }
        else { const err = await res.json(); setError(`Error: ${err.detail}`); }
      }
    } catch { setError('Error de conexión.'); }
  };

  // ── 2FA ───────────────────────────────────────────────────────────────────
  const open2FAModal = (user: UserRow) => {
    setTwoFAModal({ userId: user.id, userName: user.name });
    setTwoFASetup(null); setTwoFACode(''); setTwoFAStatus('idle'); setTwoFAError('');
  };

  const start2FASetup = async () => {
    setTwoFAStatus('loading');
    try {
      const res = await apiFetch(`${API_URL}/api/auth/2fa/setup`, { method: 'POST' });
      if (res.ok) { const data = await res.json(); setTwoFASetup(data); setTwoFAStatus('ready'); }
      else { setTwoFAError('Error al generar el QR.'); setTwoFAStatus('error'); }
    } catch { setTwoFAError('Error de conexión.'); setTwoFAStatus('error'); }
  };

  const verify2FA = async () => {
    if (!twoFASetup || twoFACode.length < 6) return;
    setTwoFAStatus('verifying');
    try {
      const res = await apiFetch(`${API_URL}/api/auth/2fa/verify`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ secret: twoFASetup.secret, code: twoFACode }) });
      if (res.ok) { setTwoFAStatus('success'); fetchUsers(); }
      else { setTwoFAError('Código incorrecto. Intentá de nuevo.'); setTwoFAStatus('ready'); }
    } catch { setTwoFAError('Error de conexión.'); setTwoFAStatus('ready'); }
  };

  const disable2FA = async (userId: number) => {
    const res = await apiFetch(`${API_URL}/api/auth/2fa/disable`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: '000000' }) });
    if (res.ok) { fetchUsers(); showToast('2FA desactivado.'); }
    else showToast('Error al desactivar 2FA.', 'error');
  };

  // ── Audit Log ─────────────────────────────────────────────────────────────
  const openAuditModal = async (user: UserRow) => {
    setAuditModal({ userId: user.id, userName: user.name });
    setAuditLoading(true); setAuditLogs([]);
    try {
      const res = await apiFetch(`${API_URL}/api/users/${user.id}/audit`);
      if (res.ok) { const data = await res.json(); setAuditLogs(data.logs ?? data ?? []); }
    } catch { /* silent */ }
    setAuditLoading(false);
  };

  // ── Bulk Actions ──────────────────────────────────────────────────────────
  const toggleSelect = (id: number) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === filteredUsers.length) setSelectedIds(new Set());
    else setSelectedIds(new Set(filteredUsers.map(u => u.id)));
  };

  const executeBulkAction = async () => {
    if (selectedIds.size === 0 || !bulkAction) return;
    setBulkLoading(true);
    const ids = Array.from(selectedIds);
    try {
      const res = await apiFetch(`${API_URL}/api/users/bulk-action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: bulkAction, user_ids: ids, role: bulkAction === 'role' ? bulkRole.toLowerCase().replace(' ', '_') : undefined }),
      });
      if (res.ok) {
        fetchUsers(); setSelectedIds(new Set()); setBulkAction(null);
        showToast(`Acción aplicada a ${ids.length} usuario${ids.length !== 1 ? 's' : ''}.`);
      } else showToast('Error en la acción masiva.', 'error');
    } catch { showToast('Error de conexión.', 'error'); }
    setBulkLoading(false);
  };

  // ─── Render ───────────────────────────────────────────────────────────────

  return (
    <AppLayout breadcrumb="Administración / Gestión de Usuarios" showChat={false}>
      <div className="flex flex-col gap-6 max-w-7xl mx-auto pb-12">

        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-6">
          <div>
            <h1 className="text-2xl font-bold text-textMain flex items-center gap-3">
              <div className="w-10 h-10 bg-primary/10 rounded-xl flex items-center justify-center">
                <UsersIcon className="w-5 h-5 text-primary" />
              </div>
              Directorio y Control de Accesos
            </h1>
            <p className="text-sm text-textMuted mt-2">
              RBAC granular, 2FA TOTP y auditoría completa de accesos por usuario.
            </p>
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            <button
              onClick={() => setShowRolesModal(true)}
              className="flex items-center justify-center gap-2 px-4 py-2.5 bg-white dark:bg-surface border border-slate-200 dark:border-slate-700 text-textMain rounded-xl text-sm font-bold hover:bg-slate-50 dark:hover:bg-slate-800 transition-all shadow-sm shrink-0"
            >
              <ShieldCheckIcon className="w-4 h-4 text-indigo-500" />
              <span>Matriz de Roles y Permisos</span>
            </button>
            <button
              onClick={() => openModal()}
              className="flex items-center justify-center gap-2 px-5 py-2.5 bg-primary text-white rounded-xl text-sm font-bold hover:bg-primary-hover transition-all shadow-md shadow-primary/20 shrink-0"
            >
              <PlusIcon className="w-4 h-4" />
              <span>Nuevo Usuario</span>
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-col sm:flex-row gap-4 bg-white dark:bg-surface p-4 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm z-20">
          <div className="relative flex-1 max-w-md">
            <SearchIcon className="w-5 h-5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Buscar por nombre o correo..."
              className="w-full pl-10 pr-4 py-2.5 bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 rounded-lg text-sm focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary text-textMain placeholder:text-slate-400 transition-all"
            />
          </div>

          <div className="relative w-full sm:w-64" ref={filterDropdownRef}>
            <button
              onClick={() => setIsFilterDropdownOpen(!isFilterDropdownOpen)}
              className="w-full flex items-center justify-between bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 rounded-lg px-4 py-2.5 text-sm font-medium text-textMain focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-all"
            >
              <div className="flex items-center gap-2">
                {roleIcons[roleFilter as keyof typeof roleIcons]}
                <span>{roleFilter === 'Todos' ? 'Todos los roles' : roleFilter}</span>
              </div>
              <ChevronDownIcon className={`w-4 h-4 text-slate-400 transition-transform ${isFilterDropdownOpen ? 'rotate-180' : ''}`} />
            </button>
            <AnimatePresence>
              {isFilterDropdownOpen && (
                <motion.div
                  initial={{ opacity: 0, y: -5 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -5 }} transition={{ duration: 0.15 }}
                  className="absolute top-full left-0 right-0 mt-2 bg-white dark:bg-surface border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl overflow-hidden z-50"
                >
                  <div className="p-1">
                    {['Todos', 'Gerente', 'Operario', 'Analista IT'].map(role => (
                      <button
                        key={role}
                        onClick={() => { setRoleFilter(role); setIsFilterDropdownOpen(false); }}
                        className={`w-full flex items-center gap-2 px-3 py-2.5 text-sm rounded-lg transition-colors ${roleFilter === role ? 'bg-primary/10 text-primary font-bold' : 'text-textMain hover:bg-slate-50 dark:hover:bg-slate-800'}`}
                      >
                        {roleIcons[role as keyof typeof roleIcons]}
                        {role === 'Todos' ? 'Todos los roles' : role}
                      </button>
                    ))}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* Bulk Actions Bar */}
        <AnimatePresence>
          {selectedIds.size > 0 && (
            <motion.div
              initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}
              className="bg-primary/10 border border-primary/30 rounded-xl px-5 py-3 flex flex-wrap items-center gap-4"
            >
              <span className="text-sm font-bold text-primary">
                {selectedIds.size} usuario{selectedIds.size !== 1 ? 's' : ''} seleccionado{selectedIds.size !== 1 ? 's' : ''}
              </span>
              <div className="flex items-center gap-3 flex-wrap">
                <button
                  onClick={() => { setBulkAction('suspend'); executeBulkAction(); }}
                  disabled={bulkLoading}
                  className="px-4 py-1.5 bg-amber-500/10 border border-amber-500/30 text-amber-600 dark:text-amber-400 rounded-lg text-sm font-semibold hover:bg-amber-500/20 transition-colors disabled:opacity-50"
                >
                  ⏸ Suspender
                </button>
                <button
                  onClick={() => { setBulkAction('activate'); executeBulkAction(); }}
                  disabled={bulkLoading}
                  className="px-4 py-1.5 bg-emerald-500/10 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 rounded-lg text-sm font-semibold hover:bg-emerald-500/20 transition-colors disabled:opacity-50"
                >
                  ▶ Activar
                </button>
                <div className="flex items-center gap-2">
                  <select
                    value={bulkRole}
                    onChange={e => setBulkRole(e.target.value as Role)}
                    className="px-3 py-1.5 bg-white dark:bg-surface border border-slate-200 dark:border-slate-700 rounded-lg text-sm text-textMain focus:outline-none focus:border-primary"
                  >
                    <option value="Gerente">Gerente</option>
                    <option value="Operario">Operario</option>
                    <option value="Analista IT">Analista IT</option>
                  </select>
                  <button
                    onClick={() => { setBulkAction('role'); executeBulkAction(); }}
                    disabled={bulkLoading}
                    className="px-4 py-1.5 bg-indigo-500/10 border border-indigo-500/30 text-indigo-600 dark:text-indigo-400 rounded-lg text-sm font-semibold hover:bg-indigo-500/20 transition-colors disabled:opacity-50"
                  >
                    🔖 Cambiar Rol
                  </button>
                </div>
                <button
                  onClick={() => setSelectedIds(new Set())}
                  className="px-3 py-1.5 text-slate-500 hover:text-textMain text-sm transition-colors"
                >
                  ✕ Cancelar
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Table */}
        <div className="bg-white dark:bg-surface border border-slate-200 dark:border-slate-800 rounded-xl shadow-sm overflow-hidden z-10">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50/50 dark:bg-slate-800/20 border-b border-slate-200 dark:border-slate-800 sticky top-0 z-10">
                <tr>
                  <th className="px-4 py-4 w-10">
                    <button onClick={toggleSelectAll} className="text-slate-400 hover:text-primary transition-colors">
                      {selectedIds.size === filteredUsers.length && filteredUsers.length > 0
                        ? <SquareCheckBigIcon className="w-4 h-4 text-primary" />
                        : <SquareIcon className="w-4 h-4" />
                      }
                    </button>
                  </th>
                  <th className="px-4 py-4 font-bold text-textMuted text-xs uppercase tracking-wider">Usuario</th>
                  <th className="px-4 py-4 font-bold text-textMuted text-xs uppercase tracking-wider">Correo</th>
                  <th className="px-4 py-4 font-bold text-textMuted text-xs uppercase tracking-wider">Rol</th>
                  <th className="px-4 py-4 font-bold text-textMuted text-xs uppercase tracking-wider text-center">2FA</th>
                  <th className="px-4 py-4 font-bold text-textMuted text-xs uppercase tracking-wider text-center">Estado</th>
                  <th className="px-4 py-4 font-bold text-textMuted text-xs uppercase tracking-wider text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/50">
                {filteredUsers.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-6 py-12 text-center text-textMuted">
                      <UsersIcon className="w-12 h-12 mx-auto mb-3 opacity-20" />
                      <p className="text-sm font-medium">No se encontraron usuarios.</p>
                    </td>
                  </tr>
                ) : filteredUsers.map(user => (
                  <tr key={user.id} className={`hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors group ${selectedIds.has(user.id) ? 'bg-primary/5 dark:bg-primary/10' : ''}`}>
                    {/* Checkbox */}
                    <td className="px-4 py-4">
                      <button onClick={() => toggleSelect(user.id)} className="text-slate-400 hover:text-primary transition-colors">
                        {selectedIds.has(user.id)
                          ? <SquareCheckBigIcon className="w-4 h-4 text-primary" />
                          : <SquareIcon className="w-4 h-4" />
                        }
                      </button>
                    </td>
                    {/* Name */}
                    <td className="px-4 py-4">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-full bg-gradient-to-br from-primary to-indigo-600 flex items-center justify-center text-white font-bold text-xs shrink-0 shadow-sm">
                          {user.name.split(' ').slice(0, 2).map(n => n[0]).join('').toUpperCase()}
                        </div>
                        <span className="font-bold text-textMain whitespace-nowrap">{user.name}</span>
                      </div>
                    </td>
                    {/* Email */}
                    <td className="px-4 py-4 text-textMuted text-xs font-mono">{user.email}</td>
                    {/* Role */}
                    <td className="px-4 py-4">
                      <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider shadow-sm whitespace-nowrap ${roleBadgeStyles[user.role]}`}>
                        {roleIcons[user.role]}{user.role}
                      </span>
                    </td>
                    {/* 2FA Badge */}
                    <td className="px-4 py-4 text-center">
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold ${user.is_2fa_enabled ? 'bg-emerald-500/15 text-emerald-500' : 'bg-slate-500/10 text-slate-500'}`}>
                        {user.is_2fa_enabled ? <ShieldCheckIcon className="w-3 h-3" /> : <SmartphoneIcon className="w-3 h-3" />}
                        {user.is_2fa_enabled ? 'ON' : 'OFF'}
                      </span>
                    </td>
                    {/* Status Toggle */}
                    <td className="px-4 py-4 text-center">
                      <div className="flex flex-col items-center gap-1" title={currentUser?.id === user.id ? 'No podés suspender tu propia cuenta' : 'Cambiar estado'}>
                        <button
                          onClick={() => toggleActive(user.id)}
                          disabled={currentUser?.id === user.id}
                          className={`relative inline-flex h-5 w-10 items-center rounded-full transition-colors focus:outline-none ${user.active ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'} ${currentUser?.id === user.id ? 'opacity-50 cursor-not-allowed' : ''}`}
                        >
                          <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${user.active ? 'translate-x-5' : 'translate-x-1'}`} />
                        </button>
                        <span className={`text-[9px] font-bold uppercase ${user.active ? 'text-emerald-500' : 'text-slate-400'}`}>
                          {user.active ? 'Activo' : 'Suspendido'}
                        </span>
                      </div>
                    </td>
                    {/* Actions */}
                    <td className="px-4 py-4 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <button onClick={() => open2FAModal(user)} className="p-1.5 text-textMuted hover:text-emerald-500 hover:bg-emerald-500/10 rounded-lg transition-colors" title="Configurar 2FA">
                          <ShieldCheckIcon className="w-4 h-4" />
                        </button>
                        <button onClick={() => openAuditModal(user)} className="p-1.5 text-textMuted hover:text-indigo-500 hover:bg-indigo-500/10 rounded-lg transition-colors" title="Historial de accesos">
                          <ClockIcon className="w-4 h-4" />
                        </button>
                        <button onClick={() => openModal(user)} className="p-1.5 text-textMuted hover:text-primary hover:bg-primary/10 rounded-lg transition-colors" title="Editar">
                          <PencilIcon className="w-4 h-4" />
                        </button>
                        <div title={currentUser?.id === user.id ? 'No podés eliminar tu propia cuenta' : 'Eliminar'}>
                          <button
                            onClick={() => handleDeleteClick(user)}
                            disabled={currentUser?.id === user.id}
                            className={`p-1.5 rounded-lg transition-colors ${currentUser?.id === user.id ? 'text-slate-300 dark:text-slate-700 cursor-not-allowed' : 'text-textMuted hover:text-red-500 hover:bg-red-500/10'}`}
                          >
                            <Trash2Icon className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* ── Modal CRUD ── */}
      <AnimatePresence>
        {isModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={closeModal} />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="relative w-full max-w-md bg-white dark:bg-surface rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden"
            >
              <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex justify-between items-center bg-slate-50 dark:bg-slate-800/30">
                <h2 className="text-lg font-bold text-textMain flex items-center gap-2">
                  {editingUser ? <PencilIcon className="w-5 h-5 text-primary" /> : <PlusIcon className="w-5 h-5 text-primary" />}
                  {editingUser ? 'Editar Usuario' : 'Nuevo Usuario'}
                </h2>
                <button onClick={closeModal} className="text-slate-400 hover:text-textMain transition-colors"><XIcon className="w-5 h-5" /></button>
              </div>
              <form onSubmit={handleSave} className="flex flex-col" autoComplete="off">
                <input type="email" name="fake-email" style={{ display: 'none' }} aria-hidden="true" />
                <input type="password" name="fake-password" style={{ display: 'none' }} aria-hidden="true" />
                <div className="p-6 space-y-4">
                  {error && (
                    <div className="bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/20 text-red-600 px-4 py-3 rounded-xl text-sm flex items-start gap-2">
                      <AlertTriangleIcon className="w-5 h-5 shrink-0 mt-0.5" /><span>{error}</span>
                    </div>
                  )}
                  <div className="space-y-1.5">
                    <label className="text-sm font-bold text-textMain">Nombre Completo</label>
                    <input type="text" required autoComplete="off" value={formData.name || ''} onChange={e => setFormData({ ...formData, name: e.target.value })} placeholder="Ej: Juan Pérez" className="w-full px-4 py-2.5 bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 rounded-lg text-sm focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary text-textMain placeholder:text-slate-400" />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-sm font-bold text-textMain">Correo Electrónico</label>
                    <input type="email" required autoComplete="off" value={formData.email || ''} onChange={e => setFormData({ ...formData, email: e.target.value })} placeholder="correo@empresa.com" className="w-full px-4 py-2.5 bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 rounded-lg text-sm focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary text-textMain placeholder:text-slate-400" />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-sm font-bold text-textMain">{editingUser ? 'Nueva Contraseña (Opcional)' : 'Contraseña'}</label>
                    <div className="relative">
                      <input type={showPassword ? 'text' : 'password'} required={!editingUser} minLength={6} autoComplete="new-password" value={formData.password || ''} onChange={e => setFormData({ ...formData, password: e.target.value })} placeholder={editingUser ? 'Dejar vacío para mantener la actual...' : 'Mínimo 6 caracteres...'} className="w-full px-4 py-2.5 pr-10 bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 rounded-lg text-sm focus:outline-none focus:border-primary text-textMain placeholder:text-slate-400" />
                      <button type="button" onClick={() => setShowPassword(!showPassword)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-textMain">
                        {showPassword ? <EyeIcon className="w-4 h-4" /> : <EyeOffIcon className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                  <div className="space-y-1.5" ref={modalDropdownRef}>
                    <label className="text-sm font-bold text-textMain">Rol de Sistema</label>
                    <div className="relative">
                      <button type="button" onClick={() => setIsModalDropdownOpen(!isModalDropdownOpen)} className="w-full flex items-center justify-between px-4 py-2.5 bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 rounded-lg text-sm focus:outline-none focus:border-primary text-textMain transition-all">
                        <div className="flex items-center gap-2 font-medium">
                          {formData.role ? roleIcons[formData.role as keyof typeof roleIcons] : <UsersIcon className="w-4 h-4 text-slate-400" />}
                          <span>{formData.role || 'Seleccionar Rol'}</span>
                        </div>
                        <ChevronDownIcon className={`w-4 h-4 text-slate-400 transition-transform ${isModalDropdownOpen ? 'rotate-180' : ''}`} />
                      </button>
                      <AnimatePresence>
                        {isModalDropdownOpen && (
                          <motion.div initial={{ opacity: 0, y: -5 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -5 }} transition={{ duration: 0.15 }} className="absolute bottom-full mb-2 left-0 right-0 bg-white dark:bg-surface border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl overflow-hidden z-[60]">
                            <div className="p-1">
                              {(['Gerente', 'Operario', 'Analista IT'] as Role[]).map(role => (
                                <button type="button" key={role} onClick={() => { setFormData({ ...formData, role }); setIsModalDropdownOpen(false); }} className={`w-full flex flex-col items-start px-4 py-3 rounded-lg transition-colors ${formData.role === role ? 'bg-primary/5 border border-primary/20' : 'hover:bg-slate-50 dark:hover:bg-slate-800 border border-transparent'}`}>
                                  <div className="flex items-center gap-2 mb-0.5">{roleIcons[role]}<span className={`text-sm font-bold ${formData.role === role ? 'text-primary' : 'text-textMain'}`}>{role}</span></div>
                                  <span className="text-[10px] text-textMuted">{modulesByRole[role]}</span>
                                </button>
                              ))}
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                    {formData.role && ROLE_DETAILS[formData.role] && (
                      <div className="p-3 bg-slate-50 dark:bg-[#0B1120] rounded-xl border border-slate-200 dark:border-slate-800 text-xs space-y-1.5 mt-2">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-textMain flex items-center gap-1.5">
                            {roleIcons[formData.role]}
                            <span>{ROLE_DETAILS[formData.role].title}</span>
                          </span>
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${ROLE_DETAILS[formData.role].badgeColor}`}>
                            {ROLE_DETAILS[formData.role].badge}
                          </span>
                        </div>
                        <p className="text-textMuted text-[11px] leading-relaxed">
                          {ROLE_DETAILS[formData.role].summary}
                        </p>
                      </div>
                    )}
                  </div>
                  <div className="pt-2 flex items-center justify-between border-t border-slate-200 dark:border-slate-800">
                    <span className="text-sm font-bold text-textMain">Estado de Acceso</span>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <span className="text-xs font-bold text-slate-500 uppercase">{formData.active ? 'Activo' : 'Suspendido'}</span>
                      <button type="button" onClick={() => setFormData({ ...formData, active: !formData.active })} className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${formData.active ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'}`}>
                        <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${formData.active ? 'translate-x-6' : 'translate-x-1'}`} />
                      </button>
                    </label>
                  </div>
                  <div className="flex justify-end gap-3 pt-2">
                    <button type="button" onClick={closeModal} className="px-5 py-2.5 rounded-xl text-sm font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors">Cancelar</button>
                    <button type="submit" className="px-5 py-2.5 bg-primary text-white rounded-xl text-sm font-bold hover:bg-primary-hover transition-colors shadow-md">{editingUser ? 'Guardar Cambios' : 'Crear Usuario'}</button>
                  </div>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ── Delete Modal ── */}
      <AnimatePresence>
        {deleteModalOpen && userToDelete && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setDeleteModalOpen(false)} />
            <motion.div initial={{ opacity: 0, scale: 0.95, y: 20 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95, y: 20 }} className="relative bg-white dark:bg-surface border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
              <div className="flex items-center justify-between p-6 border-b border-slate-100 dark:border-slate-800/50 bg-slate-50/50 dark:bg-[#0B1120]/50">
                <h2 className="text-xl font-bold text-red-500 flex items-center gap-2"><AlertTriangleIcon className="w-5 h-5" />Confirmar Eliminación</h2>
                <button onClick={() => setDeleteModalOpen(false)} className="p-2 text-slate-400 hover:text-textMain hover:bg-slate-200 dark:hover:bg-slate-800 rounded-lg transition-colors"><XIcon className="w-5 h-5" /></button>
              </div>
              <div className="p-6 space-y-4">
                <p className="text-sm text-textMuted">Estás a punto de eliminar a <span className="font-bold text-textMain">{userToDelete.name}</span>. Esta acción no se puede deshacer.</p>
                <div className="space-y-1.5">
                  <label className="text-sm font-bold text-textMain">Escribí el correo del usuario para confirmar (<span className="text-primary">{userToDelete.email}</span>):</label>
                  <input type="text" value={deleteConfirmationText} onChange={e => setDeleteConfirmationText(e.target.value)} placeholder={userToDelete.email} className="w-full px-4 py-2.5 bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 rounded-lg text-sm focus:outline-none focus:border-red-500 focus:ring-1 focus:ring-red-500 text-textMain" />
                </div>
              </div>
              <div className="flex items-center justify-end gap-3 p-6 border-t border-slate-100 dark:border-slate-800/50 bg-slate-50/50 dark:bg-[#0B1120]/50">
                <button onClick={() => setDeleteModalOpen(false)} className="px-5 py-2.5 text-sm font-bold text-textMuted hover:text-textMain hover:bg-slate-200 dark:hover:bg-slate-800 rounded-xl transition-colors">Cancelar</button>
                <button onClick={confirmDelete} disabled={deleteConfirmationText !== userToDelete.email && deleteConfirmationText !== userToDelete.name} className="px-5 py-2.5 text-sm font-bold text-white bg-red-500 hover:bg-red-600 rounded-xl transition-all shadow-md disabled:opacity-50 disabled:cursor-not-allowed">Eliminar Usuario</button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ── 2FA Modal ── */}
      <AnimatePresence>
        {twoFAModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setTwoFAModal(null)} />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="relative w-full max-w-md bg-white dark:bg-surface rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden"
            >
              <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex justify-between items-center bg-emerald-50 dark:bg-emerald-900/20">
                <h2 className="text-lg font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-2">
                  <ShieldCheckIcon className="w-5 h-5" />
                  Autenticación de Dos Factores
                </h2>
                <button onClick={() => setTwoFAModal(null)} className="text-slate-400 hover:text-textMain transition-colors"><XIcon className="w-5 h-5" /></button>
              </div>
              <div className="p-6 space-y-5">
                <p className="text-sm text-textMuted">
                  Configurar 2FA TOTP para <span className="font-bold text-textMain">{twoFAModal.userName}</span>. Necesitás Google Authenticator o Authy.
                </p>

                {twoFAStatus === 'idle' && (
                  <button onClick={start2FASetup} className="w-full py-3 bg-emerald-500 hover:bg-emerald-600 text-white rounded-xl text-sm font-bold transition-colors flex items-center justify-center gap-2">
                    <SmartphoneIcon className="w-4 h-4" />
                    Generar QR de configuración
                  </button>
                )}

                {twoFAStatus === 'loading' && (
                  <div className="flex items-center justify-center py-8 text-textMuted text-sm">
                    <span className="animate-spin mr-2">⟳</span> Generando QR…
                  </div>
                )}

                {(twoFAStatus === 'ready' || twoFAStatus === 'verifying') && twoFASetup && (
                  <div className="space-y-4">
                    <div className="flex justify-center">
                      <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-sm">
                        <img src={`data:image/png;base64,${twoFASetup.qr_image_b64}`} alt="QR 2FA" className="w-48 h-48" />
                      </div>
                    </div>
                    <div className="bg-slate-50 dark:bg-slate-800/50 rounded-xl p-3 border border-slate-200 dark:border-slate-700">
                      <p className="text-[11px] text-textMuted mb-1">Clave manual (si el QR no funciona):</p>
                      <code className="text-xs font-mono text-textMain break-all">{twoFASetup.secret}</code>
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-sm font-bold text-textMain">Ingresá el código de 6 dígitos de tu app:</label>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        value={twoFACode}
                        onChange={e => setTwoFACode(e.target.value.replace(/\D/g, ''))}
                        placeholder="000000"
                        className="w-full px-4 py-3 bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 rounded-xl text-center text-2xl font-mono tracking-widest focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 text-textMain"
                      />
                    </div>
                    {twoFAError && <p className="text-xs text-red-500 font-medium">{twoFAError}</p>}
                    <button
                      onClick={verify2FA}
                      disabled={twoFACode.length < 6 || twoFAStatus === 'verifying'}
                      className="w-full py-2.5 bg-emerald-500 hover:bg-emerald-600 text-white rounded-xl text-sm font-bold transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                    >
                      {twoFAStatus === 'verifying' ? <span className="animate-spin">⟳</span> : <KeyIcon className="w-4 h-4" />}
                      {twoFAStatus === 'verifying' ? 'Verificando…' : 'Verificar y Activar 2FA'}
                    </button>
                  </div>
                )}

                {twoFAStatus === 'success' && (
                  <div className="flex flex-col items-center gap-3 py-4">
                    <CheckCircleIcon className="w-14 h-14 text-emerald-500" />
                    <p className="text-base font-bold text-emerald-600 dark:text-emerald-400">¡2FA activado correctamente!</p>
                    <p className="text-xs text-textMuted text-center">El usuario deberá ingresar el código TOTP en cada inicio de sesión.</p>
                    <button onClick={() => setTwoFAModal(null)} className="px-6 py-2 bg-emerald-500 hover:bg-emerald-600 text-white rounded-xl text-sm font-bold transition-colors">Cerrar</button>
                  </div>
                )}

                {twoFAStatus === 'error' && (
                  <div className="flex flex-col items-center gap-3 py-4">
                    <XCircleIcon className="w-12 h-12 text-red-500" />
                    <p className="text-sm font-bold text-red-500">{twoFAError || 'Error al configurar 2FA.'}</p>
                    <button onClick={() => setTwoFAStatus('idle')} className="px-6 py-2 border border-slate-300 dark:border-slate-700 rounded-xl text-sm font-bold text-textMain hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors">Reintentar</button>
                  </div>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ── Audit Log Modal ── */}
      <AnimatePresence>
        {auditModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setAuditModal(null)} />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="relative w-full max-w-2xl bg-white dark:bg-surface rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden"
            >
              <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex justify-between items-center bg-indigo-50 dark:bg-indigo-900/20">
                <h2 className="text-lg font-bold text-indigo-700 dark:text-indigo-400 flex items-center gap-2">
                  <ClockIcon className="w-5 h-5" />
                  Historial de Accesos — {auditModal.userName}
                </h2>
                <button onClick={() => setAuditModal(null)} className="text-slate-400 hover:text-textMain transition-colors"><XIcon className="w-5 h-5" /></button>
              </div>
              <div className="p-6 max-h-[60vh] overflow-y-auto">
                {auditLoading ? (
                  <div className="flex items-center justify-center py-12 text-textMuted text-sm">
                    <span className="animate-spin mr-2">⟳</span> Cargando historial…
                  </div>
                ) : auditLogs.length === 0 ? (
                  <div className="text-center py-12 text-textMuted">
                    <ClockIcon className="w-10 h-10 mx-auto mb-3 opacity-30" />
                    <p className="text-sm">No hay registros de acceso para este usuario.</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {auditLogs.map((log, i) => (
                      <div key={log.id ?? i} className="flex items-start gap-3 p-3 bg-slate-50 dark:bg-slate-800/50 rounded-xl border border-slate-100 dark:border-slate-700/50">
                        <div className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${log.status_code && log.status_code >= 400 ? 'bg-red-500' : 'bg-emerald-500'}`} />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-semibold text-textMain">{log.action}</span>
                            {log.method && (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 bg-indigo-500/10 text-indigo-500 rounded">{log.method}</span>
                            )}
                            {log.status_code && (
                              <span className={`text-[10px] font-mono font-bold ${log.status_code >= 400 ? 'text-red-500' : 'text-emerald-500'}`}>{log.status_code}</span>
                            )}
                          </div>
                          <div className="flex items-center gap-3 mt-0.5 text-[11px] text-textMuted">
                            {log.endpoint && <span className="font-mono truncate max-w-[200px]">{log.endpoint}</span>}
                            {log.ip_address && <span>IP: {log.ip_address}</span>}
                            <span>{formatTs(log.timestamp)}</span>
                          </div>
                        </div>
                        <ChevronRightIcon className="w-4 h-4 text-slate-300 dark:text-slate-600 shrink-0 mt-1" />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
      {/* ── Matriz de Roles & Permisos Modal ── */}
      <AnimatePresence>
        {showRolesModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-black/70 backdrop-blur-sm"
              onClick={() => setShowRolesModal(false)}
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="relative w-full max-w-4xl bg-white dark:bg-surface rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden max-h-[90vh] flex flex-col z-10"
            >
              {/* Header */}
              <div className="p-6 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-4 bg-slate-50/70 dark:bg-[#0B1120]/70">
                <div className="flex items-center gap-3.5">
                  <div className="w-12 h-12 rounded-2xl bg-indigo-500/10 text-indigo-500 flex items-center justify-center shrink-0">
                    <ShieldCheckIcon className="w-6 h-6" />
                  </div>
                  <div>
                    <h2 className="text-xl font-black text-textMain tracking-tight flex items-center gap-2">
                      <span>Matriz de Roles y Permisos (RBAC)</span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-400 border border-indigo-500/20 uppercase tracking-wider">
                        Seguridad
                      </span>
                    </h2>
                    <p className="text-xs text-textMuted mt-0.5">
                      Alcance, módulos permitidos y niveles de acceso definidos por el sistema.
                    </p>
                  </div>
                </div>

                <button
                  onClick={() => setShowRolesModal(false)}
                  className="p-2 text-slate-400 hover:text-textMain hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors"
                >
                  <XIcon className="w-5 h-5" />
                </button>
              </div>

              {/* Tabs Switcher */}
              <div className="px-6 pt-4 pb-2 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
                <button
                  onClick={() => setRoleModalTab('matrix')}
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 ${
                    roleModalTab === 'matrix'
                      ? 'bg-primary text-white shadow-md shadow-primary/25'
                      : 'text-textMuted hover:text-textMain hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <BookOpenIcon className="w-3.5 h-3.5" />
                  <span>Matriz Comparativa</span>
                </button>
                <button
                  onClick={() => setRoleModalTab('details')}
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 ${
                    roleModalTab === 'details'
                      ? 'bg-primary text-white shadow-md shadow-primary/25'
                      : 'text-textMuted hover:text-textMain hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <ShieldIcon className="w-3.5 h-3.5" />
                  <span>Detalle por Rol</span>
                </button>
              </div>

              {/* Modal Body */}
              <div className="p-6 overflow-y-auto space-y-6 flex-1">
                {roleModalTab === 'matrix' ? (
                  <div className="border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="bg-slate-50 dark:bg-[#0B1120] border-b border-slate-200 dark:border-slate-800 text-textMuted font-bold uppercase tracking-wider text-[11px]">
                          <th className="py-3.5 px-4">Módulo / Capacidad</th>
                          <th className="py-3.5 px-4 text-center w-28">
                            <span className="inline-flex items-center gap-1 text-indigo-500 font-black">
                              <ShieldIcon className="w-3.5 h-3.5" /> Gerente
                            </span>
                          </th>
                          <th className="py-3.5 px-4 text-center w-32">
                            <span className="inline-flex items-center gap-1 text-purple-400 font-black">
                              <LaptopIcon className="w-3.5 h-3.5" /> Analista IT
                            </span>
                          </th>
                          <th className="py-3.5 px-4 text-center w-28">
                            <span className="inline-flex items-center gap-1 text-emerald-400 font-black">
                              <UserCheckIcon className="w-3.5 h-3.5" /> Operario
                            </span>
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {ROLE_PERMISSIONS_MATRIX.map((item, idx) => (
                          <tr
                            key={idx}
                            className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors"
                          >
                            <td className="py-3 px-4">
                              <div className="font-bold text-textMain">{item.feature}</div>
                              <div className="text-[11px] text-textMuted mt-0.5">{item.desc}</div>
                            </td>
                            <td className="py-3 px-4 text-center">
                              {item.gerente ? (
                                <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                                  <CheckIcon className="w-3.5 h-3.5 stroke-[3]" />
                                </span>
                              ) : (
                                <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-400">
                                  <MinusIcon className="w-3.5 h-3.5" />
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-4 text-center">
                              {item.analista ? (
                                <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                                  <CheckIcon className="w-3.5 h-3.5 stroke-[3]" />
                                </span>
                              ) : (
                                <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-400">
                                  <MinusIcon className="w-3.5 h-3.5" />
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-4 text-center">
                              {item.operario ? (
                                <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                                  <CheckIcon className="w-3.5 h-3.5 stroke-[3]" />
                                </span>
                              ) : (
                                <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-400">
                                  <MinusIcon className="w-3.5 h-3.5" />
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {(['Gerente', 'Analista IT', 'Operario'] as Role[]).map(roleKey => {
                      const r = ROLE_DETAILS[roleKey];
                      return (
                        <div
                          key={roleKey}
                          className="bg-slate-50/50 dark:bg-[#0B1120]/50 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4 flex flex-col justify-between"
                        >
                          <div className="space-y-3">
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-2">
                                <div className="w-8 h-8 rounded-xl bg-white dark:bg-surface border border-slate-200 dark:border-slate-700 flex items-center justify-center">
                                  {roleIcons[roleKey]}
                                </div>
                                <span className="font-bold text-textMain text-sm">{r.title}</span>
                              </div>
                            </div>

                            <span className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded-full border ${r.badgeColor}`}>
                              {r.badge}
                            </span>

                            <p className="text-xs text-textMuted leading-relaxed">
                              {r.summary}
                            </p>

                            <div className="space-y-1.5 pt-2">
                              <span className="text-[10px] font-black uppercase tracking-wider text-emerald-400 flex items-center gap-1">
                                <CheckIcon className="w-3 h-3 stroke-[3]" /> Capacidades Habilitadas
                              </span>
                              <ul className="space-y-1">
                                {r.allowed.map((item, i) => (
                                  <li key={i} className="text-[11px] text-textMain flex items-start gap-1.5">
                                    <span className="text-emerald-400 mt-0.5">•</span>
                                    <span>{item}</span>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          </div>

                          <div className="space-y-1.5 pt-3 border-t border-slate-200 dark:border-slate-800">
                            <span className="text-[10px] font-black uppercase tracking-wider text-amber-500 flex items-center gap-1">
                              <LockIcon className="w-3 h-3" /> Restricciones
                            </span>
                            <ul className="space-y-1">
                              {r.restricted.map((item, i) => (
                                <li key={i} className="text-[11px] text-textMuted flex items-start gap-1.5">
                                  <span className="text-amber-500 mt-0.5">•</span>
                                  <span>{item}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Footer */}
              <div className="p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-[#0B1120]/50 flex items-center justify-between text-xs text-textMuted">
                <span className="flex items-center gap-1.5">
                  <ShieldCheckIcon className="w-4 h-4 text-emerald-500" />
                  Los permisos son aplicados en tiempo real por el middleware RBAC del backend.
                </span>
                <button
                  onClick={() => setShowRolesModal(false)}
                  className="px-5 py-2 bg-primary text-white rounded-xl text-xs font-bold hover:bg-primary-hover transition-all"
                >
                  Cerrar
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Toast */}
      <AnimatePresence>
        {toastMessage && (
          <motion.div
            initial={{ opacity: 0, y: 50, scale: 0.9 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 20, scale: 0.9 }}
            className={`fixed bottom-6 left-1/2 -translate-x-1/2 px-6 py-3 rounded-2xl shadow-2xl flex items-center gap-3 z-[60] border ${toastType === 'success' ? 'bg-emerald-50 border-emerald-100 dark:bg-emerald-900/30 dark:border-emerald-500/30' : 'bg-red-50 border-red-100 dark:bg-red-900/30 dark:border-red-500/30'}`}
          >
            {toastType === 'success' ? <CheckCircleIcon className="w-5 h-5 text-emerald-600 dark:text-emerald-400" /> : <XCircleIcon className="w-5 h-5 text-red-600 dark:text-red-400" />}
            <span className={`text-sm font-bold ${toastType === 'success' ? 'text-emerald-800 dark:text-emerald-300' : 'text-red-800 dark:text-red-300'}`}>{toastMessage}</span>
          </motion.div>
        )}
      </AnimatePresence>
    </AppLayout>
  );
}