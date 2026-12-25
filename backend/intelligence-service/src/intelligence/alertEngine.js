import crypto from 'node:crypto';

export const ALERT_RULE_VERSION = '1.1.0';

export const DEFAULT_ALERT_THRESHOLDS = Object.freeze({
  shortageCriticalRatio: 5.0,
  shortageHighRatio: 3.0,
  shortageMediumRatio: 1.5,
  oversupplyHighPct: -50,
  oversupplyMediumPct: -25,
  rapidGrowthHighPct: 30,
  rapidGrowthMediumPct: 15,
  capacityGapRatio: 1.25,
  staleDataMonths: 3,
  highUncertaintyWapePct: 25,
  policySource: 'heuristic_configurable_not_official_msde'
});

function deterministicAlertId(type, districtId, sectorId, tradeId, period) {
  const raw = [type, districtId || 'ALL', sectorId || 'ALL', tradeId || 'ALL', period || 'NA', ALERT_RULE_VERSION].join('|');
  return `ALT-${crypto.createHash('sha256').update(raw).digest('hex').slice(0, 12).toUpperCase()}`;
}

/**
 * Generates deduplicated, explainable rule-based alerts from gap + forecast items.
 */
export function generateAlertsFromAnalysis(
  entries = [],
  { thresholds = DEFAULT_ALERT_THRESHOLDS, now = new Date() } = {}
) {
  const alertsById = new Map();
  const generatedAt = now.toISOString();

  const pushAlert = (alert) => {
    if (!alertsById.has(alert.alertId)) {
      alertsById.set(alert.alertId, {
        ...alert,
        ruleVersion: ALERT_RULE_VERSION,
        policySource: thresholds.policySource,
        generatedAt
      });
    }
  };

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

    const period = gap?.reportingPeriod || forecast?.trainingEndPeriod || null;
    const baseGeo = { stateId, state, districtId, district, sectorId, sectorName, tradeId, tradeName, reportingPeriod: period };
    const isSynthetic = Boolean(gap?.isSynthetic ?? forecast?.isSynthetic ?? true);
    const isRetrospective = Boolean(forecast?.isRetrospective);
    const prov = { isSynthetic, sourceTypes: forecast?.sourceTypes || ['synthetic_demo'] };
    const alertFraming = {
      isVerifiedRealWorldEmergency: false,
      isRetrospective,
      supplyScenario: gap?.supplyScenario || null,
      supplySource: gap?.supportingMetrics?.supplySource || null,
      alertBasis: isSynthetic ? 'synthetic_pilot_indicator' : 'ingested_data_indicator'
    };

    if (!gap || gap.status === 'insufficient_data' || forecast?.status === 'insufficient_data') {
      const id = deterministicAlertId('INSUFFICIENT_DATA', districtId, sectorId, tradeId, period);
      pushAlert({
        alertId: id,
        alertType: 'INSUFFICIENT_DATA',
        severity: 'INFO',
        ...baseGeo,
        triggeringMetrics: { observations: forecast?.observations ?? 0 },
        explanation: `Insufficient chronological observations for ${tradeName || tradeId} in ${district || districtId} to produce validated forecasts or gap rankings.`,
        recommendedNextAction: 'Improve monthly district-trade reporting coverage before making seat allocation decisions.',
        ...alertFraming,
        dataProvenance: prov,
        isSynthetic
      });
      continue;
    }

    if (gap.absoluteGap > 0) {
      const ratio = gap.demandToSupplyRatio;
      const severity =
        gap.comparableAvailableSupply === 0 || (ratio !== null && ratio >= thresholds.shortageCriticalRatio)
          ? 'CRITICAL'
          : ratio !== null && ratio >= thresholds.shortageHighRatio
          ? 'HIGH'
          : ratio !== null && ratio >= thresholds.shortageMediumRatio
          ? 'MEDIUM'
          : 'LOW';

      const id = deterministicAlertId('SKILL_SHORTAGE', districtId, sectorId, tradeId, period);
      pushAlert({
        alertId: id,
        alertType: 'SKILL_SHORTAGE',
        severity,
        ...baseGeo,
        triggeringMetrics: {
          demandVacancies: gap.demandVacancies,
          availableJobSeekers: gap.comparableAvailableSupply,
          absoluteGap: gap.absoluteGap,
          demandToSupplyRatio: ratio
        },
        explanation: `Demand (${gap.demandVacancies} vacancies) exceeds comparable available job seekers (${gap.comparableAvailableSupply}) by ${gap.absoluteGap} (${gap.classification}) in ${district || districtId} for ${tradeName || tradeId}.`,
        recommendedNextAction: 'Review training seat capacity, placement conversion, and employer demand persistence.',
        ...alertFraming,
        dataProvenance: prov,
        isSynthetic
      });
    } else if (gap.absoluteGap < 0 && gap.relativeGapPct !== null && gap.relativeGapPct <= thresholds.oversupplyMediumPct) {
      const severity = gap.relativeGapPct <= thresholds.oversupplyHighPct ? 'HIGH' : 'MEDIUM';
      const id = deterministicAlertId('SKILL_OVERSUPPLY', districtId, sectorId, tradeId, period);
      pushAlert({
        alertId: id,
        alertType: 'SKILL_OVERSUPPLY',
        severity,
        ...baseGeo,
        triggeringMetrics: {
          demandVacancies: gap.demandVacancies,
          availableJobSeekers: gap.comparableAvailableSupply,
          absoluteGap: gap.absoluteGap,
          relativeGapPct: gap.relativeGapPct
        },
        explanation: `Available job seekers (${gap.comparableAvailableSupply}) exceed observed job vacancies (${gap.demandVacancies}) by ${Math.abs(gap.absoluteGap)} for ${tradeName || tradeId} in ${district || districtId}.`,
        recommendedNextAction: 'Audit batch intake against employer absorption before approving additional training seats.',
        ...alertFraming,
        dataProvenance: prov,
        isSynthetic
      });
    }

    if (gap.demandGrowthPct !== null && gap.demandGrowthPct >= thresholds.rapidGrowthMediumPct) {
      const severity = gap.demandGrowthPct >= thresholds.rapidGrowthHighPct ? 'HIGH' : 'MEDIUM';
      const id = deterministicAlertId('RAPID_DEMAND_GROWTH', districtId, sectorId, tradeId, period);
      pushAlert({
        alertId: id,
        alertType: 'RAPID_DEMAND_GROWTH',
        severity,
        ...baseGeo,
        triggeringMetrics: { demandGrowthPct: gap.demandGrowthPct, horizonMonths: forecast?.horizonMonths ?? 3 },
        explanation: `Forecast demand grows ${gap.demandGrowthPct}% over the ${forecast?.horizonMonths ?? 3}-month horizon for ${tradeName || tradeId} in ${district || districtId}.`,
        recommendedNextAction: 'Monitor emerging demand and assess instructor/equipment readiness.',
        ...alertFraming,
        dataProvenance: prov,
        isSynthetic
      });
    }

    const seats = gap.supportingMetrics?.trainingSeatsAvailable ?? null;
    if (seats !== null && seats > 0 && gap.demandVacancies / seats >= thresholds.capacityGapRatio) {
      const id = deterministicAlertId('TRAINING_CAPACITY_GAP', districtId, sectorId, tradeId, period);
      pushAlert({
        alertId: id,
        alertType: 'TRAINING_CAPACITY_GAP',
        severity: 'MEDIUM',
        ...baseGeo,
        triggeringMetrics: { demandVacancies: gap.demandVacancies, trainingSeatsAvailable: seats },
        explanation: `Job vacancies (${gap.demandVacancies}) exceed monthly training seat capacity (${seats}) for ${tradeName || tradeId} in ${district || districtId}.`,
        recommendedNextAction: 'Evaluate expanding batch utilization or reallocating underutilized seats.',
        ...alertFraming,
        dataProvenance: prov,
        isSynthetic
      });
    }

    if (forecast?.monthsSinceLastObservation !== null && forecast.monthsSinceLastObservation >= thresholds.staleDataMonths) {
      const id = deterministicAlertId('STALE_DATA', districtId, sectorId, tradeId, forecast.trainingEndPeriod);
      pushAlert({
        alertId: id,
        alertType: 'STALE_DATA',
        severity: 'LOW',
        ...baseGeo,
        triggeringMetrics: {
          trainingEndPeriod: forecast.trainingEndPeriod,
          monthsSinceLastObservation: forecast.monthsSinceLastObservation
        },
        explanation: `Latest observation (${forecast.trainingEndPeriod}) is ${forecast.monthsSinceLastObservation} months behind the current calendar month.`,
        recommendedNextAction: 'Ingest fresher reporting periods before committing operational budgets.',
        ...alertFraming,
        dataProvenance: prov,
        isSynthetic
      });
    }

    if (forecast?.evaluation?.wape !== null && forecast.evaluation.wape >= thresholds.highUncertaintyWapePct) {
      const id = deterministicAlertId('FORECAST_UNCERTAINTY', districtId, sectorId, tradeId, forecast.trainingEndPeriod);
      pushAlert({
        alertId: id,
        alertType: 'FORECAST_UNCERTAINTY',
        severity: 'LOW',
        ...baseGeo,
        triggeringMetrics: { wape: forecast.evaluation.wape, model: forecast.model },
        explanation: `Rolling-origin WAPE (${forecast.evaluation.wape}%) exceeds ${thresholds.highUncertaintyWapePct}% threshold for ${tradeName || tradeId} in ${district || districtId}.`,
        recommendedNextAction: 'Interpret point forecasts cautiously and review historical volatility.',
        ...alertFraming,
        dataProvenance: prov,
        isSynthetic
      });
    }
  }

  const severityOrder = { CRITICAL: 5, HIGH: 4, MEDIUM: 3, LOW: 2, INFO: 1 };
  return Array.from(alertsById.values()).sort((a, b) => {
    const sDiff = (severityOrder[b.severity] || 0) - (severityOrder[a.severity] || 0);
    if (sDiff !== 0) return sDiff;
    return a.alertId.localeCompare(b.alertId);
  });
}
