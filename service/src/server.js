const app = require('./app');
const env = require('./config/env');
const { connectDatabase, disconnectDatabase } = require('./config/database');

const server = app.listen(env.port, '0.0.0.0', () => {
  console.log(`[night-watch] listening on port ${env.port} (${env.nodeEnv})`);
});

connectDatabase().catch(() => {});

function shutdown(signal) {
  console.log(`[night-watch] received ${signal}, shutting down`);
  server.close(() => {
    disconnectDatabase()
      .catch(() => {})
      .finally(() => process.exit(0));
  });
  setTimeout(() => process.exit(0), 8000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

process.on('unhandledRejection', (reason) => {
  console.error('[night-watch] unhandled rejection:', reason);
});

process.on('uncaughtException', (error) => {
  console.error('[night-watch] uncaught exception:', error);
});
