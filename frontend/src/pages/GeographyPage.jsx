import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CircleMarker, MapContainer, TileLayer, Tooltip as LeafletTooltip, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { ArrowRight, Compass, RotateCcw } from 'lucide-react';
import { useFilters } from '../context/FilterContext.jsx';
import {
  fetchDistrictDetail,
  fetchGeography,
  fetchShortages,
  fetchOversupply,
  fetchStateDistricts
} from '../services/lmisService.js';
import {
  COORDINATE_ATTRIBUTION,
  DISTRICT_COORDINATES,
  INDIA_VIEW,
  PILOT_VIEW,
  STATE_CENTERS
} from '../utils/districtCoordinates.js';
import { normalizeApiError } from '../utils/errors.js';
import { formatNumber } from '../utils/formatters.js';
import {
  DataDisclosureBanner,
  FreshnessBadge,
  MetricCard,
  PageHeader
} from '../components/dashboard/DashboardWidgets.jsx';
import { FilterBar } from '../components/dashboard/FilterBar.jsx';
import { EmptyState, ErrorState } from '../components/feedback/Feedback.jsx';
import { Button } from '../components/ui/Button.jsx';
import { DataTable } from '../components/ui/DataTable.jsx';
import { Badge, Card, Select } from '../components/ui/Primitives.jsx';

const METRIC_LAYERS = [
  { value: 'jobDemandVacancies', label: 'Job Demand Vacancies', unit: 'vacancies', color: '#2563EB' },
  { value: 'availableJobSeekers', label: 'Available Job Seekers', unit: 'row-months', color: '#0D9488' },
  { value: 'trainingSeatsAvailable', label: 'Training Seats', unit: 'seats', color: '#1D4ED8' },
  { value: 'trainingEnrolled', label: 'Training Enrollments', unit: 'enrolled', color: '#0F766E' },
  { value: 'trainingCompleted', label: 'Training Completions', unit: 'completed', color: '#475569' },
  { value: 'trainingPlacements', label: 'Training Placements', unit: 'placed', color: '#16A34A' },
  { value: 'shortageCount', label: 'Potential Shortage Indicators', unit: 'district-trades', color: '#DC2626' },
  { value: 'oversupplyCount', label: 'Potential Oversupply Indicators', unit: 'district-trades', color: '#0D9488' }
];

function MapController({ targetView, resizeKey }) {
  const map = useMap();

  useEffect(() => {
    if (targetView?.center && targetView?.zoom) {
      map.setView(targetView.center, targetView.zoom, { animate: false });
    }
  }, [map, targetView]);

  useEffect(() => {
    const id = setTimeout(() => map.invalidateSize(), 150);
    const onResize = () => map.invalidateSize();
    window.addEventListener('resize', onResize);
    return () => {
      clearTimeout(id);
      window.removeEventListener('resize', onResize);
    };
  }, [map, resizeKey]);

  return null;
}

function buildFilterQuery(filters, override = {}) {
  const p = new URLSearchParams();
  const merged = { ...filters, ...override };
  for (const k of ['stateId', 'districtId', 'sectorId', 'tradeId', 'fromPeriod', 'toPeriod']) {
    if (merged[k]) p.set(k, merged[k]);
  }
  const q = p.toString();
  return q ? `?${q}` : '';
}

function markerRadius(value, maxVal) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || maxVal <= 0) return 6;
  return 7 + Math.round((value / maxVal) * 16);
}

export function GeographyPage() {
  const { analyticsParams, filters, updateFilters } = useFilters();
  const [layer, setLayer] = useState('jobDemandVacancies');
  const [mapView, setMapView] = useState(PILOT_VIEW);
  const [tileError, setTileError] = useState(false);

  const statesQuery = useQuery({
    queryKey: ['geo-states', analyticsParams],
    queryFn: ({ signal }) => fetchGeography(analyticsParams, signal),
    staleTime: 2 * 60 * 1000
  });

  // Load all 3 pilot states' districts cleanly (bounded to 12 districts total)
  const pbQuery = useQuery({
    queryKey: ['geo-dists', 'PB', analyticsParams],
    queryFn: ({ signal }) => fetchStateDistricts('PB', { ...analyticsParams, limit: 20 }, signal),
    staleTime: 2 * 60 * 1000
  });
  const hrQuery = useQuery({
    queryKey: ['geo-dists', 'HR', analyticsParams],
    queryFn: ({ signal }) => fetchStateDistricts('HR', { ...analyticsParams, limit: 20 }, signal),
    staleTime: 2 * 60 * 1000
  });
  const dlQuery = useQuery({
    queryKey: ['geo-dists', 'DL', analyticsParams],
    queryFn: ({ signal }) => fetchStateDistricts('DL', { ...analyticsParams, limit: 20 }, signal),
    staleTime: 2 * 60 * 1000
  });

  const shortagesQuery = useQuery({
    queryKey: ['geo-shortages', analyticsParams],
    queryFn: ({ signal }) => fetchShortages({ ...analyticsParams, basis: 'observed', limit: 180 }, signal),
    staleTime: 2 * 60 * 1000
  });
  const oversupplyQuery = useQuery({
    queryKey: ['geo-oversupply', analyticsParams],
    queryFn: ({ signal }) => fetchOversupply({ ...analyticsParams, basis: 'observed', limit: 180 }, signal),
    staleTime: 2 * 60 * 1000
  });

  const detailQuery = useQuery({
    queryKey: ['geo-district-detail', filters.districtId, analyticsParams],
    queryFn: ({ signal }) => fetchDistrictDetail(filters.districtId, analyticsParams, signal),
    enabled: Boolean(filters.districtId),
    staleTime: 2 * 60 * 1000
  });

  const shortageCounts = useMemo(() => {
    const map = {};
    for (const row of shortagesQuery.data?.data?.items || []) {
      map[row.districtId] = (map[row.districtId] || 0) + 1;
    }
    return map;
  }, [shortagesQuery.data]);

  const oversupplyCounts = useMemo(() => {
    const map = {};
    for (const row of oversupplyQuery.data?.data?.items || []) {
      map[row.districtId] = (map[row.districtId] || 0) + 1;
    }
    return map;
  }, [oversupplyQuery.data]);

  const allDistricts = useMemo(() => {
    const combined = [
      ...(pbQuery.data?.data?.items || []),
      ...(hrQuery.data?.data?.items || []),
      ...(dlQuery.data?.data?.items || [])
    ];
    return combined.map((d) => ({
      ...d,
      coords: DISTRICT_COORDINATES[d.districtId] || null,
      flatMetrics: {
        jobDemandVacancies: d.metrics?.jobDemandVacancies ?? 0,
        availableJobSeekers: d.metrics?.availableJobSeekers ?? 0,
        trainingSeatsAvailable: d.metrics?.trainingSeatsAvailable ?? 0,
        trainingEnrolled: d.metrics?.trainingEnrolled ?? 0,
        trainingCompleted: d.metrics?.trainingCompleted ?? 0,
        trainingPlacements: d.metrics?.trainingPlacements ?? 0,
        shortageCount: shortageCounts[d.districtId] ?? 0,
        oversupplyCount: oversupplyCounts[d.districtId] ?? 0
      }
    }));
  }, [pbQuery.data, hrQuery.data, dlQuery.data, shortageCounts, oversupplyCounts]);

  const visibleDistricts = useMemo(
    () =>
      filters.stateId
        ? allDistricts.filter((d) => d.stateId === filters.stateId)
        : allDistricts,
    [allDistricts, filters.stateId]
  );

  const activeLayerMeta = METRIC_LAYERS.find((m) => m.value === layer) || METRIC_LAYERS[0];
  const maxLayerVal = useMemo(
    () => Math.max(0, ...visibleDistricts.map((d) => d.flatMetrics[layer] || 0)),
    [visibleDistricts, layer]
  );

  // Sync map view when state filter changes without causing update loops
  useEffect(() => {
    if (filters.districtId && DISTRICT_COORDINATES[filters.districtId]) {
      const c = DISTRICT_COORDINATES[filters.districtId];
      setMapView({ center: [c.lat, c.lng], zoom: 10 });
    } else if (filters.stateId && STATE_CENTERS[filters.stateId]) {
      const s = STATE_CENTERS[filters.stateId];
      setMapView({ center: s.center, zoom: s.zoom });
    }
  }, [filters.stateId, filters.districtId]);

  const selectedStateSummary = useMemo(() => {
    if (!filters.stateId) return null;
    return (statesQuery.data?.data?.items || []).find((s) => s.stateId === filters.stateId) || null;
  }, [statesQuery.data, filters.stateId]);

  const selectedDistrict = detailQuery.data?.data?.district || null;
  const selectedMetrics = detailQuery.data?.data?.metrics || selectedStateSummary || null;
  const anyError = statesQuery.isError ? statesQuery.error : detailQuery.isError ? detailQuery.error : null;

  const handleSelectDistrict = (d) => {
    updateFilters({ stateId: d.stateId, districtId: d.districtId });
  };

  return (
    <div>
      <PageHeader
        title="Geographical Intelligence"
        subtitle="Marker-based pilot coverage across Punjab, Haryana, and Delhi (12 covered districts)."
        meta={<FreshnessBadge generatedAt={statesQuery.data?.meta?.generatedAt} />}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => setMapView(PILOT_VIEW)}>
              <Compass className="h-3.5 w-3.5" aria-hidden="true" />
              Pilot Coverage
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                updateFilters({ stateId: '', districtId: '' });
                setMapView({ ...INDIA_VIEW });
              }}
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Reset India View
            </Button>
          </div>
        }
      />

      <DataDisclosureBanner provenance={statesQuery.data?.data?.dataProvenance} />
      <FilterBar showPeriodRange />

      {anyError && (
        <div className="mb-5">
          <ErrorState message={normalizeApiError(anyError).message} onRetry={() => statesQuery.refetch()} />
        </div>
      )}

      {/* Breadcrumbs + Layer Control */}
      <div className="mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white border border-nexus-border rounded-lg p-3 shadow-card">
        <nav aria-label="Geographical drilldown breadcrumb" className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => {
              updateFilters({ stateId: '', districtId: '' });
              setMapView({ ...INDIA_VIEW });
            }}
            className={`hover:underline ${!filters.stateId ? 'font-semibold text-nexus-text' : 'text-nexus-primary'}`}
          >
            India Overview (Pilot)
          </button>
          {filters.stateId && (
            <>
              <span className="text-slate-400">/</span>
              <button
                type="button"
                onClick={() => updateFilters({ districtId: '' })}
                className={`hover:underline ${!filters.districtId ? 'font-semibold text-nexus-text' : 'text-nexus-primary'}`}
              >
                {STATE_CENTERS[filters.stateId]?.state || filters.stateId}
              </button>
            </>
          )}
          {filters.districtId && (
            <>
              <span className="text-slate-400">/</span>
              <span className="font-semibold text-nexus-text">
                {selectedDistrict?.district || filters.districtId}
              </span>
            </>
          )}
        </nav>

        <div className="w-full sm:w-72">
          <Select
            id="geo-metric-layer"
            label="Metric Layer"
            placeholder={null}
            options={METRIC_LAYERS.map((m) => ({ value: m.value, label: `${m.label} (${m.unit})` }))}
            value={layer}
            onChange={(e) => setLayer(e.target.value)}
          />
        </div>
      </div>

      {/* Map + Selected Region Summary */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5 mb-6">
        <Card padding="p-0" className="xl:col-span-2 overflow-hidden flex flex-col">
          <div className="px-4 py-2.5 border-b border-nexus-border flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-nexus-text">
              {activeLayerMeta.label} <span className="text-nexus-muted font-normal">({activeLayerMeta.unit})</span>
            </span>
            <div className="flex items-center gap-3 text-[11px] text-nexus-muted">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full inline-block" style={{ backgroundColor: activeLayerMeta.color }} />
                Covered pilot district
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full inline-block bg-slate-300 border border-slate-400" />
                Outside pilot (not zero)
              </span>
            </div>
          </div>

          <div className="h-[420px] w-full relative z-0">
            <MapContainer
              center={PILOT_VIEW.center}
              zoom={PILOT_VIEW.zoom}
              scrollWheelZoom={false}
              className="h-full w-full"
              aria-label="Interactive pilot geography map"
            >
              <MapController targetView={mapView} resizeKey={`${filters.stateId}-${filters.districtId}`} />
              <TileLayer
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                eventHandlers={{ tileerror: () => setTileError(true) }}
              />
              {visibleDistricts.map((d) => {
                if (!d.coords) return null;
                const val = d.flatMetrics[layer] ?? 0;
                const isSelected = filters.districtId === d.districtId;
                return (
                  <CircleMarker
                    key={d.districtId}
                    center={[d.coords.lat, d.coords.lng]}
                    radius={markerRadius(val, maxLayerVal)}
                    pathOptions={{
                      color: isSelected ? '#0B1220' : activeLayerMeta.color,
                      weight: isSelected ? 3 : 1.5,
                      fillColor: activeLayerMeta.color,
                      fillOpacity: isSelected ? 0.85 : 0.6
                    }}
                    eventHandlers={{ click: () => handleSelectDistrict(d) }}
                  >
                    <LeafletTooltip>
                      <div className="text-xs">
                        <div className="font-semibold">{d.district}, {d.state}</div>
                        <div>{activeLayerMeta.label}: <strong>{formatNumber(val)}</strong> {activeLayerMeta.unit}</div>
                        <div className="text-[10px] text-slate-500">Approx. HQ marker · LGD unverified</div>
                      </div>
                    </LeafletTooltip>
                  </CircleMarker>
                );
              })}
            </MapContainer>
            {tileError && (
              <div className="absolute bottom-2 left-2 right-2 bg-amber-50 border border-amber-200 rounded px-2.5 py-1.5 text-[11px] text-amber-900 z-[500]">
                Base map tiles unavailable (offline/blocked). All pilot markers and the tabular view below remain fully functional.
              </div>
            )}
          </div>

          <div className="px-4 py-2 border-t border-nexus-border bg-slate-50 text-[11px] text-nexus-muted flex flex-wrap justify-between gap-2">
            <span>{COORDINATE_ATTRIBUTION}</span>
            <span className="tabular-nums">Scale max: {formatNumber(maxLayerVal)} {activeLayerMeta.unit}</span>
          </div>
        </Card>

        {/* Selected Region Panel */}
        <Card className="flex flex-col">
          <div className="flex items-start justify-between gap-2 mb-3">
            <div>
              <h2 className="text-sm font-semibold text-nexus-text">
                {selectedDistrict
                  ? selectedDistrict.district
                  : selectedStateSummary
                  ? selectedStateSummary.state
                  : 'Covered Pilot Region'}
              </h2>
              <p className="text-xs text-nexus-muted mt-0.5">
                {selectedDistrict
                  ? `${selectedDistrict.state} · LGD: ${selectedDistrict.lgdVerified ? selectedDistrict.lgdCode : 'Unverified (null)'}`
                  : selectedStateSummary
                  ? `${selectedStateSummary.districtCount} covered pilot districts`
                  : '12 districts (Punjab, Haryana, Delhi). Other Indian states/UTs are outside pilot coverage.'}
              </p>
            </div>
            <Badge variant="warning">Synthetic</Badge>
          </div>

          {selectedMetrics ? (
            <div className="grid grid-cols-2 gap-2.5 text-xs mb-4">
              <div className="p-2.5 rounded border border-nexus-border bg-slate-50">
                <div className="text-[10px] text-nexus-muted uppercase">Vacancies</div>
                <div className="text-base font-semibold tabular-nums mt-0.5">{formatNumber(selectedMetrics.jobDemandVacancies)}</div>
              </div>
              <div className="p-2.5 rounded border border-nexus-border bg-slate-50">
                <div className="text-[10px] text-nexus-muted uppercase">Seekers (rows)</div>
                <div className="text-base font-semibold tabular-nums mt-0.5">{formatNumber(selectedMetrics.availableJobSeekers)}</div>
              </div>
              <div className="p-2.5 rounded border border-nexus-border bg-slate-50">
                <div className="text-[10px] text-nexus-muted uppercase">Training Seats</div>
                <div className="text-base font-semibold tabular-nums mt-0.5">{formatNumber(selectedMetrics.trainingSeatsAvailable)}</div>
              </div>
              <div className="p-2.5 rounded border border-nexus-border bg-slate-50">
                <div className="text-[10px] text-nexus-muted uppercase">Placements</div>
                <div className="text-base font-semibold tabular-nums mt-0.5">{formatNumber(selectedMetrics.trainingPlacements)}</div>
              </div>
              <div className="p-2.5 rounded border border-nexus-border bg-slate-50">
                <div className="text-[10px] text-nexus-muted uppercase">Enrollments</div>
                <div className="text-base font-semibold tabular-nums mt-0.5">{formatNumber(selectedMetrics.trainingEnrolled)}</div>
              </div>
              <div className="p-2.5 rounded border border-nexus-border bg-slate-50">
                <div className="text-[10px] text-nexus-muted uppercase">Completions</div>
                <div className="text-base font-semibold tabular-nums mt-0.5">{formatNumber(selectedMetrics.trainingCompleted)}</div>
              </div>
            </div>
          ) : (
            <div className="mb-4 text-xs text-nexus-muted bg-slate-50 border border-nexus-border rounded-md p-3">
              Select a state or click any district marker/row to inspect separated demand, supply, and training capacity metrics. Regional gaps are never computed by subtracting aggregated stock and flow totals.
            </div>
          )}

          <div className="mt-auto pt-3 border-t border-nexus-border space-y-1.5">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-nexus-muted mb-2">
              Open Filtered Workspace
            </div>
            {[
              { to: `/demand${buildFilterQuery(filters)}`, label: 'Labour Demand' },
              { to: `/supply${buildFilterQuery(filters)}`, label: 'Skill Supply' },
              { to: `/forecasting${buildFilterQuery(filters)}`, label: 'Forecasting' },
              { to: `/skill-gaps${buildFilterQuery(filters)}`, label: 'Skill Gaps' },
              { to: `/recommendations${buildFilterQuery(filters)}`, label: 'Training Recommendations' }
            ].map((link) => (
              <Link
                key={link.to}
                to={link.to}
                className="flex items-center justify-between px-3 py-1.5 rounded-md text-xs font-medium text-nexus-text bg-slate-50 hover:bg-blue-50 hover:text-nexus-primary border border-nexus-border transition-colors"
              >
                <span>{link.label}</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            ))}
          </div>
        </Card>
      </div>

      {/* Selected District Sector Breakdown */}
      {selectedDistrict && (detailQuery.data?.data?.bySector || []).length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
          <MetricCard label="Selected District" value={selectedDistrict.district} sublabel={selectedDistrict.state} accent="blue" />
          <MetricCard label="Shortage Indicators" value={shortageCounts[selectedDistrict.districtId] ?? 0} sublabel="Heuristic district-trades" accent="red" />
          <MetricCard label="Oversupply Indicators" value={oversupplyCounts[selectedDistrict.districtId] ?? 0} sublabel="Heuristic district-trades" accent="teal" />
        </div>
      )}

      {/* Accessible Keyboard-Selectable Tabular Alternative */}
      <Card>
        <div className="mb-3">
          <h2 className="text-sm font-semibold text-nexus-text">District Comparison Table (Accessible Map Alternative)</h2>
          <p className="text-xs text-nexus-muted mt-0.5">
            Keyboard users can select any covered district directly below. States outside Punjab, Haryana, and Delhi have no pilot data.
          </p>
        </div>
        {visibleDistricts.length === 0 ? (
          <EmptyState title="No covered districts in selection" />
        ) : (
          <DataTable
            loading={pbQuery.isLoading || hrQuery.isLoading || dlQuery.isLoading}
            rows={visibleDistricts}
            rowKey={(r) => r.districtId}
            columns={[
              {
                key: 'district',
                label: 'District',
                render: (r) => (
                  <button
                    type="button"
                    onClick={() => handleSelectDistrict(r)}
                    className={`font-medium hover:underline text-left ${filters.districtId === r.districtId ? 'text-nexus-primary font-semibold' : 'text-nexus-text'}`}
                  >
                    {r.district}
                  </button>
                )
              },
              { key: 'state', label: 'State' },
              { key: 'jobDemandVacancies', label: 'Vacancies', align: 'right', render: (r) => formatNumber(r.flatMetrics.jobDemandVacancies) },
              { key: 'availableJobSeekers', label: 'Seekers (rows)', align: 'right', render: (r) => formatNumber(r.flatMetrics.availableJobSeekers) },
              { key: 'trainingSeatsAvailable', label: 'Seats', align: 'right', render: (r) => formatNumber(r.flatMetrics.trainingSeatsAvailable) },
              { key: 'shortageCount', label: 'Shortage Ind.', align: 'right', render: (r) => formatNumber(r.flatMetrics.shortageCount) },
              { key: 'oversupplyCount', label: 'Oversupply Ind.', align: 'right', render: (r) => formatNumber(r.flatMetrics.oversupplyCount) },
              { key: 'lgdCode', label: 'LGD Code', render: (r) => <span className="text-xs text-nexus-muted">{r.lgdVerified ? r.lgdCode : 'Unverified (null)'}</span> }
            ]}
          />
        )}
      </Card>
    </div>
  );
}

export default GeographyPage;
