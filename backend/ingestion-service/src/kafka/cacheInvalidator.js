import { createClient } from 'redis';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';

const VERSION_KEY_PREFIX = 'nexus:ver';

const DATASET_SCOPES = Object.freeze({
  job_demand: ['overview', 'geography', 'district', 'sector', 'trade', 'data_sources', 'forecast', 'gaps', 'alerts', 'recommendations'],
  training_capacity: ['overview', 'geography', 'district', 'sector', 'trade', 'data_sources', 'forecast', 'gaps', 'alerts', 'recommendations'],
  candidate_supply: ['overview', 'geography', 'district', 'sector', 'trade', 'data_sources', 'forecast', 'gaps', 'alerts', 'recommendations'],
  historical_demand: ['overview', 'geography', 'district', 'sector', 'trade', 'data_sources', 'forecast', 'gaps', 'alerts', 'recommendations'],
  districts: ['taxonomy', 'data_sources', 'geography', 'district', 'overview', 'gaps', 'alerts', 'recommendations'],
  sectors: ['taxonomy', 'data_sources', 'sector', 'overview', 'gaps', 'alerts', 'recommendations'],
  trades: ['taxonomy', 'data_sources', 'trade', 'overview', 'gaps', 'alerts', 'recommendations']
});

function sanitizeRedisUrl(url) {
  return String(url || '').replace(/\/\/([^@/]+)@/, '//***:***@');
}

/**
 * Invalidates API Gateway Redis analytics caches via atomic namespace version INCR
 * strictly after successful MongoDB persistence (never uses broad KEYS * scans).
 */
export class IngestionCacheInvalidator {
  constructor({
    redisUrl = env.redisUrl,
    clientFactory = createClient,
    log = logger
  } = {}) {
    this.redisUrl = redisUrl;
    this.clientFactory = clientFactory;
    this.log = log;
    this.client = null;
    this.connectPromise = null;
  }

  async _ensureConnected() {
    if (!this.redisUrl) return null;
    if (this.client?.isOpen) return this.client;

    if (!this.connectPromise) {
      const instance = this.clientFactory({
        url: this.redisUrl,
        socket: {
          connectTimeout: 2000,
          reconnectStrategy: (retries) => (retries > 3 ? new Error('Redis unavailable') : 250)
        }
      });
      instance.on('error', (err) => {
        this.log.warn('Ingestion Redis invalidator error', {
          target: sanitizeRedisUrl(this.redisUrl),
          reason: err?.message || 'redis_error'
        });
      });

      this.client = instance;
      this.connectPromise = instance.connect().then(() => instance).catch((err) => {
        this.connectPromise = null;
        this.client = null;
        throw err;
      });
    }

    return this.connectPromise;
  }

  async invalidateForDataset(datasetType, meta = {}) {
    const scopes = DATASET_SCOPES[datasetType] || Object.keys(DATASET_SCOPES);
    if (!this.redisUrl) {
      return { invalidated: false, reason: 'redis_unconfigured', scopes: [] };
    }

    try {
      const client = await this._ensureConnected();
      const versions = {};
      for (const scope of scopes) {
        versions[scope] = await client.incr(`${VERSION_KEY_PREFIX}:${scope}`);
      }
      this.log.info('Invalidated Redis analytics cache namespaces after ingestion', {
        event: 'CACHE_INVALIDATION',
        datasetType,
        ingestionId: meta.ingestionId || null,
        scopes,
        versions
      });
      return { invalidated: true, scopes, versions };
    } catch (error) {
      this.log.warn('Post-ingestion Redis cache invalidation skipped (Redis unreachable)', {
        event: 'CACHE_ERROR',
        datasetType,
        ingestionId: meta.ingestionId || null,
        reason: error?.message || 'redis_unreachable'
      });
      return { invalidated: false, reason: error?.message || 'redis_unreachable', scopes: [] };
    }
  }

  async close() {
    this.connectPromise = null;
    if (this.client) {
      const closing = this.client;
      this.client = null;
      try {
        if (closing.isOpen) await closing.quit();
      } catch {
        closing.disconnect?.();
      }
    }
  }
}
