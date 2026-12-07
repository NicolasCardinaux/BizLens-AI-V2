import API_URL from '../config/api';
import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AppLayout } from '../components/AppLayout';
import {
  BrainIcon, ArrowLeftIcon, SendIcon, DatabaseIcon, UserIcon,
  Loader2Icon, Trash2Icon, SparklesIcon, MessageSquareIcon,
  ActivityIcon, TrendingUpIcon, PinIcon, PinOffIcon, MoreHorizontalIcon,
  PencilIcon, CheckIcon, XIcon, AlertTriangleIcon, PanelLeftIcon,
  PanelLeftCloseIcon, PanelLeftOpenIcon, SearchIcon, PlusIcon
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../components/Toast';

interface Message {
  id: number;
  role: 'user' | 'assistant';
  content: string;
}

interface ChatSession {
  id: number;
  title: string;
  is_pinned: boolean;
  created_at: string;
  updated_at: string;
}

const DEFAULT_MESSAGE: Message = {
  id: 1,
  role: 'assistant',
  content: '¡Hola! Soy **BizLens AI**. Estoy conectado a la información integral de tu empresa (Knowledge Base).\n\nPuedo ayudarte con diagnósticos avanzados, análisis profundo de datos, detección de cuellos de botella y proyecciones. ¿En qué te puedo ayudar hoy?'
};

const SUGGESTIONS = [
  { icon: <TrendingUpIcon className="w-4 h-4" />, text: "¿Cuál fue el margen de rentabilidad y los ingresos del último mes?" },
  { icon: <ActivityIcon className="w-4 h-4" />, text: "Analizar los niveles de merma y la eficiencia productiva (OEE)." },
  { icon: <MessageSquareIcon className="w-4 h-4" />, text: "Generar un diagnóstico automático de la situación de la empresa." },
];

export function ChatIAPage() {
  const navigate = useNavigate();
  const { id } = useParams();
  const { user, apiFetch, activeTenant } = useAuth();
  const { error } = useToast();
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<Message[]>([DEFAULT_MESSAGE]);
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [currentSessionId, setCurrentSessionId] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [sidebarWidth, setSidebarWidth] = useState(256);
  const [isResizing, setIsResizing] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Sidebar hover / context menu state
  const [hoveredSession, setHoveredSession] = useState<number | null>(null);
  const [menuOpenForSession, setMenuOpenForSession] = useState<number | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [editingSessionId, setEditingSessionId] = useState<number | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    fetchSessions();
  }, []);

  useEffect(() => {
    if (!isResizing) return;
    const handleMouseMove = (e: MouseEvent) => {
      let newWidth = e.clientX;
      if (newWidth < 200) newWidth = 200;
      if (newWidth > 600) newWidth = 600;
      setSidebarWidth(newWidth);
    };
    const handleMouseUp = () => {
      setIsResizing(false);
    };
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isResizing]);

  useEffect(() => {
    if (id) {
      loadSession(Number(id));
    } else {
      setCurrentSessionId(null);
      setMessages([DEFAULT_MESSAGE]);
    }
  }, [id]);

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  // Close menu when clicking outside
  useEffect(() => {
    const handler = () => setMenuOpenForSession(null);
    document.addEventListener('click', handler);
    return () => document.removeEventListener('click', handler);
  }, []);

  const fetchSessions = async () => {
    try {
      const res = await apiFetch(`${API_URL}/api/chat/sessions`);
      if (res.ok) setSessions(await res.json());
    } catch (e) {
      console.error(e);
    }
  };

  const loadSession = async (id: number) => {
    try {
      setIsLoading(true);
      const res = await apiFetch(`${API_URL}/api/chat/sessions/${id}/messages`);
      if (res.ok) {
        const data = await res.json();
        setCurrentSessionId(id);
        setMessages(data.length > 0
          ? data.map((m: any) => ({ id: m.id, role: m.role, content: m.content }))
          : [DEFAULT_MESSAGE]);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setIsLoading(false);
    }
  };

  const handleNewChat = () => {
    navigate('/chat-ia', { replace: true });
    setMenuOpenForSession(null);
  };

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  const handleSuggestionClick = (text: string) => setInput(text);

  const handleTogglePin = async (e: React.MouseEvent, sessionId: number) => {
    e.stopPropagation();
    
    const sessionToToggle = sessions.find(s => s.id === sessionId);
    if (sessionToToggle && !sessionToToggle.is_pinned) {
      const pinnedChats = sessions.filter(s => s.is_pinned);
      if (pinnedChats.length >= 7) {
        error('Límite alcanzado', 'Solo podés anclar hasta 7 chats. Para anclar otro, desanclá uno primero.');
        setMenuOpenForSession(null);
        return;
      }
    }
    try {
      const res = await apiFetch(`${API_URL}/api/chat/sessions/${sessionId}/pin`, {
        method: 'PUT'
      });
      if (res.ok) {
        await fetchSessions();
      }
    } catch (e) {
      console.error(e);
    }
    setMenuOpenForSession(null);
  };

  const handleDeleteSession = async (sessionId: number) => {
    try {
      await apiFetch(`${API_URL}/api/chat/sessions/${sessionId}`, {
        method: 'DELETE'
      });
      if (currentSessionId === sessionId) {
        navigate('/chat-ia', { replace: true });
      }
      setConfirmDeleteId(null);
      setMenuOpenForSession(null);
      await fetchSessions();
    } catch (e) {
      console.error(e);
    }
  };

  const handleStartRename = (e: React.MouseEvent, session: ChatSession) => {
    e.stopPropagation();
    setEditingSessionId(session.id);
    setEditingTitle(session.title);
    setMenuOpenForSession(null);
  };

  const handleSaveRename = async (sessionId: number) => {
    if (!editingTitle.trim()) return;
    try {
      await apiFetch(`${API_URL}/api/chat/sessions/${sessionId}/rename`, {
        method: 'PUT',
        body: JSON.stringify({ title: editingTitle })
      });
      setEditingSessionId(null);
      await fetchSessions();
    } catch (e) {
      console.error(e);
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
    return { cleanContent, sources };
  };

  const handleSend = async () => {
    if (!input.trim() || isLoading) return;
    const userMessage: Message = { id: Date.now(), role: 'user', content: input };
    const newMessages = [...messages, userMessage];
    setMessages(newMessages);
    setInput('');
    setIsLoading(true);

    try {
      const reqBody: any = { message: userMessage.content };
      if (currentSessionId) {
        reqBody.session_id = currentSessionId;
      } else {
        const chatHistory = newMessages.filter(m => m.id !== 1).map(m => ({ role: m.role, content: m.content }));
        reqBody.chat_history = chatHistory.slice(0, -1);
      }

      const res = await apiFetch(`${API_URL}/api/chat`, {
        method: 'POST',
        body: JSON.stringify(reqBody)
      });
      const data = await res.json();

      if (!currentSessionId && data.session_id) {
        navigate(`/chat-ia/${data.session_id}`, { replace: true });
        fetchSessions();
      }

      let finalContent = 'No recibí respuesta.';
      if (typeof data.response === 'string') {
        finalContent = data.response;
      } else if (data.response) {
        finalContent = JSON.stringify(data.response);
      }

      setMessages(prev => [...prev, { id: Date.now(), role: 'assistant', content: finalContent }]);
    } catch (err) {
      console.error(err);
      setMessages(prev => [...prev, { id: Date.now(), role: 'assistant', content: 'Hubo un error al contactar al servidor de IA. Verifica tu conexión.' }]);
    } finally {
      setIsLoading(false);
    }
  };

  const pinnedSessions = sessions.filter(s => s.is_pinned && s.title.toLowerCase().includes(searchQuery.toLowerCase()));
  const recentSessionsUnfiltered = sessions.filter(s => !s.is_pinned);
  const recentSessions = recentSessionsUnfiltered.filter(s => s.title.toLowerCase().includes(searchQuery.toLowerCase()));

  // Función para agrupar chats por fecha
  const groupSessionsByDate = (sessions: ChatSession[]) => {
    const groups: { [key: string]: ChatSession[] } = {
      'Hoy': [],
      'Ayer': [],
      'Últimos 7 días': [],
      'Últimos 30 días': [],
      'Más antiguos': []
    };

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    const last7Days = new Date(today);
    last7Days.setDate(last7Days.getDate() - 7);
    const last30Days = new Date(today);
    last30Days.setDate(last30Days.getDate() - 30);

    sessions.forEach(session => {
      const sessionDate = new Date(session.updated_at || session.created_at);
      sessionDate.setHours(0, 0, 0, 0);

      if (sessionDate.getTime() === today.getTime()) {
        groups['Hoy'].push(session);
      } else if (sessionDate.getTime() === yesterday.getTime()) {
        groups['Ayer'].push(session);
      } else if (sessionDate >= last7Days) {
        groups['Últimos 7 días'].push(session);
      } else if (sessionDate >= last30Days) {
        groups['Últimos 30 días'].push(session);
      } else {
        groups['Más antiguos'].push(session);
      }
    });

    return groups;
  };

  const groupedRecentSessions = groupSessionsByDate(recentSessions);

  const renderSessionItem = (session: ChatSession) => {
    const isActive = currentSessionId === session.id;
    const isEditing = editingSessionId === session.id;
    const isMenuOpen = menuOpenForSession === session.id;

    return (
      <div
        key={session.id}
        title={isSidebarCollapsed ? session.title : undefined}
        className={`group relative flex items-center gap-2 rounded-xl transition-all duration-150 cursor-pointer mx-2
          ${isSidebarCollapsed ? 'justify-center p-2 mb-1.5' : 'px-3 py-2 mb-1'}
          ${isActive
            ? 'bg-primary/10 text-primary font-semibold dark:bg-primary/20 dark:text-indigo-300'
            : 'text-textMuted hover:bg-slate-200/60 dark:hover:bg-slate-800/80 hover:text-textMain font-medium'
          }`}
        onMouseEnter={() => setHoveredSession(session.id)}
        onMouseLeave={() => { setHoveredSession(null); }}
        onClick={() => !isEditing && navigate(`/chat-ia/${session.id}`, { replace: true })}
      >
        {/* Pin indicator */}
        {!isSidebarCollapsed && session.is_pinned && (
          <PinIcon className="w-3 h-3 shrink-0 ml-3 text-slate-400 dark:text-slate-500" />
        )}

        {/* Title / Edit Input */}
        {isSidebarCollapsed ? (
          <div className="relative flex items-center justify-center p-1">
            <MessageSquareIcon className={`w-5 h-5 ${isActive ? 'text-primary' : 'text-slate-400'}`} />
            {session.is_pinned && <PinIcon className="w-2.5 h-2.5 absolute -top-1 -right-1 text-slate-400 dark:text-slate-500 fill-current" />}
          </div>
        ) : isEditing ? (
          <div className="flex-1 flex items-center gap-1 pl-3 py-1.5" onClick={e => e.stopPropagation()}>
            <input
              autoFocus
              value={editingTitle}
              onChange={e => setEditingTitle(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter') handleSaveRename(session.id);
                if (e.key === 'Escape') setEditingSessionId(null);
              }}
              className="flex-1 bg-white dark:bg-slate-900 border border-primary rounded-md px-2 py-0.5 text-xs text-textMain focus:outline-none focus:ring-1 focus:ring-primary"
            />
            <button onClick={() => handleSaveRename(session.id)} className="text-emerald-500 hover:text-emerald-600 p-0.5">
              <CheckIcon className="w-3.5 h-3.5" />
            </button>
            <button onClick={() => setEditingSessionId(null)} className="text-slate-400 hover:text-red-400 p-0.5">
              <XIcon className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <span className={`flex-1 text-xs truncate py-2.5 ${session.is_pinned ? '' : 'pl-3'}`}>
            {session.title}
          </span>
        )}

        {/* Hover Action Button */}
        {!isSidebarCollapsed && !isEditing && (hoveredSession === session.id || isMenuOpen) && (
          <button
            onClick={e => { e.stopPropagation(); setMenuOpenForSession(isMenuOpen ? null : session.id); }}
            className="shrink-0 mr-2 p-1 rounded-md hover:bg-slate-200 dark:hover:bg-slate-700 text-textMuted"
          >
            <MoreHorizontalIcon className="w-3.5 h-3.5" />
          </button>
        )}

        {/* Dropdown Menu */}
        {isMenuOpen && (
          <div
            className="absolute right-0 top-8 z-50 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl w-44 py-1 overflow-hidden"
            onClick={e => e.stopPropagation()}
          >
            <button
              onClick={e => handleTogglePin(e, session.id)}
              className="w-full flex items-center gap-2.5 px-3 py-2 text-xs text-textMuted hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-textMain transition-colors"
            >
              {session.is_pinned
                ? <><PinOffIcon className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" /> Desanclar</>
                : <><PinIcon className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" /> Anclar arriba</>
              }
            </button>
            <button
              onClick={e => handleStartRename(e, session)}
              className="w-full flex items-center gap-2.5 px-3 py-2 text-xs text-textMuted hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-textMain transition-colors"
            >
              <PencilIcon className="w-3.5 h-3.5 text-indigo-400" /> Renombrar
            </button>
            <div className="h-px bg-slate-100 dark:bg-slate-800 my-1" />
            {confirmDeleteId === session.id ? (
              <div className="px-3 py-2">
                <p className="text-[10px] text-red-500 font-bold mb-2 flex items-center gap-1">
                  <AlertTriangleIcon className="w-3 h-3" /> ¿Borrar este chat?
                </p>
                <div className="flex gap-1.5">
                  <button
                    onClick={() => handleDeleteSession(session.id)}
                    className="flex-1 bg-red-500 text-white text-[10px] font-bold py-1 rounded-md hover:bg-red-600 transition-colors"
                  >
                    Sí, borrar
                  </button>
                  <button
                    onClick={() => setConfirmDeleteId(null)}
                    className="flex-1 bg-slate-100 dark:bg-slate-800 text-textMuted text-[10px] font-bold py-1 rounded-md hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            ) : (
              <button
                onClick={e => { e.stopPropagation(); setConfirmDeleteId(session.id); }}
                className="w-full flex items-center gap-2.5 px-3 py-2 text-xs text-red-500 hover:bg-red-50 dark:hover:bg-red-500/10 transition-colors"
              >
                <Trash2Icon className="w-3.5 h-3.5" /> Eliminar
              </button>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="flex h-screen w-full bg-slate-100 dark:bg-background overflow-hidden">

      {/* ── Sidebar Historial ── */}
      <div 
        style={{ width: isSidebarCollapsed ? 80 : sidebarWidth }}
        className={`bg-white dark:bg-surface border-r border-slate-200 dark:border-border flex flex-col shrink-0 relative shadow-sm z-20 ${!isResizing ? 'transition-all duration-300' : ''}`}
      >
        {!isSidebarCollapsed && (
          <div
            onMouseDown={() => setIsResizing(true)}
            className="absolute top-0 right-0 w-1.5 h-full cursor-col-resize hover:bg-primary/50 z-50 transition-colors"
            style={{ transform: 'translateX(50%)' }}
          />
        )}
        {/* New Chat Button / Header */}
        <div className={`pt-3 pb-3 border-b border-slate-200 dark:border-border shrink-0 relative flex flex-col gap-2.5 ${isSidebarCollapsed ? 'px-2' : 'px-3'}`}>
          <div className="flex items-center justify-between gap-2">
            <div 
              onClick={() => {
                if (isSidebarCollapsed) {
                  setIsSidebarCollapsed(false);
                } else {
                  handleNewChat();
                }
              }}
              className={`flex items-center gap-2.5 font-semibold text-[13px] flex-1 ${isSidebarCollapsed ? 'cursor-pointer group relative justify-center py-2 text-textMuted hover:text-textMain' : 'px-3 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800/80 dark:hover:bg-slate-700/80 text-textMain border border-slate-200 dark:border-slate-700/60 rounded-xl transition-all duration-200 group cursor-pointer shadow-sm'}`}
              title={isSidebarCollapsed ? 'Abrir historial' : 'Nuevo chat'}
            >
              {isSidebarCollapsed ? (
                <div className="relative flex items-center justify-center">
                  <PlusIcon className="w-5 h-5 text-textMuted group-hover:opacity-0 transition-opacity" />
                  <PanelLeftOpenIcon className="w-5 h-5 text-textMain absolute opacity-0 group-hover:opacity-100 transition-opacity" />
                </div>
              ) : (
                <PlusIcon className="w-4 h-4 text-primary" />
              )}
              {!isSidebarCollapsed && <span className="truncate">Nuevo chat</span>}
            </div>

            {!isSidebarCollapsed && (
              <button 
                onClick={() => setIsSidebarCollapsed(true)}
                className="p-1.5 rounded-lg text-textMuted hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-textMain transition-colors shrink-0 group relative w-8 h-8 flex items-center justify-center"
                title="Cerrar historial"
              >
                <PanelLeftIcon className="w-5 h-5 absolute transition-opacity duration-200 group-hover:opacity-0" />
                <PanelLeftCloseIcon className="w-5 h-5 absolute opacity-0 transition-opacity duration-200 group-hover:opacity-100" />
              </button>
            )}
          </div>
          
          {/* Barra de búsqueda */}
          {!isSidebarCollapsed && (
            <div className="relative">
              <SearchIcon className="w-4 h-4 text-textMuted absolute left-3 top-1/2 -translate-y-1/2" />
              <input 
                type="text" 
                placeholder="Buscar chats..." 
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="w-full bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/60 focus:border-primary text-textMain text-xs rounded-xl py-2 pl-9 pr-3 transition-colors outline-none placeholder:text-textMuted/60"
              />
            </div>
          )}
        </div>

        {/* Sessions List */}
        <div className="flex-1 overflow-y-auto py-2 space-y-0.5 custom-scrollbar">
          {sessions.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-40 text-textMuted">
              <MessageSquareIcon className="w-8 h-8 mb-2 opacity-30" />
              {!isSidebarCollapsed && <p className="text-xs text-center opacity-50">No hay conversaciones aún.<br />Comenzá un nuevo chat.</p>}
            </div>
          ) : pinnedSessions.length === 0 && recentSessions.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-40 text-textMuted">
              <SearchIcon className="w-8 h-8 mb-2 opacity-30" />
              {!isSidebarCollapsed && <p className="text-xs text-center opacity-50">No se encontraron resultados.</p>}
            </div>
          ) : (
            <>
              {/* Pinned Section */}
              {pinnedSessions.length > 0 && (
                <div className="mb-4">
                  {isSidebarCollapsed ? (
                    <div className="w-4 h-px bg-slate-200 dark:bg-slate-700/50 mx-auto my-2" />
                  ) : (
                    <p className="text-[10px] font-bold text-textMuted dark:text-slate-400 tracking-wider py-1.5 mb-1 px-4 uppercase">
                      Anclados
                    </p>
                  )}
                  {pinnedSessions.map(renderSessionItem)}
                </div>
              )}

              {/* Recent Sections by Date */}
              {Object.entries(groupedRecentSessions).map(([groupName, groupSessions], index) => {
                if (groupSessions.length === 0) return null;
                return (
                  <div key={groupName} className="mb-4">
                    {isSidebarCollapsed ? (
                      // Añadir separador solo si hay secciones anteriores o si no es el primer grupo
                      (pinnedSessions.length > 0 || index > 0) && <div className="w-4 h-px bg-slate-200 dark:bg-slate-700/50 mx-auto my-2" />
                    ) : (
                      <p className="text-[10px] font-bold text-textMuted dark:text-slate-400 tracking-wider py-1.5 mb-1 px-4 uppercase">
                        {groupName}
                      </p>
                    )}
                    {groupSessions.map(renderSessionItem)}
                  </div>
                );
              })}
            </>
          )}
        </div>
      </div>

      {/* ── Chat Container ── */}
      <div className="flex-1 flex flex-col min-w-0 relative">
        {/* ── Header ── */}
        <header className="h-16 border-b border-slate-200 dark:border-border flex items-center justify-between px-6 shrink-0 bg-white dark:bg-surface shadow-sm z-10">
          <div className="flex items-center gap-3">
            <button
              onClick={() => navigate(-1)}
              className="p-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full transition-colors text-slate-500 hover:text-slate-700"
            >
              <ArrowLeftIcon className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 bg-gradient-to-br from-primary to-indigo-600 rounded-xl flex items-center justify-center shadow-md shadow-primary/20">
                <SparklesIcon className="w-5 h-5 text-white" />
              </div>
              <div>
                <h1 className="text-lg font-bold text-textMain leading-tight">BizLens AI Assistant</h1>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">RAG Engine Online</span>
                </div>
              </div>
            </div>
          </div>
        </header>

        {/* ── Chat Area ── */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 pb-[180px] custom-scrollbar">
          <div className="max-w-4xl mx-auto space-y-6">

            {messages.length === 1 && messages[0].id === 1 ? (
              <div className="relative flex flex-col items-center justify-center min-h-[65vh] text-center px-4 animate-[fadeIn_0.5s_ease-out_forwards]">
                {/* Glow Background */}
                <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[800px] h-[500px] bg-primary/20 blur-[120px] rounded-[100%] pointer-events-none opacity-60 dark:bg-primary/10"></div>
                
                <div className="relative z-10 w-16 h-16 rounded-2xl bg-gradient-to-br from-primary to-indigo-600 flex items-center justify-center text-white shadow-xl mb-6 transform transition-transform cursor-default ring-4 ring-primary/10">
                  <BrainIcon className="w-8 h-8" />
                </div>
                <h2 className="text-3xl sm:text-4xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-primary to-indigo-500 mb-4 tracking-tight">
                  ¿En qué deberíamos centrarnos hoy?
                </h2>
                <p className="text-base sm:text-lg text-textMuted max-w-2xl mx-auto mb-10 leading-relaxed">
                  Soy <strong className="text-textMain">BizLens AI</strong>. Estoy conectado a la información integral de tu empresa. <br className="hidden sm:block" />
                  Puedo ayudarte con diagnósticos avanzados, análisis profundo de datos, detección de cuellos de botella y proyecciones estratégicas para sacar el 100% de provecho a tu información.
                </p>
                
                <div className="w-full max-w-3xl">
                  <p className="text-xs font-bold text-textMuted uppercase tracking-wider mb-4 text-center">Ideas para empezar</p>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {SUGGESTIONS.map((sug, idx) => (
                      <button
                        key={idx}
                        onClick={() => handleSuggestionClick(sug.text)}
                        className="flex flex-col items-start gap-3 bg-white dark:bg-surface border border-slate-200 dark:border-slate-800 hover:border-primary/50 dark:hover:border-primary/50 hover:bg-slate-50 dark:hover:bg-slate-800/80 text-textMain p-5 rounded-2xl text-sm transition-all shadow-sm hover:shadow-md text-left group"
                      >
                        <div className="w-8 h-8 rounded-full bg-primary/10 text-primary flex items-center justify-center group-hover:scale-110 group-hover:bg-primary group-hover:text-white transition-all duration-300">
                          {sug.icon}
                        </div>
                        <span className="font-medium text-textMain/90 leading-snug">{sug.text}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              messages.map((msg) => {
                const { cleanContent, sources } = extractSources(msg.content);
                return (
                  <div key={msg.id} className={`flex gap-3 sm:gap-4 ${msg.role === 'user' ? 'justify-end' : ''}`}>
                    {msg.role === 'assistant' && (
                      <div className="w-10 h-10 rounded-full bg-gradient-to-br from-primary to-indigo-600 flex items-center justify-center text-white shrink-0 shadow-sm mt-1 border border-indigo-500/20">
                        <BrainIcon className="w-5 h-5" />
                      </div>
                    )}
                    <div className={`p-4 sm:p-5 rounded-2xl max-w-[85%] shadow-sm ${msg.role === 'user'
                      ? 'bg-primary text-white rounded-tr-none'
                      : 'bg-white dark:bg-surface border border-slate-200 dark:border-slate-800 text-textMain rounded-tl-none'
                      }`}>
                      <div className={`prose prose-sm sm:prose-base max-w-none ${msg.role === 'user' ? 'prose-invert' : 'dark:prose-invert'} prose-p:leading-relaxed prose-pre:bg-slate-800 prose-pre:text-slate-100 prose-a:text-primary`}>
                        <ReactMarkdown>{cleanContent}</ReactMarkdown>
                      </div>
                      {msg.role === 'assistant' && sources.length > 0 && (
                        <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-700/50 flex flex-wrap gap-2">
                          {sources.map((src, idx) => (
                            <div key={idx} className="inline-flex items-center gap-1.5 bg-indigo-50 dark:bg-indigo-500/10 border border-indigo-200 dark:border-indigo-500/20 text-indigo-700 dark:text-indigo-400 px-2.5 py-1 rounded-md text-[11px] font-bold shadow-sm">
                              <DatabaseIcon className="w-3 h-3" />
                              Fuente: {src}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                    {msg.role === 'user' && (
                      <div className="w-10 h-10 rounded-full bg-slate-200 dark:bg-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 shrink-0 border border-slate-300 dark:border-slate-600 mt-1">
                        <UserIcon className="w-5 h-5" />
                      </div>
                    )}
                  </div>
                );
              })
            )}

            {/* Typing Indicator */}
            {isLoading && (
              <div className="flex gap-4">
                <div className="w-10 h-10 rounded-full bg-gradient-to-br from-primary to-indigo-600 flex items-center justify-center text-white shrink-0 shadow-sm mt-1">
                  <SparklesIcon className="w-5 h-5 animate-pulse" />
                </div>
                <div className="bg-white dark:bg-surface border border-slate-200 dark:border-slate-800 p-5 rounded-2xl rounded-tl-none shadow-sm flex items-center gap-3">
                  <div className="flex gap-1.5">
                    <div className="w-2 h-2 rounded-full bg-indigo-400 animate-bounce" style={{ animationDelay: '0ms' }}></div>
                    <div className="w-2 h-2 rounded-full bg-indigo-400 animate-bounce" style={{ animationDelay: '150ms' }}></div>
                    <div className="w-2 h-2 rounded-full bg-indigo-400 animate-bounce" style={{ animationDelay: '300ms' }}></div>
                  </div>
                  <span className="text-sm font-medium text-slate-500 dark:text-slate-400 ml-2">Analizando base de conocimiento RAG...</span>
                </div>
              </div>
            )}

            {/* Removed old suggestions logic since they are now in the hero section */}

            <div className="h-40 shrink-0" />
            <div ref={messagesEndRef} />
          </div>
        </div>

        {/* ── Input Area ── */}
        <div className="absolute bottom-0 w-full p-4 sm:p-6 bg-gradient-to-t from-slate-50 via-slate-50 to-transparent dark:from-background dark:via-background shrink-0">
          <div className="max-w-4xl mx-auto relative bg-white dark:bg-surface rounded-2xl shadow-card border border-slate-200 dark:border-slate-700/60 p-2 flex items-end gap-2 focus-within:ring-2 focus-within:ring-primary/50 transition-all">
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSend();
                }
              }}
              placeholder="Preguntale a la base de datos de tu empresa..."
              className="w-full bg-transparent border-none focus:outline-none focus:ring-0 resize-none text-textMain placeholder:text-slate-400 p-3 min-h-[50px] max-h-[150px] text-sm"
              rows={input.split('\n').length > 1 ? Math.min(input.split('\n').length, 5) : 1}
            />
            <button
              onClick={handleSend}
              disabled={isLoading || !input.trim()}
              className="p-3 mb-1 mr-1 bg-primary text-white rounded-xl hover:bg-primary-hover transition-colors disabled:opacity-50 disabled:hover:bg-primary shrink-0 shadow-md"
            >
              <SendIcon className="w-5 h-5" />
            </button>
          </div>
          <p className="text-center text-[10px] text-textMuted mt-3 font-medium">
            BizLens AI utiliza recuperación aumentada (RAG) sobre PostgreSQL. Las respuestas pueden contener imprecisiones, verifica las métricas clave.
          </p>
        </div>
      </div>
    </div>
  );
}
