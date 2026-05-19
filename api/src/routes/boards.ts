import { Router } from 'express';
import { z } from 'zod';
import { validateBody } from '../middleware/validate.js';
import {
  listBoards,
  createBoard,
  getBoard,
  deleteBoard,
} from '../controllers/boardController.js';

export const boardParamsSchema = z.object({
  id: z.string().uuid('Invalid board ID'),
});

export const createBoardSchema = z.object({
  name:    z.string().min(1, 'Name is required'),
  ownerId: z.string().uuid('Invalid owner ID'),
});

export type TBoardParams     = z.infer<typeof boardParamsSchema>;
export type TCreateBoardBody = z.infer<typeof createBoardSchema>;

const router = Router();

router.get('/', listBoards);
router.post('/', validateBody(createBoardSchema), createBoard);
router.get('/:id', getBoard);
router.delete('/:id', deleteBoard);

export default router;
