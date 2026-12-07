import React from 'react';
import { motion } from 'framer-motion';

interface CustomCheckboxProps {
  checked: boolean;
  onChange: () => void;
  className?: string;
}

export function CustomCheckbox({ checked, onChange, className = '' }: CustomCheckboxProps) {
  return (
    <div 
      className={`relative w-[18px] h-[18px] flex items-center justify-center cursor-pointer ${className}`}
      onClick={(e) => {
        e.stopPropagation();
        onChange();
      }}
    >
      <motion.div
        initial={false}
        animate={{
          backgroundColor: checked ? '#6366f1' : 'transparent',
          borderColor: checked ? '#6366f1' : '#cbd5e1', // slate-300
        }}
        className="absolute inset-0 rounded-[5px] border-2 transition-colors dark:border-slate-600"
      />
      
      <svg
        className="absolute z-10 w-3.5 h-3.5 text-white pointer-events-none"
        viewBox="0 0 16 16"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <motion.path
          d="M3.5 8.5L6.5 11.5L12.5 4"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={{ pathLength: 0, opacity: 0 }}
          animate={{ 
            pathLength: checked ? 1 : 0, 
            opacity: checked ? 1 : 0 
          }}
          transition={{ duration: 0.2, ease: "easeOut" }}
        />
      </svg>
    </div>
  );
}
