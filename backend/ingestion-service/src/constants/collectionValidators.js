import { COLLECTIONS } from './collections.js';

export const ISO_DATE_STRING_PATTERN =
  '^\\d{4}-\\d{2}-\\d{2}(T\\d{2}:\\d{2}:\\d{2}(\\.\\d+)?(Z|[+-]\\d{2}:\\d{2}))?$';
export const REPORTING_PERIOD_PATTERN = '^\\d{4}-(0[1-9]|1[0-2])$';

const SOURCE_TYPES = ['official_api', 'official_download', 'official_report', 'synthetic_demo'];
const VERIFICATION_STATUSES = ['verified', 'unverified', 'provisional'];
const QUALITY_STATUSES = ['valid', 'warning', 'rejected'];
const NON_EMPTY_STRING = { bsonType: 'string', minLength: 1 };
const NULLABLE_NON_EMPTY_STRING = {
  oneOf: [{ bsonType: 'null' }, { bsonType: 'string', minLength: 1 }]
};
const NON_NEGATIVE_INT = { bsonType: ['int', 'long'], minimum: 0 };
const ISO_DATE_STRING = { bsonType: 'string', pattern: ISO_DATE_STRING_PATTERN };
const NULLABLE_ISO_DATE_STRING = {
  oneOf: [{ bsonType: 'null' }, { bsonType: 'string', pattern: ISO_DATE_STRING_PATTERN }]
};
const REPORTING_PERIOD_STRING = { bsonType: 'string', pattern: REPORTING_PERIOD_PATTERN };
const PROVENANCE_OBJECT = {
  bsonType: 'object',
  required: [
    'source',
    'sourceType',
    'retrievalTimestamp',
    'reportingPeriod',
    'geographicCoverage',
    'dataQualityStatus',
    'isSynthetic'
  ],
  properties: {
    source: NON_EMPTY_STRING,
    sourceType: { enum: SOURCE_TYPES },
    retrievalTimestamp: ISO_DATE_STRING,
    reportingPeriod: NON_EMPTY_STRING,
    geographicCoverage: NON_EMPTY_STRING,
    dataQualityStatus: { enum: QUALITY_STATUSES },
    isSynthetic: { bsonType: 'bool' }
  }
};

/**
 * MongoDB $jsonSchema document validators for all 14 canonical NEXUS LMIS collections.
 * Aligned with data/schemas/*.js Zod contracts while keeping non-breaking support
 * for ingestion provenance metadata attached during Day 2/3 pipelines.
 */
export const COLLECTION_VALIDATORS = {
  [COLLECTIONS.DISTRICTS]: {
    $jsonSchema: {
      bsonType: 'object',
      required: [
        'country',
        'countryCode',
        'state',
        'stateId',
        'district',
        'districtId',
        'parentStateCode',
        'lgdCode',
        'lgdVerified',
        'verificationStatus'
      ],
      properties: {
        country: NON_EMPTY_STRING,
        countryCode: { bsonType: 'string', minLength: 2, maxLength: 3 },
        state: NON_EMPTY_STRING,
        stateId: NON_EMPTY_STRING,
        district: NON_EMPTY_STRING,
        districtId: { bsonType: 'string', pattern: '^[A-Z]{2}-[A-Z0-9-]+$' },
        parentStateCode: NON_EMPTY_STRING,
        lgdCode: NULLABLE_NON_EMPTY_STRING,
        lgdVerified: { bsonType: 'bool' },
        verificationStatus: { enum: VERIFICATION_STATUSES }
      }
    }
  },

  [COLLECTIONS.SECTORS]: {
    $jsonSchema: {
      bsonType: 'object',
      required: ['sectorId', 'name', 'description', 'parentSectorId', 'source', 'verificationStatus'],
      properties: {
        sectorId: NON_EMPTY_STRING,
        name: NON_EMPTY_STRING,
        description: NON_EMPTY_STRING,
        parentSectorId: NULLABLE_NON_EMPTY_STRING,
        source: NON_EMPTY_STRING,
        verificationStatus: { enum: VERIFICATION_STATUSES }
      }
    }
  },

  [COLLECTIONS.TRADES]: {
    $jsonSchema: {
      bsonType: 'object',
      required: [
        'tradeId',
        'tradeName',
        'sectorId',
        'relatedSkills',
        'ncoCode',
        'ncoVerified',
        'nsqfLevel',
        'nsqfVerified',
        'source',
        'verificationStatus'
      ],
      properties: {
        tradeId: NON_EMPTY_STRING,
        tradeName: NON_EMPTY_STRING,
        sectorId: NON_EMPTY_STRING,
        relatedSkills: {
          bsonType: 'array',
          minItems: 1,
          items: NON_EMPTY_STRING
        },
        ncoCode: NULLABLE_NON_EMPTY_STRING,
        ncoVerified: { bsonType: 'bool' },
        nsqfLevel: {
          oneOf: [{ bsonType: 'null' }, { bsonType: ['int', 'long'], minimum: 1, maximum: 10 }]
        },
        nsqfVerified: { bsonType: 'bool' },
        source: NON_EMPTY_STRING,
        verificationStatus: { enum: VERIFICATION_STATUSES }
      }
    }
  },

  [COLLECTIONS.JOB_POSTINGS]: {
    $jsonSchema: {
      bsonType: 'object',
      required: [
        'jobRecordId',
        'jobTitle',
        'sectorId',
        'tradeId',
        'requiredSkills',
        'districtId',
        'state',
        'vacancyCount',
        'experienceRequirement',
        'employmentType',
        'postingDate',
        'source',
        'sourceType',
        'collectionDate',
        'dataQualityStatus',
        'isSynthetic',
        'dedupKey'
      ],
      properties: {
        jobRecordId: NON_EMPTY_STRING,
        employerId: NULLABLE_NON_EMPTY_STRING,
        jobTitle: NON_EMPTY_STRING,
        sectorId: NON_EMPTY_STRING,
        tradeId: NON_EMPTY_STRING,
        requiredSkills: {
          bsonType: 'array',
          minItems: 1,
          items: NON_EMPTY_STRING
        },
        districtId: NON_EMPTY_STRING,
        state: NON_EMPTY_STRING,
        vacancyCount: NON_NEGATIVE_INT,
        experienceRequirement: NON_EMPTY_STRING,
        salaryRange: {
          oneOf: [
            { bsonType: 'null' },
            {
              bsonType: 'object',
              required: ['minMonthlyInr', 'maxMonthlyInr', 'currency'],
              properties: {
                minMonthlyInr: { bsonType: ['int', 'long', 'double', 'decimal'], minimum: 0 },
                maxMonthlyInr: { bsonType: ['int', 'long', 'double', 'decimal'], minimum: 0 },
                currency: NON_EMPTY_STRING
              }
            }
          ]
        },
        employmentType: { enum: ['full_time', 'part_time', 'apprenticeship', 'contract', 'seasonal'] },
        postingDate: ISO_DATE_STRING,
        expiryDate: NULLABLE_ISO_DATE_STRING,
        source: NON_EMPTY_STRING,
        sourceType: { enum: SOURCE_TYPES },
        collectionDate: ISO_DATE_STRING,
        dataQualityStatus: { enum: QUALITY_STATUSES },
        isSynthetic: { bsonType: 'bool' },
        dedupKey: { bsonType: 'string', minLength: 16 },
        ingestionId: NON_EMPTY_STRING,
        provenance: PROVENANCE_OBJECT
      }
    }
  },

  [COLLECTIONS.TRAINING_CENTRES]: {
    $jsonSchema: {
      bsonType: 'object',
      required: [
        'trainingCentreId',
        'centreName',
        'centreType',
        'districtId',
        'state',
        'sectorIds',
        'source',
        'sourceType',
        'isSynthetic'
      ],
      properties: {
        trainingCentreId: NON_EMPTY_STRING,
        centreName: NON_EMPTY_STRING,
        centreType: { enum: ['govt_iti', 'private_iti', 'pmkvy_centre', 'ssc_partner', 'demo_centre'] },
        districtId: NON_EMPTY_STRING,
        state: NON_EMPTY_STRING,
        sectorIds: {
          bsonType: 'array',
          minItems: 1,
          items: NON_EMPTY_STRING
        },
        source: NON_EMPTY_STRING,
        sourceType: { enum: SOURCE_TYPES },
        isSynthetic: { bsonType: 'bool' }
      }
    }
  },

  [COLLECTIONS.TRAINING_CAPACITY]: {
    $jsonSchema: {
      bsonType: 'object',
      required: [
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
        'dataQualityStatus',
        'isSynthetic',
        'dedupKey'
      ],
      properties: {
        capacityRecordId: NON_EMPTY_STRING,
        trainingCentreId: NON_EMPTY_STRING,
        centreName: NON_EMPTY_STRING,
        districtId: NON_EMPTY_STRING,
        state: NON_EMPTY_STRING,
        sectorId: NON_EMPTY_STRING,
        tradeId: NON_EMPTY_STRING,
        availableSeats: NON_NEGATIVE_INT,
        enrolledCandidates: NON_NEGATIVE_INT,
        completedCandidates: NON_NEGATIVE_INT,
        placementCount: NON_NEGATIVE_INT,
        reportingPeriod: REPORTING_PERIOD_STRING,
        source: NON_EMPTY_STRING,
        sourceType: { enum: SOURCE_TYPES },
        collectionDate: ISO_DATE_STRING,
        dataQualityStatus: { enum: QUALITY_STATUSES },
        isSynthetic: { bsonType: 'bool' },
        dedupKey: { bsonType: 'string', minLength: 16 },
        ingestionId: NON_EMPTY_STRING,
        provenance: PROVENANCE_OBJECT
      }
    }
  },

  [COLLECTIONS.SKILLED_CANDIDATES]: {
    $jsonSchema: {
      bsonType: 'object',
      required: [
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
        'dataQualityStatus',
        'isSynthetic',
        'dedupKey'
      ],
      properties: {
        recordId: NON_EMPTY_STRING,
        districtId: NON_EMPTY_STRING,
        state: NON_EMPTY_STRING,
        sectorId: NON_EMPTY_STRING,
        tradeId: NON_EMPTY_STRING,
        qualification: NON_EMPTY_STRING,
        certificationStatus: { enum: ['certified', 'in_training', 'assessment_pending', 'uncertified'] },
        availabilityStatus: { enum: ['actively_seeking', 'available_for_placement', 'employed', 'inactive'] },
        certifiedCandidatesCount: NON_NEGATIVE_INT,
        trainingGraduatesCount: NON_NEGATIVE_INT,
        availableJobSeekersCount: NON_NEGATIVE_INT,
        activelySeekingCount: NON_NEGATIVE_INT,
        employedWorkersCount: NON_NEGATIVE_INT,
        reportingPeriod: REPORTING_PERIOD_STRING,
        source: NON_EMPTY_STRING,
        sourceType: { enum: SOURCE_TYPES },
        collectionDate: ISO_DATE_STRING,
        dataQualityStatus: { enum: QUALITY_STATUSES },
        isSynthetic: { bsonType: 'bool' },
        dedupKey: { bsonType: 'string', minLength: 16 },
        ingestionId: NON_EMPTY_STRING,
        provenance: PROVENANCE_OBJECT
      }
    }
  },

  [COLLECTIONS.HISTORICAL_DEMAND]: {
    $jsonSchema: {
      bsonType: 'object',
      required: [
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
        'dataQualityStatus',
        'isSynthetic',
        'dedupKey'
      ],
      properties: {
        snapshotId: NON_EMPTY_STRING,
        reportingPeriod: REPORTING_PERIOD_STRING,
        state: NON_EMPTY_STRING,
        districtId: NON_EMPTY_STRING,
        sectorId: NON_EMPTY_STRING,
        tradeId: NON_EMPTY_STRING,
        jobVacanciesCount: NON_NEGATIVE_INT,
        trainingSeatsCount: NON_NEGATIVE_INT,
        enrolledCandidatesCount: NON_NEGATIVE_INT,
        certifiedCandidatesCount: NON_NEGATIVE_INT,
        availableJobSeekersCount: NON_NEGATIVE_INT,
        employedWorkersCount: NON_NEGATIVE_INT,
        source: NON_EMPTY_STRING,
        sourceType: { enum: SOURCE_TYPES },
        collectionDate: ISO_DATE_STRING,
        dataQualityStatus: { enum: QUALITY_STATUSES },
        isSynthetic: { bsonType: 'bool' },
        dedupKey: { bsonType: 'string', minLength: 16 },
        ingestionId: NON_EMPTY_STRING,
        provenance: PROVENANCE_OBJECT
      }
    }
  },

  [COLLECTIONS.DATA_SOURCES]: {
    $jsonSchema: {
      bsonType: 'object',
      required: [
        'sourceId',
        'sourceName',
        'sourceType',
        'licence',
        'retrievalTimestamp',
        'reportingPeriod',
        'geographicCoverage',
        'dataFormat',
        'verificationStatus',
        'isSynthetic'
      ],
      properties: {
        sourceId: NON_EMPTY_STRING,
        sourceName: NON_EMPTY_STRING,
        officialUrl: NULLABLE_NON_EMPTY_STRING,
        sourceType: { enum: SOURCE_TYPES },
        licence: NON_EMPTY_STRING,
        retrievalTimestamp: ISO_DATE_STRING,
        reportingPeriod: NON_EMPTY_STRING,
        geographicCoverage: NON_EMPTY_STRING,
        dataFormat: { enum: ['csv', 'json', 'xlsx', 'pdf', 'api_json'] },
        verificationStatus: { enum: VERIFICATION_STATUSES },
        isSynthetic: { bsonType: 'bool' }
      }
    }
  },

  [COLLECTIONS.INGESTION_JOBS]: {
    $jsonSchema: {
      bsonType: 'object',
      required: [
        'ingestionId',
        'source',
        'fileName',
        'datasetType',
        'startedTimestamp',
        'recordsProcessed',
        'recordsAccepted',
        'recordsRejected',
        'duplicatesSkipped',
        'errorSummary',
        'processingStatus'
      ],
      properties: {
        ingestionId: NON_EMPTY_STRING,
        source: NON_EMPTY_STRING,
        fileName: NON_EMPTY_STRING,
        datasetType: {
          enum: [
            'job_demand',
            'training_capacity',
            'candidate_supply',
            'historical_demand',
            'districts',
            'sectors',
            'trades'
          ]
        },
        startedTimestamp: ISO_DATE_STRING,
        completedTimestamp: NULLABLE_ISO_DATE_STRING,
        recordsProcessed: NON_NEGATIVE_INT,
        recordsAccepted: NON_NEGATIVE_INT,
        recordsRejected: NON_NEGATIVE_INT,
        duplicatesSkipped: NON_NEGATIVE_INT,
        errorSummary: {
          bsonType: 'array',
          items: {
            bsonType: 'object',
            required: ['code', 'message'],
            properties: {
              rowNumber: { bsonType: ['int', 'long'], minimum: 1 },
              code: NON_EMPTY_STRING,
              message: NON_EMPTY_STRING
            }
          }
        },
        processingStatus: { enum: ['running', 'completed', 'completed_with_errors', 'failed'] }
      }
    }
  },

  [COLLECTIONS.GEOGRAPHY_REFERENCE]: {
    $jsonSchema: {
      bsonType: 'object',
      required: [
        'referenceId',
        'districtId',
        'stateId',
        'canonicalCountry',
        'canonicalState',
        'canonicalDistrict',
        'aliases',
        'lgdCode',
        'lgdVerified',
        'source',
        'retrievalDate',
        'version',
        'verificationStatus'
      ],
      properties: {
        referenceId: NON_EMPTY_STRING,
        districtId: NON_EMPTY_STRING,
        stateId: NON_EMPTY_STRING,
        canonicalCountry: NON_EMPTY_STRING,
        canonicalState: NON_EMPTY_STRING,
        canonicalDistrict: NON_EMPTY_STRING,
        aliases: {
          bsonType: 'array',
          items: NON_EMPTY_STRING
        },
        lgdCode: NULLABLE_NON_EMPTY_STRING,
        lgdVerified: { bsonType: 'bool' },
        source: NON_EMPTY_STRING,
        retrievalDate: ISO_DATE_STRING,
        version: NON_EMPTY_STRING,
        verificationStatus: { enum: VERIFICATION_STATUSES }
      }
    }
  },

  [COLLECTIONS.SECTOR_REFERENCE]: {
    $jsonSchema: {
      bsonType: 'object',
      required: [
        'referenceId',
        'sectorId',
        'canonicalName',
        'aliases',
        'parentSectorId',
        'source',
        'retrievalDate',
        'version',
        'verificationStatus'
      ],
      properties: {
        referenceId: NON_EMPTY_STRING,
        sectorId: NON_EMPTY_STRING,
        canonicalName: NON_EMPTY_STRING,
        aliases: {
          bsonType: 'array',
          items: NON_EMPTY_STRING
        },
        parentSectorId: NULLABLE_NON_EMPTY_STRING,
        source: NON_EMPTY_STRING,
        retrievalDate: ISO_DATE_STRING,
        version: NON_EMPTY_STRING,
        verificationStatus: { enum: VERIFICATION_STATUSES }
      }
    }
  },

  [COLLECTIONS.TRADE_REFERENCE]: {
    $jsonSchema: {
      bsonType: 'object',
      required: [
        'referenceId',
        'tradeId',
        'sectorId',
        'canonicalTradeName',
        'occupationName',
        'aliases',
        'ncoCode',
        'ncoVerified',
        'nsqfLevel',
        'nsqfVerified',
        'source',
        'retrievalDate',
        'version',
        'verificationStatus'
      ],
      properties: {
        referenceId: NON_EMPTY_STRING,
        tradeId: NON_EMPTY_STRING,
        sectorId: NON_EMPTY_STRING,
        canonicalTradeName: NON_EMPTY_STRING,
        occupationName: NULLABLE_NON_EMPTY_STRING,
        aliases: {
          bsonType: 'array',
          items: NON_EMPTY_STRING
        },
        ncoCode: NULLABLE_NON_EMPTY_STRING,
        ncoVerified: { bsonType: 'bool' },
        nsqfLevel: {
          oneOf: [{ bsonType: 'null' }, { bsonType: ['int', 'long'], minimum: 1, maximum: 10 }]
        },
        nsqfVerified: { bsonType: 'bool' },
        source: NON_EMPTY_STRING,
        retrievalDate: ISO_DATE_STRING,
        version: NON_EMPTY_STRING,
        verificationStatus: { enum: VERIFICATION_STATUSES }
      }
    }
  },

  [COLLECTIONS.NORMALIZATION_JOBS]: {
    $jsonSchema: {
      bsonType: 'object',
      required: [
        'normalizationId',
        'datasetType',
        'sourceFile',
        'outputFile',
        'startedTimestamp',
        'completedTimestamp',
        'totalRecords',
        'normalizedRecords',
        'partiallyNormalizedRecords',
        'rejectedRecords',
        'unresolvedGeographyCount',
        'unresolvedSectorCount',
        'unresolvedTradeCount',
        'ambiguousSalaryCount',
        'invalidExperienceCount',
        'duplicateRecordsCount',
        'referentialFailuresCount',
        'warningCount',
        'errorCount',
        'referenceVersion',
        'isSynthetic',
        'status'
      ],
      properties: {
        normalizationId: NON_EMPTY_STRING,
        datasetType: {
          enum: ['job_demand', 'training_capacity', 'candidate_supply', 'historical_demand']
        },
        sourceFile: NON_EMPTY_STRING,
        outputFile: NULLABLE_NON_EMPTY_STRING,
        startedTimestamp: ISO_DATE_STRING,
        completedTimestamp: ISO_DATE_STRING,
        totalRecords: NON_NEGATIVE_INT,
        normalizedRecords: NON_NEGATIVE_INT,
        partiallyNormalizedRecords: NON_NEGATIVE_INT,
        rejectedRecords: NON_NEGATIVE_INT,
        unresolvedGeographyCount: NON_NEGATIVE_INT,
        unresolvedSectorCount: NON_NEGATIVE_INT,
        unresolvedTradeCount: NON_NEGATIVE_INT,
        ambiguousSalaryCount: NON_NEGATIVE_INT,
        invalidExperienceCount: NON_NEGATIVE_INT,
        duplicateRecordsCount: NON_NEGATIVE_INT,
        referentialFailuresCount: NON_NEGATIVE_INT,
        warningCount: NON_NEGATIVE_INT,
        errorCount: NON_NEGATIVE_INT,
        referenceVersion: NON_EMPTY_STRING,
        isSynthetic: { bsonType: 'bool' },
        status: { enum: ['completed', 'completed_with_warnings', 'failed'] }
      }
    }
  }
};

export function getCollectionValidator(collectionName) {
  return COLLECTION_VALIDATORS[collectionName] || null;
}
