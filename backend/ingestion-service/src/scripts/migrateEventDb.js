import { closeMongoClient, connectMongo, registerMongoShutdownHooks } from '../config/mongo.js';
import {
  applyDay7EventMigration,
  auditEventDatabaseState,
  rollbackDay7EventMigration
} from '../db/eventMigration.js';

async function main() {
  const isAudit = process.argv.includes('--audit');
  const isRollback = process.argv.includes('--rollback');

  registerMongoShutdownHooks();
  const { db } = await connectMongo();

  try {
    if (isAudit) {
      const report = await auditEventDatabaseState(db);
      console.log(JSON.stringify(report, null, 2));
      return;
    }

    if (isRollback) {
      const rollback = await rollbackDay7EventMigration(db);
      console.log(JSON.stringify(rollback, null, 2));
      return;
    }

    const migration = await applyDay7EventMigration(db);
    console.log(JSON.stringify(migration, null, 2));
  } finally {
    await closeMongoClient();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
