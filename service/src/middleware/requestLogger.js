const env = require('../config/env');

function requestLogger(req, res, next) {
  if (!env.logRequests) return next();

  const startedAt = process.hrtime.bigint();
  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
    const path = req.originalUrl || req.url;
    console.log(
      `${req.method} ${path} ${res.statusCode} ${durationMs.toFixed(1)}ms`
    );
  });

  return next();
}

module.exports = requestLogger;
