const express = require('express');
const mongoose = require('mongoose');
const config = require('./config');
const cache = require('./cache');
const { mongoStatus } = require('./db');
const { redisStatus } = require('./cache');
const { kafkaStatus, publishOrderCreated } = require('./kafka');
const { Product, Order } = require('./models');
const { cacheHits, cacheMisses, ordersCreated } = require('./metrics');
const { PRODUCTS_CACHE_KEY } = require('./orderProcessor');

const httpError = (status, message) => Object.assign(new Error(message), { status });

// Express 4 does not catch errors from async handlers on its own.
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const requireDb = (req, res, next) =>
  mongoStatus() === 'up' ? next() : next(httpError(503, 'Database unavailable, please retry'));

// ---------- Health ----------
const health = express.Router();

// Liveness: the process is running.
health.get('/live', (req, res) => res.json({ status: 'ok' }));

// Readiness: only receive traffic once MongoDB is reachable.
health.get('/ready', (req, res) => {
  const ready = mongoStatus() === 'up';
  res.status(ready ? 200 : 503).json({ status: ready ? 'ready' : 'not ready' });
});

// Full status, shown in the UI's status bar.
health.get('/', (req, res) => {
  const services = { mongo: mongoStatus(), redis: redisStatus(), kafka: kafkaStatus() };
  const allUp = Object.values(services).every((s) => s === 'up');
  res.json({
    status: allUp ? 'ok' : 'degraded',
    services,
    pod: config.podName,
    version: config.appVersion,
    uptimeSeconds: Math.round(process.uptime()),
  });
});

// ---------- Products ----------
const products = express.Router();
products.use(requireDb);

products.get(
  '/',
  wrap(async (req, res) => {
    const cached = await cache.getJSON(PRODUCTS_CACHE_KEY);
    if (cached) {
      cacheHits.inc();
      return res.json({ source: 'cache', products: cached });
    }
    cacheMisses.inc();
    const list = await Product.find().sort({ createdAt: 1 }).lean();
    await cache.setJSON(PRODUCTS_CACHE_KEY, list, config.cacheTtlSeconds);
    res.json({ source: 'database', products: list });
  })
);

products.post(
  '/',
  wrap(async (req, res) => {
    const { name, price, stock = 10 } = req.body || {};
    if (typeof name !== 'string' || !name.trim() || name.trim().length > 100) {
      throw httpError(400, 'name must be 1-100 characters');
    }
    const priceNum = Number(price);
    const stockNum = Number(stock);
    if (!Number.isFinite(priceNum) || priceNum < 0) throw httpError(400, 'price must be a number >= 0');
    if (!Number.isInteger(stockNum) || stockNum < 0) throw httpError(400, 'stock must be a whole number >= 0');

    let product;
    try {
      product = await Product.create({ name: name.trim(), price: priceNum, stock: stockNum });
    } catch (err) {
      if (err.code === 11000) throw httpError(409, 'A product with that name already exists');
      throw err;
    }
    await cache.del(PRODUCTS_CACHE_KEY);
    res.status(201).json(product);
  })
);

// ---------- Orders ----------
const orders = express.Router();
orders.use(requireDb);

orders.get(
  '/',
  wrap(async (req, res) => {
    const list = await Order.find().sort({ createdAt: -1 }).limit(15).lean();
    res.json(list);
  })
);

orders.post(
  '/',
  wrap(async (req, res) => {
    const { productId, quantity = 1 } = req.body || {};
    const qty = Number(quantity);
    if (!mongoose.isValidObjectId(productId)) throw httpError(400, 'productId is invalid');
    if (!Number.isInteger(qty) || qty < 1 || qty > 10) throw httpError(400, 'quantity must be 1-10');

    const product = await Product.findById(productId).lean();
    if (!product) throw httpError(404, 'Product not found');

    const order = await Order.create({
      product: product._id,
      productName: product.name,
      quantity: qty,
      total: Math.round(product.price * qty * 100) / 100,
      createdBy: config.podName,
    });

    try {
      await publishOrderCreated({ orderId: order.id, productId: String(product._id), quantity: qty });
      ordersCreated.inc();
    } catch (err) {
      order.status = 'failed';
      await order.save();
      throw httpError(503, 'Order queue unavailable, please retry');
    }

    res.status(202).json(order);
  })
);

module.exports = { health, products, orders };
