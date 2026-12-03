import { pingMongo } from '../config/mongo.js';

/**
 * Process liveness payload (does not check external dependencies).
 */
export function getLivenessStatus() {
  return {
    status: 'ok',
    check: 'liveness',
    service: 'nexus-intelligence-service',
    version: '0.1.0',
    runtime: 'nodejs',
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString()
  };
}

/**
 * Dependency readiness probe (requires MongoDB to be reachable and healthy).
 * @param {{ mongoProbe?: () => Promise<'up' | 'degraded' | 'unreachable'> }} [options]
 */
export async function getReadinessStatus({ mongoProbe = pingMongo } = {}) {
  const mongoStatus = await mongoProbe();
  const isReady = mongoStatus === 'up';

  return {
    ready: isReady,
    payload: {
      status: isReady ? 'ready' : 'not_ready',
      check: 'readiness',
      service: 'nexus-intelligence-service',
      version: '0.1.0',
      runtime: 'nodejs',
      timestamp: new Date().toISOString(),
      dependencies: {
        mongodb: mongoStatus
      }
    }
  };
}
