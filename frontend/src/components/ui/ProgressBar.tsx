import React from 'react';

export type ProgressBarVariant = 'default' | 'success' | 'warning' | 'danger' | 'info';

export interface ProgressBarProps {
  /** 0–100 */
  value: number;
  variant?: ProgressBarVariant;
  height?: number;
  showLabel?: boolean;
  label?: string;
  className?: string;
  /** Delay before animation starts (ms) */
  animationDelay?: number;
}

const variantColors: Record<ProgressBarVariant, string> = {
  default: 'var(--color-primary)',
  success: '#10B981',
  warning: '#F59E0B',
  danger:  '#EF4444',
  info:    '#0EA5E9',
};

export const ProgressBar: React.FC<ProgressBarProps> = ({
  value,
  variant = 'default',
  height = 6,
  showLabel = false,
  label,
  className = '',
  animationDelay = 0,
}) => {
  const clamped = Math.min(100, Math.max(0, value));
  const color   = variantColors[variant];

  return (
    <div className={`w-full ${className}`}>
      {(showLabel || label) && (
        <div className="flex items-center justify-between mb-1.5">
          {label && (
            <span className="text-xs font-medium text-[var(--color-text-muted)]">{label}</span>
          )}
          {showLabel && (
            <span className="text-xs font-bold tabular-nums" style={{ color }}>
              {clamped.toFixed(0)}%
            </span>
          )}
        </div>
      )}
      <div
        className="progress-track w-full"
        style={{ height }}
        role="progressbar"
        aria-valuenow={clamped}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className="progress-fill"
          style={{
            width: `${clamped}%`,
            background: color,
            animationDelay: `${animationDelay}ms`,
            /* Override animation to use explicit width instead of CSS var */
            animation: `none`,
            transition: `width 1s cubic-bezier(0.4, 0, 0.2, 1) ${animationDelay}ms`,
          }}
        />
      </div>
    </div>
  );
};

ProgressBar.displayName = 'ProgressBar';

/* ── Animated version that triggers on mount ── */
export const AnimatedProgressBar: React.FC<ProgressBarProps> = (props) => {
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => {
    const id = setTimeout(() => setMounted(true), 50);
    return () => clearTimeout(id);
  }, []);

  return <ProgressBar {...props} value={mounted ? props.value : 0} />;
};

AnimatedProgressBar.displayName = 'AnimatedProgressBar';
