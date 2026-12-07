import React, { createContext, useContext, useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { CheckCircle2Icon, XCircleIcon, AlertTriangleIcon, InfoIcon, XIcon } from 'lucide-react';

type ToastType = 'success' | 'error' | 'warning' | 'info';

interface ToastItem {
  id: string;
  type: ToastType;
  title: string;
  message?: string;
}

interface ToastContextValue {
  showToast: (opts: Omit<ToastItem, 'id'> & { duration?: number }) => void;
  success: (title: string, message?: string) => void;
  error: (title: string, message?: string) => void;
  warning: (title: string, message?: string) => void;
  info: (title: string, message?: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const STYLES: Record<ToastType, { icon: React.ElementType; accent: string; iconColor: string }> = {
  success: { icon: CheckCircle2Icon, accent: 'border-l-emerald-500', iconColor: 'text-emerald-400' },
  error:   { icon: XCircleIcon,      accent: 'border-l-red-500',     iconColor: 'text-red-400'     },
  warning: { icon: AlertTriangleIcon, accent: 'border-l-amber-500',  iconColor: 'text-amber-400'   },
  info:    { icon: InfoIcon,          accent: 'border-l-indigo-500', iconColor: 'text-indigo-400'  },
};

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const remove = useCallback((id: string) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  }, []);

  const showToast = useCallback(({ type, title, message, duration = 4500 }: Omit<ToastItem, 'id'> & { duration?: number }) => {
    const id = Math.random().toString(36).slice(2);
    setToasts(prev => [...prev.slice(-4), { id, type, title, message }]);
    if (duration > 0) setTimeout(() => remove(id), duration);
  }, [remove]);

  const success = useCallback((title: string, message?: string) => showToast({ type: 'success', title, message }), [showToast]);
  const error   = useCallback((title: string, message?: string) => showToast({ type: 'error',   title, message, duration: 7000 }), [showToast]);
  const warning = useCallback((title: string, message?: string) => showToast({ type: 'warning', title, message }), [showToast]);
  const info    = useCallback((title: string, message?: string) => showToast({ type: 'info',    title, message }), [showToast]);

  return (
    <ToastContext.Provider value={{ showToast, success, error, warning, info }}>
      {children}
      <div
        className="fixed bottom-5 right-5 z-[9999] flex flex-col gap-2.5 pointer-events-none"
        aria-live="polite"
      >
        <AnimatePresence initial={false}>
          {toasts.map(toast => {
            const S = STYLES[toast.type];
            return (
              <motion.div
                key={toast.id}
                layout
                initial={{ opacity: 0, x: 48, scale: 0.94 }}
                animate={{ opacity: 1, x: 0, scale: 1 }}
                exit={{ opacity: 0, x: 48, scale: 0.94 }}
                transition={{ duration: 0.22, ease: 'easeOut' }}
                className={`pointer-events-auto flex items-start gap-3 w-[340px] max-w-[92vw]
                  px-4 py-3.5 rounded-xl border border-slate-700/60 border-l-4 ${S.accent}
                  bg-[#1e2433] shadow-2xl`}
                style={{ boxShadow: '0 8px 32px rgba(0,0,0,0.5)' }}
              >
                <S.icon className={`w-[18px] h-[18px] shrink-0 mt-0.5 ${S.iconColor}`} />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-white leading-snug">{toast.title}</p>
                  {toast.message && (
                    <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">{toast.message}</p>
                  )}
                </div>
                <button
                  onClick={() => remove(toast.id)}
                  className="shrink-0 mt-0.5 text-slate-500 hover:text-slate-300 transition-colors"
                >
                  <XIcon className="w-3.5 h-3.5" />
                </button>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be inside ToastProvider');
  return ctx;
}

