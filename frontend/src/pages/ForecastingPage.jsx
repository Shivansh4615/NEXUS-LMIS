import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import { Info } from 'lucide-react';
import { useFilters } from '../context/FilterContext.jsx';
import { fetchDemandForecasts, fetchForecastModels } from '../services/lmisService.js';
import { normalizeApiError } from '../utils/errors.js';
import { formatDateTime, formatDecimal, formatNumber, formatPercent, formatPeriod } from '../utils/formatters.js';
import {
  ChartCard,
  DataDisclosureBanner,
  ForecastDisclaimer,
  FreshnessBadge,
  MetricCard,
  PageHeader
} from '../components/dashboard/DashboardWidgets.jsx';
import { FilterBar } from '../components/dashboard/FilterBar.jsx';
import { EmptyState, ErrorState } from '../components/feedback/Feedback.jsx';
import { DataTable } from '../components/ui/DataTable.jsx';
import { Badge, Card, Select } from '../components/ui/Primitives.jsx';

function ForecastTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  const row = payload[0]?.payload || {};
  return (
    <div className="bg-white border border-nexus-border rounded-md shadow-md px-3 py-2 text-xs space-y-1">
      <div className="font-semibold text-nexus-text">{formatPeriod(label, label)}</div>
      {row.actual !== null && row.actual !== undefined && (
        <div className="flex justify-between gap-4">
          <span className="text-nexus-primary">Historical Vacancies</span>
          <span className="font-semibold tabular-nums">{formatNumber(row.actual)}</span>
        </div>
      )}
      {row.predicted !== null && row.predicted !== undefined && (
        <div className="flex justify-between gap-4">
          <span className="text-nexus-intelligence">Forecast Demand</span>
          <span className="font-semibold tabular-nums">{formatNumber(row.predicted)}</span>
        </div>
      )}
      {row.rawLower !== null && row.rawLower !== undefined && row.rawUpper !== null && row.rawUpper !== undefined && (
        <div className="flex justify-between gap-4 pt-1 border-t border-slate-100 text-slate-600">
          <span>Exploratory range (uncalibrated)</span>
          <span className="tabular-nums font-medium">
            {formatNumber(row.rawLower)} – {formatNumber(row.rawUpper)}
          </span>
        </div>
      )}
    </div>
  );
}

export function ForecastingPage() {
  const { analyticsParams, filters, updateFilters } = useFilters();
  const [selectedIndex, setSelectedIndex] = useState(0);

  const modelsQuery = useQuery({
    queryKey: ['forecast-models'],
    queryFn: ({ signal }) => fetchForecastModels(signal),
    staleTime: 15 * 60 * 1000
  });

  const forecastParams = useMemo(
    () => ({
      ...analyticsParams,
      horizonMonths: filters.horizonMonths,
      limit: 50
    }),
    [analyticsParams, filters.horizonMonths]
  );

  const forecastQuery = useQuery({
    queryKey: ['forecasts-demand', forecastParams],
    queryFn: ({ signal }) => fetchDemandForecasts(forecastParams, signal),
    staleTime: 2 * 60 * 1000
  });

  const items = forecastQuery.data?.data?.items || [];
  const summary = forecastQuery.data?.data?.summary || {};
  const safeIndex = selectedIndex < items.length ? selectedIndex : 0;
  const active = items[safeIndex] || null;

  const seriesOptions = items.map((item, idx) => ({
    value: String(idx),
    label: `${item.district || item.districtId} · ${item.sectorName || item.sectorId} · ${item.tradeName || item.tradeId}`
  }));

  const chartData = useMemo(() => {
    if (!active) return [];
    const hist = (active.historicalSeries || []).map((h) => ({
      period: h.period,
      actual: h.value,
      predicted: null,
      bandBase: null,
      bandWidth: null,
      rawLower: null,
      rawUpper: null
    }));

    // Connect dashed forecast line smoothly from the last actual observation without claiming an interval on it
    if (hist.length > 0 && (active.predictions || []).length > 0) {
      hist[hist.length - 1] = {
        ...hist[hist.length - 1],
        predicted: hist[hist.length - 1].actual
      };
    }

    const preds = (active.predictions || []).map((p) => {
      const hasBand =
        active.uncertainty?.supported &&
        typeof p.lowerBound === 'number' &&
        typeof p.upperBound === 'number';
      return {
        period: p.period,
        actual: null,
        predicted: p.predictedDemand,
        bandBase: hasBand ? p.lowerBound : null,
        bandWidth: hasBand ? Math.max(0, p.upperBound - p.lowerBound) : null,
        rawLower: hasBand ? p.lowerBound : null,
        rawUpper: hasBand ? p.upperBound : null
      };
    });

    return [...hist, ...preds];
  }, [active]);

  const multiStepRows = useMemo(() => {
    const ms = active?.evaluation?.multiStepEvaluation;
    if (!ms) return [];
    return [ms.h1, ms.h3, ms.h6].filter(Boolean);
  }, [active]);

  const catalogModels = modelsQuery.data?.data?.models || [];

  return (
    <div>
      <PageHeader
        title="Demand Forecasting"
        subtitle="Explainable baseline monthly demand forecasts selected by chronological rolling-origin validation."
        meta={<FreshnessBadge generatedAt={forecastQuery.data?.meta?.generatedAt} />}
        onRefresh={() => forecastQuery.refetch()}
        refreshing={forecastQuery.isFetching}
        actions={
          <div className="flex items-center rounded-md border border-nexus-border bg-white p-0.5" role="group" aria-label="Forecast horizon">
            {['3', '6'].map((h) => (
              <button
                key={h}
                type="button"
                onClick={() => updateFilters({ horizonMonths: h })}
                className={`px-3 py-1 text-xs font-medium rounded transition-colors ${
                  filters.horizonMonths === h
                    ? 'bg-nexus-intelligence text-white'
                    : 'text-nexus-muted hover:text-nexus-text'
                }`}
              >
                {h} Months
              </button>
            ))}
          </div>
        }
      />

      <DataDisclosureBanner provenance={forecastQuery.data?.data?.dataProvenance} />
      <FilterBar showHorizon showPeriodRange={false} />

      {forecastQuery.isError && (
        <div className="mb-5">
          <ErrorState message={normalizeApiError(forecastQuery.error).message} onRetry={() => forecastQuery.refetch()} />
        </div>
      )}

      {/* Series Selector */}
      {items.length > 1 && (
        <div className="mb-5 bg-white border border-nexus-border rounded-lg p-3.5 shadow-card flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-nexus-muted">
            Showing <strong className="text-nexus-text tabular-nums">{items.length}</strong> of{' '}
            <strong className="text-nexus-text tabular-nums">{summary.totalSeriesAvailable ?? items.length}</strong> series. Select a district–sector–trade series to inspect:
          </div>
          <div className="w-full sm:w-96">
            <Select
              id="forecast-series-select"
              placeholder={null}
              options={seriesOptions}
              value={String(safeIndex)}
              onChange={(e) => setSelectedIndex(Number(e.target.value))}
            />
          </div>
        </div>
      )}

      {!forecastQuery.isLoading && !active && (
        <EmptyState title="No forecast series found" description="Try clearing filters to inspect available pilot district-trade forecasts." />
      )}

      {active && (
        <div className="space-y-5">
          <ForecastDisclaimer
            isRetrospective={active.isRetrospective}
            trainingEndPeriod={active.trainingEndPeriod}
            uncertainty={active.uncertainty}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
            <MetricCard
              label="Selected Model"
              value={active.modelName || active.model || 'Insufficient data'}
              sublabel={`Version ${active.modelVersion}`}
              accent="teal"
            />
            <MetricCard
              label="Training Cutoff"
              value={formatPeriod(active.trainingEndPeriod)}
              sublabel={active.isRetrospective ? 'Retrospective cutoff' : 'Latest period'}
              accent="amber"
            />
            <MetricCard
              label="Observations"
              value={active.observations}
              unit="months"
              sublabel={`Data quality: ${active.dataQuality?.status || '—'}`}
              accent="blue"
            />
            <MetricCard
              label="1-Step RMSE (Selection)"
              value={active.evaluation?.rmse !== null && active.evaluation?.rmse !== undefined ? formatDecimal(active.evaluation.rmse) : 'Unavailable'}
              sublabel={`Naive baseline: ${formatDecimal(active.evaluation?.baselineNaiveRmse)}`}
              accent="blue"
            />
            <MetricCard
              label="Forecast Generated"
              value={formatDateTime(active.generatedAt || forecastQuery.data?.meta?.generatedAt)}
              sublabel={`${active.horizonMonths}-month horizon`}
              accent="slate"
            />
          </div>

          <ChartCard
            title={`Demand Forecast — ${active.district || active.districtId} · ${active.tradeName || active.tradeId}`}
            subtitle={`Sector: ${active.sectorName || active.sectorId} | Solid blue = historical vacancies, dashed teal = predicted demand, shaded band = exploratory uncalibrated range`}
            description="Time-series chart displaying historical monthly job demand and predicted future values with optional exploratory uncalibrated range."
            loading={forecastQuery.isLoading}
            height="h-80"
          >
            {active.status === 'insufficient_data' ? (
              <EmptyState title="Insufficient validation history" description={active.selectionReason} />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={chartData} margin={{ top: 10, right: 20, left: 0, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="period" tickFormatter={(v) => formatPeriod(v)} tick={{ fontSize: 11, fill: '#64748B' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                  <Tooltip content={<ForecastTooltip />} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  {active.trainingEndPeriod && (
                    <ReferenceLine
                      x={active.trainingEndPeriod}
                      stroke="#D97706"
                      strokeDasharray="4 4"
                      label={{ value: 'Cutoff', position: 'top', fill: '#B45309', fontSize: 10 }}
                    />
                  )}
                  {active.uncertainty?.supported && (
                    <>
                      <Area type="monotone" dataKey="bandBase" stackId="band" stroke="none" fill="transparent" legendType="none" isAnimationActive={false} />
                      <Area
                        type="monotone"
                        dataKey="bandWidth"
                        stackId="band"
                        name="Exploratory range (uncalibrated)"
                        stroke="none"
                        fill="#0D9488"
                        fillOpacity={0.14}
                        isAnimationActive={false}
                      />
                    </>
                  )}
                  <Line
                    type="monotone"
                    dataKey="actual"
                    name="Historical Vacancies"
                    stroke="#2563EB"
                    strokeWidth={2.3}
                    dot={{ r: 2.5 }}
                    connectNulls={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="predicted"
                    name="Forecast Demand"
                    stroke="#0D9488"
                    strokeWidth={2.3}
                    strokeDasharray="6 4"
                    dot={{ r: 3 }}
                    connectNulls={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            )}
          </ChartCard>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
            <Card>
              <div className="flex items-start justify-between gap-2 mb-3">
                <div>
                  <h2 className="text-sm font-semibold text-nexus-text">Multi-Horizon Evaluation Metrics</h2>
                  <p className="text-xs text-nexus-muted mt-0.5">
                    Chronological rolling-origin validation. WAPE is an error ratio — never converted to an accuracy percentage.
                  </p>
                </div>
                <Badge variant="intelligence">Rolling-origin</Badge>
              </div>

              <div className="mb-3 flex items-start gap-2 text-[11px] text-slate-600 bg-slate-50 border border-nexus-border rounded-md p-2.5">
                <Info className="h-3.5 w-3.5 text-nexus-primary shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  Model selection uses <strong>1-step-ahead rolling-origin RMSE</strong> ({active.evaluation?.selectionCriterion || 'lowest_1step_rolling_origin_rmse'}). Longer-horizon (3m, 6m) errors are typically larger and are reported separately.
                </span>
              </div>

              <DataTable
                rows={multiStepRows}
                rowKey={(r) => `h-${r.horizonMonths}`}
                emptyTitle="Insufficient validation history"
                emptyDescription="At least 9 observations are required for chronological rolling-origin evaluation."
                columns={[
                  { key: 'horizonMonths', label: 'Horizon', render: (r) => `${r.horizonMonths}-month` },
                  { key: 'validationOrigins', label: 'Origins', align: 'right', render: (r) => formatNumber(r.validationOrigins) },
                  { key: 'mae', label: 'MAE', align: 'right', render: (r) => formatDecimal(r.mae) },
                  { key: 'rmse', label: 'RMSE', align: 'right', render: (r) => formatDecimal(r.rmse) },
                  { key: 'wape', label: 'WAPE', align: 'right', render: (r) => formatPercent(r.wape, 2) },
                  { key: 'mape', label: 'MAPE', align: 'right', render: (r) => formatPercent(r.mape, 2) }
                ]}
              />
            </Card>

            <Card>
              <div className="mb-3">
                <h2 className="text-sm font-semibold text-nexus-text">Candidate Model Comparison (h=1)</h2>
                <p className="text-xs text-nexus-muted mt-0.5">
                  All five baseline models evaluated on identical rolling-origin training slices (zero future leakage).
                </p>
              </div>
              <DataTable
                rows={active.modelComparisons || []}
                rowKey={(r) => r.modelId}
                emptyTitle="No model comparisons available"
                columns={[
                  {
                    key: 'modelName',
                    label: 'Model',
                    render: (r) => (
                      <div className="flex items-center gap-1.5">
                        <span className={r.modelId === active.model ? 'font-semibold text-nexus-text' : ''}>
                          {r.modelName}
                        </span>
                        {r.modelId === active.model && <Badge variant="intelligence">Selected</Badge>}
                      </div>
                    )
                  },
                  { key: 'validationOrigins', label: 'Origins', align: 'right', render: (r) => formatNumber(r.validationOrigins) },
                  { key: 'rmse', label: 'RMSE', align: 'right', render: (r) => formatDecimal(r.rmse) },
                  { key: 'mae', label: 'MAE', align: 'right', render: (r) => formatDecimal(r.mae) },
                  { key: 'wape', label: 'WAPE', align: 'right', render: (r) => formatPercent(r.wape, 2) }
                ]}
              />
            </Card>
          </div>

          <Card>
            <h2 className="text-sm font-semibold text-nexus-text mb-2">Model Methodology & Engine Catalog</h2>
            <p className="text-xs text-nexus-muted mb-3">
              Engine: <code>{modelsQuery.data?.data?.architecture || 'node-statistical-baselines'}</code> · Supported horizons: 3 and 6 months · Minimum observations: 6 (forecast), 9 (rolling-origin evaluation).
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3">
              {catalogModels.map((m) => (
                <div key={m.id} className="p-3 rounded-md border border-nexus-border bg-slate-50/60 text-xs">
                  <div className="font-semibold text-nexus-text">{m.name}</div>
                  <div className="text-[10px] text-nexus-muted mt-0.5">Min {m.minObservations} obs · Rank {m.complexityRank}</div>
                  <p className="text-slate-600 mt-1.5 leading-relaxed">{m.description}</p>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}

export default ForecastingPage;
