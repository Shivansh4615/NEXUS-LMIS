import { intelligenceMetrics } from '../observability/metrics.js';

function correlationIdFrom(req) {
  return typeof req.headers['x-correlation-id'] === 'string'
    ? req.headers['x-correlation-id']
    : null;
}

function sendDecisionResult(res, result) {
  const cid = result.meta?.correlationId;
  if (cid) {
    res.set('x-correlation-id', cid);
  }
  res.set('X-Query-Duration-Ms', String(result.meta?.queryDurationMs ?? 0));
  return res.status(200).json({
    status: 'ok',
    data: result.data,
    meta: result.meta
  });
}

function wrapDecision(endpoint, fn) {
  return async (req, res, next) => {
    const start = performance.now();
    try {
      const result = await fn(req);
      intelligenceMetrics.observeDecision(endpoint, performance.now() - start, true);
      sendDecisionResult(res, result);
    } catch (err) {
      intelligenceMetrics.observeDecision(endpoint, performance.now() - start, false);
      next(err);
    }
  };
}

export function createDecisionController(decisionService) {
  return {
    getModels: wrapDecision('models', (req) => decisionService.getModelCatalog(correlationIdFrom(req))),
    getDemandForecasts: wrapDecision('demand_forecast', (req) =>
      decisionService.getDemandForecasts(req.query, correlationIdFrom(req))
    ),
    getGaps: wrapDecision('gaps', (req) => decisionService.getGaps(req.query, correlationIdFrom(req))),
    getShortages: wrapDecision('shortages', (req) =>
      decisionService.getShortages(req.query, correlationIdFrom(req))
    ),
    getOversupply: wrapDecision('oversupply', (req) =>
      decisionService.getOversupply(req.query, correlationIdFrom(req))
    ),
    getAlerts: wrapDecision('alerts', (req) => decisionService.getAlerts(req.query, correlationIdFrom(req))),
    getRecommendations: wrapDecision('recommendations', (req) =>
      decisionService.getRecommendations(req.query, correlationIdFrom(req))
    ),
    getDataSources: wrapDecision('data_sources', (req) =>
      decisionService.getDataSources(correlationIdFrom(req))
    )
  };
}
