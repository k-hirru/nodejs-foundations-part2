import { Router } from 'express';
import { z } from 'zod';
import { validateBody } from '../middleware/validate.js';
import {
  listBoards,
  createBoard,
  getBoard,
  updateBoard,
  deleteBoard,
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

export type TBoardParams     = z.infer<typeof boardParamsSchema>;
export type TCreateBoardBody = z.infer<typeof createBoardSchema>;
export type TUpdateBoardBody = z.infer<typeof updateBoardSchema>;

const router = Router();

router.get('/', listBoards);
router.post('/', validateBody(createBoardSchema), createBoard);
router.get('/:id', getBoard);
router.patch('/:id', validateBody(updateBoardSchema), updateBoard);
router.delete('/:id', deleteBoard);

export default router;
