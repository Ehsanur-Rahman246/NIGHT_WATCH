const env = require('./env');
const { isRedisConfigured, redisCommand } = require('./redis');

const memoryWindows = new Map();

function pruneMemory(now) {
  if (memoryWindows.size < 10000) return;
  for (const [key, window] of memoryWindows.entries()) {
    if (window.resetAt <= now) memoryWindows.delete(key);
  }
}

function incrementMemory(key, windowMs, now) {
  const existing = memoryWindows.get(key);
  if (!existing || existing.resetAt <= now) {
    const created = { count: 1, resetAt: now + windowMs };
    memoryWindows.set(key, created);
    pruneMemory(now);
    return created.count;
  }
  existing.count += 1;
  return existing.count;
}

async function incrementRateLimit(key, windowMs = env.rateLimitWindowMs, now = Date.now()) {
  const bucket = Math.floor(now / windowMs);
  const bucketedKey = `nightwatch:rl:${bucket}:${key}`;

  if (isRedisConfigured()) {
    const results = await redisCommand(['INCR', bucketedKey]);
    const count = Number(results);
    if (Number.isFinite(count)) {
      if (count === 1) {
        await redisCommand(['PEXPIRE', bucketedKey, windowMs]);
      }
      return count;
    }
    return 0;
  }

  return incrementMemory(bucketedKey, windowMs, now);
}

function resetRateLimiterMemory() {
  memoryWindows.clear();
}

module.exports = {
  incrementRateLimit,
  resetRateLimiterMemory,
};
