import API_URL from '../config/api';
import React, { useState, useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import {
  XIcon, SendIcon, BrainIcon, DatabaseIcon, UserIcon,
  Trash2Icon, SparklesIcon, TrendingUpIcon, BarChart2Icon,
  ActivityIcon, ChevronRightIcon, ZapIcon, RefreshCwIcon,
  SlidersIcon, DollarSignIcon, FactoryIcon, UsersIcon, ClockIcon,
  LayersIcon, PackageIcon, SettingsIcon, CompassIcon, HelpCircleIcon,
  AlertTriangleIcon
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import ReactMarkdown from 'react-markdown';
import { useAuth } from '../contexts/AuthContext';

interface Message {
  id: number;
  role: 'user' | 'assistant';
  content: string;
  timestamp?: Date;
}

interface RouteContextConfig {
  pageTitle: string;
  badgeLabel: string;
  color: 'indigo' | 'emerald' | 'violet' | 'amber' | 'blue' | 'cyan' | 'teal';
  welcomeHint: string;
  prompts: Array<{
    text: string;
    icon: any;
  }>;
}

const ROUTE_CONTEXT_MAP: Record<string, RouteContextConfig> = {
  '/parametros': {
    pageTitle: 'Centro de Control de Parámetros y Umbrales',
    badgeLabel: 'Parámetros & Umbrales',
    color: 'indigo',
    welcomeHint: 'Veo que estás en el Centro de Parámetros. Puedo ayudarte a calibrar límites, explicarte cómo vincular columnas con IA o sugerirte metas industriales.',
    prompts: [
      { text: '¿Cómo calibro mis límites de scrap o margen?', icon: SlidersIcon },
      { text: '¿Qué sucede si un parámetro no está vinculado a un Excel?', icon: HelpCircleIcon },
      { text: 'Explicame cómo funciona la Auto-Vinculación por IA', icon: SparklesIcon }
    ]
  },
  '/finanzas': {
    pageTitle: 'Módulo Financiero y Contable',
    badgeLabel: 'Finanzas & Costos',
    color: 'emerald',
    welcomeHint: 'Estás en el Módulo Financiero. Puedo analizar ingresos, costos unitarios, márgenes de rentabilidad y desvíos presupuestarios.',
    prompts: [
      { text: 'Analizá el margen de rentabilidad y costos del período', icon: DollarSignIcon },
      { text: '¿Cuáles son los productos con menor margen bruto?', icon: TrendingUpIcon },
      { text: '¿Cómo se calcula el punto de equilibrio operativo?', icon: BarChart2Icon }
    ]
  },
  '/operaciones': {
    pageTitle: 'Módulo Productivo y de Planta',
    badgeLabel: 'Operaciones & OEE',
    color: 'indigo',
    welcomeHint: 'Estás en el Módulo de Operaciones. Puedo auditar el OEE, disponibilidad de máquinas, rendimiento y causas de merma.',
    prompts: [
      { text: 'Diagnóstico de Eficiencia OEE y Disponibilidad de planta', icon: ActivityIcon },
      { text: '¿Cuáles son las mayores causas de scrap o merma?', icon: FactoryIcon },
      { text: 'Análisis de tiempos muertos y paradas de línea', icon: ClockIcon }
    ]
  },
  '/ingesta': {
    pageTitle: 'Ingesta y Procesamiento de Archivos',
    badgeLabel: 'Ingesta de Datos',
    color: 'violet',
    welcomeHint: 'Estás en la pantalla de Ingesta. Puedo guiarte sobre formatos de Excel recomendados, las 8 categorías o cómo reprocesar archivos.',
    prompts: [
      { text: '¿Qué formato y estructura de Excel es la recomendada?', icon: DatabaseIcon },
      { text: '¿Cómo clasifica la IA las 8 categorías empresariales?', icon: SparklesIcon },
      { text: '¿Cómo funciona la resincronización si cambio columnas?', icon: RefreshCwIcon }
    ]
  },
  '/rrhh': {
    pageTitle: 'Recursos Humanos y Nómina',
    badgeLabel: 'Recursos Humanos',
    color: 'blue',
    welcomeHint: 'Estás en el Módulo de RRHH. Puedo analizar índices de rotación de personal, horas extras y costo laboral.',
    prompts: [
      { text: 'Análisis de rotación de personal (turnover rate)', icon: UsersIcon },
      { text: 'Impacto económico del costo de horas extras', icon: ClockIcon },
      { text: '¿Cuáles son las áreas con mayor sobrecarga horaria?', icon: TrendingUpIcon }
    ]
  },
  '/asistencia': {
    pageTitle: 'Asistencia y Puntualidad del Personal',
    badgeLabel: 'Asistencia & Turnos',
    color: 'cyan',
    welcomeHint: 'Estás en el Módulo de Asistencia. Puedo evaluar tasas de ausentismo, llegadas tarde y cumplimiento de turnos.',
    prompts: [
      { text: 'Tasa de ausentismo y cumplimiento de jornadas', icon: ClockIcon },
      { text: 'Días y turnos con mayor índice de inasistencias', icon: ActivityIcon },
      { text: 'Recomendaciones para reducir ausencias no programadas', icon: SparklesIcon }
    ]
  },
  '/inventario': {
    pageTitle: 'Inventario y Almacén',
    badgeLabel: 'Inventario & Stock',
    color: 'amber',
    welcomeHint: 'Estás en el Módulo de Inventario. Puedo auditar niveles de stock de seguridad, rotación y mermas de almacén.',
    prompts: [
      { text: 'Detección de quiebres de stock y alertas de reposición', icon: LayersIcon },
      { text: 'Índice de rotación de mercadería e inventario inmovilizado', icon: PackageIcon },
      { text: 'Análisis de mermas y diferencias de inventario', icon: AlertTriangleIcon }
    ]
  },
  '/logistica': {
    pageTitle: 'Logística y Distribución',
    badgeLabel: 'Logística & Despachos',
    color: 'teal',
    welcomeHint: 'Estás en el Módulo de Logística. Puedo analizar lead time de entrega, cumplimiento OTIF y costos de transporte.',
    prompts: [
      { text: 'Lead time promedio y entregas a tiempo (OTIF)', icon: PackageIcon },
      { text: 'Costos de flete y optimización de rutas de despacho', icon: DollarSignIcon },
      { text: 'Detección de demoras e incidentes en distribución', icon: ActivityIcon }
    ]
  },
  '/config-ia': {
    pageTitle: 'Configuración de Modelos de IA y Fallbacks',
    badgeLabel: 'Configuración IA',
    color: 'violet',
    welcomeHint: 'Estás en la Configuración de IA. Puedo explicarte cómo funciona la cadena de fallback entre Gemini y OpenAI o el cifrado de API keys.',
    prompts: [
      { text: '¿Cómo funciona el fallback automático Gemini → OpenAI?', icon: BrainIcon },
      { text: '¿Dónde se almacenan y cifran las API Keys del tenant?', icon: ZapIcon },
      { text: '¿Qué modelo de IA es más rápido y económico?', icon: SparklesIcon }
    ]
  },
  '/usuarios': {
    pageTitle: 'Gestión de Usuarios y Permisos',
    badgeLabel: 'Gestión de Usuarios',
    color: 'blue',
    welcomeHint: 'Estás en la Administración de Usuarios. Puedo asesorarte sobre roles (Admin, Editor, Viewer) y Single Sign-On con Google/Microsoft.',
    prompts: [
      { text: '¿Qué permisos tiene un usuario Viewer vs Administrador?', icon: UsersIcon },
      { text: '¿Cómo configurar el inicio de sesión con Google o Microsoft?', icon: ZapIcon },
      { text: 'Buenas prácticas de seguridad y auditoría de accesos', icon: SettingsIcon }
    ]
  },
  '/webhooks': {
    pageTitle: 'Integración de Webhooks y APIs',
    badgeLabel: 'Webhooks & APIs',
    color: 'amber',
    welcomeHint: 'Estás en la gestión de Webhooks. Puedo explicarte cómo disparar alertas en tiempo real a Slack, Teams o tu ERP corporativo.',
    prompts: [
      { text: '¿Cómo conectar alertas automáticas de desvíos a Slack o ERP?', icon: ZapIcon },
      { text: '¿Cómo probar la entrega de un webhook con un payload de test?', icon: RefreshCwIcon },
      { text: '¿Cómo funciona la firma de seguridad HMAC SHA-256?', icon: SettingsIcon }
    ]
  },
  '/archivos': {
    pageTitle: 'Gestión de Archivos y Repositorio',
    badgeLabel: 'Archivos & Esquemas',
    color: 'blue',
    welcomeHint: 'Estás en el Repositorio de Archivos. Puedo ayudarte a consultar esquemas de datos procesados, reclasificar o eliminar archivos.',
    prompts: [
      { text: '¿Cómo consultar los esquemas de tablas extraídos?', icon: DatabaseIcon },
      { text: '¿Qué sucede si elimino o reemplazo un archivo procesado?', icon: Trash2Icon },
      { text: '¿Cómo reclasificar un archivo en otra categoría?', icon: RefreshCwIcon }
    ]
  },
  '/reportes': {
    pageTitle: 'Generador de Reportes Ejecutivos',
    badgeLabel: 'Reportes & Exportación',
    color: 'indigo',
    welcomeHint: 'Estás en el Centro de Reportes. Puedo generar resúmenes ejecutivos para gerencia, análisis cruzados y balances mensuales.',
    prompts: [
      { text: 'Generar resumen ejecutivo de desempeño integral', icon: BarChart2Icon },
      { text: 'Comparar indicadores entre producción y finanzas', icon: TrendingUpIcon },
      { text: 'Exportar informe consolidado en PDF o Excel', icon: DatabaseIcon }
    ]
  }
};

const DEFAULT_ROUTE_CONTEXT: RouteContextConfig = {
  pageTitle: 'Dashboard General de la Empresa',
  badgeLabel: 'Vista Ejecutiva',
  color: 'indigo',
  welcomeHint: 'Estoy conectado a la base de datos de tu empresa. Podés preguntarme sobre cualquier indicador, tabla o pantalla.',
  prompts: [
    { text: 'Diagnóstico general del desempeño de la empresa', icon: BarChart2Icon },
    { text: 'Resumen financiero de ingresos y costos del mes', icon: DollarSignIcon },
    { text: 'Estado de producción, mermas y OEE de planta', icon: ActivityIcon }
  ]
};

const colorMap: Record<string, string> = {
  emerald: 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/20 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100 dark:hover:bg-emerald-500/20',
  indigo: 'bg-indigo-50 dark:bg-indigo-500/10 border-indigo-200 dark:border-indigo-500/20 text-indigo-700 dark:text-indigo-400 hover:bg-indigo-100 dark:hover:bg-indigo-500/20',
  violet: 'bg-violet-50 dark:bg-violet-500/10 border-violet-200 dark:border-violet-500/20 text-violet-700 dark:text-violet-400 hover:bg-violet-100 dark:hover:bg-violet-500/20',
  amber: 'bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/20 text-amber-700 dark:text-amber-400 hover:bg-amber-100 dark:hover:bg-amber-500/20',
  blue: 'bg-blue-50 dark:bg-blue-500/10 border-blue-200 dark:border-blue-500/20 text-blue-700 dark:text-blue-400 hover:bg-blue-100 dark:hover:bg-blue-500/20',
  cyan: 'bg-cyan-50 dark:bg-cyan-500/10 border-cyan-200 dark:border-cyan-500/20 text-cyan-700 dark:text-cyan-400 hover:bg-cyan-100 dark:hover:bg-cyan-500/20',
  teal: 'bg-teal-50 dark:bg-teal-500/10 border-teal-200 dark:border-teal-500/20 text-teal-700 dark:text-teal-400 hover:bg-teal-100 dark:hover:bg-teal-500/20',
};

export function ChatPanel({ onClose, initialMessage, clearInitialMessage }: { onClose: () => void, initialMessage?: string | null, clearInitialMessage?: () => void }) {
  const { apiFetch } = useAuth();
  const location = useLocation();
  const [input, setInput] = useState('');
  const [sessionId, setSessionId] = useState<string | null>(() => localStorage.getItem('bizlens_panel_session_id'));
  
  const currentContext = ROUTE_CONTEXT_MAP[location.pathname] || DEFAULT_ROUTE_CONTEXT;

  const dynamicDefaultMessage: Message = {
    id: 0,
    role: 'assistant',
    content: `¡Hola! Soy **BizLens AI**, tu copiloto de inteligencia empresarial.\n\n**Vista activa:** *${currentContext.pageTitle}*.\n\n${currentContext.welcomeHint}`,
    timestamp: new Date()
  };

  const [messages, setMessages] = useState<Message[]>(() => {
    try {
      const saved = localStorage.getItem('bizlens_panel_cached_messages');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map((m: any) => ({
            ...m,
            timestamp: m.timestamp ? new Date(m.timestamp) : new Date()
          }));
        }
      }
    } catch { /* ignore */ }
    return [dynamicDefaultMessage];
  });
  const [isLoading, setIsLoading] = useState(false);
  const [showConfirmClear, setShowConfirmClear] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Persistir mensajes en localStorage
  useEffect(() => {
    if (messages.length > 1 || (messages.length === 1 && messages[0].id !== 0)) {
      try {
        localStorage.setItem('bizlens_panel_cached_messages', JSON.stringify(messages));
      } catch { /* ignore */ }
    }
  }, [messages]);

  useEffect(() => {
    if (messages.length === 1 && messages[0].id === 0) {
      setMessages([dynamicDefaultMessage]);
    }
  }, [location.pathname]);

  useEffect(() => {
    if (sessionId) {
      apiFetch(`${API_URL}/api/chat/sessions/${sessionId}/messages`)
        .then(res => {
          if (!res.ok) {
            if (res.status === 404) {
              setSessionId(null);
              localStorage.removeItem('bizlens_panel_session_id');
            }
            return [];
          }
          return res.json();
        })
        .then(data => {
          if (data && data.length > 0) {
            const loaded = data.map((m: any) => ({
              id: m.id,
              role: m.role,
              content: m.content,
              timestamp: new Date()
            }));
            setMessages([dynamicDefaultMessage, ...loaded]);
            try {
              localStorage.setItem('bizlens_panel_cached_messages', JSON.stringify([dynamicDefaultMessage, ...loaded]));
            } catch { /* ignore */ }
          }
        })
        .catch(() => {});
    }
  }, []);

  useEffect(() => {
    if (initialMessage && !isLoading) {
      setTimeout(() => {
        handleSend(initialMessage);
        if (clearInitialMessage) clearInitialMessage();
      }, 400);
    }
  }, [initialMessage]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  const handleClearHistory = async () => {
    if (sessionId) {
      await apiFetch(`${API_URL}/api/chat/sessions/${sessionId}`, {
        method: 'DELETE'
      }).catch(() => {});
    }
    setSessionId(null);
    localStorage.removeItem('bizlens_panel_session_id');
    localStorage.removeItem('bizlens_panel_cached_messages');
    setMessages([dynamicDefaultMessage]);
    setShowConfirmClear(false);
  };

  const handleSend = async (text?: string) => {
    const content = (text || input).trim();
    if (!content || isLoading) return;

    const userMessage: Message = { id: Date.now(), role: 'user', content, timestamp: new Date() };
    setMessages(prev => [...prev, userMessage]);
    setInput('');
    setIsLoading(true);

    try {
      const res = await apiFetch(`${API_URL}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: content,
          session_id: sessionId || undefined,
          page_context: currentContext.pageTitle,
          current_path: location.pathname
        })
      });
      const data = await res.json();

      if (data.session_id && !sessionId) {
        setSessionId(String(data.session_id));
        localStorage.setItem('bizlens_panel_session_id', String(data.session_id));
      }

      const finalContent = typeof data.response === 'string' ? data.response : (data.response ? JSON.stringify(data.response) : 'No recibí respuesta.');
      setMessages(prev => [...prev, { id: Date.now(), role: 'assistant', content: finalContent, timestamp: new Date() }]);
    } catch {
      setMessages(prev => [...prev, { id: Date.now(), role: 'assistant', content: 'Error al contactar el servidor. Verificá tu conexión.', timestamp: new Date() }]);
    } finally {
      setIsLoading(false);
    }
  };

  const extractSources = (content: string) => {
    const sourceRegex = /\(Fuente:\s*(.*?)\)/g;
    const sources: string[] = [];
    let cleanContent = content;
    let match;
    while ((match = sourceRegex.exec(content)) !== null) {
      sources.push(match[1]);
      cleanContent = cleanContent.replace(match[0], '');
    }
    return { cleanContent: cleanContent.trim(), sources };
  };

  const formatTime = (d?: Date) => d ? d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' }) : '';

  return (
    <motion.aside
      initial={{ x: 420, opacity: 0, scale: 0.97 }}
      animate={{ x: 0, opacity: 1, scale: 1 }}
      exit={{ x: 420, opacity: 0, scale: 0.97 }}
      transition={{ type: 'spring', damping: 28, stiffness: 220 }}
      className="fixed right-4 bottom-24 w-[400px] max-w-[calc(100vw-32px)] max-h-[calc(100vh-140px)] flex flex-col z-50 rounded-3xl overflow-hidden shadow-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900"
      style={{ boxShadow: '0 24px 60px -12px rgba(0,0,0,0.35), 0 0 0 1px rgba(99,102,241,0.1)' }}
    >
      <div className="relative shrink-0 bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 px-5 py-4 overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-r from-primary/20 to-violet-600/20 opacity-60" />
        <div className="absolute -top-8 -right-8 w-32 h-32 bg-indigo-500/20 rounded-full blur-2xl" />
        <div className="absolute -bottom-6 -left-6 w-24 h-24 bg-violet-500/20 rounded-full blur-2xl" />

        <div className="relative flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="relative">
              <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-primary to-indigo-600 flex items-center justify-center shadow-lg shadow-indigo-500/30 border border-white/10">
                <SparklesIcon className="w-5 h-5 text-white" />
              </div>
              <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 bg-emerald-400 rounded-full border-2 border-slate-900 animate-pulse" />
            </div>
            <div>
              <h3 className="text-white font-bold text-sm tracking-tight">BizLens AI</h3>
              <div className="flex items-center gap-1.5 mt-0.5">
                <ZapIcon className="w-2.5 h-2.5 text-emerald-400" />
                <p className="text-[10px] text-emerald-300 font-medium">Asistente Contextual · RAG</p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1">
            <button
              onClick={() => setShowConfirmClear(true)}
              title="Limpiar conversación"
              className="p-2 rounded-xl text-slate-400 hover:text-red-400 hover:bg-red-500/10 transition-all"
            >
              <Trash2Icon className="w-4 h-4" />
            </button>
            <button
              onClick={onClose}
              className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition-all"
            >
              <XIcon className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="relative mt-3 pt-2.5 border-t border-white/10 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-300 font-medium truncate">
            <CompassIcon className="w-3.5 h-3.5 text-indigo-400 shrink-0 animate-pulse" />
            <span className="text-slate-400 shrink-0">Viendo:</span>
            <span className="font-bold text-white truncate">{currentContext.pageTitle}</span>
          </div>
          <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-indigo-500/30 text-indigo-200 border border-indigo-400/20 shrink-0">
            {currentContext.badgeLabel}
          </span>
        </div>

        <AnimatePresence>
          {showConfirmClear && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="relative mt-3 bg-white/10 backdrop-blur-sm border border-white/20 rounded-xl p-3 flex items-center justify-between gap-3"
            >
              <p className="text-white text-xs font-medium">¿Borrar esta conversación?</p>
              <div className="flex gap-2 shrink-0">
                <button onClick={handleClearHistory} className="px-3 py-1 bg-red-500 hover:bg-red-600 text-white text-xs font-bold rounded-lg transition-colors">
                  Borrar
                </button>
                <button onClick={() => setShowConfirmClear(false)} className="px-3 py-1 bg-white/10 hover:bg-white/20 text-white text-xs font-bold rounded-lg transition-colors">
                  Cancelar
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="flex-1 overflow-y-auto bg-slate-50 dark:bg-slate-950 p-4 space-y-4 custom-scrollbar min-h-0 max-h-[380px]">

        {messages.length <= 1 && !isLoading && (
          <div className="space-y-2 mb-2">
            <div className="flex items-center justify-between text-[10px] font-bold text-textMuted uppercase tracking-wider">
              <span>Sugerencias para esta pantalla</span>
              <span className="text-primary font-semibold">{currentContext.badgeLabel}</span>
            </div>
            {currentContext.prompts.map((p, i) => {
              const IconComp = p.icon;
              return (
                <button
                  key={i}
                  onClick={() => handleSend(p.text)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-2xl border text-xs font-medium transition-all text-left shadow-xs ${colorMap[currentContext.color]}`}
                >
                  <IconComp className="w-4 h-4 shrink-0" />
                  <span className="flex-1 leading-snug">{p.text}</span>
                  <ChevronRightIcon className="w-3.5 h-3.5 opacity-50 shrink-0" />
                </button>
              );
            })}
          </div>
        )}

        {messages.map((msg) => {
          const { cleanContent, sources } = extractSources(msg.content);
          const isUser = msg.role === 'user';

          return (
            <div key={msg.id} className={`flex flex-col gap-1 ${isUser ? 'items-end' : 'items-start'}`}>
              <div className={`flex items-center gap-1.5 px-1 ${isUser ? 'flex-row-reverse' : ''}`}>
                {isUser
                  ? <div className="w-5 h-5 rounded-full bg-slate-300 dark:bg-slate-700 flex items-center justify-center shrink-0">
                      <UserIcon className="w-3 h-3 text-slate-600 dark:text-slate-300" />
                    </div>
                  : <div className="w-5 h-5 rounded-full bg-primary/20 text-primary flex items-center justify-center shrink-0">
                      <BrainIcon className="w-3 h-3" />
                    </div>
                }
                <span className="text-[10px] text-textMuted font-medium">
                  {isUser ? 'Vos' : 'BizLens AI'} {msg.timestamp && `· ${formatTime(msg.timestamp)}`}
                </span>
              </div>

              <div
                className={`max-w-[88%] rounded-2xl p-3.5 text-xs leading-relaxed shadow-xs ${
                  isUser
                    ? 'bg-gradient-to-r from-primary to-indigo-600 text-white rounded-tr-none'
                    : 'bg-white dark:bg-slate-900 text-textMain border border-slate-200/80 dark:border-slate-800 rounded-tl-none'
                }`}
              >
                {isUser ? (
                  <p className="whitespace-pre-wrap">{cleanContent}</p>
                ) : (
                  <div className="prose prose-xs dark:prose-invert max-w-none prose-p:my-1 prose-headings:my-1.5 prose-ul:my-1 prose-li:my-0.5">
                    <ReactMarkdown>{cleanContent}</ReactMarkdown>
                  </div>
                )}

                {sources.length > 0 && (
                  <div className="mt-2.5 pt-2 border-t border-slate-100 dark:border-slate-800/80 flex items-center gap-1.5 text-[10px] text-textMuted">
                    <DatabaseIcon className="w-3 h-3 text-primary shrink-0" />
                    <span className="truncate">Fuente: {sources.join(', ')}</span>
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {/* Typing indicator */}
        {isLoading && (
          <div className="flex flex-col gap-1 items-start">
            <div className="flex items-center gap-1.5 px-1">
              <div className="w-5 h-5 rounded-full bg-gradient-to-br from-primary to-indigo-600 flex items-center justify-center">
                <BrainIcon className="w-2.5 h-2.5 text-white" />
              </div>
              <span className="text-[10px] text-textMuted font-medium">BizLens AI · pensando...</span>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-4 py-3.5 rounded-2xl rounded-tl-sm shadow-sm">
              <div className="flex items-center gap-2">
                <div className="flex gap-1">
                  <span className="w-2 h-2 bg-indigo-400 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                  <span className="w-2 h-2 bg-indigo-400 rounded-full animate-bounce" style={{ animationDelay: '120ms' }} />
                  <span className="w-2 h-2 bg-indigo-400 rounded-full animate-bounce" style={{ animationDelay: '240ms' }} />
                </div>
                <span className="text-[11px] text-textMuted">Analizando tus datos...</span>
              </div>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* ── Input Area ── */}
      <div className="shrink-0 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 p-3">
        <div className="flex items-center gap-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20 transition-all">
          <textarea
            ref={inputRef}
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); }
            }}
            placeholder="Preguntá sobre producción, finanzas, operaciones..."
            rows={1}
            className="flex-1 bg-transparent border-none focus:outline-none focus:ring-0 resize-none text-sm text-textMain placeholder:text-slate-400 py-1 min-h-[28px] max-h-[100px]"
            style={{ fieldSizing: 'content' as any }}
          />
          <button
            onClick={() => handleSend()}
            disabled={isLoading || !input.trim()}
            className="p-2 bg-primary hover:bg-indigo-600 text-white rounded-lg transition-all disabled:opacity-40 disabled:cursor-not-allowed shadow-sm shrink-0"
          >
            <SendIcon className="w-3.5 h-3.5" />
          </button>
        </div>
        <p style={{ fontSize: '9px' }} className="text-center text-slate-400 mt-2 font-medium">
          BizLens AI · RAG sobre datos reales · Los resultados pueden variar
        </p>
      </div>
    </motion.aside>
  );
}