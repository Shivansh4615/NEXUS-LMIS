export const COLLECTIONS = {
  DISTRICTS: 'districts',
  SECTORS: 'sectors',
  TRADES: 'trades',
  JOB_POSTINGS: 'job_postings',
  TRAINING_CENTRES: 'training_centres',
  TRAINING_CAPACITY: 'training_capacity',
  SKILLED_CANDIDATES: 'skilled_candidates',
  HISTORICAL_DEMAND: 'historical_demand',
  DATA_SOURCES: 'data_sources',
  INGESTION_JOBS: 'ingestion_jobs',
  GEOGRAPHY_REFERENCE: 'geography_reference',
  SECTOR_REFERENCE: 'sector_reference',
  TRADE_REFERENCE: 'trade_reference',
  NORMALIZATION_JOBS: 'normalization_jobs'
};

/**
 * Canonical MongoDB index specifications for all 10 Day 2 collections.
 * Used by mongoSetupService for idempotent index initialization.
 */
export const COLLECTION_INDEXES = {
  [COLLECTIONS.DISTRICTS]: [
    { key: { districtId: 1 }, name: 'uniq_district_id', unique: true },
    { key: { stateId: 1, district: 1 }, name: 'idx_state_district' },
    { key: { lgdCode: 1 }, name: 'idx_lgd_code_sparse', sparse: true }
  ],
  [COLLECTIONS.SECTORS]: [
    { key: { sectorId: 1 }, name: 'uniq_sector_id', unique: true },
    { key: { name: 1 }, name: 'uniq_sector_name', unique: true }
  ],
  [COLLECTIONS.TRADES]: [
    { key: { tradeId: 1 }, name: 'uniq_trade_id', unique: true },
    { key: { sectorId: 1, tradeName: 1 }, name: 'idx_sector_trade_name' },
    { key: { ncoCode: 1 }, name: 'idx_nco_code_sparse', sparse: true }
  ],
  [COLLECTIONS.JOB_POSTINGS]: [
    { key: { jobRecordId: 1 }, name: 'uniq_job_record_id', unique: true },
    { key: { dedupKey: 1 }, name: 'uniq_job_dedup_key', unique: true },
    { key: { districtId: 1, tradeId: 1, postingDate: -1 }, name: 'idx_job_district_trade_date' },
    { key: { sectorId: 1, state: 1, postingDate: -1 }, name: 'idx_job_sector_state_date' },
    { key: { isSynthetic: 1, sourceType: 1 }, name: 'idx_job_provenance' }
  ],
  [COLLECTIONS.TRAINING_CENTRES]: [
    { key: { trainingCentreId: 1 }, name: 'uniq_training_centre_id', unique: true },
    { key: { districtId: 1, centreType: 1 }, name: 'idx_centre_district_type' }
  ],
  [COLLECTIONS.TRAINING_CAPACITY]: [
    { key: { capacityRecordId: 1 }, name: 'uniq_capacity_record_id', unique: true },
    { key: { dedupKey: 1 }, name: 'uniq_capacity_dedup_key', unique: true },
    { key: { districtId: 1, tradeId: 1, reportingPeriod: -1 }, name: 'idx_cap_district_trade_period' },
    { key: { trainingCentreId: 1, reportingPeriod: -1 }, name: 'idx_cap_centre_period' },
    { key: { isSynthetic: 1, sourceType: 1 }, name: 'idx_cap_provenance' }
  ],
  [COLLECTIONS.SKILLED_CANDIDATES]: [
    { key: { recordId: 1 }, name: 'uniq_candidate_record_id', unique: true },
    { key: { dedupKey: 1 }, name: 'uniq_candidate_dedup_key', unique: true },
    { key: { districtId: 1, tradeId: 1, reportingPeriod: -1 }, name: 'idx_cand_district_trade_period' },
    { key: { availabilityStatus: 1, certificationStatus: 1 }, name: 'idx_cand_status' },
    { key: { isSynthetic: 1, sourceType: 1 }, name: 'idx_cand_provenance' }
  ],
  [COLLECTIONS.HISTORICAL_DEMAND]: [
    { key: { snapshotId: 1 }, name: 'uniq_snapshot_id', unique: true },
    { key: { dedupKey: 1 }, name: 'uniq_hist_dedup_key', unique: true },
    { key: { districtId: 1, tradeId: 1, reportingPeriod: 1 }, name: 'idx_hist_district_trade_period' },
    { key: { sectorId: 1, reportingPeriod: 1 }, name: 'idx_hist_sector_period' },
    { key: { state: 1, reportingPeriod: 1 }, name: 'idx_hist_state_period' }
  ],
  [COLLECTIONS.DATA_SOURCES]: [
    { key: { sourceId: 1 }, name: 'uniq_source_id', unique: true },
    { key: { sourceType: 1, verificationStatus: 1 }, name: 'idx_source_type_verification' }
  ],
  [COLLECTIONS.INGESTION_JOBS]: [
    { key: { ingestionId: 1 }, name: 'uniq_ingestion_id', unique: true },
    { key: { datasetType: 1, startedTimestamp: -1 }, name: 'idx_ingestion_type_started' },
    { key: { processingStatus: 1 }, name: 'idx_ingestion_status' }
  ],
  [COLLECTIONS.GEOGRAPHY_REFERENCE]: [
    { key: { districtId: 1 }, name: 'uniq_ref_district_id', unique: true },
    { key: { stateId: 1, canonicalDistrict: 1 }, name: 'idx_ref_state_district' },
    { key: { lgdCode: 1 }, name: 'idx_ref_lgd_code_sparse', sparse: true }
  ],
  [COLLECTIONS.SECTOR_REFERENCE]: [
    { key: { sectorId: 1 }, name: 'uniq_ref_sector_id', unique: true },
    { key: { canonicalName: 1 }, name: 'uniq_ref_sector_name', unique: true }
  ],
  [COLLECTIONS.TRADE_REFERENCE]: [
    { key: { tradeId: 1 }, name: 'uniq_ref_trade_id', unique: true },
    { key: { sectorId: 1, canonicalTradeName: 1 }, name: 'idx_ref_sector_trade' },
    { key: { ncoCode: 1 }, name: 'idx_ref_nco_code_sparse', sparse: true }
  ],
  [COLLECTIONS.NORMALIZATION_JOBS]: [
    { key: { normalizationId: 1 }, name: 'uniq_normalization_id', unique: true },
    { key: { datasetType: 1, startedTimestamp: -1 }, name: 'idx_norm_type_started' },
    { key: { status: 1 }, name: 'idx_norm_status' }
  ]
};
