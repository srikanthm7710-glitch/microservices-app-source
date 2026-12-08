// Redis cache. If Redis is down the app keeps working and simply reads from MongoDB.
const Redis = require('ioredis');
const config = require('./config');

let redis = null;
let lastError = null;

function connectRedis() {
  redis = new Redis({
    host: config.redis.host,
    port: config.redis.port,
    password: config.redis.password,
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false,
    retryStrategy: (times) => Math.min(times * 500, 5000),
  });
  redis.on('ready', () => {
    lastError = null;
    console.log('Redis connected');
  });
  redis.on('error', (err) => {
    // Log each distinct error once instead of on every retry.
    if (err.message !== lastError) {
      lastError = err.message;
      console.error(`Redis error: ${err.message}`);
    }
  });
}

function redisStatus() {
  return redis && redis.status === 'ready' ? 'up' : 'down';
}

async function getJSON(key) {
  if (redisStatus() !== 'up') return null;
  try {
    const value = await redis.get(key);
    return value ? JSON.parse(value) : null;
  } catch {
    return null;
  }
}

async function setJSON(key, value, ttlSeconds) {
  if (redisStatus() !== 'up') return;
  try {
    await redis.set(key, JSON.stringify(value), 'EX', ttlSeconds);
  } catch {
    /* cache is best effort */
  }
}

async function del(key) {
  if (redisStatus() !== 'up') return;
  try {
    await redis.del(key);
  } catch {
    /* cache is best effort */
  }
}

async function closeRedis() {
  if (redis) await redis.quit().catch(() => {});
}

module.exports = { connectRedis, redisStatus, getJSON, setJSON, del, closeRedis };
