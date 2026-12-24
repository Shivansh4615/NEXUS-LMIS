function correlationIdFrom(req) {
  return typeof req.headers['x-correlation-id'] === 'string'
    ? req.headers['x-correlation-id']
    : null;
}

function sendAnalyticsResult(res, result) {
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

export function createAnalyticsController(analyticsService) {
  return {
    getOverview: async (req, res, next) => {
      try {
        const result = await analyticsService.getOverview(req.query, correlationIdFrom(req));
        sendAnalyticsResult(res, result);
      } catch (err) {
        next(err);
      }
    },
    getGeography: async (req, res, next) => {
      try {
        const result = await analyticsService.getGeographySummary(req.query, correlationIdFrom(req));
        sendAnalyticsResult(res, result);
      } catch (err) {
        next(err);
      }
    },
    getStateDistricts: async (req, res, next) => {
      try {
        const result = await analyticsService.getStateDistricts(
          req.params.stateId,
          req.query,
          correlationIdFrom(req)
        );
        sendAnalyticsResult(res, result);
      } catch (err) {
        next(err);
      }
    },
    getDistrictDetail: async (req, res, next) => {
      try {
        const result = await analyticsService.getDistrictDetail(
          req.params.districtId,
          req.query,
          correlationIdFrom(req)
        );
        sendAnalyticsResult(res, result);
      } catch (err) {
        next(err);
      }
    },
    getSectors: async (req, res, next) => {
      try {
        const result = await analyticsService.getSectorsSummary(req.query, correlationIdFrom(req));
        sendAnalyticsResult(res, result);
      } catch (err) {
        next(err);
      }
    },
    getSectorDetail: async (req, res, next) => {
      try {
        const result = await analyticsService.getSectorDetail(
          req.params.sectorId,
          req.query,
          correlationIdFrom(req)
        );
        sendAnalyticsResult(res, result);
      } catch (err) {
        next(err);
      }
    },
    getTrades: async (req, res, next) => {
      try {
        const result = await analyticsService.getTradesSummary(req.query, correlationIdFrom(req));
        sendAnalyticsResult(res, result);
      } catch (err) {
        next(err);
      }
    },
    getTradeDetail: async (req, res, next) => {
      try {
        const result = await analyticsService.getTradeDetail(
          req.params.tradeId,
          req.query,
          correlationIdFrom(req)
        );
        sendAnalyticsResult(res, result);
      } catch (err) {
        next(err);
      }
    }
  };
}
