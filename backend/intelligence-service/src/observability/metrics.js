import client from 'prom-client';

const SERVICE_NAME = 'intelligence-service';

const STATUS_CLASS_MAP = {
  1: '1xx',
  2: '2xx',
  3: '3xx',
  4: '4xx',
  5: '5xx'
};

export function normalizeRouteLabel(req) {
  if (req?.route?.path) {
    const base = req.baseUrl || '';
    const routePath = typeof req.route.path === 'string' ? req.route.path : 'pattern';
    const combined = `${base}${routePath === '/' && base ? '' : routePath}` || '/';
    return combined.slice(0, 80);
  }
  return 'unmatched';
}

export function statusCodeToClass(statusCode) {
  const bucket = Math.floor(Number(statusCode) / 100);
  return STATUS_CLASS_MAP[bucket] || 'other';
}

export function createIntelligenceMetrics() {
  const register = new client.Registry();
  register.setDefaultLabels({ service: SERVICE_NAME });
  client.collectDefaultMetrics({ register, prefix: 'nexus_intelligence_' });

  const httpRequestsTotal = new client.Counter({
    name: 'nexus_http_requests_total',
    help: 'Total HTTP requests handled by Intelligence Service',
    labelNames: ['method', 'route', 'status_class'],
    registers: [register]
  });

  const httpRequestDurationSeconds = new client.Histogram({
    name: 'nexus_http_request_duration_seconds',
    help: 'HTTP request duration in seconds',
    labelNames: ['method', 'route', 'status_class'],
    buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
    registers: [register]
  });

  const httpActiveRequests = new client.Gauge({
    name: 'nexus_http_active_requests',
    help: 'Currently active HTTP requests',
    registers: [register]
  });

  const forecastRequestsTotal = new client.Counter({
    name: 'nexus_forecast_requests_total',
    help: 'Total forecasting and decision intelligence computations',
    labelNames: ['endpoint', 'outcome'],
    registers: [register]
  });

  const forecastComputationDurationSeconds = new client.Histogram({
    name: 'nexus_forecast_computation_duration_seconds',
    help: 'Duration of forecasting and decision intelligence computations in seconds',
    labelNames: ['endpoint', 'outcome'],
    buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
    registers: [register]
  });

  const middleware = (req, res, next) => {
    if (req.path === '/metrics') {
      return next();
    }
    const endTimer = httpRequestDurationSeconds.startTimer();
    httpActiveRequests.inc();
    let closed = false;
    const finish = () => {
      if (closed) return;
      closed = true;
      httpActiveRequests.dec();
      const labels = {
        method: String(req.method || 'GET').toUpperCase(),
        route: normalizeRouteLabel(req),
        status_class: statusCodeToClass(res.statusCode)
      };
      httpRequestsTotal.inc(labels);
      endTimer(labels);
    };
    res.once('finish', finish);
    res.once('close', finish);
    return next();
  };

  const handler = async (_req, res) => {
    res.set('Content-Type', register.contentType);
    res.status(200).send(await register.metrics());
  };

  return {
    register,
    middleware,
    handler,
    observeDecision: (endpoint, durationMs, ok) => {
      const outcome = ok ? 'success' : 'error';
      const safeEndpoint = String(endpoint || 'unknown').slice(0, 40);
      forecastRequestsTotal.inc({ endpoint: safeEndpoint, outcome });
      forecastComputationDurationSeconds.observe(
        { endpoint: safeEndpoint, outcome },
        Math.max(0, Number(durationMs) || 0) / 1000
      );
    }
  };
}

export const intelligenceMetrics = createIntelligenceMetrics();
