import { env } from '../config/env.js';

async function probeIntelligenceService() {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 2000);

  try {
    const response = await fetch(`${env.intelligenceServiceUrl}/internal/health`, {
      signal: controller.signal
    });
    if (!response.ok) {
      return { status: 'degraded', httpStatus: response.status };
    }
    const body = await response.json();
    return { status: 'up', details: body };
  } catch (error) {
    return {
      status: 'unreachable',
      reason: error.name === 'AbortError' ? 'timeout' : 'connection_refused'
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function getGatewayHealth({ deep = false } = {}) {
  const baseHealth = {
    status: 'ok',
    service: 'nexus-api-gateway',
    version: '0.1.0',
    environment: env.nodeEnv,
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString()
  };

  if (!deep) {
    return baseHealth;
  }

  const intelligenceStatus = await probeIntelligenceService();

  return {
    ...baseHealth,
    dependencies: {
      intelligenceService: intelligenceStatus
    }
  };
}
