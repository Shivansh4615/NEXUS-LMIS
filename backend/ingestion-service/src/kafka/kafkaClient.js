import { Kafka, logLevel } from 'kafkajs';
import { env } from '../config/env.js';

export class KafkaInfrastructureError extends Error {
  constructor(operation, message, cause) {
    super(`Kafka ${operation} failed: ${message}`);
    this.name = 'KafkaInfrastructureError';
    this.code = 'KAFKA_INFRASTRUCTURE_ERROR';
    this.operation = operation;
    if (cause) this.cause = cause;
  }
}

export function buildKafkaClientConfig(kafkaEnv = env.kafka) {
  const config = {
    clientId: kafkaEnv.clientId,
    brokers: kafkaEnv.brokers,
    connectionTimeout: kafkaEnv.requestTimeoutMs,
    requestTimeout: kafkaEnv.requestTimeoutMs,
    retry: {
      initialRetryTime: kafkaEnv.retryBaseDelayMs,
      maxRetryTime: kafkaEnv.retryMaxDelayMs,
      retries: Math.min(5, Math.max(1, kafkaEnv.maxRetries))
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

export function createKafkaClient({ KafkaClass = Kafka, kafkaConfig = env.kafka } = {}) {
  return new KafkaClass(buildKafkaClientConfig(kafkaConfig));
}

/**
 * Probes Kafka broker connectivity without exposing credentials or mutating topics.
 */
export async function probeKafkaHealth(kafkaClient, { timeoutMs = 3000 } = {}) {
  if (!kafkaClient || typeof kafkaClient.admin !== 'function') {
    return { status: 'unreachable', reason: 'invalid_client' };
  }

  const admin = kafkaClient.admin();
  let timer = null;
  try {
    const check = (async () => {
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

    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('Kafka health probe timed out')), timeoutMs);
    });

    return await Promise.race([check, timeout]);
  } catch (error) {
    return {
      status: 'unreachable',
      reason: error?.message || 'connection_failed'
    };
  } finally {
    if (timer) clearTimeout(timer);
    await admin.disconnect().catch(() => {});
  }
}
