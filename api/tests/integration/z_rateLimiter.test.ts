import Redis from 'ioredis';
import { api, db } from './helpers/client.js';
import { registerAndLogin } from './helpers/auth.js';
import { cleanDatabase } from './helpers/db.js';

// Runs last (z_ prefix) to keep the large request loops from interfering with other files.

beforeAll(async () => {
  await cleanDatabase();
});

afterAll(async () => {
  await db.$disconnect();
});

// ─── loginRateLimiter — POST /auth/login ─────────────────────────────────────

describe('loginRateLimiter (10 req / 15 min per IP)', () => {
  const LIMIT = 10;

  it(
    'allows the first 10 requests (returns non-429)',
    async () => {
      for (let i = 0; i < LIMIT; i++) {
        const res = await api
          .post('/api/v1/auth/login')
          .send({ email: `ratelimit${i}@example.com`, password: 'password123' });

        // Each request fails auth (unknown email) but must NOT be rate-limited yet.
        expect(res.status).not.toBe(429);
      }
    },
    15_000,
  );

  it('returns 429 RATE_LIMIT_EXCEEDED on the 11th request', async () => {
    const res = await api
      .post('/api/v1/auth/login')
      .send({ email: 'overflow@example.com', password: 'password123' });

    expect(res.status).toBe(429);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('RATE_LIMIT_EXCEEDED');
  });
});

// ─── authRateLimiter — POST /auth/register ───────────────────────────────────

describe('authRateLimiter (100 req / 15 min per IP)', () => {
  const LIMIT = 100;

  beforeAll(async () => {
    // All three rate limiters share the same 'rl:' key prefix. Flush rl:* so the
    // 11 requests from the loginRateLimiter describe above do not reduce this window.
    const redis = new Redis(process.env['REDIS_URL'] ?? 'redis://redis:6379');
    try {
      const keys = await redis.keys('rl:*');
      if (keys.length > 0) {
        const pipeline = redis.pipeline();
        keys.forEach(k => pipeline.del(k));
        await pipeline.exec();
      }
    } finally {
      redis.disconnect();
    }
  });

  it(
    'allows the first 100 requests (returns non-429)',
    async () => {
      for (let i = 0; i < LIMIT; i++) {
        const res = await api
          .post('/api/v1/auth/register')
          .send({ email: `rl_reg${i}@example.com`, password: 'password123' });

        // Each request succeeds (201) or fails for non-rate-limit reasons — must NOT be 429.
        expect(res.status).not.toBe(429);
      }
    },
    60_000,
  );

  it('returns 429 RATE_LIMIT_EXCEEDED on the 101st request', async () => {
    const res = await api
      .post('/api/v1/auth/register')
      .send({ email: 'rl_reg_overflow@example.com', password: 'password123' });

    expect(res.status).toBe(429);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('RATE_LIMIT_EXCEEDED');
  });
});

// ─── apiRateLimiter — GET /api/v1/boards ─────────────────────────────────────

describe('apiRateLimiter (300 req / 15 min per user)', () => {
  let token: string;

  beforeAll(async () => {
    // authRateLimiter describe exhausted rl:auth:*. Flush all rl:* keys so
    // the register and login calls below are not rate-limited.
    const redis = new Redis(process.env['REDIS_URL'] ?? 'redis://redis:6379');
    try {
      const keys = await redis.keys('rl:*');
      if (keys.length > 0) {
        const pipeline = redis.pipeline();
        keys.forEach(k => pipeline.del(k));
        await pipeline.exec();
      }
    } finally {
      redis.disconnect();
    }

    const tokens = await registerAndLogin('api-ratelimit@example.com');
    token = tokens.accessToken;
  });

  it(
    'returns 429 RATE_LIMIT_EXCEEDED on the 301st request to a protected endpoint',
    async () => {
      // Send 300 requests — each increments the per-user counter, none should be 429.
      for (let i = 0; i < 300; i++) {
        await api.get('/api/v1/boards').set('Authorization', `Bearer ${token}`);
      }

      // The 301st request must hit the apiRateLimiter handler.
      const res = await api
        .get('/api/v1/boards')
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(429);
      expect(res.body.success).toBe(false);
      expect(res.body.code).toBe('RATE_LIMIT_EXCEEDED');
    },
    120_000,
  );
});
