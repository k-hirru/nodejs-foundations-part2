import { rateLimit } from 'express-rate-limit';
import { RedisStore } from 'rate-limit-redis';
import type { Request, Response, NextFunction } from 'express';
import { AppError } from '../errors/AppError.js';
import { redis } from '../lib/redis.js';

export const authRateLimiter = rateLimit({
  windowMs: 900_000,
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  // when Redis is unavailable, pass requests through rather than returning 500
  passOnStoreError: true,
  keyGenerator: (req: Request): string => req.ip ?? 'unknown',
  handler: (_req: Request, _res: Response, next: NextFunction): void => {
    next(new AppError('Too many requests, please try again later.', 429, 'RATE_LIMIT_EXCEEDED'));
  },
  store: new RedisStore({
    // ioredis call() resolves to Promise<unknown>; rate-limit-redis expects a narrower type
    sendCommand: (...args: string[]): Promise<boolean | number | string | (boolean | number | string)[]> =>
      redis.call(args[0] as string, ...args.slice(1)) as unknown as Promise<boolean | number | string | (boolean | number | string)[]>,
  }),
});
