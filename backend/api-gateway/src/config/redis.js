import { createClient } from 'redis';
import { env } from './env.js';
import { logger } from './logger.js';

let sharedClient = null;
let sharedUrl = null;
let connectPromise = null;

/**
 * Redacts embedded credentials from Redis URLs before emitting any log/error message.
 */
export function sanitizeRedisUrl(url) {
  return String(url || '').replace(/\/\/([^@/]+)@/, '//***:***@');
}

export function buildRedisReconnectStrategy(retries) {
  if (retries > 10) {
    return new Error('Redis max reconnection attempts exceeded');
  }
  return Math.min(3000, 100 * 2 ** Math.min(retries, 5));
}

/**
 * Lazily returns a singleton Redis client configured with timeouts and bounded backoff reconnection.
 */
export function getSharedRedisClient({
  url = env.redis.url,
  connectTimeoutMs = env.redis.connectTimeoutMs,
  clientFactory = createClient
} = {}) {
  if (!url) {
    return null;
  }

  if (sharedClient && sharedUrl === url) {
    return sharedClient;
  }

  sharedUrl = url;
  const client = clientFactory({
    url,
    socket: {
      connectTimeout: connectTimeoutMs,
      reconnectStrategy: buildRedisReconnectStrategy
    }
  });

  client.on('error', (err) => {
    logger.warn('Redis client error', {
      target: sanitizeRedisUrl(url),
      reason: err?.message || 'unknown_error'
    });
  });

  client.on('reconnecting', () => {
    logger.info('Redis client reconnecting', {
      target: sanitizeRedisUrl(url)
    });
  });

  client.on('ready', () => {
    logger.info('Redis client ready', {
      target: sanitizeRedisUrl(url)
    });
  });

  sharedClient = client;
  return sharedClient;
}

/**
 * Connects the singleton Redis client once (deduplicating concurrent connect calls).
 */
export async function connectRedis(options = {}) {
  const client = getSharedRedisClient(options);
  if (!client) {
    return null;
  }

  if (client.isReady || client.isOpen) {
    return client;
  }

  if (!connectPromise) {
    connectPromise = client
      .connect()
      .then(() => client)
      .catch((error) => {
        connectPromise = null;
        logger.warn('Redis connection failed', {
          target: sanitizeRedisUrl(sharedUrl),
          reason: error?.message || 'connection_failed'
        });
        throw error;
      });
  }

  return connectPromise;
}

/**
 * Probes Redis health with bounded timeout without throwing or leaking credentials.
 */
export async function pingRedis({ clientProvider = connectRedis, timeoutMs = 1500 } = {}) {
  const start = performance.now();
  let timer = null;
  try {
    const check = (async () => {
      const client = await clientProvider();
      if (!client) {
        return { status: 'unconfigured' };
      }
      const pong = await client.ping();
      const latencyMs = Number((performance.now() - start).toFixed(2));
      return {
        status: pong === 'PONG' ? 'up' : 'degraded',
        response: pong,
        latencyMs
      };
    })();

    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('Redis ping timed out')), timeoutMs);
    });

    return await Promise.race([check, timeout]);
  } catch (error) {
    return {
      status: 'unreachable',
      reason: error?.message || 'ping_failed'
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function closeRedisClient() {
  connectPromise = null;
  sharedUrl = null;
  if (sharedClient) {
    const closing = sharedClient;
    sharedClient = null;
    try {
      if (closing.isOpen) {
        await closing.quit();
      }
    } catch {
      closing.disconnect?.();
    }
    logger.info('Redis client disconnected cleanly');
  }
}
