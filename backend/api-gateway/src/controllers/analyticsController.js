import crypto from 'node:crypto';

function resolveCorrelationId(req) {
  const header = req.headers['x-correlation-id'];
  return typeof header === 'string' && header.trim() ? header.trim().slice(0, 128) : crypto.randomUUID();
}

export function createAnalyticsController(intelligenceProxy) {
  const forward = (pathResolver) => async (req, res, next) => {
    const cid = resolveCorrelationId(req);
    try {
      const targetPath = pathResolver(req);
      const { body, queryDurationMs } = await intelligenceProxy.get(targetPath, {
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
    getOverview: forward(() => '/internal/overview'),
    getGeography: forward(() => '/internal/geography'),
    getStateDistricts: forward((req) => `/internal/geography/${encodeURIComponent(req.params.stateId)}/districts`),
    getDistrictDetail: forward((req) => `/internal/districts/${encodeURIComponent(req.params.districtId)}`),
    getSectors: forward(() => '/internal/sectors'),
    getSectorDetail: forward((req) => `/internal/sectors/${encodeURIComponent(req.params.sectorId)}`),
    getTrades: forward(() => '/internal/trades'),
    getTradeDetail: forward((req) => `/internal/trades/${encodeURIComponent(req.params.tradeId)}`)
  };
}
