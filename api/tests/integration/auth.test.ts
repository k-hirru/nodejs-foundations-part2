import Redis from 'ioredis';
import { api, db } from './helpers/client.js';
import { registerAndLogin } from './helpers/auth.js';
import { cleanDatabase } from './helpers/db.js';

beforeAll(async () => {
  await cleanDatabase();
});

afterAll(async () => {
  await db.$disconnect();
});

// ─── POST /api/v1/auth/login — account lockout ───────────────────────────────

describe('POST /api/v1/auth/login — account lockout', () => {
  const EMAIL    = 'lockout-test@example.com';
  const PASSWORD = 'password123';

  beforeAll(async () => {
    await api.post('/api/v1/auth/register').send({ email: EMAIL, password: PASSWORD });
    // Inject the failure counter directly into Redis instead of sending 5 real
    // failing logins, which would consume loginRateLimiter quota for this test run.
    const r = new Redis(process.env['REDIS_URL'] ?? 'redis://redis:6379');
    try {
      await r.set(`lockout:${EMAIL}`, '5', 'EX', 900);
    } finally {
      r.disconnect();
    }
  });

  it('returns 429 ACCOUNT_LOCKED when failure counter reaches MAX_LOGIN_FAILURES', async () => {
    const res = await api
      .post('/api/v1/auth/login')
      .send({ email: EMAIL, password: PASSWORD });

    expect(res.status).toBe(429);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('ACCOUNT_LOCKED');
  });

  it('returns 200 after the lockout key is removed (simulates TTL expiry or admin reset)', async () => {
    const r = new Redis(process.env['REDIS_URL'] ?? 'redis://redis:6379');
    try {
      await r.del(`lockout:${EMAIL}`);
    } finally {
      r.disconnect();
    }

    const res = await api
      .post('/api/v1/auth/login')
      .send({ email: EMAIL, password: PASSWORD });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(typeof res.body.data.accessToken).toBe('string');
  });
});

// ─── POST /api/v1/auth/register ─────────────────────────────────────────────

describe('POST /api/v1/auth/register', () => {
  it('returns 201 with tokens on valid credentials', async () => {
    const res = await api
      .post('/api/v1/auth/register')
      .send({ email: 'register@example.com', password: 'password123' });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(typeof res.body.data.accessToken).toBe('string');
    expect(typeof res.body.data.refreshToken).toBe('string');
  });

  it('returns 409 EMAIL_TAKEN when email already exists', async () => {
    await api
      .post('/api/v1/auth/register')
      .send({ email: 'duplicate@example.com', password: 'password123' });

    const res = await api
      .post('/api/v1/auth/register')
      .send({ email: 'duplicate@example.com', password: 'password123' });

    expect(res.status).toBe(409);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('EMAIL_TAKEN');
  });

  it('returns 422 VALIDATION_ERROR when password is missing', async () => {
    const res = await api
      .post('/api/v1/auth/register')
      .send({ email: 'nopass@example.com' });

    expect(res.status).toBe(422);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  it('returns 422 VALIDATION_ERROR when email is invalid', async () => {
    const res = await api
      .post('/api/v1/auth/register')
      .send({ email: 'not-an-email', password: 'password123' });

    expect(res.status).toBe(422);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });
});

// ─── POST /api/v1/auth/login ─────────────────────────────────────────────────

describe('POST /api/v1/auth/login', () => {
  beforeAll(async () => {
    await api
      .post('/api/v1/auth/register')
      .send({ email: 'login@example.com', password: 'password123' });
  });

  it('returns 200 with tokens on correct credentials', async () => {
    const res = await api
      .post('/api/v1/auth/login')
      .send({ email: 'login@example.com', password: 'password123' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(typeof res.body.data.accessToken).toBe('string');
    expect(typeof res.body.data.refreshToken).toBe('string');
  });

  it('returns 401 INVALID_CREDENTIALS on wrong password', async () => {
    const res = await api
      .post('/api/v1/auth/login')
      .send({ email: 'login@example.com', password: 'wrongpassword' });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('INVALID_CREDENTIALS');
  });

  it('returns 401 INVALID_CREDENTIALS for unknown email', async () => {
    const res = await api
      .post('/api/v1/auth/login')
      .send({ email: 'nobody@example.com', password: 'password123' });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('INVALID_CREDENTIALS');
  });

  it('returns 422 VALIDATION_ERROR when email is missing', async () => {
    const res = await api
      .post('/api/v1/auth/login')
      .send({ password: 'password123' });

    expect(res.status).toBe(422);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });
});

// ─── POST /api/v1/auth/refresh ───────────────────────────────────────────────

describe('POST /api/v1/auth/refresh', () => {
  let refreshToken: string;

  beforeAll(async () => {
    const tokens = await registerAndLogin('refresh@example.com');
    refreshToken = tokens.refreshToken;
  });

  it('returns 200 with new token pair on valid refresh token', async () => {
    const res = await api
      .post('/api/v1/auth/refresh')
      .send({ refreshToken });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(typeof res.body.data.accessToken).toBe('string');
    expect(typeof res.body.data.refreshToken).toBe('string');
    // Store the rotated token for the replay test
    refreshToken = res.body.data.refreshToken as string;
  });

  it('returns 401 INVALID_REFRESH_TOKEN when token is replayed', async () => {
    // Use the token once to get new tokens, then replay the original
    const firstUse = await api
      .post('/api/v1/auth/refresh')
      .send({ refreshToken });
    expect(firstUse.status).toBe(200);

    // Second use of the same token — must fail
    const replay = await api
      .post('/api/v1/auth/refresh')
      .send({ refreshToken });

    expect(replay.status).toBe(401);
    expect(replay.body.success).toBe(false);
    expect(replay.body.code).toBe('INVALID_REFRESH_TOKEN');
  });

  it('returns 401 INVALID_REFRESH_TOKEN for a malformed token', async () => {
    const res = await api
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: 'this.is.not.a.valid.jwt' });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('INVALID_REFRESH_TOKEN');
  });

  it('returns 422 VALIDATION_ERROR when refreshToken is missing', async () => {
    const res = await api.post('/api/v1/auth/refresh').send({});

    expect(res.status).toBe(422);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });
});

// ─── POST /api/v1/auth/logout ────────────────────────────────────────────────

describe('POST /api/v1/auth/logout', () => {
  let refreshToken: string;

  beforeAll(async () => {
    const tokens = await registerAndLogin('logout@example.com');
    refreshToken = tokens.refreshToken;
  });

  it('returns 204 on valid refresh token', async () => {
    const res = await api
      .post('/api/v1/auth/logout')
      .send({ refreshToken });

    expect(res.status).toBe(204);
    expect(res.text).toBe('');
  });

  it('returns 401 INVALID_REFRESH_TOKEN for a malformed token', async () => {
    const res = await api
      .post('/api/v1/auth/logout')
      .send({ refreshToken: 'bad.token.value' });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('INVALID_REFRESH_TOKEN');
  });

  it('returns 422 VALIDATION_ERROR when refreshToken is missing', async () => {
    const res = await api.post('/api/v1/auth/logout').send({});

    expect(res.status).toBe(422);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });
});
