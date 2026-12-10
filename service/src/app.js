const express = require('express');
const requestLogger = require('./middleware/requestLogger');
const { rateLimitMiddleware } = require('./middleware/rateLimit.middleware');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');
const healthRoutes = require('./routes/health.routes');
const decideRoutes = require('./routes/decide.routes');

const app = express();

app.disable('x-powered-by');
app.set('trust proxy', true);

app.use(requestLogger);

// Health must never be rate limited and must answer immediately.
app.use('/health', healthRoutes);

app.use(rateLimitMiddleware);
app.use('/decide', express.text({ type: '*/*', limit: '2mb' }), decideRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
