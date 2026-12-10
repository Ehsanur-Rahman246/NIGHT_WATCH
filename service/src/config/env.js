import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

function parseBoolean(value, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (['1', 'true', 'yes', 'on'].includes(normalized)) return true;
  if (['0', 'false', 'no', 'off'].includes(normalized)) return false;
  return fallback;
}

function parseInteger(value, fallback) {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: parseInteger(process.env.PORT, 3000),
  mongoUri: process.env.MONGODB_URI || process.env.DB_URL || '',
  upstashRedisRestUrl: process.env.UPSTASH_REDIS_REST_URL || '',
  upstashRedisRestToken: process.env.UPSTASH_REDIS_REST_TOKEN || '',
  rateLimitEnabled: parseBoolean(process.env.RATE_LIMIT_ENABLED, false),
  rateLimitMax: parseInteger(process.env.RATE_LIMIT_MAX, 3000),
  rateLimitWindowMs: parseInteger(process.env.RATE_LIMIT_WINDOW_MS, 10000),
  compilerMode: process.env.COMPILER_MODE || 'deterministic',
  logRequests: parseBoolean(process.env.LOG_REQUESTS, false),
  requestTimeoutMs: 8000,
  compileTimeoutMs: parseInteger(process.env.COMPILE_TIMEOUT_MS, 5000),
  defaultGapTimeoutMs: 1500,
};

export default env;
