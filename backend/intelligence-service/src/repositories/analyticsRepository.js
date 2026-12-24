/**
 * MongoDB aggregation repository for labour-market demand, training capacity, and supply analytics.
 * Strictly separates job demand, training seats, certified candidates, training graduates,
 * available job seekers, actively seeking, and employed workers.
 * Uses MongoDB aggregation pipelines — never loads entire collections into Node.js memory.
 */

function buildBaseMatch(filters = {}, { periodField = 'reportingPeriod', allowedDistrictIds = null } = {}) {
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
    if (periodField === 'postingDate') {
      const range = {};
      if (filters.fromPeriod) range.$gte = `${filters.fromPeriod}-01`;
      if (filters.toPeriod) range.$lte = `${filters.toPeriod}-31`;
      match.postingDate = range;
    } else {
      const range = {};
      if (filters.fromPeriod) range.$gte = filters.fromPeriod;
      if (filters.toPeriod) range.$lte = filters.toPeriod;
      match[periodField] = range;
    }
  }
  return match;
}

function emptyMetrics() {
  return {
    jobDemandVacancies: 0,
    trainingSeatsAvailable: 0,
    trainingEnrolled: 0,
    trainingCompleted: 0,
    trainingPlacements: 0,
    certifiedCandidates: 0,
    trainingGraduates: 0,
    availableJobSeekers: 0,
    activelySeeking: 0,
    employedWorkers: 0
  };
}

function buildProvenanceSummary(provenanceDocs = []) {
  let containsSyntheticData = false;
  const sourceTypes = new Set();

  for (const doc of provenanceDocs) {
    if (!doc) continue;
    if (doc.hasSynthetic) containsSyntheticData = true;
    for (const st of doc.sourceTypes || []) {
      if (st) sourceTypes.add(st);
    }
  }

  return {
    containsSyntheticData,
    isSyntheticOnly: containsSyntheticData && sourceTypes.size === 1 && sourceTypes.has('synthetic_demo'),
    sourceTypes: [...sourceTypes].sort()
  };
}

export class AnalyticsRepository {
  constructor(dbProvider) {
    if (typeof dbProvider !== 'function') {
      throw new TypeError('AnalyticsRepository requires a dbProvider function');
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

  async _aggregateDomainByField(db, groupField, filters, allowedDistrictIds = null) {
    const jobMatch = buildBaseMatch(filters, { periodField: 'postingDate', allowedDistrictIds });
    const periodMatch = buildBaseMatch(filters, { periodField: 'reportingPeriod', allowedDistrictIds });

    const jobIdExpr = groupField ? `$${groupField}` : null;

    const [jobRows, capRows, candRows] = await Promise.all([
      db
        .collection('job_postings')
        .aggregate([
          { $match: jobMatch },
          {
            $group: {
              _id: jobIdExpr,
              jobDemandVacancies: { $sum: '$vacancyCount' },
              jobPostingRecords: { $sum: 1 },
              hasSynthetic: { $max: '$isSynthetic' },
              sourceTypes: { $addToSet: '$sourceType' }
            }
          }
        ])
        .toArray(),
      db
        .collection('training_capacity')
        .aggregate([
          { $match: periodMatch },
          {
            $group: {
              _id: jobIdExpr,
              trainingSeatsAvailable: { $sum: '$availableSeats' },
              trainingEnrolled: { $sum: '$enrolledCandidates' },
              trainingCompleted: { $sum: '$completedCandidates' },
              trainingPlacements: { $sum: '$placementCount' },
              hasSynthetic: { $max: '$isSynthetic' },
              sourceTypes: { $addToSet: '$sourceType' }
            }
          }
        ])
        .toArray(),
      db
        .collection('skilled_candidates')
        .aggregate([
          { $match: periodMatch },
          {
            $group: {
              _id: jobIdExpr,
              certifiedCandidates: { $sum: '$certifiedCandidatesCount' },
              trainingGraduates: { $sum: '$trainingGraduatesCount' },
              availableJobSeekers: { $sum: '$availableJobSeekersCount' },
              activelySeeking: { $sum: '$activelySeekingCount' },
              employedWorkers: { $sum: '$employedWorkersCount' },
              hasSynthetic: { $max: '$isSynthetic' },
              sourceTypes: { $addToSet: '$sourceType' }
            }
          }
        ])
        .toArray()
    ]);

    return { jobRows, capRows, candRows };
  }

  _mergeMetricRows(jobRows, capRows, candRows) {
    const map = new Map();
    const ensure = (key) => {
      if (!map.has(key)) {
        map.set(key, {
          ...emptyMetrics(),
          jobPostingRecords: 0,
          hasSynthetic: false,
          sourceTypes: new Set()
        });
      }
      return map.get(key);
    };

    for (const r of jobRows) {
      const target = ensure(r._id);
      target.jobDemandVacancies += r.jobDemandVacancies || 0;
      target.jobPostingRecords += r.jobPostingRecords || 0;
      if (r.hasSynthetic) target.hasSynthetic = true;
      for (const s of r.sourceTypes || []) target.sourceTypes.add(s);
    }

    for (const r of capRows) {
      const target = ensure(r._id);
      target.trainingSeatsAvailable += r.trainingSeatsAvailable || 0;
      target.trainingEnrolled += r.trainingEnrolled || 0;
      target.trainingCompleted += r.trainingCompleted || 0;
      target.trainingPlacements += r.trainingPlacements || 0;
      if (r.hasSynthetic) target.hasSynthetic = true;
      for (const s of r.sourceTypes || []) target.sourceTypes.add(s);
    }

    for (const r of candRows) {
      const target = ensure(r._id);
      target.certifiedCandidates += r.certifiedCandidates || 0;
      target.trainingGraduates += r.trainingGraduates || 0;
      target.availableJobSeekers += r.availableJobSeekers || 0;
      target.activelySeeking += r.activelySeeking || 0;
      target.employedWorkers += r.employedWorkers || 0;
      if (r.hasSynthetic) target.hasSynthetic = true;
      for (const s of r.sourceTypes || []) target.sourceTypes.add(s);
    }

    return map;
  }

  async _getHistoricalTimeSeries(db, filters, allowedDistrictIds = null) {
    const match = buildBaseMatch(filters, { periodField: 'reportingPeriod', allowedDistrictIds });
    return db
      .collection('historical_demand')
      .aggregate([
        { $match: match },
        {
          $group: {
            _id: '$reportingPeriod',
            jobDemandVacancies: { $sum: '$jobVacanciesCount' },
            trainingSeatsAvailable: { $sum: '$trainingSeatsCount' },
            trainingEnrolled: { $sum: '$enrolledCandidatesCount' },
            certifiedCandidates: { $sum: '$certifiedCandidatesCount' },
            availableJobSeekers: { $sum: '$availableJobSeekersCount' },
            employedWorkers: { $sum: '$employedWorkersCount' }
          }
        },
        { $sort: { _id: 1 } },
        {
          $project: {
            _id: 0,
            reportingPeriod: '$_id',
            jobDemandVacancies: 1,
            trainingSeatsAvailable: 1,
            trainingEnrolled: 1,
            certifiedCandidates: 1,
            availableJobSeekers: 1,
            employedWorkers: 1
          }
        }
      ])
      .toArray();
  }

  async getOverview(filters = {}) {
    const db = await this.dbProvider();
    const allowedDistrictIds = await this._resolveStateDistrictIds(db, filters.stateId);
    if (filters.stateId && allowedDistrictIds.length === 0) {
      return {
        metrics: emptyMetrics(),
        counts: { states: 0, districts: 0, sectors: 0, trades: 0, trainingCentres: 0, jobPostingRecords: 0 },
        timeSeries: [],
        dataProvenance: buildProvenanceSummary([])
      };
    }

    const [{ jobRows, capRows, candRows }, timeSeries, districtsCount, sectorsCount, tradesCount, centresCount] =
      await Promise.all([
        this._aggregateDomainByField(db, null, filters, allowedDistrictIds),
        this._getHistoricalTimeSeries(db, filters, allowedDistrictIds),
        db.collection('districts').countDocuments(
          filters.districtId
            ? { districtId: filters.districtId }
            : filters.stateId
            ? { stateId: filters.stateId }
            : {}
        ),
        db.collection('sectors').countDocuments(filters.sectorId ? { sectorId: filters.sectorId } : {}),
        db.collection('trades').countDocuments(
          filters.tradeId
            ? { tradeId: filters.tradeId }
            : filters.sectorId
            ? { sectorId: filters.sectorId }
            : {}
        ),
        db.collection('training_centres').countDocuments(
          filters.districtId
            ? { districtId: filters.districtId }
            : allowedDistrictIds
            ? { districtId: { $in: allowedDistrictIds } }
            : {}
        )
      ]);

    const merged = this._mergeMetricRows(jobRows, capRows, candRows).get(null) || {
      ...emptyMetrics(),
      jobPostingRecords: 0,
      hasSynthetic: false,
      sourceTypes: new Set()
    };

    const statesAgg = await db
      .collection('districts')
      .aggregate([
        ...(filters.stateId ? [{ $match: { stateId: filters.stateId } }] : []),
        ...(filters.districtId ? [{ $match: { districtId: filters.districtId } }] : []),
        { $group: { _id: '$stateId' } },
        { $count: 'count' }
      ])
      .toArray();

    return {
      metrics: {
        jobDemandVacancies: merged.jobDemandVacancies,
        trainingSeatsAvailable: merged.trainingSeatsAvailable,
        trainingEnrolled: merged.trainingEnrolled,
        trainingCompleted: merged.trainingCompleted,
        trainingPlacements: merged.trainingPlacements,
        certifiedCandidates: merged.certifiedCandidates,
        trainingGraduates: merged.trainingGraduates,
        availableJobSeekers: merged.availableJobSeekers,
        activelySeeking: merged.activelySeeking,
        employedWorkers: merged.employedWorkers
      },
      counts: {
        states: statesAgg[0]?.count || 0,
        districts: districtsCount,
        sectors: sectorsCount,
        trades: tradesCount,
        trainingCentres: centresCount,
        jobPostingRecords: merged.jobPostingRecords
      },
      timeSeries,
      dataProvenance: buildProvenanceSummary([
        { hasSynthetic: merged.hasSynthetic, sourceTypes: [...merged.sourceTypes] }
      ])
    };
  }

  async getGeographySummary(filters = {}) {
    const db = await this.dbProvider();
    const stateFilter = filters.stateId ? { stateId: filters.stateId } : {};
    const districts = await db
      .collection('districts')
      .find(stateFilter, { projection: { _id: 0 } })
      .sort({ stateId: 1, districtId: 1 })
      .toArray();

    const stateMap = new Map();
    const districtToState = new Map();
    for (const d of districts) {
      districtToState.set(d.districtId, d.stateId);
      if (!stateMap.has(d.stateId)) {
        stateMap.set(d.stateId, {
          stateId: d.stateId,
          state: d.state,
          districtCount: 0,
          ...emptyMetrics()
        });
      }
      stateMap.get(d.stateId).districtCount += 1;
    }

    const allowedDistrictIds = filters.stateId ? districts.map((d) => d.districtId) : null;
    const { jobRows, capRows, candRows } = await this._aggregateDomainByField(
      db,
      'districtId',
      filters,
      allowedDistrictIds
    );
    const byDistrict = this._mergeMetricRows(jobRows, capRows, candRows);
    const provList = [];

    for (const [distId, metrics] of byDistrict.entries()) {
      const sId = districtToState.get(distId);
      if (!sId || !stateMap.has(sId)) continue;
      const target = stateMap.get(sId);
      for (const k of Object.keys(emptyMetrics())) {
        target[k] += metrics[k];
      }
      provList.push({ hasSynthetic: metrics.hasSynthetic, sourceTypes: [...metrics.sourceTypes] });
    }

    return {
      items: Array.from(stateMap.values()),
      dataProvenance: buildProvenanceSummary(provList)
    };
  }

  async getStateDistricts(stateId, filters = {}) {
    const db = await this.dbProvider();
    const page = filters.page || 1;
    const limit = filters.limit || 25;
    const skip = (page - 1) * limit;

    const allDistricts = await db
      .collection('districts')
      .find({ stateId }, { projection: { _id: 0 } })
      .sort({ district: 1 })
      .toArray();

    if (allDistricts.length === 0) return null;

    const total = allDistricts.length;
    const pagedDistricts = allDistricts.slice(skip, skip + limit);
    const districtIds = pagedDistricts.map((d) => d.districtId);

    const { jobRows, capRows, candRows } = await this._aggregateDomainByField(
      db,
      'districtId',
      filters,
      districtIds
    );
    const byDistrict = this._mergeMetricRows(jobRows, capRows, candRows);
    const provList = [];

    const items = pagedDistricts.map((d) => {
      const m = byDistrict.get(d.districtId) || emptyMetrics();
      if (m.sourceTypes) {
        provList.push({ hasSynthetic: m.hasSynthetic, sourceTypes: [...m.sourceTypes] });
      }
      return {
        districtId: d.districtId,
        district: d.district,
        stateId: d.stateId,
        state: d.state,
        lgdCode: d.lgdCode ?? null,
        lgdVerified: Boolean(d.lgdVerified),
        verificationStatus: d.verificationStatus,
        metrics: {
          jobDemandVacancies: m.jobDemandVacancies,
          trainingSeatsAvailable: m.trainingSeatsAvailable,
          trainingEnrolled: m.trainingEnrolled,
          trainingCompleted: m.trainingCompleted,
          trainingPlacements: m.trainingPlacements,
          certifiedCandidates: m.certifiedCandidates,
          trainingGraduates: m.trainingGraduates,
          availableJobSeekers: m.availableJobSeekers,
          activelySeeking: m.activelySeeking,
          employedWorkers: m.employedWorkers
        }
      };
    });

    return {
      stateId,
      state: allDistricts[0].state,
      items,
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      dataProvenance: buildProvenanceSummary(provList)
    };
  }

  async getDistrictDetail(districtId, filters = {}) {
    const db = await this.dbProvider();
    const district = await db
      .collection('districts')
      .findOne({ districtId }, { projection: { _id: 0 } });
    if (!district) return null;

    const scopedFilters = { ...filters, districtId };
    const [overallAgg, sectorAgg, tradeAgg, timeSeries, sectors, trades] = await Promise.all([
      this._aggregateDomainByField(db, null, scopedFilters),
      this._aggregateDomainByField(db, 'sectorId', scopedFilters),
      this._aggregateDomainByField(db, 'tradeId', scopedFilters),
      this._getHistoricalTimeSeries(db, scopedFilters),
      db.collection('sectors').find({}, { projection: { _id: 0, sectorId: 1, name: 1 } }).toArray(),
      db.collection('trades').find({}, { projection: { _id: 0, tradeId: 1, tradeName: 1, sectorId: 1, ncoCode: 1, ncoVerified: 1, nsqfLevel: 1, nsqfVerified: 1 } }).toArray()
    ]);

    const sectorNames = new Map(sectors.map((s) => [s.sectorId, s.name]));
    const tradeInfo = new Map(trades.map((t) => [t.tradeId, t]));

    const overall = this._mergeMetricRows(overallAgg.jobRows, overallAgg.capRows, overallAgg.candRows).get(null) || emptyMetrics();
    const bySectorMap = this._mergeMetricRows(sectorAgg.jobRows, sectorAgg.capRows, sectorAgg.candRows);
    const byTradeMap = this._mergeMetricRows(tradeAgg.jobRows, tradeAgg.capRows, tradeAgg.candRows);

    const bySector = Array.from(bySectorMap.entries()).map(([sectorId, m]) => ({
      sectorId,
      sectorName: sectorNames.get(sectorId) || sectorId,
      ...Object.fromEntries(Object.keys(emptyMetrics()).map((k) => [k, m[k]]))
    }));

    const byTrade = Array.from(byTradeMap.entries()).map(([tradeId, m]) => {
      const t = tradeInfo.get(tradeId);
      return {
        tradeId,
        tradeName: t?.tradeName || tradeId,
        sectorId: t?.sectorId || null,
        ncoCode: t?.ncoCode ?? null,
        ncoVerified: Boolean(t?.ncoVerified),
        nsqfLevel: t?.nsqfLevel ?? null,
        nsqfVerified: Boolean(t?.nsqfVerified),
        ...Object.fromEntries(Object.keys(emptyMetrics()).map((k) => [k, m[k]]))
      };
    });

    return {
      district: {
        districtId: district.districtId,
        district: district.district,
        stateId: district.stateId,
        state: district.state,
        lgdCode: district.lgdCode ?? null,
        lgdVerified: Boolean(district.lgdVerified),
        verificationStatus: district.verificationStatus
      },
      metrics: Object.fromEntries(Object.keys(emptyMetrics()).map((k) => [k, overall[k] || 0])),
      bySector,
      byTrade,
      timeSeries,
      dataProvenance: buildProvenanceSummary(
        overall.sourceTypes ? [{ hasSynthetic: overall.hasSynthetic, sourceTypes: [...overall.sourceTypes] }] : []
      )
    };
  }

  async getSectorsSummary(filters = {}) {
    const db = await this.dbProvider();
    const page = filters.page || 1;
    const limit = filters.limit || 25;
    const skip = (page - 1) * limit;
    const allowedDistrictIds = await this._resolveStateDistrictIds(db, filters.stateId);
    const sectorQuery = filters.sectorId ? { sectorId: filters.sectorId } : {};

    const [sectors, total, agg] = await Promise.all([
      db.collection('sectors').find(sectorQuery, { projection: { _id: 0 } }).sort({ name: 1 }).skip(skip).limit(limit).toArray(),
      db.collection('sectors').countDocuments(sectorQuery),
      this._aggregateDomainByField(db, 'sectorId', filters, allowedDistrictIds)
    ]);

    const merged = this._mergeMetricRows(agg.jobRows, agg.capRows, agg.candRows);
    const provList = [];
    const items = sectors.map((s) => {
      const m = merged.get(s.sectorId) || emptyMetrics();
      if (m.sourceTypes) {
        provList.push({ hasSynthetic: m.hasSynthetic, sourceTypes: [...m.sourceTypes] });
      }
      return {
        sectorId: s.sectorId,
        name: s.name,
        description: s.description,
        parentSectorId: s.parentSectorId ?? null,
        verificationStatus: s.verificationStatus,
        metrics: Object.fromEntries(Object.keys(emptyMetrics()).map((k) => [k, m[k] || 0]))
      };
    });

    return {
      items,
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      dataProvenance: buildProvenanceSummary(provList)
    };
  }

  async getSectorDetail(sectorId, filters = {}) {
    const db = await this.dbProvider();
    const sector = await db.collection('sectors').findOne({ sectorId }, { projection: { _id: 0 } });
    if (!sector) return null;

    const allowedDistrictIds = await this._resolveStateDistrictIds(db, filters.stateId);
    const scopedFilters = { ...filters, sectorId };

    const [overallAgg, districtAgg, tradeAgg, timeSeries, districts, trades] = await Promise.all([
      this._aggregateDomainByField(db, null, scopedFilters, allowedDistrictIds),
      this._aggregateDomainByField(db, 'districtId', scopedFilters, allowedDistrictIds),
      this._aggregateDomainByField(db, 'tradeId', scopedFilters, allowedDistrictIds),
      this._getHistoricalTimeSeries(db, scopedFilters, allowedDistrictIds),
      db.collection('districts').find({}, { projection: { _id: 0, districtId: 1, district: 1, state: 1, stateId: 1 } }).toArray(),
      db.collection('trades').find({ sectorId }, { projection: { _id: 0, tradeId: 1, tradeName: 1, ncoCode: 1, ncoVerified: 1, nsqfLevel: 1, nsqfVerified: 1 } }).toArray()
    ]);

    const distMap = new Map(districts.map((d) => [d.districtId, d]));
    const tradeMap = new Map(trades.map((t) => [t.tradeId, t]));
    const overall = this._mergeMetricRows(overallAgg.jobRows, overallAgg.capRows, overallAgg.candRows).get(null) || emptyMetrics();
    const byDistrictMap = this._mergeMetricRows(districtAgg.jobRows, districtAgg.capRows, districtAgg.candRows);
    const byTradeMap = this._mergeMetricRows(tradeAgg.jobRows, tradeAgg.capRows, tradeAgg.candRows);

    return {
      sector,
      metrics: Object.fromEntries(Object.keys(emptyMetrics()).map((k) => [k, overall[k] || 0])),
      byDistrict: Array.from(byDistrictMap.entries()).map(([districtId, m]) => ({
        districtId,
        district: distMap.get(districtId)?.district || districtId,
        state: distMap.get(districtId)?.state || null,
        stateId: distMap.get(districtId)?.stateId || null,
        ...Object.fromEntries(Object.keys(emptyMetrics()).map((k) => [k, m[k] || 0]))
      })),
      byTrade: Array.from(byTradeMap.entries()).map(([tradeId, m]) => ({
        tradeId,
        tradeName: tradeMap.get(tradeId)?.tradeName || tradeId,
        ncoCode: tradeMap.get(tradeId)?.ncoCode ?? null,
        ncoVerified: Boolean(tradeMap.get(tradeId)?.ncoVerified),
        nsqfLevel: tradeMap.get(tradeId)?.nsqfLevel ?? null,
        nsqfVerified: Boolean(tradeMap.get(tradeId)?.nsqfVerified),
        ...Object.fromEntries(Object.keys(emptyMetrics()).map((k) => [k, m[k] || 0]))
      })),
      timeSeries,
      dataProvenance: buildProvenanceSummary(
        overall.sourceTypes ? [{ hasSynthetic: overall.hasSynthetic, sourceTypes: [...overall.sourceTypes] }] : []
      )
    };
  }

  async getTradesSummary(filters = {}) {
    const db = await this.dbProvider();
    const page = filters.page || 1;
    const limit = filters.limit || 25;
    const skip = (page - 1) * limit;
    const allowedDistrictIds = await this._resolveStateDistrictIds(db, filters.stateId);
    const tradeQuery = {};
    if (filters.sectorId) tradeQuery.sectorId = filters.sectorId;
    if (filters.tradeId) tradeQuery.tradeId = filters.tradeId;

    const [trades, total, agg] = await Promise.all([
      db.collection('trades').find(tradeQuery, { projection: { _id: 0 } }).sort({ tradeName: 1 }).skip(skip).limit(limit).toArray(),
      db.collection('trades').countDocuments(tradeQuery),
      this._aggregateDomainByField(db, 'tradeId', filters, allowedDistrictIds)
    ]);

    const merged = this._mergeMetricRows(agg.jobRows, agg.capRows, agg.candRows);
    const provList = [];
    const items = trades.map((t) => {
      const m = merged.get(t.tradeId) || emptyMetrics();
      if (m.sourceTypes) {
        provList.push({ hasSynthetic: m.hasSynthetic, sourceTypes: [...m.sourceTypes] });
      }
      return {
        tradeId: t.tradeId,
        tradeName: t.tradeName,
        sectorId: t.sectorId,
        relatedSkills: t.relatedSkills || [],
        ncoCode: t.ncoCode ?? null,
        ncoVerified: Boolean(t.ncoVerified),
        nsqfLevel: t.nsqfLevel ?? null,
        nsqfVerified: Boolean(t.nsqfVerified),
        verificationStatus: t.verificationStatus,
        metrics: Object.fromEntries(Object.keys(emptyMetrics()).map((k) => [k, m[k] || 0]))
      };
    });

    return {
      items,
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      dataProvenance: buildProvenanceSummary(provList)
    };
  }

  async getTradeDetail(tradeId, filters = {}) {
    const db = await this.dbProvider();
    const trade = await db.collection('trades').findOne({ tradeId }, { projection: { _id: 0 } });
    if (!trade) return null;

    const allowedDistrictIds = await this._resolveStateDistrictIds(db, filters.stateId);
    const scopedFilters = { ...filters, tradeId };

    const [overallAgg, districtAgg, timeSeries, districts] = await Promise.all([
      this._aggregateDomainByField(db, null, scopedFilters, allowedDistrictIds),
      this._aggregateDomainByField(db, 'districtId', scopedFilters, allowedDistrictIds),
      this._getHistoricalTimeSeries(db, scopedFilters, allowedDistrictIds),
      db.collection('districts').find({}, { projection: { _id: 0, districtId: 1, district: 1, state: 1, stateId: 1 } }).toArray()
    ]);

    const distMap = new Map(districts.map((d) => [d.districtId, d]));
    const overall = this._mergeMetricRows(overallAgg.jobRows, overallAgg.capRows, overallAgg.candRows).get(null) || emptyMetrics();
    const byDistrictMap = this._mergeMetricRows(districtAgg.jobRows, districtAgg.capRows, districtAgg.candRows);

    return {
      trade: {
        tradeId: trade.tradeId,
        tradeName: trade.tradeName,
        sectorId: trade.sectorId,
        relatedSkills: trade.relatedSkills || [],
        ncoCode: trade.ncoCode ?? null,
        ncoVerified: Boolean(trade.ncoVerified),
        nsqfLevel: trade.nsqfLevel ?? null,
        nsqfVerified: Boolean(trade.nsqfVerified),
        verificationStatus: trade.verificationStatus
      },
      metrics: Object.fromEntries(Object.keys(emptyMetrics()).map((k) => [k, overall[k] || 0])),
      byDistrict: Array.from(byDistrictMap.entries()).map(([districtId, m]) => ({
        districtId,
        district: distMap.get(districtId)?.district || districtId,
        state: distMap.get(districtId)?.state || null,
        stateId: distMap.get(districtId)?.stateId || null,
        ...Object.fromEntries(Object.keys(emptyMetrics()).map((k) => [k, m[k] || 0]))
      })),
      timeSeries,
      dataProvenance: buildProvenanceSummary(
        overall.sourceTypes ? [{ hasSynthetic: overall.hasSynthetic, sourceTypes: [...overall.sourceTypes] }] : []
      )
    };
  }
}
