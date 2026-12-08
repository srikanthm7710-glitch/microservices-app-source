// Kafka: the API publishes an "order-created" event, and a consumer (running in every
// backend pod, sharing one consumer group) processes each order exactly once per group.
require('./kafkajsPatch'); // must load before kafkajs creates any connection
const { Kafka, logLevel } = require('kafkajs');
const config = require('./config');

const kafka = new Kafka({
  clientId: config.kafka.clientId,
  brokers: config.kafka.brokers,
  logLevel: logLevel.WARN,
  retry: { retries: 5 },
});

let producer = null;
let consumer = null;
let producerReady = false;
let consumerReady = false;
let stopping = false;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function ensureTopic() {
  const admin = kafka.admin();
  await admin.connect();
  try {
    await admin.createTopics({
      waitForLeaders: true,
      topics: [
        {
          topic: config.kafka.topic,
          numPartitions: config.kafka.partitions,
          replicationFactor: config.kafka.replicationFactor,
        },
      ],
    });
  } finally {
    await admin.disconnect();
  }
}

async function connectOnce(onOrderCreated) {
  await ensureTopic();

  producer = kafka.producer();
  producer.on(producer.events.DISCONNECT, () => {
    producerReady = false;
  });
  await producer.connect();
  producerReady = true;

  consumer = kafka.consumer({ groupId: config.kafka.groupId });
  consumer.on(consumer.events.GROUP_JOIN, () => {
    consumerReady = true;
  });
  consumer.on(consumer.events.CRASH, (e) => {
    consumerReady = false;
    console.error(`Kafka consumer crashed: ${e.payload.error.message}`);
  });
  await consumer.connect();
  // fromBeginning only matters the first time the group starts; after that, committed offsets are used.
  await consumer.subscribe({ topic: config.kafka.topic, fromBeginning: true });
  await consumer.run({
    eachMessage: async ({ message }) => {
      const event = JSON.parse(message.value.toString());
      await onOrderCreated(event);
    },
  });
  console.log(`Kafka connected (topic "${config.kafka.topic}", group "${config.kafka.groupId}")`);
}

// Retries in the background so the API can start even if Kafka is not up yet.
async function startKafka(onOrderCreated) {
  for (let attempt = 1; !stopping; attempt++) {
    try {
      await connectOnce(onOrderCreated);
      return;
    } catch (err) {
      console.error(`Kafka connection failed (attempt ${attempt}): ${err.message}`);
      await Promise.all([producer?.disconnect(), consumer?.disconnect()].map((p) => p?.catch(() => {})));
      producerReady = consumerReady = false;
      await sleep(Math.min(attempt * 2000, 15000));
    }
  }
}

async function publishOrderCreated(event) {
  if (!producerReady) throw new Error('Kafka producer not connected');
  await producer.send({
    topic: config.kafka.topic,
    messages: [{ key: String(event.productId), value: JSON.stringify(event) }],
  });
}

function kafkaStatus() {
  return producerReady && consumerReady ? 'up' : 'down';
}

async function stopKafka() {
  stopping = true;
  await Promise.all([consumer?.disconnect(), producer?.disconnect()].map((p) => p?.catch(() => {})));
}

module.exports = { startKafka, publishOrderCreated, kafkaStatus, stopKafka };
