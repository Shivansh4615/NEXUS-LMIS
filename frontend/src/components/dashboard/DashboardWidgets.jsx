import { AlertTriangle, Clock, Info, RefreshCw } from 'lucide-react';
import { formatDateTime, formatNumber, formatSupplyScenario, formatSupplySource } from '../../utils/formatters.js';
import { Badge, Card } from '../ui/Primitives.jsx';
import { Button } from '../ui/Button.jsx';
import { Skeleton } from '../feedback/Feedback.jsx';

export function PageHeader({ title, subtitle, meta, onRefresh, refreshing = false, actions }) {
  return (
    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 mb-5">
      <div className="min-w-0">
        <h1 className="text-xl font-semibold tracking-tight text-nexus-text">{title}</h1>
        {subtitle && <p className="text-sm text-nexus-muted mt-0.5">{subtitle}</p>}
        {meta && <div className="flex md:hidden flex-wrap items-center gap-2 mt-2 text-xs text-nexus-muted">{meta}</div>}
      </div>
      <div className="flex flex-wrap items-center gap-2 shrink-0">
        {actions}
        {onRefresh && (
          <Button variant="secondary" size="sm" onClick={onRefresh} loading={refreshing}>
            {!refreshing && <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
            Refresh
          </Button>
        )}
      </div>
    </div>
  );
}

export function DataDisclosureBanner({ provenance, districtsCount = 12, periodLabel = 'Jan 2025 – Jun 2026', stateScope = null }) {
  const isSynthetic = provenance?.containsSyntheticData !== false;
  const scopeText = stateScope
    ? `${districtsCount} covered districts in ${stateScope}`
    : `${districtsCount} covered districts across Punjab, Haryana, and Delhi`;
  return (
    <div
      role="note"
      aria-label="Dataset provenance and scope disclosure"
      className="mb-5 flex flex-col sm:flex-row sm:items-start gap-2.5 px-4 py-3 rounded-lg border border-amber-200 bg-amber-50/80 text-amber-950 text-xs leading-relaxed"
    >
      <AlertTriangle className="h-4 w-4 text-nexus-warning shrink-0 mt-0.5" aria-hidden="true" />
      <div className="min-w-0">
        <span className="font-semibold">
          {isSynthetic ? 'Synthetic Pilot Dataset — Not Nationally Representative.' : 'Ingested Dataset Scope.'}
        </span>{' '}
        Coverage: <strong>{scopeText}</strong> ({periodLabel}).
        Official LGD, NCO, and NSQF registry codes remain unverified (<code className="text-[11px]">null</code>). Do not cite these figures as official Indian labour-market statistics.
      </div>
    </div>
  );
}

export function ForecastDisclaimer({ isRetrospective, trainingEndPeriod, uncertainty }) {
  return (
    <div className="space-y-2">
      {isRetrospective && (
        <div
          role="note"
          className="flex items-start gap-2.5 px-3.5 py-2.5 rounded-lg border border-amber-200 bg-amber-50 text-amber-950 text-xs"
        >
          <Clock className="h-4 w-4 text-nexus-warning shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <span className="font-semibold">Retrospective Forecast Horizon.</span> Training data ends at{' '}
            <strong>{trainingEndPeriod || 'Unavailable'}</strong>, which precedes the current calendar month. Displayed forecast months are retrospective projections, not live upcoming future months.
          </div>
        </div>
      )}
      {uncertainty && (
        <div className="flex items-start gap-2.5 px-3.5 py-2.5 rounded-lg border border-teal-200 bg-teal-50/70 text-teal-950 text-xs">
          <Info className="h-4 w-4 text-nexus-intelligence shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <span className="font-semibold">Exploratory prediction range — uncalibrated.</span>{' '}
            {uncertainty.supported
              ? `Nominal residual-based range (not a verified 90% coverage guarantee; residual sample n=${uncertainty.residualSampleSize ?? 'Unavailable'}, df=${uncertainty.degreesOfFreedom ?? 'Unavailable'}). Empirical coverage has not been evaluated.`
              : uncertainty.reason || 'Uncertainty bounds unavailable for this series.'}
          </div>
        </div>
      )}
    </div>
  );
}

export function SupplyScenarioIndicator({ scenario, source, periodAligned }) {
  const variant =
    scenario === 'observed' && periodAligned !== false
      ? 'success'
      : scenario === 'prior-period-constant-supply-assumption' || scenario === 'constant-supply-assumption'
      ? 'warning'
      : 'neutral';
  return (
    <div className="flex flex-col items-start gap-0.5">
      <Badge variant={variant}>{formatSupplyScenario(scenario)}</Badge>
      {source && <span className="text-[11px] text-nexus-muted">{formatSupplySource(source)}</span>}
    </div>
  );
}

export function MetricCard({
  label,
  value,
  unit,
  period,
  tooltip,
  loading = false,
  accent = 'blue',
  sublabel
}) {
  const accentBar = {
    blue: 'border-t-nexus-primary',
    teal: 'border-t-nexus-intelligence',
    amber: 'border-t-nexus-warning',
    red: 'border-t-nexus-danger',
    green: 'border-t-nexus-success',
    slate: 'border-t-slate-400'
  }[accent] || 'border-t-nexus-primary';

  return (
    <Card padding="p-4" className={`border-t-2 ${accentBar} transition-shadow hover:shadow-card-hover`}>
      <div className="flex items-start justify-between gap-2">
        <span className="text-xs font-medium text-nexus-muted leading-snug">{label}</span>
        {tooltip && (
          <span title={tooltip} aria-label={tooltip} className="text-slate-400 hover:text-nexus-text cursor-help shrink-0">
            <Info className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        )}
      </div>
      <div className="mt-2 min-h-[28px]">
        {loading ? (
          <Skeleton className="h-7 w-24" />
        ) : (
          <div className="flex items-baseline gap-1.5 flex-wrap">
            <span className="text-2xl font-semibold tracking-tight text-nexus-text tabular-nums">
              {typeof value === 'string' ? value : formatNumber(value)}
            </span>
            {unit && typeof value !== 'string' && value !== null && value !== undefined && (
              <span className="text-xs font-medium text-nexus-muted">{unit}</span>
            )}
          </div>
        )}
      </div>
      <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-nexus-muted">
        <span className="truncate">{sublabel || (period ? `Period: ${period}` : 'Latest snapshot')}</span>
      </div>
    </Card>
  );
}

export function ChartCard({ title, subtitle, actions, description, loading = false, height = 'h-72', children }) {
  return (
    <Card className="flex flex-col">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 mb-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-nexus-text">{title}</h2>
          {subtitle && <p className="text-xs text-nexus-muted mt-0.5">{subtitle}</p>}
        </div>
        {actions && <div className="shrink-0">{actions}</div>}
      </div>
      {description && <p className="sr-only">{description}</p>}
      <div className={`${height} w-full min-w-0`}>
        {loading ? <Skeleton className="h-full w-full" /> : children}
      </div>
    </Card>
  );
}

export function FreshnessBadge({ generatedAt }) {
  if (!generatedAt) return null;
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-nexus-muted bg-slate-100 border border-nexus-border px-2.5 py-1 rounded-full">
      <span className="h-1.5 w-1.5 rounded-full bg-nexus-intelligence" aria-hidden="true" />
      <span className="hidden sm:inline">Snapshot:</span>
      <span className="tabular-nums font-medium text-nexus-text">{formatDateTime(generatedAt)}</span>
    </span>
  );
}
