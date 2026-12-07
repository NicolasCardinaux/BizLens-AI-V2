import React from 'react';
import { motion } from 'framer-motion';
import { AlertTriangleIcon, ShieldCheckIcon, ChevronRightIcon, ActivityIcon } from 'lucide-react';

const MESES = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];

interface DashboardHealthBannerProps {
  mes: number;
  anio: number;
  alertas: number;
  oee: number;
  oeeTipo?: string;
  oeeLabel?: string;
  margenPct: number;
  mermaPct: number;
  produccion?: number;
  isOperario?: boolean;
  onViewAlerts: () => void;
}

export const DashboardHealthBanner: React.FC<DashboardHealthBannerProps> = ({
  mes,
  anio,
  alertas,
  oee,
  oeeTipo,
  oeeLabel,
  margenPct,
  mermaPct,
  produccion = 0,
  isOperario = false,
  onViewAlerts,
}) => {
  const isHealthy = alertas === 0;

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay: 0.05 }}
      className={`rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border shadow-sm transition-all ${
        !isHealthy
          ? 'bg-gradient-to-r from-amber-50/90 via-orange-50/50 to-white dark:from-amber-950/40 dark:via-orange-950/20 dark:to-slate-900 border-amber-200 dark:border-amber-800/40 shadow-amber-500/5'
          : 'bg-gradient-to-r from-emerald-50/90 via-teal-50/50 to-white dark:from-emerald-950/40 dark:via-teal-950/20 dark:to-slate-900 border-emerald-200 dark:border-emerald-800/40 shadow-emerald-500/5'
      }`}
    >
      {/* Icon + Title + Metrics */}
      <div className="flex items-center gap-3.5 min-w-0">
        <div
          className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 shadow-sm ${
            !isHealthy
              ? 'bg-amber-500 text-white shadow-amber-500/20'
              : 'bg-emerald-500 text-white shadow-emerald-500/20'
          }`}
        >
          {!isHealthy
            ? <AlertTriangleIcon className="w-5 h-5 animate-pulse" />
            : <ShieldCheckIcon className="w-5 h-5" />
          }
        </div>

        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className={`font-black text-sm tracking-tight ${!isHealthy ? 'text-amber-900 dark:text-amber-300' : 'text-emerald-900 dark:text-emerald-300'}`}>
              {!isHealthy
                ? `${alertas} alerta${alertas > 1 ? 's' : ''} activa${alertas > 1 ? 's' : ''} requiere${alertas > 1 ? 'n' : ''} atención`
                : 'Salud Operativa Óptima — Todos los indicadores en rango'
              }
            </h3>
            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
              !isHealthy
                ? 'bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-300'
                : 'bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-300'
            }`}>
              {MESES[mes-1]} {anio}
            </span>
          </div>

          {/* Quick metric chips */}
          <div className="flex items-center gap-2 mt-1.5 flex-wrap text-xs">
            <span className="inline-flex items-center gap-1 font-semibold text-slate-700 dark:text-slate-300 bg-white/80 dark:bg-slate-800/80 border border-slate-200/60 dark:border-slate-700/60 px-2 py-0.5 rounded-md">
              <span className="text-slate-400 font-normal">{oeeTipo === 'completo' ? 'OEE' : 'Calidad'}:</span>
              <strong className="text-slate-900 dark:text-white font-bold">{oee}%</strong>
            </span>
            {isOperario ? (
              <span className="inline-flex items-center gap-1 font-semibold text-slate-700 dark:text-slate-300 bg-white/80 dark:bg-slate-800/80 border border-slate-200/60 dark:border-slate-700/60 px-2 py-0.5 rounded-md">
                <span className="text-slate-400 font-normal">Producción:</span>
                <strong className="text-indigo-600 dark:text-indigo-400 font-bold">{produccion.toLocaleString('es-AR')} u.</strong>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 font-semibold text-slate-700 dark:text-slate-300 bg-white/80 dark:bg-slate-800/80 border border-slate-200/60 dark:border-slate-700/60 px-2 py-0.5 rounded-md">
                <span className="text-slate-400 font-normal">Margen:</span>
                <strong className="text-emerald-600 dark:text-emerald-400 font-bold">{margenPct.toFixed(1)}%</strong>
              </span>
            )}
            <span className="inline-flex items-center gap-1 font-semibold text-slate-700 dark:text-slate-300 bg-white/80 dark:bg-slate-800/80 border border-slate-200/60 dark:border-slate-700/60 px-2 py-0.5 rounded-md">
              <span className="text-slate-400 font-normal">Mermas:</span>
              <strong className={`${mermaPct > 5 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-900 dark:text-white'} font-bold`}>
                {mermaPct.toFixed(1)}%
              </strong>
            </span>
          </div>
        </div>
      </div>

      {/* CTA Button */}
      <button
        onClick={onViewAlerts}
        className={`text-xs font-bold px-3.5 py-2 rounded-xl transition-all no-print shrink-0 flex items-center gap-1.5 shadow-sm hover:shadow ${
          !isHealthy
            ? 'bg-amber-600 hover:bg-amber-700 text-white shadow-amber-600/20'
            : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald-600/20'
        }`}
      >
        <span>{isOperario ? 'Ver Operaciones' : 'Ver Alertas'}</span>
        <ChevronRightIcon className="w-3.5 h-3.5" />
      </button>
    </motion.div>
  );
};
