import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { COLLECTIONS } from '../constants/collections.js';
import {
  closeMongoClient,
  connectMongo,
  registerMongoShutdownHooks
} from '../config/mongo.js';
import { normalizeCsvFile } from '../normalization/normalizationPipeline.js';
import { createDefaultReferenceData } from '../reference/referenceRegistry.js';
import {
  InMemoryIngestionRepository,
  MongoIngestionRepository
} from '../repositories/ingestionRepository.js';
import { ensureMongoCollectionsAndIndexes } from '../services/mongoSetupService.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../../../../data');
const SAMPLE_DIR = path.join(DATA_DIR, 'sample');
const PROCESSED_DIR = path.join(DATA_DIR, 'processed');
const REPORTS_DIR = path.join(DATA_DIR, 'reports');

async function main() {
  const persistToMongo = process.argv.includes('--persist');
  let client = null;
  let repository = new InMemoryIngestionRepository();

  if (persistToMongo) {
    registerMongoShutdownHooks();
    const conn = await connectMongo();
    client = conn.client;
    await ensureMongoCollectionsAndIndexes(conn.db);
    repository = new MongoIngestionRepository(conn.db);

    const refs = createDefaultReferenceData();
    await repository.upsertTaxonomyRecords(COLLECTIONS.GEOGRAPHY_REFERENCE, 'districtId', refs.geographyReference);
    await repository.upsertTaxonomyRecords(COLLECTIONS.SECTOR_REFERENCE, 'sectorId', refs.sectorReference);
    await repository.upsertTaxonomyRecords(COLLECTIONS.TRADE_REFERENCE, 'tradeId', refs.tradeReference);
  }

  try {
    const jobs = [
      { datasetType: 'job_demand', input: 'job_demand_pilot.csv', output: 'job_demand_normalized.csv' },
      { datasetType: 'training_capacity', input: 'training_capacity_pilot.csv', output: 'training_capacity_normalized.csv' },
      { datasetType: 'candidate_supply', input: 'candidate_supply_pilot.csv', output: 'candidate_supply_normalized.csv' },
      { datasetType: 'historical_demand', input: 'historical_demand_pilot.csv', output: 'historical_demand_normalized.csv' }
    ];

    const reports = [];
    for (const job of jobs) {
      const result = await normalizeCsvFile({
        inputPath: path.join(SAMPLE_DIR, job.input),
        datasetType: job.datasetType,
        outputPath: path.join(PROCESSED_DIR, job.output),
        repository
      });

      const { warnings, errors, ...summary } = result.report;
      reports.push({
        ...summary,
        sampleWarnings: warnings.slice(0, 5),
        sampleErrors: errors.slice(0, 5)
      });
    }

    await fs.mkdir(REPORTS_DIR, { recursive: true });
    const reportPath = path.join(REPORTS_DIR, 'normalization_quality_report.json');
    await fs.writeFile(
      reportPath,
      JSON.stringify({ generatedAt: new Date().toISOString(), mode: persistToMongo ? 'mongodb' : 'local', reports }, null, 2)
    );

    console.log(JSON.stringify({ status: 'ok', mode: persistToMongo ? 'mongodb' : 'local', reportPath, reports }, null, 2));
  } finally {
    if (client) await closeMongoClient();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
