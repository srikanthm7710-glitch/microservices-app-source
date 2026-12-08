// Fast tests that run in CI without MongoDB, Redis or Kafka: those modules are mocked.
jest.mock('../src/db', () => ({ mongoStatus: jest.fn(() => 'up') }));
jest.mock('../src/kafka', () => ({
  kafkaStatus: jest.fn(() => 'down'),
  publishOrderCreated: jest.fn(),
}));
jest.mock('../src/cache', () => ({
  redisStatus: jest.fn(() => 'up'),
  getJSON: jest.fn(async () => [{ name: 'Cached item', price: 1, stock: 1 }]),
  setJSON: jest.fn(),
  del: jest.fn(),
}));

const request = require('supertest');
const { createApp } = require('../src/app');
const { mongoStatus } = require('../src/db');

const app = createApp();

describe('health', () => {
  test('liveness is always ok', async () => {
    const res = await request(app).get('/api/health/live');
    expect(res.status).toBe(200);
  });

  test('reports each service and overall status', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.services).toEqual({ mongo: 'up', redis: 'up', kafka: 'down' });
    expect(res.body.status).toBe('degraded');
  });

  test('readiness fails when MongoDB is down', async () => {
    mongoStatus.mockReturnValueOnce('down');
    const res = await request(app).get('/api/health/ready');
    expect(res.status).toBe(503);
  });
});

describe('products', () => {
  test('serves the product list from the Redis cache', async () => {
    const res = await request(app).get('/api/products');
    expect(res.status).toBe(200);
    expect(res.body.source).toBe('cache');
    expect(res.body.products).toHaveLength(1);
  });

  test('rejects a product without a name', async () => {
    const res = await request(app).post('/api/products').send({ price: 5 });
    expect(res.status).toBe(400);
  });

  test('rejects a negative price', async () => {
    const res = await request(app).post('/api/products').send({ name: 'X', price: -1 });
    expect(res.status).toBe(400);
  });
});

describe('orders', () => {
  test('rejects an invalid product id', async () => {
    const res = await request(app).post('/api/orders').send({ productId: 'nope' });
    expect(res.status).toBe(400);
  });

  test('rejects a quantity over 10', async () => {
    const res = await request(app)
      .post('/api/orders')
      .send({ productId: '507f1f77bcf86cd799439011', quantity: 11 });
    expect(res.status).toBe(400);
  });
});

describe('metrics', () => {
  test('exposes Prometheus metrics', async () => {
    const res = await request(app).get('/metrics');
    expect(res.status).toBe(200);
    expect(res.text).toContain('http_requests_total');
    expect(res.text).toContain('store_cache_hits_total');
  });
});
