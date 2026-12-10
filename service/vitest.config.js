import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.js'],
    testTimeout: 15000,
    hookTimeout: 15000,
    env: {
      NODE_ENV: 'test',
      RATE_LIMIT_ENABLED: 'false',
      LOG_REQUESTS: 'false',
    },
  },
});
