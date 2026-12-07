import API_URL from '../config/api';
import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppLayout } from '../components/AppLayout';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../components/Toast';
import { 
  CheckIcon, XIcon, RefreshCwIcon, FilterIcon, ShieldCheckIcon, 
  InfoIcon, FileSearchIcon, ClipboardCheckIcon, AlertTriangleIcon,
  CheckCircle2Icon, XCircleIcon, ChevronRightIcon, EyeIcon,
  FactoryIcon, DollarSignIcon, LayersIcon, DatabaseIcon,
  SparklesIcon, ArrowRightIcon, HelpCircleIcon, TrashIcon,
  UsersIcon, TrendingUpIcon, ChevronDownIcon, PencilIcon,
  FileBarChart2Icon, CalendarIcon, MoreVerticalIcon, TagIcon, HashIcon, Edit3Icon, TypeIcon
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

export function ValidacionPage() {
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [showRejectModal, setShowRejectModal] = useState(false);
  const [data, setData] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [tipo, setTipo] = useState<'operaciones' | 'finanzas' | 'rrhh' | 'asistencia' | 'ventas' | 'inventario' | 'logistica' | 'otro'>('operaciones');
  const [selectedSheet, setSelectedSheet] = useState<string>('todas');
  const [expandedRow, setExpandedRow] = useState<number | null>(null);
  const [destinoOverride, setDestinoOverride] = useState<Record<number, string>>({});
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [isSheetDropdownOpen, setIsSheetDropdownOpen] = useState(false);
  const [moduleCounts, setModuleCounts] = useState<Record<string, number>>({});
  const [initialLoad, setInitialLoad] = useState(true);
  
  const [showRenameModal, setShowRenameModal] = useState(false);
  const [newModuleName, setNewModuleName] = useState('');
  const [isRenaming, setIsRenaming] = useState(false);

  const { apiFetch, activeTenant } = useAuth();
  const { error: errorToast, success: successToast } = useToast();
  const navigate = useNavigate();

  const MODULES = [
    { id: 'operaciones',  label: 'Operaciones de Planta',         icon: FactoryIcon,    color: 'text-blue-500',    bg: 'bg-blue-50',    darkBg: 'dark:bg-blue-500/10' },
    { id: 'finanzas',     label: 'Finanzas y Costos',             icon: DollarSignIcon, color: 'text-green-500',   bg: 'bg-green-50',   darkBg: 'dark:bg-green-500/10' },
    { id: 'rrhh',         label: 'Recursos Humanos',              icon: UsersIcon,      color: 'text-indigo-500',  bg: 'bg-indigo-50',  darkBg: 'dark:bg-indigo-500/10' },
    { id: 'asistencia',   label: 'Control de Asistencia',         icon: ClipboardCheckIcon, color: 'text-rose-500',bg: 'bg-rose-50',    darkBg: 'dark:bg-rose-500/10' },
    { id: 'ventas',       label: 'Ventas y Marketing',            icon: TrendingUpIcon, color: 'text-orange-500',  bg: 'bg-orange-50',  darkBg: 'dark:bg-orange-500/10' },
    { id: 'inventario',   label: 'Inventario / Stock',            icon: LayersIcon,     color: 'text-amber-500',   bg: 'bg-amber-50',   darkBg: 'dark:bg-amber-500/10' },
    { id: 'logistica',    label: 'Logística / Distribución',      icon: DatabaseIcon,   color: 'text-teal-500',    bg: 'bg-teal-50',    darkBg: 'dark:bg-teal-500/10' },
    { id: 'otro',         label: 'Otros Módulos y Análisis',      icon: SparklesIcon,   color: 'text-purple-500',  bg: 'bg-purple-50',  darkBg: 'dark:bg-purple-500/10' },
  ];
  const currentModule = MODULES.find(m => m.id === tipo) || MODULES[0];
  const CurrentIcon = currentModule.icon;
  const isCoreModule = tipo === 'operaciones' || tipo === 'finanzas';

  const getStagingEndpoint = (t: string) => {
    if (t === 'operaciones' || t === 'finanzas') return t;
    return `otros/${t}`;
  };

  const fetchCounts = async () => {
    try {
      const res = await apiFetch(`${API_URL}/api/staging/counts`);
      if (res.ok) {
        const counts = await res.json();
        setModuleCounts(counts);
        return counts;
      }
      return {};
    } catch (e) {
      console.error(e);
      return {};
    }
  };

  const fetchData = async (currentTipo: string) => {
    try {
      const res = await apiFetch(`${API_URL}/api/staging/${getStagingEndpoint(currentTipo)}?limit=1000`);
      if (res.ok) {
        const json = await res.json();
        setData(Array.isArray(json) ? json : []);
      } else {
        setData([]);
      }
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    const init = async () => {
      setLoading(true);
      const counts = await fetchCounts();
      
      let activeTipo = tipo;
      if (initialLoad) {
        const firstModuleWithData = MODULES.find(m => counts[m.id] > 0);
        if (firstModuleWithData) {
          activeTipo = firstModuleWithData.id as any;
          setTipo(activeTipo);
        }
        setInitialLoad(false);
      }
      
      await fetchData(activeTipo);
      setLoading(false);
    };

    init();
    
    // Solo refrescamos counts (badges del sidebar) cada 15s para no interferir
    // con el flujo de aprobación/rechazo progresivo que maneja su propio estado
    const interval = setInterval(async () => {
      await fetchCounts();
    }, 15000);
    
    return () => clearInterval(interval);
  }, [tipo, initialLoad, activeTenant?.id, apiFetch]);

  // Marcar todas las notificaciones de auditoría como leídas cuando se entra a la sección
  useEffect(() => {
    apiFetch(`${API_URL}/api/notifications/read-all`, { method: 'POST' }).catch(() => {});
  }, [apiFetch]);

  const [approvingIds, setApprovingIds] = useState<number[]>([]);

  const handleAction = async (id: number, action: 'approve' | 'reject') => {
    setApprovingIds(prev => [...prev, id]);
    setTimeout(() => {
      setData(prev => prev.filter(r => r.id_carga !== id));
      setApprovingIds(prev => prev.filter(x => x !== id));
      setModuleCounts(prev => ({
        ...prev,
        [tipo]: Math.max(0, (prev[tipo] || 1) - 1),
      }));
    }, 150);

    try {
      const res = await apiFetch(`${API_URL}/api/staging/${tipo}/${id}/${action}`, {
        method: 'POST'
      });
      if (!res.ok) {
        fetchData(tipo);
        fetchCounts();
      }
    } catch (e) {
      console.error(e);
      fetchData(tipo);
      fetchCounts();
    }
  };

  const handleApproveAll = async () => {
    setShowConfirmModal(false);
    const rowsToApprove = [...filteredData];
    if (rowsToApprove.length === 0) return;

    const approvePromise = apiFetch(`${API_URL}/api/staging/${tipo}/bulk/approve`, { method: 'POST' });

    // Desaparición paulatina en escala / cascada fluida
    for (let i = 0; i < rowsToApprove.length; i++) {
      const targetId = rowsToApprove[i].id_carga;
      setApprovingIds(prev => [...prev, targetId]);

      await new Promise(r => setTimeout(r, 65));

      setData(prev => prev.filter(r => r.id_carga !== targetId));
      setModuleCounts(prev => ({
        ...prev,
        [tipo]: Math.max(0, (prev[tipo] || 1) - 1),
      }));
    }

    setApprovingIds([]);

    try {
      const res = await approvePromise;
      if (res.ok) {
        const json = await res.json();
        successToast('Lote Aprobado', json.message || 'Todos los registros fueron aprobados y migrados a los tableros.');
      } else {
        // Fallback uno a uno si bulk falló
        for (const row of rowsToApprove) {
          await apiFetch(`${API_URL}/api/staging/${tipo}/${row.id_carga}/approve`, { method: 'POST' });
        }
        successToast('Lote Aprobado', 'Registros procesados correctamente.');
      }
    } catch (e) {
      console.error(e);
      errorToast('Error', 'Fallo al aprobar el lote de registros.');
    } finally {
      fetchCounts();
      apiFetch(`${API_URL}/api/notifications/read-all`, { method: 'POST' }).catch(() => {});
    }
  };

  const handleRejectAll = async () => {
    setShowRejectModal(false);
    const pendingRows = [...filteredData];
    if (pendingRows.length === 0) return;

    for (const row of pendingRows) {
      setData(prev => prev.filter(r => r.id_carga !== row.id_carga));
      setModuleCounts(prev => ({
        ...prev,
        [tipo]: Math.max(0, (prev[tipo] || 1) - 1),
      }));

      apiFetch(`${API_URL}/api/staging/${tipo}/${row.id_carga}/reject`, { method: 'POST' }).catch(() => {});
      await new Promise(r => setTimeout(r, 50));
    }

    successToast('Lote Rechazado', 'Los registros fueron descartados del área de revisión.');
    fetchCounts();
    apiFetch(`${API_URL}/api/notifications/read-all`, { method: 'POST' }).catch(() => {});
  };

  const sheets = Array.from(new Set(data.map(d => d.atributos_extra?.origen_hoja || 'Desconocida')));
  
  const filteredData = data.filter(d => 
    selectedSheet === 'todas' || (d.atributos_extra?.origen_hoja === selectedSheet)
  );

  // Slug real del origen (ej: 'hoja1', 'asistencia_junio') — usado para renombrar el módulo correcto
  const currentOrigenSlug = (() => {
    const targetSheet = selectedSheet !== 'todas' ? selectedSheet : sheets[0];
    if (!targetSheet) return tipo;
    return targetSheet.toLowerCase().replace(/\s+/g, '_');
  })();

  const dynamicKeys = Array.from(new Set(
    filteredData.flatMap(d => Object.keys(d.atributos_extra || {}).filter(k => k !== 'origen_hoja' && !k.startsWith('_')))
  )).sort();

  const handleRenameModule = async () => {
    if (!newModuleName.trim()) return;
    setIsRenaming(true);
    try {
      const res = await apiFetch(`${API_URL}/api/dynamic/origenes/${encodeURIComponent(currentOrigenSlug)}/rename`, {
        method: 'PATCH',
        body: JSON.stringify({ nombre_display: newModuleName })
      });
      if (res.ok) {
        successToast('Módulo renombrado', 'El nombre del módulo se actualizó correctamente.');
        setShowRenameModal(false);
      } else {
        errorToast('Error al renombrar', 'Hubo un problema al intentar cambiar el nombre del módulo.');
      }
    } catch (e) {
      console.error(e);
      errorToast('Error de red', 'Error de conexión al intentar renombrar.');
    } finally {
      setIsRenaming(false);
    }
  };

  return (
    <AppLayout breadcrumb="Inicio / Auditoría de Ingesta" showChat={false}>
      <div className="flex flex-col gap-6 max-w-7xl mx-auto">
        <div>
          <div className="flex items-center gap-3 mb-1">
            <h1 className="text-2xl font-bold text-textMain">Auditoría y Validación</h1>
            <span className="bg-amber-50 text-amber-600 border border-amber-200 px-2.5 py-0.5 rounded-full text-[10px] font-bold tracking-wider flex items-center gap-1.5 uppercase">
              <span className="relative flex h-1.5 w-1.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-500 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-amber-500"></span>
              </span>
              En Vivo
            </span>
          </div>
          <p className="text-sm text-textMuted">Revisá y aprobá los datos cargados antes de que impacten en los reportes oficiales del dashboard.</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-white rounded-xl border border-slate-200 p-4 flex gap-3">
            <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600 h-fit"><FileSearchIcon className="w-5 h-5" /></div>
            <div>
              <h4 className="text-sm font-bold text-textMain mb-0.5">1. Revisá los datos</h4>
              <p className="text-xs text-textMuted leading-relaxed">Los registros cargados aparecen aquí como borrador. Verificá que sean correctos antes de aprobarlos.</p>
            </div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4 flex gap-3">
            <div className="p-2 rounded-lg bg-emerald-50 text-emerald-600 h-fit"><ClipboardCheckIcon className="w-5 h-5" /></div>
            <div>
              <h4 className="text-sm font-bold text-textMain mb-0.5">2. Aprobá o rechazá</h4>
              <p className="text-xs text-textMuted leading-relaxed">Podés aprobar o rechazar uno por uno, o usar las acciones masivas para toda la vista actual.</p>
            </div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4 flex gap-3">
            <div className="p-2 rounded-lg bg-sky-50 text-sky-600 h-fit"><SparklesIcon className="w-5 h-5" /></div>
            <div>
              <h4 className="text-sm font-bold text-textMain mb-0.5">3. Impacto automático</h4>
              <p className="text-xs text-textMuted leading-relaxed">Al aprobar, los datos se integran al dashboard, reportes y análisis de la empresa automáticamente.</p>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
          <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
            <div className="flex items-center gap-3 w-full lg:w-auto flex-wrap">
              <span className="text-xs text-textMuted font-semibold uppercase tracking-wider shrink-0">Módulo:</span>
              <div className="relative">
                <button
                  onClick={() => setIsDropdownOpen(!isDropdownOpen)}
                  className="flex items-center justify-between gap-3 bg-white dark:bg-surface border border-slate-200 dark:border-slate-700 hover:border-primary/50 text-sm text-textMain font-bold rounded-xl px-4 py-2.5 focus:outline-none focus:ring-2 focus:ring-primary/20 transition-all cursor-pointer shadow-sm min-w-[280px]"
                >
                  <div className="flex items-center gap-2">
                    <div className={`w-6 h-6 rounded-md flex items-center justify-center ${currentModule.bg} ${currentModule.darkBg} ${currentModule.color}`}>
                      <CurrentIcon className="w-3.5 h-3.5" />
                    </div>
                    <span>{currentModule.label}</span>
                    {moduleCounts[currentModule.id] > 0 && (
                      <span className="ml-1 px-1.5 py-0.5 bg-red-100 text-red-600 rounded text-[10px] font-bold">
                        {moduleCounts[currentModule.id]}
                      </span>
                    )}
                  </div>
                  <ChevronDownIcon className={`w-4 h-4 text-slate-400 transition-transform ${isDropdownOpen ? 'rotate-180' : ''}`} />
                </button>

                <AnimatePresence>
                  {isDropdownOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: -10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -10 }}
                      className="absolute z-50 top-full left-0 mt-2 w-full bg-white dark:bg-surface rounded-xl shadow-xl border border-slate-100 dark:border-slate-700 overflow-hidden"
                    >
                      {MODULES.map((mod) => {
                        const count = moduleCounts[mod.id] || 0;
                        return (
                          <button
                            key={mod.id}
                            onClick={() => {
                              setTipo(mod.id as any);
                              setSelectedSheet('todas');
                              setIsDropdownOpen(false);
                            }}
                            className={`w-full flex items-center justify-between px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors text-sm font-medium ${tipo === mod.id ? 'bg-primary/5 text-primary' : 'text-slate-600 dark:text-slate-300'}`}
                          >
                            <div className="flex items-center gap-3">
                              <div className={`w-6 h-6 rounded-md flex items-center justify-center ${mod.bg} ${mod.darkBg} ${mod.color}`}>
                                <mod.icon className="w-3.5 h-3.5" />
                              </div>
                              {mod.label}
                            </div>
                            {count > 0 ? (
                              <span className="px-2 py-0.5 bg-red-100 text-red-600 rounded-full text-xs font-bold">
                                {count}
                              </span>
                            ) : tipo === mod.id && (
                              <CheckIcon className="w-4 h-4 text-primary" />
                            )}
                          </button>
                        );
                      })}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
              {!isCoreModule && (
                <button
                  onClick={() => {
                    const humanName = currentOrigenSlug
                      .replace(/_/g, ' ')
                      .replace(/\b\w/g, (c: string) => c.toUpperCase());
                    setNewModuleName(humanName || currentModule.label);
                    setShowRenameModal(true);
                  }}
                  className="flex items-center gap-1.5 px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700/80 border border-slate-200 dark:border-slate-700 text-textMain rounded-xl text-xs font-bold transition-all shadow-sm shrink-0"
                  title="Cambiar o personalizar el nombre del módulo"
                >
                  <Edit3Icon className="w-3.5 h-3.5 text-primary" />
                  <span>Asignar / Renombrar Módulo</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-3 flex-wrap">
              <div className="relative">
                <button
                  onClick={() => setIsSheetDropdownOpen(!isSheetDropdownOpen)}
                  className="flex items-center justify-between gap-3 bg-white dark:bg-surface border border-slate-200 dark:border-slate-700 hover:border-primary/50 text-sm text-textMain font-bold rounded-xl px-4 py-2.5 focus:outline-none focus:ring-2 focus:ring-primary/20 transition-all cursor-pointer shadow-sm min-w-[200px]"
                >
                  <div className="flex items-center gap-2 text-primary">
                    <LayersIcon className="w-4 h-4" />
                    <span className="text-textMain">{selectedSheet === 'todas' ? 'Todas las hojas' : selectedSheet}</span>
                  </div>
                  <ChevronDownIcon className={`w-4 h-4 text-slate-400 transition-transform ${isSheetDropdownOpen ? 'rotate-180' : ''}`} />
                </button>

                <AnimatePresence>
                  {isSheetDropdownOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: -10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -10 }}
                      className="absolute z-50 top-full left-0 mt-2 w-full bg-white dark:bg-surface rounded-xl shadow-xl border border-slate-100 dark:border-slate-700 overflow-hidden"
                    >
                      <button
                        onClick={() => {
                          setSelectedSheet('todas');
                          setIsSheetDropdownOpen(false);
                        }}
                        className={`w-full flex items-center justify-between px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors text-sm font-medium ${selectedSheet === 'todas' ? 'bg-primary/5 text-primary' : 'text-slate-600 dark:text-slate-300'}`}
                      >
                        Todas las hojas
                        {selectedSheet === 'todas' && <CheckIcon className="w-4 h-4 text-primary" />}
                      </button>
                      {sheets.map(s => (
                        <button
                          key={s}
                          onClick={() => {
                            setSelectedSheet(s);
                            setIsSheetDropdownOpen(false);
                          }}
                          className={`w-full flex items-center justify-between px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors text-sm font-medium ${selectedSheet === s ? 'bg-primary/5 text-primary' : 'text-slate-600 dark:text-slate-300'}`}
                        >
                          {s}
                          {selectedSheet === s && <CheckIcon className="w-4 h-4 text-primary" />}
                        </button>
                      ))}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              <button 
                disabled={filteredData.length === 0} 
                onClick={() => setShowRejectModal(true)} 
                className="flex items-center gap-2 px-4 py-2 bg-white hover:bg-red-50 text-red-600 border border-red-200 font-medium rounded-xl text-sm transition-all disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <XCircleIcon className="w-4 h-4" /> Rechazar Vista
              </button>
              <button 
                disabled={filteredData.length === 0} 
                onClick={() => setShowConfirmModal(true)} 
                className="flex items-center gap-2 px-5 py-2 bg-primary hover:bg-primary-hover text-white font-medium rounded-xl text-sm transition-all shadow-md shadow-primary/20 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <CheckCircle2Icon className="w-4 h-4" /> Aprobar Vista ({filteredData.length})
              </button>
            </div>
          </div>
        </div>

        <div className={`rounded-xl p-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 border ${
          filteredData.length > 0 
            ? 'bg-amber-50/80 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30' 
            : 'bg-emerald-50/80 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30'
        }`}>
          <div className="flex items-center gap-3">
            <div className={`p-2.5 rounded-xl shrink-0 ${filteredData.length > 0 ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-600 dark:text-amber-400' : 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400'}`}>
              {filteredData.length > 0 
                ? <AlertTriangleIcon className="w-5 h-5" />
                : <ShieldCheckIcon className="w-5 h-5" />
              }
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <p className={`text-sm font-bold ${filteredData.length > 0 ? 'text-amber-900 dark:text-amber-200' : 'text-emerald-900 dark:text-emerald-200'}`}>
                  {filteredData.length > 0 
                    ? `${filteredData.length} registro${filteredData.length !== 1 ? 's' : ''} pendiente${filteredData.length !== 1 ? 's' : ''} de revisión`
                    : 'Sin registros pendientes — Todo al día'
                  }
                </p>
                {filteredData.length > 0 && (
                  <span className="text-[10px] font-bold bg-amber-200/60 dark:bg-amber-500/30 text-amber-800 dark:text-amber-300 px-2.5 py-0.5 rounded-full uppercase tracking-wider">
                    Pendiente
                  </span>
                )}
              </div>
              <p className={`text-xs mt-0.5 ${filteredData.length > 0 ? 'text-amber-700 dark:text-amber-300/80' : 'text-emerald-700 dark:text-emerald-300/80'}`}>
                {filteredData.length > 0 
                  ? `Hoja analizada: ${selectedSheet === 'todas' ? 'Todas' : selectedSheet}`
                  : 'No hay datos en borrador esperando aprobación. Los reportes están actualizados.'
                }
              </p>
            </div>
          </div>

          {filteredData.length > 0 && (
            isCoreModule ? (
              <div className="flex items-center gap-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-2 px-3.5 shadow-sm">
                <div className={`w-7 h-7 rounded-lg flex items-center justify-center ${currentModule.bg} ${currentModule.darkBg} ${currentModule.color}`}>
                  <CurrentIcon className="w-4 h-4" />
                </div>
                <div className="text-left">
                  <span className="text-[10px] font-bold text-textMuted uppercase tracking-wider block leading-none">Destino Fijo del Sistema</span>
                  <span className="text-xs font-bold text-textMain">
                    {tipo === 'operaciones' ? 'Dashboard Central & Operaciones' : 'Panel de Finanzas & Costos'}
                  </span>
                </div>
                <span className="ml-2 text-[10px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 px-2 py-0.5 rounded-full">
                  Fijo / Nativo
                </span>
              </div>
            ) : (
              <div className="flex items-center gap-2 bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-500/30 rounded-xl p-2 px-3 shadow-sm w-full md:w-auto justify-between md:justify-start">
                <div className="flex items-center gap-2">
                  <div className={`w-6 h-6 rounded-md flex items-center justify-center ${currentModule.bg} ${currentModule.darkBg} ${currentModule.color}`}>
                    <CurrentIcon className="w-3.5 h-3.5" />
                  </div>
                  <div className="text-left">
                    <span className="text-[10px] font-semibold text-textMuted uppercase block leading-none">Módulo de Destino</span>
                    <span className="text-xs font-bold text-textMain">{currentModule.label}</span>
                  </div>
                </div>
                <button
                  onClick={() => {
                    const humanName = currentOrigenSlug
                      .replace(/_/g, ' ')
                      .replace(/\b\w/g, (c: string) => c.toUpperCase());
                    setNewModuleName(humanName || currentModule.label);
                    setShowRenameModal(true);
                  }}
                  className="ml-3 px-3 py-1.5 bg-primary/10 hover:bg-primary/20 text-primary rounded-lg text-xs font-bold transition-colors flex items-center gap-1.5 shrink-0 shadow-sm"
                  title="Cambiar el nombre con el que se guardará este módulo"
                >
                  <Edit3Icon className="w-3.5 h-3.5" />
                  <span>Asignar Nombre</span>
                </button>
              </div>
            )
          )}
        </div>

        {filteredData.length > 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <DatabaseIcon className="w-4 h-4 text-primary" />
                <h3 className="text-sm font-bold text-textMain uppercase tracking-wider">Registros en Borrador</h3>
              </div>
              <p className="text-xs text-textMuted">
                {dynamicKeys.length > 0 && (
                  <span className="bg-indigo-50 text-indigo-600 px-2 py-0.5 rounded-full font-medium mr-2">
                    +{dynamicKeys.length} columnas extra
                  </span>
                )}
                Haz clic en una fila para ver los datos adicionales
              </p>
            </div>

            {loading && data.length === 0 && (
              <div className="flex items-center justify-center py-16">
                <RefreshCwIcon className="w-8 h-8 text-primary animate-spin" />
              </div>
            )}

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              <AnimatePresence mode="popLayout">
                {filteredData.map((row, idx) => {
                  const isExpanded = expandedRow === row.id_carga;
                  const hasExtras = dynamicKeys.length > 0;
                  const isApproving = approvingIds.includes(row.id_carga);

                  return (
                    <motion.div 
                      key={row.id_carga}
                      layout
                      initial={{ opacity: 0, y: 12, scale: 0.98 }}
                      animate={{ 
                        opacity: 1, 
                        y: 0, 
                        scale: 1,
                        backgroundColor: isApproving ? 'rgba(16, 185, 129, 0.12)' : 'transparent' 
                      }}
                      exit={{ 
                        opacity: 0, 
                        x: 60, 
                        scale: 0.92,
                        height: 0,
                        transition: { duration: 0.3, ease: 'easeOut' }
                      }}
                      className="group overflow-hidden"
                    >
                      <div 
                        className={`flex items-center gap-4 px-5 py-3.5 transition-colors cursor-pointer ${
                          isExpanded 
                            ? 'bg-indigo-50/50 dark:bg-indigo-900/20' 
                            : isApproving
                            ? 'bg-emerald-50/60 dark:bg-emerald-950/40'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                        }`}
                        onClick={() => setExpandedRow(isExpanded ? null : row.id_carga)}
                      >
                        <span className="text-xs text-textMuted font-mono w-6 text-center shrink-0">{idx + 1}</span>

                        <div className="flex-1 grid grid-cols-1 sm:grid-cols-4 gap-3 min-w-0">
                          <div>
                            <p className="text-[10px] text-textMuted uppercase font-semibold tracking-wider mb-0.5">Hoja</p>
                            <p className="text-sm font-medium text-textMain truncate">{row.atributos_extra?.origen_hoja || 'Desconocida'}</p>
                          </div>
                          <div>
                            <p className="text-[10px] text-textMuted uppercase font-semibold tracking-wider mb-0.5">Fecha</p>
                            <p className="text-sm font-bold text-textMain">{row.fecha_operacion || '-'}</p>
                          </div>
                          <div>
                            <p className="text-[10px] text-textMuted uppercase font-semibold tracking-wider mb-0.5">
                              {tipo === 'operaciones' ? 'Máquina / Producto' : tipo === 'finanzas' ? 'Producto' : 'Entidad'}
                            </p>
                            <p className="text-sm font-bold text-textMain truncate">
                              {tipo === 'operaciones' ? (row.maquina || '-') : tipo === 'finanzas' ? (row.producto || '-') : (row.entidad_principal || '-')}
                            </p>
                          </div>
                          <div>
                            <p className="text-[10px] text-textMuted uppercase font-semibold tracking-wider mb-0.5">
                              {tipo === 'operaciones' ? 'Mermas' : tipo === 'finanzas' ? 'Costo / Venta' : 'Valor'}
                            </p>
                            {tipo === 'operaciones' ? (
                              <p className={`text-sm font-bold ${(row.cantidad_merma || 0) > 0 ? 'text-red-600' : 'text-emerald-600'}`}>
                                {row.cantidad_merma || 0} unidades
                              </p>
                            ) : tipo === 'finanzas' ? (
                              <p className="text-sm font-bold text-textMain">
                                ${row.costo_material || 0} / ${row.precio_venta || 0}
                              </p>
                            ) : (
                              <p className="text-sm font-bold text-textMain">
                                {row.valor_principal !== null ? row.valor_principal : '-'}
                              </p>
                            )}
                          </div>
                        </div>

                        {hasExtras && (
                          <ChevronRightIcon className={`w-4 h-4 text-slate-300 transition-transform shrink-0 ${isExpanded ? 'rotate-90 text-primary' : ''}`} />
                        )}

                        <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                          <button 
                            onClick={() => handleAction(row.id_carga, 'approve')} 
                            className="p-2 rounded-lg text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 border border-transparent hover:border-emerald-200 dark:hover:border-emerald-800 transition-all" 
                            title="Aprobar registro"
                          >
                            <CheckCircle2Icon className="w-5 h-5"/>
                          </button>
                          <button 
                            onClick={() => handleAction(row.id_carga, 'reject')} 
                            className="p-2 rounded-lg text-red-500 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/30 border border-transparent hover:border-red-200 dark:hover:border-red-900/50 transition-all" 
                            title="Rechazar registro"
                          >
                            <XCircleIcon className="w-5 h-5"/>
                          </button>
                        </div>
                      </div>

                      <AnimatePresence>
                        {isExpanded && (
                          <motion.div
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: 'auto', opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            transition={{ duration: 0.2 }}
                            className="overflow-hidden"
                          >
                            <div className="px-5 pb-4 pt-1 ml-10 space-y-3">
                              {hasExtras && (
                                <div>
                                  <p className="text-[10px] text-indigo-600 dark:text-indigo-400 uppercase font-bold tracking-wider mb-2 flex items-center gap-1.5">
                                    <LayersIcon className="w-3 h-3" />
                                    Datos Adicionales del Registro
                                  </p>
                                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                                    {dynamicKeys.map(k => {
                                      const val = row.atributos_extra?.[k];
                                      const isEmpty = val === undefined || val === null || val === '';
                                      const displayVal = typeof val === 'object' && val !== null ? JSON.stringify(val) : String(val);
                                      return (
                                        <div key={k} className="bg-white dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/50 rounded-lg p-2.5">
                                          <p className="text-[10px] text-textMuted uppercase font-semibold tracking-wider mb-0.5 truncate">{k}</p>
                                          <p className={`text-sm font-medium truncate ${isEmpty ? 'text-slate-300 italic' : 'text-textMain'}`}>
                                            {isEmpty ? 'Sin dato' : displayVal}
                                          </p>
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            </div>

            <div className="bg-slate-50 p-4 border-t border-slate-200 flex items-center justify-between">
              <p className="text-sm text-textMuted">
                Mostrando <span className="font-bold text-primary">{filteredData.length}</span> registros 
                {selectedSheet !== 'todas' && <> de la hoja <span className="font-bold text-textMain">{selectedSheet}</span></>}
              </p>
              <div className="flex items-center gap-2">
                <button 
                  disabled={filteredData.length === 0} 
                  onClick={() => setShowRejectModal(true)} 
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/30 border border-red-200 dark:border-red-900/50 rounded-lg transition-all disabled:opacity-40"
                >
                  <XCircleIcon className="w-3.5 h-3.5" /> Rechazar todos
                </button>
                <button 
                  disabled={filteredData.length === 0} 
                  onClick={() => setShowConfirmModal(true)} 
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-primary hover:bg-primary-hover rounded-lg transition-all shadow-sm disabled:opacity-40"
                >
                  <CheckCircle2Icon className="w-3.5 h-3.5" /> Aprobar todos
                </button>
              </div>
            </div>
          </div>
        ) : !loading ? (
          <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
            <div className="w-16 h-16 bg-emerald-50 rounded-2xl flex items-center justify-center mx-auto mb-4">
              <ShieldCheckIcon className="w-8 h-8 text-emerald-500" />
            </div>
            <h3 className="text-lg font-bold text-textMain mb-2">Sin registros pendientes</h3>
            <p className="text-sm text-textMuted max-w-md mx-auto mb-6">
              No hay datos en borrador para el módulo de <strong>{currentModule.label}</strong>. 
              Cuando se carguen nuevos datos desde la sección de Ingesta, aparecerán aquí para su revisión.
            </p>
            <div className="flex items-center justify-center gap-3">
              <div className="bg-slate-50 border border-slate-200 rounded-lg px-4 py-2 text-xs text-textMuted flex items-center gap-2">
                <RefreshCwIcon className="w-3.5 h-3.5 text-primary animate-spin" />
                Actualizando automáticamente cada 4 segundos
              </div>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-center py-16">
            <RefreshCwIcon className="w-8 h-8 text-primary animate-spin" />
          </div>
        )}

        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="flex items-center gap-2 mb-3">
            <HelpCircleIcon className="w-4 h-4 text-primary" />
            <h3 className="text-sm font-bold text-textMain">¿Cómo funciona la auditoría?</h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <div className="flex items-start gap-2">
                <CheckCircle2Icon className="w-4 h-4 text-emerald-500 mt-0.5 shrink-0" />
                <p className="text-xs text-textMuted leading-relaxed"><strong className="text-textMain">Aprobar:</strong> Los datos pasan al sistema oficial. Se procesan los vectores de IA y se actualizan el dashboard, operaciones y reportes financieros.</p>
              </div>
              <div className="flex items-start gap-2">
                <XCircleIcon className="w-4 h-4 text-red-400 mt-0.5 shrink-0" />
                <p className="text-xs text-textMuted leading-relaxed"><strong className="text-textMain">Rechazar:</strong> Los datos se eliminan permanentemente del borrador. No impactan ningún indicador ni reporte. Esta acción no se puede deshacer.</p>
              </div>
            </div>
            <div className="space-y-2">
              <div className="flex items-start gap-2">
                <LayersIcon className="w-4 h-4 text-indigo-500 mt-0.5 shrink-0" />
                <p className="text-xs text-textMuted leading-relaxed"><strong className="text-textMain">Filtro por hoja:</strong> Si el archivo tenía múltiples pestañas, podés filtrar y aprobar/rechazar por hoja individual.</p>
              </div>
              <div className="flex items-start gap-2">
                <EyeIcon className="w-4 h-4 text-sky-500 mt-0.5 shrink-0" />
                <p className="text-xs text-textMuted leading-relaxed"><strong className="text-textMain">Datos extra:</strong> Hacé clic en cualquier fila para expandir y ver todas las columnas adicionales sin necesidad de scroll horizontal.</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <AnimatePresence>
        {showConfirmModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4" onClick={() => setShowConfirmModal(false)}>
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="p-6 bg-gradient-to-br from-emerald-500 to-teal-600">
                <div className="w-12 h-12 bg-white/20 backdrop-blur-sm rounded-xl flex items-center justify-center mb-3">
                  <CheckCircle2Icon className="w-6 h-6 text-white" />
                </div>
                <h3 className="text-xl font-bold text-white mb-1">¿Confirmar Aprobación Masiva?</h3>
                <p className="text-emerald-100 text-sm">
                  Se aprobarán los <strong className="text-white">{filteredData.length} registros</strong> de la hoja <strong className="text-white">{selectedSheet === 'todas' ? 'todas las hojas' : selectedSheet}</strong>.
                </p>
              </div>
              <div className="p-5 bg-slate-50">
                <div className="bg-white border border-emerald-100 rounded-lg p-3 flex items-start gap-2 mb-4">
                  <InfoIcon className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
                  <p className="text-xs text-emerald-700 leading-relaxed">Los datos aprobados se integrarán al dashboard oficial, se procesarán los vectores de IA y pasarán a formar parte de los indicadores de la empresa.</p>
                </div>
              </div>
              <div className="px-5 pb-5 bg-slate-50 flex items-center justify-end gap-3">
                <button onClick={() => setShowConfirmModal(false)} className="px-4 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-200 bg-slate-100 rounded-xl transition-colors">Cancelar</button>
                <button onClick={handleApproveAll} className="px-5 py-2.5 text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl transition-colors shadow-md flex items-center gap-2">
                  {loading ? <RefreshCwIcon className="w-4 h-4 animate-spin" /> : <CheckCircle2Icon className="w-4 h-4" />}
                  Confirmar Aprobación
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showRejectModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4" onClick={() => setShowRejectModal(false)}>
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="p-6 bg-gradient-to-br from-rose-500 to-red-600">
                <div className="w-12 h-12 bg-white/20 backdrop-blur-sm rounded-xl flex items-center justify-center mb-3">
                  <XCircleIcon className="w-6 h-6 text-white" />
                </div>
                <h3 className="text-xl font-bold text-white mb-1">¿Rechazar toda la vista?</h3>
                <p className="text-rose-100 text-sm">
                  Se eliminarán los <strong className="text-white">{filteredData.length} registros</strong> de la hoja <strong className="text-white">{selectedSheet === 'todas' ? 'todas las hojas' : selectedSheet}</strong>.
                </p>
              </div>
              <div className="p-5 bg-slate-50">
                <div className="bg-white border border-red-100 rounded-lg p-3 flex items-start gap-2 mb-4">
                  <AlertTriangleIcon className="w-4 h-4 text-red-600 mt-0.5 shrink-0" />
                  <p className="text-xs text-red-700 leading-relaxed"><strong>Esta acción no se puede deshacer.</strong> Los registros serán eliminados definitivamente del borrador y no impactarán ningún reporte ni indicador.</p>
                </div>
              </div>
              <div className="px-5 pb-5 bg-slate-50 flex items-center justify-end gap-3">
                <button onClick={() => setShowRejectModal(false)} className="px-4 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-200 bg-slate-100 rounded-xl transition-colors">Cancelar</button>
                <button onClick={handleRejectAll} className="px-5 py-2.5 text-sm font-medium text-white bg-red-600 hover:bg-red-700 rounded-xl transition-colors shadow-md flex items-center gap-2">
                  {loading ? <RefreshCwIcon className="w-4 h-4 animate-spin" /> : <XCircleIcon className="w-4 h-4" />}
                  Eliminar Registros
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showRenameModal && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm"
              onClick={() => setShowRenameModal(false)}
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              className="relative bg-white dark:bg-surface rounded-2xl shadow-xl border border-slate-200 dark:border-slate-700 w-full max-w-md overflow-hidden"
            >
              <div className="p-6">
                <div className="w-12 h-12 bg-indigo-100 dark:bg-indigo-500/20 text-indigo-600 dark:text-indigo-400 rounded-xl flex items-center justify-center mb-4">
                  <TypeIcon className="w-6 h-6" />
                </div>
                <h3 className="text-lg font-bold text-textMain mb-2">Renombrar Módulo</h3>
                <p className="text-sm text-textMuted mb-5">
                  El nombre que elijas será el que vean todos los usuarios en el panel de Módulos una vez aprobados los datos.
                </p>
                
                <div className="mb-4">
                  <label className="block text-xs font-bold text-textMuted uppercase tracking-wider mb-2">Nombre del Módulo</label>
                  <input
                    type="text"
                    value={newModuleName}
                    onChange={e => setNewModuleName(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-textMain text-sm rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-primary/20 font-medium"
                    placeholder="Ej: RRHH Asistencia, Ventas Mayoristas..."
                    autoFocus
                  />
                </div>

                <div className="mb-6">
                  <label className="block text-[11px] font-semibold text-textMuted mb-2">Sugerencias rápidas:</label>
                  <div className="flex flex-wrap gap-1.5">
                    {['Recursos Humanos', 'Control de Asistencia', 'Ventas y Marketing', 'Inventario / Stock', 'Logística y Envíos', 'Finanzas y Costos', 'Operaciones de Planta'].map((sug, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => setNewModuleName(sug)}
                        className={`text-xs px-2.5 py-1 rounded-lg border transition-all ${
                          newModuleName === sug
                            ? 'bg-primary text-white border-primary font-bold shadow-sm'
                            : 'bg-slate-50 dark:bg-slate-800 text-textMuted border-slate-200 dark:border-slate-700 hover:text-textMain hover:bg-slate-100 dark:hover:bg-slate-700'
                        }`}
                      >
                        {sug}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex justify-end gap-3">
                  <button
                    onClick={() => setShowRenameModal(false)}
                    className="px-5 py-2.5 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-xl transition-colors"
                  >
                    Cancelar
                  </button>
                  <button
                    onClick={handleRenameModule}
                    disabled={isRenaming || !newModuleName.trim()}
                    className="px-5 py-2.5 text-sm font-medium bg-primary hover:bg-primary-hover text-white rounded-xl shadow-md shadow-primary/20 transition-colors flex items-center gap-2 disabled:opacity-50"
                  >
                    {isRenaming ? <RefreshCwIcon className="w-4 h-4 animate-spin" /> : <CheckCircle2Icon className="w-4 h-4" />}
                    Guardar Nombre
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </AppLayout>
  );
}