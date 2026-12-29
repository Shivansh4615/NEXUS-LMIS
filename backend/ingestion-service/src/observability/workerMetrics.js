import client from 'prom-client';

const SERVICE_NAME = 'ingestion-worker';
const ALLOWED_DATASETS = new Set([
  'job_demand',
  'training_capacity',
  'candidate_supply',
  'historical_demand',
  'districts',
  'sectors',
  'trades'
]);

function safeDataset(dataset) {
  return ALLOWED_DATASETS.has(dataset) ? dataset : 'other';
}

export function createWorkerPromMetrics() {
  const register = new client.Registry();
  register.setDefaultLabels({ service: SERVICE_NAME });
  client.collectDefaultMetrics({ register, prefix: 'nexus_worker_' });

  const workerUp = new client.Gauge({
    name: 'nexus_worker_up',
    help: 'Whether the persistent Kafka ingestion worker is actively running (1=up, 0=stopping)',
    registers: [register]
  });
  workerUp.set(0);

  const eventsProcessedTotal = new client.Counter({
    name: 'nexus_ingestion_events_processed_total',
    help: 'Total Kafka ingestion events processed by bounded outcome',
    labelNames: ['outcome'],
    registers: [register]
  });

  const eventsCompletedTotal = new client.Counter({
    name: 'nexus_ingestion_events_completed_total',
    help: 'Completed ingestion events by dataset type',
    labelNames: ['dataset'],
    registers: [register]
  });

  const eventsFailedTotal = new client.Counter({
    name: 'nexus_ingestion_events_failed_total',
    help: 'Ingestion failures by bounded stage',
    labelNames: ['stage'],
    registers: [register]
  });

  const retriesTotal = new client.Counter({
    name: 'nexus_ingestion_retries_total',
    help: 'Retry attempts for transient ingestion failures',
    registers: [register]
  });

  const dlqEventsTotal = new client.Counter({
    name: 'nexus_ingestion_dlq_events_total',
    help: 'Events routed to the Kafka dead-letter queue',
    registers: [register]
  });

  const cacheInvalidationFailuresTotal = new client.Counter({
    name: 'nexus_ingestion_cache_invalidation_failures_total',
    help: 'Post-ingestion Redis cache invalidation failures',
    registers: [register]
  });

  const pendingCacheInvalidations = new client.Gauge({
    name: 'nexus_ingestion_pending_cache_invalidations',
    help: 'Number of completed events awaiting Redis cache invalidation recovery',
    registers: [register]
  });

  const pendingCompletionPublications = new client.Gauge({
    name: 'nexus_ingestion_pending_completion_publications',
    help: 'Number of completed events awaiting Kafka completion-event publication recovery',
    registers: [register]
  });

  const eventDurationSeconds = new client.Histogram({
    name: 'nexus_ingestion_event_duration_seconds',
    help: 'Duration of ingestion event processing in seconds',
    buckets: [0.01, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10, 30],
    registers: [register]
  });

  return {
    register,
    setWorkerUp: (isUp) => workerUp.set(isUp ? 1 : 0),
    recordProcessed: (outcome) => eventsProcessedTotal.inc({ outcome: String(outcome || 'other') }),
    recordCompleted: (dataset, durationMs = 0) => {
      eventsCompletedTotal.inc({ dataset: safeDataset(dataset) });
      eventsProcessedTotal.inc({ outcome: 'completed' });
      eventDurationSeconds.observe(Math.max(0, Number(durationMs) || 0) / 1000);
    },
    recordFailed: (stage) => eventsFailedTotal.inc({ stage: String(stage || 'processing') }),
    recordRetry: () => retriesTotal.inc(),
    recordDlq: () => dlqEventsTotal.inc(),
    recordCacheInvalidationFailure: () => cacheInvalidationFailuresTotal.inc(),
    setPendingCounts: ({ cacheInvalidations, completionPublications } = {}) => {
      if (Number.isFinite(cacheInvalidations)) {
        pendingCacheInvalidations.set(Math.max(0, cacheInvalidations));
      }
      if (Number.isFinite(completionPublications)) {
        pendingCompletionPublications.set(Math.max(0, completionPublications));
      }
    },
    metricsText: () => register.metrics(),
    contentType: () => register.contentType
  };
}
