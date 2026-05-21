import type { Request, Response, NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import { PrismaClientKnownRequestError } from '@prisma/client/runtime/library';
import db from '../lib/db.js';
import { redis } from '../lib/redis.js';
import { AppError } from '../errors/AppError.js';
import { signToken, signRefreshToken, verifyRefreshToken } from '../lib/jwt.js';
import type { TRegisterBody, TLoginBody, TRefreshBody, TLogoutBody } from '../routes/auth.js';

const SALT_ROUNDS = 12;
const REFRESH_TTL_SECONDS = 60 * 60 * 24 * 7;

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
    const user = await db.user.findUnique({ where: { email } });
    if (user === null || !(await bcrypt.compare(password, user.password))) {
      next(new AppError('Invalid credentials', 401, 'INVALID_CREDENTIALS'));
      return;
    }
    const tokenId = crypto.randomUUID();
    const accessToken = signToken({ userId: user.id, email: user.email });
    const refreshToken = signRefreshToken({ userId: user.id, email: user.email, tokenId });
    await storeRefreshToken(user.id, tokenId);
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
    res.status(204).send();
  } catch (err: unknown) {
    next(err);
  }
}
