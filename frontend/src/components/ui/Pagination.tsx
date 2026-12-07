interface PaginationProps {
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  isLoading?: boolean;
  className?: string;
}

export function Pagination({ page, totalPages, onPageChange, isLoading, className = '' }: PaginationProps) {
  if (totalPages <= 1) return null;

  const pages: number[] = [];
  const start = Math.max(1, page - 2);
  const end = Math.min(totalPages, page + 2);
  for (let i = start; i <= end; i++) pages.push(i);

  const btn = 'flex items-center justify-center rounded-lg transition-all text-sm disabled:opacity-40 disabled:cursor-not-allowed';

  return (
    <div className={`flex items-center justify-center gap-1 py-4 ${className}`}>
      <button
        onClick={() => onPageChange(page - 1)}
        disabled={page <= 1 || isLoading}
        className={`${btn} w-8 h-8 border border-border hover:bg-white/5 text-textMuted`}
        aria-label="Página anterior"
      >
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
        </svg>
      </button>

      {start > 1 && (
        <>
          <button onClick={() => onPageChange(1)} className={`${btn} w-8 h-8 text-textMuted hover:bg-white/5 border border-transparent hover:border-border`}>1</button>
          {start > 2 && <span className="text-textMuted text-sm px-1">…</span>}
        </>
      )}

      {pages.map(p => (
        <button
          key={p}
          onClick={() => onPageChange(p)}
          disabled={isLoading}
          className={`${btn} w-8 h-8 font-medium ${
            p === page
              ? 'bg-primary text-white border border-primary shadow-sm shadow-primary/30'
              : 'text-textMuted hover:bg-white/5 border border-transparent hover:border-border'
          }`}
        >
          {p}
        </button>
      ))}

      {end < totalPages && (
        <>
          {end < totalPages - 1 && <span className="text-textMuted text-sm px-1">…</span>}
          <button onClick={() => onPageChange(totalPages)} className={`${btn} w-8 h-8 text-textMuted hover:bg-white/5 border border-transparent hover:border-border`}>{totalPages}</button>
        </>
      )}

      <button
        onClick={() => onPageChange(page + 1)}
        disabled={page >= totalPages || isLoading}
        className={`${btn} w-8 h-8 border border-border hover:bg-white/5 text-textMuted`}
        aria-label="Página siguiente"
      >
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
        </svg>
      </button>

      <span className="ml-2 text-xs text-textMuted tabular-nums">{page} / {totalPages}</span>
    </div>
  );
}
