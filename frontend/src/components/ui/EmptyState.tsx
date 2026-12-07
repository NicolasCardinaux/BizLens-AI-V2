import React from 'react';
import { motion } from 'framer-motion';

/* ── SVG Illustrations ─────────────────────────────────────────── */

const IllustrationNoData = () => (
  <svg width="80" height="80" viewBox="0 0 80 80" fill="none" aria-hidden="true">
    <circle cx="40" cy="40" r="36" fill="var(--dm-bg-2)" />
    <rect x="22" y="30" width="36" height="26" rx="4" fill="var(--dm-bg-3)" />
    <rect x="22" y="28" width="36" height="6" rx="2" fill="var(--dm-border-2)" />
    <rect x="27" y="40" width="10" height="2" rx="1" fill="var(--dm-text-3)" />
    <rect x="27" y="45" width="18" height="2" rx="1" fill="var(--dm-text-3)" />
    <rect x="27" y="50" width="14" height="2" rx="1" fill="var(--dm-text-3)" />
    <circle cx="55" cy="23" r="9" fill="var(--dm-bg-1)" stroke="var(--dm-border-2)" strokeWidth="1.5" />
    <path d="M52 23l2 2 4-4" stroke="var(--dm-text-3)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const IllustrationNoFiles = () => (
  <svg width="80" height="80" viewBox="0 0 80 80" fill="none" aria-hidden="true">
    <circle cx="40" cy="40" r="36" fill="var(--dm-bg-2)" />
    <path d="M28 56V30l8-8h16v34H28z" fill="var(--dm-bg-3)" />
    <path d="M36 22v8h-8" fill="none" stroke="var(--dm-border-2)" strokeWidth="1.5" />
    <path d="M36 22l-8 8" fill="var(--dm-border-2)" />
    <rect x="33" y="36" width="14" height="2" rx="1" fill="var(--dm-text-3)" />
    <rect x="33" y="41" width="10" height="2" rx="1" fill="var(--dm-text-3)" />
    <rect x="33" y="46" width="12" height="2" rx="1" fill="var(--dm-text-3)" />
    <circle cx="30" cy="30" r="6" fill="#4F46E5" opacity="0.15" />
    <path d="M30 27v6M27 30h6" stroke="#4F46E5" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);

const IllustrationNoAlerts = () => (
  <svg width="80" height="80" viewBox="0 0 80 80" fill="none" aria-hidden="true">
    <circle cx="40" cy="40" r="36" fill="rgba(16,185,129,0.08)" />
    <circle cx="40" cy="40" r="20" fill="rgba(16,185,129,0.12)" />
    <path d="M32 40l5 5 11-10" stroke="#10B981" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const IllustrationNoKPIs = () => (
  <svg width="80" height="80" viewBox="0 0 80 80" fill="none" aria-hidden="true">
    <circle cx="40" cy="40" r="36" fill="var(--dm-bg-2)" />
    <rect x="20" y="50" width="8"  height="14" rx="2" fill="var(--dm-border-2)" />
    <rect x="32" y="40" width="8"  height="24" rx="2" fill="var(--dm-border-1)" opacity="0.7" />
    <rect x="44" y="44" width="8"  height="20" rx="2" fill="var(--dm-border-2)" />
    <rect x="56" y="34" width="8"  height="30" rx="2" fill="var(--dm-border-1)" opacity="0.5" />
    <path d="M22 38l14-10 12 8 10-14" stroke="#4F46E5" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="4 2" />
  </svg>
);

const IllustrationNoResults = () => (
  <svg width="80" height="80" viewBox="0 0 80 80" fill="none" aria-hidden="true">
    <circle cx="40" cy="40" r="36" fill="var(--dm-bg-2)" />
    <circle cx="37" cy="37" r="14" stroke="var(--dm-border-2)" strokeWidth="2.5" fill="none" />
    <path d="M47 47l10 10" stroke="var(--dm-border-2)" strokeWidth="2.5" strokeLinecap="round" />
    <path d="M33 37h8M37 33v8" stroke="var(--dm-text-3)" strokeWidth="2" strokeLinecap="round" opacity="0.5" />
  </svg>
);

const IllustrationError = () => (
  <svg width="80" height="80" viewBox="0 0 80 80" fill="none" aria-hidden="true">
    <circle cx="40" cy="40" r="36" fill="rgba(239,68,68,0.08)" />
    <circle cx="40" cy="40" r="20" fill="rgba(239,68,68,0.12)" />
    <path d="M40 30v12M40 46v2" stroke="#EF4444" strokeWidth="2.5" strokeLinecap="round" />
  </svg>
);

const illustrations = {
  'no-data':    <IllustrationNoData />,
  'no-files':   <IllustrationNoFiles />,
  'no-alerts':  <IllustrationNoAlerts />,
  'no-kpis':    <IllustrationNoKPIs />,
  'no-results': <IllustrationNoResults />,
  'error':      <IllustrationError />,
};

export type EmptyStateVariant = keyof typeof illustrations;

export interface EmptyStateProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Pre-defined SVG illustration */
  illustration?: EmptyStateVariant;
  /** Custom icon (used if illustration is not set) */
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
  /** Compact mode for use inside cards/tables */
  compact?: boolean;
  /** Disable entrance animation */
  noAnimation?: boolean;
}

export const EmptyState = React.forwardRef<HTMLDivElement, EmptyStateProps>(
  (
    {
      className = '',
      illustration,
      icon,
      title,
      description,
      action,
      compact = false,
      noAnimation = false,
      ...props
    },
    ref
  ) => {
    const padding  = compact ? 'p-6'  : 'p-10';
    const iconSize = compact ? 'w-12 h-12' : 'w-20 h-20';
    const titleCls = compact ? 'text-sm font-semibold' : 'text-base font-semibold';

    const content = (
      <div
        ref={ref}
        className={`flex flex-col items-center justify-center text-center bg-[var(--color-surface)] rounded-xl border border-[var(--dm-border-1)] ${padding} ${className}`}
        {...props}
      >
        {(illustration || icon) && (
          <div className={`${iconSize} flex items-center justify-center mb-4`}>
            {illustration
              ? illustrations[illustration]
              : (
                <div className="w-full h-full bg-[var(--dm-bg-2)] rounded-full flex items-center justify-center text-[var(--dm-text-3)]">
                  {icon}
                </div>
              )
            }
          </div>
        )}

        <h3 className={`${titleCls} text-[var(--color-text-main)] mb-1`}>{title}</h3>

        {description && (
          <p className="text-sm text-[var(--color-text-muted)] max-w-xs mx-auto mt-1 mb-5 leading-relaxed">
            {description}
          </p>
        )}

        {action && (
          <div className={`${description ? '' : 'mt-4'}`}>{action}</div>
        )}
      </div>
    );

    if (noAnimation) return content;

    return (
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.35, ease: [0.4, 0, 0.2, 1] }}
      >
        {content}
      </motion.div>
    );
  }
);

EmptyState.displayName = 'EmptyState';

/* ── Pre-configured Empty States ──────────────────────────────── */

export const EmptyDashboard = ({ onUpload }: { onUpload?: () => void }) => (
  <EmptyState
    illustration="no-data"
    title="Sin datos para este período"
    description="No hay información registrada para el mes y año seleccionados. Subí un archivo Excel para comenzar."
    action={
      onUpload && (
        <button
          onClick={onUpload}
          className="btn-shimmer text-sm font-semibold px-5 py-2 rounded-lg"
        >
          Subir datos
        </button>
      )
    }
  />
);

export const EmptyFiles = ({ onUpload }: { onUpload?: () => void }) => (
  <EmptyState
    illustration="no-files"
    title="Ningún archivo cargado aún"
    description="Subí tu primer archivo Excel o CSV para que BizLens pueda procesar y analizar tus datos operativos."
    action={
      onUpload && (
        <button
          onClick={onUpload}
          className="btn-shimmer text-sm font-semibold px-5 py-2 rounded-lg"
        >
          Cargar archivo
        </button>
      )
    }
  />
);

export const EmptyAlerts = () => (
  <EmptyState
    illustration="no-alerts"
    title="Todo en orden"
    description="No hay alertas activas en este momento. El sistema está operando dentro de los parámetros normales."
  />
);

export const EmptyResults = ({ query }: { query?: string }) => (
  <EmptyState
    illustration="no-results"
    title="Sin resultados"
    description={
      query
        ? `No se encontraron resultados para "${query}". Probá con otros términos.`
        : 'No se encontraron resultados para tu búsqueda.'
    }
    compact
  />
);
