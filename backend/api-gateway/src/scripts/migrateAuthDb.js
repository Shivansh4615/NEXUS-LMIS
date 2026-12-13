import { logger } from '../config/logger.js';
import { closeMongoClient, getGatewayDb } from '../config/mongo.js';
import {
  applyDay6AuthMigration,
  auditAuthDatabaseState,
  rollbackDay6AuthMigration
} from '../db/authMigration.js';

async function main() {
  const isRollback = process.argv.includes('--rollback');
  const isAuditOnly = process.argv.includes('--audit');

  const db = await getGatewayDb();
  try {
    let output;
    if (isAuditOnly) {
      output = await auditAuthDatabaseState(db);
    } else if (isRollback) {
      output = await rollbackDay6AuthMigration(db);
    } else {
      output = await applyDay6AuthMigration(db);
    }
    console.log(JSON.stringify(output, null, 2));
  } finally {
    await closeMongoClient();
  }
}

main().catch((err) => {
  logger.error('Day 6 auth MongoDB migration command failed', { message: err.message });
  process.exit(1);
});
