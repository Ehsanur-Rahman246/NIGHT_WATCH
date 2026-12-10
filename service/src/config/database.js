const mongoose = require('mongoose');
const env = require('./env');

let lastError = null;

async function connectDatabase(uri = env.mongoUri) {
  if (!uri) {
    return false;
  }

  try {
    mongoose.set('strictQuery', true);
    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 3000,
      connectTimeoutMS: 5000,
      socketTimeoutMS: 10000,
      maxPoolSize: 20,
    });
    lastError = null;
    console.log('[database] connected');
    return true;
  } catch (error) {
    lastError = error;
    console.warn(`[database] unavailable, continuing with in-memory state: ${error.message}`);
    return false;
  }
}

function isDatabaseReady() {
  return mongoose.connection.readyState === 1;
}

async function disconnectDatabase() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect().catch(() => {});
  }
}

module.exports = {
  connectDatabase,
  isDatabaseReady,
  disconnectDatabase,
  getLastError: () => lastError,
};
