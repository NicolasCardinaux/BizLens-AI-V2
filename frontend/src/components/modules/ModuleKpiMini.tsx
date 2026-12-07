import React, { useState } from 'react';
import {
  LayersIcon, UsersIcon, HeartPulseIcon, TargetIcon, TruckIcon,
  WrenchIcon, PackageIcon, ShieldCheckIcon, DollarSignIcon,
  FactoryIcon, ZapIcon, ChevronDownIcon, ExternalLinkIcon, CheckCircle2Icon
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { DOMAIN_COLORS } from '../../types/modules';

interface ComputedKpi {
  nombre: string;
  valor: number;
  unidad?: string;
  origen: string;
}

interface ModuleKpiMiniProps {
  mod: {
    origen: string;
    nombre: string;
    registros: number;
    dominio?: string;
    config_ui?: { dominio?: string; icono?: string };
    icono?: string;
    conclusion_ai?: string;
    updated_at?: string | null;
  };
  realKpis: ComputedKpi[];
  onClick: () => void;
}

function _titleCase(s: string): string {
  return s.split(/[\s_-]+/).map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}

function _capitalizeUnit(u: string): string {
  const map: Record<string, string> = {
    'ud': 'Ud.', 'uds': 'Ud.', 'unidad': 'Unidad', 'unidades': 'Unidades',
    'dias': 'Días', 'días': 'Días', 'hs': 'Hs.', 'horas': 'Hs.',
    '%': '%', 'pct': '%', 'ars': 'ARS', '$': '$',
  };
  return map[u.toLowerCase()] ?? (u.charAt(0).toUpperCase() + u.slice(1));
}

function getModuleIcon(origen: string): React.ElementType {
  const n = origen.toLowerCase();
  if (n.includes('asistencia') || n.includes('personal')) return UsersIcon;
  if (n.includes('rrhh') || n.includes('recursos')) return HeartPulseIcon;
  if (n.includes('venta') || n.includes('comercial')) return TargetIcon;
  if (n.includes('logistic') || n.includes('distribuc')) return TruckIcon;
  if (n.includes('mant')) return WrenchIcon;
  if (n.includes('inventario') || n.includes('stock')) return PackageIcon;
  if (n.includes('calidad')) return ShieldCheckIcon;
  if (n.includes('contab') || n.includes('finanz')) return DollarSignIcon;
  if (n.includes('produc') || n.includes('operac')) return FactoryIcon;
  if (n.includes('energ')) return ZapIcon;
  return LayersIcon;
}

function ModuleKpiMiniComponent({ mod, realKpis, onClick }: ModuleKpiMiniProps) {
  const [collapsed, setCollapsed] = useState(false);
  const dominio  = mod.dominio || mod.config_ui?.dominio || 'otro';
  const domColor = DOMAIN_COLORS[dominio] || '#6366f1';
  const Icon     = getModuleIcon(mod.origen);
  const displayKpis = realKpis.slice(0, 3);
  const dateStr = mod.updated_at
    ? new Date(mod.updated_at).toLocaleDateString('es-AR', { day: '2-digit', month: 'short', year: 'numeric' })
    : null;

  return (
    <div
      className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm hover:shadow-md transition-all duration-200 h-fit self-start w-full group"
      style={{ borderTop: `3px solid ${domColor}` }}
    >
      {/* Header — Click to expand / collapse */}
      <div 
        onClick={() => setCollapsed(c => !c)}
        className="flex items-center justify-between px-4 py-3 cursor-pointer select-none transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40 border-b border-slate-100 dark:border-slate-800/80"
      >
        <div className="flex items-center gap-3 flex-1 min-w-0">
          <div
            className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 transition-transform group-hover:scale-105"
            style={{ background: `${domColor}18`, border: `1.5px solid ${domColor}35` }}
          >
            <Icon style={{ color: domColor, width: 18, height: 18 }} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[9px] font-bold uppercase tracking-widest leading-none mb-1 text-slate-400" style={{ color: domColor }}>
              MÓDULO
            </p>
            <h4 className="text-sm font-black text-slate-900 dark:text-white leading-tight truncate">
              {_titleCase(mod.nombre || mod.origen)}
            </h4>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-[10px] bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 px-2 py-0.5 rounded-full font-bold border border-slate-200/60 dark:border-slate-700/60">
            {(mod.registros || 0).toLocaleString()} reg.
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setCollapsed(c => !c);
            }}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-transform hover:bg-slate-100 dark:hover:bg-slate-800"
            title={collapsed ? 'Expandir módulo' : 'Colapsar módulo'}
          >
            <ChevronDownIcon className={`w-4 h-4 transition-transform duration-200 ${collapsed ? '-rotate-90 text-indigo-500 font-bold' : ''}`} />
          </button>
        </div>
      </div>

      <AnimatePresence initial={false}>
        {!collapsed && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2, ease: 'easeInOut' }}
            className="overflow-hidden"
          >
            {/* KPIs */}
            <div className="px-4 py-3 bg-slate-50/40 dark:bg-slate-950/20">
              {displayKpis.length > 0 ? (
                <div className="grid grid-cols-3 gap-2">
                  {displayKpis.map((kpi, i) => (
                    <div key={i} className="bg-white dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/60 rounded-xl p-2.5 text-center shadow-xs">
                      <p
                        className="text-[9px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wide leading-tight mb-1"
                        style={{ minHeight: 22 }}
                      >
                        {_titleCase(kpi.nombre || '')}
                      </p>
                      <p className="text-sm font-black text-slate-900 dark:text-white tabular-nums leading-none">
                        {kpi.valor != null ? kpi.valor.toLocaleString('es-AR') : '—'}
                      </p>
                      {kpi.unidad && (
                        <p className="text-[8px] font-semibold text-slate-400 mt-1">{_capitalizeUnit(kpi.unidad)}</p>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="bg-white dark:bg-slate-800/60 rounded-xl p-3 flex items-center justify-between border border-slate-200/70 dark:border-slate-700/60">
                  <span className="text-xs text-slate-600 dark:text-slate-300 font-medium truncate">
                    {mod.conclusion_ai?.substring(0, 70) || 'Estructura validada y activa'}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 rounded-full ring-1 ring-emerald-500/20 shrink-0 ml-2">
                    <CheckCircle2Icon className="w-3 h-3" />
                    Listo
                  </span>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="px-4 py-2.5 flex items-center justify-between border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900">
              {dateStr ? (
                <p className="text-[11px] text-slate-400 dark:text-slate-400 flex items-center gap-1.5 font-medium">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 inline-block animate-pulse" />
                  Actualizado {dateStr}
                </p>
              ) : <span />}
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onClick();
                }}
                className="flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 bg-slate-50 dark:bg-slate-800/60 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 px-2.5 py-1 rounded-lg border border-slate-200/60 dark:border-slate-700/60 transition-all shadow-xs"
              >
                <span>Ver módulo</span>
                <ExternalLinkIcon className="w-3 h-3" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export const ModuleKpiMini = React.memo(ModuleKpiMiniComponent);

