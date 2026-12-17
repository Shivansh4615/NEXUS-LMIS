import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_DATA_ROOT = path.resolve(__dirname, '../../../../data');

export const APPROVED_PILOT_REFERENCES = Object.freeze({
  'pilot:job_demand': 'sample/job_demand_pilot.csv',
  'pilot:training_capacity': 'sample/training_capacity_pilot.csv',
  'pilot:candidate_supply': 'sample/candidate_supply_pilot.csv',
  'pilot:historical_demand': 'sample/historical_demand_pilot.csv'
});

const APPROVED_SUBDIRECTORIES = new Set(['sample', 'raw', 'processed']);

export class UnsafeFileReferenceError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'UnsafeFileReferenceError';
    this.code = code;
  }
}

/**
 * Resolves an approved symbolic fileReference or relative path strictly within allowed
 * workspace `data/{sample,raw,processed}` subdirectories, blocking path traversal and arbitrary filesystem access.
 */
export async function resolveApprovedFileReference(
  fileReference,
  { dataRoot = DEFAULT_DATA_ROOT, checkExists = true } = {}
) {
  if (typeof fileReference !== 'string' || fileReference.trim().length === 0) {
    throw new UnsafeFileReferenceError('UNSAFE_FILE_REFERENCE', 'fileReference must be a non-empty string');
  }

  const trimmed = fileReference.trim();
  const mappedRelative = APPROVED_PILOT_REFERENCES[trimmed] || trimmed;

  if (
    mappedRelative.includes('\0') ||
    mappedRelative.includes('\\') ||
    mappedRelative.includes('..') ||
    path.isAbsolute(mappedRelative) ||
    /^[A-Za-z]:/.test(mappedRelative)
  ) {
    throw new UnsafeFileReferenceError(
      'UNSAFE_FILE_REFERENCE',
      'fileReference failed path-traversal security validation'
    );
  }

  const normalizedPosix = path.posix.normalize(mappedRelative);
  const topSegment = normalizedPosix.split('/')[0];
  if (!APPROVED_SUBDIRECTORIES.has(topSegment) || !normalizedPosix.endsWith('.csv')) {
    throw new UnsafeFileReferenceError(
      'UNAPPROVED_FILE_REFERENCE',
      'fileReference must point to a .csv dataset inside approved data/sample, data/raw, or data/processed directories'
    );
  }

  const canonicalDataRoot = path.resolve(dataRoot);
  const allowedBaseDir = path.resolve(canonicalDataRoot, topSegment);
  const candidatePath = path.resolve(canonicalDataRoot, normalizedPosix);

  if (!candidatePath.startsWith(allowedBaseDir + path.sep)) {
    throw new UnsafeFileReferenceError(
      'UNSAFE_FILE_REFERENCE',
      'Resolved path escaped approved data directory'
    );
  }

  if (checkExists) {
    let realRoot;
    let realTarget;
    try {
      realRoot = await fs.realpath(allowedBaseDir);
      realTarget = await fs.realpath(candidatePath);
    } catch {
      throw new UnsafeFileReferenceError(
        'DATASET_FILE_NOT_FOUND',
        `Referenced dataset file does not exist: ${normalizedPosix}`
      );
    }

    if (!realTarget.startsWith(realRoot + path.sep)) {
      throw new UnsafeFileReferenceError(
        'UNSAFE_FILE_REFERENCE',
        'Resolved realpath escaped approved data directory via symlink'
      );
    }

    const stat = await fs.stat(realTarget);
    if (!stat.isFile()) {
      throw new UnsafeFileReferenceError('UNAPPROVED_FILE_REFERENCE', 'Referenced path is not a regular file');
    }
  }

  return {
    fileReference: trimmed,
    relativePath: normalizedPosix,
    fileName: path.basename(candidatePath),
    absolutePath: candidatePath
  };
}
