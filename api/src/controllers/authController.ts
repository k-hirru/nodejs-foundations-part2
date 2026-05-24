import type { Request, Response, NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import { PrismaClientKnownRequestError } from '@prisma/client/runtime/library';
import db from '../lib/db.js';
import { redis } from '../lib/redis.js';
import { AppError } from '../errors/AppError.js';
import { signToken, signRefreshToken, verifyRefreshToken } from '../lib/jwt.js';
import logger from '../lib/logger.js';
import type { TRegisterBody, TLoginBody, TRefreshBody, TLogoutBody } from '../routes/auth.js';

const SALT_ROUNDS        = 12;
const REFRESH_TTL_SECONDS = 60 * 60 * 24 * 7;
const LOCKOUT_PREFIX     = 'lockout:';
const LOCKOUT_TTL        = 900;   // 15 min in seconds
const MAX_LOGIN_FAILURES = 5;

async function storeRefreshToken(userId: string, tokenId: string): Promise<void> {
  await redis.set(`refresh:${userId}:${tokenId}`, '1', 'EX', REFRESH_TTL_SECONDS);
}

export async function register(
  req: Request<Record<string, never>, unknown, TRegisterBody>,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { email, password } = req.body;
    const hashed = await bcrypt.hash(password, SALT_ROUNDS);
    const user = await db.user.create({ data: { email, password: hashed } });
    const tokenId = crypto.randomUUID();
    const accessToken = signToken({ userId: user.id, email: user.email });
    const refreshToken = signRefreshToken({ userId: user.id, email: user.email, tokenId });
    await storeRefreshToken(user.id, tokenId);
    logger.info({ msg: 'user registered', userId: user.id });
    res.status(201).json({ success: true, data: { accessToken, refreshToken } });
  } catch (err: unknown) {
    if (err instanceof PrismaClientKnownRequestError && err.code === 'P2002') {
      next(new AppError('Email already in use', 409, 'EMAIL_TAKEN'));
      return;
    }
    next(err);
  }
}

export async function login(
  req: Request<Record<string, never>, unknown, TLoginBody>,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { email, password } = req.body;

    const lockKey  = `${LOCKOUT_PREFIX}${email}`;
    const failures = await redis.get(lockKey);
    if (failures !== null && parseInt(failures, 10) >= MAX_LOGIN_FAILURES) {
      next(new AppError('Account temporarily locked. Try again later.', 429, 'ACCOUNT_LOCKED'));
      return;
    }

    const user = await db.user.findUnique({ where: { email } });
    if (user === null || !(await bcrypt.compare(password, user.password))) {
      // Increment failure counter; only set TTL on first failure (NX) to keep a fixed window.
      // del-then-incr race on successful login is acceptable: worst case is one extra lockout cycle.
      await redis.pipeline().incr(lockKey).expire(lockKey, LOCKOUT_TTL, 'NX').exec();
      logger.warn({ msg: 'login failed' });
      next(new AppError('Invalid credentials', 401, 'INVALID_CREDENTIALS'));
      return;
    }

    await redis.del(lockKey);
    const tokenId = crypto.randomUUID();
    const accessToken = signToken({ userId: user.id, email: user.email });
    const refreshToken = signRefreshToken({ userId: user.id, email: user.email, tokenId });
    await storeRefreshToken(user.id, tokenId);
    logger.info({ msg: 'login success', userId: user.id });
    res.json({ success: true, data: { accessToken, refreshToken } });
  } catch (err: unknown) {
    next(err);
  }
}

export async function refresh(
  req: Request<Record<string, never>, unknown, TRefreshBody>,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    let payload;
    try {
      payload = verifyRefreshToken(req.body.refreshToken);
    } catch {
      next(new AppError('Invalid or expired refresh token', 401, 'INVALID_REFRESH_TOKEN'));
      return;
    }
    const { userId, email, tokenId } = payload;
    const stored = await redis.getdel(`refresh:${userId}:${tokenId}`);
    if (stored === null) {
      next(new AppError('Refresh token not found or already used', 401, 'INVALID_REFRESH_TOKEN'));
      return;
    }
    const newTokenId = crypto.randomUUID();
    const accessToken = signToken({ userId, email });
    const refreshToken = signRefreshToken({ userId, email, tokenId: newTokenId });
    await storeRefreshToken(userId, newTokenId);
    logger.info({ msg: 'token refreshed', userId });
    res.json({ success: true, data: { accessToken, refreshToken } });
  } catch (err: unknown) {
    next(err);
  }
}

export async function logout(
  req: Request<Record<string, never>, unknown, TLogoutBody>,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    let payload;
    try {
      payload = verifyRefreshToken(req.body.refreshToken);
    } catch {
      next(new AppError('Invalid or expired refresh token', 401, 'INVALID_REFRESH_TOKEN'));
      return;
    }
    const { userId, tokenId } = payload;
    await redis.del(`refresh:${userId}:${tokenId}`);
    logger.info({ msg: 'logout', userId });
    res.status(204).send();
  } catch (err: unknown) {
    next(err);
  }
}
