import { AlertCircle, Database, RefreshCw } from 'lucide-react';
import { Button } from '../ui/Button.jsx';

export function Skeleton({ className = 'h-4 w-full' }) {
  return <div className={`animate-pulse rounded bg-slate-200/80 ${className}`} aria-hidden="true" />;
}

export function PageLoader({ label = 'Loading workspace...' }) {
  return (
    <div className="min-h-[280px] flex flex-col items-center justify-center gap-3 text-nexus-muted" role="status">
      <div className="h-7 w-7 rounded-full border-2 border-slate-200 border-t-nexus-primary animate-spin" />
      <span className="text-sm">{label}</span>
    </div>
  );
}

export function EmptyState({ title = 'No records found', description = 'Try broadening your filters or selecting a different reporting period.', action }) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-10 px-4 rounded-lg border border-dashed border-nexus-border bg-slate-50/70">
      <Database className="h-8 w-8 text-slate-400 mb-2.5" aria-hidden="true" />
      <h3 className="text-sm font-semibold text-nexus-text">{title}</h3>
      <p className="text-xs text-nexus-muted mt-1 max-w-md">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({ title = 'Unable to load data', message, onRetry }) {
  return (
    <div
      role="alert"
      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-lg border border-red-200 bg-red-50 text-red-900"
    >
      <div className="flex items-start gap-2.5">
        <AlertCircle className="h-5 w-5 text-nexus-danger shrink-0 mt-0.5" aria-hidden="true" />
        <div>
          <h3 className="text-sm font-semibold">{title}</h3>
          <p className="text-xs text-red-800/90 mt-0.5">{message || 'Please check API connectivity and try again.'}</p>
        </div>
      </div>
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry} className="shrink-0">
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Retry
        </Button>
      )}
    </div>
  );
}

export function ConfirmDialog({ open, title, message, confirmLabel = 'Confirm', onConfirm, onCancel, loading = false }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50" role="dialog" aria-modal="true" aria-labelledby="confirm-dialog-title">
      <div className="bg-white rounded-lg border border-nexus-border shadow-xl max-w-md w-full p-5">
        <h2 id="confirm-dialog-title" className="text-base font-semibold text-nexus-text">
          {title}
        </h2>
        <p className="text-sm text-nexus-muted mt-2">{message}</p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" size="sm" onClick={onCancel} disabled={loading}>
            Cancel
          </Button>
          <Button variant="danger" size="sm" onClick={onConfirm} loading={loading}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
