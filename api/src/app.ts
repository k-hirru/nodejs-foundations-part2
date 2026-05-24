import express from 'express';
import type { Application, Request, Response } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { globalErrorHandler } from './errors/AppError.js';
import { authMiddleware } from './middleware/auth.js';
import { apiRateLimiter } from './middleware/rateLimiter.js';
import authRouter from './routes/auth.js';
import tasksRouter from './routes/tasks.js';
import boardsRouter from './routes/boards.js';

const app: Application = express();

app.set('trust proxy', 1);
app.use(helmet());
app.use(cors({ origin: process.env['CORS_ORIGIN'] ?? '*' }));
app.use(express.json({ limit: '10kb' }));

app.get('/health', (_req: Request, res: Response): void => {
  res.json({ success: true, message: 'OK' });
});

app.use('/api/v1/auth',   authRouter);
app.use('/api/v1/tasks',  authMiddleware, apiRateLimiter, tasksRouter);
app.use('/api/v1/boards', authMiddleware, apiRateLimiter, boardsRouter);

app.use(globalErrorHandler);

export default app;
