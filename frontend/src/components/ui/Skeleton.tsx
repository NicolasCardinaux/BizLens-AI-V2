import React from 'react';

/* ── Base Skeleton ─────────────────────────────────────────────── */

export interface SkeletonProps extends React.HTMLAttributes<HTMLDivElement> {
  width?: string | number;
  height?: string | number;
  rounded?: 'sm' | 'md' | 'lg' | 'full';
}

export const Skeleton = React.forwardRef<HTMLDivElement, SkeletonProps>(
  ({ className = '', width, height, rounded = 'md', style, ...props }, ref) => {
    const roundings = {
      sm:   'rounded-sm',
      md:   'rounded-md',
      lg:   'rounded-lg',
      full: 'rounded-full',
    };

    return (
      <div
        ref={ref}
        className={`skeleton-shimmer ${roundings[rounded]} ${className}`}
        style={{ width, height, ...style }}
        {...props}
      />
    );
  }
);

Skeleton.displayName = 'Skeleton';

/* ── KPI Card Skeleton ─────────────────────────────────────────── */
/** Imitates the KPI card layout with icon, number, label and trend */
export const SkeletonKPICard = () => (
  <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--dm-border-1)] p-5 shadow-[var(--shadow-card)]">
    <div className="flex items-start justify-between mb-4">
      <Skeleton width={40} height={40} rounded="lg" />
      <Skeleton width={52} height={20} rounded="full" />
    </div>
    <div className="space-y-2">
      <Skeleton width="55%" height={28} rounded="md" />
      <Skeleton width="75%" height={14} rounded="sm" />
    </div>
    <div className="mt-4 pt-3 border-t border-[var(--dm-border-1)] flex items-center gap-2">
      <Skeleton width={16} height={16} rounded="full" />
      <Skeleton width="40%" height={12} rounded="sm" />
    </div>
  </div>
);

/* ── Chart Area Skeleton ───────────────────────────────────────── */
/** Imitates a recharts area with header controls */
export const SkeletonChartArea = ({ height = 240 }: { height?: number }) => (
  <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--dm-border-1)] p-5 shadow-[var(--shadow-card)]">
    <div className="flex items-center justify-between mb-4">
      <div className="space-y-2">
        <Skeleton width={140} height={16} rounded="md" />
        <Skeleton width={90}  height={12} rounded="sm" />
      </div>
      <div className="flex gap-2">
        <Skeleton width={32} height={32} rounded="md" />
        <Skeleton width={32} height={32} rounded="md" />
      </div>
    </div>
    {/* Fake chart bars */}
    <div className="flex items-end gap-2" style={{ height }}>
      {[65, 45, 80, 55, 90, 40, 70, 60, 85, 50, 75, 95].map((h, i) => (
        <div key={i} className="flex-1 flex flex-col justify-end">
          <div
            className="skeleton-shimmer rounded-t-sm"
            style={{
              height: `${h}%`,
              animationDelay: `${i * 60}ms`,
            }}
          />
        </div>
      ))}
    </div>
  </div>
);

/* ── Table Row Skeleton ────────────────────────────────────────── */
/** Imitates a table row with 5 cells */
export const SkeletonTableRow = ({ cols = 5 }: { cols?: number }) => {
  const widths = ['30%', '20%', '15%', '20%', '15%'];
  return (
    <tr className="border-b border-[var(--dm-border-1)]">
      {Array.from({ length: cols }).map((_, i) => (
        <td key={i} className="px-4 py-3">
          <Skeleton width={widths[i % widths.length]} height={14} rounded="sm" />
        </td>
      ))}
    </tr>
  );
};

/* ── Page Header Skeleton ──────────────────────────────────────── */
/** Imitates the dashboard header with title, description and action buttons */
export const SkeletonPageHeader = () => (
  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
    <div className="space-y-2">
      <Skeleton width={260} height={24} rounded="md" />
      <Skeleton width={380} height={14} rounded="sm" />
      <Skeleton width={200} height={12} rounded="sm" />
    </div>
    <div className="flex items-center gap-2">
      <Skeleton width={140} height={38} rounded="lg" />
      <Skeleton width={110} height={38} rounded="lg" />
    </div>
  </div>
);

/* ── Module Card Skeleton ──────────────────────────────────────── */
/** Imitates a dynamic module card with KPI minis */
export const SkeletonModuleCard = () => (
  <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--dm-border-1)] p-5 shadow-[var(--shadow-card)]">
    <div className="flex items-center gap-3 mb-4">
      <Skeleton width={36} height={36} rounded="lg" />
      <div className="flex-1 space-y-1.5">
        <Skeleton width="50%" height={16} rounded="md" />
        <Skeleton width="35%" height={12} rounded="sm" />
      </div>
      <Skeleton width={24} height={24} rounded="full" />
    </div>
    <div className="grid grid-cols-2 gap-3">
      {[1, 2, 3, 4].map(i => (
        <div key={i} className="p-3 rounded-lg bg-[var(--dm-bg-2)] space-y-1.5">
          <Skeleton width="60%" height={10} rounded="sm" />
          <Skeleton width="45%" height={18} rounded="md" />
        </div>
      ))}
    </div>
  </div>
);

/* ── Stat List Skeleton ────────────────────────────────────────── */
/** Imitates a vertical list of stat rows (label + value) */
export const SkeletonStatList = ({ rows = 4 }: { rows?: number }) => (
  <div className="space-y-3">
    {Array.from({ length: rows }).map((_, i) => (
      <div key={i} className="flex items-center justify-between py-2 border-b border-[var(--dm-border-1)]">
        <Skeleton width="40%" height={13} rounded="sm" style={{ animationDelay: `${i * 80}ms` }} />
        <Skeleton width="25%" height={16} rounded="md" style={{ animationDelay: `${i * 80 + 40}ms` }} />
      </div>
    ))}
  </div>
);

/* ── Legacy SkeletonCard (kept for backward compat) ─────────────── */
export const SkeletonCard = () => (
  <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--dm-border-1)] p-6 shadow-[var(--shadow-card)]">
    <div className="flex items-center space-x-4 mb-4">
      <Skeleton width={48} height={48} rounded="full" />
      <div className="flex-1 space-y-2">
        <Skeleton width="40%" height={16} />
        <Skeleton width="60%" height={14} />
      </div>
    </div>
    <div className="space-y-3">
      <Skeleton width="100%" height={12} />
      <Skeleton width="100%" height={12} />
      <Skeleton width="80%"  height={12} />
    </div>
  </div>
);
