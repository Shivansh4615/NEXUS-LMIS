import {
  GeographyReferenceSchema,
  SectorReferenceSchema,
  TradeReferenceSchema
} from '../../../../data/schemas/index.js';
import { CONTROLLED_DISTRICTS, DISTRICT_MAPPING_VERSION } from '../normalization/districtNormalizer.js';
import { CONTROLLED_SECTORS, SECTOR_MAPPING_VERSION } from '../normalization/sectorNormalizer.js';
import { CONTROLLED_TRADES, TRADE_MAPPING_VERSION } from '../normalization/tradeNormalizer.js';

const DEFAULT_RETRIEVAL_DATE = '2026-12-07';

/**
 * Creates separate reference-data collections for LGD Geography, Sectors, and NCO/NSQF Trades.
 * Preserves unverified status whenever official codes have not been retrieved from official sources.
 */
export function createDefaultReferenceData() {
  const geographyReference = CONTROLLED_DISTRICTS.map((d) =>
    GeographyReferenceSchema.parse({
      referenceId: `REF-GEO-${d.districtId}`,
      districtId: d.districtId,
      stateId: d.stateId,
      canonicalCountry: 'India',
      canonicalState: d.canonicalState,
      canonicalDistrict: d.canonicalDistrict,
      aliases: d.aliases,
      lgdCode: d.lgdCode ?? null,
      lgdVerified: Boolean(d.lgdVerified),
      source: 'NEXUS LMIS Pilot Reference Hook (unverified LGD placeholder)',
      retrievalDate: DEFAULT_RETRIEVAL_DATE,
      version: DISTRICT_MAPPING_VERSION,
      verificationStatus: d.lgdVerified ? 'verified' : 'unverified'
    })
  );

  const sectorReference = CONTROLLED_SECTORS.map((s) =>
    SectorReferenceSchema.parse({
      referenceId: `REF-SEC-${s.sectorId}`,
      sectorId: s.sectorId,
      canonicalName: s.canonicalName,
      aliases: s.aliases,
      parentSectorId: null,
      source: 'NEXUS LMIS Controlled Sector Taxonomy (pilot)',
      retrievalDate: DEFAULT_RETRIEVAL_DATE,
      version: SECTOR_MAPPING_VERSION,
      verificationStatus: 'unverified'
    })
  );

  const tradeReference = CONTROLLED_TRADES.map((t) =>
    TradeReferenceSchema.parse({
      referenceId: `REF-TRD-${t.tradeId}`,
      tradeId: t.tradeId,
      sectorId: t.sectorId,
      canonicalTradeName: t.tradeName,
      occupationName: t.occupationName ?? null,
      aliases: t.aliases,
      ncoCode: t.ncoCode ?? null,
      ncoVerified: Boolean(t.ncoVerified),
      nsqfLevel: t.nsqfLevel ?? null,
      nsqfVerified: Boolean(t.nsqfVerified),
      source: 'NEXUS LMIS Pilot Reference Hook (unverified NCO/NSQF placeholder)',
      retrievalDate: DEFAULT_RETRIEVAL_DATE,
      version: TRADE_MAPPING_VERSION,
      verificationStatus: t.ncoVerified && t.nsqfVerified ? 'verified' : 'unverified'
    })
  );

  return { geographyReference, sectorReference, tradeReference };
}

/**
 * Validates incoming reference updates against existing reference entries,
 * detecting outdated versions, conflicting official codes, and invalid verification claims.
 */
export function detectReferenceConflicts(existingEntries, incomingUpdates, idField, kind) {
  const existingById = new Map(existingEntries.map((item) => [item[idField], item]));
  const seenOfficialCodes = new Map();
  const conflicts = [];

  for (const item of existingEntries) {
    if (kind === 'geography' && item.lgdCode) {
      seenOfficialCodes.set(item.lgdCode, item[idField]);
    }
    if (kind === 'trade' && item.ncoCode) {
      seenOfficialCodes.set(item.ncoCode, item[idField]);
    }
  }

  for (const update of incomingUpdates) {
    const id = update[idField];
    const current = existingById.get(id);

    // Never allow marking an entry with missing official codes as verified
    if (kind === 'geography' && update.verificationStatus === 'verified' && (!update.lgdCode || !update.lgdVerified)) {
      conflicts.push({
        id,
        code: 'UNVERIFIED_OFFICIAL_CODE_CLAIM',
        message: `Geography "${id}" cannot be marked verified without a verified lgdCode`
      });
    }
    if (
      kind === 'trade' &&
      update.verificationStatus === 'verified' &&
      (!update.ncoCode || !update.ncoVerified || update.nsqfLevel === null || !update.nsqfVerified)
    ) {
      conflicts.push({
        id,
        code: 'UNVERIFIED_OFFICIAL_CODE_CLAIM',
        message: `Trade "${id}" cannot be marked verified without verified ncoCode and nsqfLevel`
      });
    }

    if (current) {
      if (Date.parse(update.retrievalDate) < Date.parse(current.retrievalDate)) {
        conflicts.push({
          id,
          code: 'OUTDATED_REFERENCE_UPDATE',
          message: `Incoming retrievalDate (${update.retrievalDate}) is older than current (${current.retrievalDate})`
        });
      }

      if (kind === 'geography' && current.lgdCode && update.lgdCode && current.lgdCode !== update.lgdCode) {
        conflicts.push({
          id,
          code: 'CONFLICTING_LGD_CODE',
          message: `Conflicting lgdCode for "${id}": existing=${current.lgdCode}, incoming=${update.lgdCode}`
        });
      }

      if (kind === 'trade' && current.sectorId !== update.sectorId) {
        conflicts.push({
          id,
          code: 'CONFLICTING_TRADE_SECTOR',
          message: `Conflicting sectorId for "${id}": existing=${current.sectorId}, incoming=${update.sectorId}`
        });
      }
    }

    if (kind === 'geography' && update.lgdCode) {
      const owner = seenOfficialCodes.get(update.lgdCode);
      if (owner && owner !== id) {
        conflicts.push({
          id,
          code: 'DUPLICATE_OFFICIAL_LGD_CODE',
          message: `LGD code "${update.lgdCode}" already assigned to "${owner}"`
        });
      }
      seenOfficialCodes.set(update.lgdCode, id);
    }
  }

  return conflicts;
}
