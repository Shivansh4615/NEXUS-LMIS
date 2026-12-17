import { Kafka, logLevel } from 'kafkajs';
import { env } from './env.js';

export const INGESTION_KAFKA_TOPICS = Object.freeze({
  REQUESTED: 'nexus.ingestion.requested',
  PROCESSING: 'nexus.ingestion.processing',
  COMPLETED: 'nexus.ingestion.completed',
  FAILED: 'nexus.ingestion.failed',
  DLQ: 'nexus.ingestion.dlq'
});

let sharedKafkaClient = null;
let sharedBrokersKey = null;

export function buildGatewayKafkaConfig(kafkaEnv = env.kafka) {
  const config = {
    clientId: kafkaEnv.clientId,
    brokers: kafkaEnv.brokers,
    connectionTimeout: kafkaEnv.requestTimeoutMs || 5000,
    requestTimeout: kafkaEnv.requestTimeoutMs || 5000,
    retry: {
      initialRetryTime: 250,
      maxRetryTime: 5000,
      retries: 3
    },
    logLevel: logLevel.NOTHING
  };

  if (kafkaEnv.ssl) {
    config.ssl = true;
  }

  if (kafkaEnv.saslMechanism && kafkaEnv.saslUsername && kafkaEnv.saslPassword) {
    config.sasl = {
      mechanism: kafkaEnv.saslMechanism,
      username: kafkaEnv.saslUsername,
      password: kafkaEnv.saslPassword
    };
  }

  return config;
}

export function getSharedKafkaClient({ KafkaClass = Kafka, kafkaConfig = env.kafka } = {}) {
  const brokersKey = JSON.stringify({
    clientId: kafkaConfig.clientId,
    brokers: kafkaConfig.brokers
  });
  if (sharedKafkaClient && sharedBrokersKey === brokersKey) {
    return sharedKafkaClient;
  }
  sharedBrokersKey = brokersKey;
  sharedKafkaClient = new KafkaClass(buildGatewayKafkaConfig(kafkaConfig));
  return sharedKafkaClient;
}

export async function probeGatewayKafkaHealth(
  kafkaClient = getSharedKafkaClient(),
  { timeoutMs = 2000 } = {}
) {
  if (!kafkaClient || typeof kafkaClient.admin !== 'function') {
    return { status: 'unreachable', reason: 'invalid_client' };
  }

  const admin = kafkaClient.admin();
  let timer = null;
  try {
    const probePromise = (async () => {
      await admin.connect();
      const cluster = await admin.describeCluster();
      const topics = await admin.listTopics();
      return {
        status: 'up',
        brokersCount: Array.isArray(cluster?.brokers) ? cluster.brokers.length : 0,
        controllerId: cluster?.controller ?? null,
        topicsCount: Array.isArray(topics) ? topics.length : 0
      };
    })();

    const timeoutPromise = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('Kafka probe timed out')), timeoutMs);
    });

    return await Promise.race([probePromise, timeoutPromise]);
  } catch (err) {
    return {
      status: 'unreachable',
      reason: err?.message || 'connection_failed'
    };
  } finally {
    if (timer) clearTimeout(timer);
    await admin.disconnect().catch(() => {});
  }
}
