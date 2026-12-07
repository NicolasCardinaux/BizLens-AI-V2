import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { CalendarIcon, ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';

interface MonthYearPickerProps {
  dateStr: string; // Formato YYYY-MM-DD o vacío
  onChange: (dateStr: string) => void;
  placeholder?: string;
  className?: string;
}

const MONTHS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

export function MonthYearPicker({ dateStr, onChange, placeholder = 'Seleccionar...', className = '' }: MonthYearPickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [viewYear, setViewYear] = useState(new Date().getFullYear());
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setIsOpen(false);
    }
    if (isOpen) {
      document.addEventListener('mousedown', handleClick);
    }
    return () => document.removeEventListener('mousedown', handleClick);
  }, [isOpen]);

  useEffect(() => {
    if (dateStr) {
      const parts = dateStr.split('-');
      if (parts.length >= 2) {
        setViewYear(parseInt(parts[0]));
      }
    }
  }, [dateStr]);

  const handleMonthClick = (monthIdx: number) => {
    const mm = String(monthIdx + 1).padStart(2, '0');
    // Si queremos el primer día del mes
    onChange(`${viewYear}-${mm}-01`);
    setIsOpen(false);
  };

  const getDisplayValue = () => {
    if (!dateStr) return placeholder;
    const parts = dateStr.split('-');
    if (parts.length >= 2) {
      const y = parts[0];
      const m = parseInt(parts[1]) - 1;
      return `${MONTHS[m]} ${y}`;
    }
    return dateStr;
  };

  return (
    <div className={`relative ${className}`} ref={ref}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="w-full h-full flex items-center justify-between gap-2 px-3 py-2 border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120] rounded-xl text-sm text-textMain hover:border-primary transition-colors focus:outline-none focus:ring-1 focus:ring-primary"
      >
        <span className={!dateStr ? 'text-slate-400' : ''}>{getDisplayValue()}</span>
        <CalendarIcon className="w-4 h-4 text-slate-400 shrink-0" />
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: 10, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.95 }}
            transition={{ duration: 0.15 }}
            className="absolute z-50 top-full left-0 mt-2 w-[260px] bg-white dark:bg-[#0B1120] rounded-2xl shadow-xl border border-slate-100 dark:border-slate-800 overflow-hidden"
          >
            <div className="flex items-center justify-between p-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-[#0f172a]">
              <button onClick={() => setViewYear(y => y - 1)} className="p-1.5 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors">
                <ChevronLeftIcon className="w-4 h-4 text-textMain" />
              </button>
              <span className="font-bold text-textMain text-sm">{viewYear}</span>
              <button onClick={() => setViewYear(y => y + 1)} className="p-1.5 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors">
                <ChevronRightIcon className="w-4 h-4 text-textMain" />
              </button>
            </div>
            <div className="p-3 grid grid-cols-3 gap-2">
              {MONTHS.map((m, idx) => {
                const isSelected = dateStr && dateStr.startsWith(`${viewYear}-${String(idx + 1).padStart(2, '0')}`);
                return (
                  <button
                    key={m}
                    onClick={() => handleMonthClick(idx)}
                    className={`py-2 rounded-xl text-xs font-semibold transition-all ${
                      isSelected 
                        ? 'bg-primary text-white shadow-md shadow-primary/20' 
                        : 'text-textMain hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {m}
                  </button>
                );
              })}
            </div>
            {dateStr && (
              <div className="p-2 border-t border-slate-100 dark:border-slate-800">
                <button 
                  onClick={() => { onChange(''); setIsOpen(false); }}
                  className="w-full py-1.5 text-xs font-semibold text-textMuted hover:text-primary transition-colors"
                >
                  Limpiar Filtro
                </button>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
