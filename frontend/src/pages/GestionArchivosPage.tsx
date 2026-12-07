import API_URL from '../config/api';
import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { AppLayout } from '../components/AppLayout';
import {
  FileIcon, UploadCloudIcon, EyeIcon, RefreshCwIcon, Trash2Icon, XIcon,
  FileTextIcon, FileSpreadsheetIcon, CheckCircle2Icon, AlertCircleIcon,
  StopCircleIcon, ClockIcon, PlayCircleIcon, HardDriveIcon, SearchIcon,
  FilterIcon, DownloadIcon, FolderIcon, MoreVerticalIcon, LayoutGridIcon,
  ListIcon, TrendingUpIcon, ActivityIcon, ArchiveIcon,
  FactoryIcon, DollarSignIcon, UsersIcon, LayersIcon, DatabaseIcon, SparklesIcon, ChevronDownIcon,
  BarChart3Icon, BrainIcon, ZapIcon, CheckIcon, PencilIcon, AlertTriangleIcon, InboxIcon, XCircleIcon
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useToast } from '../components/Toast';
import { FloatingTooltip } from '../components/ui';

export function GestionArchivosPage() {
  const navigate = useNavigate();
  const { apiFetch, activeTenant, user } = useAuth();
  const isOperario = (user?.role || '').toLowerCase() === 'operario' || (user?.role || '').toLowerCase() === 'viewer';
  const { error, success, info } = useToast();
  const [archivosProcesados, setArchivosProcesados] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'procesados' | 'recibidos' | 'guardados' | 'patrones'>(() => isOperario ? 'guardados' : 'procesados');
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  
  // States for features
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMenuOpen, setFilterMenuOpen] = useState(false);
  const [filterStatus, setFilterStatus] = useState<string>('TODOS');
  const [activeModule, setActiveModule] = useState<string>('Todos');
  const [moduleMenuOpen, setModuleMenuOpen] = useState(false);
  const [openProcessMenu, setOpenProcessMenu] = useState<number | null>(null);
  const [openActionMenuId, setOpenActionMenuId] = useState<number | null>(null);
  const filterRef = useRef<HTMLDivElement>(null);
  const moduleRef = useRef<HTMLDivElement>(null);
  const actionMenuRef = useRef<HTMLDivElement>(null);
  const [expandedLogs, setExpandedLogs] = useState<Record<number, boolean>>({});
  const toggleLog = (id: number) => setExpandedLogs(prev => ({ ...prev, [id]: !prev[id] }));

  useEffect(() => {
    function handleActionClickOutside(e: MouseEvent) {
      if (actionMenuRef.current && !actionMenuRef.current.contains(e.target as Node)) {
        setOpenActionMenuId(null);
      }
    }
    document.addEventListener('mousedown', handleActionClickOutside);
    return () => document.removeEventListener('mousedown', handleActionClickOutside);
  }, []);

  const filterOptions = ['TODOS', 'COMPLETADO', 'CON_ADVERTENCIAS', 'COMPLETADO (MODIFICADO)', 'REQUIERE AUDITORÍA', 'PROCESANDO', 'ERROR', 'PENDIENTE', 'CANCELADO'];
  const modules = [
    'Todos', 
    'Productivo / Planta', 
    'Financiero / Contable', 
    'Recursos Humanos', 
    'Asistencia / Personal', 
    'Ventas y Marketing', 
    'Inventario / Stock', 
    'Logística / Distribución', 
    'Otro...'
  ];

  const uploadCategories = [
    { label: 'Productivo / Planta', icon: FactoryIcon, color: 'text-indigo-500', bg: 'bg-indigo-50 dark:bg-indigo-500/10' },
    { label: 'Financiero / Contable', icon: DollarSignIcon, color: 'text-emerald-500', bg: 'bg-emerald-50 dark:bg-emerald-500/10' },
    { label: 'Recursos Humanos', icon: UsersIcon, color: 'text-blue-500', bg: 'bg-blue-50 dark:bg-blue-500/10' },
    { label: 'Asistencia / Personal', icon: UsersIcon, color: 'text-cyan-500', bg: 'bg-cyan-50 dark:bg-cyan-500/10' },
    { label: 'Ventas y Marketing', icon: TrendingUpIcon, color: 'text-orange-500', bg: 'bg-orange-50 dark:bg-orange-500/10' },
    { label: 'Inventario / Stock', icon: LayersIcon, color: 'text-amber-500', bg: 'bg-amber-50 dark:bg-amber-500/10' },
    { label: 'Logística / Distribución', icon: DatabaseIcon, color: 'text-teal-500', bg: 'bg-teal-50 dark:bg-teal-500/10' },
    { label: 'Otro...', icon: SparklesIcon, color: 'text-purple-500', bg: 'bg-purple-50 dark:bg-purple-500/10' }
  ];

  const uploadPrioridades = [
    { label: 'Baja', color: 'text-emerald-600 dark:text-emerald-400', bg: 'bg-emerald-50 dark:bg-emerald-500/10' },
    { label: 'Normal', color: 'text-blue-600 dark:text-blue-400', bg: 'bg-blue-50 dark:bg-blue-500/10' },
    { label: 'Alta', color: 'text-red-600 dark:text-red-400', bg: 'bg-red-50 dark:bg-red-500/10' }
  ];

  const formatCleanFilename = (filename: string) => {
    let cleanName = filename;
    let dateString = '';
    let module = 'Otro...';

    const uuidRegex = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}_/i;
    if (uuidRegex.test(cleanName)) {
      cleanName = cleanName.replace(uuidRegex, '');
    }

    // Extracción de módulo inyectado por el backend: [Modulo]
    const moduleRegex = /^\[(.*?)\]\s*/;
    const moduleMatch = cleanName.match(moduleRegex);
    if (moduleMatch) {
      module = moduleMatch[1].replace(/_/g, ' / ');
      cleanName = cleanName.replace(moduleRegex, '');
    } else {
      const lowerName = cleanName.toLowerCase();
      // Auto-detect based on filename keywords (fallback)
      if (lowerName.includes('produccion') || lowerName.includes('productivo') || lowerName.includes('planta')) module = 'Productivo / Planta';
      else if (lowerName.includes('finanza') || lowerName.includes('financiero') || lowerName.includes('contable') || lowerName.includes('reporte_financiero')) module = 'Financiero / Contable';
      else if (lowerName.includes('asistencia') || lowerName.includes('fichada') || lowerName.includes('personal')) module = 'Asistencia / Personal';
      else if (lowerName.includes('rrhh') || lowerName.includes('recurso') || lowerName.includes('humano')) module = 'Recursos Humanos';
      else if (lowerName.includes('venta') || lowerName.includes('marketing')) module = 'Ventas y Marketing';
      else if (lowerName.includes('inventario') || lowerName.includes('stock')) module = 'Inventario / Stock';
      else if (lowerName.includes('logistica') || lowerName.includes('distribucion')) module = 'Logística / Distribución';
    }

    const dateRegex = /_([a-zA-Z]+)(\d{4})\./i;
    const match = cleanName.match(dateRegex);
    if (match) {
      dateString = `${match[1]} ${match[2]}`.charAt(0).toUpperCase() + `${match[1]} ${match[2]}`.slice(1).toLowerCase();
      cleanName = cleanName.replace(match[0], '.');
    }
    
    cleanName = cleanName.replace(/_/g, ' ').replace('.xlsx', '').replace('.csv', '');

    return { cleanName, dateString, module };
  };

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (filterRef.current && !filterRef.current.contains(event.target as Node)) {
        setFilterMenuOpen(false);
      }
      if (moduleRef.current && !moduleRef.current.contains(event.target as Node)) {
        setModuleMenuOpen(false);
      }
    }
    if (filterMenuOpen || moduleMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [filterMenuOpen, moduleMenuOpen]);
  
  const [deleteModal, setDeleteModal] = useState<{id: number, type: 'procesado'|'guardado'} | null>(null);
  const [revertModal, setRevertModal] = useState<{id: number} | null>(null);
  const [revertConfirmText, setRevertConfirmText] = useState('');
  const [downloadModal, setDownloadModal] = useState<{id: number, type: 'procesado'|'guardado'} | null>(null);
  const [previewModal, setPreviewModal] = useState<{id: number, type: 'procesado'|'guardado'} | null>(null);
  const [previewData, setPreviewData] = useState<any>(null);
  const [activePreviewSheet, setActivePreviewSheet] = useState<string>('');
  const [selectedCell, setSelectedCell] = useState<{ coord: string; colName: string; value: string } | null>(null);
  const [previewSearch, setPreviewSearch] = useState<string>('');
  const [previewLoading, setPreviewLoading] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const getColumnLetter = (colIndex: number): string => {
    let letter = '';
    let temp = colIndex;
    while (temp >= 0) {
      letter = String.fromCharCode((temp % 26) + 65) + letter;
      temp = Math.floor(temp / 26) - 1;
    }
    return letter;
  };

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadModulo, setUploadModulo] = useState<string>('Productivo / Planta');
  const [uploadModuloOpen, setUploadModuloOpen] = useState(false);
  const [uploadPrioridad, setUploadPrioridad] = useState<string>('Normal');
  const [uploadPrioridadOpen, setUploadPrioridadOpen] = useState(false);
  const [uploadDesc, setUploadDesc] = useState<string>('');
  const [isUploading, setIsUploading] = useState(false);

  const closeUploadModal = () => {
    setUploadModalOpen(false);
    setUploadFile(null);
    setUploadModulo('Productivo / Planta');
    setUploadPrioridad('Normal');
    setUploadDesc('');
    setUploadModuloOpen(false);
    setUploadPrioridadOpen(false);
  };

  const handleQuickUpload = async () => {
    if (!uploadFile) return;
    setIsUploading(true);
    const formData = new FormData();
    formData.append('file', uploadFile);
    formData.append('modulo', uploadModulo);
    formData.append('prioridad', uploadPrioridad);
    formData.append('descripcion', uploadDesc);

    try {
      const res = await apiFetch(`${API_URL}/api/files/store`, {
        method: 'POST',
        body: formData
      });
      if (res.ok) {
        showToast('Borrador guardado exitosamente');
        closeUploadModal();
        fetchArchivosGuardados();
        setActiveTab('guardados');
      } else {
        showToast('Error al subir el borrador');
      }
    } catch (e) {
      showToast('Error de conexión');
    } finally {
      setIsUploading(false);
    }
  };

  const getAuthHeaders = () => {
    const token = localStorage.getItem('access_token') || sessionStorage.getItem('access_token') || '';
    return {
      'Authorization': `Bearer ${token}`
    };
  };

  const fetchArchivos = async () => {
    try {
      const res = await apiFetch(`${API_URL}/api/archivos?limit=100`);
      if (res.ok) {
        const data = await res.json();
        setArchivosProcesados(data);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchArchivos();
  }, [activeTenant?.id, apiFetch]);

  // Auto-polling en vivo mientras haya archivos en estado 'PROCESANDO' o 'EN COLA'
  useEffect(() => {
    const hasActiveProcessing = archivosProcesados.some(
      a => a.estado === 'PROCESANDO' || a.estado === 'EN COLA'
    );
    if (!hasActiveProcessing) return;

    const interval = setInterval(() => {
      fetchArchivos();
    }, 2500);

    return () => clearInterval(interval);
  }, [archivosProcesados, activeTenant?.id, apiFetch]);

  const [archivosGuardados, setArchivosGuardados] = useState<any[]>([]);

  const fetchArchivosGuardados = async () => {
    try {
      const res = await apiFetch(`${API_URL}/api/files/stored?limit=100`);
      if (res.ok) {
        const data = await res.json();
        setArchivosGuardados(data);
      }
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    fetchArchivosGuardados();
  }, [activeTenant?.id, apiFetch]);

  // --- Patrones aprendidos ---
  const [patterns, setPatterns] = useState<any[]>([]);
  const [patternsLoading, setPatternsLoading] = useState(false);
  const [editPatternId, setEditPatternId] = useState<number | null>(null);
  const [editPatternName, setEditPatternName] = useState('');
  const [deletePatternId, setDeletePatternId] = useState<number | null>(null);

  const fetchPatterns = async () => {
    setPatternsLoading(true);
    try {
      const res = await apiFetch(`${API_URL}/api/patterns`);
      if (res.ok) {
        const data = await res.json();
        setPatterns(data);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setPatternsLoading(false);
    }
  };

  useEffect(() => {
    fetchPatterns();
  }, [activeTenant?.id, apiFetch]);

  const handleRenamePattern = async (id: number) => {
    if (!editPatternName.trim()) return;
    try {
      const res = await apiFetch(`${API_URL}/api/patterns/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: editPatternName.trim() }),
      });
      if (res.ok) {
        setEditPatternId(null);
        fetchPatterns();
        success('Nombre actualizado', 'El patrón fue renombrado correctamente.');
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleDeletePattern = async (id: number) => {
    try {
      await apiFetch(`${API_URL}/api/patterns/${id}`, { method: 'DELETE' });
      setDeletePatternId(null);
      setPatterns(prev => prev.filter(p => p.id !== id));
      fetchPatterns();
      success('Patrón eliminado', 'El próximo archivo de ese formato será re-analizado por la IA.');
    } catch (e) {
      console.error(e);
      setDeletePatternId(null);
      setPatterns(prev => prev.filter(p => p.id !== id));
      fetchPatterns();
    }
  };

  const executeEliminar = async () => {
    if (!deleteModal) return;
    const targetId = deleteModal.id;
    const targetType = deleteModal.type;

    // Actualización optimista inmediata en la UI
    if (targetType === 'procesado') {
      setArchivosProcesados(prev => prev.filter(a => a.id_carga !== targetId));
    } else {
      setArchivosGuardados(prev => prev.filter(a => a.id !== targetId));
    }
    setDeleteModal(null);

    try {
      const url = targetType === 'procesado' 
        ? `${API_URL}/api/files/processed/${targetId}`
        : `${API_URL}/api/files/${targetId}`;
      const res = await apiFetch(url, { 
        method: 'DELETE'
      });
      if (res.ok) {
        success('Archivo eliminado', 'El archivo y sus registros vinculados fueron eliminados correctamente.');
      }
    } catch (e) {
      console.error("Error al eliminar archivo:", e);
    } finally {
      if (targetType === 'procesado') fetchArchivos();
      else fetchArchivosGuardados();
    }
  };

  const executeCleanupZombies = async () => {
    try {
      const res = await apiFetch(`${API_URL}/api/files/cleanup-zombies`, { method: 'POST' });
      if (res.ok) {
        const d = await res.json();
        success('Archivos cancelados', d.message || 'Se cancelaron las tareas que habían quedado atascadas.');
        fetchArchivos();
      }
    } catch (e) {
      console.error(e);
    }
  };

  const executeRevert = async () => {
    if (!revertModal) return;
    try {
      const res = await apiFetch(`${API_URL}/api/files/rollback_audited/${revertModal.id}`, { 
        method: 'DELETE'
      });
      if (res.ok) {
        fetchArchivos();
        setRevertModal(null);
        setRevertConfirmText('');
        showToast("¡Datos eliminados del Dashboard exitosamente!");
      } else {
        error("Error", "Error al revertir los datos auditados.");
      }
    } catch (e) {
      console.error(e);
      error("Error", "Error al revertir los datos auditados.");
    }
  };

  const executeDescargarDirecto = async (id: number, type: 'procesado'|'guardado', fallbackFilename?: string) => {
    try {
      const url = type === 'procesado'
        ? `${API_URL}/api/files/download_processed/${id}`
        : `${API_URL}/api/files/download_stored/${id}`;
      
      const res = await apiFetch(url);
      if (res.ok) {
        const blob = await res.blob();
        const contentDisposition = res.headers.get('Content-Disposition');
        let filename = fallbackFilename || 'archivo.xlsx';
        if (contentDisposition) {
            const match = contentDisposition.match(/filename="?([^"]+)"?/);
            if (match) filename = match[1];
        }
        const windowUrl = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = windowUrl;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.URL.revokeObjectURL(windowUrl);
        success("Descarga iniciada", `Archivo "${filename}" descargado exitosamente.`);
      } else {
        error("Error de descarga", "No se pudo descargar el archivo. Posiblemente no exista físicamente.");
      }
    } catch (e) {
      console.error("Error descarga:", e);
      error("Error de red", "Error de red al intentar descargar.");
    }
  };

  const executeDescargar = async () => {
    if (!downloadModal) return;
    const { id, type } = downloadModal;
    setDownloadModal(null);
    await executeDescargarDirecto(id, type);
  };

  const executePreview = async (id: number, type: 'procesado'|'guardado', sheetName?: string) => {
    setPreviewModal({id, type});
    setPreviewLoading(true);
    if (!sheetName) {
      setPreviewData(null);
      setSelectedCell(null);
      setPreviewSearch('');
    }
    try {
      const sheetParam = sheetName ? `?sheet=${encodeURIComponent(sheetName)}&limit=100` : '?limit=100';
      const url = type === 'procesado'
        ? `${API_URL}/api/files/preview_processed/${id}${sheetParam}`
        : `${API_URL}/api/files/preview_stored/${id}${sheetParam}`;
      const res = await apiFetch(url);
      if (res.ok) {
        const data = await res.json();
        setPreviewData(data);
        setActivePreviewSheet(data.active_sheet || (data.sheet_names && data.sheet_names[0]) || 'Hoja1');
        if (data.columns && data.columns.length > 0 && data.rows && data.rows.length > 0) {
          const firstCol = data.columns[0];
          setSelectedCell({
            coord: 'A1',
            colName: firstCol,
            value: String(data.rows[0][firstCol] ?? '')
          });
        }
      } else {
        error("Archivo no encontrado", "El archivo original no se encontró o no se pudo leer.");
        setPreviewData(null);
      }
    } catch (e) {
      console.error(e);
      error("Error de previsualización", "Error cargando previsualización.");
      setPreviewData(null);
    } finally {
      setPreviewLoading(false);
    }
  };

  const getTipoIcon = (nombre: string, large = false) => {
    const sizeClasses = large ? "w-8 h-8" : "w-4 h-4";
    if (nombre.endsWith('.csv')) return <FileTextIcon className={`${sizeClasses} text-indigo-500`} />;
    if (nombre.endsWith('.xlsx') || nombre.endsWith('.xls')) return <FileSpreadsheetIcon className={`${sizeClasses} text-emerald-500`} />;
    return <FileIcon className={`${sizeClasses} text-primary`} />;
  };

  const getBadgeStyle = (estado: string) => {
    switch (estado) {
      case 'COMPLETADO': return 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/20';
      case 'ACEPTADO': return 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/20';
      case 'CON_ADVERTENCIAS':
      case 'ADVERTENCIA':
      case 'CON OBSERVACIONES': return 'bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-400 border border-amber-200 dark:border-amber-500/20';
      case 'COMPLETADO (MODIFICADO)': return 'bg-blue-100 text-blue-700 dark:bg-blue-500/20 dark:text-blue-400 border border-blue-200 dark:border-blue-500/20';
      case 'REQUIERE AUDITORÍA': return 'bg-cyan-100 text-cyan-700 dark:bg-cyan-500/20 dark:text-cyan-400 border border-cyan-200 dark:border-cyan-500/20';
      case 'ERROR': return 'bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-400 border border-red-200 dark:border-red-500/20';
      case 'RECHAZADO': return 'bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-400 border border-red-200 dark:border-red-500/20';
      case 'PROCESANDO': return 'bg-blue-100 text-blue-700 dark:bg-blue-500/20 dark:text-blue-400 border border-blue-200 dark:border-blue-500/20';
      case 'CANCELADO': return 'bg-slate-100 text-slate-700 dark:bg-slate-500/20 dark:text-slate-400 border border-slate-200 dark:border-slate-500/20';
      case 'GUARDADO':
      case 'PENDIENTE': return 'bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-400 border border-amber-200 dark:border-amber-500/20';
      case 'PAUSADO': return 'bg-purple-100 text-purple-700 dark:bg-purple-500/20 dark:text-purple-400 border border-purple-200 dark:border-purple-500/20';
      default: return 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400 border border-slate-200 dark:border-slate-700';
    }
  };

  const getEstadoIcon = (estado: string) => {
    switch (estado) {
      case 'COMPLETADO': return <CheckCircle2Icon className="w-3.5 h-3.5" />;
      case 'ACEPTADO': return <CheckCircle2Icon className="w-3.5 h-3.5" />;
      case 'CON_ADVERTENCIAS':
      case 'ADVERTENCIA':
      case 'CON OBSERVACIONES': return <AlertTriangleIcon className="w-3.5 h-3.5" />;
      case 'COMPLETADO (MODIFICADO)': return <CheckCircle2Icon className="w-3.5 h-3.5" />;
      case 'REQUIERE AUDITORÍA': return <ActivityIcon className="w-3.5 h-3.5" />;
      case 'ERROR': return <AlertCircleIcon className="w-3.5 h-3.5" />;
      case 'RECHAZADO': return <XCircleIcon className="w-3.5 h-3.5" />;
      case 'PROCESANDO': return <RefreshCwIcon className="w-3.5 h-3.5 animate-spin" />;
      case 'CANCELADO': return <StopCircleIcon className="w-3.5 h-3.5" />;
      case 'GUARDADO':
      case 'PENDIENTE': return <ClockIcon className="w-3.5 h-3.5" />;
      case 'PAUSADO': return <ArchiveIcon className="w-3.5 h-3.5" />;
      default: return null;
    }
  };

  const getDiagnosticConfig = (estado: string, mensaje?: string) => {
    const norm = (estado || '').toUpperCase();
    const isWarning = norm === 'CON_ADVERTENCIAS' || norm === 'ADVERTENCIA' || norm === 'CON OBSERVACIONES';
    const isAudit = norm === 'REQUIERE AUDITORÍA';
    const isError = norm === 'ERROR' || norm === 'FALLIDO';

    if (isWarning) {
      return {
        btn: 'text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/20 hover:bg-amber-100 dark:hover:bg-amber-500/20',
        icon: <AlertTriangleIcon className="w-3 h-3 text-amber-500" />,
        box: 'bg-amber-50/90 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/40 text-amber-900 dark:text-amber-200',
        label: 'Ver detalle de observación',
        hideLabel: 'Ocultar observación',
        header: 'Informe de Calidad de Datos (DataValidator):',
      };
    }
    if (isAudit) {
      return {
        btn: 'text-cyan-700 dark:text-cyan-400 bg-cyan-50 dark:bg-cyan-500/10 border-cyan-200 dark:border-cyan-500/20 hover:bg-cyan-100 dark:hover:bg-cyan-500/20',
        icon: <ActivityIcon className="w-3 h-3 text-cyan-500" />,
        box: 'bg-cyan-50/90 dark:bg-cyan-950/30 border-cyan-200 dark:border-cyan-800/40 text-cyan-900 dark:text-cyan-200',
        label: 'Ver reporte de auditoría',
        hideLabel: 'Ocultar reporte',
        header: 'Informe de Auditoría y Validación:',
      };
    }
    if (isError) {
      return {
        btn: 'text-rose-700 dark:text-rose-400 bg-rose-50 dark:bg-rose-500/10 border-rose-200 dark:border-rose-500/20 hover:bg-rose-100 dark:hover:bg-rose-500/20',
        icon: <AlertCircleIcon className="w-3 h-3 text-rose-500" />,
        box: 'bg-rose-50/90 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800/40 text-rose-900 dark:text-rose-200',
        label: 'Ver detalle del error',
        hideLabel: 'Ocultar error',
        header: 'Informe de Error de Procesamiento:',
      };
    }
    // Default success / completado
    return {
      btn: 'text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/20 hover:bg-emerald-100 dark:hover:bg-emerald-500/20',
      icon: <CheckCircle2Icon className="w-3 h-3 text-emerald-500" />,
      box: 'bg-emerald-50/90 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/40 text-emerald-900 dark:text-emerald-200',
      label: 'Ver informe de procesamiento',
      hideLabel: 'Ocultar informe',
      header: 'Informe de Procesamiento Exitoso:',
    };
  };

  const parseDate = (dateString: string) => {
    if (!dateString) return new Date();
    // Si el backend envía UTC sin la 'Z', se la agregamos para que JS convierta a la zona local correctamente.
    const hasTimezone = dateString.endsWith('Z') || dateString.includes('+') || dateString.match(/-\d{2}:\d{2}$/);
    if (dateString.includes('T') && !hasTimezone) {
      return new Date(dateString + 'Z');
    }
    return new Date(dateString);
  };

  const formatRelativeTime = (dateString: string) => {
    const date = parseDate(dateString);
    if (isNaN(date.getTime())) return String(dateString);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
    const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
    const diffMinutes = Math.floor(diffMs / (1000 * 60));
    
    if (diffMs < 0) return 'Hace instantes'; // Prevents negative times
    if (diffMinutes < 60) return diffMinutes <= 1 ? 'Hace instantes' : `Hace ${diffMinutes} minutos`;
    if (diffDays === 0) return `Hace ${diffHours} hora${diffHours > 1 ? 's' : ''}`;
    if (diffDays === 1) return 'Ayer';
    if (diffDays < 7) return `Hace ${diffDays} días`;
    return date.toLocaleDateString('es-AR');
  };

  const handleUpdateStatus = async (fileId: number, newStatus: 'ACEPTADO' | 'RECHAZADO' | 'GUARDADO') => {
    try {
      const res = await apiFetch(`${API_URL}/api/files/stored/${fileId}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ estado: newStatus })
      });
      if (res.ok) {
        if (newStatus === 'ACEPTADO') {
          success('Archivo aceptado exitosamente. Ahora está disponible en tu Espacio de Trabajo (Borradores).');
        } else if (newStatus === 'RECHAZADO') {
          info('Archivo marcado como rechazado.');
        }
        fetchArchivosGuardados();
        window.dispatchEvent(new CustomEvent('files-updated'));
      } else {
        error('Error al actualizar el estado del archivo');
      }
    } catch (e) {
      error('Error de conexión con el servidor');
    }
  };

  // KPIs calculations & subsets
  const archivosRecibidos = archivosGuardados.filter(a => 
    (a.uploaded_by_role || '').toLowerCase() === 'operario' || 
    (a.uploaded_by_role || '').toLowerCase() === 'viewer' ||
    (a.uploaded_by && a.uploaded_by !== user?.id)
  );

  const archivosDrafts = archivosGuardados.filter(a => 
    !a.uploaded_by_role || !['operario', 'viewer'].includes(a.uploaded_by_role.toLowerCase()) || a.estado === 'ACEPTADO'
  );

  const pendingRecibidosCount = archivosRecibidos.filter(a => 
    a.estado === 'GUARDADO' || a.estado === 'PENDIENTE'
  ).length;

  const filteredProcesados = archivosProcesados.filter(a => {
    const { module } = formatCleanFilename(a.nombre_archivo);
    const matchesModule = activeModule === 'Todos' || module === activeModule;
    const matchesSearch = a.nombre_archivo.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesStatus = filterStatus === 'TODOS' || a.estado === filterStatus;
    return matchesModule && matchesSearch && matchesStatus;
  });

  const filteredRecibidos = archivosRecibidos.filter(a => {
    const { module } = formatCleanFilename(a.nombre_archivo);
    const matchesModule = activeModule === 'Todos' || module === activeModule;
    const matchesSearch = a.nombre_archivo.toLowerCase().includes(searchQuery.toLowerCase()) ||
                          (a.uploaded_by_name || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
                          (a.descripcion || '').toLowerCase().includes(searchQuery.toLowerCase());
    const matchesStatus = filterStatus === 'TODOS' || a.estado === filterStatus;
    return matchesModule && matchesSearch && matchesStatus;
  });
  
  const filteredGuardados = (isOperario ? archivosGuardados : archivosDrafts).filter(a => {
    const { module } = formatCleanFilename(a.nombre_archivo);
    const matchesModule = activeModule === 'Todos' || module === activeModule;
    const matchesSearch = a.nombre_archivo.toLowerCase().includes(searchQuery.toLowerCase()) ||
                          (a.descripcion || '').toLowerCase().includes(searchQuery.toLowerCase());
    const matchesStatus = filterStatus === 'TODOS' || a.estado === filterStatus;
    return matchesModule && matchesSearch && matchesStatus;
  });

  const totalProcesados = archivosProcesados.filter(a => a.estado === 'COMPLETADO').length;
  const totalErrores = archivosProcesados.filter(a => a.estado === 'ERROR').length;
  const totalRegistros = archivosProcesados.reduce((acc, a) => acc + (a.registros_extraidos || 0), 0);
  const totalGuardados = isOperario ? archivosGuardados.length : archivosDrafts.length;

  return (
    <AppLayout breadcrumb="Inicio / Gestión de Archivos">
      <div className="max-w-7xl mx-auto space-y-6 pb-12">
        
        {/* ── Header ── */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-textMain flex items-center gap-3">
              <FolderIcon className="w-7 h-7 text-primary" />
              {isOperario ? 'Bandeja de Carga de Archivos' : 'Centro de Archivos y Documentos'}
            </h1>
            <p className="text-sm text-textMuted mt-1">
              {isOperario 
                ? 'Suba y envíe planillas de producción, novedades de turno y partes operativos para revisión de la Gerencia.'
                : 'Gestione archivos procesados, borradores y documentos de ingesta de la empresa.'}
            </p>
          </div>
          <div className="flex flex-col sm:flex-row items-center gap-3 shrink-0">
            <button
              onClick={() => setUploadModalOpen(true)}
              className="flex items-center justify-center gap-2 px-5 py-2.5 bg-primary text-white rounded-xl text-sm font-bold hover:bg-primary-hover transition-all shadow-md shadow-primary/20 w-full sm:w-auto"
            >
              <UploadCloudIcon className="w-4 h-4" />
              {isOperario ? '+ Subir Planilla / Archivo' : 'Guardar Borrador'}
            </button>
            {!isOperario && (
              <button
                onClick={() => navigate('/ingesta')}
                className="flex items-center justify-center gap-2 px-5 py-2.5 bg-slate-100 dark:bg-slate-800 text-textMain rounded-xl text-sm font-bold hover:bg-slate-200 dark:hover:bg-slate-700 transition-all border border-slate-200 dark:border-slate-700 w-full sm:w-auto shadow-sm"
              >
                <PlayCircleIcon className="w-4 h-4" />
                Analizar con IA
              </button>
            )}
          </div>
        </div>

        {/* ── KPI Cards ── */}
        {!isOperario ? (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-surface border border-slate-200 dark:border-slate-700 rounded-xl p-5 shadow-sm flex items-center gap-4">
              <div className="w-12 h-12 rounded-xl bg-indigo-50 dark:bg-indigo-500/10 flex items-center justify-center shrink-0">
                <InboxIcon className="w-6 h-6 text-indigo-500" />
              </div>
              <div>
                <p className="text-[10px] text-textMuted uppercase font-bold tracking-wider mb-0.5">Recibidos (Operarios)</p>
                <p className="text-2xl font-bold text-textMain">
                  {archivosRecibidos.length}
                  {pendingRecibidosCount > 0 && (
                    <span className="text-xs font-bold text-rose-500 ml-2">({pendingRecibidosCount} pendientes)</span>
                  )}
                </p>
              </div>
            </div>
            <div className="bg-white dark:bg-surface border border-slate-200 dark:border-slate-700 rounded-xl p-5 shadow-sm flex items-center gap-4">
              <div className="w-12 h-12 rounded-xl bg-amber-50 dark:bg-amber-500/10 flex items-center justify-center shrink-0">
                <HardDriveIcon className="w-6 h-6 text-amber-500" />
              </div>
              <div>
                <p className="text-[10px] text-textMuted uppercase font-bold tracking-wider mb-0.5">Mis Borradores</p>
                <p className="text-2xl font-bold text-textMain">{archivosDrafts.length}</p>
              </div>
            </div>
            <div className="bg-white dark:bg-surface border border-slate-200 dark:border-slate-700 rounded-xl p-5 shadow-sm flex items-center gap-4">
              <div className="w-12 h-12 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 flex items-center justify-center shrink-0">
                <CheckCircle2Icon className="w-6 h-6 text-emerald-500" />
              </div>
              <div>
                <p className="text-[10px] text-textMuted uppercase font-bold tracking-wider mb-0.5">Archivos Completados</p>
                <p className="text-2xl font-bold text-textMain">{totalProcesados}</p>
              </div>
            </div>
            <div className="bg-white dark:bg-surface border border-slate-200 dark:border-slate-700 rounded-xl p-5 shadow-sm flex items-center gap-4">
              <div className="w-12 h-12 rounded-xl bg-blue-50 dark:bg-blue-500/10 flex items-center justify-center shrink-0">
                <ActivityIcon className="w-6 h-6 text-blue-500" />
              </div>
              <div>
                <p className="text-[10px] text-textMuted uppercase font-bold tracking-wider mb-0.5">Volumen Extraído</p>
                <p className="text-2xl font-bold text-textMain">{new Intl.NumberFormat('es-AR').format(totalRegistros)}</p>
              </div>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="bg-white dark:bg-surface border border-slate-200 dark:border-slate-700 rounded-xl p-5 shadow-sm flex items-center gap-4">
              <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
                <FolderIcon className="w-6 h-6 text-primary" />
              </div>
              <div>
                <p className="text-[10px] text-textMuted uppercase font-bold tracking-wider mb-0.5">Mis Archivos Enviados</p>
                <p className="text-2xl font-bold text-textMain">{totalGuardados}</p>
              </div>
            </div>
            <div className="bg-white dark:bg-surface border border-slate-200 dark:border-slate-700 rounded-xl p-5 shadow-sm flex items-center gap-4">
              <div className="w-12 h-12 rounded-xl bg-amber-50 dark:bg-amber-500/10 flex items-center justify-center shrink-0">
                <ClockIcon className="w-6 h-6 text-amber-500" />
              </div>
              <div>
                <p className="text-[10px] text-textMuted uppercase font-bold tracking-wider mb-0.5">Pendientes de Revisión</p>
                <p className="text-2xl font-bold text-textMain">{archivosGuardados.filter(a => a.estado === 'GUARDADO' || a.estado === 'PENDIENTE').length}</p>
              </div>
            </div>
          </div>
        )}

        {/* ── Main Workspace ── */}
        <div className="bg-white dark:bg-surface rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm flex flex-col overflow-visible">
          
          {/* Tabs & Controls */}
          <div className="border-b border-slate-200 dark:border-slate-700 p-4 flex flex-col gap-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex bg-slate-100 dark:bg-slate-800/50 p-1 rounded-lg w-fit">
                {!isOperario && (
                  <button 
                    onClick={() => setActiveTab('procesados')}
                    className={`flex items-center gap-2 px-4 py-2 rounded-md text-sm font-bold transition-all ${activeTab === 'procesados' ? 'bg-white dark:bg-slate-700 text-primary shadow-sm' : 'text-textMuted hover:text-textMain'}`}
                  >
                    <ActivityIcon className="w-4 h-4" /> Historial de Procesados
                    {archivosProcesados.length > 0 && (
                      <span className="bg-primary/10 text-primary text-[10px] px-1.5 py-0.5 rounded-full font-bold">
                        {archivosProcesados.length}
                      </span>
                    )}
                  </button>
                )}
                {!isOperario && (
                  <button 
                    onClick={() => setActiveTab('recibidos')}
                    className={`flex items-center gap-2 px-4 py-2 rounded-md text-sm font-bold transition-all ${activeTab === 'recibidos' ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-400 shadow-sm' : 'text-textMuted hover:text-textMain'}`}
                  >
                    <InboxIcon className="w-4 h-4" /> Archivos Recibidos
                    {pendingRecibidosCount > 0 ? (
                      <span className="bg-rose-500 text-white text-[10px] px-1.5 py-0.5 rounded-full font-bold animate-pulse">
                        {pendingRecibidosCount}
                      </span>
                    ) : archivosRecibidos.length > 0 ? (
                      <span className="bg-indigo-100 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-400 text-[10px] px-1.5 py-0.5 rounded-full font-bold">
                        {archivosRecibidos.length}
                      </span>
                    ) : null}
                  </button>
                )}
                <button 
                  onClick={() => setActiveTab('guardados')}
                  className={`flex items-center gap-2 px-4 py-2 rounded-md text-sm font-bold transition-all ${activeTab === 'guardados' ? 'bg-white dark:bg-slate-700 text-amber-600 shadow-sm' : 'text-textMuted hover:text-textMain'}`}
                >
                  <HardDriveIcon className="w-4 h-4" /> {isOperario ? 'Mis Envíos Realizados' : 'Espacio de Trabajo (Drafts)'}
                  <span className="bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-400 text-[10px] px-1.5 py-0.5 rounded-full font-bold">{totalGuardados}</span>
                </button>
                {!isOperario && (
                  <button
                    onClick={() => setActiveTab('patrones')}
                    className={`flex items-center gap-2 px-4 py-2 rounded-md text-sm font-bold transition-all ${activeTab === 'patrones' ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-400 shadow-sm' : 'text-textMuted hover:text-textMain'}`}
                  >
                    <BrainIcon className="w-4 h-4" /> Memoria de Patrones
                    {patterns.length > 0 && (
                      <span className="bg-indigo-100 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-400 text-[10px] px-1.5 py-0.5 rounded-full font-bold">{patterns.length}</span>
                    )}
                  </button>
                )}
              </div>

              <div className="flex items-center gap-3">
                {/* Module Dropdown */}
                <div className="relative" ref={moduleRef}>
                  <button 
                    onClick={() => setModuleMenuOpen(!moduleMenuOpen)}
                    className={`px-4 py-2 border rounded-lg text-sm font-bold transition-colors flex items-center gap-2 ${activeModule !== 'Todos' ? 'border-primary text-primary bg-primary/5' : 'border-slate-200 dark:border-slate-700 text-textMain hover:bg-slate-50 dark:hover:bg-slate-800'}`}
                    title="Filtrar por Módulo"
                  >
                    <FolderIcon className="w-4 h-4" />
                    <span className="hidden md:inline">{activeModule === 'Todos' ? 'Categoría' : activeModule}</span>
                  </button>
                  <AnimatePresence>
                    {moduleMenuOpen && (
                      <motion.div
                        initial={{ opacity: 0, y: 10, scale: 0.95 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 10, scale: 0.95 }}
                        transition={{ duration: 0.15 }}
                        className="absolute right-0 md:left-0 md:right-auto top-12 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl z-50 p-2 w-64"
                      >
                        <div className="px-3 pb-2 mb-2 border-b border-slate-100 dark:border-slate-800">
                          <p className="text-[10px] font-bold text-textMuted uppercase tracking-wider">Módulos</p>
                        </div>
                        <div className="flex flex-col gap-1 max-h-[300px] overflow-y-auto custom-scrollbar">
                          {modules.map((mod) => (
                            <button
                              key={mod}
                              onClick={() => { setActiveModule(mod); setModuleMenuOpen(false); }}
                              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-sm transition-all ${activeModule === mod ? 'bg-slate-50 dark:bg-slate-800/80 shadow-sm ring-1 ring-slate-200 dark:ring-slate-700 font-bold text-primary' : 'text-textMain hover:bg-slate-50 dark:hover:bg-slate-800/50'}`}
                            >
                              {mod}
                              {activeModule === mod && <CheckCircle2Icon className="w-4 h-4 text-primary shrink-0 ml-2" />}
                            </button>
                          ))}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                <div className="relative">
                  <SearchIcon className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input 
                    type="text" 
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Buscar archivo..." 
                    className="pl-9 pr-4 py-2 bg-slate-50 dark:bg-background border border-slate-200 dark:border-slate-700 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/50 text-textMain w-full md:w-64 transition-all"
                  />
                </div>
                <div className="relative" ref={filterRef}>
                  <button 
                    onClick={() => setFilterMenuOpen(!filterMenuOpen)}
                    className={`p-2 border rounded-lg transition-colors flex items-center gap-2 ${filterStatus !== 'TODOS' ? 'border-primary text-primary bg-primary/5' : 'border-slate-200 dark:border-slate-700 text-textMuted hover:text-textMain hover:bg-slate-50 dark:hover:bg-slate-800'}`}
                    title="Filtrar por Estado"
                  >
                    <FilterIcon className="w-4 h-4" />
                  </button>
                  <AnimatePresence>
                    {filterMenuOpen && (
                      <motion.div
                        initial={{ opacity: 0, y: 10, scale: 0.95 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 10, scale: 0.95 }}
                        transition={{ duration: 0.15 }}
                        className="absolute right-0 top-12 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl z-50 p-2 w-56"
                      >
                        <div className="px-3 pb-2 mb-2 border-b border-slate-100 dark:border-slate-800">
                          <p className="text-[10px] font-bold text-textMuted uppercase tracking-wider">Filtrar por estado</p>
                        </div>
                        <div className="flex flex-col gap-1">
                          {filterOptions.map((opt) => (
                            <button
                              key={opt}
                              onClick={() => { setFilterStatus(opt); setFilterMenuOpen(false); }}
                              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-sm transition-all ${filterStatus === opt ? 'bg-slate-50 dark:bg-slate-800/80 shadow-sm ring-1 ring-slate-200 dark:ring-slate-700' : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'}`}
                            >
                              {opt === 'TODOS' ? (
                                <span className={`font-bold ${filterStatus === opt ? 'text-primary' : 'text-textMain'}`}>Mostrar Todos</span>
                              ) : (
                                <div className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[10px] font-bold ${getBadgeStyle(opt)}`}>
                                  {getEstadoIcon(opt)}
                                  {opt}
                                </div>
                              )}
                              {filterStatus === opt && <CheckCircle2Icon className="w-4 h-4 text-primary shrink-0 ml-2" />}
                            </button>
                          ))}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </div>
            </div>
            
            </div>

          {/* ── Content Area ── */}
          <div className="p-0 overflow-x-auto min-h-[400px]">
            {activeTab === 'recibidos' ? (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/50 dark:bg-slate-800/20 border-b border-slate-200 dark:border-slate-700">
                    <th className="px-6 py-4 text-xs font-bold text-textMuted uppercase tracking-wider">Archivo & Prioridad</th>
                    <th className="px-6 py-4 text-xs font-bold text-textMuted uppercase tracking-wider">Operario Remitente</th>
                    <th className="px-6 py-4 text-xs font-bold text-textMuted uppercase tracking-wider">Fecha de Envío</th>
                    <th className="px-6 py-4 text-xs font-bold text-textMuted uppercase tracking-wider">Novedades / Nota</th>
                    <th className="px-6 py-4 text-xs font-bold text-textMuted uppercase tracking-wider">Estado</th>
                    <th className="px-6 py-4 text-center text-xs font-bold text-textMuted uppercase tracking-wider">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/50">
                  {loading ? (
                    <tr>
                      <td colSpan={6} className="px-6 py-20 text-center">
                        <RefreshCwIcon className="w-8 h-8 text-primary animate-spin mx-auto mb-3" />
                        <p className="text-sm text-textMuted font-medium">Cargando archivos recibidos de operarios...</p>
                      </td>
                    </tr>
                  ) : filteredRecibidos.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-6 py-20 text-center">
                        <div className="w-14 h-14 rounded-2xl bg-indigo-50 dark:bg-indigo-500/10 flex items-center justify-center mx-auto mb-3">
                          <InboxIcon className="w-7 h-7 text-indigo-400" />
                        </div>
                        <p className="text-sm font-bold text-textMain">No hay archivos recibidos pendientes</p>
                        <p className="text-xs text-textMuted mt-1 max-w-md mx-auto">
                          Cuando los operarios de planta carguen planillas y partes de turno en su bandeja, aparecerán aquí para tu revisión, aceptación o procesamiento con IA.
                        </p>
                      </td>
                    </tr>
                  ) : filteredRecibidos.map((archivo) => {
                    const { cleanName, dateString, module } = formatCleanFilename(archivo.nombre_archivo);
                    const isPending = archivo.estado === 'GUARDADO' || archivo.estado === 'PENDIENTE';
                    const isAccepted = archivo.estado === 'ACEPTADO';
                    const isRejected = archivo.estado === 'RECHAZADO';
                    const isProcessed = archivo.estado === 'PROCESADO';

                    return (
                      <tr key={archivo.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors group">
                        {/* Archivo & Prioridad */}
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
                              {getTipoIcon(archivo.nombre_archivo)}
                            </div>
                            <div>
                              <div className="flex items-center gap-2">
                                {dateString && (
                                  <span className="bg-indigo-100 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-400 text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider">
                                    {dateString}
                                  </span>
                                )}
                                <p className="text-sm font-bold text-textMain line-clamp-1" title={archivo.nombre_archivo}>{cleanName}</p>
                              </div>
                              <div className="flex items-center gap-2 mt-1">
                                <span className="text-[10px] font-bold uppercase tracking-wider bg-slate-100 dark:bg-slate-800 text-textMuted px-1.5 py-0.5 rounded">{module}</span>
                                <span className="text-xs text-textMuted">{Math.round((archivo.tamano_bytes || 0) / 1024)} KB</span>
                                {archivo.prioridad && (
                                  <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full ${
                                    archivo.prioridad === 'Alta' ? 'bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-400 font-black' :
                                    archivo.prioridad === 'Media' ? 'bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-400' :
                                    'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-400'
                                  }`}>
                                    {archivo.prioridad === 'Alta' ? '🔴 Prioridad Alta' : `Prioridad ${archivo.prioridad}`}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* Operario Remitente */}
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center text-xs text-white font-bold shadow-sm">
                              {archivo.uploaded_by_name?.split(' ').map((n: string) => n[0]).join('').substring(0,2) || 'OP'}
                            </div>
                            <div>
                              <p className="text-sm font-bold text-textMain">{archivo.uploaded_by_name || 'Operario de Planta'}</p>
                              <span className="text-[10px] font-semibold text-slate-400">Operario</span>
                            </div>
                          </div>
                        </td>

                        {/* Fecha */}
                        <td className="px-6 py-4">
                          <p className="text-sm text-textMain font-medium">{formatRelativeTime(archivo.created_at)}</p>
                          <p className="text-xs text-textMuted">{parseDate(archivo.created_at).toLocaleTimeString('es-AR', {hour: '2-digit', minute:'2-digit'})}</p>
                        </td>

                        {/* Descripción / Novedad */}
                        <td className="px-6 py-4 max-w-xs">
                          {archivo.descripcion ? (
                            <p className="text-xs text-textMain line-clamp-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 px-2.5 py-1.5 rounded-lg" title={archivo.descripcion}>
                              "{archivo.descripcion}"
                            </p>
                          ) : (
                            <span className="text-xs text-textMuted italic">Sin notas</span>
                          )}
                        </td>

                        {/* Estado */}
                        <td className="px-6 py-4">
                          <div className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold ${
                            isAccepted ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border border-emerald-200/60 dark:border-emerald-800/40' :
                            isRejected ? 'bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 border border-red-200/60 dark:border-red-800/40' :
                            isProcessed ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 border border-blue-200/60 dark:border-blue-800/40' :
                            'bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 border border-amber-200/60 dark:border-amber-800/40'
                          }`}>
                            {isAccepted ? <CheckCircle2Icon className="w-3.5 h-3.5" /> :
                             isRejected ? <XCircleIcon className="w-3.5 h-3.5" /> :
                             isProcessed ? <ActivityIcon className="w-3.5 h-3.5" /> :
                             <ClockIcon className="w-3.5 h-3.5" />}
                            {isAccepted ? 'Aceptado' :
                             isRejected ? 'Rechazado' :
                             isProcessed ? 'Procesado' :
                             'Pendiente'}
                          </div>
                        </td>

                        {/* Acciones */}
                        <td className="px-6 py-4 text-center">
                          <div className="flex items-center justify-center gap-2">
                            {isPending && (
                              <button
                                onClick={() => handleUpdateStatus(archivo.id, 'ACEPTADO')}
                                className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-500 hover:bg-emerald-600 text-white rounded-lg text-xs font-bold transition-all shadow-sm shadow-emerald-500/20"
                                title="Aceptar y mover a Borradores"
                              >
                                <CheckIcon className="w-3.5 h-3.5" />
                                <span>Aceptar</span>
                              </button>
                            )}

                            <button
                              onClick={() => navigate('/ingesta', { state: { draftId: archivo.id } })}
                              className="flex items-center gap-1.5 px-3 py-1.5 bg-gradient-to-r from-primary to-indigo-600 hover:from-primary/90 hover:to-indigo-500 text-white rounded-lg text-xs font-bold transition-all shadow-sm shadow-primary/20"
                              title="Analizar directamente con IA"
                            >
                              <PlayCircleIcon className="w-3.5 h-3.5" />
                              <span>Procesar IA</span>
                            </button>

                            {/* Desplegable de más opciones */}
                            <div className="relative" ref={openActionMenuId === archivo.id ? actionMenuRef : undefined}>
                              <button
                                onClick={() => setOpenActionMenuId(openActionMenuId === archivo.id ? null : archivo.id)}
                                className={`p-1.5 rounded-lg border transition-colors ${
                                  openActionMenuId === archivo.id 
                                    ? 'bg-slate-100 dark:bg-slate-800 text-primary border-primary/30' 
                                    : 'text-textMuted hover:text-textMain hover:bg-slate-100 dark:hover:bg-slate-800 border-slate-200 dark:border-slate-700'
                                }`}
                                title="Más opciones"
                              >
                                <MoreVerticalIcon className="w-4 h-4" />
                              </button>

                              <AnimatePresence>
                                {openActionMenuId === archivo.id && (
                                  <motion.div
                                    initial={{ opacity: 0, y: 5, scale: 0.95 }}
                                    animate={{ opacity: 1, y: 0, scale: 1 }}
                                    exit={{ opacity: 0, y: 5, scale: 0.95 }}
                                    transition={{ duration: 0.12 }}
                                    className="absolute right-0 top-full mt-1.5 w-48 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl z-50 p-1.5 flex flex-col gap-0.5 text-left"
                                  >
                                    <button
                                      onClick={() => { executePreview(archivo.id, 'guardado'); setOpenActionMenuId(null); }}
                                      className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-textMain hover:bg-slate-100 dark:hover:bg-slate-800/80 rounded-lg transition-colors"
                                    >
                                      <EyeIcon className="w-4 h-4 text-primary" />
                                      Previsualizar planilla
                                    </button>

                                    <button
                                      onClick={() => { setDownloadModal({id: archivo.id, type: 'guardado'}); setOpenActionMenuId(null); }}
                                      className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-textMain hover:bg-slate-100 dark:hover:bg-slate-800/80 rounded-lg transition-colors"
                                    >
                                      <DownloadIcon className="w-4 h-4 text-indigo-500" />
                                      Descargar original
                                    </button>

                                    {isPending && (
                                      <button
                                        onClick={() => { handleUpdateStatus(archivo.id, 'RECHAZADO'); setOpenActionMenuId(null); }}
                                        className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg transition-colors"
                                      >
                                        <XCircleIcon className="w-4 h-4 text-red-500" />
                                        Rechazar archivo
                                      </button>
                                    )}

                                    <button
                                      onClick={() => { setDeleteModal({id: archivo.id, type: 'guardado'}); setOpenActionMenuId(null); }}
                                      className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg transition-colors"
                                    >
                                      <Trash2Icon className="w-4 h-4 text-red-500" />
                                      Eliminar archivo
                                    </button>
                                  </motion.div>
                                )}
                              </AnimatePresence>
                            </div>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : activeTab === 'procesados' ? (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/50 dark:bg-slate-800/20 border-b border-slate-200 dark:border-slate-700">
                    <th className="px-6 py-4 text-xs font-bold text-textMuted uppercase tracking-wider">Nombre del Archivo</th>
                    <th className="px-6 py-4 text-xs font-bold text-textMuted uppercase tracking-wider">Fecha</th>
                    <th className="px-6 py-4 text-xs font-bold text-textMuted uppercase tracking-wider">Volumen</th>
                    <th className="px-6 py-4 text-xs font-bold text-textMuted uppercase tracking-wider">Estado</th>
                    <th className="px-6 py-4 text-center text-xs font-bold text-textMuted uppercase tracking-wider">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/50">
                  {loading ? (
                    <tr>
                      <td colSpan={5} className="px-6 py-20 text-center">
                        <RefreshCwIcon className="w-8 h-8 text-primary animate-spin mx-auto mb-3" />
                        <p className="text-sm text-textMuted font-medium">Cargando historial de archivos...</p>
                      </td>
                    </tr>
                  ) : filteredProcesados.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-6 py-20 text-center">
                        <FileIcon className="w-12 h-12 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
                        <p className="text-sm text-textMuted font-medium">No se encontraron archivos procesados con ese nombre.</p>
                      </td>
                    </tr>
                  ) : filteredProcesados.map((archivo) => {
                    const { cleanName, dateString } = formatCleanFilename(archivo.nombre_archivo);
                    return (
                    <tr key={archivo.id_carga} className="hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors group">
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
                            {getTipoIcon(archivo.nombre_archivo)}
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              {dateString && (
                                <span className="bg-indigo-100 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-400 text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider">
                                  {dateString}
                                </span>
                              )}
                              <p className="text-sm font-bold text-textMain line-clamp-1" title={archivo.nombre_archivo}>{cleanName}</p>
                            </div>
                            <p className="text-xs text-textMuted uppercase tracking-wider mt-1">{archivo.nombre_archivo.split('.').pop()} • ID: {archivo.id_carga}</p>
                            
                            {/* Detalle de Observación / Diagnóstico Desplegable con Colores Contextuales */}
                            {(archivo.mensaje || archivo.error_mensaje) && (() => {
                              const diag = getDiagnosticConfig(archivo.estado, archivo.mensaje);
                              const isExpanded = !!expandedLogs[archivo.id_carga];
                              return (
                                <div className="mt-1.5">
                                  <button
                                    type="button"
                                    onClick={() => toggleLog(archivo.id_carga)}
                                    className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-md border transition-all ${diag.btn}`}
                                  >
                                    {diag.icon}
                                    <span>{isExpanded ? diag.hideLabel : diag.label}</span>
                                    <ChevronDownIcon className={`w-3 h-3 transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`} />
                                  </button>
                                  {isExpanded && (
                                    <div className={`mt-2 p-2.5 rounded-lg border text-[11px] font-mono whitespace-pre-wrap leading-relaxed max-w-xl ${diag.box}`}>
                                      <span className="font-bold block mb-1">{diag.header}</span>
                                      {archivo.mensaje || archivo.error_mensaje}
                                    </div>
                                  )}
                                </div>
                              );
                            })()}
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <p className="text-sm font-medium text-textMain">{formatRelativeTime(archivo.fecha_carga)}</p>
                        <p className="text-xs text-textMuted">{parseDate(archivo.fecha_carga).toLocaleTimeString('es-AR', {hour: '2-digit', minute:'2-digit'})}</p>
                      </td>
                      <td className="px-6 py-4">
                        <p className="text-sm font-bold text-textMain">{new Intl.NumberFormat('es-AR').format(archivo.registros_extraidos || 0)}</p>
                        <p className="text-xs text-textMuted">registros</p>
                      </td>
                      <td className="px-6 py-4">
                        <FloatingTooltip
                          title={archivo.estado === 'CON_ADVERTENCIAS' ? 'CON OBSERVACIONES' : archivo.estado}
                          icon={getEstadoIcon(archivo.estado)}
                          content={
                            <span>
                              {archivo.estado === 'COMPLETADO' && 'Todos los registros fueron extraídos y consolidados exitosamente en el sistema.'}
                              {(archivo.estado === 'CON_ADVERTENCIAS' || archivo.estado === 'ADVERTENCIA') && (archivo.mensaje || 'La extracción fue exitosa y los datos están en el sistema, pero la IA detectó y ajustó diferencias o subtotales automáticamente.')}
                              {archivo.estado === 'COMPLETADO (MODIFICADO)' && 'La auditoría finalizó, pero se rechazaron o eliminaron algunos registros inválidos o duplicados.'}
                              {archivo.estado === 'REQUIERE AUDITORÍA' && 'La IA procesó los datos, pero requiere que revises y apruebes los registros en Borradores antes de consolidarlos.'}
                              {archivo.estado === 'PROCESANDO' && 'El motor de IA está leyendo el documento y estructurando las columnas.'}
                              {archivo.estado === 'ERROR' && (archivo.mensaje || 'Ocurrió un error al procesar el archivo.')}
                              {archivo.estado === 'CANCELADO' && 'El proceso fue cancelado manualmente por el usuario o descartado en auditoría.'}
                              {archivo.estado === 'PENDIENTE' && 'El archivo está en la cola de procesamiento y comenzará en instantes.'}
                            </span>
                          }
                        >
                          <div className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold cursor-help select-none transition-transform hover:scale-[1.02] ${getBadgeStyle(archivo.estado)}`}>
                            {getEstadoIcon(archivo.estado)}
                            {archivo.estado === 'CON_ADVERTENCIAS' ? 'CON OBSERVACIONES' : archivo.estado}
                          </div>
                        </FloatingTooltip>
                        {archivo.estado === 'PROCESANDO' && (
                          <div className="w-24 h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full mt-2 overflow-hidden">
                            <div className="h-full bg-blue-500 rounded-full w-1/2 animate-pulse"></div>
                          </div>
                        )}
                      </td>
                      <td className="px-6 py-4 text-center">
                        <div className="flex items-center justify-center gap-1 transition-opacity">
                          <button onClick={() => executePreview(archivo.id_carga, 'procesado')} className="p-2 text-textMuted hover:text-primary hover:bg-primary/10 rounded-lg transition-colors" title="Ver Previsualización">
                            <EyeIcon className="w-4 h-4" />
                          </button>
                          <button onClick={() => setDownloadModal({id: archivo.id_carga, type: 'procesado'})} className="p-2 text-textMuted hover:text-indigo-500 hover:bg-indigo-500/10 rounded-lg transition-colors" title="Descargar Archivo Original">
                            <DownloadIcon className="w-4 h-4" />
                          </button>
                          <button onClick={() => setRevertModal({id: archivo.id_carga})} className="p-2 text-textMuted hover:text-orange-500 hover:bg-orange-500/10 rounded-lg transition-colors" title="Revertir Datos del Dashboard">
                            <RefreshCwIcon className="w-4 h-4" />
                          </button>
                          <button onClick={() => setDeleteModal({id: archivo.id_carga, type: 'procesado'})} className="p-2 text-textMuted hover:text-red-500 hover:bg-red-500/10 rounded-lg transition-colors" title="Eliminar Registro y Archivo">
                            <Trash2Icon className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : activeTab === 'guardados' ? (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/50 dark:bg-slate-800/20 border-b border-slate-200 dark:border-slate-700">
                    <th className="px-6 py-4 text-xs font-bold text-textMuted uppercase tracking-wider">Nombre del Archivo (Borrador)</th>
                    <th className="px-6 py-4 text-xs font-bold text-textMuted uppercase tracking-wider">Responsable</th>
                    <th className="px-6 py-4 text-xs font-bold text-textMuted uppercase tracking-wider">Última Modificación</th>
                    <th className="px-6 py-4 text-xs font-bold text-textMuted uppercase tracking-wider">Estado</th>
                    <th className="px-6 py-4 text-center text-xs font-bold text-textMuted uppercase tracking-wider">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/50">
                  {filteredGuardados.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-6 py-20 text-center">
                        <HardDriveIcon className="w-12 h-12 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
                        <p className="text-sm text-textMuted font-medium">No se encontraron borradores.</p>
                      </td>
                    </tr>
                  ) : filteredGuardados.map((archivo) => {
                    const { cleanName, dateString, module } = formatCleanFilename(archivo.nombre_archivo);
                    return (
                    <tr key={archivo.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors group">
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
                            {getTipoIcon(archivo.nombre_archivo)}
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              {dateString && (
                                <span className="bg-indigo-100 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-400 text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider">
                                  {dateString}
                                </span>
                              )}
                              <p className="text-sm font-bold text-textMain line-clamp-1" title={archivo.nombre_archivo}>{cleanName}</p>
                            </div>
                            <div className="flex items-center gap-2 mt-1">
                              <span className="text-[10px] font-bold uppercase tracking-wider bg-slate-100 dark:bg-slate-800 text-textMuted px-1.5 py-0.5 rounded">{module}</span>
                              <span className="text-[10px] font-bold uppercase tracking-wider bg-slate-100 dark:bg-slate-800 text-textMuted px-1.5 py-0.5 rounded">{archivo.tipo_archivo || 'Documento'}</span>
                              <span className="text-xs text-textMuted">{Math.round(archivo.tamano_bytes / 1024)} KB</span>
                              {archivo.prioridad && (
                                <span className={`text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded ${
                                  archivo.prioridad === 'Alta' ? 'bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-400' :
                                  archivo.prioridad === 'Media' ? 'bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-400' :
                                  'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-400'
                                }`}>
                                  Prioridad {archivo.prioridad}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-2">
                          <div className="w-6 h-6 rounded-full bg-gradient-to-br from-primary to-indigo-500 flex items-center justify-center text-[10px] text-white font-bold">
                            {archivo.uploaded_by_name?.split(' ').map((n: string) => n[0]).join('') || 'U'}
                          </div>
                          <p className="text-sm font-medium text-textMain">{archivo.uploaded_by_name || 'Desconocido'}</p>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <p className="text-sm text-textMain font-medium">{formatRelativeTime(archivo.created_at)}</p>
                        <p className="text-xs text-textMuted">{parseDate(archivo.created_at).toLocaleTimeString('es-AR', {hour: '2-digit', minute:'2-digit'})}</p>
                      </td>
                      <td className="px-6 py-4">
                        <div className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold ${getBadgeStyle(archivo.estado)}`}>
                          {getEstadoIcon(archivo.estado)}
                          {archivo.estado}
                        </div>
                      </td>
                      <td className="px-6 py-4 text-center">
                        {!isOperario ? (
                          <div className="flex items-center justify-center gap-4 transition-opacity">
                            <div className="flex items-center gap-1.5 border-r border-slate-200 dark:border-slate-700 pr-4">
                              <button onClick={() => executePreview(archivo.id, 'guardado')} className="p-1.5 text-textMuted hover:text-primary hover:bg-primary/10 rounded-lg transition-colors" title="Ver Previsualización">
                                <EyeIcon className="w-4 h-4" />
                              </button>
                              <button onClick={() => setDownloadModal({id: archivo.id, type: 'guardado'})} className="p-1.5 text-textMuted hover:text-indigo-500 hover:bg-indigo-500/10 rounded-lg transition-colors" title="Descargar Borrador">
                                <DownloadIcon className="w-4 h-4" />
                              </button>
                              <button 
                                onClick={() => setDeleteModal({id: archivo.id, type: 'guardado'})}
                                className="p-1.5 text-textMuted hover:text-red-500 hover:bg-red-500/10 rounded-lg transition-colors" title="Eliminar Borrador"
                              >
                                <Trash2Icon className="w-4 h-4" />
                              </button>
                            </div>
                            
                            <div className="relative">
                              <button 
                                onClick={() => navigate('/ingesta', { state: { draftId: archivo.id } })}
                                className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-primary to-indigo-600 hover:from-primary/90 hover:to-indigo-500 text-white rounded-lg text-xs font-bold transition-all shadow-lg shadow-primary/20 hover:shadow-primary/40 hover:-translate-y-0.5"
                              >
                                <PlayCircleIcon className="w-4 h-4" /> Procesar
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-center justify-center gap-2">
                            {archivo.estado === 'ACEPTADO' ? (
                              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/40">
                                <CheckCircle2Icon className="w-3.5 h-3.5" /> Aceptado por Gerencia
                              </span>
                            ) : archivo.estado === 'PROCESADO' ? (
                              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/40">
                                <ActivityIcon className="w-3.5 h-3.5" /> Procesado con IA
                              </span>
                            ) : archivo.estado === 'RECHAZADO' ? (
                              <div className="flex items-center gap-2">
                                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/40">
                                  <XCircleIcon className="w-3.5 h-3.5" /> Rechazado
                                </span>
                                <button 
                                  onClick={() => setDeleteModal({id: archivo.id, type: 'guardado'})}
                                  className="p-1.5 text-textMuted hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg transition-colors"
                                  title="Eliminar registro"
                                >
                                  <Trash2Icon className="w-4 h-4" />
                                </button>
                              </div>
                            ) : (
                              <div className="flex items-center gap-2">
                                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/40">
                                  <ClockIcon className="w-3.5 h-3.5" /> Pendiente de revisión
                                </span>
                                <button 
                                  onClick={() => setDeleteModal({id: archivo.id, type: 'guardado'})}
                                  className="p-1.5 text-textMuted hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg transition-colors ml-1"
                                  title="Cancelar / Eliminar envío"
                                >
                                  <Trash2Icon className="w-4 h-4" />
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : activeTab === 'patrones' ? (
              /* ── Memoria de Patrones ── */
              <div className="p-6">
                {/* Header */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
                  <div>
                    <h2 className="text-lg font-bold text-textMain flex items-center gap-2">
                      <BrainIcon className="w-5 h-5 text-indigo-500" />
                      Memoria de Patrones de Excel
                    </h2>
                    <p className="text-sm text-textMuted mt-0.5">
                      Formatos de planilla aprendidos automáticamente por la IA. Al cargar un archivo con el mismo formato, se procesa al instante sin consumir cuota de IA.
                    </p>
                  </div>
                  <button
                    onClick={fetchPatterns}
                    className="flex items-center gap-2 px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-textMuted rounded-lg text-sm font-medium transition-all border border-slate-200 dark:border-slate-700 shrink-0"
                  >
                    <RefreshCwIcon className="w-4 h-4" />
                    Actualizar
                  </button>
                </div>

                {patternsLoading ? (
                  <div className="flex flex-col items-center justify-center py-20 gap-3">
                    <RefreshCwIcon className="w-8 h-8 text-indigo-500 animate-spin" />
                    <p className="text-sm text-textMuted">Cargando patrones aprendidos...</p>
                  </div>
                ) : patterns.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-20 gap-4 text-center">
                    <div className="w-16 h-16 rounded-2xl bg-indigo-50 dark:bg-indigo-500/10 flex items-center justify-center">
                      <BrainIcon className="w-8 h-8 text-indigo-400" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-textMain">Sin patrones aprendidos aún</p>
                      <p className="text-xs text-textMuted mt-1 max-w-sm">
                        Cuando proceses tu primer archivo Excel o CSV, la IA aprenderá su estructura y la guardará aquí automáticamente para acelerar futuros procesamientos.
                      </p>
                    </div>
                    <button
                      onClick={() => navigate('/ingesta')}
                      className="flex items-center gap-2 px-4 py-2 bg-primary text-white rounded-lg text-sm font-bold hover:bg-primary-hover transition-all shadow-sm"
                    >
                      <PlayCircleIcon className="w-4 h-4" />
                      Procesar primer archivo
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                    {patterns.map((pattern) => {
                      const moduleColors: Record<string, string> = {
                        operaciones: 'bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-200 dark:border-indigo-500/30',
                        finanzas: 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/30',
                        rrhh: 'bg-blue-50 dark:bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-200 dark:border-blue-500/30',
                        asistencia: 'bg-cyan-50 dark:bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border-cyan-200 dark:border-cyan-500/30',
                        ventas: 'bg-orange-50 dark:bg-orange-500/10 text-orange-600 dark:text-orange-400 border-orange-200 dark:border-orange-500/30',
                        inventario: 'bg-amber-50 dark:bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-200 dark:border-amber-500/30',
                        logistica: 'bg-teal-50 dark:bg-teal-500/10 text-teal-600 dark:text-teal-400 border-teal-200 dark:border-teal-500/30',
                        mantenimiento: 'bg-rose-50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-500/30',
                        energia: 'bg-yellow-50 dark:bg-yellow-500/10 text-yellow-600 dark:text-yellow-400 border-yellow-200 dark:border-yellow-500/30',
                      };
                      const colStyle = moduleColors[pattern.module_type] || 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700';
                      const cols: string[] = pattern.column_fingerprint || [];

                      return (
                        <div key={pattern.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col gap-4 shadow-sm hover:shadow-md transition-shadow">
                          {/* Card header */}
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex-1 min-w-0">
                              {editPatternId === pattern.id ? (
                                <div className="flex items-center gap-2">
                                  <input
                                    autoFocus
                                    value={editPatternName}
                                    onChange={e => setEditPatternName(e.target.value)}
                                    onKeyDown={e => { if (e.key === 'Enter') handleRenamePattern(pattern.id); if (e.key === 'Escape') setEditPatternId(null); }}
                                    className="flex-1 text-sm font-bold bg-transparent border-b border-primary outline-none text-textMain"
                                  />
                                  <button onClick={() => handleRenamePattern(pattern.id)} className="p-1 text-primary hover:bg-primary/10 rounded">
                                    <CheckIcon className="w-4 h-4" />
                                  </button>
                                  <button onClick={() => setEditPatternId(null)} className="p-1 text-textMuted hover:bg-slate-100 dark:hover:bg-slate-800 rounded">
                                    <XIcon className="w-4 h-4" />
                                  </button>
                                </div>
                              ) : (
                                <h3 className="text-sm font-bold text-textMain truncate" title={pattern.name}>{pattern.name}</h3>
                              )}
                              <p className="text-xs text-textMuted mt-0.5 truncate">Hoja: {pattern.sheet_name}</p>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                onClick={() => { setEditPatternId(pattern.id); setEditPatternName(pattern.name); }}
                                className="p-1.5 text-textMuted hover:text-primary hover:bg-primary/10 rounded-lg transition-all"
                                title="Renombrar patrón"
                              >
                                <PencilIcon className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => setDeletePatternId(pattern.id)}
                                className="p-1.5 text-textMuted hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-500/10 rounded-lg transition-all"
                                title="Eliminar patrón"
                              >
                                <Trash2Icon className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {/* Module + usage badges */}
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className={`inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full border ${colStyle}`}>
                              {pattern.module_type || 'General'}
                            </span>
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-500/10 border border-indigo-200 dark:border-indigo-500/30 px-2.5 py-1 rounded-full">
                              <ZapIcon className="w-2.5 h-2.5" />
                              {pattern.usage_count} {pattern.usage_count === 1 ? 'carga' : 'cargas'} reconocidas
                            </span>
                            {pattern.is_verified && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 px-2.5 py-1 rounded-full">
                                <CheckIcon className="w-2.5 h-2.5" />
                                Verificado
                              </span>
                            )}
                          </div>

                          {/* Column list */}
                          {cols.length > 0 && (
                            <div>
                              <p className="text-[10px] font-bold text-textMuted uppercase tracking-wider mb-2">Columnas detectadas</p>
                              <div className="flex flex-wrap gap-1">
                                {cols.slice(0, 8).map((col, i) => (
                                  <span key={i} className="text-[10px] bg-slate-100 dark:bg-slate-800 text-textMuted px-2 py-0.5 rounded font-mono">{col}</span>
                                ))}
                                {cols.length > 8 && (
                                  <span className="text-[10px] text-textMuted px-2 py-0.5">+{cols.length - 8} más</span>
                                )}
                              </div>
                            </div>
                          )}

                          {/* Footer */}
                          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                            <p className="text-[10px] text-textMuted">
                              Aprendido {formatRelativeTime(pattern.created_at)}
                            </p>
                            <p className="text-[10px] text-textMuted">
                              Último uso: {formatRelativeTime(pattern.last_used_at)}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : null}
          </div>
        </div>

        {/* Leyenda de Estados */}
        <div className="mt-8 bg-white dark:bg-surface rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800/60 p-6 overflow-hidden relative">
          <div className="absolute top-0 right-0 w-64 h-64 bg-primary/5 rounded-full blur-3xl -z-10 pointer-events-none translate-x-1/2 -translate-y-1/2" />
          <h3 className="text-lg font-bold text-textMain mb-6 flex items-center gap-2">
            <ActivityIcon className="w-5 h-5 text-primary" />
            Guía de Estados de Procesamiento
          </h3>
          
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="flex flex-col p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700/50 hover:shadow-md transition-shadow">
              <div className="flex items-center gap-2 mb-2">
                <div className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold ${getBadgeStyle('COMPLETADO')}`}>
                  {getEstadoIcon('COMPLETADO')}
                  COMPLETADO
                </div>
              </div>
              <p className="text-sm text-textMuted leading-relaxed">
                El archivo fue procesado y <strong>todos sus registros fueron aprobados</strong> sin rechazar ninguno. Los datos ya están impactando en los tableros.
              </p>
            </div>

            <div className="flex flex-col p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700/50 hover:shadow-md transition-shadow">
              <div className="flex items-center gap-2 mb-2">
                <div className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold ${getBadgeStyle('CON OBSERVACIONES')}`}>
                  {getEstadoIcon('CON OBSERVACIONES')}
                  CON OBSERVACIONES
                </div>
              </div>
              <p className="text-sm text-textMuted leading-relaxed">
                La extracción fue exitosa y los datos están en el sistema, pero la IA <strong>detectó discrepancias o ajustó subtotales</strong> automáticamente.
              </p>
            </div>

            <div className="flex flex-col p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700/50 hover:shadow-md transition-shadow">
              <div className="flex items-center gap-2 mb-2">
                <div className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold ${getBadgeStyle('COMPLETADO (MODIFICADO)')}`}>
                  {getEstadoIcon('COMPLETADO (MODIFICADO)')}
                  COMPLETADO (MODIFICADO)
                </div>
              </div>
              <p className="text-sm text-textMuted leading-relaxed">
                La auditoría finalizó, pero <strong>se rechazaron o eliminaron algunos registros</strong> inválidos o duplicados. Los registros aprobados ya están en los tableros.
              </p>
            </div>

            <div className="flex flex-col p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700/50 hover:shadow-md transition-shadow">
              <div className="flex items-center gap-2 mb-2">
                <div className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold ${getBadgeStyle('REQUIERE AUDITORÍA')}`}>
                  {getEstadoIcon('REQUIERE AUDITORÍA')}
                  REQUIERE AUDITORÍA
                </div>
              </div>
              <p className="text-sm text-textMuted leading-relaxed">
                La IA procesó los datos, pero requiere que <strong>revises y apruebes los registros</strong> manualmente antes de impactar en el sistema.
              </p>
            </div>

            <div className="flex flex-col p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700/50 hover:shadow-md transition-shadow">
              <div className="flex items-center gap-2 mb-2">
                <div className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold ${getBadgeStyle('PROCESANDO')}`}>
                  {getEstadoIcon('PROCESANDO')}
                  PROCESANDO
                </div>
              </div>
              <p className="text-sm text-textMuted leading-relaxed">
                El motor de IA está leyendo el documento, estructurándolo y buscando inconsistencias de manera automatizada.
              </p>
            </div>

            <div className="flex flex-col p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700/50 hover:shadow-md transition-shadow">
              <div className="flex items-center gap-2 mb-2">
                <div className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold ${getBadgeStyle('ERROR')}`}>
                  {getEstadoIcon('ERROR')}
                  ERROR
                </div>
              </div>
              <p className="text-sm text-textMuted leading-relaxed">
                Ocurrió un <strong>fallo crítico</strong> al intentar leer el archivo (formato inválido, archivo corrupto, error interno, etc.).
              </p>
            </div>

            <div className="flex flex-col p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700/50 hover:shadow-md transition-shadow">
              <div className="flex items-center gap-2 mb-2">
                <div className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold ${getBadgeStyle('CANCELADO')}`}>
                  {getEstadoIcon('CANCELADO')}
                  CANCELADO
                </div>
              </div>
              <p className="text-sm text-textMuted leading-relaxed">
                El proceso fue cancelado por el usuario, o <strong>todos los registros extraídos fueron rechazados</strong> durante la auditoría.
              </p>
            </div>
            
          </div>
        </div>

        {/* Modales */}
        <AnimatePresence>
          {deleteModal !== null && (
            <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
              <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} className="bg-white dark:bg-surface rounded-2xl shadow-xl w-full max-w-md overflow-hidden border border-slate-200 dark:border-slate-700">
                <div className="p-6">
                  <div className="w-12 h-12 rounded-full bg-red-100 dark:bg-red-500/20 flex items-center justify-center mb-4 text-red-600">
                    <AlertCircleIcon className="w-6 h-6" />
                  </div>
                  <h3 className="text-xl font-bold text-textMain mb-2">¡Atención! ¿Confirmar Borrado?</h3>
                  <p className="text-sm text-textMuted mb-3">Esta acción eliminará el archivo original subido.</p>
                  <div className="bg-red-50 border border-red-200 rounded-lg p-3">
                    <p className="text-sm font-bold text-red-700">
                      ⚠️ ADVERTENCIA CRÍTICA:
                    </p>
                    <p className="text-xs text-red-600 mt-1">
                      Al borrar este archivo, <strong>se eliminarán ABSOLUTAMENTE TODOS los datos extraídos</strong> (borradores) que estén en la sección de Auditoría (Operaciones, Finanzas, RRHH, Ventas, etc.) asociados a este documento. Esta acción es definitiva y no se puede deshacer.
                    </p>
                  </div>
                </div>
                <div className="px-6 py-4 bg-slate-50 dark:bg-slate-800/50 flex justify-end gap-3 border-t border-slate-200 dark:border-slate-700">
                  <button onClick={() => setDeleteModal(null)} className="px-4 py-2 text-sm font-bold text-textMuted hover:text-textMain transition-colors">Cancelar</button>
                  <button onClick={executeEliminar} className="px-4 py-2 text-sm font-bold bg-red-500 hover:bg-red-600 text-white rounded-lg transition-colors">Sí, Borrar Archivo</button>
                </div>
              </motion.div>
            </div>
          )}

          {/* Modal de confirmación para eliminar patrón aprendido */}
          {deletePatternId !== null && (
            <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
              <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} className="bg-white dark:bg-surface rounded-2xl shadow-xl w-full max-w-md overflow-hidden border border-slate-200 dark:border-slate-700">
                <div className="p-6">
                  <div className="w-12 h-12 rounded-full bg-indigo-100 dark:bg-indigo-500/20 flex items-center justify-center mb-4 text-indigo-600 dark:text-indigo-400">
                    <BrainIcon className="w-6 h-6" />
                  </div>
                  <h3 className="text-xl font-bold text-textMain mb-2">Eliminar Patrón Aprendido</h3>
                  <p className="text-sm text-textMuted">
                    Al eliminar este patrón de memoria, el próximo archivo que subas con ese formato de columnas será reanalizado por la IA para generar una nueva plantilla. Los datos ya procesados no se verán afectados.
                  </p>
                </div>
                <div className="px-6 py-4 bg-slate-50 dark:bg-slate-800/50 flex justify-end gap-3 border-t border-slate-200 dark:border-slate-700">
                  <button onClick={() => setDeletePatternId(null)} className="px-4 py-2 text-sm font-bold text-textMuted hover:text-textMain transition-colors">Cancelar</button>
                  <button onClick={() => handleDeletePattern(deletePatternId)} className="px-4 py-2 text-sm font-bold bg-red-500 hover:bg-red-600 text-white rounded-lg transition-colors">Eliminar Patrón</button>
                </div>
              </motion.div>
            </div>
          )}

          {downloadModal !== null && (
            <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
              <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} className="bg-white dark:bg-surface rounded-2xl shadow-xl w-full max-w-md overflow-hidden border border-slate-200 dark:border-slate-700">
                <div className="p-6">
                  <div className="w-12 h-12 rounded-full bg-indigo-100 dark:bg-indigo-500/20 flex items-center justify-center mb-4 text-indigo-600">
                    <DownloadIcon className="w-6 h-6" />
                  </div>
                  <h3 className="text-xl font-bold text-textMain mb-2">¿Descargar Archivo Original?</h3>
                  <p className="text-sm text-textMuted">Se descargará el mismo archivo Excel (.xlsx / .csv) que subiste originalmente.</p>
                </div>
                <div className="px-6 py-4 bg-slate-50 dark:bg-slate-800/50 flex justify-end gap-3 border-t border-slate-200 dark:border-slate-700">
                  <button onClick={() => setDownloadModal(null)} className="px-4 py-2 text-sm font-bold text-textMuted hover:text-textMain transition-colors">Cancelar</button>
                  <button onClick={executeDescargar} className="px-4 py-2 text-sm font-bold bg-indigo-500 hover:bg-indigo-600 text-white rounded-lg transition-colors flex items-center gap-2"><DownloadIcon className="w-4 h-4"/> Descargar</button>
                </div>
              </motion.div>
            </div>
          )}

          {revertModal !== null && (
            <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
              <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} className="bg-white dark:bg-surface rounded-2xl shadow-xl w-full max-w-md overflow-hidden border border-slate-200 dark:border-slate-700">
                <div className="p-6">
                  <div className="w-12 h-12 rounded-full bg-orange-100 dark:bg-orange-500/20 flex items-center justify-center mb-4 text-orange-600">
                    <RefreshCwIcon className="w-6 h-6" />
                  </div>
                  <h3 className="text-xl font-bold text-textMain mb-2">Revertir Datos Extraídos</h3>
                  <p className="text-sm text-textMuted mb-3">Esta acción eliminará de los Dashboards y Bases de Datos Finales todas las filas correspondientes a este archivo.</p>
                  <div className="bg-orange-50 border border-orange-200 rounded-lg p-3">
                    <p className="text-xs text-orange-700 font-medium">
                      El archivo volverá al estado "PROCESANDO" (o a sus borradores originales) permitiéndote volver a procesarlo o auditarlo desde cero.
                    </p>
                  </div>
                </div>
                <div className="px-6 py-4 bg-slate-50 dark:bg-slate-800/50 flex justify-end gap-3 border-t border-slate-200 dark:border-slate-700">
                  <button onClick={() => setRevertModal(null)} className="px-4 py-2 text-sm font-bold text-textMuted hover:text-textMain transition-colors">Cancelar</button>
                  <button onClick={executeRevert} className="px-4 py-2 text-sm font-bold bg-orange-500 hover:bg-orange-600 text-white rounded-lg transition-colors flex items-center gap-2"><RefreshCwIcon className="w-4 h-4"/> Confirmar Reversión</button>
                </div>
              </motion.div>
            </div>
          )}

          {previewModal !== null && (
            <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-md z-[70] flex items-center justify-center p-2 sm:p-4 md:p-6">
              <motion.div 
                initial={{ opacity: 0, scale: 0.98, y: 15 }} 
                animate={{ opacity: 1, scale: 1, y: 0 }} 
                exit={{ opacity: 0, scale: 0.98, y: 15 }} 
                transition={{ duration: 0.2 }}
                className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-[96vw] h-[92vh] max-h-[92vh] overflow-hidden flex flex-col border border-slate-200 dark:border-slate-700 font-sans"
              >
                {/* ── 1. Excel Top Header Bar ── */}
                <div className="px-5 py-3 bg-gradient-to-r from-emerald-800 via-emerald-700 to-teal-800 text-white flex items-center justify-between shadow-md shrink-0">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-white/15 backdrop-blur-sm border border-white/20 flex items-center justify-center text-white shrink-0 shadow-inner">
                      <FileSpreadsheetIcon className="w-5 h-5 text-emerald-200" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="bg-emerald-950/50 text-emerald-300 text-[10px] font-mono font-bold px-2 py-0.5 rounded border border-emerald-500/30 uppercase tracking-wider">
                          Excel Viewer
                        </span>
                        <h3 className="text-sm sm:text-base font-bold text-white truncate max-w-md" title={previewData?.filename || 'Libro de Excel'}>
                          {previewData?.filename || 'Documento Excel'}
                        </h3>
                      </div>
                      <div className="flex items-center gap-2 text-xs text-emerald-100/80 mt-0.5">
                        <span>Hoja activa: <strong className="text-white">{activePreviewSheet || 'Hoja1'}</strong></span>
                        {previewData && (
                          <>
                            <span>•</span>
                            <span>{previewData.total_rows || previewData.rows?.length || 0} filas</span>
                            <span>•</span>
                            <span>{previewData.columns?.length || 0} columnas</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {/* Búsqueda dentro del Excel */}
                    <div className="relative hidden sm:block">
                      <SearchIcon className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-white/60" />
                      <input 
                        type="text"
                        value={previewSearch}
                        onChange={(e) => setPreviewSearch(e.target.value)}
                        placeholder="Buscar en celdas..."
                        className="pl-8 pr-7 py-1.5 text-xs rounded-lg bg-black/25 hover:bg-black/35 focus:bg-black/50 text-white placeholder-white/60 border border-white/20 focus:outline-none focus:ring-2 focus:ring-emerald-400 transition-all w-48 md:w-64"
                      />
                      {previewSearch && (
                        <button 
                          onClick={() => setPreviewSearch('')} 
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-white/70 hover:text-white p-0.5 rounded-full hover:bg-white/10 transition-colors"
                          title="Limpiar búsqueda"
                        >
                          <XIcon className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    <button 
                      onClick={() => executeDescargarDirecto(previewModal.id, previewModal.type, previewData?.filename)}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-white/15 hover:bg-white/25 active:scale-95 border border-white/25 text-white transition-all shadow-xs"
                      title="Descargar archivo Excel original directamente"
                    >
                      <DownloadIcon className="w-3.5 h-3.5" />
                      <span>Descargar</span>
                    </button>

                    <button 
                      onClick={() => setPreviewModal(null)} 
                      className="p-1.5 text-white/80 hover:text-white hover:bg-white/20 rounded-lg transition-colors ml-1"
                      title="Cerrar visor"
                    >
                      <XIcon className="w-5 h-5" />
                    </button>
                  </div>
                </div>

                {/* ── 2. Excel Formula Bar (fx) ── */}
                <div className="px-4 py-2 bg-slate-100 dark:bg-slate-800/90 border-b border-slate-200 dark:border-slate-700 flex items-center gap-2 text-xs shrink-0 select-none">
                  <div className="px-2.5 py-1 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded font-mono font-bold text-emerald-700 dark:text-emerald-400 min-w-[55px] text-center shadow-xs">
                    {selectedCell?.coord || 'A1'}
                  </div>
                  <div className="text-slate-400 dark:text-slate-500 font-serif italic font-bold px-1 text-sm select-none">
                    fx
                  </div>
                  <div className="w-[1px] h-5 bg-slate-300 dark:bg-slate-600 mx-0.5"></div>
                  <div className="flex-1 px-3 py-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-slate-800 dark:text-slate-200 font-mono truncate shadow-xs">
                    {selectedCell ? (
                      <span>
                        <span className="text-slate-400 font-sans text-[11px] mr-1.5 font-normal">[{selectedCell.colName}]:</span>
                        {selectedCell.value || '<vacío>'}
                      </span>
                    ) : (
                      <span className="text-slate-400 italic font-sans text-xs">Selecciona cualquier celda de la hoja para ver su contenido detallado...</span>
                    )}
                  </div>
                </div>

                {/* ── 3. Excel Spreadsheet Grid ── */}
                <div className="flex-1 overflow-auto bg-slate-100 dark:bg-slate-950 p-0 relative">
                  {previewLoading ? (
                    <div className="flex flex-col items-center justify-center h-full min-h-[350px]">
                      <div className="w-12 h-12 rounded-2xl bg-emerald-100 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-700/50 flex items-center justify-center text-emerald-600 mb-3 shadow-inner">
                        <RefreshCwIcon className="w-6 h-6 animate-spin" />
                      </div>
                      <p className="text-textMain font-bold text-sm">Cargando hoja de cálculo...</p>
                      <p className="text-textMuted text-xs mt-1">Renderizando filas y columnas de la planilla Excel</p>
                    </div>
                  ) : previewData && previewData.columns && previewData.columns.length > 0 ? (() => {
                    const normSearch = (str: any) =>
                      String(str ?? '')
                        .toLowerCase()
                        .normalize("NFD")
                        .replace(/[\u0300-\u036f]/g, "")
                        .trim();

                    const term = normSearch(previewSearch);

                    const filteredRows = term
                      ? previewData.rows.filter((r: any) => 
                          Object.entries(r).some(([colK, val]) => 
                            normSearch(val).includes(term) || normSearch(colK).includes(term)
                          )
                        )
                      : previewData.rows;

                    const selectedColIdx = selectedCell ? previewData.columns.indexOf(selectedCell.colName) : -1;

                    return (
                      <div className="overflow-auto max-h-full w-full">
                        <table className="w-full text-left text-xs border-collapse border border-slate-300 dark:border-slate-700 table-fixed bg-white dark:bg-slate-900">
                          {/* Column Headers */}
                          <thead className="sticky top-0 z-20 shadow-xs bg-slate-100 dark:bg-slate-800">
                            {/* Row of Column Letters (A, B, C...) */}
                            <tr className="border-b border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400 text-[11px] font-mono select-none">
                              <th className="w-12 min-w-[48px] max-w-[48px] px-1 py-1.5 text-center bg-slate-200 dark:bg-slate-800 border-r border-slate-300 dark:border-slate-700 font-bold">
                                ◢
                              </th>
                              {previewData.columns.map((col: string, idx: number) => {
                                const isColActive = selectedColIdx === idx;
                                return (
                                  <th 
                                    key={`letter-${idx}`}
                                    className={`px-3 py-1.5 text-center border-r border-slate-300 dark:border-slate-700 font-bold uppercase transition-colors min-w-[140px] max-w-[240px] ${
                                      isColActive 
                                        ? 'bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300' 
                                        : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                                    }`}
                                  >
                                    {getColumnLetter(idx)}
                                  </th>
                                );
                              })}
                            </tr>
                            {/* Row of Column Field Names */}
                            <tr className="border-b-2 border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/90 text-textMain font-bold">
                              <th className="w-12 min-w-[48px] max-w-[48px] px-1 py-2 text-center bg-slate-200/80 dark:bg-slate-800 border-r border-slate-300 dark:border-slate-700 text-slate-400 font-mono text-[10px]">
                                Col
                              </th>
                              {previewData.columns.map((col: string, idx: number) => {
                                const isColActive = selectedColIdx === idx;
                                return (
                                  <th 
                                    key={`name-${idx}`}
                                    className={`px-3 py-2 border-r border-slate-300 dark:border-slate-700 truncate min-w-[140px] max-w-[240px] transition-colors ${
                                      isColActive ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300' : ''
                                    }`}
                                    title={col}
                                  >
                                    <div className="flex items-center justify-between gap-1.5">
                                      <span className="truncate">{col}</span>
                                      <span className="text-[10px] text-slate-400 font-mono font-normal shrink-0">[{getColumnLetter(idx)}]</span>
                                    </div>
                                  </th>
                                );
                              })}
                            </tr>
                          </thead>

                          {/* Data Rows */}
                          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                            {filteredRows.length === 0 ? (
                              <tr>
                                <td colSpan={previewData.columns.length + 1} className="py-16 text-center text-textMuted bg-slate-50/50 dark:bg-slate-900/50">
                                  <SearchIcon className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
                                  <p className="font-medium text-sm">No se encontraron celdas con "{previewSearch}"</p>
                                  <button onClick={() => setPreviewSearch('')} className="mt-2 text-xs text-primary font-bold hover:underline">
                                    Limpiar filtro de búsqueda
                                  </button>
                                </td>
                              </tr>
                            ) : (
                              filteredRows.map((row: any, rIdx: number) => {
                                const rowNumber = rIdx + 1;
                                const isRowSelected = selectedCell?.coord.endsWith(String(rowNumber));

                                return (
                                  <tr 
                                    key={rIdx} 
                                    className={`hover:bg-emerald-50/40 dark:hover:bg-emerald-950/20 transition-colors ${
                                      rIdx % 2 === 0 ? 'bg-white dark:bg-slate-900' : 'bg-slate-50/60 dark:bg-slate-900/60'
                                    }`}
                                  >
                                    {/* Excel Row Number Column */}
                                    <td className={`w-12 min-w-[48px] max-w-[48px] px-1 py-1.5 text-center font-mono text-[11px] font-bold border-r border-slate-300 dark:border-slate-700 select-none ${
                                      isRowSelected 
                                        ? 'bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300' 
                                        : 'bg-slate-100 dark:bg-slate-800/80 text-slate-400 dark:text-slate-500'
                                    }`}>
                                      {rowNumber}
                                    </td>

                                    {/* Data Cells */}
                                    {previewData.columns.map((col: string, cIdx: number) => {
                                      const cellValue = row[col] !== null && row[col] !== undefined ? String(row[col]) : '';
                                      const cellCoord = `${getColumnLetter(cIdx)}${rowNumber}`;
                                      const isCellSelected = selectedCell?.coord === cellCoord;
                                      const isHighlighted = term && normSearch(cellValue).includes(term);

                                      return (
                                        <td 
                                          key={cIdx}
                                          onClick={() => setSelectedCell({
                                            coord: cellCoord,
                                            colName: col,
                                            value: cellValue
                                          })}
                                          className={`px-3 py-1.5 border-r border-slate-200 dark:border-slate-800 font-mono text-[12px] truncate min-w-[140px] max-w-[240px] cursor-pointer transition-all relative ${
                                            isCellSelected 
                                              ? 'bg-emerald-100/80 dark:bg-emerald-900/50 text-emerald-950 dark:text-emerald-100 ring-2 ring-emerald-600 dark:ring-emerald-400 z-10 font-bold' 
                                              : isHighlighted
                                              ? 'bg-amber-200/70 dark:bg-amber-900/70 text-amber-950 dark:text-amber-100 ring-1 ring-amber-400 font-bold'
                                              : 'text-textMain hover:bg-slate-100/70 dark:hover:bg-slate-800/70'
                                          }`}
                                          title={`[${cellCoord}] ${col}: ${cellValue}`}
                                        >
                                          {cellValue !== '' ? cellValue : <span className="text-slate-300 dark:text-slate-600 italic text-[10px]">null</span>}
                                        </td>
                                      );
                                    })}
                                  </tr>
                                );
                              })
                            )}
                          </tbody>
                        </table>
                      </div>
                    );
                  })() : (
                    <div className="flex flex-col items-center justify-center h-full min-h-[350px]">
                      <AlertCircleIcon className="w-10 h-10 text-amber-500 mb-3" />
                      <p className="text-textMain font-bold text-sm">No se encontraron datos en esta hoja</p>
                      <p className="text-textMuted text-xs mt-1">El archivo puede estar vacío o en un formato no soportado.</p>
                    </div>
                  )}
                </div>

                {/* ── 4. Excel Bottom Sheet Navigation Bar ── */}
                <div className="px-4 py-2 bg-slate-200 dark:bg-slate-800 border-t border-slate-300 dark:border-slate-700 flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0 select-none">
                  {/* Sheet Tabs */}
                  <div className="flex items-center gap-1.5 overflow-x-auto max-w-full pb-1 sm:pb-0">
                    <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mr-1 shrink-0">Hojas:</span>
                    {previewData?.sheet_names && previewData.sheet_names.length > 0 ? (
                      previewData.sheet_names.map((sheetName: string, sIdx: number) => {
                        const isActive = (activePreviewSheet || previewData.active_sheet) === sheetName;
                        return (
                          <button
                            key={sIdx}
                            type="button"
                            onClick={() => executePreview(previewModal.id, previewModal.type, sheetName)}
                            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-t-lg text-xs font-bold transition-all shrink-0 border border-b-0 shadow-xs ${
                              isActive 
                                ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 border-emerald-500/50 border-t-2 border-t-emerald-600 dark:border-t-emerald-400 translate-y-[1px]' 
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-50 hover:text-slate-800 border-slate-300 dark:border-slate-700'
                            }`}
                          >
                            <FileSpreadsheetIcon className={`w-3.5 h-3.5 ${isActive ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}`} />
                            <span>{sheetName}</span>
                          </button>
                        );
                      })
                    ) : (
                      <span className="px-3 py-1 bg-white dark:bg-slate-900 rounded text-xs font-bold text-emerald-600 border border-slate-300 dark:border-slate-700">
                        Hoja1
                      </span>
                    )}
                  </div>

                  {/* Status Bar */}
                  <div className="flex items-center gap-3 text-xs text-slate-600 dark:text-slate-400 shrink-0">
                    <div className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                      <span>Listo</span>
                    </div>
                    <span>•</span>
                    <span>Mostrando {previewData?.total_rows || 0} filas</span>
                    {previewSearch && (
                      <span className="text-amber-600 dark:text-amber-400 font-bold">
                        (Filtrado por: "{previewSearch}")
                      </span>
                    )}
                  </div>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* Notificación Toast */}
        <AnimatePresence>
          {toastMessage && (
            <motion.div
              initial={{ opacity: 0, y: 50, scale: 0.9 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 20, scale: 0.9 }}
              className="fixed bottom-6 right-6 bg-slate-800 dark:bg-slate-700 text-white px-6 py-4 rounded-xl shadow-2xl z-[100] flex items-center gap-3 font-medium border border-slate-700 dark:border-slate-600"
            >
              <div className="w-8 h-8 rounded-full bg-green-500/20 flex items-center justify-center text-green-400">
                <CheckCircle2Icon className="w-5 h-5" />
              </div>
              {toastMessage}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Modal de Subida Rápida (Borrador) */}
        <AnimatePresence>
          {uploadModalOpen && (
            <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
              <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} className="bg-white dark:bg-surface rounded-2xl shadow-xl w-full max-w-lg overflow-hidden border border-slate-200 dark:border-slate-700">
                <div className="p-6 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
                  <h3 className="text-lg font-bold text-textMain flex items-center gap-2">
                    <HardDriveIcon className="w-5 h-5 text-primary" />
                    Guardar Borrador
                  </h3>
                  <button onClick={closeUploadModal} className="p-2 text-textMuted hover:text-textMain hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors">
                    <XIcon className="w-5 h-5" />
                  </button>
                </div>
                <div className="p-6 space-y-5">
                  <div>
                    <label className="block text-sm font-bold text-textMain mb-2">Archivo Excel / CSV</label>
                    <div className="border-2 border-dashed border-slate-200 dark:border-slate-700 rounded-xl p-6 flex flex-col items-center justify-center text-center hover:border-primary/50 transition-all transform hover:scale-[1.02] cursor-pointer relative bg-slate-50/50 dark:bg-slate-800/30">
                      <input 
                        type="file" 
                        accept=".xlsx,.xls,.csv" 
                        onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                      />
                      <UploadCloudIcon className={`w-10 h-10 mb-3 transition-colors ${uploadFile ? 'text-primary' : 'text-slate-400'}`} />
                      <p className="text-sm font-bold text-textMain">{uploadFile ? uploadFile.name : 'Arrastrá el archivo o hacé clic aquí'}</p>
                      {!uploadFile && <p className="text-xs text-textMuted mt-1">Formatos soportados: XLSX, XLS, CSV</p>}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    {/* Select Categoría */}
                    <div className="relative">
                      <label className="block text-sm font-bold text-textMain mb-2">Categoría</label>
                      <button 
                        onClick={() => setUploadModuloOpen(!uploadModuloOpen)}
                        className="w-full flex items-center justify-between px-4 py-2 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-lg text-sm text-textMain focus:outline-none hover:border-primary/50 transition-colors"
                      >
                        <div className="flex items-center gap-2">
                          {(() => {
                            const cat = uploadCategories.find(c => c.label === uploadModulo) || uploadCategories[0];
                            const Icon = cat.icon;
                            return (
                              <>
                                <div className={`p-1 rounded bg-white dark:bg-slate-700 shadow-sm ${cat.color}`}>
                                  <Icon className="w-3.5 h-3.5" />
                                </div>
                                <span className="font-bold">{cat.label}</span>
                              </>
                            );
                          })()}
                        </div>
                        <ChevronDownIcon className="w-4 h-4 text-slate-400" />
                      </button>
                      <AnimatePresence>
                        {uploadModuloOpen && (
                          <motion.div 
                            initial={{ opacity: 0, y: -5 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -5 }}
                            className="absolute top-full left-0 right-0 mt-1 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg shadow-xl z-50 overflow-hidden"
                          >
                            <div className="max-h-48 overflow-y-auto custom-scrollbar p-1">
                              {uploadCategories.map(cat => {
                                const Icon = cat.icon;
                                return (
                                  <button
                                    key={cat.label}
                                    onClick={() => { setUploadModulo(cat.label); setUploadModuloOpen(false); }}
                                    className={`w-full flex items-center gap-2 px-3 py-2 text-sm rounded-md transition-colors ${uploadModulo === cat.label ? 'bg-primary/5 text-primary font-bold' : 'text-textMain hover:bg-slate-50 dark:hover:bg-slate-700/50'}`}
                                  >
                                    <div className={`p-1 rounded ${uploadModulo === cat.label ? cat.bg : 'bg-slate-100 dark:bg-slate-700'} ${cat.color}`}>
                                      <Icon className="w-3.5 h-3.5" />
                                    </div>
                                    {cat.label}
                                  </button>
                                );
                              })}
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>

                    {/* Select Prioridad */}
                    <div className="relative">
                      <label className="block text-sm font-bold text-textMain mb-2">Prioridad</label>
                      <button 
                        onClick={() => setUploadPrioridadOpen(!uploadPrioridadOpen)}
                        className="w-full flex items-center justify-between px-4 py-2 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-lg text-sm text-textMain focus:outline-none hover:border-primary/50 transition-colors"
                      >
                        <div className="flex items-center gap-2">
                          {(() => {
                            const prio = uploadPrioridades.find(p => p.label === uploadPrioridad) || uploadPrioridades[1];
                            return (
                              <div className={`px-2 py-0.5 rounded text-xs font-bold uppercase tracking-wider ${prio.bg} ${prio.color}`}>
                                {prio.label}
                              </div>
                            );
                          })()}
                        </div>
                        <ChevronDownIcon className="w-4 h-4 text-slate-400" />
                      </button>
                      <AnimatePresence>
                        {uploadPrioridadOpen && (
                          <motion.div 
                            initial={{ opacity: 0, y: -5 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -5 }}
                            className="absolute top-full left-0 right-0 mt-1 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg shadow-xl z-50 overflow-hidden"
                          >
                            <div className="p-1">
                              {uploadPrioridades.map(prio => (
                                <button
                                  key={prio.label}
                                  onClick={() => { setUploadPrioridad(prio.label); setUploadPrioridadOpen(false); }}
                                  className={`w-full flex items-center justify-start px-3 py-2 text-sm rounded-md transition-colors ${uploadPrioridad === prio.label ? 'bg-slate-50 dark:bg-slate-700/50' : 'hover:bg-slate-50 dark:hover:bg-slate-700/50'}`}
                                >
                                  <div className={`px-2 py-0.5 rounded text-xs font-bold uppercase tracking-wider ${prio.bg} ${prio.color}`}>
                                    {prio.label}
                                  </div>
                                </button>
                              ))}
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-bold text-textMain mb-2">Descripción (Opcional)</label>
                    <textarea 
                      value={uploadDesc}
                      onChange={(e) => setUploadDesc(e.target.value)}
                      placeholder="Agregá notas o contexto sobre este archivo..."
                      className="w-full px-4 py-3 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-lg text-sm text-textMain focus:outline-none focus:ring-2 focus:ring-primary/50 resize-none h-20"
                    />
                  </div>
                </div>
                <div className="p-4 border-t border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/30 flex justify-end gap-3">
                  <button onClick={closeUploadModal} className="px-4 py-2 text-sm font-bold text-textMuted hover:text-textMain transition-colors">
                    Cancelar
                  </button>
                  <button 
                    onClick={handleQuickUpload}
                    disabled={!uploadFile || isUploading}
                    className="flex items-center gap-2 px-5 py-2 bg-primary text-white rounded-lg text-sm font-bold hover:bg-primary-hover transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
                  >
                    {isUploading ? (
                      <RefreshCwIcon className="w-4 h-4 animate-spin" />
                    ) : (
                      <UploadCloudIcon className="w-4 h-4" />
                    )}
                    {isUploading ? 'Guardando...' : 'Subir Borrador'}
                  </button>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

      </div>
    </AppLayout>
  );
}
