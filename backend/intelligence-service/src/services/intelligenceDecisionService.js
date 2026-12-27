import { ALERT_RULE_VERSION, DEFAULT_ALERT_THRESHOLDS, generateAlertsFromAnalysis } from '../intelligence/alertEngine.js';
import { generateDemandForecast } from '../intelligence/forecastEngine.js';
import { FORECAST_MODEL_VERSION, MODEL_SPECS } from '../intelligence/forecastModels.js';
import { DEFAULT_GAP_THRESHOLDS, computeSkillGap, rankGapItems } from '../intelligence/gapEngine.js';
import { RECOMMENDATION_RULE_VERSION, generateRecommendationsFromAnalysis } from '../intelligence/recommendationEngine.js';

function paginate(items = [], page = 1, limit = 25) {
  const safePage = Math.max(1, Number(page) || 1);
  const safeLimit = Math.max(1, Math.min(180, Number(limit) || 25));
  const total = items.length;
  const start = (safePage - 1) * safeLimit;
  return {
    items: items.slice(start, start + safeLimit),
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      totalPages: Math.max(1, Math.ceil(total / safeLimit))
    }
  };
}

function summarizeProvenance(groups = []) {
  let containsSyntheticData = false;
  const sourceTypes = new Set();
  for (const g of groups) {
    for (const r of g.rawRows || []) {
      if (r.isSynthetic) containsSyntheticData = true;
      if (r.sourceType) sourceTypes.add(r.sourceType);
    }
  }
  return {
    containsSyntheticData,
    isSyntheticOnly:
      containsSyntheticData && sourceTypes.size === 1 && sourceTypes.has('synthetic_demo'),
    sourceTypes: [...sourceTypes].sort(),
    scopeNote: containsSyntheticData
      ? 'Pilot dataset covers 12 synthetic districts (Punjab, Haryana, Delhi); not nationally representative.'
      : 'Derived from ingested non-synthetic datasets.'
  };
}

export class IntelligenceDecisionService {
  constructor(forecastRepository, { nowProvider = () => new Date() } = {}) {
    if (!forecastRepository) {
      throw new TypeError('IntelligenceDecisionService requires a forecastRepository');
    }
    this.forecastRepository = forecastRepository;
    this.nowProvider = nowProvider;
  }

  async _evaluateAll(filters = {}) {
    const start = performance.now();
    const now = this.nowProvider();
    const horizonMonths = Number(filters.horizonMonths) === 6 ? 6 : 3;
    const basis = filters.basis === 'forecast' ? 'forecast' : 'observed';

    const { seriesGroups, totalSeriesAvailable, truncated } =
      await this.forecastRepository.loadAnalysisInputs(filters);

    const entries = seriesGroups.map((group) => {
      const forecast = generateDemandForecast({
        rawRows: group.rawRows,
        districtId: group.districtId,
        stateId: group.stateId,
        sectorId: group.sectorId,
        tradeId: group.tradeId,
        horizonMonths,
        now
      });

      const currentDemand =
        typeof group.latestHistoricalRow?.value === 'number'
          ? group.latestHistoricalRow.value
          : null;

      const lastPred =
        forecast.predictions.length > 0
          ? forecast.predictions[forecast.predictions.length - 1]
          : null;
      const demandGrowthPct =
        currentDemand !== null && currentDemand > 0 && lastPred
          ? Number((((lastPred.predictedDemand - currentDemand) / currentDemand) * 100).toFixed(2))
          : null;

      // Strictly prefer same-period skilled_candidates.availableJobSeekers.
      // If skilled_candidates lags behind demandPeriod, use historical_demand's same-period
      // availableJobSeekersCount before ever falling back to a prior-period stock (which is
      // explicitly labeled 'prior-period-constant-supply-assumption', never 'observed').
      const demandPeriod = group.latestHistoricalRow?.reportingPeriod || null;
      const latestSupplyPeriod = group.latestSupply?.reportingPeriod || null;
      const supplyMatchesDemandPeriod =
        Boolean(latestSupplyPeriod) &&
        Boolean(demandPeriod) &&
        latestSupplyPeriod === demandPeriod &&
        typeof group.latestSupply?.availableJobSeekers === 'number';
      const histHasSamePeriodSupply =
        typeof group.latestHistoricalRow?.availableJobSeekersCount === 'number';

      let availableJobSeekers = null;
      let supplyPeriod = null;
      let observedSupplyScenario = 'observed';
      let supplySource = 'unavailable';
      let supplyHasSynthetic = Boolean(group.latestHistoricalRow?.isSynthetic);

      if (supplyMatchesDemandPeriod) {
        availableJobSeekers = group.latestSupply.availableJobSeekers;
        supplyPeriod = latestSupplyPeriod;
        observedSupplyScenario = 'observed';
        supplySource = 'skilled_candidates';
        supplyHasSynthetic = Boolean(group.latestSupply?.hasSynthetic);
      } else if (histHasSamePeriodSupply) {
        availableJobSeekers = group.latestHistoricalRow.availableJobSeekersCount;
        supplyPeriod = demandPeriod;
        observedSupplyScenario = 'observed';
        supplySource = 'historical_demand_snapshot';
        supplyHasSynthetic = Boolean(group.latestHistoricalRow?.isSynthetic);
      } else if (
        Boolean(latestSupplyPeriod) &&
        Boolean(demandPeriod) &&
        latestSupplyPeriod < demandPeriod &&
        typeof group.latestSupply?.availableJobSeekers === 'number'
      ) {
        availableJobSeekers = group.latestSupply.availableJobSeekers;
        supplyPeriod = latestSupplyPeriod;
        observedSupplyScenario = 'prior-period-constant-supply-assumption';
        supplySource = 'skilled_candidates_prior_period';
        supplyHasSynthetic = Boolean(group.latestSupply?.hasSynthetic);
      }

      const hasMixedProvenance =
        Boolean(forecast.isSynthetic) !== supplyHasSynthetic ||
        (Array.isArray(forecast.sourceTypes) && forecast.sourceTypes.length > 1);

      const supportingMetrics = {
        currentObservedDemand: currentDemand,
        latestForecastDemand: lastPred?.predictedDemand ?? null,
        horizonMonths,
        supplyPeriod,
        supplySource,
        capacityPeriod: group.latestCapacity?.reportingPeriod || null,
        trainingSeatsAvailable:
          group.latestCapacity?.trainingSeatsAvailable ??
          group.latestHistoricalRow?.trainingSeatsCount ??
          null,
        trainingEnrolled:
          group.latestCapacity?.trainingEnrolled ??
          group.latestHistoricalRow?.enrolledCandidatesCount ??
          null,
        trainingCompleted: group.latestCapacity?.trainingCompleted ?? null,
        trainingPlacements: group.latestCapacity?.trainingPlacements ?? null,
        certifiedCandidates:
          group.latestSupply?.certifiedCandidates ??
          group.latestHistoricalRow?.certifiedCandidatesCount ??
          null,
        trainingGraduates: group.latestSupply?.trainingGraduates ?? null,
        activelySeeking: group.latestSupply?.activelySeeking ?? null,
        employedWorkers:
          group.latestSupply?.employedWorkers ??
          group.latestHistoricalRow?.employedWorkersCount ??
          null
      };

      const observedGap = computeSkillGap({
        demandVacancies: currentDemand,
        availableJobSeekers,
        reportingPeriod: demandPeriod,
        supplyPeriod,
        hasMixedProvenance,
        isForecast: false,
        supplyScenario: observedSupplyScenario,
        demandGrowthPct,
        supportingMetrics,
        isSynthetic: forecast.isSynthetic
      });

      const forecastGap = lastPred
        ? computeSkillGap({
            demandVacancies: lastPred.predictedDemand,
            availableJobSeekers,
            reportingPeriod: lastPred.period,
            supplyPeriod,
            hasMixedProvenance,
            isForecast: true,
            supplyScenario: 'constant-supply-assumption',
            demandGrowthPct,
            supportingMetrics,
            isSynthetic: forecast.isSynthetic
          })
        : null;

      const activeGap = basis === 'forecast' && forecastGap ? forecastGap : observedGap;

      return {
        stateId: group.stateId,
        state: group.state,
        districtId: group.districtId,
        district: group.district,
        lgdCode: group.lgdCode,
        lgdVerified: group.lgdVerified,
        sectorId: group.sectorId,
        sectorName: group.sectorName,
        tradeId: group.tradeId,
        tradeName: group.tradeName,
        ncoCode: group.ncoCode,
        ncoVerified: group.ncoVerified,
        nsqfLevel: group.nsqfLevel,
        nsqfVerified: group.nsqfVerified,
        forecast,
        observedGap,
        forecastGap,
        gap: activeGap
      };
    });

    const queryDurationMs = Number((performance.now() - start).toFixed(2));
    return {
      entries,
      queryDurationMs,
      totalSeriesAvailable,
      truncated,
      dataProvenance: summarizeProvenance(seriesGroups),
      now
    };
  }

  async getModelCatalog(correlationId = null) {
    return {
      data: {
        modelVersion: FORECAST_MODEL_VERSION,
        alertRuleVersion: ALERT_RULE_VERSION,
        recommendationRuleVersion: RECOMMENDATION_RULE_VERSION,
        architecture: 'node-statistical-baselines',
        supportedHorizons: [3, 6],
        models: MODEL_SPECS,
        evaluationMethod: 'chronological_rolling_origin_1step',
        gapThresholds: DEFAULT_GAP_THRESHOLDS,
        alertThresholds: DEFAULT_ALERT_THRESHOLDS,
        limitations: [
          'Minimum 6 monthly observations required to forecast and 9 for rolling-origin evaluation.',
          'Pilot dataset covers 18 monthly periods (2025-01 to 2026-06) of synthetic data; seasonal SARIMA/Prophet models are deferred until >=24–36 months of real data exist.',
          'Forecast-period gap calculations assume constant-supply-assumption unless updated supply forecasts are provided.'
        ]
      },
      meta: {
        correlationId,
        modelVersion: FORECAST_MODEL_VERSION,
        queryDurationMs: 0,
        generatedAt: this.nowProvider().toISOString()
      }
    };
  }

  async getDemandForecasts(filters = {}, correlationId = null) {
    const evalOut = await this._evaluateAll(filters);
    const modelDistribution = {};
    let forecastableSeries = 0;
    let insufficientDataSeries = 0;
    let retrospectiveCount = 0;

    const items = evalOut.entries.map((e) => {
      const f = e.forecast;
      if (f.status === 'ok') {
        forecastableSeries += 1;
        modelDistribution[f.model] = (modelDistribution[f.model] || 0) + 1;
      } else {
        insufficientDataSeries += 1;
      }
      if (f.isRetrospective) retrospectiveCount += 1;

      return {
        forecastId: f.forecastId,
        status: f.status,
        stateId: e.stateId,
        state: e.state,
        districtId: e.districtId,
        district: e.district,
        sectorId: e.sectorId,
        sectorName: e.sectorName,
        tradeId: e.tradeId,
        tradeName: e.tradeName,
        metric: f.metric,
        model: f.model,
        modelName: f.modelName || null,
        modelVersion: f.modelVersion,
        selectionReason: f.selectionReason,
        horizonMonths: f.horizonMonths,
        firstObservedPeriod: f.firstObservedPeriod,
        trainingEndPeriod: f.trainingEndPeriod,
        observations: f.observations,
        isRetrospective: f.isRetrospective,
        monthsSinceLastObservation: f.monthsSinceLastObservation,
        predictions: f.predictions,
        evaluation: f.evaluation,
        uncertainty: f.uncertainty,
        modelComparisons: f.modelComparisons,
        dataQuality: f.dataQuality,
        historicalSeries: f.historicalSeries,
        isSynthetic: f.isSynthetic,
        sourceTypes: f.sourceTypes
      };
    });

    const paged = paginate(items, filters.page, filters.limit);
    return {
      data: {
        summary: {
          totalSeriesEvaluated: items.length,
          totalSeriesAvailable: evalOut.totalSeriesAvailable,
          truncated: evalOut.truncated,
          forecastableSeries,
          insufficientDataSeries,
          retrospectiveCount,
          horizonMonths: Number(filters.horizonMonths) === 6 ? 6 : 3,
          modelDistribution,
          isRetrospectiveWarning: retrospectiveCount > 0
            ? 'One or more forecasts originate from historical cutoff periods prior to the current calendar month.'
            : null
        },
        items: paged.items,
        pagination: paged.pagination,
        dataProvenance: evalOut.dataProvenance
      },
      meta: {
        filters,
        modelVersion: FORECAST_MODEL_VERSION,
        queryDurationMs: evalOut.queryDurationMs,
        correlationId,
        generatedAt: evalOut.now.toISOString()
      }
    };
  }

  _buildGapView(e) {
    return {
      stateId: e.stateId,
      state: e.state,
      districtId: e.districtId,
      district: e.district,
      lgdCode: e.lgdCode,
      lgdVerified: e.lgdVerified,
      sectorId: e.sectorId,
      sectorName: e.sectorName,
      tradeId: e.tradeId,
      tradeName: e.tradeName,
      ncoCode: e.ncoCode,
      ncoVerified: e.ncoVerified,
      nsqfLevel: e.nsqfLevel,
      nsqfVerified: e.nsqfVerified,
      ...e.gap,
      forecastSummary: e.forecastGap
        ? {
            reportingPeriod: e.forecastGap.reportingPeriod,
            predictedDemand: e.forecastGap.demandVacancies,
            absoluteGap: e.forecastGap.absoluteGap,
            classification: e.forecastGap.classification,
            supplyScenario: e.forecastGap.supplyScenario,
            selectedModel: e.forecast.model
          }
        : null
    };
  }

  async getGaps(filters = {}, correlationId = null) {
    const evalOut = await this._evaluateAll(filters);
    let items = evalOut.entries.map((e) => this._buildGapView(e));

    const classificationCounts = {};
    for (const item of items) {
      classificationCounts[item.classification] = (classificationCounts[item.classification] || 0) + 1;
    }

    if (filters.classification) {
      items = items.filter((i) => i.classification === filters.classification);
    }

    const sorted = rankGapItems(items, {
      direction: 'all',
      sortBy: filters.sortBy || 'prioritizationScore'
    });
    const insufficient = items.filter((i) => i.status !== 'ok');
    const combined = [...sorted, ...insufficient];
    const paged = paginate(combined, filters.page, filters.limit);

    return {
      data: {
        summary: {
          basis: filters.basis === 'forecast' ? 'forecast' : 'observed',
          horizonMonths: Number(filters.horizonMonths) === 6 ? 6 : 3,
          totalEvaluated: evalOut.entries.length,
          classificationCounts,
          methodologyNote:
            'Skill Gap = Job Demand Vacancies - Comparable Available Job Seekers. Certified candidates, graduates, actively seeking, employed workers, and training seats are reported strictly separately.'
        },
        items: paged.items,
        pagination: paged.pagination,
        dataProvenance: evalOut.dataProvenance
      },
      meta: {
        filters,
        modelVersion: FORECAST_MODEL_VERSION,
        queryDurationMs: evalOut.queryDurationMs,
        correlationId,
        generatedAt: evalOut.now.toISOString()
      }
    };
  }

  async getShortages(filters = {}, correlationId = null) {
    const evalOut = await this._evaluateAll(filters);
    const items = evalOut.entries.map((e) => this._buildGapView(e));
    const ranked = rankGapItems(items, {
      direction: 'shortage',
      sortBy: filters.sortBy || 'prioritizationScore'
    });
    const paged = paginate(ranked, filters.page, filters.limit);

    return {
      data: {
        summary: {
          basis: filters.basis === 'forecast' ? 'forecast' : 'observed',
          horizonMonths: Number(filters.horizonMonths) === 6 ? 6 : 3,
          totalShortages: ranked.length,
          severeCount: ranked.filter((r) => r.classification === 'severe_shortage').length,
          moderateCount: ranked.filter((r) => r.classification === 'moderate_shortage').length,
          mildCount: ranked.filter((r) => r.classification === 'mild_shortage').length
        },
        items: paged.items,
        pagination: paged.pagination,
        dataProvenance: evalOut.dataProvenance
      },
      meta: {
        filters,
        modelVersion: FORECAST_MODEL_VERSION,
        queryDurationMs: evalOut.queryDurationMs,
        correlationId,
        generatedAt: evalOut.now.toISOString()
      }
    };
  }

  async getOversupply(filters = {}, correlationId = null) {
    const evalOut = await this._evaluateAll(filters);
    const items = evalOut.entries.map((e) => this._buildGapView(e));
    const ranked = rankGapItems(items, {
      direction: 'oversupply',
      sortBy: filters.sortBy || 'absoluteGap'
    });
    const paged = paginate(ranked, filters.page, filters.limit);

    return {
      data: {
        summary: {
          basis: filters.basis === 'forecast' ? 'forecast' : 'observed',
          horizonMonths: Number(filters.horizonMonths) === 6 ? 6 : 3,
          totalOversupply: ranked.length
        },
        items: paged.items,
        pagination: paged.pagination,
        dataProvenance: evalOut.dataProvenance
      },
      meta: {
        filters,
        modelVersion: FORECAST_MODEL_VERSION,
        queryDurationMs: evalOut.queryDurationMs,
        correlationId,
        generatedAt: evalOut.now.toISOString()
      }
    };
  }

  async getAlerts(filters = {}, correlationId = null) {
    const evalOut = await this._evaluateAll(filters);
    const allAlerts = generateAlertsFromAnalysis(evalOut.entries, { now: evalOut.now });

    const bySeverity = {};
    const byType = {};
    for (const a of allAlerts) {
      bySeverity[a.severity] = (bySeverity[a.severity] || 0) + 1;
      byType[a.alertType] = (byType[a.alertType] || 0) + 1;
    }

    let filtered = allAlerts;
    if (filters.severity) {
      filtered = filtered.filter((a) => a.severity === filters.severity);
    }
    if (filters.alertType) {
      filtered = filtered.filter((a) => a.alertType === filters.alertType);
    }

    const paged = paginate(filtered, filters.page, filters.limit);
    return {
      data: {
        summary: {
          totalAlerts: allAlerts.length,
          filteredCount: filtered.length,
          bySeverity,
          byType,
          ruleVersion: ALERT_RULE_VERSION,
          policySource: DEFAULT_ALERT_THRESHOLDS.policySource
        },
        items: paged.items,
        pagination: paged.pagination,
        dataProvenance: evalOut.dataProvenance
      },
      meta: {
        filters,
        ruleVersion: ALERT_RULE_VERSION,
        modelVersion: FORECAST_MODEL_VERSION,
        queryDurationMs: evalOut.queryDurationMs,
        correlationId,
        generatedAt: evalOut.now.toISOString()
      }
    };
  }

  async getRecommendations(filters = {}, correlationId = null) {
    const evalOut = await this._evaluateAll(filters);
    const allRecs = generateRecommendationsFromAnalysis(evalOut.entries, { now: evalOut.now });

    const byPriority = {};
    const byAction = {};
    for (const r of allRecs) {
      byPriority[r.priority] = (byPriority[r.priority] || 0) + 1;
      byAction[r.proposedAction] = (byAction[r.proposedAction] || 0) + 1;
    }

    let filtered = allRecs;
    if (filters.priority) {
      filtered = filtered.filter((r) => r.priority === filters.priority);
    }
    if (filters.proposedAction) {
      filtered = filtered.filter((r) => r.proposedAction === filters.proposedAction);
    }

    const paged = paginate(filtered, filters.page, filters.limit);
    return {
      data: {
        summary: {
          totalRecommendations: allRecs.length,
          filteredCount: filtered.length,
          byPriority,
          byAction,
          ruleVersion: RECOMMENDATION_RULE_VERSION,
          advisoryOnly: true,
          requiresHumanPlannerReview: true
        },
        items: paged.items,
        pagination: paged.pagination,
        dataProvenance: evalOut.dataProvenance
      },
      meta: {
        filters,
        ruleVersion: RECOMMENDATION_RULE_VERSION,
        modelVersion: FORECAST_MODEL_VERSION,
        queryDurationMs: evalOut.queryDurationMs,
        correlationId,
        generatedAt: evalOut.now.toISOString()
      }
    };
  }

  async getDataSources(correlationId = null) {
    const start = performance.now();
    const summary = await this.forecastRepository.getDataSourcesSummary();
    const queryDurationMs = Number((performance.now() - start).toFixed(2));
    return {
      data: {
        ...summary,
        researchedOfficialSources: [
          { name: 'National Career Service (NCS)', org: 'MoLE', status: 'researched_not_integrated', apiStatus: 'No open public API (partner onboarding required)', url: 'https://www.ncs.gov.in' },
          { name: 'Periodic Labour Force Survey (PLFS)', org: 'MoSPI / NSSO', status: 'researched_not_integrated', apiStatus: 'Partial indicator API (api.mospi.gov.in); microdata portal-gated', url: 'https://microdata.gov.in' },
          { name: 'e-Shram Portal', org: 'MoLE', status: 'researched_not_integrated', apiStatus: 'No open public API (MoU-governed)', url: 'https://eshram.gov.in' },
          { name: 'Skill India Digital Hub (SIDH)', org: 'MSDE & NSDC', status: 'researched_not_integrated', apiStatus: 'No open bulk API (authorised DPI partners)', url: 'https://www.skillindiadigital.gov.in' },
          { name: 'NSDC Published Reports', org: 'NSDC / MSDE', status: 'researched_not_integrated', apiStatus: 'PDF reports only; no transactional API', url: 'https://www.nsdcindia.org' },
          { name: 'DGT / NCVT MIS & Data.gov.in OGD', org: 'MSDE / NIC', status: 'researched_not_integrated', apiStatus: 'OGD API available with registered API key (GODL)', url: 'https://www.data.gov.in' }
        ]
      },
      meta: {
        correlationId,
        queryDurationMs,
        generatedAt: this.nowProvider().toISOString()
      }
    };
  }
}
