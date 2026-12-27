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

export function createDecisionController(decisionService) {
  return {
    getModels: async (req, res, next) => {
      try {
        sendDecisionResult(res, await decisionService.getModelCatalog(correlationIdFrom(req)));
      } catch (err) {
        next(err);
      }
    },
    getDemandForecasts: async (req, res, next) => {
      try {
        sendDecisionResult(
          res,
          await decisionService.getDemandForecasts(req.query, correlationIdFrom(req))
        );
      } catch (err) {
        next(err);
      }
    },
    getGaps: async (req, res, next) => {
      try {
        sendDecisionResult(res, await decisionService.getGaps(req.query, correlationIdFrom(req)));
      } catch (err) {
        next(err);
      }
    },
    getShortages: async (req, res, next) => {
      try {
        sendDecisionResult(
          res,
          await decisionService.getShortages(req.query, correlationIdFrom(req))
        );
      } catch (err) {
        next(err);
      }
    },
    getOversupply: async (req, res, next) => {
      try {
        sendDecisionResult(
          res,
          await decisionService.getOversupply(req.query, correlationIdFrom(req))
        );
      } catch (err) {
        next(err);
      }
    },
    getAlerts: async (req, res, next) => {
      try {
        sendDecisionResult(res, await decisionService.getAlerts(req.query, correlationIdFrom(req)));
      } catch (err) {
        next(err);
      }
    },
    getRecommendations: async (req, res, next) => {
      try {
        sendDecisionResult(
          res,
          await decisionService.getRecommendations(req.query, correlationIdFrom(req))
        );
      } catch (err) {
        next(err);
      }
    },
    getDataSources: async (req, res, next) => {
      try {
        sendDecisionResult(res, await decisionService.getDataSources(correlationIdFrom(req)));
      } catch (err) {
        next(err);
      }
    }
  };
}
