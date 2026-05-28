import { api, db } from './helpers/client.js';
import { registerAndLogin } from './helpers/auth.js';
import { cleanDatabase } from './helpers/db.js';

let tokenA: string;
let tokenB: string;
let boardId: string;

beforeAll(async () => {
  await cleanDatabase();
  const a = await registerAndLogin('board-usera@example.com');
  const b = await registerAndLogin('board-userb@example.com');
  tokenA = a.accessToken;
  tokenB = b.accessToken;

  // Create a fixture board owned by User A
  const res = await api
    .post('/api/v1/boards')
    .set('Authorization', `Bearer ${tokenA}`)
    .send({ name: 'Fixture Board' });
  boardId = res.body.data.id as string;
});

afterAll(async () => {
  await db.$disconnect();
});

// ─── GET /api/v1/boards ──────────────────────────────────────────────────────

describe('GET /api/v1/boards', () => {
  it('returns 200 with list of own boards', async () => {
    const res = await api
      .get('/api/v1/boards')
      .set('Authorization', `Bearer ${tokenA}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.data.length).toBeGreaterThan(0);
    expect(res.body.data[0]).toMatchObject({ id: expect.any(String), name: expect.any(String), ownerId: expect.any(String) });
  });

  it('does not include boards owned by another user', async () => {
    const res = await api
      .get('/api/v1/boards')
      .set('Authorization', `Bearer ${tokenB}`);

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(0);
  });

  it('returns 401 UNAUTHORIZED without token', async () => {
    const res = await api.get('/api/v1/boards');

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('UNAUTHORIZED');
  });

  it('returns 401 UNAUTHORIZED when Bearer token is invalid', async () => {
    const res = await api
      .get('/api/v1/boards')
      .set('Authorization', 'Bearer this.is.not.a.valid.jwt');

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('UNAUTHORIZED');
  });
});

// ─── POST /api/v1/boards ─────────────────────────────────────────────────────

describe('POST /api/v1/boards', () => {
  it('returns 201 with created board', async () => {
    const res = await api
      .post('/api/v1/boards')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'New Board' });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toMatchObject({
      id: expect.any(String),
      name: 'New Board',
      ownerId: expect.any(String),
      createdAt: expect.any(String),
    });
  });

  it('returns 422 VALIDATION_ERROR when name is empty', async () => {
    const res = await api
      .post('/api/v1/boards')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: '' });

    expect(res.status).toBe(422);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  it('returns 422 VALIDATION_ERROR when name is missing', async () => {
    const res = await api
      .post('/api/v1/boards')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({});

    expect(res.status).toBe(422);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  it('returns 401 UNAUTHORIZED without token', async () => {
    const res = await api.post('/api/v1/boards').send({ name: 'Sneaky Board' });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('UNAUTHORIZED');
  });
});

// ─── GET /api/v1/boards/:id ──────────────────────────────────────────────────

describe('GET /api/v1/boards/:id', () => {
  it('returns 200 with board data for owner', async () => {
    const res = await api
      .get(`/api/v1/boards/${boardId}`)
      .set('Authorization', `Bearer ${tokenA}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.id).toBe(boardId);
    expect(res.body.data.name).toBe('Fixture Board');
  });

  it('returns 404 BOARD_NOT_FOUND for non-existent UUID', async () => {
    const res = await api
      .get('/api/v1/boards/00000000-0000-0000-0000-000000000000')
      .set('Authorization', `Bearer ${tokenA}`);

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('BOARD_NOT_FOUND');
  });

  it('returns 403 FORBIDDEN when User B accesses User A board', async () => {
    const res = await api
      .get(`/api/v1/boards/${boardId}`)
      .set('Authorization', `Bearer ${tokenB}`);

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('FORBIDDEN');
  });

  it('returns 400 INVALID_ID for a non-UUID path param', async () => {
    const res = await api
      .get('/api/v1/boards/not-a-uuid')
      .set('Authorization', `Bearer ${tokenA}`);

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('INVALID_ID');
  });

  it('returns 401 UNAUTHORIZED without token', async () => {
    const res = await api.get(`/api/v1/boards/${boardId}`);

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('UNAUTHORIZED');
  });
});

// ─── PATCH /api/v1/boards/:id ────────────────────────────────────────────────

describe('PATCH /api/v1/boards/:id', () => {
  it('returns 200 with updated board for owner', async () => {
    const res = await api
      .patch(`/api/v1/boards/${boardId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'Updated Board' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.name).toBe('Updated Board');
  });

  it('returns 422 VALIDATION_ERROR when name is empty', async () => {
    const res = await api
      .patch(`/api/v1/boards/${boardId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: '' });

    expect(res.status).toBe(422);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  it('returns 403 FORBIDDEN when User B updates User A board', async () => {
    const res = await api
      .patch(`/api/v1/boards/${boardId}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ name: 'Hijacked' });

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('FORBIDDEN');
  });

  it('returns 404 BOARD_NOT_FOUND for non-existent UUID', async () => {
    const res = await api
      .patch('/api/v1/boards/00000000-0000-0000-0000-000000000000')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'Ghost Board' });

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('BOARD_NOT_FOUND');
  });

  it('returns 400 INVALID_ID for a non-UUID path param', async () => {
    const res = await api
      .patch('/api/v1/boards/not-a-uuid')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'Bad Param' });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('INVALID_ID');
  });

  it('returns 401 UNAUTHORIZED without token', async () => {
    const res = await api
      .patch(`/api/v1/boards/${boardId}`)
      .send({ name: 'No Auth' });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('UNAUTHORIZED');
  });
});

// ─── GET /api/v1/boards — pagination ─────────────────────────────────────────

describe('GET /api/v1/boards — pagination', () => {
  let paginToken: string;

  beforeAll(async () => {
    const user = await registerAndLogin('boards-paginate@example.com');
    paginToken = user.accessToken;
    await api.post('/api/v1/boards').set('Authorization', `Bearer ${paginToken}`).send({ name: 'Paginate Board 1' });
    await api.post('/api/v1/boards').set('Authorization', `Bearer ${paginToken}`).send({ name: 'Paginate Board 2' });
    await api.post('/api/v1/boards').set('Authorization', `Bearer ${paginToken}`).send({ name: 'Paginate Board 3' });
  });

  it('returns pagination metadata on default request', async () => {
    const res = await api.get('/api/v1/boards').set('Authorization', `Bearer ${paginToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.data).toHaveLength(3);
    expect(res.body.pagination).toMatchObject({ total: 3, page: 1, pageSize: 20 });
  });

  it('pageSize=1 returns one item with total reflecting all boards', async () => {
    const res = await api.get('/api/v1/boards?pageSize=1').set('Authorization', `Bearer ${paginToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.pagination).toMatchObject({ total: 3, page: 1, pageSize: 1 });
  });

  it('page=2&pageSize=1 returns the second board', async () => {
    const page1 = await api.get('/api/v1/boards?page=1&pageSize=1').set('Authorization', `Bearer ${paginToken}`);
    const page2 = await api.get('/api/v1/boards?page=2&pageSize=1').set('Authorization', `Bearer ${paginToken}`);

    expect(page2.status).toBe(200);
    expect(page2.body.data).toHaveLength(1);
    expect(page2.body.data[0].id).not.toBe(page1.body.data[0].id);
    expect(page2.body.pagination).toMatchObject({ total: 3, page: 2, pageSize: 1 });
  });

  it('total matches actual count after creating N boards', async () => {
    const res = await api.get('/api/v1/boards').set('Authorization', `Bearer ${paginToken}`);

    expect(res.body.pagination.total).toBe(3);
    expect(res.body.data).toHaveLength(3);
  });

  it('returns 422 VALIDATION_ERROR when page=0', async () => {
    const res = await api.get('/api/v1/boards?page=0').set('Authorization', `Bearer ${paginToken}`);

    expect(res.status).toBe(422);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  it('returns 422 VALIDATION_ERROR when pageSize=200', async () => {
    const res = await api.get('/api/v1/boards?pageSize=200').set('Authorization', `Bearer ${paginToken}`);

    expect(res.status).toBe(422);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });
});

// ─── DELETE /api/v1/boards/:id ───────────────────────────────────────────────

describe('DELETE /api/v1/boards/:id', () => {
  let deleteBoardId: string;

  beforeAll(async () => {
    const res = await api
      .post('/api/v1/boards')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'Board To Delete' });
    deleteBoardId = res.body.data.id as string;
  });

  it('returns 204 when owner deletes a board', async () => {
    const res = await api
      .delete(`/api/v1/boards/${deleteBoardId}`)
      .set('Authorization', `Bearer ${tokenA}`);

    expect(res.status).toBe(204);
    expect(res.text).toBe('');
  });

  it('returns 404 BOARD_NOT_FOUND for already-deleted board', async () => {
    const res = await api
      .delete(`/api/v1/boards/${deleteBoardId}`)
      .set('Authorization', `Bearer ${tokenA}`);

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('BOARD_NOT_FOUND');
  });

  it('returns 403 FORBIDDEN when User B deletes User A board', async () => {
    const res = await api
      .delete(`/api/v1/boards/${boardId}`)
      .set('Authorization', `Bearer ${tokenB}`);

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('FORBIDDEN');
  });

  it('returns 400 INVALID_ID for a non-UUID path param', async () => {
    const res = await api
      .delete('/api/v1/boards/not-a-uuid')
      .set('Authorization', `Bearer ${tokenA}`);

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('INVALID_ID');
  });

  it('returns 401 UNAUTHORIZED without token', async () => {
    const res = await api.delete(`/api/v1/boards/${boardId}`);

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('UNAUTHORIZED');
  });
});
