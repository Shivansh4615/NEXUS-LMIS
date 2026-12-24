import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { AppError } from '../utils/AppError.js';

/**
 * HTTP proxy client connecting API Gateway to the Node.js Intelligence Service.
 * Forwards correlation IDs, enforces strict timeouts, and never leaks internal service URLs or stacks.
 */
export class IntelligenceProxyService {
  constructor({
    baseUrl = env.intelligenceServiceUrl,
    timeoutMs = env.intelligenceRequestTimeoutMs,
    fetchFn = fetch
  } = {}) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.timeoutMs = timeoutMs;
    this.fetchFn = fetchFn;
  }

  async get(internalPath, { query = {}, correlationId } = {}) {
    const cid = correlationId || crypto.randomUUID();
    const url = new URL(`${this.baseUrl}${internalPath}`);

    for (const [key, value] of Object.entries(query || {})) {
      if (value !== undefined && value !== null && value !== '') {
        url.searchParams.set(key, String(value));
      }
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await this.fetchFn(url.toString(), {
        method: 'GET',
        headers: {
          accept: 'application/json',
          'x-correlation-id': cid
        },
        signal: controller.signal
      });

      const body = await response.json().catch(() => null);

      if (!response.ok) {
        if (response.status === 400) {
          throw new AppError(
            body?.error?.message || 'Invalid analytics query parameter',
            400,
            'INVALID_PARAMETER'
          );
        }
        if (response.status === 404) {
          throw new AppError(
            body?.error?.message || 'Requested analytics resource not found',
            404,
            body?.error?.code || 'NOT_FOUND'
          );
        }
        throw new AppError(
          'Intelligence Service returned an unexpected error',
          502,
          'INTELLIGENCE_SERVICE_ERROR'
        );
      }

      if (!body || typeof body !== 'object') {
        throw new AppError(
          'Intelligence Service returned an invalid response payload',
          502,
          'INTELLIGENCE_BAD_RESPONSE'
        );
      }

      return {
        body,
        correlationId: cid,
        queryDurationMs: response.headers?.get?.('x-query-duration-ms') || null
      };
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }
      if (error?.name === 'AbortError') {
        logger.warn('Intelligence Service request timed out', {
          path: internalPath,
          correlationId: cid,
          timeoutMs: this.timeoutMs
        });
        throw new AppError(
          'Intelligence Service request timed out',
          504,
          'INTELLIGENCE_TIMEOUT'
        );
      }
      logger.warn('Intelligence Service unreachable', {
        path: internalPath,
        correlationId: cid,
        reason: error?.message || 'connection_failed'
      });
      throw new AppError(
        'Intelligence Service is temporarily unavailable',
        503,
        'INTELLIGENCE_UNAVAILABLE'
      );
    } finally {
      clearTimeout(timer);
    }
  }
}
