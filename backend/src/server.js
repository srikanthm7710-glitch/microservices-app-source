const config = require('./config');
const { createApp } = require('./app');
const { connectMongo, closeMongo } = require('./db');
const { connectRedis, closeRedis } = require('./cache');
const { startKafka, stopKafka } = require('./kafka');
const { processOrder } = require('./orderProcessor');
const { Product } = require('./models');

const SAMPLE_PRODUCTS = [
  { name: 'Mechanical Keyboard', price: 79.99, stock: 15 },
  { name: 'Wireless Mouse', price: 24.5, stock: 30 },
  { name: '27" Monitor', price: 219, stock: 8 },
  { name: 'USB-C Hub', price: 34.99, stock: 20 },
  { name: 'Noise-Cancelling Headphones', price: 149, stock: 6 },
  { name: 'Laptop Stand', price: 39.95, stock: 12 },
];

// Several backend pods may run this at the same moment. The unique index on name plus
// "insert only if missing" upserts mean each sample product is added exactly once.
async function seedProducts() {
  // Create the unique index on product name (safe to repeat; a no-op if it already exists).
  await Product.createIndexes();
  if ((await Product.estimatedDocumentCount()) > 0) return;
  try {
    const result = await Product.bulkWrite(
      SAMPLE_PRODUCTS.map((p) => ({
        updateOne: { filter: { name: p.name }, update: { $setOnInsert: p }, upsert: true },
      })),
      { ordered: false }
    );
    if (result.upsertedCount) console.log(`Seeded ${result.upsertedCount} sample products`);
  } catch (err) {
    // E11000 = another pod inserted the same product first; that is fine.
    if (err.code !== 11000) throw err;
  }
}

function main() {
  connectRedis();

  const server = createApp().listen(config.port, () => {
    console.log(`API listening on :${config.port} (version ${config.appVersion}, pod ${config.podName})`);
  });

  // These retry in the background; /api/health/ready reports when the API can serve traffic.
  connectMongo()
    .then(seedProducts)
    .catch((err) => console.error(`Seeding failed: ${err.message}`));
  startKafka(processOrder);

  // Kubernetes sends SIGTERM before stopping a pod: finish in-flight requests, then close connections.
  let shuttingDown = false;
  const shutdown = async (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`${signal} received, shutting down`);
    setTimeout(() => process.exit(1), 10000).unref();
    server.close();
    await stopKafka();
    await closeRedis();
    await closeMongo();
    process.exit(0);
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main();
