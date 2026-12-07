import API_URL from '../config/api';
import React, { useState, useEffect, useRef } from 'react';
import { AppLayout } from '../components/AppLayout';
import {
  DatabaseIcon, SearchIcon, RefreshCwIcon, Trash2Icon, DownloadIcon,
  EditIcon, CheckCircle2Icon, XIcon, Loader2Icon, AlertCircleIcon
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth } from '../contexts/AuthContext';
import { CustomCheckbox } from '../components/CustomCheckbox';
import { PremiumTooltip } from '../components/PremiumTooltip';
import { MonthYearPicker } from '../components/MonthYearPicker';
import { CustomSelect } from '../components/CustomSelect';
import { RecomendacionesOperativas } from '../components/RecomendacionesOperativas';
import { TableSelector, TABLE_CATEGORIES, type DynamicModuleOption } from '../components/TableSelector';
import { JsonDropdown } from '../components/JsonDropdown';
import { InfoIcon, LayersIcon, ChevronDownIcon, Settings2Icon } from 'lucide-react';

export function ExploradorDatosPage() {
  const { apiFetch, activeTenant } = useAuth();
  
  const [activeTable, setActiveTable] = useState('fact_produccion');
  const [data, setData] = useState<any[]>([]);
  const [columns, setColumns] = useState<string[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState('');
  const [searchCol, setSearchCol] = useState('all');
  const [fechaDesde, setFechaDesde] = useState('');
  const [fechaHasta, setFechaHasta] = useState('');
  const limit = 25;

  // Dynamic modules list for the TableSelector
  const [dynamicModules, setDynamicModules] = useState<DynamicModuleOption[]>([]);

  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [editModal, setEditModal] = useState<any | null>(null);
  const [editValues, setEditValues] = useState<Record<string, any>>({});
  const [editSaving, setEditSaving] = useState(false);
  const [editMotivo, setEditMotivo] = useState('');
  const [editHistory, setEditHistory] = useState<any[]>([]);
  const [expandedHistory, setExpandedHistory] = useState(false);
  const [editHistoryLoading, setEditHistoryLoading] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState<{id: number} | null>(null);
  const [historyDeleteConfirm, setHistoryDeleteConfirm] = useState<{id: number} | null>(null);
  const [clearHistoryConfirm, setClearHistoryConfirm] = useState(false);
  const [hiddenColumns, setHiddenColumns] = useState<Set<string>>(new Set());
  const [showColMenu, setShowColMenu] = useState(false);
  const [bulkDeleteConfirm, setBulkDeleteConfirm] = useState(false);
  const [summary, setSummary] = useState<any>(null);
  const [successMsg, setSuccessMsg] = useState('');
  const [showInfo, setShowInfo] = useState(false);
  const [archivoOrigenCache, setArchivoOrigenCache] = useState<Record<number, string>>({});

  // Scroll sync refs
  const topScrollRef = useRef<HTMLDivElement>(null);
  const bottomScrollRef = useRef<HTMLDivElement>(null);

  const fetchData = async () => {
    setLoading(true);
    try {
      // Dynamic module: use /api/dynamic/datos/{origen}
      if (activeTable.startsWith('dyn_')) {
        const origen = activeTable.replace(/^dyn_/, '');
        const url = `${API_URL}/api/dynamic/datos/${encodeURIComponent(origen)}?limit=500`;
        const res = await apiFetch(url);
        if (res.ok) {
          const result = await res.json();
          const rows = result.datos || [];
          setData(rows);
          setTotal(result.total || rows.length);
          if (rows.length > 0) {
            setColumns(Object.keys(rows[0]));
          } else {
            setColumns([]);
          }
        } else {
          setData([]); setColumns([]); setTotal(0);
        }
        return;
      }

      // Static table: use /api/data/browse
      let url = `${API_URL}/api/data/browse?tabla=${activeTable}&skip=${page * limit}&limit=${limit}`;
      if (fechaDesde) url += `&fecha_desde=${fechaDesde}`;
      if (fechaHasta) url += `&fecha_hasta=${fechaHasta}`;
      if (search) {
        url += `&search=${encodeURIComponent(search)}&search_col=${encodeURIComponent(searchCol)}`;
      }
      
      const res = await apiFetch(url);
      if (res.ok) {
        const result = await res.json();
        setData(result.registros || []);
        setTotal(result.total || 0);
        if (result.registros && result.registros.length > 0) {
          let cols = Object.keys(result.registros[0]);
          if (cols.includes('atributos_extra')) {
            cols = cols.filter(c => c !== 'atributos_extra');
            cols.push('atributos_extra');
          }
          setColumns(cols);
        } else {
          setColumns([]);
        }
      } else {
        setData([]);
        setColumns([]);
        setTotal(0);
      }
    } catch (err) {
      console.error('Error fetching data:', err);
    } finally {
      setLoading(false);
    }
  };


  const fetchSummary = async () => {
    try {
      const res = await apiFetch(`${API_URL}/api/data/summary-counts`);
      if (res.ok) {
        setSummary(await res.json());
      }
    } catch (err) {
      console.error('Error fetching summary:', err);
    }
  };

  // Fetch dynamic modules for the TableSelector
  const fetchDynamicModules = async () => {
    try {
      const res = await apiFetch(`${API_URL}/api/dynamic/origenes`);
      if (res.ok) {
        const mods = await res.json();
        setDynamicModules(
          (mods || []).map((m: any) => ({
            origen: m.origen,
            nombre: m.nombre_display || m.nombre || m.origen,
            registros: m.registros || 0,
          }))
        );
      }
    } catch {}
  };

  // Resets when table changes
  useEffect(() => {
    setHiddenColumns(new Set());
    setShowColMenu(false);
  }, [activeTable]);

  useEffect(() => {
    fetchData();
    setSelected(new Set());
  }, [activeTable, page, fechaDesde, fechaHasta, search, searchCol, activeTenant?.id, apiFetch]);

  useEffect(() => {
    fetchSummary();
    fetchDynamicModules();
  }, [activeTenant?.id, apiFetch]);

  useEffect(() => {
    setPage(0);
    setSearch('');
  }, [activeTable]);

  const handleTopScroll = () => {
    if (topScrollRef.current && bottomScrollRef.current) {
      bottomScrollRef.current.scrollLeft = topScrollRef.current.scrollLeft;
    }
  };

  const handleBottomScroll = () => {
    if (topScrollRef.current && bottomScrollRef.current) {
      topScrollRef.current.scrollLeft = bottomScrollRef.current.scrollLeft;
    }
  };

  const pkField = activeTable.startsWith('fact_produccion') ? 'id_produccion' : activeTable.startsWith('fact_finanzas') ? 'id_finanzas' : 'id_carga';

  const toggleSelect = (id: number) => {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selected.size === data.length) setSelected(new Set());
    else setSelected(new Set(data.map(r => r[pkField])));
  };

  const showSuccess = (msg: string) => {
    setSuccessMsg(msg);
    setTimeout(() => setSuccessMsg(''), 3000);
  };

  const openEdit = async (row: any) => {
    setEditModal(row);
    setEditValues({ ...row });
    setEditMotivo('');
    setEditHistory([]);
    // Cargar historial de cambios para este registro
    const id = row[pkField];
    if (id) {
      setEditHistoryLoading(true);
      try {
        const res = await apiFetch(`${API_URL}/api/data/edit-history?tabla=${activeTable}&registro_id=${id}`);
        if (res.ok) {
          const data = await res.json();
          setEditHistory(data.historial || []);
        }
      } catch (e) {}
      finally { setEditHistoryLoading(false); }
    }
  };

  const saveEdit = async () => {
    if (!editModal) return;
    setEditSaving(true);
    try {
      const id = editModal[pkField];
      // Filtrar solo campos reales (no los inyectados con __)
      const updates: Record<string, any> = {};
      for (const [k, v] of Object.entries(editValues)) {
        if (!k.startsWith('__')) updates[k] = v;
      }
      const res = await apiFetch(`${API_URL}/api/data/${activeTable}/${id}`, {
        method: 'PUT',
        body: JSON.stringify({ updates, motivo: editMotivo || null })
      });
      if (res.ok) {
        setEditModal(null);
        fetchData();
        showSuccess('Registro actualizado correctamente.');
      }
    } catch (err) {} finally {
      setEditSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      const res = await apiFetch(`${API_URL}/api/data/${activeTable}/${id}`, {
        method: 'DELETE'
      });
      if (res.ok) {
        setDeleteConfirm(null);
        fetchData();
        fetchSummary();
        showSuccess('Registro eliminado.');
      }
    } catch (err) {}
  };

  const handleDeleteHistory = (logId: number) => {
    setHistoryDeleteConfirm({ id: logId });
  };

  const confirmDeleteHistory = async () => {
    if (!historyDeleteConfirm) return;
    try {
      const res = await apiFetch(`${API_URL}/api/data/edit-history/${historyDeleteConfirm.id}`, {
        method: 'DELETE'
      });
      if (res.ok) {
        setEditHistory(prev => prev.filter((h: any) => h.id !== historyDeleteConfirm.id));
        setHistoryDeleteConfirm(null);
        showSuccess('Registro de historial eliminado.');
      }
    } catch (err) {}
  };

  const handleClearAllHistory = () => {
    setClearHistoryConfirm(true);
  };

  const confirmClearAllHistory = async () => {
    try {
      const promises = editHistory.map(h => 
        apiFetch(`${API_URL}/api/data/edit-history/${h.id}`, { method: 'DELETE' })
      );
      await Promise.all(promises);
      setEditHistory([]);
      showSuccess('Historial vaciado por completo.');
      setClearHistoryConfirm(false);
      setExpandedHistory(false);
    } catch (err) {}
  };

  const handleBulkDelete = async () => {
    try {
      const res = await apiFetch(`${API_URL}/api/data/bulk-delete`, {
        method: 'POST',
        body: JSON.stringify({ tabla: activeTable, ids: Array.from(selected) })
      });
      if (res.ok) {
        const result = await res.json();
        setBulkDeleteConfirm(false);
        setSelected(new Set());
        fetchData();
        fetchSummary();
        showSuccess(`${result.eliminados} registros eliminados.`);
      }
    } catch (err) {}
  };

  const handleExport = async () => {
    let url = `${API_URL}/api/data/export/${activeTable}?`;
    if (fechaDesde) url += `fecha_desde=${fechaDesde}&`;
    if (fechaHasta) url += `fecha_hasta=${fechaHasta}&`;
    
    try {
      const res = await apiFetch(url);
      if (!res.ok) throw new Error('Error al descargar');
      
      const blob = await res.blob();
      const downloadUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.download = `${activeTable}_export.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(downloadUrl);
    } catch (err) {
      console.error('Download failed', err);
    }
  };

  const totalPages = Math.ceil(total / limit);

  const getSummaryCount = (key: string) => {
    if (!summary) return '...';
    
    // El backend devuelve directamente las claves 'fact_produccion', 'fact_finanzas', etc.
    if (summary[key] !== undefined) return summary[key];

    // Para las categorías visuales que aún no tienen modelo en el backend
    if (key === 'staging_rrhh') return summary.rrhh || 0;
    if (key === 'staging_asistencia') return summary.asistencia || 0;
    if (key === 'staging_ventas') return summary.ventas || 0;
    if (key === 'staging_inventario') return summary.inventario || 0;
    if (key === 'staging_logistica') return summary.logistica || 0;
    
    return 0;
  };

  const selectOptions = [
    { value: 'all', label: 'Todas las columnas' },
    ...columns.filter(c => c !== pkField).map(c => ({ value: c, label: c }))
  ];

  // Calculate an approximate width for the fake scrollbar inner div
  const fakeTableWidth = columns.length * 150 + 150; 

  const catLabel = TABLE_CATEGORIES.find(c => c.id === activeTable)?.label;

  const renderDiff = (oldVal: any, newVal: any) => {
    const tryParse = (v: any) => {
      if (!v) return null;
      if (typeof v === 'string' && v.startsWith('{')) {
        try { return JSON.parse(v.replace(/'/g, '"')); } catch(e) {}
      }
      return v;
    };
    const o = tryParse(oldVal);
    const n = tryParse(newVal);
    
    if (typeof o === 'object' && o !== null && typeof n === 'object' && n !== null) {
      const allKeys = Array.from(new Set([...Object.keys(o), ...Object.keys(n)]));
      return (
        <div className="flex flex-col gap-2 mt-2 w-full">
          {allKeys.map(k => {
            const vO = o[k];
            const vN = n[k];
            if (vO === vN) return null;
            return (
              <div key={k} className="flex items-center gap-3 bg-slate-50 dark:bg-slate-900/50 rounded-lg p-2.5 border border-slate-100 dark:border-slate-800">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 w-1/3 truncate" title={k}>{k}</div>
                <div className="flex items-center gap-2 w-2/3 overflow-hidden">
                  <span className="px-2 py-1 bg-rose-50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400 rounded text-xs line-through truncate max-w-[45%]" title={String(vO)}>{vO !== undefined ? String(vO) : '—'}</span>
                  <svg className="w-3 h-3 text-slate-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
                  <span className="px-2 py-1 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 rounded text-xs font-medium truncate max-w-[45%]" title={String(vN)}>{vN !== undefined ? String(vN) : '—'}</span>
                </div>
              </div>
            );
          })}
        </div>
      );
    }
    return (
      <div className="flex items-center gap-3 bg-slate-50 dark:bg-slate-900/50 rounded-lg p-2.5 border border-slate-100 dark:border-slate-800 mt-2">
        <span className="px-2 py-1 bg-rose-50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400 rounded text-xs line-through truncate max-w-[45%]" title={String(oldVal)}>{oldVal ?? '—'}</span>
        <svg className="w-3 h-3 text-slate-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
        <span className="px-2 py-1 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 rounded text-xs font-medium truncate max-w-[45%]" title={String(newVal)}>{newVal ?? '—'}</span>
      </div>
    );
  };

  const renderHistoryCard = (h: any, i: number, isInExpandedModal = false) => (
    <div key={i} className={`bg-white dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700/50 rounded-xl p-3.5 text-xs group hover:border-primary/30 transition-colors shadow-sm ${!isInExpandedModal ? 'mb-2' : ''}`}>
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          <span className="px-2 py-0.5 rounded-md bg-primary/10 text-primary font-bold tracking-wide uppercase text-[10px]">{h.campo}</span>
          <span className="text-textMuted text-[11px]">{h.editado_en ? new Date(h.editado_en).toLocaleDateString('es-AR', {day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit'}) : ''}</span>
        </div>
        <button
          type="button"
          onClick={() => h.id && handleDeleteHistory(h.id)}
          className="p-1.5 text-slate-400 hover:text-red-500 rounded-lg hover:bg-red-50 dark:hover:bg-red-500/10 transition-all focus:opacity-100 outline-none"
          title="Eliminar este cambio del historial"
        >
          <Trash2Icon className="w-4 h-4" />
        </button>
      </div>
      <div className="pl-1">
        {renderDiff(h.valor_anterior, h.valor_nuevo)}
        {h.editado_por && (
          <div className="flex items-center gap-2 mt-3 pt-3 border-t border-slate-100 dark:border-slate-800/80">
            <div className="w-6 h-6 rounded-full bg-slate-100 dark:bg-slate-700 flex items-center justify-center text-[10px] font-bold text-slate-600 dark:text-slate-300">
              {h.editado_por.charAt(0).toUpperCase()}
            </div>
            <div className="flex flex-col">
              <span className="text-[11px] font-bold text-textMain">{h.editado_por}</span>
              {h.motivo && <span className="text-[10px] text-textMuted italic mt-0.5">{h.motivo}</span>}
            </div>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <AppLayout breadcrumb="Control y Datos / Explorador de Datos" showChat={true}>
      <div className="flex flex-col gap-6 max-w-7xl mx-auto pb-12">
        
        {/* Header & Table Selector in one line */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 bg-primary/10 rounded-2xl flex items-center justify-center shrink-0">
              <DatabaseIcon className="w-6 h-6 text-primary" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-textMain">Explorador de Datos</h1>
              <p className="text-sm text-textMuted mt-1">Explora, edita y administra los registros de tu base de datos.</p>
            </div>
          </div>
          
          <TableSelector 
            activeTable={activeTable}
            onChange={setActiveTable}
            getSummaryCount={getSummaryCount}
            dynamicModules={dynamicModules}
          />
        </div>

        {/* Success toast */}
        <AnimatePresence>
          {successMsg && (
            <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
              className="flex items-center gap-3 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 text-emerald-700 px-5 py-3 rounded-xl text-sm font-medium"
            >
              <CheckCircle2Icon className="w-5 h-5" /> {successMsg}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Indicador / Banner Informativo */}
        <div className="bg-indigo-50/50 dark:bg-indigo-900/10 border border-indigo-100 dark:border-indigo-900/30 rounded-2xl p-4 flex flex-col shadow-sm max-w-7xl mx-auto w-full transition-all">
          <div className="flex items-center justify-between cursor-pointer group" onClick={() => setShowInfo(!showInfo)}>
            <div className="flex items-center gap-4">
              <div className="w-8 h-8 rounded-full bg-indigo-100 dark:bg-indigo-900/50 flex items-center justify-center shrink-0">
                <InfoIcon className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              </div>
              <h3 className="text-sm font-bold text-indigo-900 dark:text-indigo-300">¿Cómo funciona esta sección?</h3>
            </div>
            <button className="p-1.5 rounded-full hover:bg-indigo-100 dark:hover:bg-indigo-900/50 transition-colors">
              <ChevronDownIcon className={`w-5 h-5 text-indigo-500 dark:text-indigo-400 transition-transform duration-300 ${showInfo ? 'rotate-180' : ''}`} />
            </button>
          </div>
          <AnimatePresence>
            {showInfo && (
              <motion.div
                initial={{ height: 0, opacity: 0, marginTop: 0 }}
                animate={{ height: 'auto', opacity: 1, marginTop: 12 }}
                exit={{ height: 0, opacity: 0, marginTop: 0 }}
                className="overflow-hidden"
              >
                <div className="pl-12">
                  <p className="text-sm text-indigo-700/80 dark:text-indigo-200/70 leading-relaxed">
                    Selecciona la tabla que deseas explorar en la parte superior derecha. Puedes buscar texto en cualquier columna o filtrar por rango de meses. 
                    Si un registro tiene datos variables adicionales, se verán en la columna "Atributos Extra". Usa el botón del lápiz para modificar un registro directamente.
                  </p>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Filters & Actions */}
        <div className="bg-white dark:bg-surface border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-wrap gap-4 items-center shadow-sm">
          <div className="relative flex-1 min-w-[200px]">
            <SearchIcon className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder={`Buscar en ${catLabel}...`}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-10 pr-4 py-2 border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120] rounded-xl text-sm focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary text-textMain placeholder:text-slate-400 transition-all"
            />
          </div>
          <div className="flex items-center gap-3">
            <CustomSelect 
              options={selectOptions}
              value={searchCol}
              onChange={setSearchCol}
              className="w-[180px]"
            />
            <div className="w-px h-6 bg-slate-200 dark:bg-slate-700 mx-1"></div>
            <div className="flex items-center gap-2">
              <MonthYearPicker 
                dateStr={fechaDesde} 
                onChange={setFechaDesde} 
                placeholder="Mes Desde"
                className="w-[140px]"
              />
              <span className="text-textMuted text-xs font-semibold">hasta</span>
              <MonthYearPicker 
                dateStr={fechaHasta} 
                onChange={setFechaHasta} 
                placeholder="Mes Hasta"
                className="w-[140px]"
              />
            </div>
          </div>
          <div className="w-px h-6 bg-slate-200 dark:bg-slate-700 mx-1"></div>
          
          <div className="flex items-center gap-2">
            <div className="relative">
              <button onClick={() => setShowColMenu(!showColMenu)} className="p-2.5 bg-slate-100 dark:bg-slate-800 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors shadow-sm" title="Mostrar/Ocultar Columnas">
                <Settings2Icon className="w-4 h-4 text-slate-500 dark:text-slate-400" />
              </button>
              {showColMenu && (
                <div onClick={(e) => e.stopPropagation()} className="absolute right-0 top-full mt-2 w-64 bg-white dark:bg-[#1e293b] border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl z-[60] p-3 text-left">
                  <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-3 px-1 flex justify-between items-center">
                    <span>Visibilidad de Columnas</span>
                    <button onClick={() => setShowColMenu(false)} className="hover:text-primary">X</button>
                  </div>
                  <div className="max-h-64 overflow-y-auto custom-scrollbar flex flex-col gap-1">
                    {columns.map(col => (
                      <label key={col} className="flex items-center gap-3 px-2 py-1.5 hover:bg-slate-50 dark:hover:bg-slate-800/50 rounded-lg cursor-pointer transition-colors">
                        <CustomCheckbox 
                          checked={!hiddenColumns.has(col)} 
                          onChange={() => {
                            const next = new Set(hiddenColumns);
                            if (next.has(col)) next.delete(col); else next.add(col);
                            setHiddenColumns(next);
                          }}
                        />
                        <span className="text-sm font-medium text-textMain truncate">{col}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <button onClick={fetchData} className="p-2.5 bg-slate-100 dark:bg-slate-800 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors shadow-sm" title="Refrescar datos">
              <RefreshCwIcon className="w-4 h-4 text-slate-500 dark:text-slate-400" />
            </button>
            <button onClick={handleExport} className="p-2.5 bg-slate-100 dark:bg-slate-800 rounded-xl hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors shadow-sm" title="Exportar CSV">
              <DownloadIcon className="w-4 h-4 text-slate-500 dark:text-slate-400" />
            </button>
            {selected.size > 0 && (
              <button onClick={() => setBulkDeleteConfirm(true)} className="flex items-center gap-2 px-3 py-2 bg-red-500 hover:bg-red-600 text-white rounded-xl text-sm font-bold transition-all shadow-sm">
                <Trash2Icon className="w-4 h-4" /> Eliminar {selected.size}
              </button>
            )}
          </div>
        </div>

        {/* Table & Top Scrollbar Wrapper to remove gap */}
        <div className="flex flex-col w-full">
          {/* Top Scrollbar Container */}
          {data.length > 0 && (
            <div 
              ref={topScrollRef} 
              onScroll={handleTopScroll}
              className="w-full overflow-x-auto custom-scrollbar bg-slate-50 dark:bg-[#0f172a] rounded-t-2xl border border-b-0 border-slate-200 dark:border-slate-800 flex-shrink-0"
            >
              <div style={{ width: `${fakeTableWidth}px`, height: '1px' }}></div>
            </div>
          )}

          {/* Data Table Container */}
          <div className={`bg-white dark:bg-surface border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col flex-1 overflow-hidden h-[calc(100vh-280px)] min-h-[400px] ${data.length > 0 ? 'rounded-b-2xl border-t-0' : 'rounded-2xl'}`}>
          {loading ? (
            <div className="flex flex-col items-center justify-center py-32 gap-3">
              <Loader2Icon className="w-10 h-10 text-primary animate-spin" />
              <p className="text-sm font-medium text-textMuted">Analizando y cargando registros...</p>
            </div>
          ) : data.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-32 gap-4">
              <div className="w-16 h-16 bg-slate-50 dark:bg-slate-800/50 rounded-full flex items-center justify-center">
                <DatabaseIcon className="w-8 h-8 text-slate-300" />
              </div>
              <p className="text-base font-semibold text-textMuted">No se encontraron registros en esta tabla.</p>
            </div>
          ) : (
            <div 
              className="w-full max-h-[600px] overflow-auto custom-scrollbar relative"
              ref={bottomScrollRef}
              onScroll={handleBottomScroll}
            >
              <table className="w-full text-sm min-w-max">
                <thead className="sticky top-0 z-20 bg-slate-50 dark:bg-[#0f172a] border-b border-slate-200 dark:border-slate-800 shadow-sm">
                  <tr>
                    <th className="px-4 py-3.5 text-left w-12 z-30 sticky left-0 bg-slate-50 dark:bg-[#0f172a]">
                      <CustomCheckbox 
                        checked={selected.size === data.length && data.length > 0} 
                        onChange={toggleSelectAll}
                      />
                    </th>
                    <th className="px-4 py-3.5 text-left text-xs font-bold text-slate-500 uppercase tracking-wider sticky left-[48px] bg-slate-50 dark:bg-[#0f172a] z-30 border-r border-slate-200 dark:border-slate-700 shadow-[10px_0_15px_-5px_rgba(0,0,0,0.05)] dark:shadow-[10px_0_15px_-5px_rgba(0,0,0,0.5)]">
                      Acciones
                    </th>
                    {columns.filter(col => !hiddenColumns.has(col)).map(col => (
                      <th key={col} className="px-4 py-3.5 text-left text-xs font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap">
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                  {data.map((row, idx) => {
                    const rowId = row[pkField];
                    const isSelected = selected.has(rowId);
                    return (
                      <tr key={idx} className={`group hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors ${isSelected ? 'bg-primary/5 dark:bg-primary/10' : ''}`}>
                        <td className="px-4 py-3 sticky left-0 z-10 bg-white dark:bg-surface group-hover:bg-slate-50 dark:group-hover:bg-slate-800/40 transition-colors">
                          <CustomCheckbox 
                            checked={isSelected} 
                            onChange={() => toggleSelect(rowId)}
                          />
                        </td>
                        <td className="px-4 py-3 sticky left-[48px] z-10 bg-white dark:bg-surface group-hover:bg-slate-50 dark:group-hover:bg-slate-800/40 transition-colors border-r border-slate-100 dark:border-slate-800 shadow-[10px_0_15px_-5px_rgba(0,0,0,0.02)] dark:shadow-[10px_0_15px_-5px_rgba(0,0,0,0.2)]">
                          <div className="flex items-center gap-1 relative">
                            {row.__has_edits && (
                              <div title="Este registro tiene modificaciones manuales" className="absolute -left-3.5 top-1/2 -translate-y-1/2 w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse shadow-[0_0_5px_rgba(245,158,11,0.6)]"></div>
                            )}
                            <button onClick={() => openEdit(row)} className="p-1.5 text-slate-400 hover:text-primary rounded-lg hover:bg-primary/10 transition-all" title="Editar registro">
                              <EditIcon className="w-4 h-4" />
                            </button>
                            <button onClick={() => setDeleteConfirm({ id: rowId })} className="p-1.5 text-slate-400 hover:text-red-500 rounded-lg hover:bg-red-50 dark:hover:bg-red-500/10 transition-all" title="Eliminar registro">
                              <Trash2Icon className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                        {columns.filter(col => !hiddenColumns.has(col)).map(col => {
                          const rawVal = row[col];
                          
                          let cellContent;
                          if (rawVal === null) {
                            cellContent = <span className="text-slate-300 dark:text-slate-600 italic">null</span>;
                          } else if (typeof rawVal === 'object') {
                            cellContent = <JsonDropdown data={rawVal} />;
                          } else {
                            cellContent = <span>{String(rawVal)}</span>;
                          }
                          
                          return (
                            <td key={col} className="px-4 py-3 text-textMain max-w-[500px] align-top">
                              {cellContent}
                            </td>
                          )
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div> {/* End of Table & Top Scrollbar Wrapper */}

        {/* Pagination */}
        {total > limit && (
            <div className="flex flex-col sm:flex-row items-center justify-between px-6 py-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-[#0B1120] mt-auto z-20">
              <p className="text-xs font-medium text-textMuted mb-3 sm:mb-0">
                Mostrando {page * limit + 1}–{Math.min((page + 1) * limit, total)} de <span className="font-bold text-textMain">{total}</span> registros en total
              </p>
              <div className="flex items-center gap-6 text-xs text-slate-500 dark:text-slate-400">
                <div className="flex items-center gap-2 bg-white dark:bg-surface rounded-xl border border-slate-200 dark:border-slate-700 p-1 shadow-sm">
                  <button onClick={() => setPage(Math.max(0, page - 1))} disabled={page === 0}
                    className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 transition-colors"
                  >
                    ←
                  </button>
                  <span className="text-sm font-bold text-primary px-4">
                    {page + 1} <span className="text-slate-400 font-medium mx-1">/</span> {totalPages}
                  </span>
                  <button onClick={() => setPage(Math.min(totalPages - 1, page + 1))} disabled={page >= totalPages - 1}
                    className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 transition-colors"
                  >
                    →
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* RECOMENDACIONES IA: Movido AQUI (debajo de la tabla) */}
        <RecomendacionesOperativas activeTable={`${catLabel} (tabla_sql: ${activeTable})`} />

        {/* Modals for Edit and Delete */}
        <AnimatePresence>
          {editModal && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="fixed inset-0 bg-slate-900/60 dark:bg-black/60 backdrop-blur-sm z-[100] flex items-center justify-center p-4" onClick={() => setEditModal(null)}
            >
              <motion.div initial={{ scale: 0.95, opacity: 0, y: 20 }} animate={{ scale: 1, opacity: 1, y: 0 }} exit={{ scale: 0.95, opacity: 0, y: 20 }}
                className="bg-white dark:bg-surface rounded-3xl shadow-2xl max-w-lg w-full max-h-[85vh] overflow-hidden flex flex-col border border-slate-100 dark:border-slate-800" onClick={e => e.stopPropagation()}
              >
                <div className="flex items-center justify-between px-6 py-5 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-[#0f172a]">
                  <h3 className="text-lg font-black text-textMain flex items-center gap-3">
                    <div className="w-8 h-8 rounded-full bg-primary/20 flex items-center justify-center">
                      <EditIcon className="w-4 h-4 text-primary" />
                    </div>
                    Editar Registro
                  </h3>
                  <button onClick={() => setEditModal(null)} className="p-2 bg-slate-200/50 dark:bg-slate-800 rounded-full text-slate-500 hover:text-textMain transition-colors"><XIcon className="w-4 h-4" /></button>
                </div>
                <div className="p-6 overflow-y-auto space-y-4 custom-scrollbar max-h-[50vh]">
                  {columns.filter(c => c !== pkField && !c.startsWith('__')).map(col => {
                    const val = editValues[col];

                    if (col === 'atributos_extra' || (val !== null && typeof val === 'object')) {
                      const objVal = val || {};
                      const keys = Object.keys(objVal);
                      
                      return (
                        <div key={col} className="bg-slate-50 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-700 rounded-xl p-4">
                          <label className="text-[11px] font-bold text-primary uppercase tracking-wider mb-3 block flex items-center gap-2">
                            <LayersIcon className="w-3.5 h-3.5" /> {col.replace(/_/g, ' ')}
                          </label>
                          {keys.length === 0 ? (
                            <span className="text-xs text-textMuted italic">No hay atributos extra para modificar.</span>
                          ) : (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                              {Object.entries(objVal).map(([k, v]) => (
                                <div key={k}>
                                  <label className="text-[10px] font-bold text-textMuted uppercase mb-1.5 block">{k.replace(/_/g, ' ')}</label>
                                  <input
                                    type="text"
                                    value={v as string}
                                    onChange={(e) => {
                                      setEditValues(prev => ({
                                        ...prev,
                                        [col]: { ...prev[col], [k]: e.target.value }
                                      }));
                                    }}
                                    className="w-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 rounded-lg text-sm focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary text-textMain transition-all shadow-sm"
                                  />
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )
                    }

                    const valStr = val !== null ? String(val) : '';
                    return (
                      <div key={col}>
                        <label className="text-[11px] font-bold text-textMuted uppercase tracking-wider mb-1.5 block ml-1">{col}</label>
                        <input
                          type="text"
                          value={valStr}
                          onChange={(e) => {
                            let parsed = e.target.value;
                            if (typeof val === 'object') {
                              try { parsed = JSON.parse(e.target.value); } catch(e) {}
                            }
                            setEditValues(prev => ({ ...prev, [col]: parsed }));
                          }}
                          className="w-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120] px-4 py-3 rounded-xl text-sm focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary text-textMain transition-all shadow-sm"
                        />
                      </div>
                    )
                  })}

                  {/* Motivo del cambio */}
                  <div className="border-t border-slate-100 dark:border-slate-800 pt-4">
                    <label className="text-[11px] font-bold text-amber-600 dark:text-amber-400 uppercase tracking-wider mb-1.5 block ml-1">
                      Motivo del cambio (opcional)
                    </label>
                    <textarea
                      value={editMotivo}
                      onChange={e => setEditMotivo(e.target.value)}
                      placeholder="Ej: Corrección de error de digitación en importación del 15/06..."
                      rows={2}
                      className="w-full border border-amber-200 dark:border-amber-800/50 bg-amber-50/50 dark:bg-amber-900/10 px-4 py-2.5 rounded-xl text-sm focus:outline-none focus:border-amber-400 text-textMain resize-none"
                    />
                  </div>

                  {/* Historial de cambios */}
                  <div className="border-t border-slate-100 dark:border-slate-800 pt-4">
                    <div className="flex items-center justify-between mb-3">
                      <h4 className="text-xs font-bold text-textMuted uppercase tracking-wider flex items-center gap-2">
                        <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
                        {editHistory.length > 0 ? 'Última modificación' : 'Historial de modificaciones'}
                      </h4>
                      {editHistory.length > 1 && (
                        <button type="button" onClick={() => setExpandedHistory(true)} className="text-[11px] font-bold text-primary hover:text-primary-hover flex items-center gap-1 transition-colors bg-primary/5 hover:bg-primary/10 px-2.5 py-1 rounded-md">
                          Ver historial completo ({editHistory.length}) 
                          <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6M15 3h6v6M10 14L21 3"/></svg>
                        </button>
                      )}
                    </div>
                    {editHistoryLoading ? (
                      <div className="flex items-center gap-2 text-xs text-textMuted py-2">
                        <svg className="w-4 h-4 animate-spin" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 4v5h5M20 20v-5h-5M4 9a9 9 0 0114.13-5.21M20 15a9 9 0 01-14.13 5.21"/></svg>
                        Cargando historial...
                      </div>
                    ) : editHistory.length === 0 ? (
                      <p className="text-xs text-textMuted italic py-1">Sin modificaciones previas registradas.</p>
                    ) : (
                      <div className="space-y-2">
                        {editHistory.slice(0, 1).map((h, i) => renderHistoryCard(h, i, false))}
                      </div>
                    )}
                  </div>
                </div>
                <div className="px-6 py-5 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-[#0f172a] flex gap-3 mt-auto">
                  <button onClick={saveEdit} disabled={editSaving}
                    className="flex-1 bg-primary hover:bg-primary-hover text-white px-4 py-3 rounded-xl font-bold text-sm transition-all shadow-lg shadow-primary/30 disabled:opacity-50 flex items-center justify-center gap-2 relative overflow-hidden group"
                  >
                    <span className="absolute inset-0 w-full h-full bg-white/20 -translate-x-full group-hover:translate-x-full transition-transform duration-500" />
                    {editSaving ? <Loader2Icon className="w-5 h-5 animate-spin" /> : <CheckCircle2Icon className="w-5 h-5" />} Guardar Cambios
                  </button>
                  <button onClick={() => setEditModal(null)}
                    className="px-6 py-3 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-textMain rounded-xl font-bold text-sm hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors shadow-sm"
                  >
                    Cancelar
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {expandedHistory && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[110] flex items-center justify-center p-4">
              <motion.div initial={{ scale: 0.95, opacity: 0, y: 20 }} animate={{ scale: 1, opacity: 1, y: 0 }} exit={{ scale: 0.95, opacity: 0, y: 20 }} className="bg-white dark:bg-surface rounded-3xl shadow-2xl max-w-2xl w-full flex flex-col max-h-[85vh] border border-slate-100 dark:border-slate-800 overflow-hidden">
                <div className="p-6 border-b border-slate-100 dark:border-slate-800 flex justify-between items-center bg-slate-50 dark:bg-surface sticky top-0 z-10">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-primary/10 flex items-center justify-center text-primary">
                      <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
                    </div>
                    <div>
                      <h2 className="text-lg font-black text-textMain tracking-tight">Historial Completo</h2>
                      <p className="text-xs text-textMuted font-medium mt-0.5">{editHistory.length} modificaciones registradas</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {editHistory.length > 0 && (
                      <button type="button" onClick={handleClearAllHistory} className="px-3 py-1.5 text-xs font-bold text-red-500 hover:text-white bg-red-500/10 hover:bg-red-500 rounded-lg transition-colors flex items-center gap-1.5 border border-red-500/20 hover:border-transparent">
                        <Trash2Icon className="w-3.5 h-3.5" /> Vaciar
                      </button>
                    )}
                    <button type="button" onClick={() => setExpandedHistory(false)} className="p-2 text-slate-400 hover:text-textMain hover:bg-slate-200 dark:hover:bg-slate-800 rounded-xl transition-all outline-none">
                      <XIcon className="w-5 h-5" />
                    </button>
                  </div>
                </div>
                <div className="p-6 overflow-y-auto bg-slate-50/50 dark:bg-[#0f172a]/50 flex-1 relative">
                   <div className="space-y-6 relative z-10">
                     {editHistory.map((h, i) => (
                       <div key={i} className="flex gap-4 relative">
                         {i !== editHistory.length - 1 && (
                           <div className="absolute left-[13px] top-[32px] bottom-[-24px] w-px bg-slate-200 dark:bg-slate-700" />
                         )}
                         <div className="w-7 h-7 rounded-full bg-white dark:bg-slate-800 border-2 border-primary/30 flex items-center justify-center shrink-0 mt-1 shadow-sm relative z-10">
                           <div className="w-2 h-2 rounded-full bg-primary" />
                         </div>
                         <div className="flex-1 min-w-0">
                           {renderHistoryCard(h, i, true)}
                         </div>
                       </div>
                     ))}
                   </div>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
        
        {historyDeleteConfirm && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[120] flex items-center justify-center p-4">
             <div className="bg-white dark:bg-surface rounded-3xl shadow-2xl max-w-sm w-full p-8 text-center border border-slate-100 dark:border-slate-800 relative overflow-hidden">
                <div className="absolute -top-24 -right-24 w-48 h-48 bg-amber-500/10 rounded-full blur-3xl" />
                <div className="w-16 h-16 bg-amber-100 dark:bg-amber-500/20 rounded-full flex items-center justify-center mx-auto mb-5 shadow-lg shadow-amber-500/20">
                  <Trash2Icon className="w-8 h-8 text-amber-500" />
                </div>
                <h3 className="text-xl font-black text-textMain mb-2 tracking-tight">¿Eliminar del historial?</h3>
                <p className="text-sm text-textMuted mb-8 leading-relaxed">Se borrará este registro de modificaciones, pero el dato principal no se verá afectado.</p>
                <div className="flex gap-3">
                  <button onClick={confirmDeleteHistory} className="flex-1 bg-amber-500 hover:bg-amber-600 text-white px-4 py-3 rounded-xl font-bold text-sm shadow-lg shadow-amber-500/30">Eliminar</button>
                  <button onClick={() => setHistoryDeleteConfirm(null)} className="flex-1 bg-slate-100 dark:bg-slate-800 text-textMain px-4 py-3 rounded-xl font-bold text-sm">Cancelar</button>
                </div>
             </div>
          </div>
        )}

        {clearHistoryConfirm && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[120] flex items-center justify-center p-4">
             <div className="bg-white dark:bg-surface rounded-3xl shadow-2xl max-w-sm w-full p-8 text-center border border-slate-100 dark:border-slate-800 relative overflow-hidden">
                <div className="absolute -top-24 -right-24 w-48 h-48 bg-red-500/10 rounded-full blur-3xl" />
                <div className="w-16 h-16 bg-red-100 dark:bg-red-500/20 rounded-full flex items-center justify-center mx-auto mb-5 shadow-lg shadow-red-500/20">
                  <AlertCircleIcon className="w-8 h-8 text-red-500" />
                </div>
                <h3 className="text-xl font-black text-textMain mb-2 tracking-tight">¿Vaciar historial?</h3>
                <p className="text-sm text-textMuted mb-8 leading-relaxed">Se eliminarán TODOS los registros de modificaciones de forma permanente. El dato principal no se verá afectado.</p>
                <div className="flex gap-3">
                  <button onClick={confirmClearAllHistory} className="flex-1 bg-red-500 hover:bg-red-600 text-white px-4 py-3 rounded-xl font-bold text-sm shadow-lg shadow-red-500/30">Vaciar Todo</button>
                  <button onClick={() => setClearHistoryConfirm(false)} className="flex-1 bg-slate-100 dark:bg-slate-800 text-textMain px-4 py-3 rounded-xl font-bold text-sm">Cancelar</button>
                </div>
             </div>
          </div>
        )}

        {/* Delete Modals omitted here for brevity (they are below, unchanged) */}
        {deleteConfirm && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[100] flex items-center justify-center p-4">
             <div className="bg-white dark:bg-surface rounded-3xl shadow-2xl max-w-sm w-full p-8 text-center border border-slate-100 dark:border-slate-800 relative overflow-hidden">
                <div className="absolute -top-24 -right-24 w-48 h-48 bg-red-500/10 rounded-full blur-3xl" />
                <div className="w-16 h-16 bg-red-100 dark:bg-red-500/20 rounded-full flex items-center justify-center mx-auto mb-5 shadow-lg shadow-red-500/20">
                  <AlertCircleIcon className="w-8 h-8 text-red-500" />
                </div>
                <h3 className="text-xl font-black text-textMain mb-2 tracking-tight">¿Eliminar registro?</h3>
                <p className="text-sm text-textMuted mb-8 leading-relaxed">Esta acción es irreversible.</p>
                <div className="flex gap-3">
                  <button onClick={() => handleDelete(deleteConfirm.id)} className="flex-1 bg-red-500 hover:bg-red-600 text-white px-4 py-3 rounded-xl font-bold text-sm shadow-lg shadow-red-500/30">Eliminar</button>
                  <button onClick={() => setDeleteConfirm(null)} className="flex-1 bg-slate-100 dark:bg-slate-800 text-textMain px-4 py-3 rounded-xl font-bold text-sm">Cancelar</button>
                </div>
             </div>
          </div>
        )}
        
        {bulkDeleteConfirm && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[100] flex items-center justify-center p-4">
             <div className="bg-white dark:bg-surface rounded-3xl shadow-2xl max-w-sm w-full p-8 text-center border border-slate-100 dark:border-slate-800 relative overflow-hidden">
                <div className="absolute -top-24 -left-24 w-48 h-48 bg-red-500/10 rounded-full blur-3xl" />
                <div className="w-16 h-16 bg-red-100 dark:bg-red-500/20 rounded-full flex items-center justify-center mx-auto mb-5 shadow-lg shadow-red-500/20">
                  <Trash2Icon className="w-8 h-8 text-red-500" />
                </div>
                <h3 className="text-xl font-black text-textMain mb-2 tracking-tight">¿Eliminar {selected.size} registros?</h3>
                <p className="text-sm text-textMuted mb-8 leading-relaxed">Esta acción es irreversible.</p>
                <div className="flex gap-3">
                  <button onClick={handleBulkDelete} className="flex-1 bg-red-500 hover:bg-red-600 text-white px-4 py-3 rounded-xl font-bold text-sm shadow-lg shadow-red-500/30">Eliminar</button>
                  <button onClick={() => setBulkDeleteConfirm(false)} className="flex-1 bg-slate-100 dark:bg-slate-800 text-textMain px-4 py-3 rounded-xl font-bold text-sm">Cancelar</button>
                </div>
             </div>
          </div>
        )}

      </div>
    </AppLayout>
  );
}
