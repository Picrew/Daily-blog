import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const rootDir = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    globals: true
  },
  resolve: {
    alias: {
      '@daily-blog/core': resolve(rootDir, 'packages/core/src/index.ts'),
      '@daily-blog/feeds': resolve(rootDir, 'packages/feeds/src/index.ts'),
      '@daily-blog/ai': resolve(rootDir, 'packages/ai/src/index.ts'),
      '@daily-blog/storage': resolve(rootDir, 'packages/storage/src/index.ts'),
      '@daily-blog/config': resolve(rootDir, 'packages/config/src/index.ts')
    }
  }
});
