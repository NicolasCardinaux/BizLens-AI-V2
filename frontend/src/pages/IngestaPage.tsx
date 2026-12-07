import API_URL from '../config/api';
import React, { useState, useRef, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { AppLayout } from '../components/AppLayout';
import { useAuth } from '../contexts/AuthContext';
import { FloatingTooltip } from '../components/ui';
import {
  UploadCloudIcon,
  ActivityIcon,
  FileSpreadsheetIcon,
  CheckCircle2Icon,
  AlertCircleIcon,
  RefreshCwIcon,
  StopCircleIcon,
  PlayIcon,
  SettingsIcon,
  InfoIcon,
  SparklesIcon,
  ShieldCheckIcon,
  BookOpenIcon,
  ColumnsIcon,
  LayersIcon,
  BrainIcon,
  ArrowRightIcon,
  ClipboardListIcon,
  LightbulbIcon,
  DatabaseIcon,
  FileTextIcon,
  ChevronRightIcon,
  HelpCircleIcon,
  TableIcon,
  SearchIcon,
  XIcon,
  ChevronDownIcon,
  FactoryIcon,
  DollarSignIcon,
  PackageIcon,
  ClockIcon,
  TrendingUpIcon,
  UsersIcon,
  SlidersIcon,
  AlertTriangleIcon
} from 'lucide-react';

export function IngestaPage() {
  const { apiFetch, activeTenant } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const fileInputRef = useRef<HTMLInputElement>(null);
  
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fileCategory, setFileCategory] = useState<string>('');
  const [categoryError, setCategoryError] = useState(false);
  const [isCategoryMenuOpen, setIsCategoryMenuOpen] = useState(false);
  const categoryRef = useRef<HTMLDivElement>(null);

  // ── Guardrail: estado de parámetros por categoría ────────────────────────
  const [paramStatus, setParamStatus] = useState<Record<string, { has_active_params: boolean; active_count: number }>>({});
  const [guardrailDismissed, setGuardrailDismissed] = useState(false);
  const [expandedLogs, setExpandedLogs] = useState<Record<number, boolean>>({});
  const toggleLog = (id: number) => setExpandedLogs(prev => ({ ...prev, [id]: !prev[id] }));


  // Si llegamos desde Módulos Empresariales, abrir el file picker automáticamente
  useEffect(() => {
    const state = location.state as { autoOpenFilePicker?: boolean } | null;
    if (state?.autoOpenFilePicker) {
      // Pequeño delay para que el DOM esté listo
      const t = setTimeout(() => {
        fileInputRef.current?.click();
        // Limpiar el state para que no vuelva a dispararse
        window.history.replaceState({}, '');
      }, 300);
      return () => clearTimeout(t);
    }
  }, [location.state]);
  
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (categoryRef.current && !categoryRef.current.contains(event.target as Node)) {
        setIsCategoryMenuOpen(false);
      }
    }
    if (isCategoryMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isCategoryMenuOpen]);

  // ── Fetch de estado de parámetros al cambiar categoría (Guardrail real) ──
  useEffect(() => {
    if (!fileCategory) { setParamStatus({}); return; }
    setGuardrailDismissed(false);
    apiFetch(`${API_URL}/api/parametros/status-by-category`)
      .then(r => r.ok ? r.json() : {})
      .then(d => setParamStatus(d || {}))
      .catch(() => setParamStatus({}));
  }, [fileCategory]);

  // Mapeo de label de categoría → slug de categoría en parámetros
  const categoryToParamSlug = (label: string): string => {
    if (label.includes('Productivo') || label.includes('Planta')) return 'produccion';
    if (label.includes('Financiero') || label.includes('Contable')) return 'financiero';
    if (label.includes('Recursos Humanos')) return 'rrhh';
    if (label.includes('Asistencia') || label.includes('Personal')) return 'asistencia';
    if (label.includes('Ventas') || label.includes('Marketing')) return 'ventas';
    if (label.includes('Inventario') || label.includes('Stock')) return 'inventario';
    if (label.includes('Logística') || label.includes('Distribución')) return 'logistica';
    return 'custom';
  };

  const currentParamSlug = categoryToParamSlug(fileCategory);
  const categoryHasParams = paramStatus[currentParamSlug]?.has_active_params ?? true;
  const showGuardrailBanner = fileCategory && !categoryHasParams && !guardrailDismissed;

  const categories = [
    { label: 'Productivo / Planta', icon: FactoryIcon, color: 'text-indigo-500', bg: 'bg-indigo-50 dark:bg-indigo-500/10' },
    { label: 'Financiero / Contable', icon: DollarSignIcon, color: 'text-emerald-500', bg: 'bg-emerald-50 dark:bg-emerald-500/10' },
    { label: 'Recursos Humanos', icon: UsersIcon, color: 'text-blue-500', bg: 'bg-blue-50 dark:bg-blue-500/10' },
    { label: 'Asistencia / Personal', icon: UsersIcon, color: 'text-cyan-500', bg: 'bg-cyan-50 dark:bg-cyan-500/10' },
    { label: 'Ventas y Marketing', icon: TrendingUpIcon, color: 'text-orange-500', bg: 'bg-orange-50 dark:bg-orange-500/10' },
    { label: 'Inventario / Stock', icon: LayersIcon, color: 'text-amber-500', bg: 'bg-amber-50 dark:bg-amber-500/10' },
    { label: 'Logística / Distribución', icon: DatabaseIcon, color: 'text-teal-500', bg: 'bg-teal-50 dark:bg-teal-500/10' },
    { label: 'Otro...', icon: SparklesIcon, color: 'text-purple-500', bg: 'bg-purple-50 dark:bg-purple-500/10' }
  ];

  const formatCleanFilename = (filename: string) => {
    if (!filename) return '';
    let clean = filename;
    // Eliminar prefijos de UUIDs múltiples o anidados (ej. 05d6429b-2293-4aa7-8a25-954a99842dbf_)
    const uuidRegex = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}_/i;
    while (uuidRegex.test(clean)) {
      clean = clean.replace(uuidRegex, '');
    }
    // Eliminar timestamps o hashes numéricos al inicio
    clean = clean.replace(/^\d{10,15}_/, '');
    // Eliminar tags de módulo del inicio si vinieran en el nombre: [Modulo]
    clean = clean.replace(/^\[.*?\]\s*/, '');
    return clean;
  };

  // Estado persistente
  const [activeUpload, setActiveUpload] = useState<any>(() => {
    const saved = localStorage.getItem('bizlens_upload');
    if (saved) {
      const parsed = JSON.parse(saved);
      // Revertir estados asíncronos si se recarga o se navega a otra pantalla
      // También invalidamos si es de una versión vieja que no guardaba temp_filename
      if (parsed.status === 'processing' || !parsed.temp_filename) {
        return null;
      }
      return parsed;
    }
    return null;
  });

  const [recentFiles, setRecentFiles] = useState<any[]>([]);
  const [dataSummary, setDataSummary] = useState<any>(null);

  const fetchRecentFiles = async () => {
    try {
      const res = await apiFetch(`${API_URL}/api/archivos?limit=3`);
      if (res.ok) {
        const data = await res.json();
        setRecentFiles(data);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const fetchDataSummary = async () => {
    try {
      const res = await apiFetch(`${API_URL}/api/data/summary-counts`);
      if (res.ok) {
        setDataSummary(await res.json());
      }
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    fetchRecentFiles();
    fetchDataSummary();
  }, [activeTenant?.id, apiFetch]);

  // Polling automático mientras haya tareas en procesamiento
  useEffect(() => {
    const hasActive = recentFiles.some(f => f.estado === 'PROCESANDO' || f.estado === 'EN COLA');
    if (!hasActive) return;

    const interval = setInterval(() => {
      fetchRecentFiles();
      fetchDataSummary();
    }, 2500);

    return () => clearInterval(interval);
  }, [recentFiles, activeTenant?.id, apiFetch]);

  // Memoria Global de Columnas
  const [globalColumnMemory, setGlobalColumnMemory] = useState<Record<string, string>>(() => {
    const mem = localStorage.getItem('bizlens_column_memory');
    return mem ? JSON.parse(mem) : {};
  });

  // Guardar activeUpload en localStorage
  useEffect(() => {
    if (activeUpload) {
      localStorage.setItem('bizlens_upload', JSON.stringify(activeUpload));
    } else {
      localStorage.removeItem('bizlens_upload');
    }
  }, [activeUpload]);

  // Selección de hojas
  const [selectedSheets, setSelectedSheets] = useState<string[]>(() => {
    const saved = localStorage.getItem('bizlens_selected_sheets');
    return saved ? JSON.parse(saved) : [];
  });
  useEffect(() => {
    localStorage.setItem('bizlens_selected_sheets', JSON.stringify(selectedSheets));
  }, [selectedSheets]);

  // Mapeo anidado: Hoja -> (Columna -> Contexto)
  const [sheetColumnMapping, setSheetColumnMapping] = useState<Record<string, Record<string, string>>>(() => {
    const saved = localStorage.getItem('bizlens_sheet_mapping');
    return saved ? JSON.parse(saved) : {};
  });
  useEffect(() => {
    localStorage.setItem('bizlens_sheet_mapping', JSON.stringify(sheetColumnMapping));
  }, [sheetColumnMapping]);

  const [globalContext, setGlobalContext] = useState(() => {
    return localStorage.getItem('bizlens_global_context') || '';
  });
  useEffect(() => {
    localStorage.setItem('bizlens_global_context', globalContext);
  }, [globalContext]);


  useEffect(() => {
    if (location.state?.draftId) {
      const draftId = location.state.draftId;
      // Limpiar el estado para evitar re-loops
      navigate('/ingesta', { replace: true, state: {} });
      
      const loadDraft = async () => {
        try {
          setUploading(true);
          setError(null);
          setActiveUpload(null);
          setSelectedSheets([]);
          setSheetColumnMapping({});

          const res = await apiFetch(`${API_URL}/api/files/prepare_draft/${draftId}`);
          if (!res.ok) throw new Error("Error al cargar el borrador");
          
          const data = await res.json();
          const initialActiveUpload = {
            draft_id: draftId,
            filename: data.original_filename,
            temp_filename: data.temp_filename,
            sheets: data.sheets,
            status: 'pre_processing', // Auto-start preprocessing!
            message: data.message
          };
          
          setActiveUpload(initialActiveUpload);
          setSelectedSheets(data.sheets);

          // Now call preprocess immediately
          const processRes = await apiFetch(`${API_URL}/api/preprocess_sheets`, {
            method: 'POST',
            body: JSON.stringify({
              temp_filename: data.temp_filename,
              sheets: data.sheets
            })
          });
          const processData = await processRes.json();
          if (!processRes.ok) throw new Error(processData.detail || 'Error al preprocesar borrador');

          const initialMapping: Record<string, Record<string, string>> = {};
          Object.entries(processData.sheet_columns as Record<string, string[]>).forEach(([sheet, cols]) => {
            initialMapping[sheet] = {};
            cols.forEach(col => {
              if (globalColumnMemory[col]) {
                initialMapping[sheet][col] = globalColumnMemory[col];
              }
            });
          });
          
          setSheetColumnMapping(initialMapping);

          setActiveUpload((prev: any) => prev ? ({
            ...prev,
            status: 'mapping',
            sheet_columns: processData.sheet_columns
          }) : null);
          
          if (processData.proposed_global_context) {
            setGlobalContext(`[Borrador] ` + processData.proposed_global_context);
          } else {
            setGlobalContext(`[Borrador] `);
          }
          
        } catch (e: any) {
          setError(e.message);
          setActiveUpload((prev: any) => prev ? {...prev, status: 'pending_selection'} : null);
        } finally {
          setUploading(false);
        }
      };

      loadDraft();
    }
  }, [location.state, apiFetch, activeTenant?.id]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      if (!fileCategory) {
        setCategoryError(true);
        setError('Por favor, seleccione una categoría antes de subir el archivo.');
        setIsCategoryMenuOpen(true);
        document.getElementById('category-selector')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        if (fileInputRef.current) fileInputRef.current.value = '';
        return;
      }

      const file = e.target.files[0];
      setUploading(true);
      setError(null);
      setActiveUpload(null);
      setSelectedSheets([]);
      setSheetColumnMapping({});
      
      const formData = new FormData();
      formData.append('file', file);

      
      try {
        const response = await apiFetch(`${API_URL}/api/upload`, {
          method: 'POST',
          body: formData,
        });
        
        const data = await response.json();
        if (!response.ok) throw new Error(data.detail || 'Error al subir archivo');
        
        setActiveUpload({
          filename: file.name,
          temp_filename: data.temp_filename,
          sheets: data.sheets,
          status: 'pending_selection',
          message: data.message
        });
        
        if (data.sheets) {
          setSelectedSheets(data.sheets);
        }
        
      } catch (err: any) {
        setError(err.message);
      } finally {
        setUploading(false);
      }
    }
  };

  const handlePreprocess = () => {
    if (selectedSheets.length === 0) return;
    setActiveUpload((prev: any) => ({...prev, status: 'pre_processing'}));
    setError(null);
  };

  const isPreProcessing = useRef(false);

  useEffect(() => {
    if (activeUpload?.status === 'pre_processing' && !isPreProcessing.current) {
      isPreProcessing.current = true;
      
      const runPreprocess = async () => {
        try {
          const response = await fetch(`${API_URL}/api/preprocess_sheets`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              temp_filename: activeUpload.temp_filename,
              sheets: selectedSheets
            })
          });
          const data = await response.json();
          if (!response.ok) throw new Error(data.detail || 'Error al preprocesar');
          
          const initialMapping: Record<string, Record<string, string>> = {};
          
          Object.entries(data.sheet_columns as Record<string, string[]>).forEach(([sheet, cols]) => {
            initialMapping[sheet] = {};
            cols.forEach(col => {
              if (globalColumnMemory[col]) {
                initialMapping[sheet][col] = globalColumnMemory[col];
              }
            });
          });
          
          setSheetColumnMapping(initialMapping);

          setActiveUpload((prev: any) => ({
            ...prev,
            status: 'mapping',
            sheet_columns: data.sheet_columns
          }));
          
          if (data.proposed_global_context) {
            setGlobalContext(`[Categoría: ${fileCategory}] ` + data.proposed_global_context);
          } else {
            setGlobalContext(`[Categoría: ${fileCategory}] `);
          }
        } catch (err: any) {
          setError(err.message);
          setActiveUpload((prev: any) => ({...prev, status: 'pending_selection'}));
        } finally {
          isPreProcessing.current = false;
        }
      };

      runPreprocess();
    }
  }, [activeUpload?.status]);

  const handleMappingChange = (sheet: string, column: string, value: string) => {
    setSheetColumnMapping(prev => {
      const newMapping = { ...prev };
      if (!newMapping[sheet]) newMapping[sheet] = {};
      
      if (!value.trim()) {
        delete newMapping[sheet][column];
      } else {
        newMapping[sheet][column] = value;
      }
      return newMapping;
    });

    if (value.trim()) {
      setGlobalColumnMemory(prev => {
        const newMem = { ...prev, [column]: value };
        localStorage.setItem('bizlens_column_memory', JSON.stringify(newMem));
        return newMem;
      });
    }
  };

  const [isSubmitting, setIsSubmitting] = useState(false);

  const startProcessing = async () => {
    if (!activeUpload || selectedSheets.length === 0 || isSubmitting) return;
    
    // Validar categoría obligatoria
    if (!fileCategory) {
      setCategoryError(true);
      setError('Por favor, seleccione la categoría correspondiente a este archivo antes de iniciar la extracción.');
      document.getElementById('category-selector-mapping')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    setCategoryError(false);
    
    try {
      setIsSubmitting(true);
      setError(null);
      const response = await apiFetch(`${API_URL}/api/process_sheets`, {
        method: 'POST',
        body: JSON.stringify({
          temp_filename: activeUpload.temp_filename,
          sheets: selectedSheets,
          sheet_column_mapping: Object.keys(sheetColumnMapping).length > 0 ? sheetColumnMapping : undefined,
          global_context: globalContext.trim() || undefined,
          draft_id: activeUpload.draft_id || undefined,
          file_hash: activeUpload.file_hash || undefined,
          modulo: fileCategory,
        })
      });
      
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || 'Error al iniciar proceso');
      
      // Éxito: resetear formulario y refrescar ingestas recientes
      setActiveUpload(null);
      setSelectedSheets([]);
      setSheetColumnMapping({});
      setGlobalContext('');
      setError(null);
      setIsSubmitting(false);
      
      // Refrescar inmediatamente y luego en 2s para mostrar EN COLA
      fetchRecentFiles();
      setTimeout(fetchRecentFiles, 2000);
      
      // Scroll suave hacia la sección de ingestas recientes
      setTimeout(() => {
        document.getElementById('ingestas-recientes')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 400);
      
    } catch (err: any) {
      setError(err.message);
      setIsSubmitting(false);
    }
  };


  // Polling for processing status in recent files
  useEffect(() => {
    let interval: ReturnType<typeof setInterval>;
    const isWorking = recentFiles.some(f => f.estado === 'PROCESANDO' || f.estado === 'EN COLA');
    
    if (isWorking) {
      interval = setInterval(() => {
        fetchRecentFiles();
        fetchDataSummary();
      }, 3000);
    }
    
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [recentFiles]);

  const cancelProcessing = async () => {
    try {
      await apiFetch(`${API_URL}/api/upload/cancel`, { method: 'POST' });
      setActiveUpload((prev: any) => ({
        ...prev,
        status: 'canceled',
        message: 'Proceso cancelado por el usuario.'
      }));
    } catch (err: any) {
      setError(err.message);
    }
  };

  const toggleSheet = (sheet: string) => {
    setSelectedSheets(prev => 
      prev.includes(sheet) ? prev.filter(s => s !== sheet) : [...prev, sheet]
    );
  };

  // Stepper
  const getStep = () => {
    if (!activeUpload) return 0;
    if (activeUpload.status === 'pending_selection') return 1;
    if (activeUpload.status === 'pre_processing') return 1;
    if (activeUpload.status === 'mapping') return 2;
    if (activeUpload.status === 'processing') return 3;
    if (activeUpload.status === 'completed') return 4;
    if (activeUpload.status === 'canceled') return 0;
    return 0;
  };
  const currentStep = getStep();

  const steps = [
    { num: 1, label: 'Subir Archivo', icon: <UploadCloudIcon className="w-4 h-4" /> },
    { num: 2, label: 'Seleccionar Hojas', icon: <LayersIcon className="w-4 h-4" /> },
    { num: 3, label: 'Contextualizar', icon: <BrainIcon className="w-4 h-4" /> },
    { num: 4, label: 'Procesar con IA', icon: <SparklesIcon className="w-4 h-4" /> },
  ];

  return (
    <AppLayout breadcrumb="Inicio / Ingesta de Datos" showChat={false}>
      <div className="max-w-5xl mx-auto flex flex-col gap-8 pb-10">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-textMain">Ingesta de Datos</h1>
            <p className="text-sm text-textMuted mt-1">Cargue sus archivos Excel o CSV. La inteligencia artificial los analizará y estructurará automáticamente.</p>
          </div>
          <button 
            onClick={() => navigate('/validacion')}
            className="flex items-center gap-2 px-4 py-2.5 bg-white border border-slate-200 text-textMain rounded-xl text-sm font-medium hover:bg-slate-50 hover:border-slate-300 shadow-sm transition-all"
          >
            <ClipboardListIcon className="w-4 h-4 text-primary" /> Auditar Borradores
          </button>
        </div>

        {/* Stepper Progress */}
        {activeUpload && activeUpload.status !== 'canceled' && (
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
            <div className="flex items-center justify-between">
              {steps.map((step, i) => (
                <React.Fragment key={step.num}>
                  <div className="flex items-center gap-2">
                    <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold transition-all ${
                      currentStep >= step.num ? 'bg-primary text-white shadow-md shadow-primary/20' :
                      'bg-slate-100 text-slate-400'
                    }`}>
                      {currentStep > step.num ? <CheckCircle2Icon className="w-4 h-4" /> : step.icon}
                    </div>
                    <span className={`text-xs font-medium hidden sm:block ${currentStep >= step.num ? 'text-primary' : 'text-textMuted'}`}>{step.label}</span>
                  </div>
                  {i < steps.length - 1 && (
                    <div className={`flex-1 h-0.5 mx-3 rounded-full transition-all ${currentStep > step.num ? 'bg-primary' : 'bg-slate-200'}`}></div>
                  )}
                </React.Fragment>
              ))}
            </div>
          </div>
        )}

        {/* Datos en el Sistema - Summary Widget */}
        {!activeUpload && dataSummary && (
          <div className="bg-white dark:bg-surface border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
            <div className="flex items-center gap-2 mb-4">
              <DatabaseIcon className="w-5 h-5 text-primary" />
              <h3 className="text-sm font-bold text-textMain">Datos en el Sistema</h3>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div className="bg-indigo-50 dark:bg-indigo-500/10 border border-indigo-100 dark:border-indigo-500/20 rounded-xl p-3">
                <div className="flex items-center gap-2 mb-1">
                  <FactoryIcon className="w-4 h-4 text-indigo-500" />
                  <span className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 uppercase">Producción</span>
                </div>
                <p className="text-lg font-bold text-textMain">{(dataSummary.produccion?.total || 0).toLocaleString()}</p>
                <p className="text-[10px] text-textMuted">{dataSummary.produccion?.ultima_fecha ? `Último: ${dataSummary.produccion.ultima_fecha}` : 'Sin datos'}</p>
              </div>
              <div className="bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-100 dark:border-emerald-500/20 rounded-xl p-3">
                <div className="flex items-center gap-2 mb-1">
                  <DollarSignIcon className="w-4 h-4 text-emerald-500" />
                  <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 uppercase">Finanzas</span>
                </div>
                <p className="text-lg font-bold text-textMain">{(dataSummary.finanzas?.total || 0).toLocaleString()}</p>
                <p className="text-[10px] text-textMuted">{dataSummary.finanzas?.ultima_fecha ? `Último: ${dataSummary.finanzas.ultima_fecha}` : 'Sin datos'}</p>
              </div>
              <div className="bg-amber-50 dark:bg-amber-500/10 border border-amber-100 dark:border-amber-500/20 rounded-xl p-3">
                <div className="flex items-center gap-2 mb-1">
                  <ClipboardListIcon className="w-4 h-4 text-amber-500" />
                  <span className="text-[11px] font-bold text-amber-600 dark:text-amber-400 uppercase">Staging</span>
                </div>
                <p className="text-lg font-bold text-textMain">{((dataSummary.staging_operaciones || 0) + (dataSummary.staging_finanzas || 0)).toLocaleString()}</p>
                <p className="text-[10px] text-textMuted">Pendientes de auditoría</p>
              </div>
              <div className="bg-violet-50 dark:bg-violet-500/10 border border-violet-100 dark:border-violet-500/20 rounded-xl p-3">
                <div className="flex items-center gap-2 mb-1">
                  <PackageIcon className="w-4 h-4 text-violet-500" />
                  <span className="text-[11px] font-bold text-violet-600 dark:text-violet-400 uppercase">Otros</span>
                </div>
                <p className="text-lg font-bold text-textMain">{(dataSummary.otros || 0).toLocaleString()}</p>
                <p className="text-[10px] text-textMuted">RRHH, Ventas, etc.</p>
              </div>
            </div>
          </div>
        )}

        {/* Guía Rápida */}
        {!activeUpload && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-gradient-to-br from-indigo-50 to-violet-50 dark:from-indigo-500/10 dark:to-violet-500/10 border border-indigo-100 dark:border-indigo-500/20 rounded-xl p-5 transition-all hover:shadow-md">
              <div className="flex items-center gap-3 mb-3">
                <div className="p-2 rounded-lg bg-indigo-100 dark:bg-indigo-500/20 text-indigo-600 dark:text-indigo-400"><FileSpreadsheetIcon className="w-5 h-5" /></div>
                <h3 className="font-bold text-sm text-textMain">Formatos Aceptados</h3>
              </div>
              <p className="text-xs text-textMuted leading-relaxed">Archivos <span className="font-bold text-indigo-600 dark:text-indigo-400">.xlsx</span>, <span className="font-bold text-indigo-600 dark:text-indigo-400">.xls</span> y <span className="font-bold text-indigo-600 dark:text-indigo-400">.csv</span>. Puede contener múltiples pestañas con datos de producción, costos, ventas, etc.</p>
            </div>
            <div className="bg-gradient-to-br from-emerald-50 to-teal-50 dark:from-emerald-500/10 dark:to-teal-500/10 border border-emerald-100 dark:border-emerald-500/20 rounded-xl p-5 transition-all hover:shadow-md">
              <div className="flex items-center gap-3 mb-3">
                <div className="p-2 rounded-lg bg-emerald-100 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400"><BrainIcon className="w-5 h-5" /></div>
                <h3 className="font-bold text-sm text-textMain">Análisis con IA</h3>
              </div>
              <p className="text-xs text-textMuted leading-relaxed">Gemini analizará cada columna del archivo para estructurar los datos automáticamente. Usted puede contextualizar las columnas para mayor precisión.</p>
            </div>
            <div className="bg-gradient-to-br from-amber-50 to-orange-50 dark:from-amber-500/10 dark:to-orange-500/10 border border-amber-100 dark:border-amber-500/20 rounded-xl p-5 transition-all hover:shadow-md">
              <div className="flex items-center gap-3 mb-3">
                <div className="p-2 rounded-lg bg-amber-100 dark:bg-amber-500/20 text-amber-600 dark:text-amber-400"><ShieldCheckIcon className="w-5 h-5" /></div>
                <h3 className="font-bold text-sm text-textMain">Auditoría Previa</h3>
              </div>
              <p className="text-xs text-textMuted leading-relaxed">Antes de guardarse definitivamente, todos los datos pasan por una etapa de <span className="font-bold text-amber-700 dark:text-amber-500">borrador</span> para que usted los valide y apruebe manualmente.</p>
            </div>
          </div>
        )}

        {/* Selección de Categoría y Dropzone */}
        <div className="flex flex-col gap-4">
          {!activeUpload && (
            <div className="bg-white border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm flex flex-col sm:flex-row items-center gap-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
                  <LayersIcon className="w-5 h-5 text-primary" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-textMain">Categoría del Archivo</h3>
                  <p className="text-xs text-textMuted">Indique qué tipo de datos contiene el Excel</p>
                </div>
              </div>
              
                <div id="category-selector" className="sm:ml-auto w-full sm:w-64 relative" ref={categoryRef}>
                  <button 
                    onClick={() => setIsCategoryMenuOpen(!isCategoryMenuOpen)}
                    className={`w-full flex items-center justify-between bg-slate-50 hover:bg-slate-100 border text-sm rounded-xl px-4 py-2.5 focus:outline-none focus:ring-1 transition-all shadow-sm ${
                      categoryError && !fileCategory
                        ? 'border-red-400 focus:border-red-500 focus:ring-red-200 animate-pulse'
                        : 'border-slate-200 focus:border-primary focus:ring-primary text-textMain'
                    }`}
                  >
                    {fileCategory ? (
                      <span className="truncate font-medium">{fileCategory}</span>
                    ) : (
                      <span className="truncate text-textMuted italic">Seleccionar categoría... *</span>
                    )}
                    <ChevronDownIcon className={`w-4 h-4 text-slate-400 transition-transform shrink-0 ml-2 ${isCategoryMenuOpen ? 'rotate-180' : ''}`} />
                  </button>
                  {categoryError && !fileCategory && (
                    <p className="text-xs text-red-500 mt-1 font-medium">Requerido antes de procesar</p>
                  )}
                
                  <AnimatePresence>
                    {isCategoryMenuOpen && (
                      <motion.div
                        initial={{ opacity: 0, y: 10, scale: 0.95 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 10, scale: 0.95 }}
                        transition={{ duration: 0.15 }}
                        className="absolute right-0 top-12 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl z-50 p-2 w-full sm:w-72"
                      >
                        {categories.map((cat, i) => (
                          <button
                            key={i}
                            onClick={() => { setFileCategory(cat.label); setIsCategoryMenuOpen(false); setCategoryError(false); }}
                            className={`w-full flex items-center gap-3 text-left text-sm px-3 py-2 rounded-lg transition-all font-medium ${fileCategory === cat.label ? 'bg-primary/10 text-primary dark:bg-primary/20' : 'hover:bg-slate-50 dark:hover:bg-slate-800 text-textMain'}`}
                          >
                            <cat.icon className={`w-4 h-4 shrink-0 ${cat.color}`} />
                            <span className="truncate">{cat.label}</span>
                          </button>
                        ))}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
            </div>

          )}

          {/* Dropzone Premium */}
          {!activeUpload && (
            <div 
              onClick={() => {
                if (!fileCategory) {
                  setCategoryError(true);
                  setError('Por favor, seleccione una categoría arriba antes de subir el archivo.');
                  setIsCategoryMenuOpen(true);
                  document.getElementById('category-selector')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                  return;
                }
                fileInputRef.current?.click();
              }}
              className={`border-2 border-dashed ${uploading ? 'border-primary bg-primary/5' : 'border-slate-300 dark:border-slate-600 bg-gradient-to-b from-white to-slate-50 dark:from-surface dark:to-background'} rounded-2xl p-10 flex flex-col items-center justify-center text-center hover:bg-indigo-50/30 hover:border-primary/50 transition-all cursor-pointer group relative overflow-hidden`}
            >
              <input type="file" ref={fileInputRef} onChange={handleFileChange} className="hidden" accept=".csv, application/vnd.openxmlformats-officedocument.spreadsheetml.sheet, application/vnd.ms-excel" />
            
            {/* Decorative circles */}
            <div className="absolute -top-10 -right-10 w-40 h-40 bg-primary/5 rounded-full opacity-0 group-hover:opacity-100 transition-opacity"></div>
            <div className="absolute -bottom-10 -left-10 w-32 h-32 bg-primary/5 rounded-full opacity-0 group-hover:opacity-100 transition-opacity"></div>
            
            <div className="w-16 h-16 bg-primary/10 rounded-2xl flex items-center justify-center mb-5 group-hover:scale-110 transition-transform relative z-10">
              {uploading ? <RefreshCwIcon className="w-7 h-7 text-primary animate-spin" /> : <UploadCloudIcon className="w-7 h-7 text-primary" />}
            </div>
            <h3 className="text-lg font-bold text-textMain mb-1 relative z-10">
              {uploading ? 'Subiendo y detectando pestañas...' : 'Arrastre sus archivos aquí o haga clic'}
            </h3>
            <p className="text-sm text-textMuted mb-6 max-w-md relative z-10">El sistema detectará automáticamente las pestañas y columnas del archivo para que usted elija qué procesar.</p>
            <button className="bg-primary text-white font-medium px-6 py-2.5 rounded-xl hover:bg-primary-hover shadow-md shadow-primary/20 transition-all relative z-10" disabled={uploading}>
              <span className="flex items-center gap-2"><SearchIcon className="w-4 h-4" /> Explorar archivos</span>
            </button>
              <p className="text-[11px] text-textMuted mt-3 relative z-10">Máximo 50MB • Excel (.xlsx, .xls) o CSV</p>
            </div>
          )}
        </div>

        {/* Resultados Persistentes */}
        {(activeUpload || error) && (
        <div>
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <DatabaseIcon className="w-5 h-5 text-primary" />
              <h2 className="text-lg font-bold text-textMain">Procesamiento Activo</h2>
            </div>
            {activeUpload && <button onClick={() => setActiveUpload(null)} className="text-xs font-medium text-slate-400 hover:text-slate-600 bg-slate-100 px-3 py-1 rounded-full transition-all">Limpiar</button>}
          </div>

          <div className="space-y-4">
            {/* ESTADO 1: Selección de Hojas */}
            {activeUpload && activeUpload.status === 'pending_selection' && (
              <div className="bg-white border border-slate-200 shadow-sm rounded-xl p-6">
                <div className="flex items-center gap-3 mb-4">
                  <div className="p-2 rounded-lg bg-primary/10"><FileSpreadsheetIcon className="w-5 h-5 text-primary" /></div>
                  <div>
                    <h4 className="font-bold text-textMain">{activeUpload.filename}</h4>
                    <p className="text-xs text-textMuted">Archivo subido correctamente</p>
                  </div>
                </div>

                <div className="bg-indigo-50 border border-indigo-100 rounded-lg p-4 mb-5">
                  <div className="flex items-start gap-2">
                    <InfoIcon className="w-4 h-4 text-indigo-500 mt-0.5 shrink-0" />
                    <p className="text-xs text-indigo-700 leading-relaxed"><strong>Paso 1:</strong> Seleccione las hojas (pestañas) del Excel que contienen los datos que desea cargar al sistema. Luego presione "Pre-procesar" para que la IA analice las columnas.</p>
                  </div>
                </div>

                <p className="text-xs font-semibold text-textMuted uppercase tracking-wider mb-3">Hojas Detectadas</p>
                <div className="flex flex-wrap gap-2 mb-6">
                  {activeUpload.sheets?.map((sheet: string) => (
                    <button
                      key={sheet}
                      onClick={() => toggleSheet(sheet)}
                      className={`px-4 py-2 text-sm rounded-xl border font-medium transition-all flex items-center gap-2 ${
                        selectedSheets.includes(sheet) 
                        ? 'bg-primary/10 border-primary text-primary shadow-sm' 
                        : 'bg-slate-50 border-slate-200 text-slate-500 hover:bg-slate-100 hover:border-slate-300'
                      }`}
                    >
                      <TableIcon className="w-3.5 h-3.5" />
                      {sheet}
                      {selectedSheets.includes(sheet) && <CheckCircle2Icon className="w-3.5 h-3.5" />}
                    </button>
                  ))}
                </div>

                {/* Categoría / Módulo de Destino */}
                <div className="mb-6 p-4 bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 rounded-xl">
                  <div className="flex items-center justify-between gap-2 mb-2.5">
                    <div className="flex items-center gap-2">
                      <LayersIcon className="w-4 h-4 text-primary" />
                      <label className="text-xs font-bold text-textMain uppercase tracking-wider">
                        Módulo / Categoría de Destino <span className="text-red-500 font-bold">*</span>
                      </label>
                    </div>
                    {fileCategory ? (
                      <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 px-2 py-0.5 rounded-md flex items-center gap-1">
                        <CheckCircle2Icon className="w-3 h-3" /> {fileCategory}
                      </span>
                    ) : (
                      <span className="text-[11px] font-bold text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/10 px-2 py-0.5 rounded-md">
                        Seleccione una categoría
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {categories.map((cat, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => {
                          setFileCategory(cat.label);
                          setCategoryError(false);
                          setError(null);
                        }}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-all ${
                          fileCategory === cat.label
                            ? 'bg-primary text-white border-primary font-bold shadow-sm shadow-primary/20'
                            : 'bg-white dark:bg-slate-800 text-textMuted border-slate-200 dark:border-slate-700 hover:text-textMain hover:border-slate-300'
                        }`}
                      >
                        <cat.icon className={`w-3.5 h-3.5 ${fileCategory === cat.label ? 'text-white' : cat.color}`} />
                        <span>{cat.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  onClick={handlePreprocess}
                  disabled={selectedSheets.length === 0}
                  className="bg-primary hover:bg-primary-hover text-white px-6 py-2.5 rounded-xl font-medium flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-md shadow-primary/20"
                >
                  <SettingsIcon className="w-4 h-4" /> Pre-procesar Selección ({selectedSheets.length} {selectedSheets.length === 1 ? 'hoja' : 'hojas'})
                </button>
              </div>
            )}

            {/* ESTADO 2: Pre-procesando */}
            {activeUpload && activeUpload.status === 'pre_processing' && (
              <div className="bg-white border border-slate-200 shadow-sm rounded-xl p-10 flex flex-col items-center justify-center text-center">
                <div className="w-16 h-16 bg-primary/10 rounded-2xl flex items-center justify-center mb-4">
                  <RefreshCwIcon className="w-7 h-7 text-primary animate-spin" />
                </div>
                <h4 className="font-bold text-textMain mb-1">Pre-procesando {selectedSheets.length} {selectedSheets.length === 1 ? 'hoja' : 'hojas'}</h4>
                <p className="text-sm text-textMuted max-w-md">Extrayendo la estructura de columnas de cada hoja seleccionada. Esto puede tomar unos segundos...</p>
              </div>
            )}

            {/* ESTADO 3: Mapeo de Columnas */}
            {activeUpload && activeUpload.status === 'mapping' && activeUpload.sheet_columns && (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm rounded-xl p-6">
                <div className="flex items-center gap-3 mb-2">
                  <div className="p-2 rounded-lg bg-violet-100 dark:bg-violet-500/20"><BrainIcon className="w-5 h-5 text-violet-600 dark:text-violet-400" /></div>
                  <div>
                    <h4 className="font-bold text-textMain">Contextualización Inteligente</h4>
                    <p className="text-xs text-textMuted">Ayude a la IA a entender sus datos para una extracción más precisa</p>
                  </div>
                </div>

                {/* Categoría / Módulo Activo */}
                <div 
                  id="category-selector-mapping"
                  className={`mt-4 mb-2 p-4 rounded-xl border transition-all ${
                    categoryError && !fileCategory
                      ? 'bg-red-50/80 dark:bg-red-500/10 border-red-400 dark:border-red-500 ring-2 ring-red-300 dark:ring-red-500/30 animate-pulse'
                      : 'bg-slate-50 dark:bg-slate-800/40 border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-2.5">
                    <div className="flex items-center gap-2">
                      <LayersIcon className={`w-4 h-4 ${categoryError && !fileCategory ? 'text-red-500' : 'text-primary'}`} />
                      <label className="text-xs font-bold text-textMain uppercase tracking-wider">
                        Módulo / Categoría de Datos <span className="text-red-500 font-bold">*</span>
                      </label>
                    </div>
                    {fileCategory ? (
                      <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 px-2 py-0.5 rounded-md flex items-center gap-1">
                        <CheckCircle2Icon className="w-3 h-3" /> Seleccionado: {fileCategory}
                      </span>
                    ) : (
                      <span className="text-[11px] font-bold text-red-600 dark:text-red-400 bg-red-100 dark:bg-red-500/20 px-2 py-0.5 rounded-md">
                        Selección obligatoria requerida
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {categories.map((cat, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => {
                          setFileCategory(cat.label);
                          setCategoryError(false);
                          setError(null);
                        }}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-all ${
                          fileCategory === cat.label
                            ? 'bg-primary text-white border-primary font-bold shadow-sm shadow-primary/20'
                            : 'bg-white dark:bg-slate-800 text-textMuted border-slate-200 dark:border-slate-700 hover:text-textMain hover:border-slate-300'
                        }`}
                      >
                        <cat.icon className={`w-3.5 h-3.5 ${fileCategory === cat.label ? 'text-white' : cat.color}`} />
                        <span>{cat.label}</span>
                      </button>
                    ))}
                  </div>
                  {fileCategory && (
                    <>
                      {/* Guardrail: sin parámetros configurados para esta categoría */}
                      {showGuardrailBanner ? (
                        <div className="mt-3 bg-amber-50 dark:bg-amber-500/10 border border-amber-300 dark:border-amber-500/40 rounded-xl p-3 text-xs space-y-2">
                          <div className="flex items-start gap-2">
                            <AlertCircleIcon className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                            <div className="flex-1">
                              <p className="font-bold text-amber-800 dark:text-amber-300">
                                Sin parámetros configurados para <strong>{fileCategory}</strong>
                              </p>
                              <p className="text-amber-700 dark:text-amber-400/80 mt-0.5">
                                El sistema no podrá auditar umbrales ni detectar anomalías en los datos de esta categoría hasta que se configuren reglas de control.
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 pt-1">
                            <a
                              href="/parametros"
                              target="_blank"
                              rel="noreferrer"
                              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 text-white font-bold text-[11px] hover:bg-amber-700 transition-all"
                            >
                              <SlidersIcon className="w-3 h-3" />
                              <span>Configurar Parámetros primero</span>
                            </a>
                            <button
                              onClick={() => setGuardrailDismissed(true)}
                              className="px-3 py-1.5 rounded-lg text-[11px] font-semibold text-amber-700 dark:text-amber-400 border border-amber-300 dark:border-amber-500/40 hover:bg-amber-100 dark:hover:bg-amber-500/20 transition-all"
                            >
                              Continuar sin parámetros
                            </button>
                          </div>
                        </div>
                      ) : (
                        /* Badge normal: categoría con parámetros o guardrail descartado */
                        <div className="mt-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 rounded-xl p-2.5 flex items-center justify-between gap-3 text-xs">
                          <div className="flex items-center gap-2 text-textMain">
                            <SlidersIcon className="w-3.5 h-3.5 text-primary shrink-0" />
                            <span>
                              {categoryHasParams
                                ? <><CheckCircle2Icon className="w-3 h-3 text-emerald-500 inline mr-1" />Parámetros configurados para <strong>{fileCategory}</strong></>
                                : <>Reglas y Umbrales de Calidad para <strong>{fileCategory}</strong></>
                              }
                            </span>
                          </div>
                          <a
                            href="/parametros"
                            target="_blank"
                            rel="noreferrer"
                            className="text-primary hover:underline font-bold inline-flex items-center gap-1 shrink-0 text-[11px]"
                          >
                            <span>Gestionar Parámetros</span>
                            <ArrowRightIcon className="w-3 h-3" />
                          </a>
                        </div>
                      )}
                    </>
                  )}
                </div>

                {/* Contexto General */}
                <div className="my-5 bg-gradient-to-br from-indigo-50 to-blue-50 dark:from-indigo-500/10 dark:to-blue-500/10 border border-indigo-100 dark:border-indigo-500/20 rounded-xl p-5">
                  <div className="flex items-center gap-2 mb-2">
                    <LightbulbIcon className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                    <label className="text-sm font-bold text-indigo-900 dark:text-indigo-300">Contexto General del Archivo</label>
                    <span className="text-[10px] bg-indigo-100 dark:bg-indigo-500/20 text-indigo-600 dark:text-indigo-400 font-medium px-2 py-0.5 rounded-full">Opcional</span>
                  </div>
                  <p className="text-xs text-indigo-700 dark:text-indigo-300/80 mb-3 leading-relaxed">Escriba una descripción general del archivo o reglas de lectura para la IA. Esto aplica a todas las hojas. Por ejemplo: <em>"Todo personal es una máquina, todas las horas son producción"</em>.</p>
                  <textarea 
                    className="w-full text-sm border border-indigo-200 dark:border-indigo-500/30 rounded-xl px-4 py-3 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 min-h-[120px] resize-y bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100"
                    placeholder="Describa el contexto general de este archivo para que la IA interprete correctamente los datos..."
                    value={globalContext}
                    onChange={(e) => setGlobalContext(e.target.value)}
                  />
                </div>

                {/* Columnas por hoja */}
                <div className="mb-4">
                  <div className="flex items-center gap-2 mb-3">
                    <ColumnsIcon className="w-4 h-4 text-textMuted" />
                    <p className="text-xs font-semibold text-textMuted uppercase tracking-wider">Mapeo de Columnas por Hoja</p>
                  </div>
                  <div className="bg-amber-50 dark:bg-amber-500/10 border border-amber-100 dark:border-amber-500/20 rounded-lg p-3 mb-4">
                    <div className="flex items-start gap-2">
                      <HelpCircleIcon className="w-4 h-4 text-amber-600 dark:text-amber-500 mt-0.5 shrink-0" />
                      <p className="text-xs text-amber-700 dark:text-amber-500/90 leading-relaxed">Para cada columna, puede escribir qué significa o qué debe hacer la IA con ella. Si el nombre de la columna es autoexplicativo, puede dejarlo vacío. La memoria se guarda automáticamente para futuras cargas.</p>
                    </div>
                  </div>
                </div>
                
                <div className="space-y-5 mb-6">
                  {Object.entries(activeUpload.sheet_columns as Record<string, string[]>).map(([sheet, cols]) => (
                    <div key={sheet} className="border border-slate-200 rounded-xl overflow-hidden">
                      <div className="bg-slate-50 px-5 py-3 border-b border-slate-200 flex items-center gap-2">
                        <TableIcon className="w-4 h-4 text-primary" />
                        <span className="font-bold text-sm text-textMain">Hoja: {sheet}</span>
                        <span className="text-[10px] bg-slate-200 text-slate-600 font-medium px-2 py-0.5 rounded-full ml-auto">{cols.length} columnas</span>
                      </div>
                      <div className="p-4 flex flex-col gap-3 max-h-72 overflow-y-auto custom-scrollbar">
                        {cols.length === 0 && <span className="text-xs text-slate-500 italic">No se detectaron columnas con nombres legibles en esta hoja.</span>}
                        {cols.map((col: string, idx: number) => (
                          <div key={idx} className="flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3">
                            <div className="w-full lg:w-2/5 break-words whitespace-normal text-xs font-bold text-slate-700 bg-slate-50 border border-slate-200 px-3 py-2.5 rounded-lg flex items-center gap-2" title={col}>
                              <ColumnsIcon className="w-3 h-3 text-slate-400 shrink-0" />
                              {col}
                            </div>
                            <ArrowRightIcon className="w-4 h-4 text-slate-300 hidden sm:block shrink-0" />
                            <input
                              type="text"
                              placeholder="¿Qué significa esta columna?"
                              className="flex-1 w-full text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 transition-all"
                              value={sheetColumnMapping[sheet]?.[col] || ''}
                              onChange={(e) => handleMappingChange(sheet, col, e.target.value)}
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>

                {error && (
                  <div className="mb-4 bg-red-50 border border-red-200 text-red-700 text-sm p-4 rounded-xl flex items-start gap-2">
                    <AlertCircleIcon className="w-5 h-5 shrink-0" />
                    <div><strong>No se pudo iniciar la extracción:</strong> {error}</div>
                  </div>
                )}

                <div className="flex justify-between items-center border-t border-slate-200 pt-5">
                  <button 
                    onClick={() => setActiveUpload((prev:any) => ({...prev, status: 'pending_selection'}))}
                    className="text-sm font-medium text-slate-500 hover:text-slate-800 flex items-center gap-1 transition-colors"
                  >
                    ← Volver atrás
                  </button>
                  <button
                    onClick={startProcessing}
                    disabled={isSubmitting}
                    className="bg-primary hover:bg-primary-hover text-white px-6 py-2.5 rounded-xl font-medium flex items-center gap-2 transition-all shadow-md shadow-primary/20 disabled:opacity-70 disabled:cursor-not-allowed"
                  >
                    {isSubmitting ? (
                      <><RefreshCwIcon className="w-4 h-4 animate-spin" /> Procesando...</>
                    ) : (
                      <><SparklesIcon className="w-4 h-4" /> Iniciar Extracción con IA</>
                    )}
                  </button>
                </div>
              </div>
            )}



            {/* We no longer render processing, completed, canceled here because they go straight to recent files queue. */}

            {error && !activeUpload && (
              <div className="bg-red-50 border border-red-200 rounded-xl p-5 flex items-center gap-4">
                <div className="w-12 h-12 bg-red-100 rounded-xl flex items-center justify-center shrink-0">
                  <AlertCircleIcon className="w-6 h-6 text-red-500" />
                </div>
                <div className="flex-1 min-w-0">
                  <h4 className="font-bold text-red-800 truncate mb-1">Error al procesar archivo</h4>
                  <p className="text-xs text-red-600">{error}</p>
                </div>
              </div>
            )}
          </div>
        </div>
        )}

        {/* Consejos para una carga exitosa */}
        {!activeUpload && (
          <div>
            <div className="flex items-center gap-2 mb-4">
              <BookOpenIcon className="w-5 h-5 text-primary" />
              <h2 className="text-lg font-bold text-textMain">Consejos para una Carga Exitosa</h2>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="bg-white rounded-xl border border-slate-200 p-5 transition-all hover:shadow-md">
                <div className="flex items-start gap-3">
                  <div className="p-2 rounded-lg bg-indigo-50 shrink-0"><TableIcon className="w-4 h-4 text-indigo-600" /></div>
                  <div>
                    <h4 className="font-bold text-sm text-textMain mb-1">Organice las columnas con títulos claros</h4>
                    <p className="text-xs text-textMuted leading-relaxed">Asegúrese de que la primera fila contenga los nombres de las columnas. Evite columnas fusionadas o títulos que abarquen varias celdas.</p>
                  </div>
                </div>
              </div>
              <div className="bg-white rounded-xl border border-slate-200 p-5 transition-all hover:shadow-md">
                <div className="flex items-start gap-3">
                  <div className="p-2 rounded-lg bg-emerald-50 shrink-0"><LayersIcon className="w-4 h-4 text-emerald-600" /></div>
                  <div>
                    <h4 className="font-bold text-sm text-textMain mb-1">Use pestañas separadas por área</h4>
                    <p className="text-xs text-textMuted leading-relaxed">Lo ideal es tener cada área (producción, ventas, costos) en una pestaña separada dentro del mismo archivo Excel para mayor organización.</p>
                  </div>
                </div>
              </div>
              <div className="bg-white rounded-xl border border-slate-200 p-5 transition-all hover:shadow-md">
                <div className="flex items-start gap-3">
                  <div className="p-2 rounded-lg bg-amber-50 shrink-0"><FileTextIcon className="w-4 h-4 text-amber-600" /></div>
                  <div>
                    <h4 className="font-bold text-sm text-textMain mb-1">Incluya fechas y unidades</h4>
                    <p className="text-xs text-textMuted leading-relaxed">Siempre incluya columnas de fecha (mes/año) y unidades de medida. Esto permite que la IA genere análisis temporales y comparativos más precisos.</p>
                  </div>
                </div>
              </div>
              <div className="bg-white rounded-xl border border-slate-200 p-5 transition-all hover:shadow-md">
                <div className="flex items-start gap-3">
                  <div className="p-2 rounded-lg bg-primary/5 shrink-0"><LightbulbIcon className="w-4 h-4 text-primary" /></div>
                  <div>
                    <h4 className="font-bold text-sm text-textMain mb-1">Use la contextualización</h4>
                    <p className="text-xs text-textMuted leading-relaxed">Si los nombres de sus columnas son abreviaturas o códigos internos, aproveche el paso de contextualización para explicarle a la IA qué significa cada una.</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Historial de Cargas Recientes */}
        {recentFiles.length > 0 && (
          <div id="ingestas-recientes">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <DatabaseIcon className="w-5 h-5 text-primary" />
                <h2 className="text-lg font-bold text-textMain">Ingestas Recientes</h2>
              </div>
              <button 
                onClick={() => navigate('/archivos')}
                className="text-xs font-medium text-primary hover:text-primary-hover flex items-center gap-1 transition-colors"
              >
                Ver todos <ChevronRightIcon className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="bg-white dark:bg-surface border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xs overflow-visible divide-y divide-slate-100 dark:divide-slate-800">
              {recentFiles.map((file) => {
                const normStatus = (file.estado || '').toUpperCase();
                const isOk = normStatus === 'COMPLETADO';
                const isWarnings = normStatus === 'CON_ADVERTENCIAS' || normStatus === 'ADVERTENCIA';
                const isError = normStatus === 'ERROR' || normStatus === 'FALLIDO';
                const isRunning = normStatus === 'PROCESANDO' || normStatus === 'EXTRAYENDO';
                const isQueue = normStatus === 'EN COLA' || normStatus === 'PENDIENTE';
                const isCanceled = normStatus === 'CANCELADO';
                const isAudit = normStatus === 'REQUIERE AUDITORÍA';

                const statusLabel = isOk ? 'Completado' :
                  isWarnings ? 'Con Observaciones' :
                  isError ? 'Error en Ingesta' :
                  isRunning ? 'Procesando con IA...' :
                  isQueue ? 'En Cola' :
                  isCanceled ? 'Cancelado' :
                  isAudit ? 'Requiere Auditoría' :
                  file.estado.replace(/_/g, ' ');

                return (
                <div key={file.id_carga} className="px-5 py-4 hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition-colors first:rounded-t-2xl last:rounded-b-2xl">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-start gap-3.5 flex-1 min-w-0">
                      <div className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 mt-0.5 border ${
                        isOk ? 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/20 text-emerald-600 dark:text-emerald-400' :
                        isWarnings ? 'bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/20 text-amber-600 dark:text-amber-400' :
                        isError ? 'bg-rose-50 dark:bg-rose-500/10 border-rose-200 dark:border-rose-500/20 text-rose-600 dark:text-rose-400' :
                        isCanceled ? 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-500' :
                        isQueue ? 'bg-indigo-50 dark:bg-indigo-500/10 border-indigo-200 dark:border-indigo-500/20 text-indigo-600 dark:text-indigo-400' :
                        isAudit ? 'bg-cyan-50 dark:bg-cyan-500/10 border-cyan-200 dark:border-cyan-500/20 text-cyan-600 dark:text-cyan-400' :
                        'bg-blue-50 dark:bg-blue-500/10 border-blue-200 dark:border-blue-500/20 text-blue-600 dark:text-blue-400'
                      }`}>
                        {isOk && <CheckCircle2Icon className="w-5 h-5" />}
                        {isWarnings && <AlertTriangleIcon className="w-5 h-5" />}
                        {isError && <AlertCircleIcon className="w-5 h-5" />}
                        {isCanceled && <StopCircleIcon className="w-5 h-5" />}
                        {isRunning && <RefreshCwIcon className="w-5 h-5 animate-spin" />}
                        {isQueue && <ClockIcon className="w-5 h-5" />}
                        {isAudit && <ActivityIcon className="w-5 h-5" />}
                        {!isOk && !isWarnings && !isError && !isCanceled && !isRunning && !isQueue && !isAudit && (
                          <FileSpreadsheetIcon className="w-5 h-5" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <h4 className="text-sm font-bold text-textMain truncate" title={file.nombre_archivo}>
                          {formatCleanFilename(file.nombre_archivo)}
                        </h4>
                        <p className="text-xs text-textMuted mt-0.5">{file.fecha_carga}</p>
                        
                        {/* ETL stats bar */}
                        {(file.registros_extraidos > 0 || file.total_filas > 0) && (
                          <div className="mt-2">
                            <div className="flex items-center justify-between text-[10px] text-textMuted mb-1">
                              <span className="font-medium">{(file.registros_extraidos || 0).toLocaleString()} registros extraídos</span>
                              {file.total_filas > 0 && (
                                <span className={`font-bold ${isOk ? 'text-emerald-600 dark:text-emerald-400' : 'text-textMuted'}`}>
                                  {Math.round((file.registros_extraidos / file.total_filas) * 100)}% éxito
                                </span>
                              )}
                            </div>
                            {file.total_filas > 0 && (
                              <div className="w-full bg-slate-100 dark:bg-slate-800 rounded-full h-1.5 overflow-hidden">
                                <div
                                  className={`h-1.5 rounded-full transition-all ${isOk ? 'bg-emerald-500' : isWarnings ? 'bg-amber-500' : 'bg-blue-500'}`}
                                  style={{ width: `${Math.min(100, Math.round((file.registros_extraidos / file.total_filas) * 100))}%` }}
                                />
                              </div>
                            )}
                          </div>
                        )}

                        {/* Botón y Detalle de Diagnóstico Desplegable con Colores Contextuales */}
                        {(file.mensaje || file.error_mensaje || isWarnings || isError || isAudit) && (
                          <div className="mt-2.5">
                            <button
                              type="button"
                              onClick={() => toggleLog(file.id_carga)}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border transition-all ${
                                isWarnings
                                  ? 'bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/20 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-500/20'
                                  : isAudit
                                  ? 'bg-cyan-50 dark:bg-cyan-500/10 border-cyan-200 dark:border-cyan-500/20 text-cyan-800 dark:text-cyan-300 hover:bg-cyan-100 dark:hover:bg-cyan-500/20'
                                  : isError
                                  ? 'bg-rose-50 dark:bg-rose-500/10 border-rose-200 dark:border-rose-500/20 text-rose-800 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-500/20'
                                  : 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/20 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-500/20'
                              }`}
                            >
                              {isWarnings ? <AlertTriangleIcon className="w-3.5 h-3.5 text-amber-500" /> :
                               isAudit ? <ActivityIcon className="w-3.5 h-3.5 text-cyan-500" /> :
                               isError ? <AlertCircleIcon className="w-3.5 h-3.5 text-rose-500" /> :
                               <CheckCircle2Icon className="w-3.5 h-3.5 text-emerald-500" />}
                              <span>
                                {expandedLogs[file.id_carga]
                                  ? (isWarnings ? 'Ocultar observación' : isAudit ? 'Ocultar reporte' : isError ? 'Ocultar error' : 'Ocultar informe')
                                  : (isWarnings ? 'Ver detalle de observación' : isAudit ? 'Ver reporte de auditoría' : isError ? 'Ver detalle del error' : 'Ver informe de procesamiento')}
                              </span>
                              <ChevronDownIcon className={`w-3.5 h-3.5 transition-transform duration-200 ${expandedLogs[file.id_carga] ? 'rotate-180' : ''}`} />
                            </button>

                            {expandedLogs[file.id_carga] && (
                              <motion.div
                                initial={{ opacity: 0, y: -4 }}
                                animate={{ opacity: 1, y: 0 }}
                                className={`mt-2 p-3 rounded-xl border text-xs leading-relaxed ${
                                  isWarnings
                                    ? 'bg-amber-50/80 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/40 text-amber-900 dark:text-amber-200'
                                    : isAudit
                                    ? 'bg-cyan-50/80 dark:bg-cyan-950/30 border-cyan-200 dark:border-cyan-800/40 text-cyan-900 dark:text-cyan-200'
                                    : isError
                                    ? 'bg-rose-50/80 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800/40 text-rose-900 dark:text-rose-200'
                                    : 'bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/40 text-emerald-900 dark:text-emerald-200'
                                }`}
                              >
                                <div className="flex items-center gap-1.5 font-bold mb-1">
                                  {isWarnings ? <AlertTriangleIcon className="w-3.5 h-3.5 text-amber-500" /> :
                                   isAudit ? <ActivityIcon className="w-3.5 h-3.5 text-cyan-500" /> :
                                   isError ? <AlertCircleIcon className="w-3.5 h-3.5 text-rose-500" /> :
                                   <CheckCircle2Icon className="w-3.5 h-3.5 text-emerald-500" />}
                                  <span>
                                    {isWarnings ? 'Informe de Calidad de Datos (DataValidator):' :
                                     isAudit ? 'Informe de Auditoría y Validación:' :
                                     isError ? 'Informe de Error de Procesamiento:' :
                                     'Informe de Procesamiento Exitoso:'}
                                  </span>
                                </div>
                                <p className="font-mono text-[11px] whitespace-pre-wrap pl-5">
                                  {file.mensaje || file.error_mensaje || 'Extracción y consolidación completadas exitosamente.'}
                                </p>
                              </motion.div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                    <FloatingTooltip
                      title={statusLabel}
                      icon={
                        isOk ? <CheckCircle2Icon className="w-4 h-4 text-emerald-400" /> :
                        isWarnings ? <AlertTriangleIcon className="w-4 h-4 text-amber-400" /> :
                        isError ? <AlertCircleIcon className="w-4 h-4 text-rose-400" /> :
                        isQueue ? <ClockIcon className="w-4 h-4 text-indigo-400" /> :
                        isRunning ? <RefreshCwIcon className="w-4 h-4 text-blue-400 animate-spin" /> :
                        <FileSpreadsheetIcon className="w-4 h-4 text-primary" />
                      }
                      content={
                        <span>
                          {isOk && 'Todos los registros fueron extraídos y consolidados exitosamente en el sistema.'}
                          {isWarnings && (file.error_mensaje || file.mensaje || 'La extracción fue exitosa y los datos están en el sistema, pero la IA detectó y ajustó diferencias o subtotales automáticamente.')}
                          {isError && (file.error_mensaje || file.mensaje || 'Ocurrió un error al procesar el archivo. Revise el formato del Excel.')}
                          {isQueue && 'En espera en la cola de procesamiento. El worker ETL lo procesará en instantes.'}
                          {isRunning && 'El motor de IA está leyendo el documento y estructurando las columnas.'}
                          {isCanceled && 'El proceso fue cancelado manualmente por el usuario.'}
                          {isAudit && 'Los registros están en Borradores para su revisión y aprobación manual.'}
                        </span>
                      }
                    >
                      <div className={`text-[11px] font-bold px-3 py-1.5 rounded-xl border shrink-0 flex items-center gap-1.5 shadow-xs cursor-help select-none transition-transform hover:scale-[1.02] ${
                        isOk ? 'text-emerald-700 bg-emerald-50 border-emerald-200 dark:bg-emerald-500/10 dark:border-emerald-500/20 dark:text-emerald-400' : 
                        isWarnings ? 'text-amber-700 bg-amber-50 border-amber-200 dark:bg-amber-500/10 dark:border-amber-500/20 dark:text-amber-400' :
                        isError ? 'text-rose-700 bg-rose-50 border-rose-200 dark:bg-rose-500/10 dark:border-rose-500/20 dark:text-rose-400' : 
                        isCanceled ? 'text-slate-600 bg-slate-100 border-slate-200 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-400' : 
                        isQueue ? 'text-indigo-700 bg-indigo-50 border-indigo-200 dark:bg-indigo-500/10 dark:border-indigo-500/20 dark:text-indigo-400' : 
                        'text-blue-700 bg-blue-50 border-blue-200 dark:bg-blue-500/10 dark:border-blue-500/20 dark:text-blue-400'
                      }`}>
                        {isOk && <CheckCircle2Icon className="w-3.5 h-3.5" />}
                        {isWarnings && <AlertTriangleIcon className="w-3.5 h-3.5" />}
                        {isError && <AlertCircleIcon className="w-3.5 h-3.5" />}
                        {isQueue && <ClockIcon className="w-3.5 h-3.5" />}
                        {isRunning && <RefreshCwIcon className="w-3.5 h-3.5 animate-spin" />}
                        <span>{statusLabel}</span>
                      </div>
                    </FloatingTooltip>
                  </div>
                </div>
              )})}
            </div>
          </div>
        )}
      </div>
    </AppLayout>
  );
}