import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import { Info } from 'lucide-react';
import { useFilters } from '../context/FilterContext.jsx';
import { fetchGaps, fetchOversupply, fetchShortages } from '../services/lmisService.js';
import { normalizeApiError } from '../utils/errors.js';
import { formatClassificationLabel, formatNumber, formatPeriod } from '../utils/formatters.js';
import {
  ChartCard,
  DataDisclosureBanner,
  FreshnessBadge,
  MetricCard,
  PageHeader,
  SupplyScenarioIndicator
} from '../components/dashboard/DashboardWidgets.jsx';
import { FilterBar } from '../components/dashboard/FilterBar.jsx';
import { EmptyState, ErrorState } from '../components/feedback/Feedback.jsx';
import { DataTable, Pagination } from '../components/ui/DataTable.jsx';
import { Badge, Card } from '../components/ui/Primitives.jsx';

export function SkillGapsPage() {
  const { analyticsParams, filters, updateFilters } = useFilters();
  const [tab, setTab] = useState('shortages');
  const [sortBy, setSortBy] = useState('prioritizationScore');
  const [page, setPage] = useState(1);

  const queryParams = {
    ...analyticsParams,
    basis: filters.basis,
    horizonMonths: filters.horizonMonths,
    sortBy,
    page,
    limit: 15
  };

  const gapQuery = useQuery({
    queryKey: ['skill-gaps', tab, queryParams],
    queryFn: ({ signal }) => {
      if (tab === 'shortages') return fetchShortages(queryParams, signal);
      if (tab === 'oversupply') return fetchOversupply(queryParams, signal);
      return fetchGaps(queryParams, signal);
    },
    placeholderData: (prev) => prev,
    staleTime: 2 * 60 * 1000
  });

  const rows = gapQuery.data?.data?.items || [];
  const summary = gapQuery.data?.data?.summary || {};
  const pagination = gapQuery.data?.data?.pagination;

  const chartData = rows.slice(0, 8).map((r) => ({
    label: `${r.district || r.districtId} · ${r.tradeName || r.tradeId}`,
    demand: r.demandVacancies ?? 0,
    supply: r.comparableAvailableSupply ?? 0,
    gap: r.absoluteGap ?? 0
  }));

  const handleSort = (key) => {
    setSortBy(key);
    setPage(1);
  };

  const handleTabChange = (nextTab) => {
    setTab(nextTab);
    setSortBy(nextTab === 'oversupply' ? 'absoluteGap' : 'prioritizationScore');
    setPage(1);
  };

  return (
    <div>
      <PageHeader
        title="Skill-Gap Intelligence"
        subtitle="Heuristic potential mismatch indicators comparing demand vacancies against comparable available job seekers."
        meta={<FreshnessBadge generatedAt={gapQuery.data?.meta?.generatedAt} />}
        onRefresh={() => gapQuery.refetch()}
        refreshing={gapQuery.isFetching}
        actions={
          <div className="flex items-center rounded-md border border-nexus-border bg-white p-0.5" role="group" aria-label="Gap basis">
            {[
              { value: 'observed', label: 'Observed' },
              { value: 'forecast', label: `Forecast (${filters.horizonMonths}m)` }
            ].map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  updateFilters({ basis: opt.value });
                  setPage(1);
                }}
                className={`px-3 py-1 text-xs font-medium rounded transition-colors ${
                  filters.basis === opt.value
                    ? 'bg-nexus-primary text-white'
                    : 'text-nexus-muted hover:text-nexus-text'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        }
      />

      <DataDisclosureBanner provenance={gapQuery.data?.data?.dataProvenance} />
      <FilterBar showBasis showHorizon={filters.basis === 'forecast'} showPeriodRange={false} />

      <div className="mb-5 flex items-start gap-2.5 px-4 py-2.5 rounded-lg border border-blue-200 bg-blue-50/70 text-xs text-blue-950">
        <Info className="h-4 w-4 text-nexus-primary shrink-0 mt-0.5" aria-hidden="true" />
        <span>
          <strong>Heuristic Potential Mismatch Indicator — Not a Verified Worker Shortage.</strong> Monthly <code>job_postings</code> lack <code>expiryDate</code>, so vacancy flow vs open stock is unverified against point-in-time available job seekers. Genuine zero supply is displayed as <code>0</code>; missing data is displayed as <code>Unavailable</code>.
        </span>
      </div>

      {gapQuery.isError && (
        <div className="mb-5">
          <ErrorState message={normalizeApiError(gapQuery.error).message} onRetry={() => gapQuery.refetch()} />
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <MetricCard
          label="Basis"
          value={filters.basis === 'forecast' ? `Forecast (${filters.horizonMonths}m)` : 'Observed'}
          sublabel={filters.basis === 'forecast' ? 'Constant-supply assumption' : 'Same-period or explicit fallback'}
          accent="blue"
        />
        <MetricCard
          label={tab === 'oversupply' ? 'Potential Oversupply Pairs' : tab === 'shortages' ? 'Potential Shortage Pairs' : 'Total Evaluated Pairs'}
          value={tab === 'oversupply' ? summary.totalOversupply : tab === 'shortages' ? summary.totalShortages : summary.totalEvaluated}
          loading={gapQuery.isLoading}
          accent="amber"
        />
        <MetricCard
          label="Severe Indicator Count"
          value={summary.severeCount ?? summary.classificationCounts?.severe_shortage ?? null}
          loading={gapQuery.isLoading}
          accent="red"
          sublabel="Heuristic threshold"
        />
        <MetricCard
          label="Verified Real-World Shortages"
          value="No (0 verified)"
          sublabel="Pilot synthetic indicator only"
          accent="slate"
        />
      </div>

      <div className="mb-6">
        <ChartCard
          title="Demand vs Comparable Available Job Seekers"
          subtitle="Top items on current view (values calculated strictly server-side)"
          loading={gapQuery.isLoading}
          height="h-80"
        >
          {chartData.length === 0 ? (
            <EmptyState title="No gap records match active filters" />
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} layout="vertical" margin={{ top: 4, right: 16, left: 10, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis type="number" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis type="category" dataKey="label" width={155} tick={{ fontSize: 10, fill: '#475569' }} />
                <Tooltip formatter={(val) => formatNumber(val)} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="demand" name="Job Vacancies" fill="#2563EB" radius={[0, 3, 3, 0]} />
                <Bar dataKey="supply" name="Available Job Seekers" fill="#0D9488" radius={[0, 3, 3, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </ChartCard>
      </div>

      <Card>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-md" role="tablist" aria-label="Skill gap views">
            {[
              { id: 'shortages', label: 'Potential Shortages' },
              { id: 'oversupply', label: 'Potential Oversupply' },
              { id: 'all', label: 'All Evaluated' }
            ].map((t) => (
              <button
                key={t.id}
                role="tab"
                type="button"
                aria-selected={tab === t.id}
                onClick={() => handleTabChange(t.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors ${
                  tab === t.id ? 'bg-white text-nexus-text shadow-sm' : 'text-nexus-muted hover:text-nexus-text'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <span className="text-xs text-nexus-muted">
            Rankings computed server-side before pagination
          </span>
        </div>

        <DataTable
          loading={gapQuery.isLoading}
          rows={rows}
          rowKey={(r) => `${r.districtId}-${r.sectorId}-${r.tradeId}`}
          sortBy={sortBy}
          onSort={handleSort}
          columns={[
            {
              key: 'district',
              label: 'District / Trade',
              render: (r) => (
                <div>
                  <div className="font-medium text-nexus-text">{r.district || r.districtId}</div>
                  <div className="text-[11px] text-nexus-muted">{r.tradeName || r.tradeId} · {r.sectorName || r.sectorId}</div>
                </div>
              )
            },
            { key: 'reportingPeriod', label: 'Period', render: (r) => formatPeriod(r.reportingPeriod) },
            { key: 'demandVacancies', label: 'Vacancies', align: 'right', render: (r) => formatNumber(r.demandVacancies) },
            { key: 'comparableAvailableSupply', label: 'Seekers', align: 'right', render: (r) => formatNumber(r.comparableAvailableSupply) },
            {
              key: 'absoluteGap',
              label: 'Mismatch',
              align: 'right',
              sortable: true,
              sortKey: 'absoluteGap',
              render: (r) => (
                <span className={`font-semibold ${r.absoluteGap > 0 ? 'text-nexus-danger' : r.absoluteGap < 0 ? 'text-nexus-intelligence' : 'text-nexus-text'}`}>
                  {formatNumber(r.absoluteGap)}
                </span>
              )
            },
            {
              key: 'classification',
              label: 'Indicator',
              render: (r) => (
                <Badge
                  variant={
                    r.classification === 'severe_shortage'
                      ? 'danger'
                      : r.classification?.includes('shortage')
                      ? 'warning'
                      : r.classification?.includes('oversupply')
                      ? 'intelligence'
                      : 'neutral'
                  }
                >
                  {formatClassificationLabel(r.classification)}
                </Badge>
              )
            },
            {
              key: 'supplyScenario',
              label: 'Supply Assumption',
              render: (r) => (
                <SupplyScenarioIndicator
                  scenario={r.supplyScenario}
                  source={r.supportingMetrics?.supplySource}
                  periodAligned={r.measurementCompatibility?.periodAligned}
                />
              )
            },
            {
              key: 'prioritizationScore',
              label: 'Heuristic Score',
              align: 'right',
              sortable: true,
              sortKey: 'prioritizationScore',
              render: (r) => (r.prioritizationScore !== null && r.prioritizationScore !== undefined ? r.prioritizationScore.toFixed(1) : 'Unavailable')
            }
          ]}
        />
        <Pagination pagination={pagination} onPageChange={setPage} />
      </Card>
    </div>
  );
}

export default SkillGapsPage;
