import { Router } from 'express';
import { z } from 'zod';
import { validateBody, validateQuery } from '../middleware/validate.js';
import {
  listBoards,
  createBoard,
  getBoard,
  updateBoard,
  deleteBoard,
  listTasks,
} from '../controllers/boardController.js';

export const boardParamsSchema = z.object({
  id: z.string().uuid('Invalid board ID'),
});

export const createBoardSchema = z.object({
  name: z.string().min(1, 'Name is required'),
});

export const updateBoardSchema = z.object({
  name: z.string().min(1, 'Name is required'),
});

export const listBoardsQuerySchema = z.object({
  page:     z.coerce.number().int().min(1, 'page must be at least 1').default(1),
  pageSize: z.coerce.number().int().min(1, 'pageSize must be between 1 and 100').max(100, 'pageSize must be between 1 and 100').default(20),
});

export const listTasksQuerySchema = z.object({
  cursor: z.string().uuid('cursor must be a valid UUID').optional(),
  limit:  z.coerce.number().int().min(1, 'limit must be between 1 and 100').max(100, 'limit must be between 1 and 100').default(20),
});

export type TBoardParams     = z.infer<typeof boardParamsSchema>;
export type TCreateBoardBody = z.infer<typeof createBoardSchema>;
export type TUpdateBoardBody = z.infer<typeof updateBoardSchema>;
export type TListBoardsQuery = z.infer<typeof listBoardsQuerySchema>;
export type TListTasksQuery  = z.infer<typeof listTasksQuerySchema>;

const router = Router();

router.get('/', validateQuery(listBoardsQuerySchema), listBoards);
router.post('/', validateBody(createBoardSchema), createBoard);
router.get('/:id', getBoard);
router.patch('/:id', validateBody(updateBoardSchema), updateBoard);
router.delete('/:id', deleteBoard);
router.get('/:id/tasks', validateQuery(listTasksQuerySchema), listTasks);

export default router;
