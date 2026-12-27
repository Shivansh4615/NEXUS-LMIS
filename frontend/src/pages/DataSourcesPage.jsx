import { useQuery } from '@tanstack/react-query';
import { ExternalLink, Info } from 'lucide-react';
import { fetchDataSources } from '../services/lmisService.js';
import { normalizeApiError } from '../utils/errors.js';
import { formatDateTime, formatNumber, formatPeriod } from '../utils/formatters.js';
import { FreshnessBadge, MetricCard, PageHeader } from '../components/dashboard/DashboardWidgets.jsx';
import { ErrorState } from '../components/feedback/Feedback.jsx';
import { DataTable } from '../components/ui/DataTable.jsx';
import { Badge, Card } from '../components/ui/Primitives.jsx';

export function DataSourcesPage() {
  const dsQuery = useQuery({
    queryKey: ['data-sources'],
    queryFn: ({ signal }) => fetchDataSources(signal),
    staleTime: 5 * 60 * 1000
  });

  const data = dsQuery.data?.data;
  const datasets = data?.datasets || [];
  const coverage = data?.coverage || {};
  const verif = data?.classificationVerification || {};
  const researched = data?.researchedOfficialSources || [];

  return (
    <div>
      <PageHeader
        title="Data Sources & Provenance"
        subtitle="Live MongoDB dataset inventory distinguishing ingested synthetic pilot data from unconnected official sources."
        meta={<FreshnessBadge generatedAt={dsQuery.data?.meta?.generatedAt} />}
        onRefresh={() => dsQuery.refetch()}
        refreshing={dsQuery.isFetching}
      />

      {dsQuery.isError && (
        <div className="mb-5">
          <ErrorState message={normalizeApiError(dsQuery.error).message} onRetry={() => dsQuery.refetch()} />
        </div>
      )}

      <div className="mb-5 flex items-start gap-2.5 px-4 py-3 rounded-lg border border-blue-200 bg-blue-50/70 text-xs text-blue-950">
        <Info className="h-4 w-4 text-nexus-primary shrink-0 mt-0.5" aria-hidden="true" />
        <span>
          {data?.dataQualityScoreNote || 'No fabricated percentage quality scores are displayed. Exact record counts, missing expiry fields, warning counts, and unverified classification statuses are reported directly from MongoDB.'}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <MetricCard label="Covered Pilot States" value={(coverage.states || []).length} sublabel={(coverage.states || []).join(', ') || '—'} loading={dsQuery.isLoading} accent="blue" />
        <MetricCard label="Covered Districts" value={coverage.districtsTotal} sublabel={`LGD verified: ${verif.lgd?.verified ?? 0} / ${verif.lgd?.total ?? 0}`} loading={dsQuery.isLoading} accent="amber" />
        <MetricCard label="Pilot Trades" value={coverage.tradesTotal} sublabel={`NCO verified: ${verif.nco?.verified ?? 0} · NSQF: ${verif.nsqf?.verified ?? 0}`} loading={dsQuery.isLoading} accent="amber" />
        <MetricCard label="Quality Score" value="Unavailable" sublabel="No synthetic % generated" accent="slate" />
      </div>

      <Card className="mb-6">
        <div className="mb-3">
          <h2 className="text-sm font-semibold text-nexus-text">Ingested Pilot Datasets (Live MongoDB Counts)</h2>
          <p className="text-xs text-nexus-muted mt-0.5">
            All four datasets are currently synthetic demonstration feeds covering Punjab, Haryana, and Delhi.
          </p>
        </div>
        <DataTable
          loading={dsQuery.isLoading}
          rows={datasets}
          rowKey={(r) => r.datasetId}
          columns={[
            { key: 'label', label: 'Dataset', render: (r) => <div><div className="font-medium">{r.label}</div><code className="text-[10px] text-nexus-muted">{r.datasetId}</code></div> },
            { key: 'recordCount', label: 'Records', align: 'right', render: (r) => formatNumber(r.recordCount) },
            { key: 'period', label: 'Coverage Period', render: (r) => r.periodStart && r.periodEnd ? `${formatPeriod(r.periodStart)} – ${formatPeriod(r.periodEnd)}` : 'Unavailable' },
            { key: 'status', label: 'Data Type', render: (r) => r.isSyntheticOnly ? <Badge variant="warning">Synthetic Demo</Badge> : <Badge variant="neutral">Mixed / Ingested</Badge> },
            { key: 'warningCount', label: 'Warnings', align: 'right', render: (r) => formatNumber(r.warningCount) },
            { key: 'missingExpiry', label: 'Missing Expiry', align: 'right', render: (r) => r.missingExpiryCount !== null && r.missingExpiryCount !== undefined ? formatNumber(r.missingExpiryCount) : 'N/A' },
            { key: 'latestRetrievalTimestamp', label: 'Latest Ingestion', render: (r) => <span className="text-xs tabular-nums">{formatDateTime(r.latestRetrievalTimestamp || r.latestCollectionDate)}</span> }
          ]}
        />
      </Card>

      <Card>
        <div className="mb-3">
          <h2 className="text-sm font-semibold text-nexus-text">Researched Official Indian Data Sources (Not Connected)</h2>
          <p className="text-xs text-nexus-muted mt-0.5">
            Documented in <code>docs/data-sources.md</code>. None of these portals are currently connected live; no official partnership is implied.
          </p>
        </div>
        <DataTable
          loading={dsQuery.isLoading}
          rows={researched}
          rowKey={(r) => r.name}
          columns={[
            { key: 'name', label: 'Source', render: (r) => <span className="font-medium">{r.name}</span> },
            { key: 'org', label: 'Responsible Org' },
            { key: 'status', label: 'Integration Status', render: () => <Badge variant="neutral">Not Integrated</Badge> },
            { key: 'apiStatus', label: 'Public API Availability', render: (r) => <span className="text-xs text-nexus-muted">{r.apiStatus}</span> },
            {
              key: 'url',
              label: 'Portal',
              render: (r) => (
                <a href={r.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-nexus-primary hover:underline">
                  Visit <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              )
            }
          ]}
        />
      </Card>
    </div>
  );
}

export default DataSourcesPage;
