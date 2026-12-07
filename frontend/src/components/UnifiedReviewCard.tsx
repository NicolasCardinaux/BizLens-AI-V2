import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { 
  CheckIcon, XIcon, FileSpreadsheetIcon, SparklesIcon, 
  SettingsIcon, CheckCircle2Icon, AlertCircleIcon, Edit2Icon
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

interface UnifiedReviewCardProps {
  fileId: number;
  filename: string;
  tipoDetectado: string;
  destinoPropuesto: string;
  registrosCount: number;
  previewRows: any[];
  kpisDetectados: string[];
  onApprove: (id: number, overrideTipo?: string) => Promise<void>;
  onReject: (id: number) => Promise<void>;
}

const TIPOS_DESTINO = [
  { value: 'operaciones', label: 'Operaciones (FactProduccion)' },
  { value: 'finanzas', label: 'Finanzas (FactFinanzas)' },
  { value: 'rrhh', label: 'RRHH (FactDinamica)' },
  { value: 'asistencia', label: 'Asistencia (FactDinamica)' },
  { value: 'ventas', label: 'Ventas (FactDinamica)' },
  { value: 'inventario', label: 'Inventario (FactDinamica)' },
  { value: 'dinamico', label: 'Módulo Dinámico Genérico' }
];

export function UnifiedReviewCard({
  fileId,
  filename,
  tipoDetectado,
  destinoPropuesto,
  registrosCount,
  previewRows,
  kpisDetectados,
  onApprove,
  onReject
}: UnifiedReviewCardProps) {
  const [isEditingTipo, setIsEditingTipo] = useState(false);
  const [selectedTipo, setSelectedTipo] = useState(tipoDetectado);
  const [loading, setLoading] = useState(false);

  const handleApprove = async () => {
    setLoading(true);
    await onApprove(fileId, selectedTipo !== tipoDetectado ? selectedTipo : undefined);
    setLoading(false);
  };

  const handleReject = async () => {
    setLoading(true);
    await onReject(fileId);
    setLoading(false);
  };

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden mb-6">
      {/* Header */}
      <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-800/30">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-100 dark:bg-indigo-500/20 flex items-center justify-center">
            <FileSpreadsheetIcon className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
          </div>
          <div>
            <h3 className="font-bold text-textMain text-sm">{filename}</h3>
            <p className="text-xs text-textMuted mt-0.5">{registrosCount} registros pendientes de revisión</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 px-3 py-1.5 bg-purple-100 dark:bg-purple-500/20 text-purple-700 dark:text-purple-400 rounded-lg text-xs font-bold border border-purple-200 dark:border-purple-500/30">
            <SparklesIcon className="w-3.5 h-3.5" />
            Análisis IA
          </div>
        </div>
      </div>

      <div className="p-6 grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Col: Info & Actions */}
        <div className="flex flex-col gap-5 lg:col-span-1">
          <div className="bg-slate-50 dark:bg-slate-800/50 rounded-xl p-4 border border-slate-100 dark:border-slate-700/50">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-bold text-textMuted uppercase tracking-wider">Destino Propuesto</span>
              <button 
                onClick={() => setIsEditingTipo(!isEditingTipo)}
                className="text-xs flex items-center gap-1 text-primary hover:text-primary-hover font-medium"
              >
                <Edit2Icon className="w-3 h-3" />
                Cambiar
              </button>
            </div>
            
            {!isEditingTipo ? (
              <div>
                <p className="font-bold text-textMain text-sm mb-1">{selectedTipo.toUpperCase()}</p>
                <p className="text-xs text-textMuted">{destinoPropuesto}</p>
              </div>
            ) : (
              <div className="mt-2">
                <select 
                  value={selectedTipo}
                  onChange={e => setSelectedTipo(e.target.value)}
                  className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-sm p-2 focus:ring-2 focus:ring-primary/50 outline-none mb-2"
                >
                  {TIPOS_DESTINO.map(t => (
                    <option key={t.value} value={t.value}>{t.label}</option>
                  ))}
                </select>
                <button 
                  onClick={() => setIsEditingTipo(false)}
                  className="w-full py-1.5 bg-primary/10 text-primary hover:bg-primary/20 rounded-lg text-xs font-bold transition-colors"
                >
                  Confirmar destino
                </button>
              </div>
            )}
          </div>

          <div>
            <span className="text-xs font-bold text-textMuted uppercase tracking-wider block mb-2">KPIs Detectados</span>
            <div className="flex flex-wrap gap-2">
              {kpisDetectados.map((kpi, i) => (
                <span key={i} className="px-2.5 py-1 bg-slate-100 dark:bg-slate-800 text-textMain text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700">
                  {kpi}
                </span>
              ))}
            </div>
          </div>

          <div className="mt-auto pt-4 border-t border-slate-100 dark:border-slate-800 flex gap-3">
            <button
              onClick={handleReject}
              disabled={loading}
              className="flex-1 flex items-center justify-center gap-2 py-2.5 border-2 border-red-500/20 hover:border-red-500 text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-500/10 rounded-xl font-bold text-sm transition-all disabled:opacity-50"
            >
              <XIcon className="w-4 h-4" /> Rechazar
            </button>
            <button
              onClick={handleApprove}
              disabled={loading}
              className="flex-[2] flex items-center justify-center gap-2 py-2.5 bg-emerald-500 hover:bg-emerald-600 text-white rounded-xl font-bold text-sm transition-all shadow-lg shadow-emerald-500/20 disabled:opacity-50"
            >
              <CheckIcon className="w-4 h-4" /> Aprobar e Ingestar
            </button>
          </div>
        </div>

        {/* Right Col: Preview */}
        <div className="lg:col-span-2 flex flex-col">
          <span className="text-xs font-bold text-textMuted uppercase tracking-wider block mb-3">
            Preview de Datos (Primeras 10 filas)
          </span>
          <div className="flex-1 border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden bg-white dark:bg-slate-900">
            <div className="overflow-x-auto max-h-[300px] custom-scrollbar">
              {previewRows.length === 0 ? (
                <div className="p-8 text-center text-textMuted text-sm">No hay preview disponible</div>
              ) : (
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/80 sticky top-0 shadow-sm z-10">
                    <tr>
                      {Object.keys(previewRows[0]).map(key => (
                        <th key={key} className="px-3 py-2 font-bold text-textMuted border-b border-r border-slate-200 dark:border-slate-700 last:border-r-0 whitespace-nowrap">
                          {key}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/50">
                    {previewRows.map((row, i) => (
                      <tr key={i} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                        {Object.values(row).map((val: any, j) => (
                          <td key={j} className="px-3 py-1.5 border-r border-slate-100 dark:border-slate-800 last:border-r-0 whitespace-nowrap text-textMain max-w-[150px] truncate" title={String(val)}>
                            {val}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
