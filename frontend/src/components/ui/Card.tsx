import React from 'react';

export interface CardProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'title'> {
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  noPadding?: boolean;
}

export const Card = React.forwardRef<HTMLDivElement, CardProps>(
  ({ className = '', title, subtitle, actions, children, noPadding = false, ...props }, ref) => {
    return (
      <div
        ref={ref}
        className={`bg-[var(--color-surface)] rounded-xl border border-slate-100 dark:border-slate-800 shadow-sm overflow-hidden ${className}`}
        {...props}
      >
        {(title || actions) && (
          <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex justify-between items-center bg-white/50 dark:bg-transparent">
            <div>
              {title && <h3 className="text-lg font-semibold text-[var(--color-text-main)]">{title}</h3>}
              {subtitle && <p className="text-sm text-[var(--color-text-muted)] mt-1">{subtitle}</p>}
            </div>
            {actions && <div className="flex items-center gap-2">{actions}</div>}
          </div>
        )}
        <div className={noPadding ? '' : 'p-6'}>
          {children}
        </div>
      </div>
    );
  }
);

Card.displayName = 'Card';
