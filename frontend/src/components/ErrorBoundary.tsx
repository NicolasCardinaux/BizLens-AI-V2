/**
 * ErrorBoundary.tsx — BizLens AI Enterprise
 *
 * Componente clase de React que intercepta cualquier error de renderizado
 * en el árbol de componentes hijos y muestra una UI de fallback elegante
 * en lugar de crashear silenciosamente o mostrar una pantalla en blanco.
 *
 * Uso:
 *   <ErrorBoundary>
 *     <MiComponenteQuePuedeCrashear />
 *   </ErrorBoundary>
 *
 *   // Con fallback personalizado:
 *   <ErrorBoundary fallback={<p>Algo salió mal aquí.</p>}>
 *     <MiComponente />
 *   </ErrorBoundary>
 */

import React, { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangleIcon, RefreshCwIcon } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
  /** UI opcional a mostrar en lugar del fallback por defecto */
  fallback?: ReactNode;
  /** Scope identificador para logs (ej: "Dashboard", "ETL") */
  scope?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
}

class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null, errorInfo: null };
  }

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    this.setState({ errorInfo });

    // En producción aquí se enviaría a Sentry o similar:
    // Sentry.captureException(error, { extra: errorInfo });
    const scope = this.props.scope ?? 'Unknown';
    console.error(`[ErrorBoundary:${scope}] Error capturado:`, error, errorInfo);
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null, errorInfo: null });
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    if (this.props.fallback) {
      return this.props.fallback;
    }

    const isDev = import.meta.env.DEV;

    return (
      <div className="min-h-[400px] flex items-center justify-center p-8">
        <div className="max-w-lg w-full bg-white dark:bg-slate-800 rounded-2xl border border-red-200 dark:border-red-500/20 shadow-lg p-8 text-center">
          {/* Icono */}
          <div className="w-16 h-16 rounded-full bg-red-50 dark:bg-red-500/10 flex items-center justify-center mx-auto mb-5">
            <AlertTriangleIcon className="w-8 h-8 text-red-500" />
          </div>

          {/* Título */}
          <h2 className="text-xl font-bold text-slate-900 dark:text-white mb-2">
            Algo salió mal
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mb-6">
            Ocurrió un error inesperado en este módulo. El resto de la aplicación
            continúa funcionando normalmente.
          </p>

          {/* Detalle técnico — solo en desarrollo */}
          {isDev && this.state.error && (
            <div className="text-left bg-slate-50 dark:bg-slate-900 rounded-xl p-4 mb-6 border border-slate-200 dark:border-slate-700">
              <p className="text-xs font-mono font-bold text-red-600 dark:text-red-400 mb-1">
                {this.state.error.name}: {this.state.error.message}
              </p>
              {this.state.errorInfo?.componentStack && (
                <pre className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap overflow-auto max-h-32 mt-2">
                  {this.state.errorInfo.componentStack.trim()}
                </pre>
              )}
            </div>
          )}

          {/* Acciones */}
          <div className="flex gap-3 justify-center">
            <button
              onClick={this.handleReset}
              className="flex items-center gap-2 px-5 py-2.5 bg-primary text-white rounded-xl text-sm font-semibold hover:bg-primary-hover transition-all shadow-sm"
            >
              <RefreshCwIcon className="w-4 h-4" />
              Reintentar
            </button>
            <button
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-xl text-sm font-semibold hover:bg-slate-200 dark:hover:bg-slate-600 transition-all"
            >
              Recargar página
            </button>
          </div>
        </div>
      </div>
    );
  }
}

export default ErrorBoundary;
