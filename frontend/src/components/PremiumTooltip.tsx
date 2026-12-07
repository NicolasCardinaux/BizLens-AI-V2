import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';

interface PremiumTooltipProps {
  content: string;
  children: React.ReactNode;
  className?: string;
}

export function PremiumTooltip({ content, children, className = '' }: PremiumTooltipProps) {
  const [isHovered, setIsHovered] = useState(false);

  return (
    <div 
      className={`relative inline-block ${className}`}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      {children}
      
      <AnimatePresence>
        {isHovered && content && (
          <motion.div
            initial={{ opacity: 0, y: 5, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 5, scale: 0.95 }}
            transition={{ duration: 0.15 }}
            className="absolute z-50 bottom-full left-1/2 -translate-x-1/2 mb-2 pointer-events-none"
            style={{ width: 'max-content', maxWidth: '300px' }}
          >
            <div className="relative bg-slate-900/90 dark:bg-black/90 backdrop-blur-md text-white text-xs px-3 py-2 rounded-lg shadow-xl border border-white/10 text-center leading-relaxed">
              {content}
              {/* Arrow */}
              <div className="absolute top-full left-1/2 -translate-x-1/2 -mt-[1px] w-0 h-0 border-l-[6px] border-l-transparent border-r-[6px] border-r-transparent border-t-[6px] border-t-slate-900/90 dark:border-t-black/90" />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
