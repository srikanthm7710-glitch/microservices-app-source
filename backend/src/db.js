const mongoose = require('mongoose');
const config = require('./config');

mongoose.set('strictQuery', true);
// Fail fast instead of queueing queries while MongoDB is unreachable.
mongoose.set('bufferCommands', false);
// With buffering off, automatic index/collection setup would run before we are connected
// and fail silently, so indexes are created explicitly after connecting (see server.js).
mongoose.set('autoIndex', false);
mongoose.set('autoCreate', false);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Keeps retrying until MongoDB is reachable (it may start after the API).
async function connectMongo() {
  for (let attempt = 1; ; attempt++) {
    try {
      await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 5000 });
      console.log('MongoDB connected');
      return;
    } catch (err) {
      console.error(`MongoDB connection failed (attempt ${attempt}): ${err.message}`);
      await sleep(Math.min(attempt * 2000, 15000));
    }
  }
}

function mongoStatus() {
  return mongoose.connection.readyState === 1 ? 'up' : 'down';
}

async function closeMongo() {
  await mongoose.disconnect().catch(() => {});
}

module.exports = { connectMongo, mongoStatus, closeMongo };
