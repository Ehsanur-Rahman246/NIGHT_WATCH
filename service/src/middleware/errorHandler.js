function notFoundHandler(req, res) {
  res.status(404).json({ error: 'NOT_FOUND' });
}

function errorHandler(error, req, res, next) {
  if (res.headersSent) {
    return next(error);
  }

  if (error && (error.type === 'entity.parse.failed' || error instanceof SyntaxError)) {
    return res.status(400).json({ error: 'MALFORMED_JSON' });
  }

  if (error && error.type === 'entity.too.large') {
    return res.status(413).json({ error: 'PAYLOAD_TOO_LARGE' });
  }

  const status = (error && (error.status || error.statusCode)) || 500;
  const code = status === 500 ? 'INTERNAL_ERROR' : error.code || 'INVALID_REQUEST';

  if (status >= 500) {
    console.error('[http] unhandled error:', error);
  }

  return res.status(status).json({ error: code });
}

module.exports = {
  notFoundHandler,
  errorHandler,
};
