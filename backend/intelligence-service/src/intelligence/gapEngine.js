export const DEFAULT_GAP_THRESHOLDS = Object.freeze({
  severeRatio: 3.0,
  severeRelativePct: 50,
  moderateRatio: 1.5,
  moderateRelativePct: 25,
  mildOversupplyRelativePct: -25,
  heuristicWeights: Object.freeze({
    absoluteGapWeight: 0.45,
    relativeGapWeight: 0.30,
    demandGrowthWeight: 0.15,
    capacityConstraintWeight: 0.10
  })
});

/**
 * Calculates strictly comparable skill gap:
 *   Skill Gap = Job Demand Vacancies - Comparable Available Job Seekers
 *
 * Preserves training seats, certified candidates, graduates, actively seeking, and employed
 * workers as separate supporting metrics — NEVER merges them into a single supply figure.
 */
export function computeSkillGap({
  demandVacancies,
  availableJobSeekers,
  reportingPeriod = null,
  supplyPeriod = null,
  hasMixedProvenance = false,
  isForecast = false,
  supplyScenario = isForecast ? 'constant-supply-assumption' : 'observed',
  demandGrowthPct = null,
  supportingMetrics = {},
  isSynthetic = true,
  thresholds = DEFAULT_GAP_THRESHOLDS
}) {
  const periodAligned =
    isForecast || !reportingPeriod || !supplyPeriod ? null : reportingPeriod === supplyPeriod;
  const measurementCompatibility = {
    demandUnit: 'monthly_job_vacancies_expiry_unknown',
    supplyUnit: 'available_job_seekers_point_in_time_stock',
    demandPeriod: reportingPeriod,
    supplyPeriod: supplyPeriod || reportingPeriod,
    periodAligned,
    provenanceCompatible: !hasMixedProvenance,
    verifiedWorkerShortage: false,
    note:
      'Monthly job_postings lack expiryDate, so vacancy flow vs open stock is not strictly verified against point-in-time availableJobSeekers. Treat as a heuristic potential mismatch indicator.'
  };
  if (
    typeof demandVacancies !== 'number' ||
    !Number.isFinite(demandVacancies) ||
    demandVacancies < 0 ||
    typeof availableJobSeekers !== 'number' ||
    !Number.isFinite(availableJobSeekers) ||
    availableJobSeekers < 0
  ) {
    return {
      status: 'insufficient_data',
      reportingPeriod,
      isForecast,
      supplyScenario,
      demandVacancies: demandVacancies ?? null,
      comparableAvailableSupply: availableJobSeekers ?? null,
      absoluteGap: null,
      relativeGapPct: null,
      demandToSupplyRatio: null,
      classification: 'insufficient_data',
      indicatorType: 'heuristic_potential_mismatch_indicator',
      measurementCompatibility,
      prioritizationScore: null,
      isHeuristicScore: true,
      limitations: ['Comparable demand or availableJobSeekers figure missing or invalid'],
      supportingMetrics,
      isSynthetic
    };
  }

  const absoluteGap = demandVacancies - availableJobSeekers;
  const relativeGapPct =
    demandVacancies > 0 ? Number(((absoluteGap / demandVacancies) * 100).toFixed(2)) : null;
  const demandToSupplyRatio =
    availableJobSeekers > 0 ? Number((demandVacancies / availableJobSeekers).toFixed(2)) : null;

  let classification = 'balanced';
  if (absoluteGap > 0) {
    if (
      availableJobSeekers === 0 ||
      (demandToSupplyRatio !== null && demandToSupplyRatio >= thresholds.severeRatio) ||
      (relativeGapPct !== null && relativeGapPct >= thresholds.severeRelativePct)
    ) {
      classification = 'severe_shortage';
    } else if (
      (demandToSupplyRatio !== null && demandToSupplyRatio >= thresholds.moderateRatio) ||
      (relativeGapPct !== null && relativeGapPct >= thresholds.moderateRelativePct)
    ) {
      classification = 'moderate_shortage';
    } else {
      classification = 'mild_shortage';
    }
  } else if (absoluteGap < 0) {
    if (relativeGapPct !== null && relativeGapPct <= thresholds.mildOversupplyRelativePct) {
      classification = 'oversupply';
    } else {
      classification = 'mild_oversupply';
    }
  }

  const w = thresholds.heuristicWeights;
  const absNorm = Math.min(1, Math.max(0, absoluteGap) / 200);
  const relNorm = relativeGapPct !== null ? Math.min(1, Math.max(0, relativeGapPct) / 100) : 0;
  const growthNorm = demandGrowthPct !== null ? Math.min(1, Math.max(0, demandGrowthPct) / 50) : 0;
  const capSeats = supportingMetrics.trainingSeatsAvailable ?? null;
  const capNorm =
    capSeats !== null && demandVacancies > 0
      ? Math.min(1, Math.max(0, (demandVacancies - capSeats) / demandVacancies))
      : 0;

  const prioritizationScore =
    absoluteGap > 0
      ? Number(
          (
            (absNorm * w.absoluteGapWeight +
              relNorm * w.relativeGapWeight +
              growthNorm * w.demandGrowthWeight +
              capNorm * w.capacityConstraintWeight) *
            100
          ).toFixed(1)
        )
      : 0;

  const limitations = [
    'Heuristic prioritization score (non-official methodology); requires human planner review.'
  ];
  if (availableJobSeekers === 0) {
    limitations.push('Demand-to-supply ratio omitted (availableJobSeekers is zero).');
  }
  if (demandVacancies === 0) {
    limitations.push('Relative gap percentage omitted (jobDemandVacancies is zero).');
  }
  if (isForecast) {
    limitations.push('Uses constant-supply-assumption holding latest observed availableJobSeekers fixed.');
  }

  if (periodAligned === false) {
    limitations.push(`Demand period (${reportingPeriod}) differs from supply period (${supplyPeriod}).`);
  }
  if (hasMixedProvenance) {
    limitations.push('Demand and supply mix synthetic and non-synthetic sources.');
  }
  limitations.push('Indicative potential mismatch only — not a verified real-world worker shortage.');

  return {
    status: 'ok',
    reportingPeriod,
    isForecast,
    supplyScenario,
    indicatorType: 'heuristic_potential_mismatch_indicator',
    measurementCompatibility,
    demandVacancies,
    comparableAvailableSupply: availableJobSeekers,
    absoluteGap,
    relativeGapPct,
    demandToSupplyRatio,
    classification,
    demandGrowthPct,
    prioritizationScore,
    isHeuristicScore: true,
    heuristicWeights: thresholds.heuristicWeights,
    limitations,
    supportingMetrics,
    isSynthetic
  };
}

/**
 * Ranks gap items deterministically by shortage/oversupply criteria.
 */
export function rankGapItems(items = [], { direction = 'shortage', sortBy = 'prioritizationScore' } = {}) {
  const valid = items.filter((i) => i.status === 'ok');
  const filtered =
    direction === 'shortage'
      ? valid.filter((i) => i.absoluteGap > 0)
      : direction === 'oversupply'
      ? valid.filter((i) => i.absoluteGap < 0)
      : valid;

  const keyVal = (item) => {
    if (sortBy === 'absoluteGap') return direction === 'oversupply' ? -item.absoluteGap : item.absoluteGap;
    if (sortBy === 'relativeGapPct') {
      return item.relativeGapPct !== null
        ? direction === 'oversupply'
          ? -item.relativeGapPct
          : item.relativeGapPct
        : -Infinity;
    }
    if (sortBy === 'demandGrowthPct') return item.demandGrowthPct ?? -Infinity;
    return direction === 'oversupply' ? -item.absoluteGap : item.prioritizationScore ?? 0;
  };

  return [...filtered].sort((a, b) => {
    const diff = keyVal(b) - keyVal(a);
    if (diff !== 0) return diff;
    // Deterministic tie-breaker
    return `${a.districtId || ''}|${a.sectorId || ''}|${a.tradeId || ''}`.localeCompare(
      `${b.districtId || ''}|${b.sectorId || ''}|${b.tradeId || ''}`
    );
  });
}
