import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import { useFilters } from '../context/FilterContext.jsx';
import { fetchGeography, fetchOverview, fetchSectors, fetchStateDistricts, fetchTrades } from '../services/lmisService.js';
import { normalizeApiError } from '../utils/errors.js';
import { formatNumber, formatPeriod } from '../utils/formatters.js';
import {
  ChartCard,
  DataDisclosureBanner,
  FreshnessBadge,
  MetricCard,
  PageHeader
} from '../components/dashboard/DashboardWidgets.jsx';
import { FilterBar } from '../components/dashboard/FilterBar.jsx';
import { EmptyState, ErrorState } from '../components/feedback/Feedback.jsx';
import { DataTable, Pagination } from '../components/ui/DataTable.jsx';
import { Card } from '../components/ui/Primitives.jsx';

export function LabourDemandPage() {
  const { analyticsParams, filters } = useFilters();
  const [page, setPage] = useState(1);
  const [sortBy, setSortBy] = useState('jobDemandVacancies');
  const [sortDir, setSortDir] = useState('desc');

  const overviewQuery = useQuery({
    queryKey: ['demand-overview', analyticsParams],
    queryFn: ({ signal }) => fetchOverview(analyticsParams, signal),
    staleTime: 2 * 60 * 1000
  });

  const sectorsQuery = useQuery({
    queryKey: ['demand-sectors', analyticsParams],
    queryFn: ({ signal }) => fetchSectors({ ...analyticsParams, limit: 25 }, signal),
    staleTime: 2 * 60 * 1000
  });

  const tradesQuery = useQuery({
    queryKey: ['demand-trades', analyticsParams],
    queryFn: ({ signal }) => fetchTrades({ ...analyticsParams, limit: 25 }, signal),
    staleTime: 2 * 60 * 1000
  });

  const geoQuery = useQuery({
    queryKey: ['demand-geo', analyticsParams, filters.stateId],
    queryFn: ({ signal }) =>
      filters.stateId
        ? fetchStateDistricts(filters.stateId, { ...analyticsParams, limit: 100 }, signal)
        : fetchGeography(analyticsParams, signal),
    staleTime: 2 * 60 * 1000
  });

  const metrics = overviewQuery.data?.data?.metrics || {};
  const counts = overviewQuery.data?.data?.counts || {};
  const timeSeries = overviewQuery.data?.data?.timeSeries || [];

  const sectorChart = (sectorsQuery.data?.data?.items || []).map((s) => ({
    name: s.name,
    vacancies: s.metrics?.jobDemandVacancies ?? 0
  }));

  const tradeChart = [...(tradesQuery.data?.data?.items || [])]
    .map((t) => ({ name: t.tradeName, vacancies: t.metrics?.jobDemandVacancies ?? 0 }))
    .sort((a, b) => b.vacancies - a.vacancies)
    .slice(0, 10);

  const tableRows = useMemo(() => {
    const raw = (geoQuery.data?.data?.items || []).map((row) => ({
      id: row.districtId || row.stateId,
      name: row.district || row.state,
      state: row.state,
      districtCount: row.districtCount ?? null,
      jobDemandVacancies: row.metrics?.jobDemandVacancies ?? row.jobDemandVacancies ?? 0,
      trainingSeatsAvailable: row.metrics?.trainingSeatsAvailable ?? row.trainingSeatsAvailable ?? 0,
      lgdStatus: row.districtId ? (row.lgdVerified ? row.lgdCode : 'Unverified (null)') : '—'
    }));
    raw.sort((a, b) => {
      const av = a[sortBy] ?? 0;
      const bv = b[sortBy] ?? 0;
      if (typeof av === 'string') return sortDir === 'asc' ? av.localeCompare(bv) : bv.localeCompare(av);
      return sortDir === 'asc' ? av - bv : bv - av;
    });
    return raw;
  }, [geoQuery.data, sortBy, sortDir]);

  const limit = 10;
  const pagedRows = tableRows.slice((page - 1) * limit, page * limit);
  const pagination = {
    page,
    limit,
    total: tableRows.length,
    totalPages: Math.max(1, Math.ceil(tableRows.length / limit))
  };

  const handleSort = (key) => {
    if (sortBy === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortBy(key);
      setSortDir('desc');
    }
    setPage(1);
  };

  return (
    <div>
      <PageHeader
        title="Labour Demand"
        subtitle="Job vacancy distribution across sectors, trades, and covered pilot geographies."
        meta={<FreshnessBadge generatedAt={overviewQuery.data?.meta?.generatedAt} />}
        onRefresh={() => {
          overviewQuery.refetch();
          sectorsQuery.refetch();
          tradesQuery.refetch();
          geoQuery.refetch();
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

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <MetricCard
          label="Total Job Vacancies"
          value={metrics.jobDemandVacancies}
          unit="vacancies"
          tooltip="Sum of vacancyCount across matched job_postings (expiryDate unavailable)."
          loading={overviewQuery.isLoading}
          accent="blue"
        />
        <MetricCard
          label="Job Posting Records"
          value={counts.jobPostingRecords}
          unit="records"
          loading={overviewQuery.isLoading}
          accent="slate"
        />
        <MetricCard
          label="Active Sectors"
          value={counts.sectors}
          unit="sectors"
          loading={overviewQuery.isLoading}
          accent="teal"
        />
        <MetricCard
          label="Active Trades"
          value={counts.trades}
          unit="trades"
          loading={overviewQuery.isLoading}
          accent="teal"
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 mb-6">
        <ChartCard title="Monthly Vacancy Trend" subtitle="Historical demand trajectory across active filters" loading={overviewQuery.isLoading}>
          {timeSeries.length === 0 ? (
            <EmptyState title="No historical demand records" />
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={timeSeries} margin={{ top: 8, right: 16, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="reportingPeriod" tickFormatter={(v) => formatPeriod(v)} tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                <Tooltip formatter={(val) => formatNumber(val)} labelFormatter={(l) => formatPeriod(l)} />
                <Line type="monotone" dataKey="jobDemandVacancies" name="Vacancies" stroke="#2563EB" strokeWidth={2.2} dot={{ r: 2.5 }} />
              </LineChart>
            </ResponsiveContainer>
          )}
        </ChartCard>

        <ChartCard title="Vacancies by Sector" subtitle="Employer demand concentration by pilot sector" loading={sectorsQuery.isLoading}>
          {sectorChart.length === 0 ? (
            <EmptyState title="No sector demand data" />
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={sectorChart} margin={{ top: 8, right: 16, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                <Tooltip formatter={(val) => formatNumber(val)} />
                <Bar dataKey="vacancies" name="Vacancies" fill="#2563EB" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </ChartCard>
      </div>

      <div className="mb-6">
        <ChartCard title="Top 10 Trades by Vacancy Demand" subtitle="Ranked across active filters (NCO/NSQF unverified)" loading={tradesQuery.isLoading} height="h-80">
          {tradeChart.length === 0 ? (
            <EmptyState title="No trade demand data" />
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={tradeChart} layout="vertical" margin={{ top: 4, right: 16, left: 12, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis type="number" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis type="category" dataKey="name" width={150} tick={{ fontSize: 11, fill: '#475569' }} />
                <Tooltip formatter={(val) => formatNumber(val)} />
                <Bar dataKey="vacancies" name="Vacancies" fill="#0D9488" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </ChartCard>
      </div>

      <Card>
        <div className="mb-3">
          <h2 className="text-sm font-semibold text-nexus-text">
            {filters.stateId ? 'District Demand Breakdown' : 'State Demand Breakdown'}
          </h2>
          <p className="text-xs text-nexus-muted mt-0.5">
            Select a state in the filter bar above to drill into district-level demand rows.
          </p>
        </div>
        <DataTable
          loading={geoQuery.isLoading}
          rows={pagedRows}
          rowKey={(r) => r.id}
          sortBy={sortBy}
          sortDir={sortDir}
          onSort={handleSort}
          columns={
            filters.stateId
              ? [
                  { key: 'name', label: 'District', sortable: true, sortKey: 'name' },
                  { key: 'state', label: 'State', render: (r) => r.state },
                  { key: 'jobDemandVacancies', label: 'Job Vacancies', align: 'right', sortable: true, sortKey: 'jobDemandVacancies', render: (r) => formatNumber(r.jobDemandVacancies) },
                  { key: 'trainingSeatsAvailable', label: 'Training Seats', align: 'right', sortable: true, sortKey: 'trainingSeatsAvailable', render: (r) => formatNumber(r.trainingSeatsAvailable) },
                  { key: 'lgdStatus', label: 'LGD Code', render: (r) => <span className="text-xs text-nexus-muted">{r.lgdStatus}</span> }
                ]
              : [
                  { key: 'name', label: 'State', sortable: true, sortKey: 'name' },
                  { key: 'districtCount', label: 'Districts', align: 'right', render: (r) => formatNumber(r.districtCount) },
                  { key: 'jobDemandVacancies', label: 'Job Vacancies', align: 'right', sortable: true, sortKey: 'jobDemandVacancies', render: (r) => formatNumber(r.jobDemandVacancies) },
                  { key: 'trainingSeatsAvailable', label: 'Training Seats', align: 'right', sortable: true, sortKey: 'trainingSeatsAvailable', render: (r) => formatNumber(r.trainingSeatsAvailable) }
                ]
          }
        />
        <Pagination pagination={pagination} onPageChange={setPage} />
      </Card>
    </div>
  );
}

export default LabourDemandPage;
