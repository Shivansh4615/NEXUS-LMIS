import { useQuery } from '@tanstack/react-query';
import { Filter, X } from 'lucide-react';
import { useFilters } from '../../context/FilterContext.jsx';
import { fetchGeography, fetchSectors, fetchStateDistricts, fetchTrades } from '../../services/lmisService.js';
import { Button } from '../ui/Button.jsx';
import { Select } from '../ui/Primitives.jsx';

export function FilterBar({ showHorizon = false, showBasis = false, showPeriodRange = true }) {
  const { filters, activeFilterCount, updateFilters, resetFilters } = useFilters();

  const geoQuery = useQuery({
    queryKey: ['taxonomy', 'states'],
    queryFn: ({ signal }) => fetchGeography({}, signal),
    staleTime: 10 * 60 * 1000
  });

  const districtsQuery = useQuery({
    queryKey: ['taxonomy', 'districts', filters.stateId],
    queryFn: ({ signal }) => fetchStateDistricts(filters.stateId, { limit: 100 }, signal),
    enabled: Boolean(filters.stateId),
    staleTime: 10 * 60 * 1000
  });

  const sectorsQuery = useQuery({
    queryKey: ['taxonomy', 'sectors'],
    queryFn: ({ signal }) => fetchSectors({ limit: 100 }, signal),
    staleTime: 10 * 60 * 1000
  });

  const tradesQuery = useQuery({
    queryKey: ['taxonomy', 'trades', filters.sectorId],
    queryFn: ({ signal }) => fetchTrades(filters.sectorId ? { sectorId: filters.sectorId, limit: 100 } : { limit: 100 }, signal),
    staleTime: 10 * 60 * 1000
  });

  const stateOptions = (geoQuery.data?.data?.items || []).map((s) => ({
    value: s.stateId,
    label: s.state
  }));

  const districtOptions = (districtsQuery.data?.data?.items || []).map((d) => ({
    value: d.districtId,
    label: d.district
  }));

  const sectorOptions = (sectorsQuery.data?.data?.items || []).map((s) => ({
    value: s.sectorId,
    label: s.name
  }));

  const tradeOptions = (tradesQuery.data?.data?.items || []).map((t) => ({
    value: t.tradeId,
    label: t.tradeName
  }));

  return (
    <div className="bg-white border border-nexus-border rounded-lg p-3.5 mb-5 shadow-card" role="region" aria-label="Global data filters">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-nexus-text">
          <Filter className="h-3.5 w-3.5 text-nexus-primary" aria-hidden="true" />
          Filters
          {activeFilterCount > 0 && (
            <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-blue-50 text-nexus-primary text-[11px] tabular-nums">
              {activeFilterCount} active
            </span>
          )}
        </div>
        {activeFilterCount > 0 && (
          <Button variant="ghost" size="sm" onClick={resetFilters}>
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            Clear all
          </Button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6 gap-3">
        <Select
          id="filter-state"
          label="State"
          placeholder="All states"
          options={stateOptions}
          value={filters.stateId}
          onChange={(e) => updateFilters({ stateId: e.target.value })}
        />
        <Select
          id="filter-district"
          label="District"
          placeholder={filters.stateId ? 'All districts' : 'Select state first'}
          disabled={!filters.stateId}
          options={districtOptions}
          value={filters.districtId}
          onChange={(e) => updateFilters({ districtId: e.target.value })}
        />
        <Select
          id="filter-sector"
          label="Sector"
          placeholder="All sectors"
          options={sectorOptions}
          value={filters.sectorId}
          onChange={(e) => updateFilters({ sectorId: e.target.value })}
        />
        <Select
          id="filter-trade"
          label="Trade"
          placeholder="All trades"
          options={tradeOptions}
          value={filters.tradeId}
          onChange={(e) => updateFilters({ tradeId: e.target.value })}
        />
        {showPeriodRange && (
          <div>
            <label htmlFor="filter-from" className="block text-[11px] font-medium text-nexus-muted uppercase tracking-wide mb-1">
              From Period
            </label>
            <input
              id="filter-from"
              type="month"
              value={filters.fromPeriod}
              max={filters.toPeriod || '2026-06'}
              onChange={(e) => updateFilters({ fromPeriod: e.target.value })}
              className="w-full rounded-md border border-nexus-border bg-white px-2.5 py-1.5 text-sm text-nexus-text focus:border-nexus-primary focus:outline-none focus:ring-2 focus:ring-nexus-primary/20"
            />
          </div>
        )}
        {showPeriodRange && (
          <div>
            <label htmlFor="filter-to" className="block text-[11px] font-medium text-nexus-muted uppercase tracking-wide mb-1">
              To Period
            </label>
            <input
              id="filter-to"
              type="month"
              value={filters.toPeriod}
              min={filters.fromPeriod || '2025-01'}
              onChange={(e) => updateFilters({ toPeriod: e.target.value })}
              className="w-full rounded-md border border-nexus-border bg-white px-2.5 py-1.5 text-sm text-nexus-text focus:border-nexus-primary focus:outline-none focus:ring-2 focus:ring-nexus-primary/20"
            />
          </div>
        )}
        {showHorizon && (
          <Select
            id="filter-horizon"
            label="Forecast Horizon"
            placeholder={null}
            options={[
              { value: '3', label: '3 Months' },
              { value: '6', label: '6 Months' }
            ]}
            value={filters.horizonMonths}
            onChange={(e) => updateFilters({ horizonMonths: e.target.value })}
          />
        )}
        {showBasis && (
          <Select
            id="filter-basis"
            label="Gap Basis"
            placeholder={null}
            options={[
              { value: 'observed', label: 'Observed (latest)' },
              { value: 'forecast', label: 'Forecast (constant supply)' }
            ]}
            value={filters.basis}
            onChange={(e) => updateFilters({ basis: e.target.value })}
          />
        )}
      </div>
    </div>
  );
}
