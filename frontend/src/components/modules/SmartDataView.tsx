import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  SearchIcon, ArrowUpIcon, ArrowDownIcon, DownloadIcon,
  FilterIcon, ChevronDownIcon, XIcon, ArrowUpDownIcon, ChevronLeftIcon, ChevronRightIcon
} from 'lucide-react';
import type { KpiConfig } from '../../types/modules';

interface SmartDataViewProps {
  datos: Record<string, unknown>[];
  kpis?: KpiConfig[];
  onExport?: () => void;
  onExportExcel?: () => void;
}

function formatColHeader(col: string | number): string {
  const s = String(col);
  if (/^\d+$/.test(s)) return `Col ${Number(s) + 1}`;
  return s
    .replace(/_/g, ' ')
    .replace(/-/g, ' ')
    .split(' ')
    .map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
}

function formatCellValue(val: unknown): string {
  if (val === null || val === undefined || val === '') return '—';
  const s = String(val).trim();
  if (s === '') return '—';
  const n = Number(val);
  if (!isNaN(n) && typeof val !== 'boolean' && s !== '') {
    if (!Number.isFinite(n)) return s;
    if (Math.abs(n) >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
    if (Math.abs(n) >= 10_000) return `${(n / 1_000).toFixed(1)}K`;
    if (Number.isInteger(n)) return n.toLocaleString('es-AR');
    return n.toFixed(2);
  }
  return s;
}

const PAGE_OPTIONS = [15, 30, 50, 100];

export function SmartDataView({ datos, kpis = [], onExport, onExportExcel }: SmartDataViewProps) {
  const [search, setSearch] = useState('');
  const [sortCol, setSortCol] = useState<string | null>(() => kpis[0]?.columna || null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(15);
  const [pageSizeOpen, setPageSizeOpen] = useState(false);
  const [sortMenuOpen, setSortMenuOpen] = useState(false);
  const sortMenuRef = useRef<HTMLDivElement>(null);
  const pageSizeRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (sortMenuRef.current && !sortMenuRef.current.contains(e.target as Node)) setSortMenuOpen(false);
      if (pageSizeRef.current && !pageSizeRef.current.contains(e.target as Node)) setPageSizeOpen(false);
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  // Hooks deben ir ANTES de cualquier early return (rules-of-hooks)
  const columns = datos.length ? Object.keys(datos[0]) : [];

  const numericCols = useMemo(() => columns.filter(col => {
    const sample = datos.slice(0, 20).map(r => parseFloat(String(r[col] ?? '')));
    const valid = sample.filter(v => !isNaN(v));
    return valid.length >= Math.min(5, Math.ceil(sample.length * 0.4));
  }), [datos, columns]);

  const colStats = useMemo(() => {
    const stats: Record<string, { min: number; max: number; p90: number }> = {};
    for (const col of numericCols) {
      const vals = datos.map(r => parseFloat(String(r[col] ?? ''))).filter(v => !isNaN(v)).sort((a, b) => a - b);
      if (vals.length) stats[col] = { min: vals[0], max: vals[vals.length - 1], p90: vals[Math.floor(vals.length * 0.9)] };
    }
    return stats;
  }, [datos, numericCols]);

  const filtered = useMemo(() => {
    let rows = datos;
    if (search) {
      const f = search.toLowerCase();
      rows = rows.filter(r => columns.some(c => String(r[c] ?? '').toLowerCase().includes(f)));
    }
    if (sortCol) {
      rows = [...rows].sort((a, b) => {
        const av = parseFloat(String(a[sortCol] ?? ''));
        const bv = parseFloat(String(b[sortCol] ?? ''));
        if (!isNaN(av) && !isNaN(bv)) return sortDir === 'desc' ? bv - av : av - bv;
        return sortDir === 'desc'
          ? String(b[sortCol] ?? '').localeCompare(String(a[sortCol] ?? ''))
          : String(a[sortCol] ?? '').localeCompare(String(b[sortCol] ?? ''));
      });
    }
    return rows;
  }, [datos, search, sortCol, sortDir, columns]);

  // Early return DESPUÉS de todos los hooks
  if (!datos.length) return (
    <div className="flex flex-col items-center justify-center py-16 text-center">
      <div className="w-14 h-14 rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center mb-3">
        <FilterIcon className="w-6 h-6 text-textMuted" />
      </div>
      <p className="text-sm font-semibold text-textMain">Sin datos disponibles</p>
      <p className="text-xs text-textMuted mt-1">No hay registros para mostrar</p>
    </div>
  );

  const totalPages = Math.ceil(filtered.length / pageSize);
  const paginated = filtered.slice(page * pageSize, (page + 1) * pageSize);

  const getCellClass = (col: string, val: unknown): string => {
    if (!numericCols.includes(col)) return '';
    const n = parseFloat(String(val ?? ''));
    const stats = colStats[col];
    if (!stats || isNaN(n)) return '';
    if (n >= stats.p90) return 'text-rose-500 dark:text-rose-400 font-semibold';
    if (n <= stats.min + (stats.max - stats.min) * 0.1) return 'text-emerald-500 dark:text-emerald-400';
    return '';
  };

  const handleSort = (col: string) => {
    if (sortCol === col) setSortDir(d => d === 'desc' ? 'asc' : 'desc');
    else { setSortCol(col); setSortDir('desc'); }
    setPage(0);
  };

  const clearSort = () => { setSortCol(null); setPage(0); };

  const getPaginationRange = () => {
    const delta = 2;
    const range: (number | string)[] = [];
    let l = -1;
    for (let i = 0; i < totalPages; i++) {
      if (i === 0 || i === totalPages - 1 || Math.abs(i - page) <= delta) {
        if (l !== -1 && i - l > 1) range.push('...');
        range.push(i);
        l = i;
      }
    }
    return range;
  };

  return (
    <div className="flex flex-col gap-3">
      {/* Info banner — explica qué se puede hacer */}
      <div className="flex items-start gap-3 px-4 py-3 bg-indigo-50/60 dark:bg-indigo-900/10 border border-indigo-200/50 dark:border-indigo-700/30 rounded-xl">
        <div className="w-7 h-7 rounded-lg bg-indigo-100 dark:bg-indigo-800/40 flex items-center justify-center flex-shrink-0 mt-0.5">
          <FilterIcon className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
        </div>
        <div>
          <p className="text-xs font-semibold text-indigo-700 dark:text-indigo-300 mb-0.5">Vista de datos del módulo</p>
          <p className="text-[11px] text-indigo-600/80 dark:text-indigo-400/80 leading-relaxed">
            Explorá los {datos.length.toLocaleString('es-AR')} registros cargados. Podés <strong>buscar</strong> por cualquier campo, <strong>ordenar</strong> por columna y <strong>paginar</strong> los resultados. Los valores en rojo indican outliers (top 10%), los verdes los más bajos. Usá el botón de descarga para exportar los datos en CSV.
          </p>
        </div>
      </div>
      {/* Toolbar */}
      <div className="flex items-center gap-2 flex-wrap">
        {/* Buscador premium */}
        <div className="relative flex-1 min-w-[220px]">
          <SearchIcon className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-textMuted pointer-events-none" />
          <input
            ref={searchRef}
            type="text"
            placeholder="Buscar por nombre, sector, legajo..."
            value={search}
            onChange={e => { setSearch(e.target.value); setPage(0); }}
            className="w-full pl-10 pr-9 py-2.5 text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-textMain placeholder-textMuted focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 transition-all"
          />
          {search && (
            <button
              onClick={() => { setSearch(''); setPage(0); searchRef.current?.focus(); }}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-textMuted hover:text-textMain transition-colors"
            >
              <XIcon className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Ordenar por — dropdown custom */}
        {columns.length > 0 && (
          <div className="relative" ref={sortMenuRef}>
            <button
              onClick={() => setSortMenuOpen(o => !o)}
              className={`flex items-center gap-2 px-3.5 py-2.5 text-sm font-medium border rounded-xl transition-all ${
                sortCol
                  ? 'bg-indigo-50 dark:bg-indigo-900/20 border-indigo-200 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-textMuted hover:text-textMain hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <ArrowUpDownIcon className="w-3.5 h-3.5 shrink-0" />
              <span className="max-w-[120px] truncate">
                {sortCol ? formatColHeader(sortCol) : 'Ordenar por...'}
              </span>
              {sortCol && (
                <span className="text-[10px] font-bold bg-indigo-500/20 text-indigo-600 dark:text-indigo-300 px-1.5 py-0.5 rounded-full">
                  {sortDir === 'desc' ? '↓' : '↑'}
                </span>
              )}
              <ChevronDownIcon className={`w-3.5 h-3.5 shrink-0 transition-transform ${sortMenuOpen ? 'rotate-180' : ''}`} />
            </button>

            {sortMenuOpen && (
              <div className="absolute right-0 top-full mt-1.5 z-50 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl p-2 min-w-[220px] max-h-72 overflow-y-auto">
                <p className="text-[10px] font-bold text-textMuted uppercase tracking-wider px-2 py-1.5 mb-1">Ordenar por columna</p>
                {columns.map(col => (
                  <button
                    key={col}
                    onClick={() => {
                      if (sortCol === col) setSortDir(d => d === 'desc' ? 'asc' : 'desc');
                      else { setSortCol(col); setSortDir('desc'); setPage(0); }
                      setSortMenuOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-sm transition-all ${
                      sortCol === col
                        ? 'bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 font-semibold'
                        : 'text-textMain hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className="truncate mr-2">{formatColHeader(col)}</span>
                    <div className="flex items-center gap-1 shrink-0">
                      {numericCols.includes(col) && (
                        <span className="text-[9px] bg-slate-100 dark:bg-slate-700 text-textMuted px-1.5 py-0.5 rounded-full">NUM</span>
                      )}
                      {sortCol === col && (
                        sortDir === 'desc' ? <ArrowDownIcon className="w-3.5 h-3.5 text-indigo-500" /> : <ArrowUpIcon className="w-3.5 h-3.5 text-indigo-500" />
                      )}
                    </div>
                  </button>
                ))}
                {sortCol && (
                  <>
                    <div className="h-px bg-slate-100 dark:bg-slate-800 my-2" />
                    <button
                      onClick={() => { clearSort(); setSortMenuOpen(false); }}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-sm text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 transition-all"
                    >
                      <XIcon className="w-3.5 h-3.5" /> Quitar orden
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        )}

        {/* Chip de orden activo */}
        {sortCol && (
          <div className="flex items-center gap-1.5 text-xs font-semibold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-900/20 border border-indigo-100 dark:border-indigo-800/30 rounded-xl px-3 py-2">
            {sortDir === 'desc' ? <ArrowDownIcon className="w-3 h-3" /> : <ArrowUpIcon className="w-3 h-3" />}
            <span className="truncate max-w-[140px]">{formatColHeader(sortCol)} · {sortDir === 'desc' ? 'Mayor a menor' : 'Menor a mayor'}</span>
            <button onClick={clearSort} className="ml-1 text-indigo-400 hover:text-indigo-600 w-4 h-4 flex items-center justify-center rounded-full hover:bg-indigo-100 dark:hover:bg-indigo-800/40 transition-colors text-base leading-none">×</button>
          </div>
        )}

        {/* Contador + exportar */}
        <div className="flex items-center gap-2 ml-auto">
          {search && filtered.length !== datos.length && (
            <span className="text-xs text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800/30 px-2.5 py-1.5 rounded-xl font-semibold">
              {filtered.length} de {datos.length}
            </span>
          )}
          {!search && (
            <span className="text-xs text-textMuted bg-slate-100 dark:bg-slate-800 px-3 py-2 rounded-xl font-semibold">
              {filtered.length.toLocaleString('es-AR')} registros
            </span>
          )}
          {onExportExcel && (
            <button
              onClick={onExportExcel}
              className="flex items-center gap-1.5 text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:text-emerald-700 bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 px-3 py-2 rounded-xl transition-all shadow-xs"
              title="Descargar datos en formato Microsoft Excel (.xlsx)"
            >
              <DownloadIcon className="w-3.5 h-3.5" /> Excel (.xlsx)
            </button>
          )}
          {onExport && (
            <button
              onClick={onExport}
              className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-textMain border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 px-3 py-2 rounded-xl transition-all"
              title="Descargar archivo delimitado por punto y coma (.csv)"
            >
              <DownloadIcon className="w-3.5 h-3.5" /> CSV
            </button>
          )}
        </div>
      </div>

      {/* Tabla premium */}
      <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-700">
              {columns.map(col => (
                <th
                  key={col}
                  onClick={() => handleSort(col)}
                  className={`px-4 py-3 text-left font-bold cursor-pointer select-none whitespace-nowrap transition-colors text-xs uppercase tracking-wider ${
                    sortCol === col
                      ? 'text-indigo-600 dark:text-indigo-400 bg-indigo-50/80 dark:bg-indigo-900/20'
                      : 'text-textMuted hover:text-textMain hover:bg-slate-100/70 dark:hover:bg-slate-700/40'
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    <span>{formatColHeader(col)}</span>
                    {sortCol === col ? (
                      sortDir === 'desc'
                        ? <ArrowDownIcon className="w-3.5 h-3.5 text-indigo-500" />
                        : <ArrowUpIcon className="w-3.5 h-3.5 text-indigo-500" />
                    ) : (
                      <ArrowUpDownIcon className="w-3 h-3 opacity-30" />
                    )}
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {paginated.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="px-4 py-12 text-center text-textMuted text-sm">
                  <SearchIcon className="w-8 h-8 mx-auto mb-2 opacity-30" />
                  Sin resultados para <strong>"{search}"</strong>
                </td>
              </tr>
            ) : paginated.map((row, ri) => (
              <tr key={ri} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/20 transition-colors">
                {columns.map((col, ci) => (
                  <td
                    key={col}
                    className={`px-4 py-2.5 whitespace-nowrap max-w-[220px] ${
                      ci === 0 ? 'font-semibold text-textMain' : 'text-textMain/80'
                    } ${getCellClass(col, row[col])}`}
                    title={String(row[col] ?? '')}
                  >
                    <span className="block truncate">{formatCellValue(row[col])}</span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Footer con paginacion premium */}
      <div className="flex items-center justify-between gap-3 flex-wrap px-1">
        <div className="flex items-center gap-3">
          {/* Filas por pagina */}
          <div className="relative" ref={pageSizeRef}>
            <button
              onClick={() => setPageSizeOpen(o => !o)}
              className="flex items-center gap-1.5 text-xs font-medium text-textMuted hover:text-textMain border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              {pageSize} por pag.
              <ChevronDownIcon className={`w-3 h-3 transition-transform ${pageSizeOpen ? 'rotate-180' : ''}`} />
            </button>
            {pageSizeOpen && (
              <div className="absolute left-0 bottom-full mb-1.5 z-50 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl p-1.5 min-w-[130px]">
                {PAGE_OPTIONS.map(opt => (
                  <button
                    key={opt}
                    onClick={() => { setPageSize(opt); setPage(0); setPageSizeOpen(false); }}
                    className={`w-full text-left text-xs px-3 py-2 rounded-lg transition-colors ${
                      pageSize === opt
                        ? 'bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-300 font-bold'
                        : 'text-textMain hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {opt} registros
                  </button>
                ))}
              </div>
            )}
          </div>

          <p className="text-xs text-textMuted">
            <span className="font-semibold text-textMain">
              {Math.min(page * pageSize + 1, filtered.length)}–{Math.min((page + 1) * pageSize, filtered.length)}
            </span>
            {' '}de{' '}
            <span className="font-semibold text-textMain">{filtered.length.toLocaleString('es-AR')}</span>
          </p>

          {numericCols.length > 0 && (
            <div className="hidden sm:flex items-center gap-2 text-[10px] text-textMuted">
              <span className="w-2 h-2 rounded-full bg-rose-500 inline-block" /> Alto
              <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block ml-1" /> Bajo
            </div>
          )}
        </div>

        {/* Paginacion numerada */}
        {totalPages > 1 && (
          <div className="flex items-center gap-1">
            <button
              disabled={page === 0}
              onClick={() => setPage(p => p - 1)}
              className="w-8 h-8 flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-30 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors text-textMuted"
            >
              <ChevronLeftIcon className="w-4 h-4" />
            </button>
            {getPaginationRange().map((item, i) => (
              item === '...' ? (
                <span key={`d${i}`} className="w-8 text-center text-xs text-textMuted">…</span>
              ) : (
                <button
                  key={`p${item}`}
                  onClick={() => setPage(item as number)}
                  className={`w-8 h-8 flex items-center justify-center rounded-lg text-xs font-semibold transition-all ${
                    page === item
                      ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-500/30'
                      : 'border border-slate-200 dark:border-slate-700 text-textMuted hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {(item as number) + 1}
                </button>
              )
            ))}
            <button
              disabled={page >= totalPages - 1}
              onClick={() => setPage(p => p + 1)}
              className="w-8 h-8 flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-30 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors text-textMuted"
            >
              <ChevronRightIcon className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
