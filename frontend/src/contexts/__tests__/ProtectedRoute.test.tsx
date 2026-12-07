import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { ProtectedRoute } from '../ProtectedRoute';
import type { Role } from '../AuthContext';

const mockUseAuth = vi.fn();

vi.mock('../AuthContext', async () => {
  const actual = await vi.importActual<typeof import('../AuthContext')>('../AuthContext');
  return {
    ...actual,
    useAuth: () => mockUseAuth(),
  };
});

function renderWithRoutes(initialPath: string) {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route path="/" element={<div>Landing Publica</div>} />
        <Route path="/dashboard" element={<div>Dashboard Principal</div>} />
        <Route
          path="/finanzas"
          element={
            <ProtectedRoute allowedRoles={['gerente', 'superadmin_tenant']}>
              <div>Modulo Finanzas</div>
            </ProtectedRoute>
          }
        />
        <Route
          path="/config-ia"
          element={
            <ProtectedRoute allowedRoles={['gerente', 'analista_it', 'superadmin_tenant', 'superadmin_global']}>
              <div>Configuracion IA</div>
            </ProtectedRoute>
          }
        />
      </Routes>
    </MemoryRouter>
  );
}

describe('ProtectedRoute RBAC', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('redirige a / cuando no hay usuario autenticado', () => {
    mockUseAuth.mockReturnValue({ user: null });
    renderWithRoutes('/finanzas');
    expect(screen.getByText('Landing Publica')).toBeInTheDocument();
    expect(screen.queryByText('Modulo Finanzas')).not.toBeInTheDocument();
  });

  it('bloquea al rol operario en /finanzas y lo redirige a /dashboard', () => {
    mockUseAuth.mockReturnValue({
      user: { id: 2, nombre: 'Op', email: 'op@test.com', role: 'operario' as Role },
    });
    renderWithRoutes('/finanzas');
    expect(screen.getByText('Dashboard Principal')).toBeInTheDocument();
    expect(screen.queryByText('Modulo Finanzas')).not.toBeInTheDocument();
  });

  it('bloquea a analista_it en /finanzas pero le permite acceder a /config-ia', () => {
    mockUseAuth.mockReturnValue({
      user: { id: 3, nombre: 'IT', email: 'it@test.com', role: 'analista_it' as Role },
    });

    const { unmount } = renderWithRoutes('/finanzas');
    expect(screen.getByText('Dashboard Principal')).toBeInTheDocument();
    expect(screen.queryByText('Modulo Finanzas')).not.toBeInTheDocument();
    unmount();

    renderWithRoutes('/config-ia');
    expect(screen.getByText('Configuracion IA')).toBeInTheDocument();
  });

  it('permite acceder a /finanzas a gerente y a superadmin_global', () => {
    mockUseAuth.mockReturnValue({
      user: { id: 1, nombre: 'Gerente', email: 'mgr@test.com', role: 'gerente' as Role },
    });
    const { unmount } = renderWithRoutes('/finanzas');
    expect(screen.getByText('Modulo Finanzas')).toBeInTheDocument();
    unmount();

    mockUseAuth.mockReturnValue({
      user: { id: 99, nombre: 'Root', email: 'root@test.com', role: 'superadmin_global' as Role },
    });
    renderWithRoutes('/finanzas');
    expect(screen.getByText('Modulo Finanzas')).toBeInTheDocument();
  });
});
