import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { ProtectedRoute } from './contexts/ProtectedRoute';
import { ToastProvider } from './components/Toast';
import ErrorBoundary from './components/ErrorBoundary';

// Existing Pages
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { RegistroPage } from './pages/RegistroPage';
import { DashboardPage } from './pages/DashboardPage';
import { IngestaPage } from './pages/IngestaPage';
import { ValidacionPage } from './pages/ValidacionPage';
import { OperacionesPage } from './pages/OperacionesPage';
import { FinanzasPage } from './pages/FinanzasPage';
import { ConfigIAPage } from './pages/ConfigIAPage';
import { ParametrosPage } from './pages/ParametrosPage';
import { GestionUsuariosPage } from './pages/GestionUsuariosPage';

// New Pages
import { AlertasPage } from './pages/AlertasPage';
import { ReportesPage } from './pages/ReportesPage';
import { ChatIAPage } from './pages/ChatIAPage';
import { GestionArchivosPage } from './pages/GestionArchivosPage';
import { PerfilPage } from './pages/PerfilPage';
import HistorialLogsPage from './pages/HistorialLogsPage';
import { ExploradorDatosPage } from './pages/ExploradorDatosPage';
import { AdminPanelPage } from './pages/AdminPanelPage';
import { RegistroCorporativoPage } from './pages/RegistroCorporativoPage';
import { DepartamentosPage } from './pages/DepartamentosPage';
import { InteligenciaPage } from './pages/InteligenciaPage';
import { SimuladorPage } from './pages/SimuladorPage';
// Fase 4 — Enterprise
import BusinessRulesPage from './pages/BusinessRulesPage';
import AuditUsuariosPage from './pages/AuditUsuariosPage';
import ReportesEjecutivosPage from './pages/ReportesEjecutivosPage';
// Fase 7 — Enterprise Avanzado
import WebhooksPage from './pages/WebhooksPage';
import OAuthCallbackPage from './pages/OAuthCallbackPage';

export function App() {
  return (
    <ErrorBoundary scope="App">
    <ThemeProvider>
    <AuthProvider>
    <ToastProvider>
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/registro" element={<RegistroPage />} />
          <Route path="/registro-empresa" element={<RegistroCorporativoPage />} />
          
          {/* Rutas accesibles por Gerente, Operario y Superadmin Tenant */}
          <Route path="/dashboard" element={
            <ProtectedRoute allowedRoles={['gerente', 'operario', 'superadmin_tenant']}>
              <DashboardPage />
            </ProtectedRoute>
          } />
          <Route path="/operaciones" element={
            <ProtectedRoute allowedRoles={['gerente', 'operario', 'superadmin_tenant']}>
              <OperacionesPage />
            </ProtectedRoute>
          } />
          <Route path="/perfil" element={
            <ProtectedRoute allowedRoles={['gerente', 'operario', 'superadmin_tenant']}>
              <PerfilPage />
            </ProtectedRoute>
          } />

          {/* Rutas accesibles SOLO por Gerente o Superadmin Tenant */}
          {/* Rutas accesibles por Gerente, Operario, Analista IT y Superadmin */}
          <Route path="/ingesta" element={
            <ProtectedRoute allowedRoles={['gerente', 'operario', 'analista_it', 'superadmin_tenant', 'superadmin_global']}>
              <IngestaPage />
            </ProtectedRoute>
          } />
          <Route path="/chat-ia" element={
            <ProtectedRoute allowedRoles={['gerente', 'operario', 'analista_it', 'superadmin_tenant', 'superadmin_global']}>
              <ChatIAPage />
            </ProtectedRoute>
          } />
          <Route path="/chat-ia/:id" element={
            <ProtectedRoute allowedRoles={['gerente', 'operario', 'analista_it', 'superadmin_tenant', 'superadmin_global']}>
              <ChatIAPage />
            </ProtectedRoute>
          } />

          {/* Rutas para Analista IT, Gerente y Superadmin */}
          <Route path="/departamentos" element={
            <ProtectedRoute allowedRoles={['gerente', 'analista_it', 'superadmin_tenant', 'superadmin_global']}>
              <DepartamentosPage />
            </ProtectedRoute>
          } />
          <Route path="/explorador-datos" element={
            <ProtectedRoute allowedRoles={['gerente', 'analista_it', 'superadmin_tenant', 'superadmin_global']}>
              <ExploradorDatosPage />
            </ProtectedRoute>
          } />
          <Route path="/config-ia" element={
            <ProtectedRoute allowedRoles={['gerente', 'analista_it', 'superadmin_tenant', 'superadmin_global']}>
              <ConfigIAPage />
            </ProtectedRoute>
          } />
          <Route path="/parametros" element={
            <ProtectedRoute allowedRoles={['gerente', 'analista_it', 'superadmin_tenant', 'superadmin_global']}>
              <ParametrosPage />
            </ProtectedRoute>
          } />
          <Route path="/logs" element={
            <ProtectedRoute allowedRoles={['gerente', 'analista_it', 'superadmin_tenant', 'superadmin_global']}>
              <HistorialLogsPage />
            </ProtectedRoute>
          } />
          <Route path="/webhooks" element={
            <ProtectedRoute allowedRoles={['gerente', 'analista_it', 'superadmin_tenant', 'superadmin_global']}>
              <WebhooksPage />
            </ProtectedRoute>
          } />
          <Route path="/inteligencia" element={
            <ProtectedRoute allowedRoles={['gerente', 'analista_it', 'superadmin_tenant', 'superadmin_global']}>
              <InteligenciaPage />
            </ProtectedRoute>
          } />
          <Route path="/simulador" element={
            <ProtectedRoute allowedRoles={['gerente', 'analista_it', 'superadmin_tenant', 'superadmin_global']}>
              <SimuladorPage />
            </ProtectedRoute>
          } />

          {/* Rutas exclusivas para Gerente y Superadmin */}
          <Route path="/alertas" element={
            <ProtectedRoute allowedRoles={['gerente', 'superadmin_tenant', 'superadmin_global']}>
              <AlertasPage />
            </ProtectedRoute>
          } />
          <Route path="/validacion" element={
            <ProtectedRoute allowedRoles={['gerente', 'superadmin_tenant', 'superadmin_global']}>
              <ValidacionPage />
            </ProtectedRoute>
          } />
          <Route path="/finanzas" element={
            <ProtectedRoute allowedRoles={['gerente', 'superadmin_tenant', 'superadmin_global']}>
              <FinanzasPage />
            </ProtectedRoute>
          } />
          <Route path="/reportes" element={
            <ProtectedRoute allowedRoles={['gerente', 'superadmin_tenant', 'superadmin_global']}>
              <ReportesPage />
            </ProtectedRoute>
          } />
          <Route path="/archivos" element={
            <ProtectedRoute allowedRoles={['gerente', 'operario', 'superadmin_tenant', 'superadmin_global']}>
              <GestionArchivosPage />
            </ProtectedRoute>
          } />
          <Route path="/gestion-usuarios" element={
            <ProtectedRoute allowedRoles={['gerente', 'superadmin_tenant', 'superadmin_global']}>
              <GestionUsuariosPage />
            </ProtectedRoute>
          } />

          <Route path="/admin" element={
            <ProtectedRoute allowedRoles={['superadmin_global']}>
              <AdminPanelPage />
            </ProtectedRoute>
          } />

          {/* Fase 4 — Enterprise Routes */}
          <Route path="/business-rules" element={
            <ProtectedRoute allowedRoles={['gerente', 'superadmin_tenant', 'superadmin_global']}>
              <BusinessRulesPage />
            </ProtectedRoute>
          } />
          <Route path="/audit-usuarios" element={
            <ProtectedRoute allowedRoles={['gerente', 'superadmin_tenant', 'superadmin_global']}>
              <AuditUsuariosPage />
            </ProtectedRoute>
          } />
          <Route path="/reportes-ejecutivos" element={
            <ProtectedRoute allowedRoles={['gerente', 'superadmin_tenant', 'superadmin_global']}>
              <ReportesEjecutivosPage />
            </ProtectedRoute>
          } />

          {/* Fase 7 — Enterprise Avanzado */}
          <Route path="/auth/callback" element={<OAuthCallbackPage />} />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </ToastProvider>
    </AuthProvider>
    </ThemeProvider>
    </ErrorBoundary>
  );
}