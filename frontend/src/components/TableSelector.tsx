import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  FactoryIcon, DollarSignIcon, UsersIcon, UserCheckIcon,
  TrendingUpIcon, PackageIcon, TruckIcon, SparklesIcon,
  ChevronDownIcon, ChevronRightIcon, LayersIcon,
} from 'lucide-react';

export const TABLE_CATEGORIES = [
  { id: 'fact_produccion',    label: 'Productivo / Planta',      icon: FactoryIcon,    color: 'text-indigo-400' },
  { id: 'fact_finanzas',      label: 'Financiero / Contable',    icon: DollarSignIcon, color: 'text-emerald-500' },
  { id: 'staging_rrhh',       label: 'Recursos Humanos',         icon: UsersIcon,      color: 'text-blue-400' },
  { id: 'staging_asistencia', label: 'Asistencia / Personal',    icon: UserCheckIcon,  color: 'text-teal-400' },
  { id: 'staging_ventas',     label: 'Ventas y Marketing',       icon: TrendingUpIcon, color: 'text-orange-500' },
  { id: 'staging_inventario', label: 'Inventario / Stock',       icon: PackageIcon,    color: 'text-amber-500' },
  { id: 'staging_logistica',  label: 'Logística / Distribución', icon: TruckIcon,      color: 'text-emerald-400' },
  { id: 'staging_otros',      label: 'Otro...',                  icon: SparklesIcon,   color: 'text-purple-400' },
];

// Categories always shown regardless of count
const ALWAYS_SHOW = new Set(['fact_produccion', 'fact_finanzas']);

export interface DynamicModuleOption {
  origen: string;
  nombre: string;
  registros: number;
}

interface TableSelectorProps {
  activeTable: string;
  onChange: (table: string) => void;
  getSummaryCount: (tableId: string) => number | string;
  dynamicModules?: DynamicModuleOption[];
}

export function TableSelector({ activeTable, onChange, getSummaryCount, dynamicModules = [] }: TableSelectorProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [modulesExpanded, setModulesExpanded] = useState(true);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setIsOpen(false);
    }
    if (isOpen) document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [isOpen]);

  // Determine selected label
  const staticCat = TABLE_CATEGORIES.find(c => c.id === activeTable);
  const dynamicMod = dynamicModules.find(m => `dyn_${m.origen}` === activeTable);
  const selectedLabel = staticCat?.label ?? dynamicMod?.nombre ?? 'Seleccionar fuente';
  const SelectedIcon = staticCat?.icon ?? LayersIcon;
  const selectedColor = staticCat?.color ?? 'text-indigo-400';

  // Only show static categories that have data OR are always-shown
  const visibleStatic = TABLE_CATEGORIES.filter(c =>
    ALWAYS_SHOW.has(c.id) || (getSummaryCount(c.id) as number) > 0
  );

  return (
    <div className="relative z-40" ref={ref}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center justify-between gap-4 px-5 py-3 bg-[#111827] border border-slate-800 rounded-2xl min-w-[280px] hover:border-primary/50 transition-colors focus:outline-none focus:ring-2 focus:ring-primary/20 shadow-lg"
      >
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-white/5 flex items-center justify-center">
            <SelectedIcon className={`w-4 h-4 ${selectedColor}`} />
          </div>
          <span className="font-semibold text-white text-sm">{selectedLabel}</span>
        </div>
        <ChevronDownIcon className={`w-4 h-4 text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: -10, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.95 }}
            transition={{ duration: 0.15 }}
            className="absolute top-full left-0 mt-2 w-full min-w-[280px] bg-[#111827] border border-slate-800 rounded-2xl shadow-2xl py-2 overflow-hidden z-50"
          >
            {/* Static categories (only those with data) */}
            {visibleStatic.map(category => {
              const Icon = category.icon;
              const isSelected = category.id === activeTable;
              const count = getSummaryCount(category.id);
              return (
                <button
                  key={category.id}
                  onClick={() => { onChange(category.id); setIsOpen(false); }}
                  className={`w-full flex items-center justify-between px-5 py-3 transition-colors ${isSelected ? 'bg-primary/10' : 'hover:bg-white/5'}`}
                >
                  <div className="flex items-center gap-3">
                    <Icon className={`w-4 h-4 ${isSelected ? 'text-primary' : category.color}`} />
                    <span className={`text-sm font-medium ${isSelected ? 'text-primary' : 'text-slate-300'}`}>
                      {category.label}
                    </span>
                  </div>
                  <span className="text-xs bg-black/30 text-slate-400 px-2.5 py-0.5 rounded-full border border-white/5 font-semibold">
                    {count}
                  </span>
                </button>
              );
            })}

            {/* Dynamic Modules section */}
            {dynamicModules.length > 0 && (
              <>
                <div className="border-t border-slate-800/60 mx-3 my-1" />
                {/* Section header */}
                <button
                  onClick={() => setModulesExpanded(prev => !prev)}
                  className="w-full flex items-center justify-between px-5 py-2 hover:bg-white/5 transition-colors"
                >
                  <div className="flex items-center gap-2">
                    <LayersIcon className="w-3.5 h-3.5 text-indigo-400" />
                    <span className="text-xs font-bold text-indigo-400 uppercase tracking-wider">
                      Módulos Empresariales
                    </span>
                  </div>
                  <ChevronRightIcon className={`w-3.5 h-3.5 text-slate-500 transition-transform ${modulesExpanded ? 'rotate-90' : ''}`} />
                </button>

                <AnimatePresence>
                  {modulesExpanded && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.15 }}
                      style={{ overflow: 'hidden' }}
                    >
                      {dynamicModules.map(mod => {
                        const dynId = `dyn_${mod.origen}`;
                        const isSelected = dynId === activeTable;
                        return (
                          <button
                            key={mod.origen}
                            onClick={() => { onChange(dynId); setIsOpen(false); }}
                            className={`w-full flex items-center justify-between pl-9 pr-5 py-2.5 transition-colors ${isSelected ? 'bg-indigo-500/10' : 'hover:bg-white/5'}`}
                          >
                            <div className="flex items-center gap-2.5">
                              <div className={`w-1.5 h-1.5 rounded-full ${isSelected ? 'bg-indigo-400' : 'bg-slate-600'}`} />
                              <span className={`text-sm font-medium ${isSelected ? 'text-indigo-300' : 'text-slate-400'}`}>
                                {mod.nombre}
                              </span>
                            </div>
                            <span className="text-xs bg-indigo-500/10 text-indigo-400 px-2 py-0.5 rounded-full font-semibold border border-indigo-500/20">
                              {mod.registros.toLocaleString()}
                            </span>
                          </button>
                        );
                      })}
                    </motion.div>
                  )}
                </AnimatePresence>
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
