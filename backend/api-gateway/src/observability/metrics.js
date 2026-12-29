import client from 'prom-client';

const SERVICE_NAME = 'api-gateway';

const STATUS_CLASS_MAP = {
  1: '1xx',
  2: '2xx',
  3: '3xx',
  4: '4xx',
  5: '5xx'
};

/**
 * Produces a strictly bounded, low-cardinality route label.
 * Never emits raw URLs, query strings, user IDs, emails, or dynamic resource IDs.
 */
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

export function createGatewayMetrics() {
  const register = new client.Registry();
  register.setDefaultLabels({ service: SERVICE_NAME });
  client.collectDefaultMetrics({ register, prefix: 'nexus_gateway_' });

  const httpRequestsTotal = new client.Counter({
    name: 'nexus_http_requests_total',
    help: 'Total HTTP requests handled',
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

  const authEventsTotal = new client.Counter({
    name: 'nexus_auth_events_total',
    help: 'Authentication lifecycle outcomes (no PII labels)',
    labelNames: ['provider', 'action', 'outcome'],
    registers: [register]
  });

  const cacheOperationsTotal = new client.Counter({
    name: 'nexus_cache_operations_total',
    help: 'Redis cache lookups and invalidations',
    labelNames: ['scope', 'outcome'],
    registers: [register]
  });

  const rateLimitRejectionsTotal = new client.Counter({
    name: 'nexus_rate_limit_rejections_total',
    help: 'HTTP 429 rate-limit rejections',
    labelNames: ['policy', 'store'],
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
    recordAuthEvent: ({ provider = 'local', action, outcome }) => {
      authEventsTotal.inc({ provider, action, outcome });
    },
    recordCacheOp: ({ scope = 'unknown', outcome }) => {
      cacheOperationsTotal.inc({ scope, outcome });
    },
    recordRateLimitRejection: ({ policy = 'api', store = 'redis' }) => {
      rateLimitRejectionsTotal.inc({ policy, store });
    }
  };
}

export const gatewayMetrics = createGatewayMetrics();
