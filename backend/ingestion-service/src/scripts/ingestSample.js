import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { COLLECTIONS } from '../constants/collections.js';
import {
  closeMongoClient,
  connectMongo,
  registerMongoShutdownHooks
} from '../config/mongo.js';
import {
  InMemoryIngestionRepository,
  MongoIngestionRepository
} from '../repositories/ingestionRepository.js';
import { ingestCsvFile } from '../services/ingestionService.js';
import { ensureMongoCollectionsAndIndexes } from '../services/mongoSetupService.js';
import { loadTaxonomyIndex } from '../validators/taxonomyIndex.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SAMPLE_DIR = path.resolve(__dirname, '../../../../data/sample');

async function main() {
  const persistToMongo = process.argv.includes('--persist');
  const taxonomy = await loadTaxonomyIndex(SAMPLE_DIR);

  let client = null;
  let repository = new InMemoryIngestionRepository();

  if (persistToMongo) {
    registerMongoShutdownHooks();
    const conn = await connectMongo();
    client = conn.client;
    await ensureMongoCollectionsAndIndexes(conn.db);
    repository = new MongoIngestionRepository(conn.db);

    await repository.upsertTaxonomyRecords(COLLECTIONS.DISTRICTS, 'districtId', taxonomy.raw.districts);
    await repository.upsertTaxonomyRecords(COLLECTIONS.SECTORS, 'sectorId', taxonomy.raw.sectors);
    await repository.upsertTaxonomyRecords(COLLECTIONS.TRADES, 'tradeId', taxonomy.raw.trades);
    await repository.upsertTaxonomyRecords(COLLECTIONS.DATA_SOURCES, 'sourceId', taxonomy.raw.sources);
    const pilotCentres = taxonomy.raw.districts.map((d) => ({
      trainingCentreId: `CTR-${d.districtId}-01`,
      centreName: `Pilot Model Skilling Centre ${d.district} (Synthetic)`,
      centreType: 'demo_centre',
      districtId: d.districtId,
      state: d.state,
      sectorIds: taxonomy.raw.sectors.map((s) => s.sectorId),
      source: 'NEXUS LMIS Synthetic Pilot Generator (Punjab, Haryana, Delhi)',
      sourceType: 'synthetic_demo',
      isSynthetic: true
    }));
    await repository.upsertTaxonomyRecords(COLLECTIONS.TRAINING_CENTRES, 'trainingCentreId', pilotCentres);
  }

  try {
    const datasets = [
      { datasetType: 'job_demand', file: 'job_demand_pilot.csv' },
      { datasetType: 'training_capacity', file: 'training_capacity_pilot.csv' },
      { datasetType: 'candidate_supply', file: 'candidate_supply_pilot.csv' },
      { datasetType: 'historical_demand', file: 'historical_demand_pilot.csv' }
    ];

    const summary = [];
    for (const item of datasets) {
      const result = await ingestCsvFile({
        filePath: path.join(SAMPLE_DIR, item.file),
        datasetType: item.datasetType,
        provenance: {
          source: 'NEXUS LMIS Synthetic Pilot Generator (Punjab, Haryana, Delhi)',
          reportingPeriod: '2025-01 to 2026-06',
          geographicCoverage: 'Punjab, Haryana, Delhi (12 Pilot Districts)'
        },
        repository,
        taxonomy
      });

      summary.push({
        datasetType: item.datasetType,
        file: item.file,
        status: result.status,
        recordsProcessed: result.ingestionJob.recordsProcessed,
        recordsAccepted: result.ingestionJob.recordsAccepted,
        recordsRejected: result.ingestionJob.recordsRejected,
        duplicatesSkipped: result.ingestionJob.duplicatesSkipped,
        warningCount: result.warnings.length
      });
    }

    console.log(JSON.stringify({ mode: persistToMongo ? 'mongodb' : 'in_memory', summary }, null, 2));
  } finally {
    if (client) {
      await closeMongoClient();
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
