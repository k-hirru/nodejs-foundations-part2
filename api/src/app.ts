import express from 'express';
import type { Application, Request, Response } from 'express';
import { globalErrorHandler } from './errors/AppError.js';
import { authMiddleware } from './middleware/auth.js';
import authRouter from './routes/auth.js';
import tasksRouter from './routes/tasks.js';
import boardsRouter from './routes/boards.js';

const app: Application = express();

app.use(express.json());
app.set('trust proxy', 1);

app.get('/health', (_req: Request, res: Response): void => {
  res.json({ success: true, message: 'OK' });
});

app.use('/api/v1/auth',   authRouter);
app.use('/api/v1/tasks',  authMiddleware, tasksRouter);
app.use('/api/v1/boards', authMiddleware, boardsRouter);

app.use(globalErrorHandler);

export default app;
