import { db } from './client.js';

// Fast per-file cleanup: deleteMany in FK-safe order (no migrate reset needed between files).
export async function cleanDatabase(): Promise<void> {
  await db.auditLog.deleteMany();
  await db.task.deleteMany();
  await db.board.deleteMany();
  await db.user.deleteMany();
}
