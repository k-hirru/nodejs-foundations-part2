import type { Request, Response, NextFunction } from 'express';
import { PrismaClientKnownRequestError } from '@prisma/client/runtime/library';
import db from '../lib/db.js';
import { AppError } from '../errors/AppError.js';
import type { TBoardParams, TCreateBoardBody } from '../routes/boards.js';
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

export async function listBoards(
  _req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const boards = await db.board.findMany();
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
    const { name, ownerId } = req.body;
    const board = await db.board.create({ data: { name, ownerId } });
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
    const board = await db.board.findUnique({ where: { id } });
    if (board === null) {
      throw new AppError('Board not found', 404, 'BOARD_NOT_FOUND');
    }
    res.json({ success: true, data: board });
  } catch (err: unknown) {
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
    await db.board.delete({ where: { id } });
    res.status(204).send();
  } catch (err: unknown) {
    if (isP2025(err)) {
      next(new AppError('Board not found', 404, 'BOARD_NOT_FOUND'));
      return;
    }
    next(err);
  }
}
