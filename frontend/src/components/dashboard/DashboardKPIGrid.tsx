import React from 'react';
import { motion } from 'framer-motion';
import {
  DollarSignIcon,
  TrendingDownIcon,
  WalletIcon,
  PercentIcon,
  GaugeIcon,
  FactoryIcon,
  BarChart3Icon,
  ArrowUpRightIcon,
  ArrowDownRightIcon,
  ChevronRightIcon,
} from 'lucide-react';
import { AnimatedProgressBar } from '../ui/ProgressBar';
import { SkeletonKPICard } from '../ui/Skeleton';

const MESES = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];

interface DashboardKPIGridProps {
  mes: number;
  anio: number;
  ingresos: number;
  costos: number;
  ganancia: number;
  margenPct: number;
  oee: number;
  oeeTipo?: string;
  oeeLabel?: string;
  oeeSub?: string;
  produccion: number;
  mermas: number;
  mermaPct: number;
  loading: boolean;
  isOperario?: boolean;
  onCardClick: (modal: string) => void;
  formatCurrency: (n: number) => string;
  formatNumber: (n: number) => string;
}

const cardVariants = {
  hidden: { opacity: 0, y: 12 },
  visible: (i: number) => ({
    opacity: 1,
    y: 0,
    transition: { duration: 0.3, delay: i * 0.05, ease: [0.4, 0, 0.2, 1] },
  }),
};

export const DashboardKPIGrid: React.FC<DashboardKPIGridProps> = ({
  mes,
  anio,
  ingresos,
  costos,
  ganancia,
  margenPct,
  oee,
  oeeTipo,
  oeeLabel,
  oeeSub,
  produccion,
  mermas,
  mermaPct,
  loading,
  isOperario = false,
  onCardClick,
  formatCurrency,
  formatNumber,
}) => {
  if (loading) {
    return (
      <div>
        <div className="flex items-center gap-2 mb-4">
          <BarChart3Icon className="w-5 h-5 text-indigo-500" />
          <h2 className="text-lg font-black text-slate-900 dark:text-white">Indicadores Clave</h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => <SkeletonKPICard key={i} />)}
        </div>
      </div>
    );
  }

  const cards = isOperario ? [
    {
      id: 'oee',
      accentColor: oee >= 85 ? '#10b981' : oee >= 70 ? '#3b82f6' : '#ef4444',
      icon: <GaugeIcon className="w-4 h-4" />,
      iconBg: oee >= 85 ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400' : oee >= 70 ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400' : 'bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400',
      label: oeeLabel || (oeeTipo === 'completo' ? 'Eficiencia OEE' : 'Tasa de Calidad'),
      value: `${oee}%`,
      sub: oeeSub || (oeeTipo === 'completo' ? 'D × R × C (General)' : 'Componente Calidad (Piezas Conformes)'),
      progress: oee,
      progressVariant: (oee >= 85 ? 'success' : oee >= 70 ? 'info' : 'danger') as 'success' | 'info' | 'danger',
    },
    {
      id: 'produccion',
      accentColor: '#10b981',
      icon: <FactoryIcon className="w-4 h-4" />,
      iconBg: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400',
      label: 'Piezas Conformes (OK)',
      value: `${formatNumber(produccion)} u.`,
      sub: 'Unidades terminadas sin defectos',
      trend: { label: 'Producción Conforme', positive: true },
    },
    {
      id: 'mermas',
      accentColor: mermaPct > 5 ? '#ef4444' : '#f59e0b',
      icon: <TrendingDownIcon className="w-4 h-4" />,
      iconBg: 'bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400',
      label: 'Mermas y Scrap',
      value: `${formatNumber(mermas)} u.`,
      sub: `Tasa de descarte: ${mermaPct.toFixed(1)}% del total`,
      trend: { label: 'Scrap Operativo', positive: mermaPct <= 5 },
    },
    {
      id: 'calidad',
      accentColor: '#6366f1',
      icon: <PercentIcon className="w-4 h-4" />,
      iconBg: 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400',
      label: 'Conformidad de Calidad',
      value: `${(100 - mermaPct).toFixed(1)}%`,
      sub: 'Porcentaje de piezas aptas para despacho',
      progress: Math.max(0, 100 - mermaPct),
      progressVariant: 'success' as const,
    },
    {
      id: 'volumen',
      accentColor: '#0ea5e9',
      icon: <BarChart3Icon className="w-4 h-4" />,
      iconBg: 'bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400',
      label: 'Total Materia Procesada',
      value: `${formatNumber(produccion + mermas)} u.`,
      sub: 'Piezas OK + Scrap procesado en planta',
      trend: { label: 'Volumen Total', positive: true },
    },
    {
      id: 'estado',
      accentColor: '#14b8a6',
      icon: <FactoryIcon className="w-4 h-4" />,
      iconBg: 'bg-teal-50 dark:bg-teal-950/60 text-teal-600 dark:text-teal-400',
      label: 'Disponibilidad de Líneas',
      value: 'Normal / Activo',
      sub: 'Planta operativa sin bloqueos críticos',
      trend: { label: 'Operativo', positive: true },
    },
  ] : [
    {
      id: 'ingresos',
      accentColor: '#10b981',
      icon: <DollarSignIcon className="w-4 h-4" />,
      iconBg: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400',
      label: 'Ingresos Totales',
      value: formatCurrency(ingresos),
      sub: 'Facturación del período',
      trend: { label: 'Facturación', positive: true },
    },
    {
      id: 'costos',
      accentColor: '#ef4444',
      icon: <TrendingDownIcon className="w-4 h-4" />,
      iconBg: 'bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400',
      label: 'Costos Operativos',
      value: formatCurrency(costos),
      sub: 'Materiales, nómina y operación',
      trend: { label: 'Costos Totales', positive: false },
    },
    {
      id: 'ganancia',
      accentColor: ganancia >= 0 ? '#6366f1' : '#ef4444',
      icon: <WalletIcon className="w-4 h-4" />,
      iconBg: ganancia >= 0 ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400' : 'bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400',
      label: 'Ganancia Bruta',
      value: formatCurrency(ganancia),
      sub: 'Ingresos Netos − Costos',
      trend: { label: ganancia >= 0 ? 'Superávit Operativo' : 'Déficit Operativo', positive: ganancia >= 0 },
    },
    {
      id: 'margen',
      accentColor: margenPct >= 20 ? '#10b981' : '#3b82f6',
      icon: <PercentIcon className="w-4 h-4" />,
      iconBg: margenPct >= 20 ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400' : 'bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400',
      label: 'Margen de Rentabilidad',
      value: `${margenPct.toFixed(1)}%`,
      sub: margenPct >= 20 ? 'Dentro del objetivo corporativo (≥ 20%)' : 'Por debajo del objetivo proyectado',
      trend: { label: margenPct >= 20 ? 'Óptimo' : 'Atención', positive: margenPct >= 20 },
    },
    {
      id: 'oee',
      accentColor: oee >= 85 ? '#10b981' : oee >= 70 ? '#3b82f6' : '#ef4444',
      icon: <GaugeIcon className="w-4 h-4" />,
      iconBg: oee >= 85 ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400' : oee >= 70 ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400' : 'bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400',
      label: oeeLabel || (oeeTipo === 'completo' ? 'Eficiencia OEE' : 'Tasa de Calidad'),
      value: `${oee}%`,
      sub: oeeSub || (oeeTipo === 'completo' ? 'D × R × C (General)' : 'Componente Calidad (Piezas Conformes)'),
      progress: oee,
      progressVariant: (oee >= 85 ? 'success' : oee >= 70 ? 'info' : 'danger') as 'success' | 'info' | 'danger',
    },
    {
      id: 'produccion',
      accentColor: '#0ea5e9',
      icon: <FactoryIcon className="w-4 h-4" />,
      iconBg: 'bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400',
      label: 'Producción Total',
      value: `${formatNumber(produccion)} u.`,
      sub: null,
      detail: `OK: ${formatNumber(produccion)} u. | Merma: ${formatNumber(mermas)} u. (${mermaPct.toFixed(1)}%)`,
    },
  ];

  return (
    <div>
      <div className="flex items-center gap-2 mb-4">
        <div className="w-6 h-6 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
          <BarChart3Icon className="w-3.5 h-3.5" />
        </div>
        <h2 className="text-lg font-black tracking-tight text-slate-900 dark:text-white">Indicadores Clave</h2>
        <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 ml-auto bg-slate-100 dark:bg-slate-800/80 px-2.5 py-0.5 rounded-full">
          {MESES[mes - 1]} {anio}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {cards.map((card, i) => (
          <motion.div
            key={card.id}
            custom={i}
            initial="hidden"
            animate="visible"
            variants={cardVariants}
            className="group relative bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl p-5 cursor-pointer transition-all duration-200 hover:shadow-lg hover:border-slate-300 dark:hover:border-slate-700 flex flex-col justify-between overflow-hidden"
            style={{ borderTop: `3px solid ${card.accentColor}` }}
            onClick={() => onCardClick(card.id)}
          >
            <div>
              {/* Card top */}
              <div className="flex items-start justify-between gap-2 mb-3">
                <div className="flex items-center gap-2.5">
                  <div className={`w-8 h-8 rounded-xl flex items-center justify-center ${card.iconBg}`}>
                    {card.icon}
                  </div>
                  <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                    {card.label}
                  </p>
                </div>
                <div className="p-1 rounded-lg text-slate-300 dark:text-slate-600 group-hover:text-indigo-500 transition-colors">
                  <ChevronRightIcon className="w-3.5 h-3.5" />
                </div>
              </div>

              {/* Card main value */}
              <p className="text-3xl font-black text-slate-900 dark:text-white tabular-nums tracking-tight mb-2">
                {card.value}
              </p>

              {/* Progress bar if present */}
              {card.progress !== undefined && (
                <div className="my-2.5">
                  <AnimatedProgressBar
                    value={card.progress}
                    variant={card.progressVariant ?? 'default'}
                    height={6}
                    animationDelay={i * 80 + 150}
                  />
                </div>
              )}
            </div>

            {/* Bottom details */}
            <div className="border-t border-slate-100 dark:border-slate-800/80 pt-2.5 mt-auto">
              {card.sub && (
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-snug">
                  {card.sub}
                </p>
              )}

              {card.detail && (
                <div className="flex items-center gap-2 text-xs font-semibold">
                  {card.detail.split('|').map((part, pi) => (
                    <span
                      key={pi}
                      className={mermaPct > 5 && pi === 1 ? 'text-rose-600 dark:text-rose-400 font-bold' : 'text-slate-600 dark:text-slate-300'}
                    >
                      {part.trim()}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        ))}
      </div>
    </div>
  );
};
