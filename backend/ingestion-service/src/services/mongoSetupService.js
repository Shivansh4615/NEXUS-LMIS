import {
  COLLECTION_INDEXES,
  DEPRECATED_COLLECTION_INDEXES
} from '../constants/collections.js';
import { COLLECTION_VALIDATORS } from '../constants/collectionValidators.js';
import { logger } from '../config/logger.js';

function sanitizeIndexKey(keySpec) {
  return Object.entries(keySpec || {});
}

function sameKeyPattern(existingKey, desiredKey) {
  const existingEntries = sanitizeIndexKey(existingKey);
  const desiredEntries = sanitizeIndexKey(desiredKey);
  if (existingEntries.length !== desiredEntries.length) return false;
  return existingEntries.every(
    ([field, dir], idx) => desiredEntries[idx][0] === field && desiredEntries[idx][1] === dir
  );
}

/**
 * Ensures all canonical MongoDB collections, $jsonSchema validators, and optimized indexes
 * exist idempotently across all 14 NEXUS LMIS collections.
 *
 * @param {import('mongodb').Db} db
 * @param {{
 *   applyValidators?: boolean,
 *   dropDeprecatedIndexes?: boolean,
 *   validationLevel?: 'strict' | 'moderate',
 *   validationAction?: 'error' | 'warn'
 * }} [options]
 */
export async function ensureMongoCollectionsAndIndexes(
  db,
  {
    applyValidators = true,
    dropDeprecatedIndexes = true,
    validationLevel = 'strict',
    validationAction = 'error'
  } = {}
) {
  if (!db || typeof db.collection !== 'function' || typeof db.listCollections !== 'function') {
    throw new TypeError('ensureMongoCollectionsAndIndexes requires a valid MongoDB Db instance');
  }

  const existingCollections = new Set(
    (await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name)
  );

  const supportsDbCommand = typeof db.command === 'function';
  const summary = [];

  for (const [collectionName, indexes] of Object.entries(COLLECTION_INDEXES)) {
    const validator = applyValidators ? COLLECTION_VALIDATORS[collectionName] : null;
    let validatorApplied = false;

    if (!existingCollections.has(collectionName)) {
      const createOptions = validator
        ? { validator, validationLevel, validationAction }
        : undefined;
      await db.createCollection(collectionName, createOptions);
      validatorApplied = Boolean(validator);
    } else if (validator && supportsDbCommand) {
      await db.command({
        collMod: collectionName,
        validator,
        validationLevel,
        validationAction
      });
      validatorApplied = true;
    }

    const collection = db.collection(collectionName);
    const droppedIndexes = [];
    const existingIndexes =
      typeof collection.indexes === 'function' ? await collection.indexes() : [];

    if (dropDeprecatedIndexes && typeof collection.dropIndex === 'function') {
      const deprecatedNames = new Set(DEPRECATED_COLLECTION_INDEXES[collectionName] || []);
      for (const existing of existingIndexes) {
        if (deprecatedNames.has(existing.name)) {
          await collection.dropIndex(existing.name);
          droppedIndexes.push(existing.name);
        }
      }
    }

    const activeIndexes = droppedIndexes.length > 0 && typeof collection.indexes === 'function'
      ? await collection.indexes()
      : existingIndexes;

    const createdIndexes = [];

    for (const indexSpec of indexes) {
      const options = { name: indexSpec.name };
      if (indexSpec.unique) options.unique = true;
      if (indexSpec.sparse) options.sparse = true;
      if (indexSpec.partialFilterExpression) {
        options.partialFilterExpression = indexSpec.partialFilterExpression;
      }

      const conflictingByName = activeIndexes.find((idx) => idx.name === indexSpec.name);
      if (
        conflictingByName &&
        typeof collection.dropIndex === 'function' &&
        (!sameKeyPattern(conflictingByName.key, indexSpec.key) ||
          Boolean(conflictingByName.unique) !== Boolean(indexSpec.unique) ||
          JSON.stringify(conflictingByName.partialFilterExpression || null) !==
            JSON.stringify(indexSpec.partialFilterExpression || null))
      ) {
        await collection.dropIndex(indexSpec.name);
        droppedIndexes.push(indexSpec.name);
      }

      await collection.createIndex(indexSpec.key, options);
      createdIndexes.push(indexSpec.name);
    }

    summary.push({
      collection: collectionName,
      validatorApplied,
      droppedIndexes,
      indexesEnsured: createdIndexes
    });
  }

  logger.info('Ensured MongoDB collections, validators, and indexes', {
    collectionCount: summary.length,
    validatorsApplied: summary.filter((item) => item.validatorApplied).length
  });

  return summary;
}
