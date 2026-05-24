import Redis from 'ioredis';
import { db } from './client.js';

// Fast per-file cleanup: deleteMany in FK-safe order (no migrate reset needed between files).
export async function cleanDatabase(): Promise<void> {
  await db.auditLog.deleteMany();
  await db.task.deleteMany();
  await db.board.deleteMany();
  await db.user.deleteMany();

  // Flush rate-limiter (rl:*) and account-lockout (lockout:*) keys so each test file
  // starts with a clean quota. All three rate limiters share the same 'rl:' prefix;
  // cleaning it once covers authRateLimiter, loginRateLimiter, and apiRateLimiter.
  const redis = new Redis(process.env['REDIS_URL'] ?? 'redis://redis:6379');
  try {
    const [rlKeys, lockoutKeys] = await Promise.all([
      redis.keys('rl:*'),
      redis.keys('lockout:*'),
    ]);
    const toDelete = [...rlKeys, ...lockoutKeys];
    if (toDelete.length > 0) {
      const pipeline = redis.pipeline();
      toDelete.forEach(k => pipeline.del(k));
      await pipeline.exec();
    }
  } finally {
    redis.disconnect();
  }
}
