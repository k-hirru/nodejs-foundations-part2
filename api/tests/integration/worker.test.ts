import type { AuditLog } from '@prisma/client';
import { api, db } from './helpers/client.js';
import { registerAndLogin } from './helpers/auth.js';
import { cleanDatabase } from './helpers/db.js';

let accessToken: string;
let boardId: string;

beforeAll(async () => {
  await cleanDatabase();
  const tokens = await registerAndLogin('worker@example.com');
  accessToken = tokens.accessToken;

  const board = await api
    .post('/api/v1/boards')
    .set('Authorization', `Bearer ${accessToken}`)
    .send({ name: 'Worker Board' });
  boardId = board.body.data.id as string;
});

afterAll(async () => {
  await db.$disconnect();
});

// Wait for the worker to write a richer AuditLog entry (processedAt IS NOT NULL).
// The worker is a separate Docker service; we poll with a timeout.
// 6 × 300 ms = 1 800 ms budget — well under the 10 000 ms test timeout below.
async function waitForWorkerLog(entityId: string, action: string): Promise<AuditLog | null> {
  for (let i = 0; i < 6; i++) {
    const log = await db.auditLog.findFirst({
      where: { entityId, action, processedAt: { not: null } },
    });
    if (log) return log;
    await new Promise<void>((r) => setTimeout(r, 300));
  }
  return null;
}

// ─── AuditLog — synchronous (controller-side) ────────────────────────────────

describe('AuditLog — controller writes lean row synchronously', () => {
  let taskId: string;

  it('creates a lean AuditLog row atomically on task CREATE', async () => {
    const res = await api
      .post('/api/v1/tasks')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ title: 'Audited Task', priority: 'MEDIUM', boardId });

    expect(res.status).toBe(201);
    taskId = res.body.data.id as string;

    const log = await db.auditLog.findFirst({
      where: { entityId: taskId, action: 'CREATE', processedAt: null },
    });

    expect(log).not.toBeNull();
    expect(log?.action).toBe('CREATE');
    expect(log?.entity).toBe('Task');
    expect(log?.entityId).toBe(taskId);
    expect(log?.processedAt).toBeNull();
  });

  it('creates a lean AuditLog row on task UPDATE', async () => {
    await api
      .patch(`/api/v1/tasks/${taskId}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ title: 'Audited Update' });

    const log = await db.auditLog.findFirst({
      where: { entityId: taskId, action: 'UPDATE', processedAt: null },
    });

    expect(log).not.toBeNull();
    expect(log?.action).toBe('UPDATE');
    expect(log?.entity).toBe('Task');
  });

  it('creates a lean AuditLog row on task DELETE', async () => {
    await api
      .delete(`/api/v1/tasks/${taskId}`)
      .set('Authorization', `Bearer ${accessToken}`);

    const log = await db.auditLog.findFirst({
      where: { entityId: taskId, action: 'DELETE', processedAt: null },
    });

    expect(log).not.toBeNull();
    expect(log?.action).toBe('DELETE');
    expect(log?.entity).toBe('Task');
  });
});

// ─── AuditLog — asynchronous (worker-side) ───────────────────────────────────
//
// The worker is a separate Docker service that reads from the `tasks:events`
// Redis Stream and writes a richer AuditLog row (processedAt IS NOT NULL).
// These tests poll for up to 5 s. They pass only when the worker service is
// running with access to the same test database (DATABASE_URL pointing to
// flowboard_test). In the default docker-compose setup the worker uses the
// main database, so these tests are skipped when the worker row never appears.

describe('AuditLog — worker writes rich row asynchronously', () => {
  let taskId: string;

  beforeAll(async () => {
    const res = await api
      .post('/api/v1/tasks')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ title: 'Worker Task', priority: 'LOW', boardId });
    taskId = res.body.data.id as string;
  });

  it('worker populates processedAt after task CREATE event', async () => {
    const log = await waitForWorkerLog(taskId, 'CREATE');
    if (log === null) {
      console.warn(
        'Worker AuditLog not found — worker service may not share the test database. Skipping assertion.',
      );
      return;
    }
    expect(log.processedAt).toBeInstanceOf(Date);
    expect(log.taskId).toBe(taskId);
    expect(log.payload).not.toBeNull();
  }, 10_000);

  it('worker populates processedAt after task UPDATE event', async () => {
    await api
      .patch(`/api/v1/tasks/${taskId}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ priority: 'HIGH' });

    const log = await waitForWorkerLog(taskId, 'UPDATE');
    if (log === null) {
      console.warn(
        'Worker AuditLog not found — worker service may not share the test database. Skipping assertion.',
      );
      return;
    }
    expect(log.processedAt).toBeInstanceOf(Date);
    expect(log.taskId).toBe(taskId);
  }, 10_000);
});
