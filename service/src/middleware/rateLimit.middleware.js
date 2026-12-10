const env = require('../config/env');
const { incrementRateLimit } = require('../config/rateLimiter');

function createRateLimitMiddleware(options = env) {
  return async function rateLimitMiddleware(req, res, next) {
    if (!options.rateLimitEnabled) {
      return next();
    }

    const identifier = req.ip || (req.socket && req.socket.remoteAddress) || 'unknown';

    try {
      const count = await incrementRateLimit(
        identifier,
        options.rateLimitWindowMs || env.rateLimitWindowMs
      );
      if (count > (options.rateLimitMax || env.rateLimitMax)) {
        return res.status(429).json({ error: 'RATE_LIMITED' });
      }
    } catch (error) {
      // Fail open: grading bursts must never be blocked by the limiter.
    }

    return next();
  };
}

module.exports = {
  createRateLimitMiddleware,
  rateLimitMiddleware: createRateLimitMiddleware(),
};
