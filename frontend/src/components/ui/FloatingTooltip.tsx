import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';

interface FloatingTooltipProps {
  children: React.ReactNode;
  title?: string;
  content: React.ReactNode;
  icon?: React.ReactNode;
  className?: string;
}

export const FloatingTooltip: React.FC<FloatingTooltipProps> = ({
  children,
  title,
  content,
  icon,
  className = '',
}) => {
  const [visible, setVisible] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number; placeBelow: boolean }>({
    top: 0,
    left: 0,
    placeBelow: false,
  });
  const triggerRef = useRef<HTMLDivElement>(null);

  const updatePosition = () => {
    if (triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect();
      const tooltipHeightEstimated = 100;
      // Si está muy cerca del techo de la pantalla (< 110px), mostrarlo abajo en vez de arriba
      const placeBelow = rect.top < tooltipHeightEstimated + 20;

      const top = placeBelow ? rect.bottom + 8 : rect.top - 8;
      const left = Math.max(160, Math.min(window.innerWidth - 170, rect.left + rect.width / 2));

      setCoords({ top, left, placeBelow });
    }
  };

  const handleMouseEnter = () => {
    updatePosition();
    setVisible(true);
  };

  const handleMouseLeave = () => {
    setVisible(false);
  };

  useEffect(() => {
    if (visible) {
      const handleScrollOrResize = () => setVisible(false);
      window.addEventListener('scroll', handleScrollOrResize, true);
      window.addEventListener('resize', handleScrollOrResize);
      return () => {
        window.removeEventListener('scroll', handleScrollOrResize, true);
        window.removeEventListener('resize', handleScrollOrResize);
      };
    }
  }, [visible]);

  return (
    <div
      ref={triggerRef}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      className={`inline-flex ${className}`}
    >
      {children}
      {visible &&
        createPortal(
          <div
            style={{
              position: 'fixed',
              top: coords.top,
              left: coords.left,
              transform: coords.placeBelow ? 'translate(-50%, 0)' : 'translate(-50%, -100%)',
              zIndex: 999999,
              pointerEvents: 'none',
            }}
            className="flex flex-col w-80 max-w-[90vw] p-3.5 bg-slate-900/95 dark:bg-slate-950 text-white text-xs rounded-2xl shadow-2xl border border-slate-700/90 backdrop-blur-md animate-in fade-in zoom-in-95 duration-100"
          >
            {title && (
              <div className="flex items-center gap-1.5 font-bold mb-1 text-slate-100">
                {icon}
                <span>{title}</span>
              </div>
            )}
            <div className="text-[11px] text-slate-300 leading-relaxed">
              {content}
            </div>
            {/* Arrow pointer */}
            <div
              style={{
                position: 'absolute',
                ...(coords.placeBelow
                  ? {
                      top: -6,
                      left: '50%',
                      transform: 'translateX(-50%)',
                      borderLeft: '6px solid transparent',
                      borderRight: '6px solid transparent',
                      borderBottom: '6px solid rgba(15, 23, 42, 0.95)',
                    }
                  : {
                      bottom: -6,
                      left: '50%',
                      transform: 'translateX(-50%)',
                      borderLeft: '6px solid transparent',
                      borderRight: '6px solid transparent',
                      borderTop: '6px solid rgba(15, 23, 42, 0.95)',
                    }),
                width: 0,
                height: 0,
              }}
            />
          </div>,
          document.body
        )}
    </div>
  );
};
