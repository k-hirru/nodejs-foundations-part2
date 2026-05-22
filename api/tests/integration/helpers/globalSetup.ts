import { execSync } from 'child_process';
import * as dotenv from 'dotenv';
import Redis from 'ioredis';
import path from 'path';

export default async function globalSetup(): Promise<void> {
  dotenv.config({ path: path.resolve(__dirname, '../../../.env.test') });

  const redis = new Redis(process.env['REDIS_URL'] ?? 'redis://redis:6379');
  await redis.flushall();
  redis.disconnect();

  // Project uses db push (no migration files). --force-reset drops all tables and re-applies schema.
  execSync('npx prisma db push --force-reset --skip-generate', {
    cwd: path.resolve(__dirname, '../../..'),
    env: { ...process.env },
    stdio: 'inherit',
  });
}
