import { redis } from './redis.js';

interface ITaskEvent {
  taskId: string;
  action: 'CREATE' | 'UPDATE' | 'DELETE';
  userId: string;
  payload: Record<string, unknown>;
}

export async function publishTaskEvent(event: ITaskEvent): Promise<void> {
  try {
    await redis.xadd(
      'tasks:events', '*',
      'taskId',  event.taskId,
      'action',  event.action,
      'userId',  event.userId,
      'payload', JSON.stringify(event.payload),
    );
  } catch (err: unknown) {
    console.error('[events] xadd failed:', err instanceof Error ? err.message : String(err));
  }
}
