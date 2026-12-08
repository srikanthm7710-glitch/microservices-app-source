// Prometheus metrics, served at GET /metrics and shown later on the Grafana dashboard.
const client = require('prom-client');

const register = new client.Registry();
client.collectDefaultMetrics({ register });

const labelNames = ['method', 'route', 'status'];

const httpRequests = new client.Counter({
  name: 'http_requests_total',
  help: 'Number of HTTP requests',
  labelNames,
  registers: [register],
});

const httpDuration = new client.Histogram({
  name: 'http_request_duration_seconds',
  help: 'HTTP request duration in seconds',
  labelNames,
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5],
  registers: [register],
});

const cacheHits = new client.Counter({
  name: 'store_cache_hits_total',
  help: 'Product list requests answered from Redis',
  registers: [register],
});

const cacheMisses = new client.Counter({
  name: 'store_cache_misses_total',
  help: 'Product list requests that had to read MongoDB',
  registers: [register],
});

const ordersCreated = new client.Counter({
  name: 'store_orders_created_total',
  help: 'Orders published to Kafka',
  registers: [register],
});

const ordersProcessed = new client.Counter({
  name: 'store_orders_processed_total',
  help: 'Orders consumed from Kafka, by result',
  labelNames: ['result'],
  registers: [register],
});

function metricsMiddleware(req, res, next) {
  if (req.path === '/metrics') return next();
  const end = httpDuration.startTimer();
  res.on('finish', () => {
    // Use the route pattern (e.g. /api/products) rather than the raw URL to keep label counts small.
    const route = req.route ? req.baseUrl + req.route.path : 'unmatched';
    const labels = { method: req.method, route, status: String(res.statusCode) };
    end(labels);
    httpRequests.inc(labels);
  });
  next();
}

module.exports = {
  register,
  metricsMiddleware,
  cacheHits,
  cacheMisses,
  ordersCreated,
  ordersProcessed,
};
