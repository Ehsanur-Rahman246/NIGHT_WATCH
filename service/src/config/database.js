import mongoose from 'mongoose';
import env from './env.js';

let lastError = null;

export async function connectDatabase(uri = env.mongoUri) {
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

export function isDatabaseReady() {
  return mongoose.connection.readyState === 1;
}

export async function disconnectDatabase() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect().catch(() => {});
  }
}

export function getLastError() {
  return lastError;
}
