import React from "react";
import { ChevronUp, ChevronDown, ChevronsUpDown } from "lucide-react";

// ─── Column definition ────────────────────────────────────────────────────────
export interface TableColumn<T> {
  key: keyof T | string;
  header: string;
  /** Custom render function. Gets the value and the full row object. */
  render?: (value: unknown, row: T) => React.ReactNode;
  /** Width hint, e.g. "120px" or "20%" */
  width?: string;
  /** Horizontal alignment */
  align?: "left" | "center" | "right";
  /** Allow sorting on this column */
  sortable?: boolean;
  /** Hide on mobile (<640px) */
  hideOnMobile?: boolean;
}

// ─── Sort state ───────────────────────────────────────────────────────────────
export interface SortState {
  key: string;
  direction: "asc" | "desc";
}

// ─── Table props ──────────────────────────────────────────────────────────────
export interface TableProps<T extends object> {
  columns: TableColumn<T>[];
  data: T[];
  /** Key property to use as React key for rows */
  rowKey: keyof T;
  /** Loading state — shows skeleton rows */
  loading?: boolean;
  /** Number of skeleton rows to show while loading */
  skeletonRows?: number;
  /** Controlled sort state */
  sortState?: SortState;
  /** Called when a sortable header is clicked */
  onSort?: (key: string) => void;
  /** Called when a row is clicked */
  onRowClick?: (row: T) => void;
  /** Empty state message when data is empty */
  emptyMessage?: string;
  /** Empty state icon */
  emptyIcon?: React.ReactNode;
  /** Extra className on the wrapper */
  className?: string;
  /** Compact row height */
  compact?: boolean;
}

// ─── Sort icon ────────────────────────────────────────────────────────────────
function SortIcon({
  columnKey,
  sortState,
}: {
  columnKey: string;
  sortState?: SortState;
}) {
  if (!sortState || sortState.key !== columnKey) {
    return <ChevronsUpDown className="w-3.5 h-3.5 text-slate-400 ml-1 flex-shrink-0" />;
  }
  return sortState.direction === "asc" ? (
    <ChevronUp className="w-3.5 h-3.5 text-[var(--color-primary)] ml-1 flex-shrink-0" />
  ) : (
    <ChevronDown className="w-3.5 h-3.5 text-[var(--color-primary)] ml-1 flex-shrink-0" />
  );
}

// ─── Skeleton row ─────────────────────────────────────────────────────────────
function SkeletonRow({ cols }: { cols: number }) {
  return (
    <tr>
      {Array.from({ length: cols }).map((_, i) => (
        <td key={i} className="px-4 py-3">
          <div className="h-4 bg-slate-200 dark:bg-slate-700 rounded animate-pulse" />
        </td>
      ))}
    </tr>
  );
}

// ─── Main Table component ─────────────────────────────────────────────────────
export function Table<T extends object>({
  columns,
  data,
  rowKey,
  loading = false,
  skeletonRows = 5,
  sortState,
  onSort,
  onRowClick,
  emptyMessage = "No hay datos para mostrar",
  emptyIcon,
  className = "",
  compact = false,
}: TableProps<T>) {
  const cellPadding = compact ? "px-4 py-2" : "px-4 py-3";
  const headerPadding = compact ? "px-4 py-2.5" : "px-4 py-3";

  const resolveValue = (row: T, key: keyof T | string): unknown => {
    if (typeof key === "string" && key.includes(".")) {
      return key.split(".").reduce<unknown>((acc, k) => {
        if (acc && typeof acc === "object") return (acc as Record<string, unknown>)[k];
        return undefined;
      }, row);
    }
    return (row as Record<string, unknown>)[key as string];
  };

  return (
    <div
      className={`overflow-x-auto rounded-xl border border-slate-100 dark:border-[var(--dm-border-1)] ${className}`}
    >
      <table className="w-full text-sm border-collapse">
        {/* ── THEAD ── */}
        <thead>
          <tr className="bg-slate-50 dark:bg-[#111827] border-b border-slate-100 dark:border-[var(--dm-border-1)]">
            {columns.map((col) => {
              const isActive = sortState?.key === String(col.key);
              return (
                <th
                  key={String(col.key)}
                  className={[
                    headerPadding,
                    "text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 whitespace-nowrap",
                    col.align === "center"
                      ? "text-center"
                      : col.align === "right"
                      ? "text-right"
                      : "text-left",
                    col.hideOnMobile ? "hidden sm:table-cell" : "",
                    col.sortable && onSort
                      ? "cursor-pointer select-none hover:text-[var(--color-primary)] transition-colors"
                      : "",
                    isActive ? "text-[var(--color-primary)]" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  style={{ width: col.width }}
                  onClick={() => col.sortable && onSort && onSort(String(col.key))}
                >
                  <span className="inline-flex items-center">
                    {col.header}
                    {col.sortable && onSort && (
                      <SortIcon columnKey={String(col.key)} sortState={sortState} />
                    )}
                  </span>
                </th>
              );
            })}
          </tr>
        </thead>

        {/* ── TBODY ── */}
        <tbody className="divide-y divide-slate-100 dark:divide-[var(--dm-border-1)]">
          {loading ? (
            Array.from({ length: skeletonRows }).map((_, i) => (
              <SkeletonRow key={i} cols={columns.length} />
            ))
          ) : data.length === 0 ? (
            <tr>
              <td
                colSpan={columns.length}
                className="py-16 text-center text-slate-400"
              >
                <div className="flex flex-col items-center gap-3">
                  {emptyIcon && (
                    <span className="text-slate-300 dark:text-slate-600 text-4xl">
                      {emptyIcon}
                    </span>
                  )}
                  <span>{emptyMessage}</span>
                </div>
              </td>
            </tr>
          ) : (
            data.map((row) => (
              <tr
                key={String(row[rowKey])}
                onClick={() => onRowClick?.(row)}
                className={[
                  "bg-white dark:bg-[var(--dm-bg-1)] transition-colors duration-100",
                  onRowClick
                    ? "cursor-pointer hover:bg-slate-50 dark:hover:bg-[var(--dm-bg-2)]"
                    : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                {columns.map((col) => {
                  const value = resolveValue(row, col.key);
                  return (
                    <td
                      key={String(col.key)}
                      className={[
                        cellPadding,
                        "text-[var(--color-text-main)] whitespace-nowrap",
                        col.align === "center"
                          ? "text-center"
                          : col.align === "right"
                          ? "text-right"
                          : "text-left",
                        col.hideOnMobile ? "hidden sm:table-cell" : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {col.render ? col.render(value, row) : String(value ?? "—")}
                    </td>
                  );
                })}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
