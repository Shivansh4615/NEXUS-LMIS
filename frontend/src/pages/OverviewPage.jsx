import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import { AlertTriangle, ArrowRight, Lightbulb } from 'lucide-react';
import { useFilters } from '../context/FilterContext.jsx';
import {
  fetchAlerts,
  fetchOverview,
  fetchRecommendations,
  fetchSectors,
  fetchShortages
} from '../services/lmisService.js';
import { normalizeApiError } from '../utils/errors.js';
import { formatNumber, formatPeriod, formatSupplyScenario } from '../utils/formatters.js';
import {
  ChartCard,
  DataDisclosureBanner,
  FreshnessBadge,
  MetricCard,
  PageHeader
} from '../components/dashboard/DashboardWidgets.jsx';
import { FilterBar } from '../components/dashboard/FilterBar.jsx';
import { EmptyState, ErrorState } from '../components/feedback/Feedback.jsx';
import { Badge, Card } from '../components/ui/Primitives.jsx';

function CustomTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-white border border-nexus-border rounded-md shadow-md px-3 py-2 text-xs">
      <div className="font-semibold text-nexus-text mb-1">{formatPeriod(label, label)}</div>
      {payload.map((entry) => (
        <div key={entry.dataKey} className="flex items-center justify-between gap-4 py-0.5">
          <span className="flex items-center gap-1.5 text-nexus-muted">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: entry.color }} />
            {entry.name}
          </span>
          <span className="font-semibold text-nexus-text tabular-nums">{formatNumber(entry.value)}</span>
        </div>
      ))}
    </div>
  );
}

export function OverviewPage() {
  const { analyticsParams } = useFilters();
  const queryClient = useQueryClient();

  const overviewQuery = useQuery({
    queryKey: ['overview', analyticsParams],
    queryFn: ({ signal }) => fetchOverview(analyticsParams, signal),
    staleTime: 2 * 60 * 1000
  });

  const sectorsQuery = useQuery({
    queryKey: ['sectors-chart', analyticsParams],
    queryFn: ({ signal }) => fetchSectors({ ...analyticsParams, limit: 15 }, signal),
    staleTime: 2 * 60 * 1000
  });

  const shortagesQuery = useQuery({
    queryKey: ['shortages-preview', analyticsParams],
    queryFn: ({ signal }) => fetchShortages({ ...analyticsParams, basis: 'observed', limit: 6 }, signal),
    staleTime: 2 * 60 * 1000
  });

  const alertsQuery = useQuery({
    queryKey: ['alerts-preview', analyticsParams],
    queryFn: ({ signal }) => fetchAlerts({ ...analyticsParams, limit: 3 }, signal),
    staleTime: 2 * 60 * 1000
  });

  const recsQuery = useQuery({
    queryKey: ['recs-preview', analyticsParams],
    queryFn: ({ signal }) => fetchRecommendations({ ...analyticsParams, limit: 3 }, signal),
    staleTime: 2 * 60 * 1000
  });

  const handleRefresh = () => {
    queryClient.invalidateQueries({ queryKey: ['overview'] });
    queryClient.invalidateQueries({ queryKey: ['sectors-chart'] });
    queryClient.invalidateQueries({ queryKey: ['shortages-preview'] });
    queryClient.invalidateQueries({ queryKey: ['alerts-preview'] });
    queryClient.invalidateQueries({ queryKey: ['recs-preview'] });
  };

  const data = overviewQuery.data?.data;
  const metrics = data?.metrics || {};
  const counts = data?.counts || {};
  const timeSeries = data?.timeSeries || [];
  const sectorData = (sectorsQuery.data?.data?.items || []).map((s) => ({
    name: s.name,
    vacancies: s.metrics?.jobDemandVacancies ?? 0,
    seats: s.metrics?.trainingSeatsAvailable ?? 0
  }));
  const shortageBars = (shortagesQuery.data?.data?.items || []).map((item) => ({
    label: `${item.district || item.districtId} · ${item.tradeName || item.tradeId}`,
    gap: item.absoluteGap ?? 0,
    demand: item.demandVacancies ?? 0,
    supply: item.comparableAvailableSupply ?? 0
  }));

  const isLoading = overviewQuery.isLoading;
  const isRefreshing = overviewQuery.isFetching || sectorsQuery.isFetching || shortagesQuery.isFetching;
  const latestPeriod = timeSeries.length > 0 ? timeSeries[timeSeries.length - 1].reportingPeriod : null;
  const firstPeriod = timeSeries.length > 0 ? timeSeries[0].reportingPeriod : null;
  const periodLabel = firstPeriod && latestPeriod
    ? `${formatPeriod(firstPeriod)} – ${formatPeriod(latestPeriod)}`
    : 'Jan 2025 – Jun 2026';

  return (
    <div>
      <PageHeader
        title="Labour Market Overview"
        subtitle="Integrated demand, training capacity, and comparable supply indicators across covered pilot districts."
        meta={<FreshnessBadge generatedAt={overviewQuery.data?.meta?.generatedAt} />}
        onRefresh={handleRefresh}
        refreshing={isRefreshing}
      />

      <DataDisclosureBanner
        provenance={data?.dataProvenance}
        districtsCount={counts.districts ?? 12}
        periodLabel={periodLabel}
      />

      <FilterBar showPeriodRange />

      {overviewQuery.isError && (
        <div className="mb-5">
          <ErrorState
            title="Failed to load overview analytics"
            message={normalizeApiError(overviewQuery.error).message}
            onRetry={() => overviewQuery.refetch()}
          />
        </div>
      )}

      {/* KPI Grid — strictly separated metrics, zero summed overlapping categories */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
        <MetricCard
          label="Job Demand Vacancies"
          value={metrics.jobDemandVacancies}
          unit="vacancies"
          period={periodLabel}
          tooltip="Sum of vacancyCount from job_postings (expiryDate unavailable; flow vs open stock unverified)."
          loading={isLoading}
          accent="blue"
        />
        <MetricCard
          label="Available Job Seekers (Cumulative Rows)"
          value={metrics.availableJobSeekers}
          unit="row-months"
          sublabel="Aggregate snapshot metric (not unique people)"
          tooltip="Separated from certified candidates, graduates, actively seeking, and employed workers. Do not interpret monthly summed stocks as unique individuals."
          loading={isLoading}
          accent="teal"
        />
        <MetricCard
          label="Training Seats Available"
          value={metrics.trainingSeatsAvailable}
          unit="seats"
          period={periodLabel}
          tooltip="Reported available training seats from training_capacity records."
          loading={isLoading}
          accent="slate"
        />
        <MetricCard
          label="Training Enrollments"
          value={metrics.trainingEnrolled}
          unit="enrolled"
          period={periodLabel}
          tooltip="Total enrolled candidates reported across training centres in selected period."
          loading={isLoading}
          accent="blue"
        />
        <MetricCard
          label="Training Completions"
          value={metrics.trainingCompleted}
          unit="completed"
          period={periodLabel}
          tooltip="Candidates who completed training programmes in selected period."
          loading={isLoading}
          accent="teal"
        />
        <MetricCard
          label="Training Placements"
          value={metrics.trainingPlacements}
          unit="placed"
          period={periodLabel}
          tooltip="Observed placement count reported by training centres."
          loading={isLoading}
          accent="green"
        />
        <MetricCard
          label="Potential Shortage Indicators"
          value={shortagesQuery.data?.data?.summary?.totalShortages}
          unit="district-trades"
          sublabel="Heuristic mismatch (non-verified)"
          tooltip="District-sector-trade pairs where latest demand exceeds comparable available job seekers."
          loading={shortagesQuery.isLoading}
          accent="amber"
        />
        <MetricCard
          label="Covered Districts"
          value={counts.districts}
          unit="districts"
          sublabel={`${counts.sectors ?? '—'} sectors · ${counts.trades ?? '—'} trades`}
          tooltip="Number of pilot districts matching the active filter scope (Punjab, Haryana, Delhi)."
          loading={isLoading}
          accent="slate"
        />
      </div>

      {/* Primary Charts */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 mb-6">
        <ChartCard
          title="Historical Job Demand Trend"
          subtitle="Monthly jobVacanciesCount from historical_demand (missing months never zero-filled)"
          description="Line chart of monthly job vacancies over the selected reporting period."
          loading={isLoading}
        >
          {timeSeries.length === 0 ? (
            <EmptyState title="No historical observations" description="Adjust filters to view monthly demand trends." />
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={timeSeries} margin={{ top: 8, right: 16, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="reportingPeriod" tickFormatter={(v) => formatPeriod(v)} tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                <Tooltip content={<CustomTooltip />} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Line
                  type="monotone"
                  dataKey="jobDemandVacancies"
                  name="Job Vacancies"
                  stroke="#2563EB"
                  strokeWidth={2.2}
                  dot={{ r: 2.5 }}
                  activeDot={{ r: 5 }}
                />
                <Line
                  type="monotone"
                  dataKey="trainingSeatsAvailable"
                  name="Training Seats"
                  stroke="#0D9488"
                  strokeWidth={2}
                  dot={{ r: 2 }}
                />
              </LineChart>
            </ResponsiveContainer>
          )}
        </ChartCard>

        <ChartCard
          title="Demand vs Training Seats by Sector"
          subtitle="Sector-level comparison (vacancies flow vs available seats capacity)"
          description="Bar chart comparing job demand vacancies against training seats for each pilot sector."
          loading={sectorsQuery.isLoading}
        >
          {sectorData.length === 0 ? (
            <EmptyState title="No sector data" />
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={sectorData} margin={{ top: 8, right: 16, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                <Tooltip content={<CustomTooltip />} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="vacancies" name="Job Vacancies" fill="#2563EB" radius={[4, 4, 0, 0]} />
                <Bar dataKey="seats" name="Training Seats" fill="#0D9488" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </ChartCard>
      </div>

      {/* Top Shortage Indicators + Alerts & Recommendations Previews */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        <ChartCard
          title="Top Potential Shortage Indicators"
          subtitle="Ranked district-trade heuristic mismatches (latest observed period)"
          description="Horizontal bar chart of top district-trade potential shortages."
          loading={shortagesQuery.isLoading}
          height="h-80"
          actions={
            <Link to="/skill-gaps" className="text-xs font-medium text-nexus-primary hover:underline inline-flex items-center gap-1">
              Full analysis <ArrowRight className="h-3 w-3" />
            </Link>
          }
        >
          {shortageBars.length === 0 ? (
            <EmptyState title="No shortage indicators" />
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={shortageBars} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis type="number" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis type="category" dataKey="label" width={140} tick={{ fontSize: 10, fill: '#475569' }} />
                <Tooltip content={<CustomTooltip />} />
                <Bar dataKey="gap" name="Mismatch Indicator (vac − seekers)" fill="#DC2626" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </ChartCard>

        <Card className="flex flex-col">
          <div className="flex items-start justify-between gap-2 mb-3">
            <div>
              <h2 className="text-sm font-semibold text-nexus-text flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4 text-nexus-warning" aria-hidden="true" />
                Indicator Alerts Preview
              </h2>
              <p className="text-xs text-nexus-muted mt-0.5">
                Synthetic heuristic indicators — not verified real-world emergencies.
              </p>
            </div>
            <Badge variant="neutral">Day 11</Badge>
          </div>
          <div className="flex-1 space-y-2.5">
            {(alertsQuery.data?.data?.items || []).slice(0, 3).map((alert) => (
              <div key={alert.alertId} className="p-3 rounded-md border border-nexus-border bg-slate-50/60 text-xs">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <Badge variant={alert.severity === 'CRITICAL' ? 'danger' : alert.severity === 'HIGH' ? 'warning' : 'neutral'}>
                    {alert.severity}
                  </Badge>
                  <span className="text-[10px] text-nexus-muted uppercase">{alert.alertType.replaceAll('_', ' ')}</span>
                </div>
                <p className="font-medium text-nexus-text">
                  {alert.district || alert.districtId} · {alert.tradeName || alert.tradeId}
                </p>
                <p className="text-nexus-muted mt-0.5 line-clamp-2">{alert.explanation}</p>
                <div className="mt-1.5 text-[10px] text-slate-500">
                  {formatSupplyScenario(alert.supplyScenario)} · {alert.isRetrospective ? 'Retrospective' : 'Current'}
                </div>
              </div>
            ))}
            {!alertsQuery.isLoading && !(alertsQuery.data?.data?.items || []).length && (
              <EmptyState title="No alerts match filters" />
            )}
          </div>
        </Card>

        <Card className="flex flex-col">
          <div className="flex items-start justify-between gap-2 mb-3">
            <div>
              <h2 className="text-sm font-semibold text-nexus-text flex items-center gap-1.5">
                <Lightbulb className="h-4 w-4 text-nexus-intelligence" aria-hidden="true" />
                Advisory Recommendations
              </h2>
              <p className="text-xs text-nexus-muted mt-0.5">
                Advisory only — requires human planner review.
              </p>
            </div>
            <Badge variant="neutral">Day 11</Badge>
          </div>
          <div className="flex-1 space-y-2.5">
            {(recsQuery.data?.data?.items || []).slice(0, 3).map((rec) => (
              <div key={rec.recommendationId} className="p-3 rounded-md border border-nexus-border bg-slate-50/60 text-xs">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <Badge variant={rec.priority === 'CRITICAL' ? 'danger' : rec.priority === 'HIGH' ? 'warning' : 'intelligence'}>
                    {rec.priority}
                  </Badge>
                  <span className="text-[10px] font-medium text-nexus-muted">
                    {rec.estimatedAdditionalSeats !== null
                      ? `${formatNumber(rec.estimatedAdditionalSeats)} cond. gross seats`
                      : 'Qualitative review'}
                  </span>
                </div>
                <p className="font-medium text-nexus-text">
                  {rec.district || rec.districtId} · {rec.tradeName || rec.tradeId}
                </p>
                <p className="text-nexus-muted mt-0.5 line-clamp-2">{rec.explanation}</p>
                <div className="mt-1.5 text-[10px] text-slate-500">
                  Gross equivalent (in-flight cohorts not netted) · {formatSupplyScenario(rec.supplyScenario)}
                </div>
              </div>
            ))}
            {!recsQuery.isLoading && !(recsQuery.data?.data?.items || []).length && (
              <EmptyState title="No recommendations match filters" />
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}

export default OverviewPage;
