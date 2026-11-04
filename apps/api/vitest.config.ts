import path from 'node:path'
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin'
import { defineConfig } from 'vitest/config'

// Tests run inside the real Workers runtime (workerd) with a local D1, so SQL
// constraints, triggers and batch atomicity are exercised for real.
export default defineConfig({
  plugins: [
    cloudflareTest(async () => ({
      wrangler: { configPath: './wrangler.jsonc' },
      miniflare: {
        bindings: {
          TEST_MIGRATIONS: await readD1Migrations(path.join(import.meta.dirname, 'migrations')),
          PBKDF2_ITERATIONS: '1000', // fast hashing in tests only; production uses 100k
          JWT_SECRET: 'test-secret-test-secret-test-secret-0123456789',
          SANDBOX_WEBHOOK_SECRET: 'test-webhook-secret',
          ADMIN_TOKEN: 'test-admin-token-test-admin-token-0123',
          IP_HASH_SALT: 'test-salt',
        },
      },
    })),
  ],
  test: {
    setupFiles: ['./test/apply-migrations.ts'],
    testTimeout: 30_000,
    // Keep test output readable: per-request JSON access logs are noise here.
    onConsoleLog: (log) => !log.includes('"msg":"request"'),
  },
})
