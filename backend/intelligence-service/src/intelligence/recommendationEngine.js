import crypto from 'node:crypto';

export const RECOMMENDATION_RULE_VERSION = '1.1.0';

function deterministicRecId(action, districtId, sectorId, tradeId, period) {
  const raw = [action, districtId, sectorId, tradeId, period || 'NA', RECOMMENDATION_RULE_VERSION].join('|');
  return `REC-${crypto.createHash('sha256').update(raw).digest('hex').slice(0, 12).toUpperCase()}`;
}

/**
 * Generates evidence-backed, advisory training recommendations.
 * - Never equates 1 seat = 1 guaranteed worker/placement.
 * - Uses only observed completion & placement rates; falls back to qualitative guidance when missing.
 * - Always flags advisoryOnly: true and requiresHumanPlannerReview: true.
 */
export function generateRecommendationsFromAnalysis(entries = [], { now = new Date() } = {}) {
  const recs = [];
  const generatedAt = now.toISOString();

  for (const entry of entries) {
    const {
      stateId,
      state,
      districtId,
      district,
      sectorId,
      sectorName,
      tradeId,
      tradeName,
      gap,
      forecast
    } = entry;

    const currentDemand = gap?.supportingMetrics?.currentObservedDemand ?? null;
    const forecastDemand = gap?.demandVacancies ?? null;
    const comparableSupply = gap?.comparableAvailableSupply ?? null;
    const trainingSeats = gap?.supportingMetrics?.trainingSeatsAvailable ?? null;
    const enrolled = gap?.supportingMetrics?.trainingEnrolled ?? null;
    const completed = gap?.supportingMetrics?.trainingCompleted ?? null;
    const placements = gap?.supportingMetrics?.trainingPlacements ?? null;
    const period = gap?.reportingPeriod || forecast?.trainingEndPeriod || null;
    const isSynthetic = Boolean(gap?.isSynthetic ?? forecast?.isSynthetic ?? true);

    const capacityPeriod = gap?.supportingMetrics?.capacityPeriod || null;
    const capacityPeriodAligned = !capacityPeriod || !period ? false : capacityPeriod === period;
    const validFunnelCounts =
      enrolled !== null &&
      enrolled > 0 &&
      completed !== null &&
      completed >= 0 &&
      completed <= enrolled &&
      placements !== null &&
      placements >= 0 &&
      placements <= completed;

    const observedCompletionRate = validFunnelCounts
      ? Number((completed / enrolled).toFixed(4))
      : null;
    const observedPlacementRate =
      validFunnelCounts && completed > 0
        ? Number((placements / completed).toFixed(4))
        : null;
    const effectiveYieldRate =
      validFunnelCounts && completed > 0
        ? Number((placements / enrolled).toFixed(4))
        : null;

    let action = 'MONITOR_EMERGING_DEMAND';
    let priority = 'LOW';
    let estimatedAdditionalSeats = null;
    let seatEstimateType = null;
    let explanation = '';
    const assumptions = ['Advisory heuristic recommendation requiring human planner review.'];
    const dataLimitations = [];

    if (isSynthetic) {
      dataLimitations.push('Derived from synthetic pilot data (Punjab, Haryana, Delhi); not nationally representative.');
    }
    if (gap?.isForecast) {
      assumptions.push('Uses constant-supply-assumption for forecast-horizon gap evaluation.');
    } else if (gap?.supplyScenario === 'prior-period-constant-supply-assumption') {
      assumptions.push(`Uses prior-period-constant-supply-assumption (supplyPeriod=${gap?.supportingMetrics?.supplyPeriod || 'unknown'} < demandPeriod=${period || 'unknown'}).`);
    }
    if (capacityPeriod && period && !capacityPeriodAligned) {
      dataLimitations.push(`Training capacity period (${capacityPeriod}) does not match demand period (${period}).`);
    }
    if (enrolled !== null && completed !== null && placements !== null && !validFunnelCounts) {
      dataLimitations.push('Anomalous training funnel counts (completed > enrolled or placements > completed); numerical seat target suppressed.');
    }

    if (!gap || gap.status === 'insufficient_data' || forecast?.status === 'insufficient_data') {
      action = 'IMPROVE_DATA_COLLECTION';
      priority = 'LOW';
      explanation = `Data for ${tradeName || tradeId} in ${district || districtId} is insufficient to recommend numerical capacity adjustments.`;
      dataLimitations.push('Insufficient chronological history or missing comparable supply counts.');
    } else if (gap.classification === 'severe_shortage' || gap.classification === 'moderate_shortage') {
      priority = gap.classification === 'severe_shortage' ? 'CRITICAL' : 'HIGH';
      if (trainingSeats !== null && enrolled !== null && trainingSeats > 0 && enrolled / trainingSeats < 0.75) {
        action = 'REVIEW_CAPACITY_UTILIZATION';
        explanation = `${tradeName || tradeId} in ${district || districtId} faces a ${gap.classification.replace('_', ' ')} (gap: ${gap.absoluteGap}), while seat utilization is ${Math.round((enrolled / trainingSeats) * 100)}%. Review mobilization and dropouts before expanding infrastructure.`;
      } else {
        action = 'EXPAND_TRAINING_CAPACITY';
        if (validFunnelCounts && capacityPeriodAligned && effectiveYieldRate !== null && effectiveYieldRate > 0) {
          // Account for observed completion × placement-per-completed yield (= placements / enrolled)
          // Never equates 1 seat = 1 placed worker; explicitly labeled conditional gross seat equivalent
          estimatedAdditionalSeats = Math.ceil(gap.absoluteGap / effectiveYieldRate);
          seatEstimateType = 'conditional_gross_seat_equivalent';
          explanation = `${tradeName || tradeId} in ${district || districtId} shows a projected mismatch of ${gap.absoluteGap}. Using observed completion (${(observedCompletionRate * 100).toFixed(2)}%, denominator=enrolled) × placement (${(observedPlacementRate * 100).toFixed(2)}%, denominator=completed) yield (${(effectiveYieldRate * 100).toFixed(2)}%), a conditional gross seat equivalent is ${estimatedAdditionalSeats} seats (does NOT net out in-flight enrolled cohorts or batch lead time).`;
          assumptions.push('Assumes historical completion and placement rates hold constant across incremental batches.');
          assumptions.push('Does not equate 1 training seat with 1 placed worker.');
          dataLimitations.push('Does not net out expected graduates from currently enrolled cohorts or training lead time relative to the forecast horizon.');
        } else {
          explanation = `${tradeName || tradeId} in ${district || districtId} shows a projected shortage indicator (gap: ${gap.absoluteGap}). Qualitative expansion review recommended; numerical seat target omitted due to missing, misaligned, or invalid completion/placement evidence.`;
          dataLimitations.push('Missing, period-misaligned, or invalid completion/placement evidence; numerical seat target omitted.');
        }
      }
    } else if (gap.classification === 'oversupply') {
      action = 'REVIEW_POTENTIAL_OVERSUPPLY';
      priority = 'MEDIUM';
      explanation = `${tradeName || tradeId} in ${district || districtId} shows potential oversupply (available job seekers exceed demand by ${Math.abs(gap.absoluteGap)}). Evaluate reallocating seats toward shortage trades within ${sectorName || sectorId}.`;
    } else if (gap.demandGrowthPct !== null && gap.demandGrowthPct >= 15) {
      action = 'PRIORITIZE_EMERGING_TRADE';
      priority = 'MEDIUM';
      explanation = `Demand for ${tradeName || tradeId} in ${district || districtId} is forecast to grow ${gap.demandGrowthPct}% over the ${forecast?.horizonMonths ?? 3}-month horizon. Monitor employer intake closely.`;
    } else {
      action = 'MONITOR_EMERGING_DEMAND';
      priority = 'LOW';
      explanation = `${tradeName || tradeId} in ${district || districtId} is currently balanced or mildly constrained (gap: ${gap.absoluteGap}). Continue periodic monitoring.`;
    }

    recs.push({
      recommendationId: deterministicRecId(action, districtId, sectorId, tradeId, period),
      ruleVersion: RECOMMENDATION_RULE_VERSION,
      priority,
      advisoryOnly: true,
      requiresHumanPlannerReview: true,
      stateId,
      state,
      districtId,
      district,
      sectorId,
      sectorName,
      tradeId,
      tradeName,
      reportingPeriod: period,
      currentDemand,
      forecastDemand,
      comparableCandidateSupply: comparableSupply,
      existingTrainingCapacity: trainingSeats,
      estimatedGap: gap?.absoluteGap ?? null,
      supplyScenario: gap?.supplyScenario || null,
      supplySource: gap?.supportingMetrics?.supplySource || null,
      estimatedAdditionalSeats,
      seatEstimateType,
      proposedAction: action,
      explanation,
      supportingMetrics: {
        observedCompletionRate,
        completionRateDenominator: 'enrolledCandidates',
        observedPlacementRate,
        placementRateDenominator: 'completedCandidates',
        effectiveYieldRate,
        netsOutInFlightCohorts: false,
        capacityPeriod,
        capacityPeriodAligned,
        trainingEnrolled: enrolled,
        trainingCompleted: completed,
        trainingPlacements: placements,
        prioritizationScore: gap?.prioritizationScore ?? null
      },
      assumptions,
      dataLimitations,
      isSynthetic,
      generatedAt
    });
  }

  const priorityRank = { CRITICAL: 4, HIGH: 3, MEDIUM: 2, LOW: 1 };
  return recs.sort((a, b) => {
    const pDiff = (priorityRank[b.priority] || 0) - (priorityRank[a.priority] || 0);
    if (pDiff !== 0) return pDiff;
    return (b.estimatedGap ?? -Infinity) - (a.estimatedGap ?? -Infinity);
  });
}
