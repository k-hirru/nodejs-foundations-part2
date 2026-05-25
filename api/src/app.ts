import express from 'express';
import type { Application, Request, Response } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { globalErrorHandler } from './errors/AppError.js';
import { authMiddleware } from './middleware/auth.js';
import { apiRateLimiter } from './middleware/rateLimiter.js';
import { httpLogger } from './middleware/httpLogger.js';
import db from './lib/db.js';
import { redis } from './lib/redis.js';
import authRouter from './routes/auth.js';
import tasksRouter from './routes/tasks.js';
import boardsRouter from './routes/boards.js';

const app: Application = express();

app.set('trust proxy', 1);
app.use(helmet());

const _corsOrigin = ((): string => {
  const origin = process.env['CORS_ORIGIN'];
  if (process.env['NODE_ENV'] === 'production') {
    if (!origin) {
      throw new Error(
        'CORS_ORIGIN environment variable is required in production. ' +
        'Set it to an allowed origin (e.g. https://example.com).',
      );
    }
    return origin;
  }
  return origin ?? '*';
})();
app.use(cors({ origin: _corsOrigin }));
app.use(express.json({ limit: '10kb' }));
app.use(httpLogger);

app.get('/health', (_req: Request, res: Response): void => {
  res.json({ success: true, message: 'OK' });
});

app.get('/ready', async (_req: Request, res: Response): Promise<void> => {
  try {
    await db.$queryRaw`SELECT 1`;
    await redis.ping();
    res.json({ success: true, message: 'OK' });
  } catch {
    res.status(503).json({ success: false, message: 'Service unavailable', code: 'NOT_READY' });
  }
});

app.use('/api/v1/auth',   authRouter);
app.use('/api/v1/tasks',  authMiddleware, apiRateLimiter, tasksRouter);
app.use('/api/v1/boards', authMiddleware, apiRateLimiter, boardsRouter);

app.use(globalErrorHandler);

export default app;
