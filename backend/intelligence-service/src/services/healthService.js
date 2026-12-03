import { pingMongo } from '../config/mongo.js';

export async function getIntelligenceHealth({ checkDb = false, mongoProbe = pingMongo } = {}) {
  const mongoStatus = checkDb ? await mongoProbe() : 'skipped';

  return {
    status: 'ok',
    service: 'nexus-intelligence-service',
    version: '0.1.0',
    runtime: 'nodejs',
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
    dependencies: {
      mongodb: mongoStatus
    }
  };
}
