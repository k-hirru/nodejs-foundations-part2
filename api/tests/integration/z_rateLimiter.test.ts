import Redis from 'ioredis';
import { api, db } from './helpers/client.js';
import { cleanDatabase } from './helpers/db.js';

// Runs last (z_ prefix) so rate-limit exhaustion does not pollute other test files.

beforeAll(async () => {
  await cleanDatabase();

  // Flush Redis to reset the rate-limit counter for this IP before the test.
  const redis = new Redis(process.env['REDIS_URL'] ?? 'redis://redis:6379');
  await redis.flushall();
  redis.disconnect();
});

afterAll(async () => {
  await db.$disconnect();
});

// ─── Rate limiter ─────────────────────────────────────────────────────────────

describe('Auth rate limiter (100 req / 15 min per IP)', () => {
  const LIMIT = 100;

  it(
    'allows the first 100 requests (returns non-429)',
    async () => {
      for (let i = 0; i < LIMIT; i++) {
        const res = await api
          .post('/api/v1/auth/login')
          .send({ email: `ratelimit${i}@example.com`, password: 'password123' });

        // Each request fails auth (unknown email) but must NOT be rate-limited yet.
        expect(res.status).not.toBe(429);
      }
    },
    // 100 sequential HTTP requests may take > 5 s; raise the Jest timeout.
    30_000,
  );

  it('returns 429 RATE_LIMIT_EXCEEDED on the 101st request', async () => {
    const res = await api
      .post('/api/v1/auth/login')
      .send({ email: 'overflow@example.com', password: 'password123' });

    expect(res.status).toBe(429);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('RATE_LIMIT_EXCEEDED');
  });
});
