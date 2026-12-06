import {
  HistoricalDemandSchema,
  JobDemandSchema,
  SkilledCandidateSupplySchema,
  TrainingCapacitySchema
} from '../../../../data/schemas/index.js';
import { COLLECTIONS } from '../constants/collections.js';

function parseStrictInt(raw) {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return undefined;
  }
  const trimmed = String(raw).trim();
  if (!/^-?\d+$/.test(trimmed)) {
    return Number.NaN;
  }
  return Number.parseInt(trimmed, 10);
}

function parseStrictBoolean(raw) {
  if (typeof raw === 'boolean') return raw;
  const normalized = String(raw ?? '').trim().toLowerCase();
  if (normalized === 'true') return true;
  if (normalized === 'false') return false;
  return undefined;
}

function parseNullableString(raw) {
  const trimmed = String(raw ?? '').trim();
  return trimmed.length === 0 ? null : trimmed;
}

function parseSkillsList(raw) {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return [];
  return trimmed
    .split('|')
    .map((s) => s.trim())
    .filter(Boolean);
}

export const DATASET_REGISTRY = {
  job_demand: {
    collection: COLLECTIONS.JOB_POSTINGS,
    idField: 'jobRecordId',
    schema: JobDemandSchema,
    requiredHeaders: [
      'jobRecordId',
      'employerId',
      'jobTitle',
      'sectorId',
      'tradeId',
      'requiredSkills',
      'districtId',
      'state',
      'vacancyCount',
      'experienceRequirement',
      'salaryMinMonthlyInr',
      'salaryMaxMonthlyInr',
      'employmentType',
      'postingDate',
      'expiryDate',
      'source',
      'sourceType',
      'collectionDate',
      'isSynthetic'
    ],
    mapRow(row) {
      const minSal = parseStrictInt(row.salaryMinMonthlyInr);
      const maxSal = parseStrictInt(row.salaryMaxMonthlyInr);
      const hasSalary = minSal !== undefined || maxSal !== undefined;

      return {
        jobRecordId: row.jobRecordId,
        employerId: parseNullableString(row.employerId),
        jobTitle: row.jobTitle,
        sectorId: row.sectorId,
        tradeId: row.tradeId,
        requiredSkills: parseSkillsList(row.requiredSkills),
        districtId: row.districtId,
        state: row.state,
        vacancyCount: parseStrictInt(row.vacancyCount),
        experienceRequirement: row.experienceRequirement,
        salaryRange: hasSalary
          ? {
              minMonthlyInr: minSal,
              maxMonthlyInr: maxSal,
              currency: 'INR'
            }
          : null,
        employmentType: row.employmentType,
        postingDate: row.postingDate,
        expiryDate: parseNullableString(row.expiryDate),
        source: row.source,
        sourceType: row.sourceType,
        collectionDate: row.collectionDate,
        dataQualityStatus: row.dataQualityStatus || 'valid',
        isSynthetic: parseStrictBoolean(row.isSynthetic)
      };
    },
    dedupFields(record) {
      return {
        datasetType: 'job_demand',
        jobRecordId: record.jobRecordId,
        districtId: record.districtId,
        tradeId: record.tradeId,
        postingDate: record.postingDate,
        source: record.source
      };
    }
  },

  training_capacity: {
    collection: COLLECTIONS.TRAINING_CAPACITY,
    idField: 'capacityRecordId',
    schema: TrainingCapacitySchema,
    requiredHeaders: [
      'capacityRecordId',
      'trainingCentreId',
      'centreName',
      'districtId',
      'state',
      'sectorId',
      'tradeId',
      'availableSeats',
      'enrolledCandidates',
      'completedCandidates',
      'placementCount',
      'reportingPeriod',
      'source',
      'sourceType',
      'collectionDate',
      'isSynthetic'
    ],
    mapRow(row) {
      return {
        capacityRecordId: row.capacityRecordId,
        trainingCentreId: row.trainingCentreId,
        centreName: row.centreName,
        districtId: row.districtId,
        state: row.state,
        sectorId: row.sectorId,
        tradeId: row.tradeId,
        availableSeats: parseStrictInt(row.availableSeats),
        enrolledCandidates: parseStrictInt(row.enrolledCandidates),
        completedCandidates: parseStrictInt(row.completedCandidates),
        placementCount: parseStrictInt(row.placementCount),
        reportingPeriod: row.reportingPeriod,
        source: row.source,
        sourceType: row.sourceType,
        collectionDate: row.collectionDate,
        dataQualityStatus: row.dataQualityStatus || 'valid',
        isSynthetic: parseStrictBoolean(row.isSynthetic)
      };
    },
    dedupFields(record) {
      return {
        datasetType: 'training_capacity',
        trainingCentreId: record.trainingCentreId,
        districtId: record.districtId,
        tradeId: record.tradeId,
        reportingPeriod: record.reportingPeriod,
        source: record.source
      };
    }
  },

  candidate_supply: {
    collection: COLLECTIONS.SKILLED_CANDIDATES,
    idField: 'recordId',
    schema: SkilledCandidateSupplySchema,
    requiredHeaders: [
      'recordId',
      'districtId',
      'state',
      'sectorId',
      'tradeId',
      'qualification',
      'certificationStatus',
      'availabilityStatus',
      'certifiedCandidatesCount',
      'trainingGraduatesCount',
      'availableJobSeekersCount',
      'activelySeekingCount',
      'employedWorkersCount',
      'reportingPeriod',
      'source',
      'sourceType',
      'collectionDate',
      'isSynthetic'
    ],
    mapRow(row) {
      return {
        recordId: row.recordId,
        districtId: row.districtId,
        state: row.state,
        sectorId: row.sectorId,
        tradeId: row.tradeId,
        qualification: row.qualification,
        certificationStatus: row.certificationStatus,
        availabilityStatus: row.availabilityStatus,
        certifiedCandidatesCount: parseStrictInt(row.certifiedCandidatesCount),
        trainingGraduatesCount: parseStrictInt(row.trainingGraduatesCount),
        availableJobSeekersCount: parseStrictInt(row.availableJobSeekersCount),
        activelySeekingCount: parseStrictInt(row.activelySeekingCount),
        employedWorkersCount: parseStrictInt(row.employedWorkersCount),
        reportingPeriod: row.reportingPeriod,
        source: row.source,
        sourceType: row.sourceType,
        collectionDate: row.collectionDate,
        dataQualityStatus: row.dataQualityStatus || 'valid',
        isSynthetic: parseStrictBoolean(row.isSynthetic)
      };
    },
    dedupFields(record) {
      return {
        datasetType: 'candidate_supply',
        districtId: record.districtId,
        tradeId: record.tradeId,
        qualification: record.qualification,
        reportingPeriod: record.reportingPeriod,
        source: record.source
      };
    }
  },

  historical_demand: {
    collection: COLLECTIONS.HISTORICAL_DEMAND,
    idField: 'snapshotId',
    schema: HistoricalDemandSchema,
    requiredHeaders: [
      'snapshotId',
      'reportingPeriod',
      'state',
      'districtId',
      'sectorId',
      'tradeId',
      'jobVacanciesCount',
      'trainingSeatsCount',
      'enrolledCandidatesCount',
      'certifiedCandidatesCount',
      'availableJobSeekersCount',
      'employedWorkersCount',
      'source',
      'sourceType',
      'collectionDate',
      'isSynthetic'
    ],
    mapRow(row) {
      return {
        snapshotId: row.snapshotId,
        reportingPeriod: row.reportingPeriod,
        state: row.state,
        districtId: row.districtId,
        sectorId: row.sectorId,
        tradeId: row.tradeId,
        jobVacanciesCount: parseStrictInt(row.jobVacanciesCount),
        trainingSeatsCount: parseStrictInt(row.trainingSeatsCount),
        enrolledCandidatesCount: parseStrictInt(row.enrolledCandidatesCount),
        certifiedCandidatesCount: parseStrictInt(row.certifiedCandidatesCount),
        availableJobSeekersCount: parseStrictInt(row.availableJobSeekersCount),
        employedWorkersCount: parseStrictInt(row.employedWorkersCount),
        source: row.source,
        sourceType: row.sourceType,
        collectionDate: row.collectionDate,
        dataQualityStatus: row.dataQualityStatus || 'valid',
        isSynthetic: parseStrictBoolean(row.isSynthetic)
      };
    },
    dedupFields(record) {
      return {
        datasetType: 'historical_demand',
        districtId: record.districtId,
        tradeId: record.tradeId,
        reportingPeriod: record.reportingPeriod,
        source: record.source
      };
    }
  }
};
