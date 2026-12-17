export class IngestionMetricsTracker {
  constructor() {
    this.reset();
  }

  reset() {
    this.eventsPublished = 0;
    this.publishFailures = 0;
    this.eventsConsumed = 0;
    this.successfulIngestions = 0;
    this.failedIngestions = 0;
    this.duplicateEventsSkipped = 0;
    this.retryCount = 0;
    this.dlqCount = 0;
    this.totalProcessingDurationMs = 0;
    this.lastProcessingDurationMs = 0;
    this.lastBrokerHealth = null;
  }

  recordPublishSuccess() {
    this.eventsPublished += 1;
  }

  recordPublishFailure() {
    this.publishFailures += 1;
  }

  recordConsumed() {
    this.eventsConsumed += 1;
  }

  recordRetry() {
    this.retryCount += 1;
  }

  recordSuccess(durationMs) {
    this.successfulIngestions += 1;
    const dur = Math.max(0, Number(durationMs) || 0);
    this.lastProcessingDurationMs = dur;
    this.totalProcessingDurationMs += dur;
  }

  recordFailure() {
    this.failedIngestions += 1;
  }

  recordDuplicateSkipped() {
    this.duplicateEventsSkipped += 1;
  }

  recordDlq() {
    this.dlqCount += 1;
  }

  setBrokerHealth(health) {
    this.lastBrokerHealth = health;
  }

  snapshot() {
    return {
      eventsPublished: this.eventsPublished,
      publishFailures: this.publishFailures,
      eventsConsumed: this.eventsConsumed,
      successfulIngestions: this.successfulIngestions,
      failedIngestions: this.failedIngestions,
      duplicateEventsSkipped: this.duplicateEventsSkipped,
      retryCount: this.retryCount,
      dlqCount: this.dlqCount,
      lastProcessingDurationMs: this.lastProcessingDurationMs,
      averageProcessingDurationMs:
        this.successfulIngestions > 0
          ? Math.round((this.totalProcessingDurationMs / this.successfulIngestions) * 100) / 100
          : 0,
      lastBrokerHealth: this.lastBrokerHealth
    };
  }
}
