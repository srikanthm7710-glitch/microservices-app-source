// Runs for every "order-created" event read from Kafka.
const config = require('./config');
const cache = require('./cache');
const { Product, Order } = require('./models');
const { ordersProcessed } = require('./metrics');

const PRODUCTS_CACHE_KEY = 'products:all';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function processOrder(event) {
  const order = await Order.findById(event.orderId);
  // Skip unknown orders and ones already handled (Kafka may deliver a message more than once).
  if (!order || order.status !== 'pending') return;

  if (config.orderProcessingDelayMs > 0) await sleep(config.orderProcessingDelayMs);

  // Take stock only if enough is left; this is a single atomic update in MongoDB.
  const product = await Product.findOneAndUpdate(
    { _id: order.product, stock: { $gte: order.quantity } },
    { $inc: { stock: -order.quantity } },
    { new: true }
  );

  order.status = product ? 'processed' : 'rejected';
  order.processedBy = config.podName;
  order.processedAt = new Date();
  await order.save();

  await cache.del(PRODUCTS_CACHE_KEY);
  ordersProcessed.inc({ result: order.status });
  console.log(`Order ${order.id} ${order.status}`);
}

module.exports = { processOrder, PRODUCTS_CACHE_KEY };
