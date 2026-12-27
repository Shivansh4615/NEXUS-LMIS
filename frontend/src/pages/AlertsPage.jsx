import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, ArrowRight, ShieldAlert } from 'lucide-react';
import { useFilters } from '../context/FilterContext.jsx';
import { fetchAlerts } from '../services/lmisService.js';
import { normalizeApiError } from '../utils/errors.js';
import { formatNumber, formatPeriod, formatSupplyScenario, formatSupplySource } from '../utils/formatters.js';
import {
  DataDisclosureBanner,
  FreshnessBadge,
  MetricCard,
  PageHeader,
  SupplyScenarioIndicator
} from '../components/dashboard/DashboardWidgets.jsx';
import { FilterBar } from '../components/dashboard/FilterBar.jsx';
import { EmptyState, ErrorState } from '../components/feedback/Feedback.jsx';
import { DataTable, Pagination } from '../components/ui/DataTable.jsx';
import { Badge, Card, Select } from '../components/ui/Primitives.jsx';

const SEVERITY_OPTIONS = [
  { value: 'CRITICAL', label: 'Critical' },
  { value: 'HIGH', label: 'High' },
  { value: 'MEDIUM', label: 'Medium' },
  { value: 'LOW', label: 'Low' },
  { value: 'INFO', label: 'Info' }
];

const ALERT_TYPE_OPTIONS = [
  { value: 'SKILL_SHORTAGE', label: 'Skill Shortage' },
  { value: 'SKILL_OVERSUPPLY', label: 'Skill Oversupply' },
  { value: 'RAPID_DEMAND_GROWTH', label: 'Rapid Demand Growth' },
  { value: 'TRAINING_CAPACITY_GAP', label: 'Training Capacity Gap' },
  { value: 'STALE_DATA', label: 'Stale Data' },
  { value: 'FORECAST_UNCERTAINTY', label: 'Forecast Uncertainty' },
  { value: 'INSUFFICIENT_DATA', label: 'Insufficient Data' }
];

function severityBadgeVariant(severity) {
  if (severity === 'CRITICAL') return 'danger';
  if (severity === 'HIGH') return 'warning';
  if (severity === 'MEDIUM') return 'primary';
  return 'neutral';
}

export function AlertsPage() {
  const { analyticsParams } = useFilters();
  const [severity, setSeverity] = useState('');
  const [alertType, setAlertType] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(null);

  const queryParams = {
    ...analyticsParams,
    severity: severity || undefined,
    alertType: alertType || undefined,
    page,
    limit: 15
  };

  const alertsQuery = useQuery({
    queryKey: ['alerts-workspace', queryParams],
    queryFn: ({ signal }) => fetchAlerts(queryParams, signal),
    placeholderData: (prev) => prev,
    staleTime: 2 * 60 * 1000
  });

  const summary = alertsQuery.data?.data?.summary || {};
  const rows = alertsQuery.data?.data?.items || [];
  const pagination = alertsQuery.data?.data?.pagination;
  const bySeverity = summary.bySeverity || {};
  const activeAlert = selected && rows.find((r) => r.alertId === selected.alertId) ? selected : rows[0] || null;

  return (
    <div>
      <PageHeader
        title="Alerts Console"
        subtitle="Read-only deterministic indicator alerts derived from pilot analytics and forecasting rules."
        meta={<FreshnessBadge generatedAt={alertsQuery.data?.meta?.generatedAt} />}
        onRefresh={() => alertsQuery.refetch()}
        refreshing={alertsQuery.isFetching}
      />

      <DataDisclosureBanner provenance={alertsQuery.data?.data?.dataProvenance} />

      <div className="mb-5 flex items-start gap-2.5 px-4 py-2.5 rounded-lg border border-amber-200 bg-amber-50/70 text-xs text-amber-950">
        <ShieldAlert className="h-4 w-4 text-nexus-warning shrink-0 mt-0.5" aria-hidden="true" />
        <span>
          <strong>Heuristic Priorities — Not Verified Real-World Emergencies.</strong> All alerts carry <code>isVerifiedRealWorldEmergency: false</code> and reflect configurable pilot rules (<code>{summary.policySource || 'heuristic_configurable_not_official_msde'}</code>). Persistent acknowledgement/resolution workflows are not implemented; this console is read-only.
        </span>
      </div>

      <FilterBar showPeriodRange={false} />

      <div className="mb-5 bg-white border border-nexus-border rounded-lg p-3 shadow-card flex flex-wrap gap-3">
        <div className="w-full sm:w-48">
          <Select
            id="alert-severity"
            label="Severity"
            placeholder="All severities"
            options={SEVERITY_OPTIONS}
            value={severity}
            onChange={(e) => {
              setSeverity(e.target.value);
              setPage(1);
            }}
          />
        </div>
        <div className="w-full sm:w-64">
          <Select
            id="alert-type"
            label="Alert Category"
            placeholder="All categories"
            options={ALERT_TYPE_OPTIONS}
            value={alertType}
            onChange={(e) => {
              setAlertType(e.target.value);
              setPage(1);
            }}
          />
        </div>
      </div>

      {alertsQuery.isError && (
        <div className="mb-5">
          <ErrorState message={normalizeApiError(alertsQuery.error).message} onRetry={() => alertsQuery.refetch()} />
        </div>
      )}

      {/* Full-result Summary Metrics (never paginated slice length) */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5 mb-6">
        <MetricCard label="Total Alerts (Full Set)" value={summary.totalAlerts} loading={alertsQuery.isLoading} accent="slate" />
        <MetricCard label="Critical Indicators" value={bySeverity.CRITICAL ?? 0} loading={alertsQuery.isLoading} accent="red" sublabel="Non-emergency heuristic" />
        <MetricCard label="High Priority" value={bySeverity.HIGH ?? 0} loading={alertsQuery.isLoading} accent="amber" />
        <MetricCard label="Medium Priority" value={bySeverity.MEDIUM ?? 0} loading={alertsQuery.isLoading} accent="blue" />
        <MetricCard label="Low / Info" value={(bySeverity.LOW ?? 0) + (bySeverity.INFO ?? 0)} loading={alertsQuery.isLoading} accent="teal" />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        <Card className="xl:col-span-2">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h2 className="text-sm font-semibold text-nexus-text">Alert Indicator Queue</h2>
            <span className="text-xs text-nexus-muted tabular-nums">
              Filtered: {formatNumber(summary.filteredCount ?? 0)}
            </span>
          </div>
          <DataTable
            loading={alertsQuery.isLoading}
            rows={rows}
            rowKey={(r) => r.alertId}
            emptyTitle="No alerts match active filters"
            columns={[
              {
                key: 'severity',
                label: 'Severity',
                render: (r) => <Badge variant={severityBadgeVariant(r.severity)}>{r.severity}</Badge>
              },
              {
                key: 'alertType',
                label: 'Category',
                render: (r) => <span className="text-xs font-medium">{r.alertType.replaceAll('_', ' ')}</span>
              },
              {
                key: 'region',
                label: 'District / Trade',
                render: (r) => (
                  <button
                    type="button"
                    onClick={() => setSelected(r)}
                    className={`text-left hover:underline ${activeAlert?.alertId === r.alertId ? 'text-nexus-primary font-semibold' : 'text-nexus-text'}`}
                  >
                    <div>{r.district || r.districtId}</div>
                    <div className="text-[11px] text-nexus-muted">{r.tradeName || r.tradeId}</div>
                  </button>
                )
              },
              { key: 'reportingPeriod', label: 'Period', render: (r) => formatPeriod(r.reportingPeriod) },
              {
                key: 'supplyScenario',
                label: 'Supply Basis',
                render: (r) => <SupplyScenarioIndicator scenario={r.supplyScenario} source={r.supplySource} />
              }
            ]}
          />
          <Pagination pagination={pagination} onPageChange={setPage} />
        </Card>

        <Card className="flex flex-col">
          <h2 className="text-sm font-semibold text-nexus-text flex items-center gap-1.5 mb-3">
            <AlertTriangle className="h-4 w-4 text-nexus-warning" aria-hidden="true" />
            Alert Detail Panel
          </h2>
          {!activeAlert ? (
            <EmptyState title="Select an alert" description="Choose a row to inspect supporting metadata and rationale." />
          ) : (
            <div className="space-y-3 text-xs flex-1 flex flex-col">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={severityBadgeVariant(activeAlert.severity)}>{activeAlert.severity}</Badge>
                <Badge variant="neutral">{activeAlert.alertType.replaceAll('_', ' ')}</Badge>
                {activeAlert.isSynthetic && <Badge variant="warning">Synthetic</Badge>}
                {activeAlert.isRetrospective && <Badge variant="neutral">Retrospective</Badge>}
              </div>

              <div>
                <div className="text-sm font-semibold text-nexus-text">
                  {activeAlert.district || activeAlert.districtId} · {activeAlert.tradeName || activeAlert.tradeId}
                </div>
                <div className="text-nexus-muted">{activeAlert.sectorName || activeAlert.sectorId} · ID: <code>{activeAlert.alertId}</code></div>
              </div>

              <div className="p-3 rounded-md bg-slate-50 border border-nexus-border leading-relaxed text-nexus-text">
                {activeAlert.explanation}
              </div>

              <dl className="space-y-1.5 border-t border-nexus-border pt-2.5">
                <div className="flex justify-between gap-2"><dt className="text-nexus-muted">Real-World Emergency</dt><dd className="font-medium">{String(activeAlert.isVerifiedRealWorldEmergency ?? false)}</dd></div>
                <div className="flex justify-between gap-2"><dt className="text-nexus-muted">Alert Basis</dt><dd className="font-medium">{activeAlert.alertBasis || '—'}</dd></div>
                <div className="flex justify-between gap-2"><dt className="text-nexus-muted">Supply Scenario</dt><dd className="font-medium text-right">{formatSupplyScenario(activeAlert.supplyScenario)}</dd></div>
                <div className="flex justify-between gap-2"><dt className="text-nexus-muted">Supply Source</dt><dd className="font-medium text-right">{formatSupplySource(activeAlert.supplySource)}</dd></div>
                <div className="flex justify-between gap-2"><dt className="text-nexus-muted">Period</dt><dd className="font-medium">{formatPeriod(activeAlert.reportingPeriod)}</dd></div>
              </dl>

              {activeAlert.recommendedNextAction && (
                <div className="p-2.5 rounded bg-blue-50/70 border border-blue-200 text-blue-950">
                  <div className="font-semibold text-[11px] mb-0.5">Suggested Review Step</div>
                  <div>{activeAlert.recommendedNextAction}</div>
                </div>
              )}

              <div className="mt-auto pt-3 border-t border-nexus-border flex flex-col gap-1.5">
                <Link
                  to={`/skill-gaps?stateId=${encodeURIComponent(activeAlert.stateId || '')}&districtId=${encodeURIComponent(activeAlert.districtId || '')}&sectorId=${encodeURIComponent(activeAlert.sectorId || '')}&tradeId=${encodeURIComponent(activeAlert.tradeId || '')}`}
                  className="inline-flex items-center justify-between px-3 py-1.5 rounded-md bg-slate-50 hover:bg-blue-50 hover:text-nexus-primary border border-nexus-border font-medium"
                >
                  Open Skill-Gap View <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
                <Link
                  to={`/forecasting?stateId=${encodeURIComponent(activeAlert.stateId || '')}&districtId=${encodeURIComponent(activeAlert.districtId || '')}&sectorId=${encodeURIComponent(activeAlert.sectorId || '')}&tradeId=${encodeURIComponent(activeAlert.tradeId || '')}`}
                  className="inline-flex items-center justify-between px-3 py-1.5 rounded-md bg-slate-50 hover:bg-blue-50 hover:text-nexus-primary border border-nexus-border font-medium"
                >
                  Inspect Forecast <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

export default AlertsPage;
