import React from 'react';
import { motion } from 'framer-motion';
import { PackageIcon, Maximize2Icon, BrainIcon, SearchIcon, SparklesIcon } from 'lucide-react';
import { EmptyResults } from '../ui/EmptyState';
import { SkeletonTableRow } from '../ui/Skeleton';

interface ProductRow {
  sku: string;
  name: string;
  margin: string;
  units: number;
}

interface DashboardProductsTableProps {
  tableData: ProductRow[];
  searchQuery?: string;
  loading: boolean;
  mes: number;
  anio: number;
  isOperario?: boolean;
  onRequestAI: (name: string) => void;
  onShowAll: () => void;
  formatNumber: (n: number) => string;
  formatCurrency: (n: number) => string;
}

const MESES = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];

export const DashboardProductsTable: React.FC<DashboardProductsTableProps> = ({
  tableData,
  searchQuery = '',
  loading,
  mes,
  anio,
  isOperario = false,
  onRequestAI,
  onShowAll,
  formatNumber,
}) => {
  const displayed = (tableData || []).slice(0, 5);
  const searchMatch = searchQuery
    ? (tableData || []).find(r => r.name.toLowerCase().includes(searchQuery))
    : null;

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay: 0.2 }}
    >
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
            <PackageIcon className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-lg font-black tracking-tight text-slate-900 dark:text-white">
              {isOperario ? 'Ranking de Producción por Producto' : 'Productos Más Rentables'}
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {isOperario 
                ? 'Volumen fabricado y estado operativo en el período'
                : 'Ranking de márgenes y volumen fabricado en el período'}
            </p>
          </div>
        </div>
        <button
          onClick={onShowAll}
          className="flex items-center gap-1.5 text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300 transition-colors cursor-pointer"
        >
          <span>Ver catálogo ({tableData?.length || 0})</span>
          <Maximize2Icon className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Table Card */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
        {loading ? (
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50/80 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800">
                {['SKU', 'Producto', isOperario ? 'Calidad' : 'Margen', 'Unidades Fabricadas', 'Rendimiento', isOperario ? 'Estado' : 'Acción IA'].map(h => (
                  <th key={h} className="text-left py-3.5 px-6 font-bold text-slate-500 dark:text-slate-400 text-xs uppercase tracking-wider">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: 5 }).map((_, i) => <SkeletonTableRow key={i} cols={6} />)}
            </tbody>
          </table>
        ) : displayed.length === 0 ? (
          <div className="p-8">
            <EmptyResults query={searchQuery || undefined} />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50/80 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800">
                  <th className="text-left py-3.5 px-6 font-bold text-slate-500 dark:text-slate-400 text-[11px] uppercase tracking-wider">SKU</th>
                  <th className="text-left py-3.5 px-6 font-bold text-slate-500 dark:text-slate-400 text-[11px] uppercase tracking-wider">Producto</th>
                  <th className="text-center py-3.5 px-6 font-bold text-slate-500 dark:text-slate-400 text-[11px] uppercase tracking-wider">{isOperario ? 'Calidad' : 'Margen'}</th>
                  <th className="text-center py-3.5 px-6 font-bold text-slate-500 dark:text-slate-400 text-[11px] uppercase tracking-wider hide-mobile">Unidades Fabricadas</th>
                  <th className="text-center py-3.5 px-6 font-bold text-slate-500 dark:text-slate-400 text-[11px] uppercase tracking-wider hide-mobile">Rendimiento Relativo</th>
                  <th className="text-center py-3.5 px-6 font-bold text-slate-500 dark:text-slate-400 text-[11px] uppercase tracking-wider no-print">{isOperario ? 'Estado' : 'Acción IA'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {displayed.map((row, i) => {
                  const marginVal = parseFloat(row.margin?.replace('%', '') || '0');
                  return (
                    <motion.tr
                      key={i}
                      initial={{ opacity: 0, x: -6 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ duration: 0.2, delay: i * 0.03 }}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors group"
                    >
                      <td className="py-3.5 px-6">
                        <span className="font-mono text-xs font-bold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-md border border-slate-200/60 dark:border-slate-700/60">
                          {row.sku}
                        </span>
                      </td>
                      <td className="py-3.5 px-6 font-bold text-slate-900 dark:text-white">
                        {row.name}
                      </td>
                      <td className="py-3.5 px-6 text-center">
                        {isOperario ? (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400 ring-1 ring-emerald-500/20">
                            ✓ Conforme
                          </span>
                        ) : (
                          <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold ${
                            marginVal >= 40
                              ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400 ring-1 ring-emerald-500/20'
                              : 'bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400 ring-1 ring-blue-500/20'
                          }`}>
                            {row.margin}
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-6 text-center font-bold text-slate-800 dark:text-slate-200 tabular-nums hide-mobile">
                        {formatNumber(row.units)} u.
                      </td>
                      <td className="py-3.5 px-6 text-center hide-mobile">
                        <div className="w-full bg-slate-100 dark:bg-slate-800 rounded-full h-2 max-w-[100px] mx-auto overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${
                              marginVal >= 40 ? 'bg-gradient-to-r from-emerald-500 to-teal-400' : 'bg-gradient-to-r from-blue-500 to-indigo-500'
                            }`}
                            style={{ width: `${Math.min(marginVal * 1.5, 100)}%` }}
                          />
                        </div>
                      </td>
                      <td className="py-3.5 px-6 text-center no-print">
                        {isOperario ? (
                          <span className="text-xs font-semibold text-slate-400 dark:text-slate-500">
                            En Producción
                          </span>
                        ) : (
                          <button
                            onClick={() => onRequestAI(row.name)}
                            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-violet-50 text-violet-700 hover:bg-violet-100 dark:bg-violet-950/50 dark:text-violet-300 dark:hover:bg-violet-900/50 border border-violet-200/60 dark:border-violet-800/40 text-xs font-bold transition-all shadow-sm hover:shadow"
                            title="Analizar con BizLens AI"
                          >
                            <SparklesIcon className="w-3.5 h-3.5 text-violet-500" />
                            <span>Analizar</span>
                          </button>
                        )}
                      </td>
                    </motion.tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Search result panel */}
      {searchMatch && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="mt-4 bg-gradient-to-br from-indigo-50/80 via-white to-purple-50/80 dark:from-slate-900 dark:via-slate-900 dark:to-slate-800 rounded-2xl border border-indigo-200/80 dark:border-slate-700 p-6 shadow-sm"
          id="product-search-results"
        >
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
              <SearchIcon className="w-4 h-4 text-indigo-500" />
              Resultado de Búsqueda: <span className="text-indigo-600 dark:text-indigo-400">{searchMatch.name}</span>
            </h3>
            <span className="text-xs font-bold bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 px-2.5 py-0.5 rounded-full">
              {searchMatch.sku}
            </span>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="bg-white dark:bg-slate-800 p-3.5 rounded-xl border border-slate-200/60 dark:border-slate-700">
              <p className="text-[10px] text-slate-400 uppercase font-bold">Código SKU</p>
              <p className="font-mono font-bold text-slate-900 dark:text-white mt-0.5">{searchMatch.sku}</p>
            </div>
            <div className="bg-white dark:bg-slate-800 p-3.5 rounded-xl border border-slate-200/60 dark:border-slate-700">
              <p className="text-[10px] text-slate-400 uppercase font-bold">Margen Calculado</p>
              <p className="font-black text-lg text-emerald-600 dark:text-emerald-400 mt-0.5">{searchMatch.margin}</p>
            </div>
            <div className="bg-white dark:bg-slate-800 p-3.5 rounded-xl border border-slate-200/60 dark:border-slate-700">
              <p className="text-[10px] text-slate-400 uppercase font-bold">Unidades Producidas</p>
              <p className="font-black text-lg text-slate-900 dark:text-white mt-0.5">{formatNumber(searchMatch.units)} u.</p>
            </div>
            <div className="bg-white dark:bg-slate-800 p-3.5 rounded-xl border border-slate-200/60 dark:border-slate-700">
              <p className="text-[10px] text-slate-400 uppercase font-bold">Período Activo</p>
              <p className="font-bold text-sm text-slate-700 dark:text-slate-300 mt-1">{MESES[mes-1]} {anio}</p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between mt-4 gap-3">
            <p className="text-xs text-slate-500 dark:text-slate-400 italic">
              * Datos calculados a partir de los partes de fabricación y costos contables del período.
            </p>
            <button
              onClick={() => onRequestAI(searchMatch.name)}
              className="flex items-center gap-2 bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white px-4 py-2 rounded-xl text-xs font-bold shadow-md shadow-indigo-500/20 transition-all hover:shadow-lg hover:-translate-y-0.5"
            >
              <SparklesIcon className="w-3.5 h-3.5" />
              <span>Diagnóstico con IA</span>
            </button>
          </div>
        </motion.div>
      )}
    </motion.div>
  );
};
