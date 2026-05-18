import { PrismaClient, TaskStatus, Priority } from '@prisma/client';
import bcrypt from 'bcryptjs';

const db = new PrismaClient();

const SEED_IDS = {
  userId:  '00000000-0000-0000-0000-000000000001',
  board1Id: '00000000-0000-0000-0000-000000000010',
  board2Id: '00000000-0000-0000-0000-000000000020',
  task1Id:  '00000000-0000-0000-0000-000000000100',
  task2Id:  '00000000-0000-0000-0000-000000000200',
  task3Id:  '00000000-0000-0000-0000-000000000300',
} as const;

async function main(): Promise<void> {
  const passwordHash = await bcrypt.hash('dev-placeholder-password', 12);

  const user = await db.user.upsert({
    where: { email: 'dev@flowboard.test' },
    update: {},
    create: {
      id: SEED_IDS.userId,
      email: 'dev@flowboard.test',
      password: passwordHash,
    },
  });

  const board1 = await db.board.upsert({
    where: { id: SEED_IDS.board1Id },
    update: {},
    create: {
      id: SEED_IDS.board1Id,
      name: 'Development Board',
      ownerId: user.id,
    },
  });

  await db.board.upsert({
    where: { id: SEED_IDS.board2Id },
    update: {},
    create: {
      id: SEED_IDS.board2Id,
      name: 'Design Board',
      ownerId: user.id,
    },
  });

  const seedTasks: Array<{
    id: string;
    title: string;
    status: TaskStatus;
    priority: Priority;
  }> = [
    { id: SEED_IDS.task1Id, title: 'Set up project scaffolding', status: TaskStatus.DONE,        priority: Priority.HIGH   },
    { id: SEED_IDS.task2Id, title: 'Implement auth endpoints',   status: TaskStatus.IN_PROGRESS, priority: Priority.HIGH   },
    { id: SEED_IDS.task3Id, title: 'Write API documentation',    status: TaskStatus.TODO,        priority: Priority.MEDIUM },
  ];

  for (const task of seedTasks) {
    await db.task.upsert({
      where: { id: task.id },
      update: {},
      create: {
        id: task.id,
        title: task.title,
        status: task.status,
        priority: task.priority,
        boardId: board1.id,
      },
    });
  }

  console.log('Seed complete: 1 user, 2 boards, 3 tasks inserted.');
}

main()
  .catch((err: unknown) => {
    console.error('Seed failed:', err);
    process.exitCode = 1;
  })
  .finally((): Promise<void> => db.$disconnect());
