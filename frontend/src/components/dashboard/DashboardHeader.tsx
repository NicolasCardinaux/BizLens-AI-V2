import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  CalendarIcon,
  ChevronDownIcon,
  DownloadIcon,
  SparklesIcon,
  RefreshCwIcon,
  RadioIcon,
} from 'lucide-react';

const MESES = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];

interface DashboardHeaderProps {
  mes: number;
  anio: number;
  onMesChange: (mes: number) => void;
  onAnioChange: (anio: number) => void;
  onDownloadPDF: () => void;
  onGenerateAI: () => void;
  isGeneratingPDF: boolean;
  aiGenerating: boolean;
  diagnosticLine?: string | null;
  onViewAnalysis?: () => void;
  isOperario?: boolean;
}

export const DashboardHeader: React.FC<DashboardHeaderProps> = ({
  mes,
  anio,
  onMesChange,
  onAnioChange,
  onDownloadPDF,
  onGenerateAI,
  isGeneratingPDF,
  aiGenerating,
  diagnosticLine,
  onViewAnalysis,
  isOperario = false,
}) => {
  const [isDateMenuOpen, setIsDateMenuOpen] = React.useState(false);
  const dateMenuRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (dateMenuRef.current && !dateMenuRef.current.contains(e.target as Node)) {
        setIsDateMenuOpen(false);
      }
    };
    if (isDateMenuOpen) document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [isDateMenuOpen]);

  return (
    <motion.div
      initial={{ opacity: 0, y: -10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: [0.4, 0, 0.2, 1] }}
      className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2"
    >
      {/* Left: title + live sync badge + diagnostic */}
      <div>
        <div className="flex items-center gap-2.5 mb-1 flex-wrap">
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-900 dark:text-white">
            {isOperario ? 'Panel Operativo de Planta' : 'Resumen Operativo y Financiero'}
          </h1>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400 border border-emerald-200/60 dark:border-emerald-800/40">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            En Vivo
          </span>
        </div>
        <p className="text-sm text-slate-500 dark:text-slate-400 max-w-2xl">
          {isOperario 
            ? 'Monitoreo de producción, eficiencia OEE, control de mermas y calidad de planta en tiempo real.'
            : 'Monitoreo integral de KPIs, producción industrial, rentabilidad y flujo financiero en tiempo real.'}
        </p>

        {diagnosticLine && (
          <div className="flex items-center gap-2 mt-2 text-xs sm:text-sm bg-violet-50/80 dark:bg-violet-950/30 border border-violet-200/80 dark:border-violet-800/50 rounded-xl px-3 py-1.5 w-fit">
            <SparklesIcon className="w-4 h-4 text-violet-500 shrink-0 animate-pulse" />
            <span className="text-violet-900 dark:text-violet-300 font-medium line-clamp-1">{diagnosticLine}.</span>
            {onViewAnalysis && (
              <button
                onClick={onViewAnalysis}
                className="shrink-0 text-xs font-bold text-violet-600 dark:text-violet-400 hover:underline whitespace-nowrap ml-1"
              >
                Ver análisis →
              </button>
            )}
          </div>
        )}
      </div>

      {/* Right: date selector + actions */}
      <div className="flex items-center gap-2.5 flex-wrap" data-html2canvas-ignore="true">
        {/* Month / Year selector button */}
        <div className="relative" ref={dateMenuRef}>
          <button
            onClick={() => setIsDateMenuOpen(!isDateMenuOpen)}
            className="flex items-center gap-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-3.5 py-2 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 shadow-sm hover:bg-slate-50 dark:hover:bg-slate-800/80 hover:border-slate-300 dark:hover:border-slate-700 transition-all cursor-pointer"
          >
            <CalendarIcon className="w-3.5 h-3.5 text-indigo-500" />
            <span>{MESES[mes - 1]} {anio}</span>
            <ChevronDownIcon className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-200 ${isDateMenuOpen ? 'rotate-180' : ''}`} />
          </button>

          <AnimatePresence>
            {isDateMenuOpen && (
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: -6 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: -6 }}
                transition={{ duration: 0.15, ease: 'easeOut' }}
                className="absolute right-0 mt-2 w-72 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl z-50 p-3 space-y-3"
              >
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5 px-1">
                    Mes
                  </p>
                  <div className="grid grid-cols-3 gap-1">
                    {MESES.map((m, idx) => (
                      <button
                        key={m}
                        onClick={() => { onMesChange(idx + 1); setIsDateMenuOpen(false); }}
                        className={`text-xs py-1.5 px-2 rounded-lg transition-all text-center font-medium ${
                          mes === idx + 1
                            ? 'bg-indigo-600 text-white font-bold shadow-sm shadow-indigo-500/30'
                            : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {m.slice(0, 3)}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="border-t border-slate-100 dark:border-slate-800 pt-2">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5 px-1">
                    Año
                  </p>
                  <div className="grid grid-cols-5 gap-1 max-h-28 overflow-y-auto pr-1">
                    {Array.from({ length: 10 }, (_, i) => new Date().getFullYear() - 5 + i).map(y => (
                      <button
                        key={y}
                        onClick={() => { onAnioChange(y); setIsDateMenuOpen(false); }}
                        className={`text-xs py-1.5 rounded-lg transition-all font-semibold ${
                          anio === y
                            ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-500/30'
                            : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {y}
                      </button>
                    ))}
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* PDF button */}
        <button
          onClick={onDownloadPDF}
          disabled={isGeneratingPDF}
          title="Descargar reporte completo en PDF"
          className={`flex items-center gap-1.5 border px-3.5 py-2 rounded-xl transition-all text-xs font-bold shadow-sm ${
            isGeneratingPDF
              ? 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-400 cursor-not-allowed'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/80 hover:border-slate-300 dark:hover:border-slate-700'
          }`}
        >
          {isGeneratingPDF
            ? <RefreshCwIcon className="w-3.5 h-3.5 animate-spin" />
            : <DownloadIcon className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
          }
          <span>{isGeneratingPDF ? 'Generando...' : 'Exportar PDF'}</span>
        </button>

        {/* AI Report button (Managers only) */}
        {!isOperario && (
          <button
            onClick={onGenerateAI}
            disabled={aiGenerating}
            className="flex items-center gap-2 bg-gradient-to-r from-indigo-600 via-indigo-500 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white px-4 py-2 rounded-xl text-xs font-bold shadow-md shadow-indigo-500/20 transition-all hover:shadow-lg hover:shadow-indigo-500/30 hover:-translate-y-0.5 active:translate-y-0"
          >
            {aiGenerating
              ? <RefreshCwIcon className="w-3.5 h-3.5 animate-spin" />
              : <SparklesIcon className="w-3.5 h-3.5 animate-pulse" />
            }
            <span>Reporte con IA</span>
          </button>
        )}
      </div>
    </motion.div>
  );
};
