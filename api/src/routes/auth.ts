import { Router } from 'express';
import { z } from 'zod';
import { validateBody } from '../middleware/validate.js';
import { register, login, refresh, logout } from '../controllers/authController.js';
import { authRateLimiter, loginRateLimiter } from '../middleware/rateLimiter.js';

export const registerSchema = z.object({
  email:    z.string().email('Invalid email'),
  password: z.string().min(8, 'Password must be at least 8 characters').max(72, 'Password must be 72 characters or fewer'),
});

export const loginSchema = z.object({
  email:    z.string().email('Invalid email'),
  password: z.string().min(1, 'Password is required').max(72, 'Password too long'),
});

export const refreshSchema = z.object({
  refreshToken: z.string().min(1, 'Refresh token is required'),
});

export const logoutSchema = z.object({
  refreshToken: z.string().min(1, 'Refresh token is required'),
});

export type TRegisterBody = z.infer<typeof registerSchema>;
export type TLoginBody    = z.infer<typeof loginSchema>;
export type TRefreshBody  = z.infer<typeof refreshSchema>;
export type TLogoutBody   = z.infer<typeof logoutSchema>;

const router = Router();

router.post('/register', authRateLimiter,  validateBody(registerSchema), register);
router.post('/login',    loginRateLimiter, validateBody(loginSchema),    login);
router.post('/refresh',  authRateLimiter,  validateBody(refreshSchema),  refresh);
router.post('/logout',   authRateLimiter,  validateBody(logoutSchema),   logout);

export default router;
