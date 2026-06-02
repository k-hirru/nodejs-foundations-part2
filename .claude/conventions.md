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
- **Logging**: Pino 9.x + pino-http 11.x (api); pino-pretty devDep for local dev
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
  integration/   — Jest integration tests (*.test.ts) + legacy Postman collection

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

**Zod schema strictness** — schemas use Zod's default strip mode (not `.strict()`). Unknown fields in the request body are silently discarded when `validateBody` assigns `req.body = result.data`. Do not add `.strict()` — it would turn extra fields into 422 errors, which is a breaking change with no security benefit given that the middleware reassignment already prevents unknown fields from reaching controllers.

---

## API Conventions

- All routes prefixed `/api/v1/`
- **Success envelope**: `{ "success": true, "data": <T> }`
- **Error envelope**: `{ "success": false, "message": string, "code": string }`
- HTTP status policy: 200 OK · 201 Created · 204 No Content · 400 Bad Request · 401 Unauthorized · 403 Forbidden · 404 Not Found · 409 Conflict · 422 Unprocessable Entity · 429 Too Many Requests · 500 Internal Server Error

---

## Pagination

Two patterns, assigned per entity. Never mix them on the same endpoint.

### Query validation

Use `validateQuery(schema)` from `middleware/validate.ts` — mirrors `validateBody` but parses `req.query` and stores the coerced result in `res.locals.query`. Does **not** reassign `req.query` (forward-safe for Express 5 where `req.query` is a read-only getter). Controllers read the validated result as `res.locals.query as TMyQueryType`.

Failed validation → `422 VALIDATION_ERROR` with Zod's error message.

### Offset pagination — Boards (`GET /api/v1/boards`)

Boards are low-cardinality per user; offset pagination gives a stable total count useful for UI page controls.

**Query params** (all optional, coerced from string):

| Param | Default | Min | Max | Error |
|---|---|---|---|---|
| `page` | `1` | `1` | — | `page must be at least 1` |
| `pageSize` | `20` | `1` | `100` | `pageSize must be between 1 and 100` |

**Prisma call**:
```typescript
const skip = (page - 1) * pageSize;
db.board.findMany({ where: { ownerId }, orderBy: { createdAt: 'asc' }, skip, take: pageSize });
db.board.count({ where: { ownerId } });   // parallel Promise.all — no serial round-trip
```

**Response** — `pagination` is always present, even on single-page results:
```json
{
  "success": true,
  "data": [{ "id": "...", "name": "...", "ownerId": "...", "createdAt": "..." }],
  "pagination": { "total": 42, "page": 1, "pageSize": 20 }
}
```

### Cursor pagination — Board-scoped Tasks (`GET /api/v1/boards/:id/tasks`)

Tasks are high-cardinality and frequently mutated; offset pagination skips/duplicates rows as inserts shift the window. Cursor pagination is O(1) regardless of dataset size.

**Query params** (all optional, coerced from string):

| Param | Default | Min | Max | Error |
|---|---|---|---|---|
| `cursor` | — | — | — | `cursor must be a valid UUID` (if provided) |
| `limit` | `20` | `1` | `100` | `limit must be between 1 and 100` |

**Ordering**: `orderBy: [{ createdAt: 'asc' }, { id: 'asc' }]` — oldest-first, `id` as tiebreaker for same-millisecond creates. See `decisions.md → Task list cursor ordering` for rationale.

**Prisma call** — fetch `limit + 1` to determine `hasMore` without a second query:
```typescript
db.task.findMany({
  where:   { boardId },
  orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  take:    limit + 1,
  cursor:  cursor !== undefined ? { id: cursor } : undefined,
  skip:    cursor !== undefined ? 1 : 0,
});
// if results.length > limit → slice to limit, nextCursor = last item's id
// otherwise → nextCursor = null (last page)
```

**Response** — `pagination` is always present:
```json
{
  "success": true,
  "data": [{ "id": "...", "title": "...", "status": "TODO", "priority": "MEDIUM", ... }],
  "pagination": { "nextCursor": "a1b2c3d4-..." }
}
```
`nextCursor` is `null` when no more pages exist. Clients pass it back as `?cursor=<nextCursor>` on the next request.

**Ownership**: `assertBoardOwner` runs before the paginated query — 404 if board not found, 403 if wrong owner.

---

## Prisma Conventions

- Schema: `api/prisma/schema.prisma`
- **This project uses `prisma db push`, NOT `prisma migrate`.** There are no migration files in `api/prisma/`. Do not run `prisma migrate dev` or `prisma migrate deploy` — they will fail with "no migration history" or create unexpected state.
- Schema changes: edit `schema.prisma` → `npx prisma db push` (inside container: `docker compose exec api npx prisma db push`)
- After schema change: `npm run db:generate` to regenerate the Prisma client. The Dockerfile runs `npx prisma generate` during build; rebuild the container to pick it up.
- Reset a database: `npx prisma db push --force-reset` — drops all tables and re-applies the schema. Used by the test suite's `globalSetup`.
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
| `CORS_ORIGIN` | api | Allowed CORS origin. **Required in production** — process crashes at startup if unset when `NODE_ENV=production`. Defaults to `*` in development only. |
| `LOG_LEVEL` | api, worker | Pino log level: `debug` \| `info` \| `warn` \| `error` (default `info`) |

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

# Inspect env vars actually in use inside a container (e.g., before writing .env.test)
docker compose exec api sh -c 'echo $DATABASE_URL'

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
- Account locked (≥5 failed logins within 15 min) → 429 with code `ACCOUNT_LOCKED`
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
- Has its own `try/catch` — never throws, logs via `logger.error` on failure.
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

## Testing Conventions

### Stack
Jest 30 + Supertest + ts-jest 29 (supports Jest 29 and 30). Test files: `api/tests/integration/*.test.ts`.

### Running tests
```bash
# Full suite (from host)
docker compose exec api npx jest

# With coverage
docker compose exec api npx jest --coverage

# After editing any test file or jest.config.ts, rebuild first:
docker compose up -d --build api
```

**Do not use `docker cp` to patch individual files in a running container.** Rebuild is the source of truth.

### Test database
- Separate database `flowboard_test` on the same postgres container.
- **Before writing `api/.env.test`**, check the real credentials in the running container:
  ```bash
  docker compose exec api sh -c 'echo $DATABASE_URL'
  ```
  Copy the user and password verbatim; only change the database name to `flowboard_test`.
- `.env.test` is gitignored. It is NOT the same as `.env.example`.

### How `DATABASE_URL` propagates to tests
Jest spawns `globalSetup`, `setupFiles`, and test workers in **separate processes**. Environment variables set in one do not propagate to the others.

The correct pattern — and the only one that works for all three — is to call `dotenv.config` at the **top level of `jest.config.ts`**, before the config object is exported. Jest loads the config in its main process; all child processes inherit the resulting `process.env`.

```typescript
// jest.config.ts — top of file, before the Config object
import * as dotenv from 'dotenv';
dotenv.config({ path: '.env.test', override: true });
```

Do NOT put `dotenv.config` only in `globalSetup` or only in `setupFiles` — it will work in one process and silently fail in the others.

### Database reset between test files
`globalSetup` runs `prisma db push --force-reset --skip-generate` once before the suite. This project uses `db push`, **not** `prisma migrate` — there are no migration files. Individual test files call `cleanDatabase()` (deleteMany in FK order) in their `beforeAll`.

### Jest config rationale
| Option | Value | Why |
|---|---|---|
| `maxWorkers` | `1` | Serial execution prevents auth rate-limiter (Redis-backed, per-IP) from bleeding across test files |
| `forceExit` | `true` | The ioredis singleton (`src/lib/redis.ts`) holds an open connection that cannot be closed from test context; `forceExit` exits the worker process immediately after the run |
| `moduleNameMapper` | `'^(\\.{1,2}/.*)\\.js$': '$1'` | Source files use `.js` extensions (Node16 module resolution); the test tsconfig uses CommonJS — this strips `.js` from relative imports only (bare specifiers like `ipaddr.js` are unaffected) |
| `transform` | `ts-jest` with `tsconfig.test.json` | Separate test tsconfig overrides `module: "CommonJS"` and `rootDir: "."` to compile test files alongside `src/` without conflicting with the build tsconfig |

### Per-file test structure
```typescript
beforeAll(async () => {
  await cleanDatabase();                    // wipe test DB tables (FK-safe order)
  const tokens = await registerAndLogin('user@example.com');
  accessToken = tokens.accessToken;
});
afterAll(async () => { await db.$disconnect(); });
```

### Worker async AuditLog tests
`worker.test.ts` contains two `it` blocks under "worker writes rich row asynchronously" that soft-skip (console.warn + return) when run against the standard stack. The worker service uses the main `DATABASE_URL` (`flowboard`), while tests write to `flowboard_test`. The worker's richer AuditLog rows will never appear in the test database. These tests require the worker to be reconfigured with `DATABASE_URL` pointing to `flowboard_test` to produce a passing assertion.

---

## Security Baseline

- **Implemented**: Helmet headers, CORS, Redis-backed rate limiting (per-IP for auth, per-userId for API routes), login-specific rate limit, account lockout, JWT HS256 algorithm pinned on verify, bcrypt max 72-char password length, Zod input validation, JWT auth with refresh token rotation, structured Pino logging with redaction (auth events + pino-http request logging), AuditLog on task mutations (dual: sync transaction + async Redis Stream), Redis stream MAXLEN trimming, `/ready` liveness check (Postgres + Redis)
- **Pending**: XSS output escaping, security event monitoring
- **Deferred to production**: TLS/HTTPS (deployment layer), Redis authentication (internal network isolation sufficient for dev), fail-closed rate limiting (passOnStoreError remains true for dev)

## Rate Limiting

Three limiters, all in `api/src/middleware/rateLimiter.ts`:

| Export | Window | Max | Key | Applied to |
|---|---|---|---|---|
| `authRateLimiter` | 15 min | 100 | `req.ip` | `POST /auth/register`, `/auth/refresh`, `/auth/logout` |
| `loginRateLimiter` | 15 min | 10 | `req.ip` | `POST /auth/login` only — tighter to limit credential stuffing |
| `apiRateLimiter` | 15 min | 300 | `res.locals.user.userId` | All `/api/v1/tasks/*` and `/api/v1/boards/*` routes (after `authMiddleware`) |

- Store: `rate-limit-redis` `RedisStore` backed by the ioredis singleton in `api/src/lib/redis.ts`
- **Each limiter has a unique Redis key prefix** (`rl:auth:`, `rl:login:`, `rl:api:`). Without unique prefixes all three limiters share the same counter for a given IP, which caused test failures when `/register` requests consumed the `/login` quota. Any new limiter must pass a distinct prefix to `makeRedisStore(prefix)`.
- The `rl:*` glob in `cleanDatabase()` covers all three prefixes — no change needed there when adding a new limiter as long as the prefix starts with `rl:`.
- `app.set('trust proxy', 1)` in `app.ts` is required so `req.ip` reflects the real client IP from nginx
- Exceeded: `next(new AppError('Too many requests...', 429, 'RATE_LIMIT_EXCEEDED'))` → standard error envelope
- Fail-open (`passOnStoreError: true`): when Redis is unavailable, requests pass through instead of returning 500
- `apiRateLimiter` logs a `logger.warn` if `res.locals.user.userId` is unexpectedly missing and falls back to `req.ip`

## Account Lockout

- Key pattern: `lockout:{email}` in Redis, value = failure count (integer string)
- TTL: 900 s (15 min), set with `NX` on first failure to keep a fixed window
- Threshold: 5 consecutive failures → subsequent logins return 429 `ACCOUNT_LOCKED` without hitting the DB
- Reset: successful login deletes the key with `redis.del(lockKey)`
- Race note: the del-then-incr sequence on a concurrent failure has an acceptable race — worst case is one extra lockout cycle (documented in `authController.ts`)

---

## Logging

**Library**: Pino (`pino@^9`) in both `api/` and `worker/`. `pino-http@^10` in `api/` only. `pino-pretty` is a devDependency in both — never the production transport. No other logger may be introduced.

**Configuration** — `api/src/lib/logger.ts` and `worker/src/lib/logger.ts` are identical:
- Level: `process.env['LOG_LEVEL'] ?? 'info'`. `debug` is appropriate for local dev; `info` in production.
- Transport: `pino-pretty` (colorized) when `NODE_ENV !== 'production'`; plain JSON otherwise.
- Redaction: applied at log time via Pino's `redact.censor: '[REDACTED]'`. Wildcard paths match **one level deep only** — if deeply nested objects are logged, add explicit dot-separated paths.

**Redaction paths**:
```
req.headers.authorization
req.headers.cookie
*.password
*.token
*.refreshToken
*.accessToken
*.email
```

**Call shape** — always pass a single object with a `msg` key:
```typescript
logger.info({ msg: 'AuditLog written', taskId, action, msgId });
logger.error({ msg: 'xadd failed', error: err.message });
```
Never log raw strings as the first argument — Pino treats the first string as the message but the object form is required here for structured output.

**What never appears in logs** (rules.md hard rule): emails, passwords, tokens, names, or any personal data. The redact list is a backstop — do not rely on it; keep PII out of log calls entirely.

**Request logging** — `api/src/middleware/httpLogger.ts` wraps `pino-http`. Mounted in `app.ts` after `express.json`, before route handlers. Logs one line per response: `method`, `url`, `statusCode`, `responseTime` (ms), `requestId`. Skips `/health` and `/ready`.

---

## Health and Readiness

Two endpoints, both before the auth/rate-limit middleware chain in `app.ts`. Neither is behind `authMiddleware` or `apiRateLimiter`.

| Endpoint | Checks | 200 body | 503 body |
|---|---|---|---|
| `GET /health` | None — static response | `{ success: true, message: 'OK' }` | — |
| `GET /ready` | Postgres (`SELECT 1`) + Redis (`PING`) | `{ success: true, message: 'OK' }` | `{ success: false, message: 'Service unavailable', code: 'NOT_READY' }` |

- `/health` is used by the Docker healthcheck on the `api` service (fast, no I/O).
- `/ready` is intended for load balancer readiness gates; it fails (503) if either Postgres or Redis is unreachable.
- Both are excluded from `pino-http` request logging to avoid log noise.

---

## Request ID

- **Header name**: `X-Request-Id`
- **Generation**: nginx generates `$request_id` (built-in since nginx 1.11.0) and sets it on the upstream request (`proxy_set_header X-Request-Id $request_id`).
- **Fallback**: `api/src/middleware/httpLogger.ts` reads `req.headers['x-request-id']`; if absent (direct container access, nginx bypassed in dev), falls back to `crypto.randomUUID()`.
- **In logs**: appears as `requestId` on every `pino-http` request log line.
- nginx access logs and Pino API logs share the same ID in normal stack operation.

---

## Worker DLQ — Supplement to Redis Streams

Supplements the "Redis Streams — Event Pipeline" section above.

**Dead-letter stream**: `tasks:events:dead`  
**Fields written** on DLQ entry: all original message fields (`taskId`, `action`, `userId`, `payload`) plus:
- `originalMsgId` — the Redis stream message ID from `tasks:events`
- `error` — the error message string from the last failed attempt

**Retry threshold**: 3 attempts. Tracked in `Map<msgId, number>` (`attemptCounts`) in `worker/src/index.ts`. In-memory — resets on worker restart. After a restart, XAUTOCLAIM reclaims the pending message and the counter starts from 0, giving at most 3 additional retries per restart cycle.

**Reclaim policy**: `XAUTOCLAIM` with `PENDING_IDLE_MS = 10_000` (10s). Runs at the top of every consume loop iteration before `XREADGROUP`. Batch size: 10. Messages idle in the pending list for more than 10s are re-delivered to the same consumer.

**DLQ stream cap**: `MAXLEN ~ 1000` (approximate trimming on every `XADD` to the dead-letter stream).
