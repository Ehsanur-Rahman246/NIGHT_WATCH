const env = require('./env');

function isRedisConfigured() {
  return Boolean(env.upstashRedisRestUrl && env.upstashRedisRestToken);
}

async function redisCommand(command) {
  if (!isRedisConfigured()) return null;

  try {
    const response = await fetch(`${env.upstashRedisRestUrl.replace(/\/$/, '')}/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.upstashRedisRestToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify([command]),
      signal: AbortSignal.timeout(300),
    });
    if (!response.ok) return null;
    const payload = await response.json();
    if (!Array.isArray(payload) || !payload[0] || payload[0].error) return null;
    return payload[0].result;
  } catch (error) {
    return null;
  }
}

async function pingRedis() {
  if (!isRedisConfigured()) return false;
  const result = await redisCommand(['PING']);
  return result === 'PONG';
}

module.exports = {
  isRedisConfigured,
  redisCommand,
  pingRedis,
};
