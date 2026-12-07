import API_URL from '../config/api';
import React, { useState, useEffect, useRef } from 'react';
import { AppLayout } from '../components/AppLayout';
import { 
  SaveIcon, CheckCircle2Icon, RefreshCwIcon, PlusIcon, TrashIcon, 
  Settings2Icon, ShieldCheckIcon, DollarSignIcon, GaugeIcon, ActivityIcon,
  UsersIcon, PackageIcon, ChevronDownIcon, ChevronUpIcon,
  SparklesIcon, SendIcon, XIcon, BrainIcon, TargetIcon, AlertTriangleIcon,
  TrendingUpIcon, Loader2Icon, EditIcon, ChevronRightIcon,
  Link2Icon, DatabaseIcon, CheckIcon, AlertCircleIcon, SlidersIcon,
  InfoIcon, LayersIcon, ArrowRightIcon, EyeIcon, SearchIcon, FilterIcon,
  LockIcon, UnlockIcon, PlayCircleIcon, HelpCircleIcon, FactoryIcon, ClockIcon, Wand2Icon,
  BookOpenIcon, CompassIcon, UserCheckIcon
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth } from '../contexts/AuthContext';

// ── Tipos e Interfaces ────────────────────────────────────────────────────────

interface DataBinding {
  source_id: string;
  column_name: string;
  columna_indice?: number;
  tipo_dato_requerido?: string;
  is_linked?: boolean;
}

interface OEEReadiness {
  can_activate: boolean;
  disponibilidad_ready: boolean;
  rendimiento_ready: boolean;
  calidad_ready: boolean;
  missing_reasons: string[];
  status_label: string;
}

interface ParamValue {
  valor: number;
  unidad: string;
  descripcion: string;
  valor_minimo?: number;
  valor_maximo?: number;
  prioridad?: 'alta' | 'media' | 'baja';
  periodicidad?: string;
  responsable?: string;
  operador?: '<=' | '>=' | '<' | '>' | '==';
  metodo_evaluacion?: 'POR_REGISTRO' | 'PROMEDIO' | 'SUMA' | 'MAXIMO' | 'MINIMO';
  is_active?: boolean;
  requires_full_oee?: boolean;
  oee_readiness?: OEEReadiness;
  data_binding?: DataBinding;
}

interface CategoriaParams {
  [key: string]: ParamValue;
}

interface AllCategorias {
  produccion: CategoriaParams;
  financiero: CategoriaParams;
  rrhh: CategoriaParams;
  asistencia: CategoriaParams;
  ventas: CategoriaParams;
  inventario: CategoriaParams;
  logistica: CategoriaParams;
  custom: CategoriaParams;
  [key: string]: CategoriaParams;
}

interface DataSourceColumn {
  name: string;
  label: string;
  type: string;
  sample?: string[];
}

interface DataSource {
  id: string;
  label: string;
  categoria?: string;
  tipo?: string;
  module_slug?: string;
  total_registros?: number;
  columns: DataSourceColumn[];
}

// ── Metadatos de las 8 Categorías Oficiales de BizLens AI ────────────────────

const CATEGORY_META: Record<string, { 
  label: string; 
  icon: any; 
  color: string; 
  bgColor: string; 
  borderColor: string; 
  badgeBg: string;
  description: string 
}> = {
  produccion: {
    label: 'Productivo / Planta',
    icon: FactoryIcon,
    color: 'text-indigo-500',
    bgColor: 'bg-indigo-500/10',
    borderColor: 'border-indigo-500/20',
    badgeBg: 'bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-400',
    description: 'Eficiencia operativa (OEE), scrap, mermas y disponibilidad de planta'
  },
  financiero: {
    label: 'Financiero / Contable',
    icon: DollarSignIcon,
    color: 'text-emerald-500',
    bgColor: 'bg-emerald-500/10',
    borderColor: 'border-emerald-500/20',
    badgeBg: 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
    description: 'Márgenes brutos, costos unitarios, punto de equilibrio y descuentos'
  },
  rrhh: {
    label: 'Recursos Humanos',
    icon: UsersIcon,
    color: 'text-blue-500',
    bgColor: 'bg-blue-500/10',
    borderColor: 'border-blue-500/20',
    badgeBg: 'bg-blue-50 dark:bg-blue-500/10 text-blue-600 dark:text-blue-400',
    description: 'Horas extras, rotación de personal (turnover) y costo laboral'
  },
  asistencia: {
    label: 'Asistencia / Personal',
    icon: ClockIcon,
    color: 'text-cyan-500',
    bgColor: 'bg-cyan-500/10',
    borderColor: 'border-cyan-500/20',
    badgeBg: 'bg-cyan-50 dark:bg-cyan-500/10 text-cyan-600 dark:text-cyan-400',
    description: 'Tasa de ausentismo, llegadas tarde y cumplimiento de jornadas'
  },
  ventas: {
    label: 'Ventas y Marketing',
    icon: TrendingUpIcon,
    color: 'text-orange-500',
    bgColor: 'bg-orange-500/10',
    borderColor: 'border-orange-500/20',
    badgeBg: 'bg-orange-50 dark:bg-orange-500/10 text-orange-600 dark:text-orange-400',
    description: 'Objetivos de facturación mensual, ticket promedio y conversión'
  },
  inventario: {
    label: 'Inventario / Stock',
    icon: LayersIcon,
    color: 'text-amber-500',
    bgColor: 'bg-amber-500/10',
    borderColor: 'border-amber-500/20',
    badgeBg: 'bg-amber-50 dark:bg-amber-500/10 text-amber-600 dark:text-amber-400',
    description: 'Stock de seguridad, rotación de mercadería y mermas de almacén'
  },
  logistica: {
    label: 'Logística / Distribución',
    icon: PackageIcon,
    color: 'text-teal-500',
    bgColor: 'bg-teal-500/10',
    borderColor: 'border-teal-500/20',
    badgeBg: 'bg-teal-50 dark:bg-teal-500/10 text-teal-600 dark:text-teal-400',
    description: 'Lead time de entrega, entregas a tiempo (OTIF) y costos de flete'
  },
  custom: {
    label: 'Otro... (Personalizados)',
    icon: SparklesIcon,
    color: 'text-purple-500',
    bgColor: 'bg-purple-500/10',
    borderColor: 'border-purple-500/20',
    badgeBg: 'bg-purple-50 dark:bg-purple-500/10 text-purple-600 dark:text-purple-400',
    description: 'Umbrales y reglas para módulos libres o clasificados como Otros'
  }
};

// ── Componente Reutilizable: Custom Select Estilizado ─────────────────────────

interface SelectOption {
  value: string;
  label: string;
  icon?: string;
  hint?: string;
}

function CustomSelect({
  value,
  onChange,
  options,
  disabled = false,
  className = ''
}: {
  value: string;
  onChange: (val: string) => void;
  options: SelectOption[];
  disabled?: boolean;
  className?: string;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const selectedOpt = options.find(o => o.value === value) || options[0];

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => !disabled && setIsOpen(!isOpen)}
        className={`w-full flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-bold transition-all ${
          disabled
            ? 'bg-slate-100 dark:bg-slate-800/40 text-slate-400 border-slate-200 dark:border-slate-800 cursor-not-allowed'
            : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-textMain hover:border-primary/60 focus:ring-2 focus:ring-primary/20 shadow-xs'
        }`}
      >
        <span className="truncate">
          {selectedOpt?.icon && <span className="mr-1">{selectedOpt.icon}</span>}
          {selectedOpt?.label || value}
        </span>
        <ChevronDownIcon className={`w-3.5 h-3.5 text-textMuted shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: 5, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 5, scale: 0.98 }}
            transition={{ duration: 0.15 }}
            className="absolute left-0 top-full mt-1.5 z-50 min-w-[200px] w-max max-w-[280px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl p-1.5 overflow-hidden"
          >
            <div className="max-h-56 overflow-y-auto space-y-1 scrollbar-none">
              {options.map(opt => {
                const isSelected = opt.value === value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      onChange(opt.value);
                      setIsOpen(false);
                    }}
                    className={`w-full text-left px-3 py-2 rounded-xl text-xs flex items-center justify-between gap-2 transition-colors ${
                      isSelected
                        ? 'bg-primary/10 text-primary font-bold'
                        : 'text-textMain hover:bg-slate-100 dark:hover:bg-slate-800 font-medium'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="truncate">
                        {opt.icon && <span className="mr-1.5">{opt.icon}</span>}
                        {opt.label}
                      </p>
                      {opt.hint && <p className="text-[10px] text-textMuted font-normal mt-0.5 truncate">{opt.hint}</p>}
                    </div>
                    {isSelected && <CheckIcon className="w-3.5 h-3.5 text-primary shrink-0" />}
                  </button>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ── Opciones de Selects Globales ──────────────────────────────────────────────

const OPERADOR_OPTIONS: SelectOption[] = [
  { value: '<=', label: '≤ Menor o igual', hint: 'Límite superior admisible' },
  { value: '>=', label: '≥ Mayor o igual', hint: 'Meta mínima objetivo' },
  { value: '<', label: '< Menor estricto', hint: 'Debe ser estrictamente menor' },
  { value: '>', label: '> Mayor estricto', hint: 'Debe ser estrictamente mayor' },
  { value: '==', label: '= Valor exacto', hint: 'Coincidencia exacta' }
];

const METODO_OPTIONS: SelectOption[] = [
  { value: 'POR_REGISTRO', label: 'Cada Registro (Fila a Fila)', hint: 'Evalúa cada fila individualmente' },
  { value: 'PROMEDIO', label: 'Promedio del Período', hint: 'Evalúa el promedio acumulado' },
  { value: 'SUMA', label: 'Suma Acumulada Total', hint: 'Evalúa el total acumulado' },
  { value: 'MAXIMO', label: 'Valor Máximo del Período', hint: 'Evalúa el pico más alto registrado' },
  { value: 'MINIMO', label: 'Valor Mínimo del Período', hint: 'Evalúa el valor más bajo' }
];

const PRIORIDAD_OPTIONS: SelectOption[] = [
  { value: 'alta', label: 'Alta (Crítica)', hint: 'Alerta prioritaria en dashboard' },
  { value: 'media', label: 'Media (Estándar)', hint: 'Seguimiento operacional habitual' },
  { value: 'baja', label: 'Baja (Informativa)', hint: 'Indicador secundario' }
];

const PERIODICIDAD_OPTIONS: SelectOption[] = [
  { value: 'diaria', label: 'Diaria / Por Turno' },
  { value: 'semanal', label: 'Semanal' },
  { value: 'mensual', label: 'Mensual' },
  { value: 'anual', label: 'Anual' }
];

// ── Componente Principal ──────────────────────────────────────────────────────

export function ParametrosPage() {
  const { apiFetch } = useAuth();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [autoLinking, setAutoLinking] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  
  // Toast & Notificaciones amigables
  const [toast, setToast] = useState<{ show: boolean; title: string; message: string; type: 'success' | 'info' | 'warning' } | null>(null);

  // Estados principales
  const [categorias, setCategorias] = useState<AllCategorias>({
    produccion: {}, financiero: {}, rrhh: {}, asistencia: {}, ventas: {}, inventario: {}, logistica: {}, custom: {}
  });
  const [oeeReadiness, setOeeReadiness] = useState<OEEReadiness | null>(null);
  const [dataSources, setDataSources] = useState<DataSource[]>([]);
  
  // UI States
  const [expandedCats, setExpandedCats] = useState<Record<string, boolean>>({
    produccion: true, financiero: true, rrhh: false, asistencia: false, ventas: false, inventario: false, logistica: false, custom: true
  });
  const [activeTab, setActiveTab] = useState<string>('todos');
  const [searchFilter, setSearchFilter] = useState<string>('');

  // Modals
  const [isLinkingModalOpen, setIsLinkingModalOpen] = useState(false);
  const [linkingTarget, setLinkingTarget] = useState<{ catKey: string; paramKey: string; currentBinding?: DataBinding } | null>(null);
  
  // Modal de Edición Avanzada de Parámetro
  const [editingParam, setEditingParam] = useState<{ catKey: string; paramKey: string; param: ParamValue } | null>(null);

  // Modal de Nuevo Umbral
  const [isNewParamModalOpen, setIsNewParamModalOpen] = useState(false);
  const [newParamCategory, setNewParamCategory] = useState<string>('produccion');
  const [newParamForm, setNewParamForm] = useState({
    key: '',
    nombre: '',
    valor: '',
    unidad: '%',
    descripcion: '',
    operador: '<=' as '<=' | '>=' | '<' | '>' | '==',
    metodo_evaluacion: 'POR_REGISTRO' as 'POR_REGISTRO' | 'PROMEDIO' | 'SUMA' | 'MAXIMO' | 'MINIMO',
    prioridad: 'alta' as 'alta' | 'media' | 'baja',
    responsable: '',
    source_id: 'fact_produccion',
    column_name: ''
  });

  // Excel Scanner State
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [scannerSourceId, setScannerSourceId] = useState<string>('');
  const [scannerCategory, setScannerCategory] = useState<string>('');
  const [scannerStubs, setScannerStubs] = useState<any[]>([]);
  const [scannerLoading, setScannerLoading] = useState(false);
  const [scannerSourceLabel, setScannerSourceLabel] = useState<string>('');
  const [stubValues, setStubValues] = useState<Record<string, any>>({});

  // AI Copilot Drawer State
  const [isAiDrawerOpen, setIsAiDrawerOpen] = useState(false);
  const [aiChatMessages, setAiChatMessages] = useState<Array<{ sender: 'user' | 'ai'; text: string; suggested_param?: any }>>([
    {
      sender: 'ai',
      text: '¡Hola! Soy el Copilot de Parámetros de BizLens AI. Puedo ayudarte a calibrar y auto-vincular umbrales industriales para tu planta, finanzas o cualquier módulo empresarial. ¿Qué área deseas configurar?'
    }
  ]);
  const [aiInputMessage, setAiInputMessage] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const chatBottomRef = useRef<HTMLDivElement>(null);

  // Live Previews Cache
  const [livePreviews, setLivePreviews] = useState<Record<string, any>>({});
  const [previewLoading, setPreviewLoading] = useState<Record<string, boolean>>({});

  const showToast = (title: string, message: string, type: 'success' | 'info' | 'warning' = 'success') => {
    setToast({ show: true, title, message, type });
    setTimeout(() => {
      setToast(null);
    }, 4500);
  };

  // ── Cargar Parámetros y Fuentes de Datos ────────────────────────────────────

  const fetchAllData = async () => {
    setLoading(true);
    try {
      const resParams = await apiFetch(`${API_URL}/api/parametros`);
      if (resParams.ok) {
        const data = await resParams.json();
        setCategorias(data.parametros_categorias || {});
        setOeeReadiness(data.oee_readiness || null);
      }

      const resSources = await apiFetch(`${API_URL}/api/parametros/data-sources`);
      if (resSources.ok) {
        const data = await resSources.json();
        setDataSources(data.sources || []);
      }
    } catch (e) {
      console.error('Error cargando parámetros:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAllData();
  }, []);

  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [aiChatMessages]);

  // ── Guardar Parámetros Manualmente ──────────────────────────────────────────

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await apiFetch(`${API_URL}/api/parametros`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          parametros_categorias: categorias
        })
      });

      if (res.ok) {
        const json = await res.json();
        if (json.oee_readiness) setOeeReadiness(json.oee_readiness);
        showToast('Guardado Exitoso', 'Los parámetros y vinculaciones se sincronizaron correctamente con todos los motores.', 'success');
      }
    } catch (e) {
      console.error('Error guardando parámetros:', e);
      showToast('Error al Guardar', 'No se pudieron guardar los parámetros. Intente nuevamente.', 'warning');
    } finally {
      setSaving(false);
    }
  };

  // ── Auto-Vinculación Inteligente por IA (1 Clic) ───────────────────────────

  const handleAutoLink = async () => {
    setAutoLinking(true);
    try {
      const res = await apiFetch(`${API_URL}/api/parametros/auto-link`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ auto_activate: true })
      });

      if (res.ok) {
        const json = await res.json();
        if (json.parametros_categorias) {
          setCategorias(json.parametros_categorias);
        }
        showToast(
          '✨ Auto-Vinculación por IA Completa',
          json.message || 'Se emparejaron automáticamente las columnas con cada parámetro.',
          'success'
        );
      }
    } catch (e) {
      console.error('Error en auto-link:', e);
      showToast('Error en Auto-Vinculación', 'Ocurrió un error al contactar al motor de auto-vinculación.', 'warning');
    } finally {
      setAutoLinking(false);
    }
  };

  // ── Modificar Valores y Switches ────────────────────────────────────────────

  const handleToggleActive = (catKey: string, paramKey: string) => {
    const current = categorias[catKey]?.[paramKey];
    if (!current) return;

    if (paramKey === 'oee_objetivo' && oeeReadiness && !oeeReadiness.can_activate) {
      showToast(
        'OEE Objetivo Bloqueado', 
        `Faltan datos reales de Disponibilidad: ${oeeReadiness.missing_reasons.join('. ')}`, 
        'warning'
      );
      return;
    }

    const nextActive = !current.is_active;

    if (nextActive && (!current.data_binding || !current.data_binding.is_linked)) {
      setLinkingTarget({ catKey, paramKey, currentBinding: current.data_binding });
      setIsLinkingModalOpen(true);
    }

    setCategorias(prev => ({
      ...prev,
      [catKey]: {
        ...prev[catKey],
        [paramKey]: {
          ...prev[catKey][paramKey],
          is_active: nextActive
        }
      }
    }));
  };

  const handleUpdateParamField = (catKey: string, paramKey: string, field: string, value: any) => {
    setCategorias(prev => ({
      ...prev,
      [catKey]: {
        ...prev[catKey],
        [paramKey]: {
          ...prev[catKey][paramKey],
          [field]: value
        }
      }
    }));
  };

  const handleDeleteParam = (catKey: string, paramKey: string) => {
    setCategorias(prev => {
      const copy = { ...(prev[catKey] || {}) };
      delete copy[paramKey];
      return { ...prev, [catKey]: copy };
    });
    setEditingParam(null);
    showToast('Parámetro Eliminado', `Se eliminó el parámetro '${paramKey}' del sistema.`, 'info');
  };

  // ── Vincular Columna a Parámetro ───────────────────────────────────────────

  const handleConfirmBinding = (sourceId: string, columnName: string, colType: string, colIndex: number) => {
    if (!linkingTarget) return;
    const { catKey, paramKey } = linkingTarget;

    const newBinding: DataBinding = {
      source_id: sourceId,
      column_name: columnName,
      columna_indice: colIndex,
      tipo_dato_requerido: colType,
      is_linked: true
    };

    setCategorias(prev => ({
      ...prev,
      [catKey]: {
        ...prev[catKey],
        [paramKey]: {
          ...prev[catKey][paramKey],
          data_binding: newBinding,
          is_active: true
        }
      }
    }));

    setIsLinkingModalOpen(false);
    setLinkingTarget(null);
    showToast('Columna Vinculada', `El umbral quedó anclado exitosamente a la columna ${columnName}.`, 'success');

    const param = categorias[catKey]?.[paramKey];
    if (param) {
      fetchLivePreview(catKey, paramKey, newBinding, param.valor, param.operador || '<=', param.metodo_evaluacion || 'POR_REGISTRO');
    }
  };

  // ── Live Preview en Tiempo Real ────────────────────────────────────────────

  const fetchLivePreview = async (
    catKey: string, 
    paramKey: string, 
    binding: DataBinding, 
    valor: number, 
    operador: string, 
    metodo: string
  ) => {
    const cacheKey = `${catKey}_${paramKey}`;
    setPreviewLoading(prev => ({ ...prev, [cacheKey]: true }));

    try {
      const res = await apiFetch(`${API_URL}/api/parametros/preview`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          source_id: binding.source_id,
          column_name: binding.column_name,
          operador: operador || '<=',
          valor_umbral: valor || 0,
          metodo_evaluacion: metodo || 'POR_REGISTRO'
        })
      });

      if (res.ok) {
        const json = await res.json();
        setLivePreviews(prev => ({ ...prev, [cacheKey]: json }));
      }
    } catch (e) {
      console.error('Error calculando preview:', e);
    } finally {
      setPreviewLoading(prev => ({ ...prev, [cacheKey]: false }));
    }
  };

  // ── Crear Nuevo Umbral ─────────────────────────────────────────────────────

  const handleCreateNewParam = () => {
    if (!newParamForm.nombre.trim() || !newParamForm.valor) {
      showToast('Campos Incompletos', 'Ingrese el nombre y el valor meta del umbral.', 'warning');
      return;
    }

    const keySlug = (newParamForm.key || newParamForm.nombre)
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9_]/g, '_');

    const newParam: ParamValue = {
      valor: parseFloat(newParamForm.valor) || 0,
      unidad: newParamForm.unidad || '%',
      descripcion: newParamForm.descripcion || `Regla de control para ${newParamForm.nombre}`,
      operador: newParamForm.operador,
      metodo_evaluacion: newParamForm.metodo_evaluacion,
      prioridad: newParamForm.prioridad,
      responsable: newParamForm.responsable || 'General',
      is_active: true,
      data_binding: {
        source_id: newParamForm.source_id,
        column_name: newParamForm.column_name,
        is_linked: Boolean(newParamForm.column_name)
      }
    };

    setCategorias(prev => ({
      ...prev,
      [newParamCategory]: {
        ...(prev[newParamCategory] || {}),
        [keySlug]: newParam
      }
    }));

    setIsNewParamModalOpen(false);
    setNewParamForm({
      key: '',
      nombre: '',
      valor: '',
      unidad: '%',
      descripcion: '',
      operador: '<=',
      metodo_evaluacion: 'POR_REGISTRO',
      prioridad: 'alta',
      responsable: '',
      source_id: 'fact_produccion',
      column_name: ''
    });

    showToast('Nuevo Umbral Creado', `Se agregó el umbral '${newParamForm.nombre}' a la categoría seleccionada.`, 'success');
  };

  // ── Chat Copilot IA ────────────────────────────────────────────────────────

  const handleSendAiMessage = async () => {
    if (!aiInputMessage.trim() || aiLoading) return;
    const msg = aiInputMessage.trim();
    setAiInputMessage('');

    setAiChatMessages(prev => [...prev, { sender: 'user', text: msg }]);
    setAiLoading(true);

    try {
      const res = await apiFetch(`${API_URL}/api/parametros/ai-suggest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: msg })
      });

      if (res.ok) {
        const json = await res.json();
        setAiChatMessages(prev => [
          ...prev,
          {
            sender: 'ai',
            text: json.response || 'Recomendación generada.',
            suggested_param: json.suggested_parameter
          }
        ]);
      } else {
        setAiChatMessages(prev => [
          ...prev,
          { sender: 'ai', text: 'No se pudo contactar con el asistente de IA en este momento.' }
        ]);
      }
    } catch (e) {
      setAiChatMessages(prev => [
        ...prev,
        { sender: 'ai', text: 'Error al comunicarse con el asistente de IA.' }
      ]);
    } finally {
      setAiLoading(false);
    }
  };

  const handleApplyAiSuggestedParam = (p: any) => {
    if (!p || !p.key) return;
    const catKey = p.categoria || 'custom';

    setNewParamCategory(catKey);
    setNewParamForm({
      key: p.key || '',
      nombre: p.nombre || p.key || '',
      valor: String(p.valor || ''),
      unidad: p.unidad || '%',
      descripcion: p.descripcion || `Parámetro sugerido por IA: ${p.nombre || p.key}`,
      operador: p.operador || '<=',
      metodo_evaluacion: p.metodo_evaluacion || 'POR_REGISTRO',
      prioridad: p.prioridad || 'alta',
      responsable: p.responsable || 'Dirección',
      source_id: p.source_id || 'fact_produccion',
      column_name: p.column_name || ''
    });

    setIsAiDrawerOpen(false);
    setTimeout(() => setIsNewParamModalOpen(true), 150);
  };

  // ── Escanear Excel existente ────────────────────────────────────────────────

  const handleScanExcel = async () => {
    if (!scannerSourceId && !scannerCategory) return;
    setScannerLoading(true);
    setScannerStubs([]);
    setStubValues({});
    try {
      const body: any = { categoria_sugerida: scannerCategory || undefined };
      if (scannerSourceId) body.source_id = scannerSourceId;

      const res = await apiFetch(`${API_URL}/api/parametros/scan-excel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      if (res.ok) {
        const json = await res.json();
        setScannerStubs(json.stubs || []);
        setScannerSourceLabel(json.source_label || scannerSourceId);
        const initVals: Record<string, any> = {};
        (json.stubs || []).forEach((s: any) => {
          initVals[s.column_name] = {
            valor: '',
            operador: s.suggested_operador || '<=',
            metodo: 'POR_REGISTRO',
            key: s.suggested_key,
            nombre: s.suggested_label,
            unidad: s.suggested_unidad || '',
            categoria: s.suggested_categoria || 'custom',
            descripcion: s.suggested_descripcion || ''
          };
        });
        setStubValues(initVals);
      }
    } catch (e) {
      console.error('Error al escanear excel:', e);
    } finally {
      setScannerLoading(false);
    }
  };

  const handleApplyStubs = () => {
    let applied = 0;
    scannerStubs.forEach(stub => {
      const vals = stubValues[stub.column_name];
      if (!vals || vals.valor === '' || vals.valor === undefined) return;

      const catKey = vals.categoria || stub.suggested_categoria || 'custom';
      const keySlug = (vals.key || stub.suggested_key || stub.column_name)
        .toLowerCase().replace(/[^a-z0-9_]/g, '_');

      const newParam: ParamValue = {
        valor: parseFloat(String(vals.valor)) || 0,
        unidad: vals.unidad || stub.suggested_unidad || '',
        descripcion: vals.descripcion || stub.suggested_descripcion || `Control sobre ${stub.column_name}`,
        operador: vals.operador || stub.suggested_operador || '<=',
        metodo_evaluacion: vals.metodo || 'POR_REGISTRO',
        prioridad: 'alta',
        responsable: 'General',
        is_active: true,
        data_binding: {
          source_id: stub.source_id,
          column_name: stub.column_name,
          columna_indice: stub.column_index,
          tipo_dato_requerido: stub.detected_type,
          is_linked: true
        }
      };

      setCategorias(prev => ({
        ...prev,
        [catKey]: {
          ...(prev[catKey] || {}),
          [keySlug]: newParam
        }
      }));
      applied++;
    });

    if (applied > 0) {
      setIsScannerOpen(false);
      setScannerStubs([]);
      showToast('Parámetros Aplicados', `Se agregaron ${applied} nuevos parámetros vinculados a columnas reales.`, 'success');
    }
  };

  // ── Estadísticas Generales de Parámetros ───────────────────────────────────

  const totalParams = Object.values(categorias).reduce((acc, cat) => acc + Object.keys(cat || {}).length, 0);
  const activeParamsCount = Object.values(categorias).reduce(
    (acc, cat) => acc + Object.values(cat || {}).filter(p => p.is_active).length, 0
  );
  const linkedParamsCount = Object.values(categorias).reduce(
    (acc, cat) => acc + Object.values(cat || {}).filter(p => p.data_binding?.is_linked).length, 0
  );

  const getReadableSourceCol = (binding?: DataBinding) => {
    if (!binding || !binding.source_id || !binding.column_name) return null;
    const sourceObj = dataSources.find(s => s.id === binding.source_id);
    const sourceTitle = sourceObj ? sourceObj.label : binding.source_id.replace('fact_', '').replace('dynamic_', '').toUpperCase();
    const colObj = sourceObj?.columns?.find(c => c.name === binding.column_name);
    const colLabel = colObj ? colObj.label : binding.column_name;
    return `${sourceTitle} · ${colLabel}`;
  };

  return (
    <AppLayout breadcrumb="Parámetros">
      <div className="max-w-7xl mx-auto space-y-6 pb-24">
        
        {/* ── Encabezado Principal Rediseñado ── */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white dark:bg-surface border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-xs">
          <div>
            <div className="flex items-center gap-3">
              <div className="p-3 rounded-2xl bg-primary/10 text-primary">
                <SlidersIcon className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-xl font-bold text-textMain">Centro de Control de Parámetros y Umbrales</h1>
                <p className="text-xs text-textMuted mt-0.5">
                  Calibre las reglas de negocio y metas que la IA y los dashboards auditarán automáticamente.
                </p>
              </div>
            </div>
          </div>

          {/* Botonera de Acciones Rápidas */}
          <div className="flex items-center gap-2 flex-wrap">
            {/* BOTÓN ESTRELLA: Auto-Vincular con IA */}
            <button
              onClick={handleAutoLink}
              disabled={autoLinking}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 text-white shadow-sm shadow-indigo-500/20 transition-all disabled:opacity-50"
              title="La IA escanea sus tablas y vincula automáticamente cada parámetro a la columna correspondiente"
            >
              {autoLinking ? (
                <Loader2Icon className="w-4 h-4 animate-spin" />
              ) : (
                <SparklesIcon className="w-4 h-4 text-amber-300 animate-pulse" />
              )}
              <span>{autoLinking ? 'Vinculando con IA...' : 'Auto-Vincular con IA'}</span>
            </button>

            <button
              onClick={() => setShowGuide(!showGuide)}
              className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 text-textMuted hover:text-textMain border border-slate-200 dark:border-slate-700 transition-all"
              title="Ver guía visual paso a paso"
            >
              <HelpCircleIcon className="w-4 h-4 text-primary" />
              <span className="hidden sm:inline">Guía de Uso</span>
            </button>

            <button
              onClick={() => setIsAiDrawerOpen(true)}
              className="flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs font-bold bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-500/20 hover:bg-indigo-100 dark:hover:bg-indigo-500/20 transition-all"
            >
              <BrainIcon className="w-4 h-4 text-indigo-500" />
              <span className="hidden sm:inline">Copilot IA</span>
            </button>

            <button
              onClick={() => setIsScannerOpen(prev => !prev)}
              className="flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs font-bold bg-sky-50 dark:bg-sky-500/10 text-sky-700 dark:text-sky-400 border border-sky-200 dark:border-sky-500/20 hover:bg-sky-100 dark:hover:bg-sky-500/20 transition-all"
            >
              <SearchIcon className="w-4 h-4" />
              <span className="hidden sm:inline">Escanear Excel</span>
            </button>

            <button
              onClick={handleSave}
              disabled={saving}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold bg-primary text-white hover:bg-primary/90 transition-all shadow-sm shadow-primary/20 disabled:opacity-50"
            >
              {saving ? <Loader2Icon className="w-4 h-4 animate-spin" /> : <SaveIcon className="w-4 h-4" />}
              <span>{saving ? 'Guardando...' : 'Guardar y Aplicar'}</span>
            </button>
          </div>
        </div>

        {/* ── Guía Visual Permanente (Acordeón Desplegable) ── */}
        <div className="bg-white dark:bg-surface border border-slate-200 dark:border-slate-800 rounded-3xl overflow-hidden shadow-xs transition-all">
          <div
            onClick={() => setShowGuide(!showGuide)}
            className="p-4 sm:p-5 flex items-center justify-between cursor-pointer hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors select-none"
          >
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-2xl bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
                <CompassIcon className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-textMain flex items-center gap-2">
                  <span>Guía de Calibración: ¿Cómo funciona el Control de Parámetros?</span>
                  <span className="text-[10px] font-normal px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-textMuted">
                    3 Pasos
                  </span>
                </h3>
                <p className="text-xs text-textMuted mt-0.5">
                  Conozca cómo opera el sistema antes y después de subir sus archivos Excel.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs text-primary font-semibold hidden sm:inline">
                {showGuide ? 'Ocultar pasos' : 'Ver explicación'}
              </span>
              <div className="p-1 rounded-lg text-textMuted">
                <ChevronDownIcon className={`w-4 h-4 transition-transform duration-200 ${showGuide ? 'rotate-180' : ''}`} />
              </div>
            </div>
          </div>

          <AnimatePresence>
            {showGuide && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.2 }}
                className="border-t border-slate-100 dark:border-slate-800 p-5 bg-gradient-to-br from-slate-50/50 via-indigo-50/20 to-purple-50/20 dark:from-slate-900/30 dark:via-indigo-950/10 dark:to-purple-950/10"
              >
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 text-xs mb-4">
                  {/* Paso 1 */}
                  <div className="bg-white dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-700/80 rounded-2xl p-4 space-y-2 shadow-xs">
                    <div className="flex items-center gap-2">
                      <span className="w-5 h-5 rounded-full bg-indigo-600 text-white font-bold flex items-center justify-center text-[10px]">1</span>
                      <p className="font-bold text-textMain">Defina sus Metas Empresariales</p>
                    </div>
                    <p className="text-textMuted text-[11px] leading-relaxed">
                      Active los interruptores de los parámetros que apliquen a su negocio y defina el valor meta deseado (ej: merma ≤ 5%, margen ≥ 20%). Puede crearlos antes o después de subir archivos.
                    </p>
                  </div>

                  {/* Paso 2 */}
                  <div className="bg-white dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-700/80 rounded-2xl p-4 space-y-2 shadow-xs">
                    <div className="flex items-center gap-2">
                      <span className="w-5 h-5 rounded-full bg-violet-600 text-white font-bold flex items-center justify-center text-[10px]">2</span>
                      <p className="font-bold text-textMain">Vinculación Automática con IA</p>
                    </div>
                    <p className="text-textMuted text-[11px] leading-relaxed">
                      Toque <strong>"Auto-Vincular con IA"</strong> para conectar cada meta con la columna de sus Excels. Si aún no subió archivos, el parámetro permanece activo como meta estratégica para el Chat IA.
                    </p>
                  </div>

                  {/* Paso 3 */}
                  <div className="bg-white dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-700/80 rounded-2xl p-4 space-y-2 shadow-xs">
                    <div className="flex items-center gap-2">
                      <span className="w-5 h-5 rounded-full bg-emerald-600 text-white font-bold flex items-center justify-center text-[10px]">3</span>
                      <p className="font-bold text-textMain">Auditoría en Tiempo Real</p>
                    </div>
                    <p className="text-textMuted text-[11px] leading-relaxed">
                      Al ingresar nuevos Excels, el motor evalúa cada fila contra estos límites, actualiza los tableros y alerta desviaciones en vivo.
                    </p>
                  </div>
                </div>

                {/* Banner de Recomendación Oficial de Flujo */}
                <div className="bg-gradient-to-r from-indigo-500/10 via-purple-500/10 to-emerald-500/10 border border-indigo-200 dark:border-indigo-500/30 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded-md bg-indigo-600 text-white text-[10px] font-bold uppercase tracking-wide">
                        Flujo Recomendado
                      </span>
                      <p className="font-bold text-textMain">Subir archivos en Ingesta primero → Tocar "Auto-Vincular con IA" aquí</p>
                    </div>
                    <p className="text-[11px] text-textMuted leading-relaxed">
                      Es el camino óptimo porque la IA empareja sobre columnas reales ya indexadas y calcula de inmediato el cumplimiento en vivo. Si prefiere configurar las metas antes, el sistema las conservará y las vinculará solas cuando suba los Excels.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleAutoLink}
                    disabled={autoLinking}
                    className="px-3.5 py-2 rounded-xl text-xs font-bold bg-primary text-white hover:bg-primary/90 transition-all shrink-0 shadow-xs flex items-center gap-1.5"
                  >
                    <SparklesIcon className="w-3.5 h-3.5" />
                    <span>Auto-Vincular Ahora</span>
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* ── Toast de Notificación Flotante ── */}
        <AnimatePresence>
          {toast && (
            <motion.div
              initial={{ opacity: 0, y: -15 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -15 }}
              className={`rounded-2xl p-4 flex items-center justify-between border shadow-lg ${
                toast.type === 'success' ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-500/30 text-emerald-900 dark:text-emerald-200' :
                toast.type === 'warning' ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-500/30 text-amber-900 dark:text-amber-200' :
                'bg-blue-50 dark:bg-blue-950/40 border-blue-300 dark:border-blue-500/30 text-blue-900 dark:text-blue-200'
              }`}
            >
              <div className="flex items-center gap-3">
                {toast.type === 'success' ? <CheckCircle2Icon className="w-5 h-5 text-emerald-500 shrink-0" /> :
                 toast.type === 'warning' ? <AlertTriangleIcon className="w-5 h-5 text-amber-500 shrink-0" /> :
                 <InfoIcon className="w-5 h-5 text-blue-500 shrink-0" />}
                <div>
                  <p className="text-xs font-bold">{toast.title}</p>
                  <p className="text-xs opacity-90 mt-0.5">{toast.message}</p>
                </div>
              </div>
              <button onClick={() => setToast(null)} className="p-1 rounded-lg hover:bg-black/5 dark:hover:bg-white/5">
                <XIcon className="w-4 h-4" />
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* ── Métricas y Estado de Trazabilidad ── */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white dark:bg-surface border border-slate-200 dark:border-slate-800 rounded-3xl p-4 flex items-center justify-between shadow-xs">
            <div>
              <p className="text-[11px] text-textMuted font-bold uppercase tracking-wider">Total Parámetros</p>
              <p className="text-2xl font-bold text-textMain mt-1">{totalParams}</p>
            </div>
            <div className="p-3 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-600">
              <SlidersIcon className="w-5 h-5" />
            </div>
          </div>

          <div className="bg-white dark:bg-surface border border-slate-200 dark:border-slate-800 rounded-3xl p-4 flex items-center justify-between shadow-xs">
            <div>
              <p className="text-[11px] text-textMuted font-bold uppercase tracking-wider">Parámetros Activos</p>
              <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1">
                {activeParamsCount} <span className="text-xs text-textMuted font-normal">/ {totalParams}</span>
              </p>
            </div>
            <div className="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600">
              <CheckCircle2Icon className="w-5 h-5" />
            </div>
          </div>

          <div className="bg-white dark:bg-surface border border-slate-200 dark:border-slate-800 rounded-3xl p-4 flex items-center justify-between shadow-xs">
            <div>
              <p className="text-[11px] text-textMuted font-bold uppercase tracking-wider">Columnas Vinculadas</p>
              <p className="text-2xl font-bold text-primary mt-1">
                {linkedParamsCount} <span className="text-xs text-textMuted font-normal">vinculados al 100%</span>
              </p>
            </div>
            <div className="p-3 rounded-2xl bg-indigo-50 dark:bg-indigo-500/10 text-primary">
              <Link2Icon className="w-5 h-5" />
            </div>
          </div>

          {/* OEE Readiness Status Card */}
          <div className={`border rounded-3xl p-4 flex items-center justify-between shadow-xs ${
            oeeReadiness?.can_activate 
              ? 'bg-emerald-50/50 dark:bg-emerald-500/5 border-emerald-200 dark:border-emerald-500/20' 
              : 'bg-amber-50/50 dark:bg-amber-500/5 border-amber-200 dark:border-amber-500/20'
          }`}>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-textMuted">Condición OEE Efectivo</p>
              <div className="flex items-center gap-1.5 mt-1">
                {oeeReadiness?.can_activate ? (
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 dark:text-emerald-400">
                    <UnlockIcon className="w-3.5 h-3.5" /> Habilitado
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-700 dark:text-amber-400">
                    <LockIcon className="w-3.5 h-3.5" /> Bloqueado (Faltan Paradas)
                  </span>
                )}
              </div>
            </div>
            <div className={`p-3 rounded-2xl ${
              oeeReadiness?.can_activate 
                ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700' 
                : 'bg-amber-100 dark:bg-amber-500/20 text-amber-700'
            }`}>
              <GaugeIcon className="w-5 h-5" />
            </div>
          </div>
        </div>

        {/* ── Barra de Filtros por Categoría (8 Categorías Oficiales) ── */}
        <div className="bg-white dark:bg-surface border border-slate-200 dark:border-slate-800 rounded-3xl p-3 flex flex-col md:flex-row items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center gap-1.5 overflow-x-auto w-full md:w-auto pb-1 md:pb-0 scrollbar-none">
            <button
              onClick={() => setActiveTab('todos')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
                activeTab === 'todos'
                  ? 'bg-primary text-white shadow-xs'
                  : 'text-textMuted hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              Todas ({totalParams})
            </button>

            {Object.entries(CATEGORY_META).map(([catKey, meta]) => {
              const count = Object.keys(categorias[catKey] || {}).length;
              const IconComponent = meta.icon;
              return (
                <button
                  key={catKey}
                  onClick={() => setActiveTab(catKey)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
                    activeTab === catKey
                      ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-xs'
                      : 'text-textMuted hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <IconComponent className={`w-3.5 h-3.5 ${meta.color}`} />
                  <span>{meta.label.split(' / ')[0]}</span>
                  <span className="text-[10px] opacity-70">({count})</span>
                </button>
              );
            })}
          </div>

          <div className="relative w-full md:w-64 shrink-0">
            <SearchIcon className="w-4 h-4 text-textMuted absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Buscar umbral o variable..."
              value={searchFilter}
              onChange={e => setSearchFilter(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-textMain focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </div>
        </div>

        {/* ── Acordeón de Categorías y Parámetros ── */}
        <div className="space-y-4">
          {Object.entries(CATEGORY_META).map(([catKey, meta]) => {
            if (activeTab !== 'todos' && activeTab !== catKey) return null;

            const categoryParams = categorias[catKey] || {};
            const paramEntries = Object.entries(categoryParams).filter(([pKey, pVal]) => {
              if (!searchFilter.trim()) return true;
              const query = searchFilter.toLowerCase();
              return (
                pKey.toLowerCase().includes(query) ||
                pVal.descripcion?.toLowerCase().includes(query) ||
                pVal.data_binding?.column_name?.toLowerCase().includes(query)
              );
            });

            if (activeTab === 'todos' && paramEntries.length === 0 && searchFilter.trim()) return null;

            const isExpanded = expandedCats[catKey] ?? true;
            const IconComponent = meta.icon;
            const activeInCat = Object.values(categoryParams).filter(p => p.is_active).length;

            return (
              <div
                key={catKey}
                className="bg-white dark:bg-surface border border-slate-200 dark:border-slate-800 rounded-3xl overflow-hidden shadow-xs"
              >
                {/* Cabecera de Categoría */}
                <div
                  onClick={() => setExpandedCats(prev => ({ ...prev, [catKey]: !isExpanded }))}
                  className="p-4 flex items-center justify-between cursor-pointer hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition-colors select-none"
                >
                  <div className="flex items-center gap-3">
                    <div className={`p-2.5 rounded-2xl ${meta.bgColor} ${meta.color}`}>
                      <IconComponent className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h2 className="text-sm font-bold text-textMain">{meta.label}</h2>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${meta.badgeBg}`}>
                          {activeInCat} activos / {Object.keys(categoryParams).length} total
                        </span>
                      </div>
                      <p className="text-xs text-textMuted mt-0.5">{meta.description}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setNewParamCategory(catKey);
                        setIsNewParamModalOpen(true);
                      }}
                      className="px-2.5 py-1 text-xs font-semibold rounded-lg text-primary hover:bg-primary/10 transition-colors flex items-center gap-1"
                    >
                      <PlusIcon className="w-3.5 h-3.5" />
                      <span>Agregar Umbral</span>
                    </button>

                    <div className="p-1 rounded-lg text-textMuted">
                      {isExpanded ? <ChevronUpIcon className="w-4 h-4" /> : <ChevronDownIcon className="w-4 h-4" />}
                    </div>
                  </div>
                </div>

                {/* Lista de Tarjetas de Parámetros */}
                {isExpanded && (
                  <div className="p-4 pt-0 border-t border-slate-100 dark:border-slate-800/80">
                    {paramEntries.length === 0 ? (
                      <div className="py-8 text-center text-xs text-textMuted">
                        <p>No hay umbrales configurados para esta categoría.</p>
                        <button
                          type="button"
                          onClick={() => {
                            setNewParamCategory(catKey);
                            setIsNewParamModalOpen(true);
                          }}
                          className="mt-2 text-primary font-bold hover:underline"
                        >
                          + Configurar el primer umbral
                        </button>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5 mt-3">
                        {paramEntries.map(([paramKey, param]) => {
                          const isOee = paramKey === 'oee_objetivo';
                          const isOeeBlocked = Boolean(isOee && oeeReadiness && !oeeReadiness.can_activate);
                          const readableSource = getReadableSourceCol(param.data_binding);

                          const isPreviewing = previewLoading[`${catKey}_${paramKey}`];
                          const liveData = livePreviews[`${catKey}_${paramKey}`];

                          return (
                            <div
                              key={paramKey}
                              className={`border rounded-3xl p-4 transition-all flex flex-col justify-between ${
                                param.is_active
                                  ? 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 shadow-xs'
                                  : 'bg-slate-50/50 dark:bg-slate-900/30 border-slate-200 dark:border-slate-800/80 opacity-75'
                              }`}
                            >
                              <div className="space-y-3">
                                {/* Encabezado de la Tarjeta */}
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-1.5">
                                      <h3 className="text-xs font-bold text-textMain truncate">
                                        {param.descripcion ? param.descripcion.split('.')[0] : paramKey.replace(/_/g, ' ').toUpperCase()}
                                      </h3>
                                    </div>
                                    <div className="flex items-center gap-2 mt-0.5 text-[10px] text-textMuted">
                                      {param.responsable && (
                                        <span className="bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded font-medium flex items-center gap-1">
                                          <UserCheckIcon className="w-3 h-3 text-slate-500" />
                                          <span>{param.responsable}</span>
                                        </span>
                                      )}
                                      {param.prioridad && (
                                        <span className={`px-1.5 py-0.5 rounded font-bold ${
                                          param.prioridad === 'alta' ? 'text-red-600 bg-red-50 dark:bg-red-500/10' :
                                          param.prioridad === 'media' ? 'text-amber-600 bg-amber-50 dark:bg-amber-500/10' :
                                          'text-blue-600 bg-blue-50 dark:bg-blue-500/10'
                                        }`}>
                                          {param.prioridad.toUpperCase()}
                                        </span>
                                      )}
                                    </div>
                                  </div>

                                  {/* Botón de Opciones Avanzadas & Switch */}
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => setEditingParam({ catKey, paramKey, param })}
                                      className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                                      title="Opciones avanzadas (Responsable, Prioridad, Periodicidad, Tolerancias)"
                                    >
                                      <Settings2Icon className="w-4 h-4" />
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => handleToggleActive(catKey, paramKey)}
                                      disabled={isOeeBlocked}
                                      className={`w-9 h-5 rounded-full transition-colors relative p-0.5 ${
                                        param.is_active ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-700'
                                      } ${isOeeBlocked ? 'opacity-40 cursor-not-allowed' : ''}`}
                                    >
                                      <div className={`w-4 h-4 rounded-full bg-white transition-transform ${
                                        param.is_active ? 'translate-x-4' : 'translate-x-0'
                                      }`} />
                                    </button>
                                  </div>
                                </div>

                                {/* Banner de Bloqueo de OEE */}
                                {isOeeBlocked && (
                                  <div className="p-2 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20 text-[10px] text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
                                    <LockIcon className="w-3 h-3 shrink-0" />
                                    <span>Requiere datos de Paradas de Máquina</span>
                                  </div>
                                )}

                                {/* Grilla de Controles con Custom Selects Estilizados */}
                                <div className="grid grid-cols-3 gap-2">
                                  <div>
                                    <label className="text-[9px] font-bold text-textMuted uppercase block mb-1">
                                      Regla
                                    </label>
                                    <CustomSelect
                                      value={param.operador || '<='}
                                      onChange={val => handleUpdateParamField(catKey, paramKey, 'operador', val)}
                                      options={OPERADOR_OPTIONS}
                                      disabled={!param.is_active}
                                    />
                                  </div>

                                  <div>
                                    <label className="text-[9px] font-bold text-textMuted uppercase block mb-1">
                                      Meta
                                    </label>
                                    <div className="flex items-center gap-1 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1.5 text-xs shadow-xs">
                                      <input
                                        type="number"
                                        value={param.valor}
                                        onChange={e => handleUpdateParamField(catKey, paramKey, 'valor', parseFloat(e.target.value) || 0)}
                                        disabled={!param.is_active}
                                        className="w-full font-bold text-textMain bg-transparent focus:outline-none"
                                      />
                                      <span className="text-[10px] text-textMuted font-bold shrink-0">{param.unidad}</span>
                                    </div>
                                  </div>

                                  <div>
                                    <label className="text-[9px] font-bold text-textMuted uppercase block mb-1">
                                      Evaluación
                                    </label>
                                    <CustomSelect
                                      value={param.metodo_evaluacion || 'POR_REGISTRO'}
                                      onChange={val => handleUpdateParamField(catKey, paramKey, 'metodo_evaluacion', val)}
                                      options={METODO_OPTIONS}
                                      disabled={!param.is_active}
                                    />
                                  </div>
                                </div>

                                {/* Conector Visual Amigable (Data Binding) */}
                                <div>
                                  {param.data_binding?.is_linked && readableSource ? (
                                    <div className="bg-emerald-50/70 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 rounded-xl p-2.5 flex items-center justify-between gap-2">
                                      <div className="flex items-center gap-2 min-w-0">
                                        <CheckCircle2Icon className="w-4 h-4 text-emerald-500 shrink-0" />
                                        <div className="min-w-0">
                                          <p className="text-[9px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                                            Auditoría en Vivo
                                          </p>
                                          <p className="text-xs font-bold text-textMain truncate">
                                            {readableSource}
                                          </p>
                                        </div>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setLinkingTarget({ catKey, paramKey, currentBinding: param.data_binding });
                                          setIsLinkingModalOpen(true);
                                        }}
                                        className="text-[11px] font-bold text-primary hover:underline shrink-0"
                                      >
                                        Cambiar
                                      </button>
                                    </div>
                                  ) : (
                                    <div className="bg-slate-50 dark:bg-slate-800/50 border border-dashed border-slate-300 dark:border-slate-700 rounded-xl p-2.5 flex items-center justify-between gap-2">
                                      <div className="flex items-center gap-2 min-w-0">
                                        <AlertCircleIcon className="w-4 h-4 text-amber-500 shrink-0" />
                                        <div className="min-w-0">
                                          <p className="text-[11px] text-textMuted font-medium truncate">Sin columna asignada</p>
                                          <p className="text-[9px] text-textMuted opacity-75 truncate">Meta teórica de referencia</p>
                                        </div>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setLinkingTarget({ catKey, paramKey, currentBinding: param.data_binding });
                                          setIsLinkingModalOpen(true);
                                        }}
                                        className="px-2.5 py-1 rounded-lg text-xs font-bold bg-primary text-white hover:bg-primary/90 transition-all flex items-center gap-1 shadow-xs shrink-0"
                                      >
                                        <Link2Icon className="w-3 h-3" />
                                        <span>Vincular</span>
                                      </button>
                                    </div>
                                  )}
                                </div>
                              </div>

                              {/* Live Preview de Cumplimiento */}
                              {param.is_active && param.data_binding?.is_linked && (
                                <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800 text-[11px]">
                                  {isPreviewing ? (
                                    <div className="flex items-center gap-1.5 text-textMuted py-0.5">
                                      <Loader2Icon className="w-3 h-3 animate-spin text-primary" />
                                      <span>Evaluando sobre datos reales...</span>
                                    </div>
                                  ) : liveData && liveData.has_data ? (
                                    <div className="flex items-center justify-between gap-2">
                                      <div className="text-textMuted text-[10px]">
                                        <span>Rango: <strong>{liveData.min_val}</strong> - <strong>{liveData.max_val}</strong> | Prom: <strong>{liveData.avg_val}</strong></span>
                                      </div>
                                      <span className={`font-bold px-2 py-0.5 rounded-full text-[10px] ${
                                        liveData.compliance_pct >= 90 ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300' :
                                        liveData.compliance_pct >= 70 ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300' :
                                        'bg-red-100 text-red-800 dark:bg-red-500/20 dark:text-red-300'
                                      }`}>
                                        {liveData.compliance_pct}% Cumplimiento
                                      </span>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => fetchLivePreview(catKey, paramKey, param.data_binding!, param.valor, param.operador || '<=', param.metodo_evaluacion || 'POR_REGISTRO')}
                                      className="text-primary hover:underline text-[10px] font-semibold flex items-center gap-1"
                                    >
                                      <EyeIcon className="w-3 h-3" /> Calcular cumplimiento en vivo
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* ── Panel: Escanear Excel y crear parámetros ── */}
        <AnimatePresence>
          {isScannerOpen && (
            <motion.div
              key="scanner-panel"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="overflow-hidden"
            >
              <div className="bg-sky-50/60 dark:bg-sky-500/5 border border-sky-200 dark:border-sky-500/30 rounded-3xl p-5 space-y-4 shadow-sm">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 rounded-xl bg-sky-100 dark:bg-sky-500/20 text-sky-700 dark:text-sky-400">
                      <SearchIcon className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-textMain">Escanear Excel y crear parámetros automáticamente</h3>
                      <p className="text-xs text-textMuted">La IA detecta columnas numéricas y sugiere parámetros para que usted solo rellene los valores umbral.</p>
                    </div>
                  </div>
                  <button onClick={() => setIsScannerOpen(false)} className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600">
                    <XIcon className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-[10px] font-bold text-textMuted uppercase block mb-1">Fuente de datos cargada</label>
                    <select
                      value={scannerSourceId}
                      onChange={e => setScannerSourceId(e.target.value)}
                      className="w-full text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-textMain focus:ring-2 focus:ring-primary/20"
                    >
                      <option value="">— Seleccionar fuente —</option>
                      {dataSources.map(src => (
                        <option key={src.id} value={src.id}>{src.label}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[10px] font-bold text-textMuted uppercase block mb-1">Categoría empresarial</label>
                    <select
                      value={scannerCategory}
                      onChange={e => setScannerCategory(e.target.value)}
                      className="w-full text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-textMain focus:ring-2 focus:ring-primary/20"
                    >
                      <option value="">— Indicar categoría —</option>
                      {Object.entries(CATEGORY_META).map(([k, m]) => (
                        <option key={k} value={k}>{m.label}</option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-end">
                    <button
                      onClick={handleScanExcel}
                      disabled={scannerLoading || !scannerSourceId}
                      className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold bg-sky-600 text-white hover:bg-sky-700 transition-all disabled:opacity-40"
                    >
                      {scannerLoading
                        ? <><Loader2Icon className="w-4 h-4 animate-spin" /><span>Analizando con IA...</span></>
                        : <><SearchIcon className="w-4 h-4" /><span>Escanear y generar parámetros</span></>
                      }
                    </button>
                  </div>
                </div>

                {/* Tarjetas de Stubs */}
                {scannerStubs.length > 0 && (
                  <div className="space-y-3 pt-2 border-t border-sky-200 dark:border-sky-500/20">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-bold text-textMain">
                        {scannerStubs.length} columnas detectadas en <strong>{scannerSourceLabel}</strong> — complete los valores meta:
                      </p>
                      <button
                        onClick={handleApplyStubs}
                        className="px-4 py-2 rounded-xl text-xs font-bold bg-primary text-white hover:bg-primary/90 transition-all flex items-center gap-1.5 shadow-xs"
                      >
                        <CheckIcon className="w-3.5 h-3.5" />
                        <span>Aplicar parámetros configurados</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {scannerStubs.map(stub => {
                        const vals = stubValues[stub.column_name] || {};
                        const hasValue = vals.valor !== '' && vals.valor !== undefined;
                        return (
                          <div
                            key={stub.column_name}
                            className={`bg-white dark:bg-slate-800 border rounded-2xl p-4 space-y-3 text-xs transition-all shadow-xs ${
                              hasValue ? 'border-emerald-300 dark:border-emerald-500/40' : 'border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <input
                                  value={vals.nombre || ''}
                                  onChange={e => setStubValues(prev => ({ ...prev, [stub.column_name]: { ...prev[stub.column_name], nombre: e.target.value } }))}
                                  placeholder={stub.suggested_label}
                                  className="font-bold text-textMain bg-transparent focus:outline-none w-full text-sm"
                                />
                                <p className="text-[10px] text-textMuted mt-0.5">
                                  col: <code className="bg-slate-100 dark:bg-slate-700 px-1 py-0.5 rounded">{stub.column_name}</code>
                                  {stub.sample?.length > 0 && <span className="ml-1">· Muestras: {stub.sample.slice(0, 3).join(', ')}</span>}
                                </p>
                              </div>
                              <span className={`text-[9px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                                stub.detected_type === 'NUMBER' ? 'bg-blue-100 text-blue-800' :
                                stub.detected_type === 'CURRENCY' ? 'bg-emerald-100 text-emerald-800' :
                                'bg-purple-100 text-purple-800'
                              }`}>
                                {stub.detected_type}
                              </span>
                            </div>

                            <div className="grid grid-cols-3 gap-2">
                              <div>
                                <label className="text-[9px] text-textMuted font-bold uppercase block mb-1">Regla</label>
                                <CustomSelect
                                  value={vals.operador || '<='}
                                  onChange={v => setStubValues(prev => ({ ...prev, [stub.column_name]: { ...prev[stub.column_name], operador: v } }))}
                                  options={OPERADOR_OPTIONS}
                                />
                              </div>

                              <div>
                                <label className="text-[9px] text-textMuted font-bold uppercase block mb-1">
                                  Valor Meta <span className="text-red-500">*</span>
                                </label>
                                <input
                                  type="number"
                                  placeholder="Ej: 5.0"
                                  value={vals.valor || ''}
                                  onChange={e => setStubValues(prev => ({ ...prev, [stub.column_name]: { ...prev[stub.column_name], valor: e.target.value } }))}
                                  className={`w-full bg-slate-50 dark:bg-slate-900 border rounded-xl px-2.5 py-1.5 text-textMain font-bold text-xs focus:outline-none focus:ring-2 focus:ring-primary/20 ${
                                    hasValue ? 'border-emerald-400' : 'border-slate-200 dark:border-slate-700'
                                  }`}
                                />
                              </div>

                              <div>
                                <label className="text-[9px] text-textMuted font-bold uppercase block mb-1">Unidad</label>
                                <input
                                  type="text"
                                  placeholder="%"
                                  value={vals.unidad || ''}
                                  onChange={e => setStubValues(prev => ({ ...prev, [stub.column_name]: { ...prev[stub.column_name], unidad: e.target.value } }))}
                                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-2 py-1.5 text-textMain text-xs"
                                />
                              </div>
                            </div>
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

        {/* ── MODAL: Opciones Avanzadas de Parámetro (Responsable, Prioridad, Periodicidad, Tolerancias, Eliminar) ── */}
        <AnimatePresence>
          {editingParam && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm">
              <motion.div
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="bg-white dark:bg-surface border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh]"
              >
                <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50/50 dark:bg-slate-900/50">
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 rounded-xl bg-primary/10 text-primary">
                      <Settings2Icon className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-base font-bold text-textMain">Opciones Avanzadas del Parámetro</h3>
                      <p className="text-xs text-textMuted">
                        {editingParam.paramKey.replace(/_/g, ' ').toUpperCase()} · Categoría: {CATEGORY_META[editingParam.catKey]?.label}
                      </p>
                    </div>
                  </div>
                  <button onClick={() => setEditingParam(null)} className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600">
                    <XIcon className="w-5 h-5" />
                  </button>
                </div>

                <div className="p-6 flex-1 overflow-y-auto space-y-4 text-xs">
                  <div>
                    <label className="font-bold text-textMain block mb-1">Descripción / Propósito</label>
                    <textarea
                      rows={2}
                      value={editingParam.param.descripcion || ''}
                      onChange={e => {
                        const val = e.target.value;
                        setEditingParam(prev => prev ? { ...prev, param: { ...prev.param, descripcion: val } } : null);
                        handleUpdateParamField(editingParam.catKey, editingParam.paramKey, 'descripcion', val);
                      }}
                      className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-textMain focus:ring-2 focus:ring-primary/20"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="font-bold text-textMain block mb-1">Responsable del Área</label>
                      <input
                        type="text"
                        placeholder="Ej: Producción, Calidad, Dirección"
                        value={editingParam.param.responsable || ''}
                        onChange={e => {
                          const val = e.target.value;
                          setEditingParam(prev => prev ? { ...prev, param: { ...prev.param, responsable: val } } : null);
                          handleUpdateParamField(editingParam.catKey, editingParam.paramKey, 'responsable', val);
                        }}
                        className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-textMain font-medium"
                      />
                    </div>

                    <div>
                      <label className="font-bold text-textMain block mb-1">Prioridad</label>
                      <CustomSelect
                        value={editingParam.param.prioridad || 'alta'}
                        onChange={val => {
                          setEditingParam(prev => prev ? { ...prev, param: { ...prev.param, prioridad: val as any } } : null);
                          handleUpdateParamField(editingParam.catKey, editingParam.paramKey, 'prioridad', val);
                        }}
                        options={PRIORIDAD_OPTIONS}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="font-bold text-textMain block mb-1">Periodicidad de Auditoría</label>
                      <CustomSelect
                        value={editingParam.param.periodicidad || 'mensual'}
                        onChange={val => {
                          setEditingParam(prev => prev ? { ...prev, param: { ...prev.param, periodicidad: val } } : null);
                          handleUpdateParamField(editingParam.catKey, editingParam.paramKey, 'periodicidad', val);
                        }}
                        options={PERIODICIDAD_OPTIONS}
                      />
                    </div>

                    <div>
                      <label className="font-bold text-textMain block mb-1">Unidad de Medida</label>
                      <input
                        type="text"
                        value={editingParam.param.unidad || ''}
                        onChange={e => {
                          const val = e.target.value;
                          setEditingParam(prev => prev ? { ...prev, param: { ...prev.param, unidad: val } } : null);
                          handleUpdateParamField(editingParam.catKey, editingParam.paramKey, 'unidad', val);
                        }}
                        className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-textMain font-bold"
                      />
                    </div>
                  </div>

                  <div className="border-t border-slate-100 dark:border-slate-800 pt-3">
                    <label className="font-bold text-textMain block mb-2">Rango de Tolerancia Admisible</label>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <span className="text-[10px] text-textMuted block mb-1">Valor Mínimo Admisible</span>
                        <input
                          type="number"
                          placeholder="Sin límite inferior"
                          value={editingParam.param.valor_minimo ?? ''}
                          onChange={e => {
                            const val = e.target.value === '' ? undefined : parseFloat(e.target.value);
                            setEditingParam(prev => prev ? { ...prev, param: { ...prev.param, valor_minimo: val } } : null);
                            handleUpdateParamField(editingParam.catKey, editingParam.paramKey, 'valor_minimo', val);
                          }}
                          className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-textMain"
                        />
                      </div>
                      <div>
                        <span className="text-[10px] text-textMuted block mb-1">Valor Máximo Admisible</span>
                        <input
                          type="number"
                          placeholder="Sin límite superior"
                          value={editingParam.param.valor_maximo ?? ''}
                          onChange={e => {
                            const val = e.target.value === '' ? undefined : parseFloat(e.target.value);
                            setEditingParam(prev => prev ? { ...prev, param: { ...prev.param, valor_maximo: val } } : null);
                            handleUpdateParamField(editingParam.catKey, editingParam.paramKey, 'valor_maximo', val);
                          }}
                          className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-textMain"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="p-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => handleDeleteParam(editingParam.catKey, editingParam.paramKey)}
                    className="px-3 py-2 rounded-xl text-red-600 hover:bg-red-50 dark:hover:bg-red-500/10 font-bold text-xs flex items-center gap-1.5 transition-colors"
                  >
                    <TrashIcon className="w-3.5 h-3.5" />
                    <span>Eliminar Parámetro</span>
                  </button>

                  <button
                    onClick={() => {
                      setEditingParam(null);
                      showToast('Configuración Actualizada', 'Los datos avanzados del parámetro han sido actualizados.', 'success');
                    }}
                    className="px-5 py-2 rounded-xl font-bold bg-primary text-white hover:bg-primary/90 transition-all shadow-xs"
                  >
                    Listo
                  </button>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* ── MODAL: Configurar Nuevo Umbral ── */}
        <AnimatePresence>
          {isNewParamModalOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm">
              <motion.div
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="bg-white dark:bg-surface border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh]"
              >
                <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50/50 dark:bg-slate-900/50">
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 rounded-xl bg-primary/10 text-primary">
                      <PlusIcon className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-base font-bold text-textMain">Nuevo Umbral de Control</h3>
                      <p className="text-xs text-textMuted">Defina una regla o límite operativo para su empresa</p>
                    </div>
                  </div>
                  <button onClick={() => setIsNewParamModalOpen(false)} className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600">
                    <XIcon className="w-5 h-5" />
                  </button>
                </div>

                <div className="p-6 flex-1 overflow-y-auto space-y-4 text-xs">
                  {/* Selector Visual de Categorías */}
                  <div>
                    <label className="font-bold text-textMain block mb-2">Categoría del Umbral</label>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {Object.entries(CATEGORY_META).map(([k, m]) => {
                        const IconComp = m.icon;
                        const isSelected = newParamCategory === k;
                        return (
                          <button
                            key={k}
                            type="button"
                            onClick={() => setNewParamCategory(k)}
                            className={`p-2.5 rounded-xl border text-center flex flex-col items-center gap-1 transition-all ${
                              isSelected
                                ? 'bg-primary/10 border-primary text-primary font-bold shadow-xs'
                                : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-textMuted hover:border-slate-400'
                            }`}
                          >
                            <IconComp className={`w-4 h-4 ${m.color}`} />
                            <span className="text-[10px] truncate w-full">{m.label.split(' / ')[0]}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="font-bold text-textMain block mb-1">Nombre del Umbral</label>
                    <input
                      type="text"
                      placeholder="Ej: Límite de Scrap por Turno, Meta de Facturación"
                      value={newParamForm.nombre}
                      onChange={e => setNewParamForm(prev => ({ ...prev, nombre: e.target.value }))}
                      className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-textMain focus:ring-2 focus:ring-primary/20"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="font-bold text-textMain block mb-1">Regla / Operador</label>
                      <CustomSelect
                        value={newParamForm.operador}
                        onChange={v => setNewParamForm(prev => ({ ...prev, operador: v as any }))}
                        options={OPERADOR_OPTIONS}
                      />
                    </div>

                    <div>
                      <label className="font-bold text-textMain block mb-1">Valor Meta & Unidad</label>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          placeholder="Ej: 5.0"
                          value={newParamForm.valor}
                          onChange={e => setNewParamForm(prev => ({ ...prev, valor: e.target.value }))}
                          className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-2 text-textMain font-bold"
                        />
                        <input
                          type="text"
                          placeholder="%"
                          value={newParamForm.unidad}
                          onChange={e => setNewParamForm(prev => ({ ...prev, unidad: e.target.value }))}
                          className="w-16 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-2 py-2 text-textMain text-center font-bold"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="font-bold text-textMain block mb-1">Método de Evaluación</label>
                      <CustomSelect
                        value={newParamForm.metodo_evaluacion}
                        onChange={v => setNewParamForm(prev => ({ ...prev, metodo_evaluacion: v as any }))}
                        options={METODO_OPTIONS}
                      />
                    </div>

                    <div>
                      <label className="font-bold text-textMain block mb-1">Prioridad</label>
                      <CustomSelect
                        value={newParamForm.prioridad}
                        onChange={v => setNewParamForm(prev => ({ ...prev, prioridad: v as any }))}
                        options={PRIORIDAD_OPTIONS}
                      />
                    </div>
                  </div>

                  <div>
                    <label className="font-bold text-textMain block mb-1">Descripción / Propósito</label>
                    <textarea
                      placeholder="Explique el propósito de este umbral para su equipo o la IA..."
                      value={newParamForm.descripcion}
                      onChange={e => setNewParamForm(prev => ({ ...prev, descripcion: e.target.value }))}
                      rows={2}
                      className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-textMain focus:ring-2 focus:ring-primary/20"
                    />
                  </div>
                </div>

                <div className="p-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 flex items-center justify-end gap-2">
                  <button
                    onClick={() => setIsNewParamModalOpen(false)}
                    className="px-4 py-2 rounded-xl font-semibold text-textMuted hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    Cancelar
                  </button>
                  <button
                    onClick={handleCreateNewParam}
                    className="px-5 py-2 rounded-xl font-bold bg-primary text-white hover:bg-primary/90 transition-all shadow-xs"
                  >
                    Crear Umbral
                  </button>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* ── MODAL CENTRADO: Copilot IA de Parámetros ── */}
        <AnimatePresence>
          {isAiDrawerOpen && (
            <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md">
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: 15 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 15 }}
                className="bg-white dark:bg-surface border border-slate-200 dark:border-slate-800 w-full max-w-2xl h-[85vh] max-h-[720px] rounded-3xl shadow-2xl flex flex-col overflow-hidden"
              >
                {/* Header del Copilot */}
                <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-gradient-to-r from-indigo-50/80 via-purple-50/80 to-blue-50/80 dark:from-indigo-950/40 dark:via-purple-950/40 dark:to-blue-950/40">
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 rounded-2xl bg-gradient-to-br from-indigo-500 to-purple-600 text-white shadow-md shadow-indigo-500/20">
                      <BrainIcon className="w-6 h-6" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-bold text-textMain">Copilot IA de Parámetros</h3>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300">
                          Especialista en Benchmarks
                        </span>
                      </div>
                      <p className="text-xs text-textMuted mt-0.5">
                        Calibre límites, metas de planta, finanzas o personal mediante lenguaje natural
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => setIsAiDrawerOpen(false)}
                    className="p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                  >
                    <XIcon className="w-5 h-5" />
                  </button>
                </div>

                {/* Chips de Sugerencias Rápidas */}
                <div className="px-4 py-2.5 bg-slate-50/70 dark:bg-slate-900/50 border-b border-slate-100 dark:border-slate-800/80 flex items-center gap-2 overflow-x-auto scrollbar-none text-[11px]">
                  <span className="text-textMuted font-bold shrink-0 flex items-center gap-1">
                    <SparklesIcon className="w-3.5 h-3.5 text-primary" />
                    <span>Sugerencias rápidas:</span>
                  </span>
                  {[
                    { label: 'Límite de Scrap ≤ 4%', text: 'Sugerir un umbral de límite de scrap o merma del 4% para producción' },
                    { label: 'Margen Bruto ≥ 25%', text: 'Establecer una meta de margen bruto mínimo del 25% en finanzas' },
                    { label: 'Ausentismo ≤ 3%', text: 'Definir una tasa de ausentismo máxima del 3% para personal' },
                    { label: 'OEE Objetivo 85%', text: 'Calibrar la meta de OEE global de planta en 85%' },
                    { label: 'Stock de Seguridad', text: 'Sugerir un parámetro de stock mínimo de seguridad para inventario' }
                  ].map((chip, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        setAiInputMessage(chip.text);
                      }}
                      className="px-2.5 py-1 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-primary/60 text-textMain hover:text-primary transition-all whitespace-nowrap shrink-0 font-medium shadow-xs"
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>

                {/* Mensajes del Chat */}
                <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 text-xs">
                  {aiChatMessages.map((msg, i) => (
                    <div
                      key={i}
                      className={`flex flex-col ${msg.sender === 'user' ? 'items-end' : 'items-start'}`}
                    >
                      <div
                        className={`p-3.5 sm:p-4 rounded-2xl max-w-[85%] leading-relaxed ${
                          msg.sender === 'user'
                            ? 'bg-gradient-to-r from-indigo-600 to-primary text-white rounded-br-none shadow-md shadow-indigo-500/10'
                            : 'bg-slate-100 dark:bg-slate-800/90 border border-slate-200/60 dark:border-slate-700/60 text-textMain rounded-bl-none shadow-xs'
                        }`}
                      >
                        <p>{msg.text}</p>
                      </div>

                      {/* Tarjeta de Parámetro Recomendado */}
                      {msg.suggested_param && (
                        <div className="mt-3 p-4 bg-gradient-to-br from-indigo-50/90 via-purple-50/90 to-blue-50/90 dark:from-indigo-950/50 dark:via-purple-950/50 dark:to-blue-950/50 border border-indigo-200 dark:border-indigo-500/30 rounded-2xl w-full max-w-[90%] space-y-2.5 shadow-sm">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-1.5 text-indigo-700 dark:text-indigo-300 font-bold">
                              <SparklesIcon className="w-4 h-4 text-indigo-500 animate-pulse" />
                              <span>Umbral Configurado por IA</span>
                            </div>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-500/20 text-indigo-600 dark:text-indigo-400">
                              {CATEGORY_META[msg.suggested_param.categoria]?.label || msg.suggested_param.categoria}
                            </span>
                          </div>

                          <div className="grid grid-cols-2 gap-2 bg-white/80 dark:bg-slate-900/60 p-2.5 rounded-xl border border-indigo-100 dark:border-indigo-500/20">
                            <div>
                              <p className="text-[10px] text-textMuted uppercase font-bold">Nombre</p>
                              <p className="font-bold text-textMain">{msg.suggested_param.nombre}</p>
                            </div>
                            <div>
                              <p className="text-[10px] text-textMuted uppercase font-bold">Meta Calibrada</p>
                              <p className="font-bold text-emerald-600 dark:text-emerald-400">
                                {msg.suggested_param.operador} {msg.suggested_param.valor} {msg.suggested_param.unidad}
                              </p>
                            </div>
                          </div>

                          <button
                            onClick={() => handleApplyAiSuggestedParam(msg.suggested_param)}
                            className="w-full py-2.5 px-4 bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 text-white rounded-xl font-bold flex items-center justify-center gap-2 transition-all shadow-sm shadow-indigo-500/20"
                          >
                            <PlusIcon className="w-4 h-4" />
                            <span>Aplicar y Guardar este Umbral</span>
                          </button>
                        </div>
                      )}
                    </div>
                  ))}

                  {aiLoading && (
                    <div className="flex items-center gap-2 text-textMuted text-xs p-3 bg-slate-100/50 dark:bg-slate-800/40 rounded-2xl w-max">
                      <Loader2Icon className="w-4 h-4 animate-spin text-primary" />
                      <span>El asistente está calculando las mejores referencias para su rubro...</span>
                    </div>
                  )}
                  <div ref={chatBottomRef} />
                </div>

                {/* Input del Chat */}
                <div className="p-3 sm:p-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 flex items-center gap-2.5">
                  <input
                    type="text"
                    placeholder="Escriba su consulta (ej: 'Recomendar límite de ausentismo del 3% en RRHH')..."
                    value={aiInputMessage}
                    onChange={e => setAiInputMessage(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && handleSendAiMessage()}
                    className="flex-1 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl px-4 py-3 text-textMain focus:outline-none focus:ring-2 focus:ring-primary/20 shadow-xs"
                  />
                  <button
                    onClick={handleSendAiMessage}
                    disabled={aiLoading || !aiInputMessage.trim()}
                    className="p-3 rounded-2xl bg-gradient-to-r from-indigo-600 to-primary text-white hover:from-indigo-700 hover:to-primary/90 transition-all disabled:opacity-40 shadow-sm shadow-indigo-500/20 shrink-0"
                  >
                    <SendIcon className="w-4 h-4" />
                  </button>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* ── MODAL: Vincular Columna a Parámetro ── */}
        <AnimatePresence>
          {isLinkingModalOpen && linkingTarget && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm">
              <motion.div
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="bg-white dark:bg-surface border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden"
              >
                {/* Header del Modal */}
                <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50/50 dark:bg-slate-900/50">
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 rounded-xl bg-primary/10 text-primary">
                      <Link2Icon className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-base font-bold text-textMain">
                        Vincular Columna del Excel al Umbral
                      </h3>
                      <p className="text-xs text-textMuted">
                        Parámetro: <strong className="text-textMain">{linkingTarget.paramKey.replace(/_/g, ' ')}</strong>
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => setIsLinkingModalOpen(false)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
                  >
                    <XIcon className="w-5 h-5" />
                  </button>
                </div>

                {/* Contenido del Modal */}
                <div className="p-6 flex-1 overflow-y-auto space-y-4">
                  <div className="bg-sky-50 dark:bg-sky-500/10 border border-sky-200 dark:border-sky-500/30 rounded-2xl p-3.5 flex items-start gap-2.5 text-xs text-sky-800 dark:text-sky-300">
                    <InfoIcon className="w-4 h-4 shrink-0 mt-0.5 text-sky-600" />
                    <p>
                      Seleccione la columna de datos reales que el sistema evaluará para este umbral de negocio.
                    </p>
                  </div>

                  <div className="space-y-4">
                    {dataSources.map(src => (
                      <div key={src.id} className="border border-slate-200 dark:border-slate-700/80 rounded-2xl p-4 bg-slate-50/40 dark:bg-slate-800/30">
                        <div className="flex items-center justify-between mb-3">
                          <h4 className="text-xs font-bold text-textMain flex items-center gap-2">
                            <DatabaseIcon className="w-4 h-4 text-primary" />
                            <span>{src.label}</span>
                          </h4>
                          <span className="text-[11px] text-textMuted">
                            {src.columns?.length || 0} columnas detectadas
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {src.columns?.map((col, idx) => {
                            const isSelected = linkingTarget.currentBinding?.source_id === src.id &&
                                               linkingTarget.currentBinding?.column_name === col.name;
                            const isNumeric = col.type === 'NUMBER' || col.type === 'CURRENCY' || col.type === 'PERCENTAGE';

                            return (
                              <button
                                key={col.name}
                                type="button"
                                onClick={() => handleConfirmBinding(src.id, col.name, col.type, idx)}
                                className={`text-left p-3 rounded-xl border text-xs transition-all flex items-center justify-between ${
                                  isSelected
                                    ? 'bg-primary/10 border-primary text-primary font-bold shadow-xs'
                                    : isNumeric
                                    ? 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-textMain hover:border-primary hover:shadow-xs'
                                    : 'bg-slate-100 dark:bg-slate-900 border-transparent text-slate-400 cursor-not-allowed opacity-60'
                                }`}
                                disabled={!isNumeric}
                              >
                                <div className="min-w-0 pr-2">
                                  <p className="font-bold truncate">{col.label}</p>
                                  <p className="text-[10px] text-textMuted truncate mt-0.5">col: {col.name}</p>
                                </div>
                                <span className={`text-[9px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                                  isNumeric ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300' : 'bg-slate-200 text-slate-600'
                                }`}>
                                  {col.type}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

      </div>
    </AppLayout>
  );
}

export default ParametrosPage;