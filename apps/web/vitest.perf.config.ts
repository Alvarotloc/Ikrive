import { defineConfig, mergeConfig } from 'vitest/config';
import viteConfig from './vite.config.ts';

// Speed measurements (`*.perf.ts`), outside `pnpm test`: one thread, one file at a time and a long timeout,
// because each one imports thousands of rows several times. Run with `pnpm --filter @ikrive/web perf:csv-import`.
export default mergeConfig(
  viteConfig({ mode: 'test', command: 'serve' }),
  defineConfig({
    test: {
      environment: 'node',
      include: ['src/**/*.perf.ts'],
      setupFiles: ['./src/test/setup-unit.ts'],
      fileParallelism: false,
      testTimeout: 10 * 60 * 1000,
      // The `CSV_IMPORT_PERF` line is printed by a passing test: Vitest's minimal reporter (picked when an AI
      // agent runs it) hides the console of passing tests, the default one does not.
      reporters: ['default'],
    },
  }),
);
