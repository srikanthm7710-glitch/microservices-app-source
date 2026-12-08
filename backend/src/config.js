// All settings come from environment variables.
// Locally they are set in docker-compose.yml; in Kubernetes they come from the ConfigMap and Secret.
const env = process.env;

const int = (value, fallback) => {
  const n = parseInt(value, 10);
  return Number.isNaN(n) ? fallback : n;
};

module.exports = {
  port: int(env.PORT, 5000),
  appVersion: env.APP_VERSION || 'dev',
  podName: env.HOSTNAME || 'local',
  mongoUri: env.MONGO_URI || 'mongodb://localhost:27017/store',
  redis: {
    host: env.REDIS_HOST || 'localhost',
    port: int(env.REDIS_PORT, 6379),
    password: env.REDIS_PASSWORD || undefined,
  },
  kafka: {
    brokers: (env.KAFKA_BROKERS || 'localhost:9092').split(',').map((b) => b.trim()),
    topic: env.KAFKA_TOPIC || 'order-created',
    groupId: env.KAFKA_GROUP_ID || 'order-processor',
    clientId: env.HOSTNAME || 'store-backend',
    partitions: int(env.KAFKA_TOPIC_PARTITIONS, 3),
    replicationFactor: int(env.KAFKA_REPLICATION_FACTOR, 1),
  },
  cacheTtlSeconds: int(env.CACHE_TTL_SECONDS, 60),
  // Small pause before an order is marked processed, so the UI can show "pending" first.
  orderProcessingDelayMs: int(env.ORDER_PROCESSING_DELAY_MS, 1500),
};
