import { createContext, useCallback, useContext, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';

const FilterContext = createContext(null);

const FILTER_KEYS = ['stateId', 'districtId', 'sectorId', 'tradeId', 'fromPeriod', 'toPeriod', 'horizonMonths', 'basis'];

export function FilterProvider({ children }) {
  const [searchParams, setSearchParams] = useSearchParams();

  const filters = useMemo(() => {
    const horizonRaw = searchParams.get('horizonMonths');
    const basisRaw = searchParams.get('basis');
    return {
      stateId: searchParams.get('stateId') || '',
      districtId: searchParams.get('districtId') || '',
      sectorId: searchParams.get('sectorId') || '',
      tradeId: searchParams.get('tradeId') || '',
      fromPeriod: searchParams.get('fromPeriod') || '',
      toPeriod: searchParams.get('toPeriod') || '',
      horizonMonths: horizonRaw === '6' ? '6' : '3',
      basis: basisRaw === 'forecast' ? 'forecast' : 'observed'
    };
  }, [searchParams]);

  const updateFilters = useCallback(
    (patch = {}) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          const merged = { ...Object.fromEntries(prev.entries()), ...patch };

          // Dependent resets: changing state clears district; changing sector clears trade
          if (Object.prototype.hasOwnProperty.call(patch, 'stateId') && patch.stateId !== (prev.get('stateId') || '')) {
            delete merged.districtId;
            next.delete('districtId');
          }
          if (Object.prototype.hasOwnProperty.call(patch, 'sectorId') && patch.sectorId !== (prev.get('sectorId') || '')) {
            delete merged.tradeId;
            next.delete('tradeId');
          }

          // Reset pagination whenever global filters change
          next.delete('page');

          for (const key of FILTER_KEYS) {
            const val = merged[key];
            if (val === undefined || val === null || val === '') {
              next.delete(key);
            } else {
              next.set(key, String(val));
            }
          }
          return next;
        },
        { replace: true }
      );
    },
    [setSearchParams]
  );

  const resetFilters = useCallback(() => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const key of FILTER_KEYS) next.delete(key);
        next.delete('page');
        return next;
      },
      { replace: true }
    );
  }, [setSearchParams]);

  const analyticsParams = useMemo(() => {
    const out = {};
    for (const k of ['stateId', 'districtId', 'sectorId', 'tradeId', 'fromPeriod', 'toPeriod']) {
      if (filters[k]) out[k] = filters[k];
    }
    return out;
  }, [filters]);

  const activeFilterCount = useMemo(
    () =>
      ['stateId', 'districtId', 'sectorId', 'tradeId', 'fromPeriod', 'toPeriod'].filter(
        (k) => Boolean(filters[k])
      ).length,
    [filters]
  );

  const value = useMemo(
    () => ({
      filters,
      analyticsParams,
      activeFilterCount,
      updateFilters,
      resetFilters
    }),
    [filters, analyticsParams, activeFilterCount, updateFilters, resetFilters]
  );

  return <FilterContext.Provider value={value}>{children}</FilterContext.Provider>;
}

export function useFilters() {
  const ctx = useContext(FilterContext);
  if (!ctx) {
    throw new Error('useFilters must be used inside a FilterProvider');
  }
  return ctx;
}
