#!/usr/bin/env node
const env = require('../src/config/env');

function mask(value) {
  if (!value) return '(not set)';
  if (value.length <= 8) return '********';
  return `${value.slice(0, 4)}...${value.slice(-4)}`;
}

function main() {
  const major = Number(process.versions.node.split('.')[0]);
  console.log('Night Watch environment check');
  console.log(`- node: ${process.versions.node}${major >= 18 ? '' : ' (ERROR: node >= 18 required)'}`);
  console.log(`- NODE_ENV: ${env.nodeEnv}`);
  console.log(`- PORT: ${env.port}`);
  console.log(`- DB_URL/MONGODB_URI: ${mask(env.mongoUri)}`);
  console.log(`- UPSTASH_REDIS_REST_URL: ${mask(env.upstashRedisRestUrl)}`);
  console.log(`- RATE_LIMIT_ENABLED: ${env.rateLimitEnabled}`);
  console.log(`- RATE_LIMIT_MAX: ${env.rateLimitMax} / ${env.rateLimitWindowMs}ms`);
  console.log(`- COMPILER_MODE: ${env.compilerMode}`);
  console.log(`- LOG_REQUESTS: ${env.logRequests}`);

  let fatal = false;
  if (major < 18) fatal = true;

  if (env.compilerMode === 'fixture') {
    console.warn('- WARNING: COMPILER_MODE=fixture is not allowed for grading');
  }
  if (env.rateLimitEnabled && env.rateLimitMax < 100) {
    console.warn('- WARNING: the rate limit is low enough to reject grading bursts');
  }
  if (!env.mongoUri) {
    console.warn('- NOTE: no DB_URL/MONGODB_URI; the service will use in-memory state only');
  }

  process.exit(fatal ? 1 : 0);
}

main();
