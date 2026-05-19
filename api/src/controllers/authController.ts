import type { Request, Response, NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import { PrismaClientKnownRequestError } from '@prisma/client/runtime/library';
import db from '../lib/db.js';
import { AppError } from '../errors/AppError.js';
import { signToken } from '../lib/jwt.js';
import type { TRegisterBody, TLoginBody } from '../routes/auth.js';

const SALT_ROUNDS = 12;

export async function register(
  req: Request<Record<string, never>, unknown, TRegisterBody>,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { email, password } = req.body;
    const hashed = await bcrypt.hash(password, SALT_ROUNDS);
    const user = await db.user.create({ data: { email, password: hashed } });
    const accessToken = signToken({ userId: user.id, email: user.email });
    res.status(201).json({ success: true, data: { accessToken } });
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
    const accessToken = signToken({ userId: user.id, email: user.email });
    res.json({ success: true, data: { accessToken } });
  } catch (err: unknown) {
    next(err);
  }
}
