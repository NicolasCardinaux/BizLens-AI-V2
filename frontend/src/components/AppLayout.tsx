import React, { useState, useEffect, useRef } from 'react';
// Removed Sidebar import
import { Topbar } from './Topbar';
import { ChatPanel } from './ChatPanel';
import { BrainCircuitIcon, LogOutIcon, AlertTriangleIcon, XIcon } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { useAuth } from '../contexts/AuthContext';
import { useNavigate } from 'react-router-dom';

interface AppLayoutProps {
  children: React.ReactNode;
  breadcrumb: string;
  showChat?: boolean;
}

export function AppLayout({
  children,
  breadcrumb,
  showChat = false
}: AppLayoutProps) {
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [initialMessage, setInitialMessage] = useState<string | null>(null);
  const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false);
  const [showInactivityModal, setShowInactivityModal] = useState(false);
  const lastActivityRef = useRef(Date.now());
  const { logout, user } = useAuth();
  const navigate = useNavigate();

  // Auto-logout por inactividad (60 minutos) con listener único throttled
  useEffect(() => {
    const updateActivity = () => {
      lastActivityRef.current = Date.now();
    };

    let throttleTimeout: ReturnType<typeof setTimeout> | null = null;
    const handleActivity = () => {
      if (!throttleTimeout) {
        throttleTimeout = setTimeout(() => {
          updateActivity();
          throttleTimeout = null;
        }, 1000);
      }
    };

    window.addEventListener('mousemove', handleActivity);
    window.addEventListener('keydown', handleActivity);
    window.addEventListener('click', handleActivity);
    window.addEventListener('scroll', handleActivity);

    const checkInactivity = setInterval(() => {
      const inactiveTime = Date.now() - lastActivityRef.current;
      if (inactiveTime >= 60 * 60 * 1000) {
        setShowInactivityModal(true);
      }
    }, 60000);

    return () => {
      window.removeEventListener('mousemove', handleActivity);
      window.removeEventListener('keydown', handleActivity);
      window.removeEventListener('click', handleActivity);
      window.removeEventListener('scroll', handleActivity);
      clearInterval(checkInactivity);
      if (throttleTimeout) clearTimeout(throttleTimeout);
    };
  }, []);

  const handleConfirmLogout = () => {
    setIsLogoutModalOpen(false);
    setShowInactivityModal(false);
    logout();
    navigate('/login');
  };

  React.useEffect(() => {
    const handleOpenChat = (e: any) => {
      if (e.detail?.forceNew) {
        localStorage.removeItem('bizlens_panel_session_id');
      }
      setIsChatOpen(false); // Force unmount if open
      setTimeout(() => {
        setIsChatOpen(true);
        if (e.detail?.message) {
          setInitialMessage(e.detail.message);
        }
      }, 10);
    };
    window.addEventListener('open-chat', handleOpenChat);
    return () => window.removeEventListener('open-chat', handleOpenChat);
  }, []);

  return (
    <div className="flex h-screen w-full bg-background overflow-hidden relative">
      {/* No Sidebar - Top Navigation Only */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden relative transition-all duration-300">
        <Topbar
          breadcrumb={breadcrumb}
          onToggleChat={() => setIsChatOpen(!isChatOpen)}
          isChatOpen={isChatOpen} 
          onToggleSidebar={() => setIsSidebarOpen(!isSidebarOpen)}
          onLogoutRequest={() => setIsLogoutModalOpen(true)}
        />
        
        <main className="flex-1 overflow-y-auto">
          <div className="p-6 lg:p-8 max-w-7xl mx-auto w-full">
            {children}
          </div>
        </main>
      </div>

      <AnimatePresence>
        {isChatOpen && (
          <>
            {/* Backdrop */}
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-slate-900/20 backdrop-blur-sm z-40"
              onClick={() => setIsChatOpen(false)}
            />
            <ChatPanel 
              onClose={() => setIsChatOpen(false)} 
              initialMessage={initialMessage} 
              clearInitialMessage={() => setInitialMessage(null)} 
            />
          </>
        )}
      </AnimatePresence>

      {/* Floating Action Button (FAB) */}
      <AnimatePresence>
        {!isChatOpen && user?.role !== 'operario' && (user?.role as string) !== 'viewer' && (
          <motion.button
            initial={{ scale: 0, opacity: 0, y: 20 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0, opacity: 0, y: 20 }}
            whileHover={{ scale: 1.04, y: -2 }}
            whileTap={{ scale: 0.96 }}
            onClick={() => setIsChatOpen(true)}
            className="fixed bottom-7 right-7 z-50 flex items-center gap-2.5 pl-4 pr-5 py-3.5 rounded-2xl text-white font-bold text-sm shadow-2xl transition-all cursor-pointer"
            style={{
              background: 'linear-gradient(135deg, #6366f1 0%, #4f46e5 50%, #7c3aed 100%)',
              boxShadow: '0 8px 32px -4px rgba(99,102,241,0.6), 0 0 0 1px rgba(255,255,255,0.1) inset'
            }}
            title="Abrir Asistente IA"
          >
            {/* Pulse ring */}
            <span className="absolute inset-0 rounded-2xl animate-ping opacity-20 bg-indigo-400" style={{ animationDuration: '2.5s' }} />
            <div className="relative w-7 h-7 bg-white/20 rounded-xl flex items-center justify-center shrink-0">
              <BrainCircuitIcon className="w-4 h-4 text-white" />
            </div>
            <div className="flex flex-col items-start leading-none">
              <span className="text-[10px] font-bold text-indigo-200 uppercase tracking-wider">Asistente</span>
              <span className="text-sm font-bold text-white">BizLens AI</span>
            </div>
          </motion.button>
        )}
      </AnimatePresence>

      {/* Logout Confirmation Modal */}
      <AnimatePresence>
        {isLogoutModalOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-black/60 backdrop-blur-sm"
              onClick={() => setIsLogoutModalOpen(false)}
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              transition={{ type: "spring", stiffness: 300, damping: 25 }}
              className="relative w-full max-w-sm mx-auto overflow-hidden rounded-3xl"
            >
              {/* Glowing background effect with Glassmorphism */}
              <div className="absolute inset-0 bg-white/80 dark:bg-[#0B1120]/80 backdrop-blur-2xl border border-white/20 dark:border-white/5" />
              <div className="absolute -top-24 -right-24 w-48 h-48 bg-rose-500/20 rounded-full blur-3xl" />
              <div className="absolute -bottom-24 -left-24 w-48 h-48 bg-indigo-500/20 rounded-full blur-3xl" />
              
              <div className="relative p-8 flex flex-col items-center text-center">
                {/* Close Button */}
                <button
                  onClick={() => setIsLogoutModalOpen(false)}
                  className="absolute top-4 right-4 p-2 text-slate-400 hover:text-textMain bg-slate-100/50 hover:bg-slate-200 dark:bg-white/5 dark:hover:bg-white/10 rounded-full transition-all"
                >
                  <XIcon className="w-4 h-4" />
                </button>

                {/* Animated Icon */}
                <div className="relative mb-6 mt-4">
                  <div className="absolute inset-0 bg-rose-500/30 rounded-full blur-xl animate-pulse" />
                  <div className="relative w-20 h-20 bg-gradient-to-br from-rose-400 to-rose-600 rounded-full flex items-center justify-center shadow-lg shadow-rose-500/30 border-4 border-white dark:border-[#0B1120]">
                    <LogOutIcon className="w-8 h-8 text-white translate-x-0.5" />
                  </div>
                </div>

                <h2 className="text-2xl font-black text-textMain mb-2 tracking-tight">
                  ¿Cerrar Sesión?
                </h2>
                <p className="text-sm text-textMuted mb-8 leading-relaxed px-2">
                  Estás a punto de salir de <span className="font-semibold text-textMain">BizLens AI</span>. Tendrás que volver a ingresar tus credenciales para acceder.
                </p>

                <div className="w-full flex flex-col gap-3">
                  <button
                    onClick={handleConfirmLogout}
                    className="w-full relative group overflow-hidden rounded-xl p-[1.5px]"
                  >
                    <span className="absolute inset-0 bg-gradient-to-r from-rose-500 to-orange-500 rounded-xl opacity-80 group-hover:opacity-100 transition-opacity" />
                    <div className="relative flex items-center justify-center gap-2 px-6 py-3.5 bg-white dark:bg-[#0B1120] rounded-xl transition-all group-hover:bg-transparent">
                      <span className="font-bold text-rose-600 dark:text-rose-400 group-hover:text-white transition-colors">
                        Sí, salir ahora
                      </span>
                    </div>
                  </button>
                  
                  <button
                    onClick={() => setIsLogoutModalOpen(false)}
                    className="w-full px-6 py-3.5 rounded-xl text-sm font-bold text-textMuted hover:text-textMain hover:bg-slate-100/80 dark:hover:bg-white/5 transition-all"
                  >
                    Cancelar y volver
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}

        {/* Inactivity Warning Modal */}
        {showInactivityModal && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-slate-900/60 dark:bg-black/60 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              transition={{ type: "spring", stiffness: 300, damping: 25 }}
              className="relative w-full max-w-sm mx-auto overflow-hidden rounded-3xl"
            >
              <div className="absolute inset-0 bg-white/80 dark:bg-[#0B1120]/80 backdrop-blur-2xl border border-white/20 dark:border-white/5" />
              <div className="absolute -top-24 -right-24 w-48 h-48 bg-amber-500/20 rounded-full blur-3xl" />
              <div className="absolute -bottom-24 -left-24 w-48 h-48 bg-orange-500/20 rounded-full blur-3xl" />
              
              <div className="relative p-8 flex flex-col items-center text-center">
                <div className="relative mb-6 mt-4">
                  <div className="absolute inset-0 bg-amber-500/30 rounded-full blur-xl animate-pulse" />
                  <div className="relative w-20 h-20 bg-gradient-to-br from-amber-400 to-orange-600 rounded-full flex items-center justify-center shadow-lg shadow-amber-500/30 border-4 border-white dark:border-[#0B1120]">
                    <AlertTriangleIcon className="w-10 h-10 text-white" />
                  </div>
                </div>

                <h2 className="text-2xl font-black text-textMain mb-2 tracking-tight">
                  Sesión Caducada
                </h2>
                <p className="text-sm text-textMuted mb-8 leading-relaxed px-2">
                  Hemos detectado <span className="font-semibold text-textMain">60 minutos de inactividad</span>. Por seguridad, tu sesión ha sido cerrada.
                </p>

                <div className="w-full flex flex-col gap-3">
                  <button
                    onClick={() => {
                      setShowInactivityModal(false);
                      handleConfirmLogout();
                    }}
                    className="w-full relative group overflow-hidden rounded-xl p-[1.5px]"
                  >
                    <span className="absolute inset-0 bg-gradient-to-r from-amber-500 to-orange-500 rounded-xl opacity-80 group-hover:opacity-100 transition-opacity" />
                    <div className="relative flex items-center justify-center gap-2 px-6 py-3.5 bg-white dark:bg-[#0B1120] rounded-xl transition-all group-hover:bg-transparent">
                      <span className="font-bold text-amber-600 dark:text-amber-400 group-hover:text-white transition-colors">
                        Aceptar
                      </span>
                    </div>
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}