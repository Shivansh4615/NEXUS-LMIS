import { COLLECTION_INDEXES } from '../constants/collections.js';
import { logger } from '../config/logger.js';

/**
 * Ensures all canonical MongoDB collections and indexes exist idempotently.
 * @param {import('mongodb').Db} db
 */
export async function ensureMongoCollectionsAndIndexes(db) {
  const existingCollections = new Set(
    (await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name)
  );

  const summary = [];

  for (const [collectionName, indexes] of Object.entries(COLLECTION_INDEXES)) {
    if (!existingCollections.has(collectionName)) {
      await db.createCollection(collectionName);
    }

    const collection = db.collection(collectionName);
    const createdIndexes = [];

    for (const indexSpec of indexes) {
      const options = { name: indexSpec.name };
      if (indexSpec.unique) options.unique = true;
      if (indexSpec.sparse) options.sparse = true;

      await collection.createIndex(indexSpec.key, options);
      createdIndexes.push(indexSpec.name);
    }

    summary.push({
      collection: collectionName,
      indexesEnsured: createdIndexes
    });
  }

  logger.info('Ensured MongoDB collections and indexes', {
    collectionCount: summary.length
  });

  return summary;
}
