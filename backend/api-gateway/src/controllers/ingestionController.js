import { probeGatewayKafkaHealth } from '../config/kafka.js';
import { AppError } from '../utils/AppError.js';

export function createIngestionController(
  ingestionProducerService,
  ingestionStatusRepository,
  { probeKafka = () => probeGatewayKafkaHealth() } = {}
) {
  return {
    async requestIngestion(req, res, next) {
      try {
        const result = await ingestionProducerService.publishIngestionRequest(req.body);
        res.status(202).json({
          status: 'accepted',
          data: result
        });
      } catch (err) {
        next(err);
      }
    },

    async getEventStatus(req, res, next) {
      try {
        const record = await ingestionStatusRepository.findEventById(req.params.eventId);
        if (!record) {
          throw new AppError('Ingestion event record not found', 404, 'EVENT_NOT_FOUND');
        }
        res.status(200).json({
          status: 'ok',
          data: record
        });
      } catch (err) {
        next(err);
      }
    },

    async getKafkaHealth(_req, res, next) {
      try {
        const kafka = await probeKafka();
        const isUp = kafka.status === 'up';
        res.status(isUp ? 200 : 503).json({
          status: isUp ? 'ok' : 'degraded',
          service: 'nexus-api-gateway',
          dependencies: {
            kafka
          },
          timestamp: new Date().toISOString()
        });
      } catch (err) {
        next(err);
      }
    }
  };
}
