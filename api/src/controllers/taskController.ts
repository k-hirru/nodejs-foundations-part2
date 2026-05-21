import type { Request, Response, NextFunction } from 'express';
import { PrismaClientKnownRequestError } from '@prisma/client/runtime/library';
import db from '../lib/db.js';
import { AppError } from '../errors/AppError.js';
import type { TTaskParams, TCreateTaskBody, TUpdateTaskBody } from '../routes/tasks.js';
import { taskParamsSchema } from '../routes/tasks.js';
import { assertBoardOwner } from './boardController.js';
import { publishTaskEvent } from '../lib/events.js';

function parseTaskId(raw: unknown): string {
  const result = taskParamsSchema.safeParse(raw);
  if (!result.success) {
    throw new AppError('Invalid task ID', 400, 'INVALID_ID');
  }
  return result.data.id;
}

function isP2025(err: unknown): boolean {
  return err instanceof PrismaClientKnownRequestError && err.code === 'P2025';
}

export async function getTask(
  req: Request<TTaskParams>,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const id = parseTaskId(req.params);
    const { userId } = res.locals.user;
    const task = await db.task.findUnique({ where: { id }, include: { board: true } });
    if (task === null) {
      throw new AppError('Task not found', 404, 'TASK_NOT_FOUND');
    }
    if (task.board.ownerId !== userId) {
      throw new AppError('Forbidden', 403, 'FORBIDDEN');
    }
    res.json({ success: true, data: task });
  } catch (err: unknown) {
    next(err);
  }
}

export async function createTask(
  req: Request<Record<string, never>, unknown, TCreateTaskBody>,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { title, description, priority, boardId } = req.body;
    const { userId } = res.locals.user;
    await assertBoardOwner(boardId, userId);
    const task = await db.$transaction(async (tx) => {
      const t = await tx.task.create({ data: { title, description, priority, boardId } });
      await tx.auditLog.create({
        data: { userId, action: 'CREATE', entity: 'Task', entityId: t.id },
      });
      return t;
    });
    void publishTaskEvent({ taskId: task.id, action: 'CREATE', userId, payload: { title, description, priority, boardId } });
    res.status(201).json({ success: true, data: task });
  } catch (err: unknown) {
    next(err);
  }
}

export async function updateTask(
  req: Request<TTaskParams, unknown, TUpdateTaskBody>,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const id = parseTaskId(req.params);
    const { title, priority } = req.body;
    const { userId } = res.locals.user;
    const existing = await db.task.findUnique({ where: { id }, include: { board: true } });
    if (existing === null) {
      throw new AppError('Task not found', 404, 'TASK_NOT_FOUND');
    }
    if (existing.board.ownerId !== userId) {
      throw new AppError('Forbidden', 403, 'FORBIDDEN');
    }
    const task = await db.$transaction(async (tx) => {
      const t = await tx.task.update({ where: { id }, data: { title, priority } });
      await tx.auditLog.create({
        data: { userId, action: 'UPDATE', entity: 'Task', entityId: t.id },
      });
      return t;
    });
    void publishTaskEvent({ taskId: task.id, action: 'UPDATE', userId, payload: { title, priority } });
    res.json({ success: true, data: task });
  } catch (err: unknown) {
    if (isP2025(err)) {
      next(new AppError('Task not found', 404, 'TASK_NOT_FOUND'));
      return;
    }
    next(err);
  }
}

export async function deleteTask(
  req: Request<TTaskParams>,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const id = parseTaskId(req.params);
    const { userId } = res.locals.user;
    const existing = await db.task.findUnique({ where: { id }, include: { board: true } });
    if (existing === null) {
      throw new AppError('Task not found', 404, 'TASK_NOT_FOUND');
    }
    if (existing.board.ownerId !== userId) {
      throw new AppError('Forbidden', 403, 'FORBIDDEN');
    }
    await db.$transaction(async (tx) => {
      await tx.task.delete({ where: { id } });
      await tx.auditLog.create({
        data: { userId, action: 'DELETE', entity: 'Task', entityId: id },
      });
    });
    void publishTaskEvent({ taskId: id, action: 'DELETE', userId, payload: { id } });
    res.status(204).send();
  } catch (err: unknown) {
    if (isP2025(err)) {
      next(new AppError('Task not found', 404, 'TASK_NOT_FOUND'));
      return;
    }
    next(err);
  }
}
