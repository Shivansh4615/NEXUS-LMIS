import { env } from '../config/env.js';
import { probeGatewayKafkaHealth } from '../config/kafka.js';
import { pingRedis } from '../config/redis.js';

async function probeIntelligenceEndpoint(path) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), env.intelligenceRequestTimeoutMs);

  try {
    const response = await fetch(`${env.intelligenceServiceUrl}${path}`, {
      signal: controller.signal
    });
    const body = await response.json().catch(() => null);

    if (response.ok) {
      return { status: 'up', httpStatus: response.status, details: body };
    }

    return {
      status: response.status === 503 ? 'not_ready' : 'degraded',
      httpStatus: response.status,
      details: body
    };
  } catch (error) {
    return {
      status: 'unreachable',
      reason: error.name === 'AbortError' ? 'timeout' : 'connection_refused'
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Process liveness status (always reflects whether API Gateway itself is running).
 */
export async function getGatewayHealth({
  deep = false,
  kafkaProbe = () => probeGatewayKafkaHealth(),
  redisProbe = () => pingRedis()
} = {}) {
  const baseHealth = {
    status: 'ok',
    check: 'liveness',
    service: 'nexus-api-gateway',
    version: '0.1.0',
    environment: env.nodeEnv,
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString()
  };

  if (!deep) {
    return baseHealth;
  }

  const [intelligenceLiveness, kafkaHealth, redisHealth] = await Promise.all([
    probeIntelligenceEndpoint('/internal/health'),
    kafkaProbe(),
    redisProbe()
  ]);

  return {
    ...baseHealth,
    dependencies: {
      intelligenceService: intelligenceLiveness,
      kafka: kafkaHealth,
      redis: redisHealth
    }
  };
}

/**
 * Dependency readiness check (returns ready=false -> HTTP 503 when mandatory downstream fails).
 */
export async function getGatewayReadiness({
  intelligenceProbe = () => probeIntelligenceEndpoint('/internal/ready')
} = {}) {
  const intelligenceStatus = await intelligenceProbe();
  const isReady = intelligenceStatus.status === 'up';

  return {
    ready: isReady,
    payload: {
      status: isReady ? 'ready' : 'not_ready',
      check: 'readiness',
      service: 'nexus-api-gateway',
      version: '0.1.0',
      environment: env.nodeEnv,
      timestamp: new Date().toISOString(),
      dependencies: {
        intelligenceService: intelligenceStatus
      }
    }
  };
}
