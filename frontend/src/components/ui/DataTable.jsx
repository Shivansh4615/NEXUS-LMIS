import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from './Button.jsx';
import { EmptyState, Skeleton } from '../feedback/Feedback.jsx';

export function DataTable({
  columns = [],
  rows = [],
  rowKey,
  loading = false,
  sortBy,
  sortDir = 'desc',
  onSort,
  emptyTitle,
  emptyDescription
}) {
  if (loading) {
    return (
      <div className="space-y-2 p-1">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-10 w-full" />
        ))}
      </div>
    );
  }

  if (!rows.length) {
    return <EmptyState title={emptyTitle} description={emptyDescription} />;
  }

  return (
    <div className="overflow-x-auto nexus-scrollbar -mx-5 px-5 sm:mx-0 sm:px-0">
      <table className="min-w-full divide-y divide-nexus-border text-sm">
        <thead className="bg-slate-50/90">
          <tr>
            {columns.map((col) => {
              const active = sortBy && sortBy === col.sortKey;
              return (
                <th
                  key={col.key}
                  scope="col"
                  className={`py-2.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-nexus-muted whitespace-nowrap ${col.align === 'right' ? 'text-right' : 'text-left'}`}
                >
                  {col.sortable && onSort ? (
                    <button
                      type="button"
                      onClick={() => onSort(col.sortKey || col.key)}
                      className={`inline-flex items-center gap-1 uppercase hover:text-nexus-text ${col.align === 'right' ? 'flex-row-reverse' : ''}`}
                    >
                      {col.label}
                      {active ? (
                        sortDir === 'asc' ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />
                      ) : (
                        <ArrowUpDown className="h-3 w-3 opacity-50" />
                      )}
                    </button>
                  ) : (
                    col.label
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 bg-white">
          {rows.map((row, idx) => (
            <tr key={rowKey ? rowKey(row, idx) : idx} className="hover:bg-slate-50/70 transition-colors">
              {columns.map((col) => (
                <td
                  key={col.key}
                  className={`py-2.5 px-3 whitespace-nowrap ${col.align === 'right' ? 'text-right tabular-nums' : 'text-left'} ${col.cellClass || 'text-nexus-text'}`}
                >
                  {col.render ? col.render(row) : row[col.key] ?? 'Unavailable'}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Pagination({ pagination, onPageChange }) {
  if (!pagination || pagination.totalPages <= 1) return null;
  const { page, totalPages, total, limit } = pagination;
  const start = (page - 1) * limit + 1;
  const end = Math.min(page * limit, total);

  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-3 border-t border-nexus-border mt-3 text-xs text-nexus-muted">
      <span className="tabular-nums">
        Showing <strong className="text-nexus-text">{start}</strong>–<strong className="text-nexus-text">{end}</strong> of{' '}
        <strong className="text-nexus-text">{total}</strong> records
      </span>
      <div className="flex items-center gap-2">
        <Button
          variant="secondary"
          size="sm"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          aria-label="Previous page"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
          Prev
        </Button>
        <span className="tabular-nums px-1">
          Page <strong className="text-nexus-text">{page}</strong> / {totalPages}
        </span>
        <Button
          variant="secondary"
          size="sm"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          aria-label="Next page"
        >
          Next
          <ChevronRight className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  );
}
