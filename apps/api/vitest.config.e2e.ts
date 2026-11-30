import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    // Spec files share one database. Governance access reviews snapshot every
    // active staff account, so a parallel suite can hold FK references to users
    // another suite is tearing down. Run files sequentially for determinism.
    fileParallelism: false,
    env: {
      // Parallel spec files share the loopback IP; keep auth and default
      // buckets from starving each other. Production keeps the real limits.
      AUTH_THROTTLE_LIMIT: '1000',
      THROTTLE_DEFAULT_LIMIT: '1000',
    },
  },
});
