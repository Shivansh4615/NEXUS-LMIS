import { env } from '../config/env.js';
import { closeMongoClient, connectMongo } from '../config/mongo.js';
import { applyDay7EventMigration } from '../db/eventMigration.js';
import { replayDlqEvent } from '../kafka/dlqService.js';
import { createKafkaClient } from '../kafka/kafkaClient.js';
import { KafkaProducerService } from '../kafka/producerService.js';
import { KAFKA_TOPICS } from '../kafka/topics.js';
import { MongoEventProcessingRepository } from '../repositories/eventProcessingRepository.js';

function getArgValue(flag) {
  const index = process.argv.indexOf(flag);
  if (index === -1 || index + 1 >= process.argv.length) return null;
  return process.argv[index + 1];
}

/**
 * Operator DLQ inspection & replay CLI:
 * - `node src/scripts/replayDlq.js --list`
 * - `node src/scripts/replayDlq.js --event-id <originalEventId>`
 */
async function main() {
  const listOnly = process.argv.includes('--list');
  const targetEventId = getArgValue('--event-id');

  const { db } = await connectMongo();
  await applyDay7EventMigration(db);
  const eventRepository = new MongoEventProcessingRepository(db);

  if (listOnly) {
    const dlqRecords = await eventRepository.listDlqEvents({ limit: 50 });
    console.log(JSON.stringify({ count: dlqRecords.length, events: dlqRecords }, null, 2));
    await closeMongoClient();
    return;
  }

  if (!targetEventId) {
    throw new Error('Specify --list or --event-id <originalEventId>');
  }

  const kafkaClient = createKafkaClient({ kafkaConfig: env.kafka });
  const tempConsumer = kafkaClient.consumer({ groupId: `dlq-replay-${Date.now()}` });
  const producerService = new KafkaProducerService({ kafkaClient });

  try {
    await tempConsumer.connect();
    await tempConsumer.subscribe({ topic: KAFKA_TOPICS.DLQ, fromBeginning: true });

    let matchedEnvelope = null;
    await new Promise((resolve) => {
      const timer = setTimeout(async () => {
        await tempConsumer.stop().catch(() => {});
        resolve();
      }, 4000);

      tempConsumer.run({
        autoCommit: false,
        eachMessage: async ({ message }) => {
          try {
            const payload = JSON.parse(message.value.toString('utf8'));
            if (payload.originalEventId === targetEventId || payload.eventId === targetEventId) {
              matchedEnvelope = payload;
              clearTimeout(timer);
              await tempConsumer.stop().catch(() => {});
              resolve();
            }
          } catch {
            // Skip malformed diagnostic line
          }
        }
      });
    });

    if (!matchedEnvelope) {
      throw new Error(`No DLQ message found for originalEventId=${targetEventId}`);
    }

    const replayResult = await replayDlqEvent({
      dlqEnvelope: matchedEnvelope,
      eventRepository,
      producerService
    });

    console.log(JSON.stringify({ status: 'replayed', replayResult }, null, 2));
  } finally {
    await tempConsumer.disconnect().catch(() => {});
    await producerService.disconnect();
    await closeMongoClient();
  }
}

main().catch(async (err) => {
  console.error(err.message);
  await closeMongoClient().catch(() => {});
  process.exit(1);
});
