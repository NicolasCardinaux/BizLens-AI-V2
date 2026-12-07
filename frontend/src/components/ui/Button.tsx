import React from 'react';
import { Loader2 } from 'lucide-react';

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost' | 'shimmer';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: React.ReactNode;
  fullWidth?: boolean;
  /** Enables ripple click effect (default true for primary/shimmer) */
  ripple?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className = '',
      variant = 'primary',
      size = 'md',
      loading = false,
      icon,
      fullWidth,
      children,
      disabled,
      ripple,
      onClick,
      ...props
    },
    ref
  ) => {
    const enableRipple = ripple ?? (variant === 'primary' || variant === 'shimmer');

    const baseStyles =
      'inline-flex items-center justify-center font-medium focus:outline-none focus:ring-2 focus:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg select-none';

    const variants: Record<ButtonVariant, string> = {
      primary:
        'bg-[var(--color-primary)] text-white hover:bg-[var(--color-primary-hover)] focus:ring-[var(--color-primary)] shadow-sm hover:shadow-[var(--shadow-btn)] transition-all duration-[var(--transition-base)]',
      secondary:
        'bg-[var(--color-surface)] text-[var(--color-text-main)] border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 transition-all duration-[var(--transition-fast)]',
      danger:
        'bg-red-600 text-white hover:bg-red-700 focus:ring-red-500 shadow-sm hover:shadow-red-500/25 transition-all duration-[var(--transition-fast)]',
      ghost:
        'bg-transparent text-[var(--color-text-main)] hover:bg-slate-100 dark:hover:bg-slate-800 transition-all duration-[var(--transition-fast)]',
      shimmer:
        'btn-shimmer text-white focus:ring-[var(--color-primary)] shadow-md',
    };

    const sizes: Record<ButtonSize, string> = {
      sm: 'text-xs px-2.5 py-1.5 gap-1.5',
      md: 'text-sm px-4 py-2 gap-2',
      lg: 'text-base px-6 py-3 gap-2.5',
    };

    /* ── Ripple handler ── */
    const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
      if (enableRipple && !disabled && !loading) {
        const btn    = e.currentTarget;
        const rect   = btn.getBoundingClientRect();
        const wave   = document.createElement('span');
        wave.className = 'ripple-wave';
        wave.style.left = `${e.clientX - rect.left}px`;
        wave.style.top  = `${e.clientY - rect.top}px`;
        btn.appendChild(wave);
        wave.addEventListener('animationend', () => wave.remove());
      }
      onClick?.(e);
    };

    return (
      <button
        ref={ref}
        className={`
          ${baseStyles}
          ${variants[variant]}
          ${sizes[size]}
          ${fullWidth ? 'w-full' : ''}
          ${enableRipple ? 'btn-ripple' : ''}
          ${className}
        `}
        disabled={disabled || loading}
        onClick={handleClick}
        {...props}
      >
        {loading && <Loader2 className="w-4 h-4 animate-spin flex-shrink-0" />}
        {!loading && icon && <span className="flex-shrink-0">{icon}</span>}
        {children}
      </button>
    );
  }
);

Button.displayName = 'Button';
