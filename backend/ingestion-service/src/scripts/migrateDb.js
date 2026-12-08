import { logger } from '../config/logger.js';
import { closeMongoClient, connectMongo } from '../config/mongo.js';
import {
  applyDay4HardeningMigration,
  auditDatabaseState,
  rollbackDay4HardeningMigration
} from '../services/migrationService.js';

async function main() {
  const isRollback = process.argv.includes('--rollback');
  const isAuditOnly = process.argv.includes('--audit');

  const { db } = await connectMongo();

  try {
    let output;
    if (isAuditOnly) {
      output = await auditDatabaseState(db);
    } else if (isRollback) {
      output = await rollbackDay4HardeningMigration(db);
    } else {
      output = await applyDay4HardeningMigration(db);
    }

    console.log(JSON.stringify(output, null, 2));
  } finally {
    await closeMongoClient();
  }
}

main().catch((err) => {
  logger.error('MongoDB migration command failed', { message: err.message });
  process.exit(1);
});
