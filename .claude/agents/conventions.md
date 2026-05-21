# FlowBoard — Conventions

## Tech Stack
- **Runtime**: Node.js 20 (LTS), Alpine Docker images
- **Language**: TypeScript 5.x — see rules.md for strict-mode details
- **API framework**: Express 4.x
- **ORM**: Prisma 5.x · PostgreSQL 16
- **Queue**: BullMQ 5.x · Redis 7
- **Auth**: `jsonwebtoken` — access tokens expire per `JWT_EXPIRES_IN` (default `15m`); refresh tokens expire in 7d
- **Validation**: Zod 3.x for all request bodies
- **Security middleware**: Helmet, `cors`, `express-rate-limit` + `rate-limit-redis`
- **Logging**: Winston 3.x
- **Container**: Docker + docker-compose; Nginx on port 80 → api:3000

---

## Monorepo Structure

```
api/src/
  controllers/   — request handlers; throw AppError on failure
  routes/        — Express routers; attach controllers + middleware
  middleware/    — auth guard, Zod validation wrappers, rate-limit
  errors/        — AppError, isAppError, globalErrorHandler
  lib/           — db client singleton, redis client, events publisher
  app.ts         — Express app; globalErrorHandler registered last
  index.ts       — entry point; binds to PORT

api/tests/
  integration/   — Postman collections (.postman_collection.json) and future Jest integration tests

worker/src/
  processors/    — BullMQ job processor functions
  lib/           — db client singleton, logger
  index.ts       — entry point; registers consumer groups and runs consume loop
```

**New API route**: controller in `controllers/`, router in `routes/`, mounted in `app.ts`.  
**New background job**: processor in `worker/src/processors/`, registered in `worker/src/index.ts`.  
**New Postman collection**: `api/tests/integration/<name>.postman_collection.json`.

---

## Naming Conventions

| Thing | Convention | Example |
|---|---|---|
| Module file | `camelCase.ts` | `taskController.ts` |
| Class file | `PascalCase.ts` | `AppError.ts` |
| Interface | `IPascalCase` | `ITask`, `IUserPayload` |
| Type alias | `TPascalCase` | `TErrorCode`, `TUserRole` |
| Enum | `PascalCase` + `UPPER_SNAKE` values | `TaskStatus.IN_PROGRESS` |
| Route | `kebab-case` | `/api/v1/task-boards` |
| DB field | `camelCase` in Prisma model; `@map("snake_case")` only when DB column differs | |

---

## TypeScript Scaffolds

### Prefer `interface` for shapes
```typescript
interface ICreateTaskBody {
  title: string;
  description?: string;
  priority: 'LOW' | 'MEDIUM' | 'HIGH';
}
```

### Use `type` for unions / mapped types only
```typescript
type TErrorCode = 'TASK_NOT_FOUND' | 'UNAUTHORIZED' | 'INTERNAL_ERROR';
```

### Async handler signature
```typescript
async function createTask(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    // ...
  } catch (err: unknown) {
    next(err);
  }
}
```

---

## Error Handling Conventions

**AppError** — `api/src/errors/AppError.ts`
```typescript
throw new AppError('Task not found', 404, 'TASK_NOT_FOUND');
```

**isAppError** — narrow `unknown` before accessing AppError fields
```typescript
catch (err: unknown) {
  if (isAppError(err)) {
    // err.statusCode, err.code are safe here
  }
  next(err);
}
```

**globalErrorHandler** must be the LAST `app.use()` call in `app.ts`.

**Error response envelope**:
```json
{ "success": false, "message": "Task not found", "code": "TASK_NOT_FOUND" }
```

**Prisma P2025 (record not found)** — `update` and `delete` throw `PrismaClientKnownRequestError` with `code === 'P2025'` when the record doesn't exist. Convert to a 404 `AppError` so the client never receives a 500 for this case:
```typescript
import { PrismaClientKnownRequestError } from '@prisma/client/runtime/library';

catch (err: unknown) {
  if (err instanceof PrismaClientKnownRequestError && err.code === 'P2025') {
    next(new AppError('Task not found', 404, 'TASK_NOT_FOUND'));
    return;
  }
  next(err);
}
```

**validateBody middleware** — `api/src/middleware/validate.ts` — wraps any Zod schema into an Express `RequestHandler`. Failed validation calls `next(new AppError(..., 422, 'VALIDATION_ERROR'))`; success overwrites `req.body` with the parsed value. Use it in the router, not the controller:
```typescript
import { validateBody } from '../middleware/validate.js';
router.post('/', validateBody(createTaskSchema), createHandler);
```

---

## API Conventions

- All routes prefixed `/api/v1/`
- **Success envelope**: `{ "success": true, "data": <T> }`
- **Error envelope**: `{ "success": false, "message": string, "code": string }`
- HTTP status policy: 200 OK · 201 Created · 204 No Content · 400 Bad Request · 401 Unauthorized · 403 Forbidden · 404 Not Found · 409 Conflict · 422 Unprocessable Entity · 429 Too Many Requests · 500 Internal Server Error

---

## Prisma Conventions

- Schema: `api/prisma/schema.prisma`
- Add model → `npx prisma migrate dev --name <migration-name>` (dev) or `npx prisma migrate deploy` (prod)
- After schema change: `npm run db:generate` to regenerate the client
- Prisma client singleton: `api/src/lib/db.ts` (one shared instance, not `new PrismaClient()` per request)
- Seed script: `api/prisma/seed.ts` — run via `npx prisma db seed` (inside container: `docker compose exec api npx prisma db seed`). Uses `upsert` with fixed UUIDs for idempotency.
- `api/tsconfig.seed.json` extends the main tsconfig with `rootDir: "."` so ts-node can compile files outside `src/`. Any future script in `prisma/` should be compiled with `--project tsconfig.seed.json`. Both `tsconfig.json` and `tsconfig.seed.json` must be listed in the Dockerfile `COPY` lines for both builder and runner stages.

---

## Environment Variables

| Variable | Consumed by | Purpose |
|---|---|---|
| `POSTGRES_DB` | docker-compose postgres | Database name |
| `POSTGRES_USER` | docker-compose postgres | DB superuser |
| `POSTGRES_PASSWORD` | docker-compose postgres | DB superuser password |
| `DATABASE_URL` | api, worker | Prisma connection string |
| `REDIS_URL` | api, worker | BullMQ / ioredis connection |
| `JWT_SECRET` | api | Signs and verifies access tokens (min 32 chars) |
| `REFRESH_SECRET` | api | Signs and verifies refresh tokens — must differ from `JWT_SECRET` |
| `JWT_EXPIRES_IN` | api | Access token lifetime (default `15m`) |
| `NODE_ENV` | api, worker | `development` or `production` |
| `PORT` | api | HTTP server port (default `3000`) |

Template: `.env.example` at repo root.

---

## Docker Workflow

```bash
# Start full stack
docker compose up --build -d

# Rebuild one service
docker compose build api && docker compose up -d --no-deps api

# Logs
docker compose logs -f api
docker compose logs -f worker

# Postgres shell
docker compose exec postgres psql -U $POSTGRES_USER -d $POSTGRES_DB

# Teardown (keep volumes)
docker compose down

# Teardown + wipe data
docker compose down -v
```

---

## Auth Conventions

- JWT verified by `authMiddleware` in `api/src/middleware/auth.ts`
- Access token payload shape: `IUserPayload { userId: string; email: string; iat: number; exp: number }` — `api/src/types/auth.ts`
- Refresh token payload shape: `IRefreshPayload { userId: string; email: string; tokenId: string; iat: number; exp: number }` — `api/src/types/auth.ts`
- `res.locals.user` typed globally via module augmentation in `api/src/types/express.d.ts`
- JWT sign/verify helpers in `api/src/lib/jwt.ts` — `signToken`/`verifyToken` use `JWT_SECRET`; `signRefreshToken`/`verifyRefreshToken` use `REFRESH_SECRET`
- Auth routes:
  - `POST /api/v1/auth/register` (201) and `POST /api/v1/auth/login` (200) — both return `{ success: true, data: { accessToken, refreshToken } }`
  - `POST /api/v1/auth/refresh` (200) — accepts `{ refreshToken }`, returns `{ success: true, data: { accessToken, refreshToken } }` with rotated tokens
  - `POST /api/v1/auth/logout` (204) — accepts `{ refreshToken }`, invalidates it in Redis, returns no body
- Refresh tokens stored in Redis as `refresh:{userId}:{tokenId}`, value `"1"`, 7d TTL. Rotation uses `redis.getdel()` for atomic replay protection (prevents TOCTOU race).
- Duplicate email on register → 409 with code `EMAIL_TAKEN`
- Invalid credentials on login → 401 with code `INVALID_CREDENTIALS` (no email-existence leak)
- Invalid/expired/already-used refresh token → 401 with code `INVALID_REFRESH_TOKEN`

### AuditLog pattern

Task create, update, and delete wrap the Prisma operation and the AuditLog write in a single interactive transaction so they succeed or fail atomically:

```typescript
const task = await db.$transaction(async (tx) => {
  const t = await tx.task.create({ data: { ... } });
  await tx.auditLog.create({
    data: { userId: res.locals.user.userId, action: 'CREATE', entity: 'Task', entityId: t.id },
  });
  return t;
});
```

`userId` comes from `res.locals.user.userId` — always populated on routes behind `authMiddleware`.

---

## Authorization Conventions

### Ownership scoping
- **Boards**: `ownerId` on the `Board` model is the authority. All board reads/writes/deletes must verify `board.ownerId === res.locals.user.userId`.
- **Tasks**: Tasks have no direct `userId`. Ownership is checked transitively via the parent board (`task.board.ownerId`). Fetch tasks with `include: { board: true }` to get the board in one query.
- **createBoard**: `ownerId` is always derived from `res.locals.user.userId` — never accepted from the request body.

### `assertBoardOwner` helper — `api/src/controllers/boardController.ts`
Single exported helper for fetching a board and verifying ownership in one step. Reused by both `boardController` and `taskController`.
```typescript
export async function assertBoardOwner(boardId: string, userId: string) {
  const board = await db.board.findUnique({ where: { id: boardId } });
  if (board === null) throw new AppError('Board not found', 404, 'BOARD_NOT_FOUND');
  if (board.ownerId !== userId) throw new AppError('Forbidden', 403, 'FORBIDDEN');
  return board; // returned so callers avoid a second round-trip
}
```
Use `assertBoardOwner` when only the board ID is available (e.g., `createTask`, `deleteBoard`, `updateBoard`). Use an inline `include: { board: true }` check when the task is already being fetched (e.g., `getTask`, `updateTask`, `deleteTask`) to avoid a second DB round-trip.

### 403 vs 404 on ownership violations
- Resource does not exist → **404** `*_NOT_FOUND`
- Resource exists but belongs to another user → **403** `FORBIDDEN`

Never return 404 for an ownership violation — it leaks the existence of the resource to other users.

### Cascade delete
`deleteBoard` deletes all child tasks in a transaction before deleting the board to avoid FK constraint violations. No `onDelete: Cascade` in the Prisma schema.
```typescript
await db.$transaction(async (tx) => {
  await tx.task.deleteMany({ where: { boardId: id } });
  await tx.board.delete({ where: { id } });
});
```

---

---

## Redis Streams — Event Pipeline

Task mutations (create, update, delete) publish to a Redis Stream for async audit logging.

### Stream names
| Stream | Purpose |
|---|---|
| `tasks:events` | Primary event stream — published by the API, consumed by the worker |
| `tasks:events:dead` | Dead-letter stream — messages that failed 3 times in the worker |

### API side — `api/src/lib/events.ts`
```typescript
export async function publishTaskEvent(event: ITaskEvent): Promise<void>
```
- Fire-and-forget wrapper around `redis.xadd('tasks:events', '*', ...)`.
- Has its own `try/catch` — never throws, logs to `console.error` on failure.
- Called with `void publishTaskEvent(...)` (no `await`) right before the response in each task handler.
- Redis instance: `api/src/lib/redis.ts` (`maxRetriesPerRequest: 0` — fails fast if Redis is down, never blocks the response).

### Worker side — `worker/src/index.ts`
- Consumer group: `audit-group`, consumer name: `worker-1`
- Reads in batches of 10 (`COUNT 10 BLOCK 2000ms`) using `XREADGROUP`
- Per-message: writes `AuditLog` row via Prisma, then `XACK`s
- Retry: in-memory `Map<msgId, attempts>`; after 3 failures moves to `tasks:events:dead` and `XACK`s original
- PostgreSQL down: do NOT `XACK` — message stays in pending list; log with `taskId` and `action`
- Redis error in consume loop: log and `continue` — ioredis reconnects automatically

### Dual audit trail
Controllers still write a lean `AuditLog` row atomically inside the Prisma transaction (existing behaviour, fields: `entity`, `entityId`). The worker writes a richer row with `taskId`, `payload` (full event JSON), and `processedAt`. Worker entries are distinguishable because `processedAt IS NOT NULL`.

### Prisma schema notes
`AuditLog` has three optional fields added for stream-written entries:
- `taskId String?`
- `payload Json?`
- `processedAt DateTime?`

Worker schema lives at `worker/prisma/schema.prisma` — a copy of `api/prisma/schema.prisma`. **Both must be kept in sync on every future migration.**

---

## Security Baseline

- **Implemented**: Helmet headers, CORS, Redis-backed rate limiting, Zod input validation, JWT auth with refresh token rotation, AuditLog on task mutations (dual: sync transaction + async Redis Stream)
- **Pending**: XSS output escaping, security event monitoring

## Rate Limiting

- Middleware: `api/src/middleware/rateLimiter.ts` — export `authRateLimiter`
- Store: `rate-limit-redis` `RedisStore` backed by the ioredis singleton in `api/src/lib/redis.ts`
- Config: 15-minute window (`windowMs: 900_000`), 100 requests per IP (`max: 100`)
- Key: `req.ip` — requires `app.set('trust proxy', 1)` in `app.ts` so nginx forwards the real client IP
- Exceeded: `next(new AppError('Too many requests...', 429, 'RATE_LIMIT_EXCEEDED'))` → standard error envelope
- Fail-open (`passOnStoreError: true`): when Redis is unavailable, requests pass through instead of returning 500
- Redis client options: `maxRetriesPerRequest: 0` — commands fail fast on disconnect rather than retrying 20 times
- Applied to: `POST /api/v1/auth/register`, `POST /api/v1/auth/login`, `POST /api/v1/auth/refresh`, and `POST /api/v1/auth/logout` (before `validateBody`)
