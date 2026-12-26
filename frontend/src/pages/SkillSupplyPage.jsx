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
import { fetchOverview, fetchSectors } from '../services/lmisService.js';
import { normalizeApiError } from '../utils/errors.js';
import { formatNumber, formatPercent } from '../utils/formatters.js';
import {
  ChartCard,
  DataDisclosureBanner,
  FreshnessBadge,
  MetricCard,
  PageHeader
} from '../components/dashboard/DashboardWidgets.jsx';
import { FilterBar } from '../components/dashboard/FilterBar.jsx';
import { EmptyState, ErrorState } from '../components/feedback/Feedback.jsx';

export function SkillSupplyPage() {
  const { analyticsParams } = useFilters();

  const overviewQuery = useQuery({
    queryKey: ['supply-overview', analyticsParams],
    queryFn: ({ signal }) => fetchOverview(analyticsParams, signal),
    staleTime: 2 * 60 * 1000
  });

  const sectorsQuery = useQuery({
    queryKey: ['supply-sectors', analyticsParams],
    queryFn: ({ signal }) => fetchSectors({ ...analyticsParams, limit: 15 }, signal),
    staleTime: 2 * 60 * 1000
  });

  const m = overviewQuery.data?.data?.metrics || {};
  const counts = overviewQuery.data?.data?.counts || {};

  // Compatible funnel rates strictly within training_capacity totals (never mixing candidate pools)
  const utilizationRate =
    typeof m.trainingSeatsAvailable === 'number' && m.trainingSeatsAvailable > 0 && typeof m.trainingEnrolled === 'number'
      ? (m.trainingEnrolled / m.trainingSeatsAvailable) * 100
      : null;
  const completionRate =
    typeof m.trainingEnrolled === 'number' && m.trainingEnrolled > 0 && typeof m.trainingCompleted === 'number'
      ? (m.trainingCompleted / m.trainingEnrolled) * 100
      : null;
  const placementRate =
    typeof m.trainingCompleted === 'number' && m.trainingCompleted > 0 && typeof m.trainingPlacements === 'number'
      ? (m.trainingPlacements / m.trainingCompleted) * 100
      : null;

  const supplyPoolChart = [
    { category: 'Available Job Seekers', count: m.availableJobSeekers ?? 0 },
    { category: 'Actively Seeking', count: m.activelySeeking ?? 0 },
    { category: 'Certified Candidates', count: m.certifiedCandidates ?? 0 },
    { category: 'Training Graduates', count: m.trainingGraduates ?? 0 },
    { category: 'Employed Workers', count: m.employedWorkers ?? 0 }
  ];

  const trainingSectorChart = (sectorsQuery.data?.data?.items || []).map((s) => ({
    name: s.name,
    seats: s.metrics?.trainingSeatsAvailable ?? 0,
    enrolled: s.metrics?.trainingEnrolled ?? 0,
    completed: s.metrics?.trainingCompleted ?? 0,
    placements: s.metrics?.trainingPlacements ?? 0
  }));

  return (
    <div>
      <PageHeader
        title="Skill Supply & Training Capacity"
        subtitle="Candidate supply pools and training pipeline indicators kept strictly separate — never summed into a single supply total."
        meta={<FreshnessBadge generatedAt={overviewQuery.data?.meta?.generatedAt} />}
        onRefresh={() => {
          overviewQuery.refetch();
          sectorsQuery.refetch();
        }}
        refreshing={overviewQuery.isFetching}
      />

      <DataDisclosureBanner provenance={overviewQuery.data?.data?.dataProvenance} districtsCount={counts.districts ?? 12} />
      <FilterBar showPeriodRange />

      {overviewQuery.isError && (
        <div className="mb-5">
          <ErrorState message={normalizeApiError(overviewQuery.error).message} onRetry={() => overviewQuery.refetch()} />
        </div>
      )}

      <div className="mb-5 flex items-start gap-2.5 px-4 py-2.5 rounded-lg border border-blue-200 bg-blue-50/70 text-xs text-blue-950">
        <Info className="h-4 w-4 text-nexus-primary shrink-0 mt-0.5" aria-hidden="true" />
        <span>
          <strong>Measurement Integrity:</strong> Overlapping categories (certified candidates, graduates, available seekers, actively seeking, employed workers) are displayed independently. Period aggregates represent row-month sums, not unique individuals.
        </span>
      </div>

      {/* Candidate Supply Categories (Separate) */}
      <h2 className="text-xs font-semibold uppercase tracking-wider text-nexus-muted mb-2.5">
        Candidate Supply Categories (Independent)
      </h2>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5 mb-6">
        <MetricCard label="Available Job Seekers" value={m.availableJobSeekers} loading={overviewQuery.isLoading} accent="teal" sublabel="Comparable gap pool" />
        <MetricCard label="Actively Seeking" value={m.activelySeeking} loading={overviewQuery.isLoading} accent="blue" sublabel="Subset indicator" />
        <MetricCard label="Certified Candidates" value={m.certifiedCandidates} loading={overviewQuery.isLoading} accent="slate" sublabel="Credentialed pool" />
        <MetricCard label="Training Graduates" value={m.trainingGraduates} loading={overviewQuery.isLoading} accent="green" sublabel="Programme output" />
        <MetricCard label="Employed Workers" value={m.employedWorkers} loading={overviewQuery.isLoading} accent="slate" sublabel="Currently employed" />
      </div>

      {/* Training Capacity & Pipeline */}
      <h2 className="text-xs font-semibold uppercase tracking-wider text-nexus-muted mb-2.5">
        Training Capacity & Compatible Pipeline Ratios
      </h2>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 mb-6">
        <MetricCard label="Available Seats" value={m.trainingSeatsAvailable} unit="seats" loading={overviewQuery.isLoading} accent="blue" />
        <MetricCard
          label="Seat Utilization"
          value={utilizationRate !== null ? formatPercent(utilizationRate) : 'Unavailable'}
          sublabel="Enrolled ÷ Available seats"
          loading={overviewQuery.isLoading}
          accent="teal"
        />
        <MetricCard
          label="Completion Rate"
          value={completionRate !== null ? formatPercent(completionRate) : 'Unavailable'}
          sublabel="Completed ÷ Enrolled"
          loading={overviewQuery.isLoading}
          accent="teal"
        />
        <MetricCard
          label="Placement Rate (per completed)"
          value={placementRate !== null ? formatPercent(placementRate) : 'Unavailable'}
          sublabel="Placements ÷ Completed"
          loading={overviewQuery.isLoading}
          accent="green"
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <ChartCard
          title="Separated Candidate Supply Categories"
          subtitle="Visualized side-by-side without summing overlapping definitions"
          loading={overviewQuery.isLoading}
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={supplyPoolChart} margin={{ top: 8, right: 16, left: 0, bottom: 20 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis dataKey="category" tick={{ fontSize: 10, fill: '#64748B' }} interval={0} angle={-12} textAnchor="end" />
              <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
              <Tooltip formatter={(val) => formatNumber(val)} />
              <Bar dataKey="count" name="Aggregate Count" fill="#0D9488" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard
          title="Training Funnel by Sector"
          subtitle="Seats vs enrolled vs completed vs placed candidates"
          loading={sectorsQuery.isLoading}
        >
          {trainingSectorChart.length === 0 ? (
            <EmptyState title="No training capacity data" />
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={trainingSectorChart} margin={{ top: 8, right: 16, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                <Tooltip formatter={(val) => formatNumber(val)} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="seats" name="Seats" fill="#2563EB" radius={[3, 3, 0, 0]} />
                <Bar dataKey="enrolled" name="Enrolled" fill="#0D9488" radius={[3, 3, 0, 0]} />
                <Bar dataKey="completed" name="Completed" fill="#64748B" radius={[3, 3, 0, 0]} />
                <Bar dataKey="placements" name="Placed" fill="#16A34A" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </ChartCard>
      </div>
    </div>
  );
}

export default SkillSupplyPage;
