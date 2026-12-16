import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
    testTimeout: 30_000,
    hookTimeout: 120_000,
    env: { NODE_ENV: 'test', TZ: 'Asia/Kolkata' },
    pool: 'forks',
    // Each file starts its own in-process Postgres; too many at once starve the slower ones (seen on a 16-file run).
    poolOptions: { forks: { maxForks: 4 } },
  },
});
