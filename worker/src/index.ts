import dotenv from 'dotenv';
import { writeFileSync } from 'fs';
import Redis from 'ioredis';
import { Prisma } from '@prisma/client';
import db from './lib/db.js';
import logger from './lib/logger.js';

dotenv.config();

const STREAM      = 'tasks:events';
const STREAM_DEAD = 'tasks:events:dead';
const GROUP       = 'audit-group';
const CONSUMER    = 'worker-1';
const BLOCK_MS       = 2000;
const BATCH_SIZE     = 10;
const MAX_ATTEMPTS   = 3;
const PENDING_IDLE_MS = 10_000; // re-deliver unacked messages idle for > 10s

const REDIS_URL: string = process.env['REDIS_URL'] ?? 'redis://localhost:6379';

const redis = new Redis(REDIS_URL, { maxRetriesPerRequest: null });

redis.on('connect', (): void => {
  logger.info({ msg: 'Worker started — connected to Redis' });
});

redis.on('error', (err: Error): void => {
  logger.error({ msg: 'Redis connection error', error: err.message });
});

// ioredis XREADGROUP return shape: [[streamName, [[msgId, fields[]], ...]]]
type XReadGroupResult = Array<[string, Array<[string, string[]]>]>;

function parseFields(fields: string[]): Record<string, string> {
  const map: Record<string, string> = {};
  for (let i = 0; i + 1 < fields.length; i += 2) {
    map[fields[i] ?? ''] = fields[i + 1] ?? '';
  }
  return map;
}

async function ensureConsumerGroup(): Promise<void> {
  try {
    await redis.xgroup('CREATE', STREAM, GROUP, '$', 'MKSTREAM');
    logger.info({ msg: 'Consumer group created', group: GROUP, stream: STREAM });
  } catch (err: unknown) {
    if (err instanceof Error && err.message.includes('BUSYGROUP')) {
      logger.info({ msg: 'Consumer group already exists', group: GROUP });
      return;
    }
    throw err;
  }
}

const attemptCounts = new Map<string, number>();

async function processMessage(msgId: string, rawFields: string[]): Promise<void> {
  const f = parseFields(rawFields);
  const taskId  = f['taskId']  ?? '';
  const action  = f['action']  ?? '';
  const userId  = f['userId']  ?? '';
  const payload = f['payload'] ?? '{}';

  let parsedPayload: Record<string, unknown>;
  try {
    parsedPayload = JSON.parse(payload) as Record<string, unknown>;
  } catch {
    parsedPayload = { raw: payload };
  }

  try {
    await db.auditLog.create({
      data: {
        userId,
        action,
        entity: 'Task',
        entityId: taskId,
        taskId,
        payload: parsedPayload as unknown as Prisma.InputJsonValue,
        processedAt: new Date(),
      },
    });
    await redis.xack(STREAM, GROUP, msgId);
    attemptCounts.delete(msgId);
    logger.debug({ msg: 'AuditLog written', taskId, action, msgId });
  } catch (err: unknown) {
    const attempts = (attemptCounts.get(msgId) ?? 0) + 1;
    attemptCounts.set(msgId, attempts);
    logger.error({
      msg: 'auditLog write failed',
      taskId,
      action,
      attempts,
      error: err instanceof Error ? err.message : String(err),
    });

    if (attempts >= MAX_ATTEMPTS) {
      try {
        await redis.xadd(
          STREAM_DEAD, 'MAXLEN', '~', '1000', '*',
          ...rawFields,
          'originalMsgId', msgId,
          'error', err instanceof Error ? err.message : String(err),
        );
        await redis.xack(STREAM, GROUP, msgId);
        attemptCounts.delete(msgId);
        logger.warn({ msg: 'moved to dead-letter stream', taskId, action, msgId });
      } catch (dlqErr: unknown) {
        logger.error({
          msg: 'dead-letter write failed',
          taskId,
          msgId,
          error: dlqErr instanceof Error ? dlqErr.message : String(dlqErr),
        });
      }
    }
    // < MAX_ATTEMPTS: do not xack — message stays in the pending list for retry
  }
}

// XAUTOCLAIM return: [nextCursor, [[msgId, fields[]], ...], deletedIds[]]
type XAutoClaimResult = [string, Array<[string, string[]]>, string[]];

async function reclaimPending(): Promise<void> {
  let cursor = '0-0';
  while (true) {
    const [nextCursor, messages] = (await redis.xautoclaim(
      STREAM, GROUP, CONSUMER, PENDING_IDLE_MS, cursor, 'COUNT', BATCH_SIZE,
    )) as unknown as XAutoClaimResult;
    for (const [msgId, rawFields] of messages) {
      await processMessage(msgId, rawFields);
    }
    if (nextCursor === '0-0') break;
    cursor = nextCursor;
  }
}

async function consume(): Promise<void> {
  while (true) {
    // Re-deliver unacked messages that have been idle in the pending list
    try {
      await reclaimPending();
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : String(err);
      logger.error({ msg: 'reclaimPending error', error: errMsg });
      // Consumer group was deleted (e.g. Redis restart, volume wipe) — recreate before next iteration.
      if (errMsg.includes('NOGROUP')) {
        try { await ensureConsumerGroup(); } catch { /* logged inside ensureConsumerGroup */ }
      }
    }

    let result: XReadGroupResult | null = null;
    try {
      result = (await redis.xreadgroup(
        'GROUP', GROUP, CONSUMER,
        'COUNT', BATCH_SIZE,
        'BLOCK', BLOCK_MS,
        'STREAMS', STREAM, '>',
      )) as unknown as XReadGroupResult | null;
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : String(err);
      logger.error({ msg: 'xreadgroup error', error: errMsg });
      // Consumer group was deleted — recreate and let the next iteration retry.
      if (errMsg.includes('NOGROUP')) {
        try { await ensureConsumerGroup(); } catch { /* logged inside ensureConsumerGroup */ }
      }
      continue;
    }

    if (result === null) continue;

    for (const [, messages] of result) {
      for (const [msgId, rawFields] of messages) {
        await processMessage(msgId, rawFields);
      }
    }
  }
}

function writeHeartbeat(): void {
  try { writeFileSync('/tmp/heartbeat', Date.now().toString()); } catch { /* non-fatal */ }
}

async function start(): Promise<void> {
  await ensureConsumerGroup();
  writeHeartbeat();
  setInterval(writeHeartbeat, 30_000);
  void consume();
}

process.on('SIGTERM', (): void => {
  redis.disconnect();
  void db.$disconnect();
  process.exit(0);
});

start().catch((err: unknown) => {
  logger.error({ msg: 'Worker startup failed', error: err instanceof Error ? err.message : String(err) });
  process.exit(1);
});
