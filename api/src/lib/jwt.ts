import jwt, { type SignOptions } from 'jsonwebtoken';
import { AppError } from '../errors/AppError.js';
import type { IUserPayload } from '../types/auth.js';

function getSecret(): string {
  const secret = process.env['JWT_SECRET'];
  if (!secret) throw new AppError('JWT_SECRET not configured', 500, 'INTERNAL_ERROR');
  return secret;
}

export function signToken(payload: Omit<IUserPayload, 'iat' | 'exp'>): string {
  // @types/jsonwebtoken uses a branded StringValue; env var is always a valid ms string
  const expiresIn = (process.env['JWT_EXPIRES_IN'] ?? '7d') as unknown as SignOptions['expiresIn'];
  return jwt.sign(payload, getSecret(), { expiresIn });
}

export function verifyToken(token: string): IUserPayload {
  // jwt.verify returns string | JwtPayload; our tokens are always objects
  return jwt.verify(token, getSecret()) as unknown as IUserPayload;
}
