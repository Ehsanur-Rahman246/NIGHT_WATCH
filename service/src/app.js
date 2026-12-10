import express from 'express';
import requestLogger from './middleware/requestLogger.js';
import { rateLimitMiddleware } from './middleware/rateLimit.middleware.js';
import { notFoundHandler, errorHandler } from './middleware/errorHandler.js';
import healthRoutes from './routes/health.routes.js';
import decideRoutes from './routes/decide.routes.js';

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

export default app;
