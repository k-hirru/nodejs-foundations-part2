import { Router } from 'express';
import { z } from 'zod';
import { validateBody } from '../middleware/validate.js';
import { register, login } from '../controllers/authController.js';
import { authRateLimiter } from '../middleware/rateLimiter.js';

export const registerSchema = z.object({
  email:    z.string().email('Invalid email'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
});

export const loginSchema = z.object({
  email:    z.string().email('Invalid email'),
  password: z.string().min(1, 'Password is required'),
});

export type TRegisterBody = z.infer<typeof registerSchema>;
export type TLoginBody    = z.infer<typeof loginSchema>;

const router = Router();

router.post('/register', authRateLimiter, validateBody(registerSchema), register);
router.post('/login',    authRateLimiter, validateBody(loginSchema),    login);

export default router;
