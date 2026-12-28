import path from 'node:path'
import { defineConfig } from 'vitest/config'

const here = import.meta.dirname
/** For a test and for what surrounds it. Some try thousands of hotels, and the computer can be busy with something else. */
const LIMIT = 60_000

export default defineConfig({
  resolve: {
    alias: {
      '@': path.join(here, 'src'),
      // Next replaces this package while building. Here it would only throw.
      'server-only': path.join(here, 'node_modules/server-only/empty.js'),
    },
  },
  test: {
    // Several people may be testing at the same time, and the computer has other work too.
    maxWorkers: 4,
    projects: [
      // Everything that needs nothing but itself.
      { test: { name: 'rules', include: ['test/**/*.test.{ts,tsx}'], exclude: ['test/server/**', 'test/browser/**'], testTimeout: LIMIT } },
      // Everything that needs PostgreSQL. It is started if it is not running. See ownDatabase() in test/server/database.ts.
      { test: { name: 'server', include: ['test/server/**/*.test.ts'], globalSetup: 'test/server/setup.ts', testTimeout: LIMIT, hookTimeout: LIMIT } },
      // Everything that can only be shown in a real browser. Needs Google Chrome.
      { test: { name: 'browser', include: ['test/browser/**/*.test.ts'], testTimeout: LIMIT, hookTimeout: LIMIT } },
    ],
  },
})
