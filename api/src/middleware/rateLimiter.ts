import { rateLimit } from 'express-rate-limit';
import { RedisStore } from 'rate-limit-redis';
import type { Request, Response, NextFunction } from 'express';
import { AppError } from '../errors/AppError.js';
import { redis } from '../lib/redis.js';
import logger from '../lib/logger.js';

type SendCommand = (...args: string[]) => Promise<boolean | number | string | (boolean | number | string)[]>;

function makeRedisStore(prefix: string): RedisStore {
  const sendCommand: SendCommand = (...args) =>
    redis.call(args[0] as string, ...args.slice(1)) as unknown as ReturnType<SendCommand>;
  return new RedisStore({ sendCommand, prefix });
}

export const authRateLimiter = rateLimit({
  windowMs: 900_000,
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  // when Redis is unavailable, pass requests through rather than returning 500
  passOnStoreError: true,
  keyGenerator: (req: Request): string => {
    /* istanbul ignore next: Express always sets req.ip; fallback exists for TypeScript strictness only */
    return req.ip ?? 'unknown';
  },
  handler: (_req: Request, _res: Response, next: NextFunction): void => {
    next(new AppError('Too many requests, please try again later.', 429, 'RATE_LIMIT_EXCEEDED'));
  },
  store: makeRedisStore('rl:auth:'),
});

export const loginRateLimiter = rateLimit({
  windowMs: 900_000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  passOnStoreError: true,
  keyGenerator: (req: Request): string => {
    /* istanbul ignore next: Express always sets req.ip; fallback exists for TypeScript strictness only */
    return req.ip ?? 'unknown';
  },
  handler: (_req: Request, _res: Response, next: NextFunction): void => {
    next(new AppError('Too many login attempts, please try again later.', 429, 'RATE_LIMIT_EXCEEDED'));
  },
  store: makeRedisStore('rl:login:'),
});

export const apiRateLimiter = rateLimit({
  windowMs: 900_000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  passOnStoreError: true,
  keyGenerator: (_req: Request, res: Response): string => {
    const userId = (res.locals['user'] as { userId?: string } | undefined)?.userId;
    // authMiddleware always sets res.locals.user before apiRateLimiter runs;
    // this fallback is unreachable in the configured middleware stack.
    /* istanbul ignore next */
    if (userId === undefined) {
      logger.warn({ msg: 'apiRateLimiter: res.locals.user.userId missing, falling back to IP', ip: _req.ip });
      return _req.ip ?? 'unknown';
    }
    return userId;
  },
  handler: (_req: Request, _res: Response, next: NextFunction): void => {
    next(new AppError('Too many requests, please try again later.', 429, 'RATE_LIMIT_EXCEEDED'));
  },
  store: makeRedisStore('rl:api:'),
});
