import { api, db } from './helpers/client.js';
import { registerAndLogin } from './helpers/auth.js';
import { cleanDatabase } from './helpers/db.js';

let tokenA: string;
let tokenB: string;
let boardIdA: string;
let boardIdB: string;
let taskId: string;

beforeAll(async () => {
  await cleanDatabase();
  const a = await registerAndLogin('task-usera@example.com');
  const b = await registerAndLogin('task-userb@example.com');
  tokenA = a.accessToken;
  tokenB = b.accessToken;

  const boardA = await api
    .post('/api/v1/boards')
    .set('Authorization', `Bearer ${tokenA}`)
    .send({ name: 'Board A' });
  boardIdA = boardA.body.data.id as string;

  const boardB = await api
    .post('/api/v1/boards')
    .set('Authorization', `Bearer ${tokenB}`)
    .send({ name: 'Board B' });
  boardIdB = boardB.body.data.id as string;

  // Create a fixture task on User A's board
  const task = await api
    .post('/api/v1/tasks')
    .set('Authorization', `Bearer ${tokenA}`)
    .send({ title: 'Fixture Task', priority: 'MEDIUM', boardId: boardIdA });
  taskId = task.body.data.id as string;
});

afterAll(async () => {
  await db.$disconnect();
});

// ─── POST /api/v1/tasks ──────────────────────────────────────────────────────

describe('POST /api/v1/tasks', () => {
  it('returns 201 with created task on valid payload', async () => {
    const res = await api
      .post('/api/v1/tasks')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ title: 'New Task', description: 'Details', priority: 'HIGH', boardId: boardIdA });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toMatchObject({
      id: expect.any(String),
      title: 'New Task',
      description: 'Details',
      status: 'TODO',
      priority: 'HIGH',
      boardId: boardIdA,
    });
  });

  it('returns 201 without optional description', async () => {
    const res = await api
      .post('/api/v1/tasks')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ title: 'Minimal Task', priority: 'LOW', boardId: boardIdA });

    expect(res.status).toBe(201);
    expect(res.body.data.title).toBe('Minimal Task');
  });

  it('returns 422 VALIDATION_ERROR when title is missing', async () => {
    const res = await api
      .post('/api/v1/tasks')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ priority: 'LOW', boardId: boardIdA });

    expect(res.status).toBe(422);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  it('returns 422 VALIDATION_ERROR when priority is invalid', async () => {
    const res = await api
      .post('/api/v1/tasks')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ title: 'Bad Task', priority: 'URGENT', boardId: boardIdA });

    expect(res.status).toBe(422);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  it('returns 403 FORBIDDEN when creating task on another user board', async () => {
    const res = await api
      .post('/api/v1/tasks')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ title: 'Sneaky Task', priority: 'LOW', boardId: boardIdB });

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('FORBIDDEN');
  });

  it('returns 404 BOARD_NOT_FOUND when boardId does not exist', async () => {
    const res = await api
      .post('/api/v1/tasks')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ title: 'Ghost Task', priority: 'LOW', boardId: '00000000-0000-0000-0000-000000000000' });

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('BOARD_NOT_FOUND');
  });

  it('returns 401 UNAUTHORIZED without token', async () => {
    const res = await api
      .post('/api/v1/tasks')
      .send({ title: 'Ghost Task', priority: 'LOW', boardId: boardIdA });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('UNAUTHORIZED');
  });
});

// ─── GET /api/v1/tasks/:id ───────────────────────────────────────────────────

describe('GET /api/v1/tasks/:id', () => {
  it('returns 200 with task and board for owner', async () => {
    const res = await api
      .get(`/api/v1/tasks/${taskId}`)
      .set('Authorization', `Bearer ${tokenA}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toMatchObject({
      id: taskId,
      title: 'Fixture Task',
      board: { id: boardIdA },
    });
  });

  it('returns 404 TASK_NOT_FOUND for non-existent UUID', async () => {
    const res = await api
      .get('/api/v1/tasks/00000000-0000-0000-0000-000000000000')
      .set('Authorization', `Bearer ${tokenA}`);

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('TASK_NOT_FOUND');
  });

  it('returns 403 FORBIDDEN when User B accesses User A task', async () => {
    const res = await api
      .get(`/api/v1/tasks/${taskId}`)
      .set('Authorization', `Bearer ${tokenB}`);

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('FORBIDDEN');
  });

  it('returns 400 INVALID_ID for a non-UUID path param', async () => {
    const res = await api
      .get('/api/v1/tasks/not-a-uuid')
      .set('Authorization', `Bearer ${tokenA}`);

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('INVALID_ID');
  });

  it('returns 401 UNAUTHORIZED without token', async () => {
    const res = await api.get(`/api/v1/tasks/${taskId}`);

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('UNAUTHORIZED');
  });
});

// ─── PATCH /api/v1/tasks/:id ─────────────────────────────────────────────────

describe('PATCH /api/v1/tasks/:id', () => {
  it('returns 200 with updated title', async () => {
    const res = await api
      .patch(`/api/v1/tasks/${taskId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ title: 'Updated Title' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.title).toBe('Updated Title');
  });

  it('returns 200 with updated priority', async () => {
    const res = await api
      .patch(`/api/v1/tasks/${taskId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ priority: 'HIGH' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.priority).toBe('HIGH');
  });

  it('returns 404 TASK_NOT_FOUND for non-existent UUID', async () => {
    const res = await api
      .patch('/api/v1/tasks/00000000-0000-0000-0000-000000000000')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ title: 'Ghost Update' });

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('TASK_NOT_FOUND');
  });

  it('returns 403 FORBIDDEN when User B updates User A task', async () => {
    const res = await api
      .patch(`/api/v1/tasks/${taskId}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ title: 'Hijacked' });

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('FORBIDDEN');
  });

  it('returns 422 VALIDATION_ERROR when title is an empty string', async () => {
    const res = await api
      .patch(`/api/v1/tasks/${taskId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ title: '' });

    expect(res.status).toBe(422);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  it('returns 400 INVALID_ID for a non-UUID path param', async () => {
    const res = await api
      .patch('/api/v1/tasks/not-a-uuid')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ title: 'Bad Param' });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('INVALID_ID');
  });

  it('returns 401 UNAUTHORIZED without token', async () => {
    const res = await api
      .patch(`/api/v1/tasks/${taskId}`)
      .send({ title: 'No Auth' });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('UNAUTHORIZED');
  });
});

// ─── DELETE /api/v1/tasks/:id ────────────────────────────────────────────────

describe('DELETE /api/v1/tasks/:id', () => {
  let deleteTaskId: string;

  beforeAll(async () => {
    const res = await api
      .post('/api/v1/tasks')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ title: 'Task To Delete', priority: 'LOW', boardId: boardIdA });
    deleteTaskId = res.body.data.id as string;
  });

  it('returns 204 when owner deletes a task', async () => {
    const res = await api
      .delete(`/api/v1/tasks/${deleteTaskId}`)
      .set('Authorization', `Bearer ${tokenA}`);

    expect(res.status).toBe(204);
    expect(res.text).toBe('');
  });

  it('returns 404 TASK_NOT_FOUND for already-deleted task', async () => {
    const res = await api
      .delete(`/api/v1/tasks/${deleteTaskId}`)
      .set('Authorization', `Bearer ${tokenA}`);

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('TASK_NOT_FOUND');
  });

  it('returns 403 FORBIDDEN when User B deletes User A task', async () => {
    const res = await api
      .delete(`/api/v1/tasks/${taskId}`)
      .set('Authorization', `Bearer ${tokenB}`);

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('FORBIDDEN');
  });

  it('returns 400 INVALID_ID for a non-UUID path param', async () => {
    const res = await api
      .delete('/api/v1/tasks/not-a-uuid')
      .set('Authorization', `Bearer ${tokenA}`);

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('INVALID_ID');
  });

  it('returns 401 UNAUTHORIZED without token', async () => {
    const res = await api.delete(`/api/v1/tasks/${taskId}`);

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('UNAUTHORIZED');
  });
});

// ─── GET /api/v1/boards/:id/tasks — cursor pagination ────────────────────────

describe('GET /api/v1/boards/:id/tasks — cursor pagination', () => {
  let paginToken: string;
  let paginBoardId: string;

  beforeAll(async () => {
    const user = await registerAndLogin('tasks-paginate@example.com');
    paginToken = user.accessToken;
    const boardRes = await api
      .post('/api/v1/boards')
      .set('Authorization', `Bearer ${paginToken}`)
      .send({ name: 'Paginate Board' });
    paginBoardId = boardRes.body.data.id as string;
    for (const title of ['Task Alpha', 'Task Beta', 'Task Gamma']) {
      await api
        .post('/api/v1/tasks')
        .set('Authorization', `Bearer ${paginToken}`)
        .send({ title, priority: 'MEDIUM', boardId: paginBoardId });
    }
  });

  it('returns first page with default limit and nextCursor null when fewer than limit tasks', async () => {
    const res = await api
      .get(`/api/v1/boards/${paginBoardId}/tasks`)
      .set('Authorization', `Bearer ${paginToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.data).toHaveLength(3);
    expect(res.body.pagination.nextCursor).toBeNull();
  });

  it('limit=1 returns one task and a non-null nextCursor', async () => {
    const res = await api
      .get(`/api/v1/boards/${paginBoardId}/tasks?limit=1`)
      .set('Authorization', `Bearer ${paginToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(typeof res.body.pagination.nextCursor).toBe('string');
  });

  it('cursor from first page returns second page', async () => {
    const page1 = await api
      .get(`/api/v1/boards/${paginBoardId}/tasks?limit=1`)
      .set('Authorization', `Bearer ${paginToken}`);
    const cursor = page1.body.pagination.nextCursor as string;

    const page2 = await api
      .get(`/api/v1/boards/${paginBoardId}/tasks?limit=1&cursor=${cursor}`)
      .set('Authorization', `Bearer ${paginToken}`);

    expect(page2.status).toBe(200);
    expect(page2.body.data).toHaveLength(1);
    expect(page2.body.data[0].id).not.toBe(page1.body.data[0].id);
  });

  it('traverses all 3 tasks via limit=1 with no duplicates, final nextCursor is null', async () => {
    const ids: string[] = [];
    let cursor: string | null = null;

    for (let i = 0; i < 3; i++) {
      const url = cursor
        ? `/api/v1/boards/${paginBoardId}/tasks?limit=1&cursor=${cursor}`
        : `/api/v1/boards/${paginBoardId}/tasks?limit=1`;
      const res = await api.get(url).set('Authorization', `Bearer ${paginToken}`);
      expect(res.status).toBe(200);
      ids.push(res.body.data[0].id as string);
      cursor = res.body.pagination.nextCursor as string | null;
    }

    expect(cursor).toBeNull();
    expect(new Set(ids).size).toBe(3);
  });

  it('returns 403 FORBIDDEN when another user tries to paginate tasks', async () => {
    const res = await api
      .get(`/api/v1/boards/${paginBoardId}/tasks`)
      .set('Authorization', `Bearer ${tokenB}`);

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('FORBIDDEN');
  });

  it('returns 422 VALIDATION_ERROR when cursor is not a UUID', async () => {
    const res = await api
      .get(`/api/v1/boards/${paginBoardId}/tasks?cursor=not-a-uuid`)
      .set('Authorization', `Bearer ${paginToken}`);

    expect(res.status).toBe(422);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  it('returns 422 VALIDATION_ERROR when limit=200', async () => {
    const res = await api
      .get(`/api/v1/boards/${paginBoardId}/tasks?limit=200`)
      .set('Authorization', `Bearer ${paginToken}`);

    expect(res.status).toBe(422);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });
});
