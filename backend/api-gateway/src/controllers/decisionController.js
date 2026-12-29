import crypto from 'node:crypto';

function resolveCorrelationId(req) {
  const header = req.headers['x-correlation-id'];
  return typeof header === 'string' && header.trim()
    ? header.trim().slice(0, 128)
    : crypto.randomUUID();
}

export function createDecisionController(intelligenceProxy) {
  const forward = (internalPath) => async (req, res, next) => {
    const cid = resolveCorrelationId(req);
    try {
      const { body, queryDurationMs } = await intelligenceProxy.get(internalPath, {
        query: req.query,
        correlationId: cid
      });
      res.set('x-correlation-id', cid);
      if (queryDurationMs) {
        res.set('X-Query-Duration-Ms', String(queryDurationMs));
      }
      return res.status(200).json(body);
    } catch (err) {
      res.set('x-correlation-id', cid);
      return next(err);
    }
  };

  return {
    getModels: forward('/internal/forecasts/models'),
    getDemandForecasts: forward('/internal/forecasts/demand'),
    getGaps: forward('/internal/analytics/gaps'),
    getShortages: forward('/internal/analytics/shortages'),
    getOversupply: forward('/internal/analytics/oversupply'),
    getAlerts: forward('/internal/alerts'),
    getRecommendations: forward('/internal/recommendations'),
    getDataSources: forward('/internal/data-sources')
  };
}
