import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Download, Lightbulb, ShieldCheck } from 'lucide-react';
import { useFilters } from '../context/FilterContext.jsx';
import { fetchRecommendations } from '../services/lmisService.js';
import { buildCsvDocument, triggerCsvDownload } from '../utils/csvExport.js';
import { normalizeApiError } from '../utils/errors.js';
import { formatNumber, formatPercent, formatPeriod, formatSupplyScenario, formatSupplySource } from '../utils/formatters.js';
import {
  DataDisclosureBanner,
  FreshnessBadge,
  MetricCard,
  PageHeader,
  SupplyScenarioIndicator
} from '../components/dashboard/DashboardWidgets.jsx';
import { FilterBar } from '../components/dashboard/FilterBar.jsx';
import { EmptyState, ErrorState } from '../components/feedback/Feedback.jsx';
import { Button } from '../components/ui/Button.jsx';
import { DataTable, Pagination } from '../components/ui/DataTable.jsx';
import { Badge, Card, Select } from '../components/ui/Primitives.jsx';

const PRIORITY_OPTIONS = [
  { value: 'CRITICAL', label: 'Critical' },
  { value: 'HIGH', label: 'High' },
  { value: 'MEDIUM', label: 'Medium' },
  { value: 'LOW', label: 'Low' }
];

const ACTION_OPTIONS = [
  { value: 'EXPAND_TRAINING_CAPACITY', label: 'Expand Training Capacity' },
  { value: 'REVIEW_CAPACITY_UTILIZATION', label: 'Review Capacity Utilization' },
  { value: 'REVIEW_POTENTIAL_OVERSUPPLY', label: 'Review Potential Oversupply' },
  { value: 'PRIORITIZE_EMERGING_TRADE', label: 'Prioritize Emerging Trade' },
  { value: 'MONITOR_EMERGING_DEMAND', label: 'Monitor Emerging Demand' },
  { value: 'IMPROVE_DATA_COLLECTION', label: 'Improve Data Collection' }
];

function priorityBadge(p) {
  if (p === 'CRITICAL') return 'danger';
  if (p === 'HIGH') return 'warning';
  if (p === 'MEDIUM') return 'primary';
  return 'neutral';
}

export function RecommendationsPage() {
  const { analyticsParams } = useFilters();
  const [priority, setPriority] = useState('');
  const [proposedAction, setProposedAction] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(null);

  const queryParams = {
    ...analyticsParams,
    priority: priority || undefined,
    proposedAction: proposedAction || undefined,
    page,
    limit: 15
  };

  const recsQuery = useQuery({
    queryKey: ['recommendations-workspace', queryParams],
    queryFn: ({ signal }) => fetchRecommendations(queryParams, signal),
    placeholderData: (prev) => prev,
    staleTime: 2 * 60 * 1000
  });

  const summary = recsQuery.data?.data?.summary || {};
  const rows = recsQuery.data?.data?.items || [];
  const pagination = recsQuery.data?.data?.pagination;
  const active = selected && rows.find((r) => r.recommendationId === selected.recommendationId) ? selected : rows[0] || null;

  const handleExportCurrentPage = () => {
    const csv = buildCsvDocument(
      [
        { label: 'recommendationId', key: 'recommendationId' },
        { label: 'priority', key: 'priority' },
        { label: 'proposedAction', key: 'proposedAction' },
        { label: 'state', key: 'state' },
        { label: 'district', key: 'district' },
        { label: 'sector', key: 'sectorName' },
        { label: 'trade', key: 'tradeName' },
        { label: 'reportingPeriod', key: 'reportingPeriod' },
        { label: 'estimatedGap', key: 'estimatedGap' },
        { label: 'estimatedAdditionalSeats', key: 'estimatedAdditionalSeats' },
        { label: 'seatEstimateType', key: 'seatEstimateType' },
        { label: 'supplyScenario', key: 'supplyScenario' },
        { label: 'supplySource', key: 'supplySource' },
        { label: 'isSynthetic', key: 'isSynthetic' },
        { label: 'advisoryOnly', key: 'advisoryOnly' },
        { label: 'requiresHumanPlannerReview', key: 'requiresHumanPlannerReview' },
        { label: 'assumptions', value: (r) => (r.assumptions || []).join(' | ') }
      ],
      rows
    );
    triggerCsvDownload(`nexus-recommendations-page-${page}.csv`, csv);
  };

  return (
    <div>
      <PageHeader
        title="Training Recommendations"
        subtitle="Advisory decision-support outputs showing conditional gross seat equivalents (never official training allocations)."
        meta={<FreshnessBadge generatedAt={recsQuery.data?.meta?.generatedAt} />}
        onRefresh={() => recsQuery.refetch()}
        refreshing={recsQuery.isFetching}
        actions={
          <Button
            variant="secondary"
            size="sm"
            disabled={!rows.length}
            onClick={handleExportCurrentPage}
            title="Exports currently displayed page with CSV formula-injection escaping"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Export Current Page (CSV)
          </Button>
        }
      />

      <DataDisclosureBanner provenance={recsQuery.data?.data?.dataProvenance} />

      <div className="mb-5 flex items-start gap-2.5 px-4 py-2.5 rounded-lg border border-teal-200 bg-teal-50/70 text-xs text-teal-950">
        <ShieldCheck className="h-4 w-4 text-nexus-intelligence shrink-0 mt-0.5" aria-hidden="true" />
        <span>
          <strong>Advisory Only — Human Planner Review Required.</strong> Numerical estimates are <em>conditional gross seat equivalents</em> computed from observed completion (<code>÷ enrolled</code>) × placement (<code>÷ completed</code>) yield. They <strong>do not net out in-flight enrolled cohorts</strong> or batch lead time.
        </span>
      </div>

      <FilterBar showPeriodRange={false} />

      <div className="mb-5 bg-white border border-nexus-border rounded-lg p-3 shadow-card flex flex-wrap gap-3">
        <div className="w-full sm:w-48">
          <Select
            id="rec-priority"
            label="Priority"
            placeholder="All priorities"
            options={PRIORITY_OPTIONS}
            value={priority}
            onChange={(e) => {
              setPriority(e.target.value);
              setPage(1);
            }}
          />
        </div>
        <div className="w-full sm:w-64">
          <Select
            id="rec-action"
            label="Proposed Action"
            placeholder="All actions"
            options={ACTION_OPTIONS}
            value={proposedAction}
            onChange={(e) => {
              setProposedAction(e.target.value);
              setPage(1);
            }}
          />
        </div>
      </div>

      {recsQuery.isError && (
        <div className="mb-5">
          <ErrorState message={normalizeApiError(recsQuery.error).message} onRetry={() => recsQuery.refetch()} />
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 mb-6">
        <MetricCard label="Total Recommendations" value={summary.totalRecommendations} loading={recsQuery.isLoading} accent="slate" />
        <MetricCard label="Expand Capacity" value={summary.byAction?.EXPAND_TRAINING_CAPACITY ?? 0} loading={recsQuery.isLoading} accent="red" sublabel="Conditional gross review" />
        <MetricCard label="Review Oversupply" value={summary.byAction?.REVIEW_POTENTIAL_OVERSUPPLY ?? 0} loading={recsQuery.isLoading} accent="teal" />
        <MetricCard label="Monitor / Other" value={(summary.byAction?.MONITOR_EMERGING_DEMAND ?? 0) + (summary.byAction?.REVIEW_CAPACITY_UTILIZATION ?? 0) + (summary.byAction?.IMPROVE_DATA_COLLECTION ?? 0)} loading={recsQuery.isLoading} accent="blue" />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        <Card className="xl:col-span-2">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h2 className="text-sm font-semibold text-nexus-text">Recommendation Queue</h2>
            <span className="text-xs text-nexus-muted tabular-nums">
              Filtered: {formatNumber(summary.filteredCount ?? 0)} · Export scope: current page
            </span>
          </div>
          <DataTable
            loading={recsQuery.isLoading}
            rows={rows}
            rowKey={(r) => r.recommendationId}
            emptyTitle="No recommendations match active filters"
            columns={[
              { key: 'priority', label: 'Priority', render: (r) => <Badge variant={priorityBadge(r.priority)}>{r.priority}</Badge> },
              {
                key: 'district',
                label: 'District / Trade',
                render: (r) => (
                  <button
                    type="button"
                    onClick={() => setSelected(r)}
                    className={`text-left hover:underline ${active?.recommendationId === r.recommendationId ? 'text-nexus-primary font-semibold' : 'text-nexus-text'}`}
                  >
                    <div>{r.district || r.districtId}</div>
                    <div className="text-[11px] text-nexus-muted">{r.tradeName || r.tradeId}</div>
                  </button>
                )
              },
              { key: 'proposedAction', label: 'Action', render: (r) => <span className="text-xs">{r.proposedAction.replaceAll('_', ' ')}</span> },
              { key: 'estimatedGap', label: 'Mismatch', align: 'right', render: (r) => formatNumber(r.estimatedGap) },
              {
                key: 'estimatedAdditionalSeats',
                label: 'Cond. Gross Seats',
                align: 'right',
                render: (r) =>
                  r.estimatedAdditionalSeats !== null && r.estimatedAdditionalSeats !== undefined
                    ? formatNumber(r.estimatedAdditionalSeats)
                    : 'Qualitative'
              },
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
            <Lightbulb className="h-4 w-4 text-nexus-intelligence" aria-hidden="true" />
            Recommendation Detail
          </h2>
          {!active ? (
            <EmptyState title="Select a recommendation" />
          ) : (
            <div className="space-y-3 text-xs flex-1 flex flex-col">
              <div className="flex flex-wrap gap-1.5">
                <Badge variant={priorityBadge(active.priority)}>{active.priority}</Badge>
                <Badge variant="intelligence">Advisory Only</Badge>
                {active.isSynthetic && <Badge variant="warning">Synthetic</Badge>}
              </div>

              <div>
                <div className="text-sm font-semibold text-nexus-text">
                  {active.district || active.districtId} · {active.tradeName || active.tradeId}
                </div>
                <div className="text-nexus-muted">{active.sectorName || active.sectorId} · {formatPeriod(active.reportingPeriod)} · <code>{active.recommendationId}</code></div>
              </div>

              <p className="p-3 rounded-md bg-slate-50 border border-nexus-border leading-relaxed text-nexus-text">
                {active.explanation}
              </p>

              <dl className="grid grid-cols-2 gap-2 text-[11px]">
                <div className="p-2 rounded border border-nexus-border"><dt className="text-nexus-muted">Demand</dt><dd className="font-semibold tabular-nums">{formatNumber(active.currentDemand)}</dd></div>
                <div className="p-2 rounded border border-nexus-border"><dt className="text-nexus-muted">Comparable Supply</dt><dd className="font-semibold tabular-nums">{formatNumber(active.comparableCandidateSupply)}</dd></div>
                <div className="p-2 rounded border border-nexus-border"><dt className="text-nexus-muted">Existing Seats</dt><dd className="font-semibold tabular-nums">{formatNumber(active.existingTrainingCapacity)}</dd></div>
                <div className="p-2 rounded border border-nexus-border"><dt className="text-nexus-muted">Cond. Gross Seats</dt><dd className="font-semibold tabular-nums">{active.estimatedAdditionalSeats !== null ? formatNumber(active.estimatedAdditionalSeats) : 'Qualitative'}</dd></div>
              </dl>

              <dl className="space-y-1.5 border-t border-nexus-border pt-2.5">
                <div className="flex justify-between gap-2"><dt className="text-nexus-muted">Completion Rate (÷ enrolled)</dt><dd className="font-medium tabular-nums">{active.supportingMetrics?.observedCompletionRate !== null && active.supportingMetrics?.observedCompletionRate !== undefined ? formatPercent(active.supportingMetrics.observedCompletionRate * 100, 2) : 'Unavailable'}</dd></div>
                <div className="flex justify-between gap-2"><dt className="text-nexus-muted">Placement Rate (÷ completed)</dt><dd className="font-medium tabular-nums">{active.supportingMetrics?.observedPlacementRate !== null && active.supportingMetrics?.observedPlacementRate !== undefined ? formatPercent(active.supportingMetrics.observedPlacementRate * 100, 2) : 'Unavailable'}</dd></div>
                <div className="flex justify-between gap-2"><dt className="text-nexus-muted">Effective Yield</dt><dd className="font-medium tabular-nums">{active.supportingMetrics?.effectiveYieldRate !== null && active.supportingMetrics?.effectiveYieldRate !== undefined ? formatPercent(active.supportingMetrics.effectiveYieldRate * 100, 2) : 'Unavailable'}</dd></div>
                <div className="flex justify-between gap-2"><dt className="text-nexus-muted">Nets Out In-Flight Cohorts</dt><dd className="font-medium">{String(active.supportingMetrics?.netsOutInFlightCohorts ?? false)}</dd></div>
                <div className="flex justify-between gap-2"><dt className="text-nexus-muted">Supply Scenario</dt><dd className="font-medium text-right">{formatSupplyScenario(active.supplyScenario)}</dd></div>
                <div className="flex justify-between gap-2"><dt className="text-nexus-muted">Supply Source</dt><dd className="font-medium text-right">{formatSupplySource(active.supplySource)}</dd></div>
              </dl>

              {(active.assumptions || []).length > 0 && (
                <div className="border-t border-nexus-border pt-2.5">
                  <div className="font-semibold text-nexus-text mb-1">Assumptions & Limitations</div>
                  <ul className="list-disc list-inside space-y-1 text-nexus-muted">
                    {active.assumptions.map((a, i) => <li key={i}>{a}</li>)}
                    {(active.dataLimitations || []).map((l, i) => <li key={`l-${i}`}>{l}</li>)}
                  </ul>
                </div>
              )}

              <div className="mt-auto pt-3 border-t border-nexus-border flex flex-col gap-1.5">
                <Link
                  to={`/forecasting?stateId=${encodeURIComponent(active.stateId || '')}&districtId=${encodeURIComponent(active.districtId || '')}&sectorId=${encodeURIComponent(active.sectorId || '')}&tradeId=${encodeURIComponent(active.tradeId || '')}`}
                  className="inline-flex items-center justify-between px-3 py-1.5 rounded-md bg-slate-50 hover:bg-blue-50 hover:text-nexus-primary border border-nexus-border font-medium"
                >
                  Open Forecast <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
                <Link
                  to={`/skill-gaps?stateId=${encodeURIComponent(active.stateId || '')}&districtId=${encodeURIComponent(active.districtId || '')}&sectorId=${encodeURIComponent(active.sectorId || '')}&tradeId=${encodeURIComponent(active.tradeId || '')}`}
                  className="inline-flex items-center justify-between px-3 py-1.5 rounded-md bg-slate-50 hover:bg-blue-50 hover:text-nexus-primary border border-nexus-border font-medium"
                >
                  Open Skill-Gap View <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

export default RecommendationsPage;
