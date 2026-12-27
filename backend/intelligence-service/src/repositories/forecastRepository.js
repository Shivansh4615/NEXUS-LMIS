/**
 * MongoDB repository supporting Day 9 forecasting, gap analysis, alerts, and training recommendations.
 * - Strictly separates job demand, training capacity, certified candidates, graduates,
 *   available job seekers, actively seeking, and employed workers.
 * - Never sums monthly candidate stocks across periods as unique people (uses latest observed period).
 * - Bounds series queries cleanly to protect memory and event loop responsiveness.
 */

export const MAX_SERIES_COUNT = 180;

function buildSeriesMatch(filters = {}, allowedDistrictIds = null) {
  const match = {};
  if (filters.includeSynthetic === false) {
    match.isSynthetic = false;
  }
  if (allowedDistrictIds && Array.isArray(allowedDistrictIds)) {
    match.districtId = { $in: allowedDistrictIds };
  } else if (filters.districtId) {
    match.districtId = filters.districtId;
  }
  if (filters.sectorId) {
    match.sectorId = filters.sectorId;
  }
  if (filters.tradeId) {
    match.tradeId = filters.tradeId;
  }
  if (filters.fromPeriod || filters.toPeriod) {
    match.reportingPeriod = {};
    if (filters.fromPeriod) match.reportingPeriod.$gte = filters.fromPeriod;
    if (filters.toPeriod) match.reportingPeriod.$lte = filters.toPeriod;
  }
  return match;
}

function pairKey(districtId, sectorId, tradeId) {
  return `${districtId}|${sectorId}|${tradeId}`;
}

export class ForecastRepository {
  constructor(dbProvider) {
    if (typeof dbProvider !== 'function') {
      throw new TypeError('ForecastRepository requires a dbProvider function');
    }
    this.dbProvider = dbProvider;
  }

  async _resolveStateDistrictIds(db, stateId) {
    if (!stateId) return null;
    const docs = await db
      .collection('districts')
      .find({ stateId }, { projection: { districtId: 1, _id: 0 } })
      .toArray();
    return docs.map((d) => d.districtId);
  }

  /**
   * Loads bounded monthly historical demand series + latest-period comparable supply
   * and training capacity snapshots keyed by (districtId, sectorId, tradeId).
   */
  async loadAnalysisInputs(filters = {}) {
    const db = await this.dbProvider();
    const allowedDistrictIds = await this._resolveStateDistrictIds(db, filters.stateId);
    if (filters.stateId && allowedDistrictIds.length === 0) {
      return { seriesGroups: [], totalSeriesAvailable: 0, truncated: false };
    }

    const match = buildSeriesMatch(filters, allowedDistrictIds);

    const [districts, sectors, trades, histRows, supplyLatestRows, capacityLatestRows] =
      await Promise.all([
        db
          .collection('districts')
          .find(
            {},
            {
              projection: {
                _id: 0,
                districtId: 1,
                district: 1,
                stateId: 1,
                state: 1,
                lgdCode: 1,
                lgdVerified: 1
              }
            }
          )
          .toArray(),
        db
          .collection('sectors')
          .find({}, { projection: { _id: 0, sectorId: 1, name: 1 } })
          .toArray(),
        db
          .collection('trades')
          .find(
            {},
            {
              projection: {
                _id: 0,
                tradeId: 1,
                tradeName: 1,
                sectorId: 1,
                ncoCode: 1,
                ncoVerified: 1,
                nsqfLevel: 1,
                nsqfVerified: 1
              }
            }
          )
          .toArray(),
        db
          .collection('historical_demand')
          .aggregate([
            { $match: match },
            {
              $project: {
                _id: 0,
                districtId: 1,
                sectorId: 1,
                tradeId: 1,
                reportingPeriod: 1,
                value: '$jobVacanciesCount',
                availableJobSeekersCount: 1,
                certifiedCandidatesCount: 1,
                employedWorkersCount: 1,
                trainingSeatsCount: 1,
                enrolledCandidatesCount: 1,
                isSynthetic: 1,
                sourceType: 1
              }
            },
            { $sort: { districtId: 1, sectorId: 1, tradeId: 1, reportingPeriod: 1 } }
          ])
          .toArray(),
        // Latest observed period per (districtId, sectorId, tradeId) — never sums monthly stocks
        db
          .collection('skilled_candidates')
          .aggregate([
            { $match: match },
            {
              $group: {
                _id: {
                  districtId: '$districtId',
                  sectorId: '$sectorId',
                  tradeId: '$tradeId',
                  reportingPeriod: '$reportingPeriod'
                },
                certifiedCandidates: { $sum: '$certifiedCandidatesCount' },
                trainingGraduates: { $sum: '$trainingGraduatesCount' },
                availableJobSeekers: { $sum: '$availableJobSeekersCount' },
                activelySeeking: { $sum: '$activelySeekingCount' },
                employedWorkers: { $sum: '$employedWorkersCount' },
                hasSynthetic: { $max: '$isSynthetic' },
                sourceTypes: { $addToSet: '$sourceType' }
              }
            },
            { $sort: { '_id.reportingPeriod': -1 } },
            {
              $group: {
                _id: {
                  districtId: '$_id.districtId',
                  sectorId: '$_id.sectorId',
                  tradeId: '$_id.tradeId'
                },
                reportingPeriod: { $first: '$_id.reportingPeriod' },
                certifiedCandidates: { $first: '$certifiedCandidates' },
                trainingGraduates: { $first: '$trainingGraduates' },
                availableJobSeekers: { $first: '$availableJobSeekers' },
                activelySeeking: { $first: '$activelySeeking' },
                employedWorkers: { $first: '$employedWorkers' },
                hasSynthetic: { $first: '$hasSynthetic' },
                sourceTypes: { $first: '$sourceTypes' }
              }
            }
          ])
          .toArray(),
        // Latest observed period per (districtId, sectorId, tradeId) for training capacity & yield rates
        db
          .collection('training_capacity')
          .aggregate([
            { $match: match },
            {
              $group: {
                _id: {
                  districtId: '$districtId',
                  sectorId: '$sectorId',
                  tradeId: '$tradeId',
                  reportingPeriod: '$reportingPeriod'
                },
                trainingSeatsAvailable: { $sum: '$availableSeats' },
                trainingEnrolled: { $sum: '$enrolledCandidates' },
                trainingCompleted: { $sum: '$completedCandidates' },
                trainingPlacements: { $sum: '$placementCount' },
                hasSynthetic: { $max: '$isSynthetic' },
                sourceTypes: { $addToSet: '$sourceType' }
              }
            },
            { $sort: { '_id.reportingPeriod': -1 } },
            {
              $group: {
                _id: {
                  districtId: '$_id.districtId',
                  sectorId: '$_id.sectorId',
                  tradeId: '$_id.tradeId'
                },
                reportingPeriod: { $first: '$_id.reportingPeriod' },
                trainingSeatsAvailable: { $first: '$trainingSeatsAvailable' },
                trainingEnrolled: { $first: '$trainingEnrolled' },
                trainingCompleted: { $first: '$trainingCompleted' },
                trainingPlacements: { $first: '$trainingPlacements' },
                hasSynthetic: { $first: '$hasSynthetic' },
                sourceTypes: { $first: '$sourceTypes' }
              }
            }
          ])
          .toArray()
      ]);

    const districtMap = new Map(districts.map((d) => [d.districtId, d]));
    const sectorMap = new Map(sectors.map((s) => [s.sectorId, s]));
    const tradeMap = new Map(trades.map((t) => [t.tradeId, t]));

    const supplyMap = new Map(
      supplyLatestRows.map((r) => [
        pairKey(r._id.districtId, r._id.sectorId, r._id.tradeId),
        r
      ])
    );
    const capacityMap = new Map(
      capacityLatestRows.map((r) => [
        pairKey(r._id.districtId, r._id.sectorId, r._id.tradeId),
        r
      ])
    );

    const grouped = new Map();
    for (const row of histRows) {
      const key = pairKey(row.districtId, row.sectorId, row.tradeId);
      if (!grouped.has(key)) {
        const d = districtMap.get(row.districtId);
        const s = sectorMap.get(row.sectorId);
        const t = tradeMap.get(row.tradeId);
        grouped.set(key, {
          key,
          districtId: row.districtId,
          district: d?.district || row.districtId,
          stateId: d?.stateId || null,
          state: d?.state || null,
          lgdCode: d?.lgdCode ?? null,
          lgdVerified: Boolean(d?.lgdVerified),
          sectorId: row.sectorId,
          sectorName: s?.name || row.sectorId,
          tradeId: row.tradeId,
          tradeName: t?.tradeName || row.tradeId,
          ncoCode: t?.ncoCode ?? null,
          ncoVerified: Boolean(t?.ncoVerified),
          nsqfLevel: t?.nsqfLevel ?? null,
          nsqfVerified: Boolean(t?.nsqfVerified),
          rawRows: [],
          latestHistoricalRow: null,
          latestSupply: supplyMap.get(key) || null,
          latestCapacity: capacityMap.get(key) || null
        });
      }
      const g = grouped.get(key);
      g.rawRows.push(row);
      if (
        !g.latestHistoricalRow ||
        (row.reportingPeriod && row.reportingPeriod >= g.latestHistoricalRow.reportingPeriod)
      ) {
        g.latestHistoricalRow = row;
      }
    }

    const allGroups = Array.from(grouped.values()).sort((a, b) => a.key.localeCompare(b.key));
    const truncated = allGroups.length > MAX_SERIES_COUNT;

    return {
      seriesGroups: allGroups.slice(0, MAX_SERIES_COUNT),
      totalSeriesAvailable: allGroups.length,
      truncated
    };
  }

  /**
   * Returns read-only metadata, record counts, period coverage, freshness, and verification
   * status across the four pilot datasets and reference collections (no PII, paths, or secrets).
   */
  async getDataSourcesSummary() {
    const db = await this.dbProvider();
    const specs = [
      { key: 'historical_demand', label: 'Historical Demand', periodField: 'reportingPeriod' },
      { key: 'job_postings', label: 'Job Postings', periodField: 'postingDate' },
      { key: 'training_capacity', label: 'Training Capacity', periodField: 'reportingPeriod' },
      { key: 'skilled_candidates', label: 'Skilled Candidates', periodField: 'reportingPeriod' }
    ];

    const datasets = await Promise.all(
      specs.map(async (spec) => {
        const col = db.collection(spec.key);
        const [agg] = await col
          .aggregate([
            {
              $group: {
                _id: null,
                recordCount: { $sum: 1 },
                minPeriod: { $min: `$${spec.periodField}` },
                maxPeriod: { $max: `$${spec.periodField}` },
                latestCollectionDate: { $max: '$collectionDate' },
                latestRetrievalTimestamp: { $max: '$provenance.retrievalTimestamp' },
                syntheticCount: { $sum: { $cond: ['$isSynthetic', 1, 0] } },
                warningCount: { $sum: { $cond: [{ $eq: ['$dataQualityStatus', 'warning'] }, 1, 0] } },
                sourceTypes: { $addToSet: '$sourceType' },
                sources: { $addToSet: '$source' }
              }
            }
          ])
          .toArray();

        const missingExpiryCount =
          spec.key === 'job_postings'
            ? await col.countDocuments({ $or: [{ expiryDate: null }, { expiryDate: { $exists: false } }] })
            : null;

        return {
          datasetId: spec.key,
          label: spec.label,
          recordCount: agg?.recordCount ?? 0,
          periodStart: agg?.minPeriod ? String(agg.minPeriod).slice(0, 7) : null,
          periodEnd: agg?.maxPeriod ? String(agg.maxPeriod).slice(0, 7) : null,
          latestCollectionDate: agg?.latestCollectionDate ?? null,
          latestRetrievalTimestamp: agg?.latestRetrievalTimestamp ?? null,
          syntheticCount: agg?.syntheticCount ?? 0,
          isSyntheticOnly: Boolean(agg && agg.recordCount > 0 && agg.syntheticCount === agg.recordCount),
          warningCount: agg?.warningCount ?? 0,
          missingExpiryCount,
          sourceTypes: (agg?.sourceTypes || []).filter(Boolean).sort(),
          sourceName: (agg?.sources || []).filter(Boolean)[0] || null
        };
      })
    );

    const [districtsTotal, lgdVerifiedCount, tradesTotal, ncoVerifiedCount, nsqfVerifiedCount, states] =
      await Promise.all([
        db.collection('districts').countDocuments(),
        db.collection('districts').countDocuments({ lgdVerified: true, lgdCode: { $type: 'string' } }),
        db.collection('trades').countDocuments(),
        db.collection('trades').countDocuments({ ncoVerified: true, ncoCode: { $type: 'string' } }),
        db.collection('trades').countDocuments({ nsqfVerified: true, nsqfLevel: { $ne: null } }),
        db.collection('districts').distinct('state')
      ]);

    return {
      datasets,
      coverage: {
        states: states.filter(Boolean).sort(),
        districtsTotal,
        tradesTotal
      },
      classificationVerification: {
        lgd: { verified: lgdVerifiedCount, total: districtsTotal, status: lgdVerifiedCount === 0 ? 'unverified' : 'partial' },
        nco: { verified: ncoVerifiedCount, total: tradesTotal, status: ncoVerifiedCount === 0 ? 'unverified' : 'partial' },
        nsqf: { verified: nsqfVerifiedCount, total: tradesTotal, status: nsqfVerifiedCount === 0 ? 'unverified' : 'partial' }
      },
      dataQualityScore: null,
      dataQualityScoreNote: 'No synthetic percentage quality score is generated; exact warning counts and missing fields are reported instead.'
    };
  }
}
