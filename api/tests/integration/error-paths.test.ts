import { PrismaClientKnownRequestError } from '@prisma/client/runtime/library';
import { api, db } from './helpers/client.js';
import { registerAndLogin } from './helpers/auth.js';
import { cleanDatabase } from './helpers/db.js';
import { redis } from '../../src/lib/redis.js';

function makeP2025(): PrismaClientKnownRequestError {
  return new PrismaClientKnownRequestError('Record to delete does not exist.', {
    code: 'P2025',
    clientVersion: '5.22.0',
  });
}

beforeAll(async () => {
  await cleanDatabase();
});

afterAll(async () => {
  await db.$disconnect();
});

afterEach(() => {
  jest.restoreAllMocks();
});

// ─── authController — generic error paths ────────────────────────────────────

describe('authController — unexpected errors propagate as 500', () => {
  it('returns 500 when db.user.create throws on register', async () => {
    jest.spyOn(db.user as any, 'create').mockImplementationOnce(async () => {
      throw new Error('DB connection lost');
    });
    const res = await api
      .post('/api/v1/auth/register')
      .send({ email: 'err-reg@example.com', password: 'password123' });

    expect(res.status).toBe(500);
    expect(res.body.success).toBe(false);
  });

  it('returns 500 when db.user.findUnique throws on login', async () => {
    jest.spyOn(db.user as any, 'findUnique').mockImplementationOnce(async () => {
      throw new Error('DB connection lost');
    });
    const res = await api
      .post('/api/v1/auth/login')
      .send({ email: 'err-login@example.com', password: 'password123' });

    expect(res.status).toBe(500);
    expect(res.body.success).toBe(false);
  });

  it('returns 500 when redis.getdel throws on refresh', async () => {
    const { refreshToken } = await registerAndLogin('err-refresh@example.com');
    jest.spyOn(redis as any, 'getdel').mockImplementationOnce(async () => {
      throw new Error('Redis connection lost');
    });
    const res = await api
      .post('/api/v1/auth/refresh')
      .send({ refreshToken });

    expect(res.status).toBe(500);
    expect(res.body.success).toBe(false);
  });

  it('returns 500 when redis.del throws on logout', async () => {
    const { refreshToken } = await registerAndLogin('err-logout@example.com');
    jest.spyOn(redis as any, 'del').mockImplementationOnce(async () => {
      throw new Error('Redis connection lost');
    });
    const res = await api
      .post('/api/v1/auth/logout')
      .send({ refreshToken });

    expect(res.status).toBe(500);
    expect(res.body.success).toBe(false);
  });
});

// ─── boardController — generic error paths ───────────────────────────────────

describe('boardController — unexpected errors propagate as 500', () => {
  let token: string;

  beforeAll(async () => {
    ({ accessToken: token } = await registerAndLogin('err-board@example.com'));
  });

  it('returns 500 when db.board.findMany throws on listBoards', async () => {
    jest.spyOn(db.board as any, 'findMany').mockImplementationOnce(async () => {
      throw new Error('DB connection lost');
    });
    const res = await api
      .get('/api/v1/boards')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(500);
    expect(res.body.success).toBe(false);
  });

  it('returns 500 when db.board.create throws on createBoard', async () => {
    jest.spyOn(db.board as any, 'create').mockImplementationOnce(async () => {
      throw new Error('DB connection lost');
    });
    const res = await api
      .post('/api/v1/boards')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Error Board' });

    expect(res.status).toBe(500);
    expect(res.body.success).toBe(false);
  });
});

// ─── boardController — P2025 race-condition paths ────────────────────────────

describe('boardController — P2025 race-condition paths return 404', () => {
  let token: string;
  let boardId: string;

  beforeAll(async () => {
    ({ accessToken: token } = await registerAndLogin('p2025-board@example.com'));
    const res = await api
      .post('/api/v1/boards')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'P2025 Board' });
    boardId = res.body.data.id as string;
  });

  it('returns 404 BOARD_NOT_FOUND when db.board.update throws P2025 (concurrent delete race)', async () => {
    // assertBoardOwner uses db.board.findUnique (not mocked) — board still in DB.
    // db.board.update is mocked to simulate a TOCTOU window where the board was
    // deleted between the ownership check and the update call.
    jest.spyOn(db.board as any, 'update').mockImplementationOnce(async () => {
      throw makeP2025();
    });
    const res = await api
      .patch(`/api/v1/boards/${boardId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Race Update' });

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('BOARD_NOT_FOUND');
  });

  it('returns 404 BOARD_NOT_FOUND when $transaction throws P2025 on deleteBoard (concurrent delete race)', async () => {
    // assertBoardOwner succeeds (board still in DB — update test did not mutate it).
    // $transaction is mocked to simulate the TOCTOU window inside the transaction body.
    jest.spyOn(db as any, '$transaction').mockImplementationOnce(async () => {
      throw makeP2025();
    });
    const res = await api
      .delete(`/api/v1/boards/${boardId}`)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('BOARD_NOT_FOUND');
  });
});

// ─── taskController — P2025 race-condition paths ─────────────────────────────

describe('taskController — P2025 race-condition paths return 404', () => {
  let token: string;
  let taskId: string;

  beforeAll(async () => {
    ({ accessToken: token } = await registerAndLogin('p2025-task@example.com'));
    const board = await api
      .post('/api/v1/boards')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'P2025 Task Board' });
    const boardId = board.body.data.id as string;

    const task = await api
      .post('/api/v1/tasks')
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'P2025 Task', priority: 'LOW', boardId });
    taskId = task.body.data.id as string;
  });

  it('returns 404 TASK_NOT_FOUND when $transaction throws P2025 on updateTask (concurrent delete race)', async () => {
    // db.task.findUnique (not mocked) succeeds — task still in DB.
    // $transaction is mocked to simulate a TOCTOU window where the task was
    // deleted between the ownership check and the transaction.
    jest.spyOn(db as any, '$transaction').mockImplementationOnce(async () => {
      throw makeP2025();
    });
    const res = await api
      .patch(`/api/v1/tasks/${taskId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'Race Update' });

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('TASK_NOT_FOUND');
  });

  it('returns 404 TASK_NOT_FOUND when $transaction throws P2025 on deleteTask (concurrent delete race)', async () => {
    // db.task.findUnique (not mocked) succeeds — task still in DB.
    jest.spyOn(db as any, '$transaction').mockImplementationOnce(async () => {
      throw makeP2025();
    });
    const res = await api
      .delete(`/api/v1/tasks/${taskId}`)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('TASK_NOT_FOUND');
  });
});
