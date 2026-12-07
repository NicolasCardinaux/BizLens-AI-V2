import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronDownIcon, LayersIcon, Maximize2Icon, XIcon } from 'lucide-react';

interface JsonDropdownProps {
  data: Record<string, any>;
}

export function JsonDropdown({ data }: JsonDropdownProps) {
  const [expanded, setExpanded] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  
  const entries = Object.entries(data);
  const total = entries.length;
  
  if (total === 0) return <span className="text-slate-500 italic">Vacío</span>;
  
  // Mostrar solo los primeros 3
  const visibleEntries = entries.slice(0, 3);
  const hiddenCount = total - 3;

  return (
    <>
      <div className="flex flex-col max-w-sm">
        <button 
          onClick={() => setExpanded(!expanded)} 
          className="flex items-center justify-between gap-3 px-3 py-2 bg-slate-100 dark:bg-slate-800/60 hover:bg-slate-200 dark:hover:bg-slate-700/80 rounded-lg text-xs font-bold text-slate-700 dark:text-slate-300 transition-colors text-left border border-slate-200 dark:border-slate-700"
        >
          <div className="flex items-center gap-2">
            <LayersIcon className="w-3.5 h-3.5 text-primary" />
            <span>Ver {total} atributos extra</span>
          </div>
          <ChevronDownIcon className={`w-3.5 h-3.5 text-slate-400 transition-transform ${expanded ? 'rotate-180' : ''}`} />
        </button>
        
        <AnimatePresence>
          {expanded && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="overflow-hidden"
            >
              <div className="flex flex-col gap-3 p-3 mt-1.5 bg-slate-50 dark:bg-black/20 rounded-lg border border-slate-100 dark:border-slate-800 relative group">
                {visibleEntries.map(([k, v]) => (
                  <div key={k} className="flex flex-col">
                    <span className="text-[10px] font-bold text-primary uppercase tracking-wider mb-0.5">{k.replace(/_/g, ' ')}</span>
                    <span className="text-sm font-medium text-textMain break-words">{String(v)}</span>
                  </div>
                ))}
                
                {hiddenCount > 0 && (
                  <button 
                    onClick={() => setModalOpen(true)}
                    className="mt-1 flex items-center justify-center gap-2 w-full py-1.5 bg-primary/10 hover:bg-primary/20 text-primary rounded-md text-xs font-bold transition-colors"
                  >
                    <Maximize2Icon className="w-3 h-3" /> Ver {hiddenCount} más...
                  </button>
                )}
                
                {/* Botón flotante para expandir si no supera los 3 pero igual se quiere ver en pop-up */}
                {hiddenCount <= 0 && (
                  <button 
                    onClick={() => setModalOpen(true)}
                    className="absolute top-2 right-2 p-1.5 bg-slate-200 dark:bg-slate-700 rounded-md opacity-0 group-hover:opacity-100 transition-opacity hover:bg-primary hover:text-white"
                    title="Ampliar"
                  >
                    <Maximize2Icon className="w-3 h-3" />
                  </button>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Modal Popup para todos los atributos */}
      <AnimatePresence>
        {modalOpen && (
          <div className="fixed inset-0 z-[200] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-slate-900/60 dark:bg-black/60 backdrop-blur-sm"
              onClick={() => setModalOpen(false)}
            />
            <motion.div
              initial={{ scale: 0.95, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.95, opacity: 0, y: 20 }}
              className="relative w-full max-w-lg bg-white dark:bg-surface rounded-2xl shadow-2xl overflow-hidden border border-slate-200 dark:border-slate-800 flex flex-col max-h-[80vh]"
            >
              <div className="flex items-center justify-between p-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-[#0f172a]">
                <h3 className="text-base font-bold text-textMain flex items-center gap-2">
                  <LayersIcon className="w-4 h-4 text-primary" /> Todos los atributos ({total})
                </h3>
                <button onClick={() => setModalOpen(false)} className="p-1.5 bg-slate-200/50 dark:bg-slate-800 rounded-md text-slate-500 hover:text-textMain transition-colors">
                  <XIcon className="w-4 h-4" />
                </button>
              </div>
              <div className="p-6 overflow-y-auto custom-scrollbar flex-1">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                  {entries.map(([k, v]) => (
                    <div key={k} className="flex flex-col bg-slate-50 dark:bg-slate-900/50 p-3 rounded-xl border border-slate-100 dark:border-slate-800/60">
                      <span className="text-[10px] font-bold text-primary uppercase tracking-wider mb-1">{k.replace(/_/g, ' ')}</span>
                      <span className="text-sm font-medium text-textMain break-words">{String(v)}</span>
                    </div>
                  ))}
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
