import { redis } from './redis.js';
import logger from './logger.js';

interface ITaskEvent {
  taskId: string;
  action: 'CREATE' | 'UPDATE' | 'DELETE';
  userId: string;
  payload: Record<string, unknown>;
}

export async function publishTaskEvent(event: ITaskEvent): Promise<void> {
  try {
    await redis.xadd(
      'tasks:events', 'MAXLEN', '~', '10000', '*',
      'taskId',  event.taskId,
      'action',  event.action,
      'userId',  event.userId,
      'payload', JSON.stringify(event.payload),
    );
  } catch (err: unknown) {
    logger.error({ msg: '[events] xadd failed', error: err instanceof Error ? err.message : String(err) });
  }
}
