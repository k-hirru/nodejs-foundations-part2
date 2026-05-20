import Redis from 'ioredis';

const REDIS_URL: string = process.env['REDIS_URL'] ?? 'redis://localhost:6379';

export const redis = new Redis(REDIS_URL, {
  // fail fast on command retry — prevents long hangs when Redis goes down mid-request
  maxRetriesPerRequest: 0,
});

redis.on('connect', (): void => {
  console.log('Redis connected');
});

redis.on('error', (err: Error): void => {
  console.error('Redis connection error:', err.message);
});
