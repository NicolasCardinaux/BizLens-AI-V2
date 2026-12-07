import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from 'recharts';
import { apiGet, apiPost, apiPut } from '../services/api';

// ─── Types ───────────────────────────────────────────────────────────────────

interface UserItem {
  id: number;
  nombre: string;
  email: string;
  role: string;
  is_active: number;
  is_2fa_enabled?: boolean;
  empresa?: string;
  created_at?: string;
}

interface UserStats {
  total: number;
  activos: number;
  suspendidos: number;
  por_rol: Record<string, number>;
  con_2fa: number;
  porcentaje_2fa: number;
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

const ROLE_COLORS: Record<string, { bg: string; text: string; label: string }> = {
  gerente:    { bg: 'rgba(168,85,247,0.15)', text: '#a855f7', label: 'Gerente' },
  analista_it:{ bg: 'rgba(79,70,229,0.15)',  text: '#818cf8', label: 'Analista IT' },
  operario:   { bg: 'rgba(6,182,212,0.15)',   text: '#06b6d4', label: 'Operario' },
  viewer:     { bg: 'rgba(100,116,139,0.15)', text: '#94a3b8', label: 'Viewer' },
  superadmin_global: { bg: 'rgba(239,68,68,0.15)', text: '#ef4444', label: 'SuperAdmin' },
};

const PIE_COLORS = ['#a855f7', '#818cf8', '#06b6d4', '#94a3b8', '#ef4444'];

const inputStyle: React.CSSProperties = {
  background: 'rgba(30,41,59,0.8)',
  border: '1px solid rgba(148,163,184,0.2)',
  borderRadius: 8, padding: '8px 12px',
  color: '#e2e8f0', fontSize: 13, outline: 'none',
};

// ─── Sub-components ───────────────────────────────────────────────────────────

function RoleBadge({ role }: { role: string }) {
  const c = ROLE_COLORS[role] ?? { bg: 'rgba(100,116,139,0.15)', text: '#94a3b8', label: role };
  return (
    <span style={{ padding: '3px 10px', borderRadius: 20, fontSize: 11, fontWeight: 700, background: c.bg, color: c.text }}>
      {c.label}
    </span>
  );
}

function StatusBadge({ active }: { active: number }) {
  return active ? (
    <span style={{ padding: '3px 10px', borderRadius: 20, fontSize: 11, fontWeight: 700, background: 'rgba(34,197,94,0.15)', color: '#22c55e' }}>
      ● Activo
    </span>
  ) : (
    <span style={{ padding: '3px 10px', borderRadius: 20, fontSize: 11, fontWeight: 700, background: 'rgba(239,68,68,0.15)', color: '#ef4444' }}>
      ● Suspendido
    </span>
  );
}

function Avatar({ nombre }: { nombre: string }) {
  const initials = nombre.split(' ').map(p => p[0]).join('').slice(0, 2).toUpperCase();
  const hue = (nombre.charCodeAt(0) * 37) % 360;
  return (
    <div style={{
      width: 36, height: 36, borderRadius: '50%', flexShrink: 0,
      background: `hsl(${hue},60%,25%)`, border: `2px solid hsl(${hue},60%,40%)`,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      color: `hsl(${hue},60%,75%)`, fontSize: 13, fontWeight: 700,
    }}>{initials}</div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function AuditUsuariosPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [selected, setSelected] = useState<number[]>([]);
  const [editUser, setEditUser] = useState<UserItem | null>(null);
  const [auditUser, setAuditUser] = useState<UserItem | null>(null);
  const [setupUser, setSetupUser] = useState<UserItem | null>(null);
  const [twoFAData, setTwoFAData] = useState<TwoFASetup | null>(null);
  const [totpCode, setTotpCode] = useState('');
  const [twoFASecret, setTwoFASecret] = useState('');
  const [editRole, setEditRole] = useState('');
  const [editStatus, setEditStatus] = useState('');
  const [bulkAction, setBulkAction] = useState('activate');

  const { data: users = [], isLoading } = useQuery<UserItem[]>({
    queryKey: ['users', search, roleFilter, statusFilter],
    queryFn: () => {
      const p = new URLSearchParams();
      if (search) p.set('q', search);
      if (roleFilter) p.set('role', roleFilter);
      return apiGet(`/api/users?${p}`);
    },
  });

  const { data: stats } = useQuery<UserStats>({
    queryKey: ['user-stats'],
    queryFn: () => apiGet('/api/users/stats'),
  });

  const { data: auditLogs = [] } = useQuery<AuditLog[]>({
    queryKey: ['user-audit', auditUser?.id],
    queryFn: () => apiGet(`/api/users/${auditUser!.id}/audit`),
    enabled: !!auditUser,
  });

  const changeRoleMutation = useMutation({
    mutationFn: ({ id, role }: { id: number; role: string }) => apiPut(`/api/users/${id}/role`, { role }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['users'] }); qc.invalidateQueries({ queryKey: ['user-stats'] }); setEditUser(null); },
  });

  const changeStatusMutation = useMutation({
    mutationFn: ({ id, status }: { id: number; status: string }) => apiPut(`/api/users/${id}/status`, { status }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['users'] }); qc.invalidateQueries({ queryKey: ['user-stats'] }); setEditUser(null); },
  });

  const bulkMutation = useMutation({
    mutationFn: ({ user_ids, action }: { user_ids: number[]; action: string }) =>
      apiPost('/api/users/bulk-action', { user_ids, action }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['users'] }); setSelected([]); },
  });

  const setup2FAMutation = useMutation({
    mutationFn: () => apiPost<TwoFASetup>('/api/auth/2fa/setup', {}),
    onSuccess: (data: TwoFASetup) => setTwoFAData(data),
  });

  const verify2FAMutation = useMutation({
    mutationFn: ({ code, secret }: { code: string; secret: string }) => apiPost('/api/auth/2fa/verify', { code, secret }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['users'] }); setSetupUser(null); setTwoFAData(null); setTotpCode(''); },
  });

  const disable2FAMutation = useMutation({
    mutationFn: ({ code }: { code: string }) => apiPost('/api/auth/2fa/disable', { code }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['users'] }); setSetupUser(null); setTotpCode(''); },
  });

  const filteredUsers = users.filter(u => {
    if (statusFilter === 'active' && !u.is_active) return false;
    if (statusFilter === 'suspended' && u.is_active) return false;
    return true;
  });

  const pieData = stats ? Object.entries(stats.por_rol).map(([name, value]) => ({ name, value })) : [];

  const handleSelectAll = () => {
    if (selected.length === filteredUsers.length) setSelected([]);
    else setSelected(filteredUsers.map(u => u.id));
  };

  const formatDate = (s?: string) => {
    if (!s) return '—';
    try { return new Date(s).toLocaleDateString('es-AR'); } catch { return s; }
  };

  return (
    <div style={{ minHeight: '100vh', padding: '32px 24px', fontFamily: 'Inter, system-ui, sans-serif' }}>
      <style>{`
        @keyframes modal-in{from{opacity:0;transform:scale(0.95)}to{opacity:1;transform:scale(1)}}
        @keyframes fade-in{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:translateY(0)}}
        .user-row:hover{background:rgba(79,70,229,0.06)!important}
        .btn-icon:hover{opacity:0.8}
      `}</style>

      {/* Header */}
      <div style={{ marginBottom: 28 }}>
        <h1 style={{ fontSize: 28, fontWeight: 800, color: '#e2e8f0', margin: '0 0 6px' }}>
          Gestión Enterprise de Usuarios
        </h1>
        <p style={{ color: '#64748b', fontSize: 14, margin: 0 }}>
          Administración completa de accesos, roles y seguridad del equipo
        </p>
      </div>

      {/* Stats row */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 200px', gap: 16, marginBottom: 28 }}>
        {[
          { label: 'Total Usuarios', value: stats?.total ?? '—', icon: '👥', color: '#818cf8' },
          { label: 'Activos', value: stats?.activos ?? '—', icon: '✅', color: '#22c55e' },
          { label: 'Suspendidos', value: stats?.suspendidos ?? '—', icon: '🚫', color: '#ef4444' },
        ].map(card => (
          <div key={card.label} style={{
            background: 'linear-gradient(135deg, rgba(30,41,59,0.9), rgba(15,23,42,0.95))',
            border: `1px solid ${card.color}22`, borderRadius: 16, padding: '18px 22px',
            transition: 'transform 0.2s',
          }}>
            <div style={{ fontSize: 24 }}>{card.icon}</div>
            <div style={{ fontSize: 30, fontWeight: 800, color: card.color, marginTop: 6 }}>{card.value}</div>
            <div style={{ fontSize: 13, color: '#64748b', marginTop: 2 }}>{card.label}</div>
          </div>
        ))}

        {/* Pie chart */}
        <div style={{
          background: 'linear-gradient(135deg, rgba(30,41,59,0.9), rgba(15,23,42,0.95))',
          border: '1px solid rgba(148,163,184,0.1)', borderRadius: 16, padding: '14px',
          display: 'flex', flexDirection: 'column', alignItems: 'center',
        }}>
          <div style={{ fontSize: 12, color: '#64748b', marginBottom: 4, fontWeight: 600 }}>Por Rol</div>
          <ResponsiveContainer width="100%" height={90}>
            <PieChart>
              <Pie data={pieData} cx="50%" cy="50%" innerRadius={22} outerRadius={40} dataKey="value" paddingAngle={2}>
                {pieData.map((_, i) => <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}
              </Pie>
              <Tooltip contentStyle={{ background: '#1e293b', border: '1px solid rgba(148,163,184,0.2)', borderRadius: 8, fontSize: 12 }} />
            </PieChart>
          </ResponsiveContainer>
          {stats && <div style={{ fontSize: 11, color: '#64748b' }}>🔐 2FA: {stats.porcentaje_2fa}%</div>}
        </div>
      </div>

      {/* Toolbar */}
      <div style={{
        display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center',
        background: 'rgba(30,41,59,0.7)', border: '1px solid rgba(148,163,184,0.1)',
        borderRadius: 12, padding: '12px 16px', marginBottom: 16,
      }}>
        <input
          style={{ ...inputStyle, flex: 1, minWidth: 200 }}
          placeholder="🔍 Buscar por nombre o email…"
          value={search}
          onChange={e => setSearch(e.target.value)}
        />
        <select style={{ ...inputStyle, cursor: 'pointer' }} value={roleFilter} onChange={e => setRoleFilter(e.target.value)}>
          <option value="">Todos los roles</option>
          <option value="gerente">Gerente</option>
          <option value="analista_it">Analista IT</option>
          <option value="operario">Operario</option>
          <option value="viewer">Viewer</option>
        </select>
        <select style={{ ...inputStyle, cursor: 'pointer' }} value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
          <option value="">Todos los estados</option>
          <option value="active">✅ Activos</option>
          <option value="suspended">🚫 Suspendidos</option>
        </select>

        {selected.length > 0 && (
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginLeft: 'auto' }}>
            <span style={{ color: '#818cf8', fontSize: 13 }}>{selected.length} seleccionados</span>
            <select
              style={{ ...inputStyle, cursor: 'pointer', width: 'auto' }}
              value={bulkAction}
              onChange={e => setBulkAction(e.target.value)}
            >
              <option value="activate">✅ Activar</option>
              <option value="suspend">🚫 Suspender</option>
            </select>
            <button
              onClick={() => bulkMutation.mutate({ user_ids: selected, action: bulkAction })}
              style={{ padding: '8px 16px', borderRadius: 8, border: 'none', background: 'linear-gradient(135deg, #4F46E5, #7c3aed)', color: '#fff', cursor: 'pointer', fontSize: 13, fontWeight: 600 }}
            >Aplicar</button>
            <button onClick={() => setSelected([])} style={{ ...inputStyle, cursor: 'pointer', width: 'auto', color: '#64748b' }}>✕</button>
          </div>
        )}
      </div>

      {/* Table */}
      <div style={{ background: 'rgba(15,23,42,0.95)', border: '1px solid rgba(148,163,184,0.1)', borderRadius: 16, overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ background: 'rgba(79,70,229,0.12)' }}>
              <th style={{ padding: '12px 16px', textAlign: 'center', width: 40 }}>
                <input type="checkbox" checked={selected.length === filteredUsers.length && filteredUsers.length > 0} onChange={handleSelectAll} style={{ cursor: 'pointer', accentColor: '#818cf8' }} />
              </th>
              {['Usuario', 'Rol', 'Estado', '2FA', 'Empresa', 'Acciones'].map(h => (
                <th key={h} style={{ padding: '12px 16px', textAlign: 'left', color: '#818cf8', fontSize: 11, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', borderBottom: '1px solid rgba(148,163,184,0.1)' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              Array.from({ length: 5 }).map((_, i) => (
                <tr key={i}><td colSpan={7} style={{ padding: '14px 16px' }}><div style={{ height: 14, background: 'rgba(148,163,184,0.08)', borderRadius: 4, animation: 'pulse 1.5s infinite' }} /></td></tr>
              ))
            ) : filteredUsers.length === 0 ? (
              <tr><td colSpan={7} style={{ textAlign: 'center', padding: '48px', color: '#475569', fontSize: 14 }}>👥 No se encontraron usuarios.</td></tr>
            ) : filteredUsers.map(user => (
              <tr key={user.id} className="user-row" style={{ borderBottom: '1px solid rgba(148,163,184,0.06)', transition: 'background 0.15s' }}>
                <td style={{ padding: '12px 16px', textAlign: 'center' }}>
                  <input
                    type="checkbox"
                    checked={selected.includes(user.id)}
                    onChange={e => setSelected(p => e.target.checked ? [...p, user.id] : p.filter(id => id !== user.id))}
                    style={{ cursor: 'pointer', accentColor: '#818cf8' }}
                  />
                </td>
                <td style={{ padding: '12px 16px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <Avatar nombre={user.nombre} />
                    <div>
                      <div style={{ color: '#e2e8f0', fontSize: 13, fontWeight: 600 }}>{user.nombre}</div>
                      <div style={{ color: '#64748b', fontSize: 11 }}>{user.email}</div>
                    </div>
                  </div>
                </td>
                <td style={{ padding: '12px 16px' }}><RoleBadge role={user.role} /></td>
                <td style={{ padding: '12px 16px' }}><StatusBadge active={user.is_active} /></td>
                <td style={{ padding: '12px 16px', fontSize: 18, textAlign: 'center' }}>
                  {user.is_2fa_enabled ? (
                    <span title="2FA activo" style={{ cursor: 'default' }}>🔐</span>
                  ) : (
                    <span title="Sin 2FA" style={{ cursor: 'default', opacity: 0.3 }}>❌</span>
                  )}
                </td>
                <td style={{ padding: '12px 16px', color: '#64748b', fontSize: 12 }}>{user.empresa ?? '—'}</td>
                <td style={{ padding: '12px 16px' }}>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button className="btn-icon" onClick={() => { setEditUser(user); setEditRole(user.role); setEditStatus(user.is_active ? 'active' : 'suspended'); }} style={{ padding: '5px 10px', borderRadius: 7, border: '1px solid rgba(79,70,229,0.3)', background: 'rgba(79,70,229,0.1)', color: '#818cf8', cursor: 'pointer', fontSize: 12 }}>✏️</button>
                    <button className="btn-icon" onClick={() => setAuditUser(user)} style={{ padding: '5px 10px', borderRadius: 7, border: '1px solid rgba(6,182,212,0.3)', background: 'rgba(6,182,212,0.08)', color: '#06b6d4', cursor: 'pointer', fontSize: 12 }}>📋</button>
                    <button className="btn-icon" onClick={() => { setSetupUser(user); setTwoFAData(null); setTotpCode(''); }} style={{ padding: '5px 10px', borderRadius: 7, border: '1px solid rgba(234,179,8,0.3)', background: 'rgba(234,179,8,0.08)', color: '#eab308', cursor: 'pointer', fontSize: 12 }}>🔐</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div style={{ padding: '10px 20px', borderTop: '1px solid rgba(148,163,184,0.08)', color: '#475569', fontSize: 12 }}>
          {filteredUsers.length} usuario{filteredUsers.length !== 1 ? 's' : ''} · {selected.length} seleccionado{selected.length !== 1 ? 's' : ''}
        </div>
      </div>

      {/* Edit User Modal */}
      {editUser && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}>
          <div style={{ background: 'linear-gradient(135deg, #1e293b, #0f172a)', border: '1px solid rgba(148,163,184,0.2)', borderRadius: 20, padding: 28, width: 440, animation: 'modal-in 0.25s ease', boxShadow: '0 25px 60px rgba(0,0,0,0.5)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 22 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <Avatar nombre={editUser.nombre} />
                <div>
                  <div style={{ color: '#e2e8f0', fontWeight: 700, fontSize: 16 }}>{editUser.nombre}</div>
                  <div style={{ color: '#64748b', fontSize: 12 }}>{editUser.email}</div>
                </div>
              </div>
              <button onClick={() => setEditUser(null)} style={{ background: 'none', border: 'none', color: '#64748b', fontSize: 22, cursor: 'pointer' }}>✕</button>
            </div>

            <div style={{ display: 'grid', gap: 14 }}>
              <div>
                <label style={{ color: '#94a3b8', fontSize: 12, display: 'block', marginBottom: 5 }}>Rol</label>
                <select style={{ ...inputStyle, width: '100%', cursor: 'pointer' }} value={editRole} onChange={e => setEditRole(e.target.value)}>
                  <option value="gerente">Gerente</option>
                  <option value="analista_it">Analista IT</option>
                  <option value="operario">Operario</option>
                  <option value="viewer">Viewer</option>
                </select>
              </div>
              <div>
                <label style={{ color: '#94a3b8', fontSize: 12, display: 'block', marginBottom: 5 }}>Estado</label>
                <select style={{ ...inputStyle, width: '100%', cursor: 'pointer' }} value={editStatus} onChange={e => setEditStatus(e.target.value)}>
                  <option value="active">✅ Activo</option>
                  <option value="suspended">🚫 Suspendido</option>
                </select>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 10, marginTop: 22 }}>
              <button
                onClick={() => {
                  if (editRole !== editUser.role) changeRoleMutation.mutate({ id: editUser.id, role: editRole });
                  const curStatus = editUser.is_active ? 'active' : 'suspended';
                  if (editStatus !== curStatus) changeStatusMutation.mutate({ id: editUser.id, status: editStatus });
                  if (editRole === editUser.role && editStatus === curStatus) setEditUser(null);
                }}
                disabled={changeRoleMutation.isPending || changeStatusMutation.isPending}
                style={{ flex: 1, padding: 11, borderRadius: 10, border: 'none', background: 'linear-gradient(135deg, #4F46E5, #7c3aed)', color: '#fff', cursor: 'pointer', fontSize: 14, fontWeight: 700 }}
              >{changeRoleMutation.isPending || changeStatusMutation.isPending ? 'Guardando…' : 'Guardar cambios'}</button>
              <button onClick={() => setEditUser(null)} style={{ padding: '11px 20px', borderRadius: 10, border: '1px solid rgba(148,163,184,0.2)', background: 'transparent', color: '#94a3b8', cursor: 'pointer' }}>Cancelar</button>
            </div>
          </div>
        </div>
      )}

      {/* Audit Trail Modal */}
      {auditUser && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}>
          <div style={{ background: 'linear-gradient(135deg, #1e293b, #0f172a)', border: '1px solid rgba(6,182,212,0.25)', borderRadius: 20, padding: 28, width: 640, maxHeight: '80vh', display: 'flex', flexDirection: 'column', animation: 'modal-in 0.25s ease', boxShadow: '0 25px 60px rgba(0,0,0,0.5)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }}>
              <div>
                <h3 style={{ color: '#06b6d4', margin: '0 0 2px', fontSize: 17, fontWeight: 700 }}>📋 Historial de Accesos</h3>
                <div style={{ color: '#64748b', fontSize: 12 }}>{auditUser.nombre} — {auditUser.email}</div>
              </div>
              <button onClick={() => setAuditUser(null)} style={{ background: 'none', border: 'none', color: '#64748b', fontSize: 22, cursor: 'pointer' }}>✕</button>
            </div>
            <div style={{ overflowY: 'auto', flex: 1 }}>
              {auditLogs.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '40px 0', color: '#475569' }}>Sin registros de actividad.</div>
              ) : auditLogs.map(log => (
                <div key={log.id} style={{ display: 'flex', gap: 12, padding: '10px 0', borderBottom: '1px solid rgba(148,163,184,0.07)', alignItems: 'center' }}>
                  <span style={{ color: log.status_code && log.status_code >= 400 ? '#ef4444' : '#22c55e', fontSize: 16 }}>
                    {log.status_code && log.status_code >= 400 ? '🔴' : '✅'}
                  </span>
                  <div style={{ flex: 1 }}>
                    <div style={{ color: '#e2e8f0', fontSize: 13 }}>{log.action}</div>
                    <div style={{ color: '#64748b', fontSize: 11 }}>
                      {log.method && <span style={{ color: '#818cf8', marginRight: 6 }}>{log.method}</span>}
                      {log.endpoint ?? '—'} · {log.ip_address ?? ''}
                    </div>
                  </div>
                  <div style={{ color: '#475569', fontSize: 11, whiteSpace: 'nowrap' }}>
                    {log.timestamp ? new Date(log.timestamp).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' }) : '—'}
                  </div>
                  {log.status_code && (
                    <span style={{ color: log.status_code >= 400 ? '#ef4444' : '#22c55e', fontWeight: 700, fontFamily: 'monospace', fontSize: 12 }}>{log.status_code}</span>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 2FA Modal */}
      {setupUser && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}>
          <div style={{ background: 'linear-gradient(135deg, #1e293b, #0f172a)', border: '1px solid rgba(234,179,8,0.3)', borderRadius: 20, padding: 28, width: 440, animation: 'modal-in 0.25s ease', boxShadow: '0 25px 60px rgba(0,0,0,0.5)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
              <h3 style={{ color: '#eab308', margin: 0, fontSize: 17, fontWeight: 700 }}>🔐 Autenticación de Dos Factores</h3>
              <button onClick={() => { setSetupUser(null); setTwoFAData(null); setTotpCode(''); }} style={{ background: 'none', border: 'none', color: '#64748b', fontSize: 22, cursor: 'pointer' }}>✕</button>
            </div>

            {setupUser.is_2fa_enabled ? (
              <div>
                <div style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.25)', borderRadius: 10, padding: '12px 16px', marginBottom: 16, color: '#fca5a5', fontSize: 13 }}>
                  ⚠️ Este usuario tiene 2FA activo. Para desactivarlo, necesita su código TOTP actual.
                </div>
                <label style={{ color: '#94a3b8', fontSize: 12, display: 'block', marginBottom: 5 }}>Código TOTP</label>
                <input style={{ ...inputStyle, width: '100%', boxSizing: 'border-box', letterSpacing: '0.2em', textAlign: 'center', fontSize: 18 }} placeholder="000000" maxLength={6} value={totpCode} onChange={e => setTotpCode(e.target.value.replace(/\D/g, ''))} />
                <button
                  onClick={() => disable2FAMutation.mutate({ code: totpCode })}
                  disabled={totpCode.length < 6 || disable2FAMutation.isPending}
                  style={{ width: '100%', padding: 11, borderRadius: 10, border: 'none', background: 'linear-gradient(135deg, #ef4444, #dc2626)', color: '#fff', cursor: 'pointer', fontSize: 14, fontWeight: 700, marginTop: 14 }}
                >{disable2FAMutation.isPending ? 'Desactivando…' : 'Desactivar 2FA'}</button>
              </div>
            ) : !twoFAData ? (
              <div>
                <p style={{ color: '#94a3b8', fontSize: 13, marginBottom: 20 }}>
                  Este usuario no tiene 2FA activado. Generá un QR code para configurar una app autenticadora (Google Authenticator, Authy, etc.).
                </p>
                <button
                  onClick={() => setup2FAMutation.mutate()}
                  disabled={setup2FAMutation.isPending}
                  style={{ width: '100%', padding: 11, borderRadius: 10, border: 'none', background: 'linear-gradient(135deg, #eab308, #ca8a04)', color: '#000', cursor: 'pointer', fontSize: 14, fontWeight: 700 }}
                >{setup2FAMutation.isPending ? 'Generando…' : '📱 Generar QR Code'}</button>
              </div>
            ) : (
              <div style={{ textAlign: 'center' }}>
                <p style={{ color: '#94a3b8', fontSize: 12, marginBottom: 12 }}>Escaneá el QR con tu app autenticadora:</p>
                <div style={{ display: 'inline-block', padding: 12, background: '#fff', borderRadius: 12, marginBottom: 16 }}>
                  <img src={`data:image/png;base64,${twoFAData.qr_image_b64}`} alt="QR 2FA" style={{ width: 160, height: 160 }} />
                </div>
                <div style={{ background: 'rgba(30,41,59,0.8)', borderRadius: 8, padding: '8px 14px', marginBottom: 16, fontFamily: 'monospace', color: '#818cf8', fontSize: 13, wordBreak: 'break-all' }}>
                  {twoFAData.secret}
                </div>
                <label style={{ color: '#94a3b8', fontSize: 12, display: 'block', marginBottom: 5, textAlign: 'left' }}>Código de verificación</label>
                <input style={{ ...inputStyle, width: '100%', boxSizing: 'border-box', letterSpacing: '0.25em', textAlign: 'center', fontSize: 20 }} placeholder="000000" maxLength={6} value={totpCode} onChange={e => setTotpCode(e.target.value.replace(/\D/g, ''))} />
                <button
                  onClick={() => verify2FAMutation.mutate({ code: totpCode, secret: twoFAData.secret })}
                  disabled={totpCode.length < 6 || verify2FAMutation.isPending}
                  style={{ width: '100%', padding: 11, borderRadius: 10, border: 'none', background: 'linear-gradient(135deg, #22c55e, #16a34a)', color: '#fff', cursor: 'pointer', fontSize: 14, fontWeight: 700, marginTop: 12 }}
                >{verify2FAMutation.isPending ? 'Verificando…' : '✅ Activar 2FA'}</button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
