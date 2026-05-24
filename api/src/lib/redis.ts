import Redis from 'ioredis';
import logger from './logger.js';

const REDIS_URL: string = process.env['REDIS_URL'] ?? 'redis://localhost:6379';

export const redis = new Redis(REDIS_URL, {
  // fail fast on command retry — prevents long hangs when Redis goes down mid-request
  maxRetriesPerRequest: 0,
});

redis.on('connect', (): void => {
  logger.info({ msg: 'Redis connected' });
});

redis.on('error', (err: Error): void => {
  logger.error({ msg: 'Redis connection error', error: err.message });
});
