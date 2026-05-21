import type { Request, Response, NextFunction } from 'express';
import { PrismaClientKnownRequestError } from '@prisma/client/runtime/library';
import db from '../lib/db.js';
import { AppError } from '../errors/AppError.js';
import type { TBoardParams, TCreateBoardBody, TUpdateBoardBody } from '../routes/boards.js';
import { boardParamsSchema } from '../routes/boards.js';

function parseBoardId(raw: unknown): string {
  const result = boardParamsSchema.safeParse(raw);
  if (!result.success) {
    throw new AppError('Invalid board ID', 400, 'INVALID_ID');
  }
  return result.data.id;
}

function isP2025(err: unknown): boolean {
  return err instanceof PrismaClientKnownRequestError && err.code === 'P2025';
}

export async function assertBoardOwner(boardId: string, userId: string) {
  const board = await db.board.findUnique({ where: { id: boardId } });
  if (board === null) throw new AppError('Board not found', 404, 'BOARD_NOT_FOUND');
  if (board.ownerId !== userId) throw new AppError('Forbidden', 403, 'FORBIDDEN');
  return board;
}

export async function listBoards(
  _req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { userId } = res.locals.user;
    const boards = await db.board.findMany({ where: { ownerId: userId } });
    res.json({ success: true, data: boards });
  } catch (err: unknown) {
    next(err);
  }
}

export async function createBoard(
  req: Request<Record<string, never>, unknown, TCreateBoardBody>,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { name } = req.body;
    const { userId } = res.locals.user;
    const board = await db.board.create({ data: { name, ownerId: userId } });
    res.status(201).json({ success: true, data: board });
  } catch (err: unknown) {
    next(err);
  }
}

export async function getBoard(
  req: Request<TBoardParams>,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const id = parseBoardId(req.params);
    const { userId } = res.locals.user;
    const board = await assertBoardOwner(id, userId);
    res.json({ success: true, data: board });
  } catch (err: unknown) {
    next(err);
  }
}

export async function updateBoard(
  req: Request<TBoardParams, unknown, TUpdateBoardBody>,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const id = parseBoardId(req.params);
    const { userId } = res.locals.user;
    const { name } = req.body;
    await assertBoardOwner(id, userId);
    const board = await db.board.update({ where: { id }, data: { name } });
    res.json({ success: true, data: board });
  } catch (err: unknown) {
    if (isP2025(err)) {
      next(new AppError('Board not found', 404, 'BOARD_NOT_FOUND'));
      return;
    }
    next(err);
  }
}

export async function deleteBoard(
  req: Request<TBoardParams>,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const id = parseBoardId(req.params);
    const { userId } = res.locals.user;
    await assertBoardOwner(id, userId);
    await db.$transaction(async (tx) => {
      await tx.task.deleteMany({ where: { boardId: id } });
      await tx.board.delete({ where: { id } });
    });
    res.status(204).send();
  } catch (err: unknown) {
    if (isP2025(err)) {
      next(new AppError('Board not found', 404, 'BOARD_NOT_FOUND'));
      return;
    }
    next(err);
  }
}
