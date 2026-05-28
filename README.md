# FlowBoard

Production-grade task management REST API. Monorepo: an Express/Prisma API service and a Redis Streams worker for async audit logging.

## Stack

| Layer | Technology |
|---|---|
| Runtime | Node.js 20 (Alpine) |
| Language | TypeScript 5 — strict mode |
| API | Express 4 |
| ORM | Prisma 5 · PostgreSQL 16 |
| Cache / streams | Redis 7 · ioredis |
| Auth | JWT (access 15 m) + refresh token rotation (7 d) |
| Validation | Zod 3 |
| Security | Helmet · CORS · express-rate-limit (Redis-backed) |
| Logging | Pino 9 + pino-http 11 — structured JSON, request logging, PII redaction |
| Proxy | Nginx (port 80 → api:3000) |
| Tests | Jest 30 · Supertest · ts-jest |

## Services

| Service | Image | Exposed port | Healthcheck |
|---|---|---|---|
| `postgres` | postgres:16-alpine | internal only | `pg_isready` |
| `redis` | redis:7-alpine | internal only | `redis-cli ping` |
| `api` | ./api | 3000 (direct, dev) · 80 (via nginx) | `GET /health` |
| `worker` | ./worker | — | `/tmp/heartbeat` file (30 s) |
| `nginx` | nginx:alpine | 80 | `GET /nginx-health` |

## Quick start

```bash
cp .env.example .env          # fill in secrets
docker compose up --build -d
docker compose ps             # all 5 services healthy
curl http://localhost/health  # { "success": true, "message": "OK" }
curl http://localhost/ready   # { "success": true, "message": "OK" } — probes Postgres + Redis
```

## Environment variables

| Variable | Purpose |
|---|---|
| `POSTGRES_DB` | Database name |
| `POSTGRES_USER` | Postgres superuser |
| `POSTGRES_PASSWORD` | Postgres superuser password |
| `DATABASE_URL` | Prisma connection string |
| `REDIS_URL` | ioredis connection string |
| `JWT_SECRET` | Signs access tokens (min 32 chars) |
| `REFRESH_SECRET` | Signs refresh tokens — must differ from `JWT_SECRET` |
| `JWT_EXPIRES_IN` | Access token lifetime (default `15m`) |
| `CORS_ORIGIN` | Allowed CORS origin. **Required in production** — process crashes at startup if unset when `NODE_ENV=production`. Defaults to `*` in development only. |
| `NODE_ENV` | `development` or `production` |
| `PORT` | API HTTP port (default `3000`) |
| `LOG_LEVEL` | Pino log level: `debug` · `info` · `warn` · `error` (default `info`) |

## API reference

All routes prefixed `/api/v1/`. All responses use the standard envelope:

```json
{ "success": true, "data": <T> }
{ "success": false, "message": "...", "code": "ERROR_CODE" }
```

### Observability — no token required, not rate-limited

| Method | Path | Success | 503 condition |
|---|---|---|---|
| GET | `/health` | 200 `{ success: true, message: "OK" }` | never (static) |
| GET | `/ready` | 200 `{ success: true, message: "OK" }` | Postgres or Redis unreachable |
| GET | `/nginx-health` | 200 `OK` (plain text, nginx only) | nginx process down |

`/ready` is intended for load balancer readiness probes. `/health` is used by Docker's internal healthcheck polling.

Neither endpoint appears in the pino-http request log (excluded via `autoLogging.ignore`).

### Auth — no token required

| Method | Path | Body | Success | Rate limit |
|---|---|---|---|---|
| POST | `/auth/register` | `{ email, password }` | 201 + tokens | 100 req / 15 min per IP |
| POST | `/auth/login` | `{ email, password }` | 200 + tokens | 10 req / 15 min per IP |
| POST | `/auth/refresh` | `{ refreshToken }` | 200 + new tokens | 100 req / 15 min per IP |
| POST | `/auth/logout` | `{ refreshToken }` | 204 | 100 req / 15 min per IP |

Token response shape: `{ accessToken: string, refreshToken: string }`

Password constraints: 8–72 characters. The 72-char upper bound prevents bcrypt silent truncation.

### Boards — Bearer token required · rate-limited (300 req / 15 min per user)

| Method | Path | Body / Query | Success |
|---|---|---|---|
| GET | `/boards` | `?page=1&pageSize=20` | 200 + `Board[]` + pagination |
| POST | `/boards` | `{ name }` | 201 + `Board` |
| GET | `/boards/:id` | — | 200 + `Board` |
| PATCH | `/boards/:id` | `{ name }` | 200 + `Board` |
| DELETE | `/boards/:id` | — | 204 (cascades tasks) |
| GET | `/boards/:id/tasks` | `?cursor=<uuid>&limit=20` | 200 + `Task[]` + pagination |

Board shape: `{ id, name, ownerId, createdAt }`

**GET /boards pagination** (offset-based):
- `page` — default `1`, min `1`
- `pageSize` — default `20`, min `1`, max `100`
- Response: `{ success: true, data: Board[], pagination: { total, page, pageSize } }`

**GET /boards/:id/tasks pagination** (cursor-based, oldest-first):
- `cursor` — optional UUID from the previous page's `nextCursor`
- `limit` — default `20`, min `1`, max `100`
- Response: `{ success: true, data: Task[], pagination: { nextCursor: string | null } }`
- `nextCursor` is `null` on the last page

### Tasks — Bearer token required · rate-limited (300 req / 15 min per user)

| Method | Path | Body | Success |
|---|---|---|---|
| POST | `/tasks` | `{ title, boardId, priority, description? }` | 201 + `Task` |
| GET | `/tasks/:id` | — | 200 + `Task` |
| PATCH | `/tasks/:id` | `{ title?, priority? }` | 200 + `Task` |
| DELETE | `/tasks/:id` | — | 204 |

Task shape: `{ id, title, description, status, priority, boardId, createdAt, updatedAt }`

`priority` enum: `LOW` · `MEDIUM` · `HIGH`  
`status` enum (read-only via HTTP — set by the worker): `TODO` · `IN_PROGRESS` · `REVIEW` · `DONE`

Access control: boards and tasks are scoped to the authenticated user's `ownerId`. Requests for another user's resources return `403 FORBIDDEN`.

### Error codes

| Code | Status | Meaning |
|---|---|---|
| `UNAUTHORIZED` | 401 | Missing or invalid Bearer token |
| `INVALID_CREDENTIALS` | 401 | Wrong email or password |
| `INVALID_REFRESH_TOKEN` | 401 | Expired, malformed, or already-used refresh token |
| `EMAIL_TAKEN` | 409 | Email already registered |
| `VALIDATION_ERROR` | 422 | Zod schema failure — `message` lists the failing fields |
| `INVALID_ID` | 400 | Path parameter is not a valid UUID |
| `BOARD_NOT_FOUND` | 404 | Board does not exist or belongs to another user |
| `TASK_NOT_FOUND` | 404 | Task does not exist or belongs to another user |
| `FORBIDDEN` | 403 | Authenticated user does not own this resource |
| `RATE_LIMIT_EXCEEDED` | 429 | Rate limit hit (see table above for per-route limits) |
| `ACCOUNT_LOCKED` | 429 | 5 consecutive failed logins — locked for 15 min |
| `PAYLOAD_TOO_LARGE` | 413 | Request body exceeds the 10 kb limit |
| `INTERNAL_ERROR` | 500 | Unhandled server error |

## Security

| Control | Implementation |
|---|---|
| Security headers | Helmet (CSP, X-Frame-Options, X-Content-Type-Options, …) |
| CORS | `cors` middleware — origin controlled by `CORS_ORIGIN` env var; startup crashes if unset in production to prevent accidental wildcard CORS |
| Body size limit | `express.json({ limit: '10kb' })` — returns 413 `PAYLOAD_TOO_LARGE` |
| Input validation | Zod on every mutating route — unknown fields stripped, body reassigned |
| Auth rate limit | 100 req / 15 min per IP on `/register`, `/refresh`, `/logout` |
| Login rate limit | 10 req / 15 min per IP on `/login` — tighter to limit credential stuffing |
| API rate limit | 300 req / 15 min per authenticated `userId` on boards and tasks routes |
| Account lockout | 5 consecutive bad logins locks the account for 15 min via Redis counter |
| JWT algorithm pin | `algorithms: ['HS256']` on both `verifyToken` and `verifyRefreshToken` — rejects alg:none and RS/ES variants |
| Refresh token rotation | Stored as `refresh:{userId}:{tokenId}` in Redis (7 d TTL); `getdel` provides atomic single-use replay protection |
| Password hashing | bcrypt, 12 salt rounds, max 72 chars enforced by Zod before hashing |
| Request logging | pino-http logs every response: method, url, status, duration (ms), and `X-Request-Id` on one line |
| PII-free logging | Pino structured JSON — `email`, `password`, `token`, and `req.body` are never logged; redaction list enforced at the logger level |
| Rate limiter isolation | Each limiter uses a distinct Redis key prefix (`rl:auth:`, `rl:login:`, `rl:api:`) to prevent cross-limiter counter bleed |

All rate limiters use `passOnStoreError: true` — requests pass through if Redis is unreachable rather than returning 500. Revisit for production deployments where Redis is a managed service.

## Event pipeline & audit log

Task mutations (create · update · delete) produce two audit entries:

**1. Controller (sync)** — written inside the Prisma transaction. Guarantees atomicity: if the DB write fails, no audit row is created. `processedAt` is `null`.

**2. Worker (async)** — after a successful DB write, the controller publishes to the `tasks:events` Redis Stream (fire-and-forget). The worker consumes this stream and writes a richer `AuditLog` row with `taskId`, `payload` (full event JSON), and `processedAt` timestamp. Worker entries are distinguishable by `processedAt IS NOT NULL`.

### Worker internals

The worker (`worker/src/index.ts`) is a long-running process connected to Redis:

| Parameter | Value |
|---|---|
| Stream | `tasks:events` (MAXLEN ~10 000) |
| Consumer group | `audit-group` |
| Batch size | 10 messages per `XREADGROUP` |
| Block timeout | 2 000 ms |
| Max delivery attempts | 3 |
| Pending idle threshold | 10 s (XAUTOCLAIM reclaims stalled messages) |
| Dead-letter stream | `tasks:events:dead` (MAXLEN ~1 000) |

Messages that fail 3 times are moved to `tasks:events:dead` and acknowledged on the main stream. SIGTERM triggers a clean disconnect and exits 0.

If the consumer group is deleted at runtime (Redis restart, volume wipe), the consume loop detects `NOGROUP` and re-runs `ensureConsumerGroup` before the next iteration — no manual restart required.

## Nginx

Nginx proxies port 80 → `api:3000` using Docker's internal DNS resolver (`127.0.0.11`) for per-request upstream resolution. This prevents nginx from failing on startup if the api container restarts.

| Behaviour | Detail |
|---|---|
| Request ID | `$request_id` generated by nginx, forwarded as `X-Request-Id`; API logs include the same ID as `requestId` |
| Proxy timeouts | connect 5 s · read 60 s · send 60 s |
| Forwarded headers | `X-Real-IP`, `X-Forwarded-For`, `X-Forwarded-Proto`, `Host`, `X-Request-Id` |
| Self-health | `GET /nginx-health` returns 200 `OK` (no upstream call); used by Docker healthcheck |

## Testing

Tests run inside the Docker stack against a separate `flowboard_test` database.

```bash
# Run full suite
docker compose exec api npx jest --forceExit

# Run with coverage report
docker compose exec api npx jest --coverage --forceExit
```

Before the first run, create `api/.env.test` (gitignored):

```
DATABASE_URL=postgresql://<user>:<password>@postgres:5432/flowboard_test
REDIS_URL=redis://redis:6379
JWT_SECRET=<any 32+ char string>
REFRESH_SECRET=<different 32+ char string>
JWT_EXPIRES_IN=15m
NODE_ENV=test
PORT=3000
```

Get the actual credentials from the running container:

```bash
docker compose exec api sh -c 'echo $DATABASE_URL'
```

After editing any test file or `jest.config.ts`, rebuild:

```bash
docker compose up -d --build api
```

### Test suite

| Suite | File | Tests |
|---|---|---|
| Auth (register · login · refresh · logout · account lockout) | `auth.test.ts` | 17 |
| Boards (CRUD + access control + offset pagination) | `boards.test.ts` | 30 |
| Tasks (CRUD + access control + cursor pagination) | `tasks.test.ts` | 31 |
| Worker / AuditLog | `worker.test.ts` | 5 |
| Error paths (500s · P2025 race conditions) | `error-paths.test.ts` | 10 |
| Rate limiters (login · auth · api) | `z_rateLimiter.test.ts` | 5 |
| **Total** | | **98** |

Tests run serially (`maxWorkers: 1`) to prevent Redis rate-limiter counters from bleeding across files. Each file calls `cleanDatabase()` in `beforeAll`, which deletes rows in FK-safe order and flushes `rl:*` and `lockout:*` Redis keys.

Coverage threshold is 80% on all metrics (lines, branches, functions, statements). The suite currently achieves 100% on all covered source files.

The Postman collection (`api/tests/integration/flowboard.postman_collection.json`) provides additional manual tests for 413, ACCOUNT_LOCKED, and the authRateLimiter (Collection Runner, 101 iterations). After a successful logout the collection clears `{{accessToken}}` and `{{refreshToken}}`, mirroring real frontend behaviour.

## Project structure

```
.
├── api/
│   ├── prisma/
│   │   ├── schema.prisma         # User, Board, Task, AuditLog models
│   │   └── seed.ts               # dev seed data (upsert with fixed UUIDs)
│   ├── src/
│   │   ├── controllers/          # authController, boardController, taskController
│   │   ├── routes/               # Express routers + Zod schemas
│   │   ├── middleware/           # auth guard, validateBody, rateLimiter, httpLogger
│   │   ├── errors/               # AppError class + globalErrorHandler
│   │   ├── types/                # IUserPayload, Express augmentation
│   │   └── lib/                  # db, redis, jwt, events, logger
│   ├── tests/integration/        # Jest test files + helpers (client, db, auth)
│   ├── jest.config.ts
│   ├── tsconfig.json
│   └── tsconfig.test.json
├── worker/
│   └── src/
│       ├── lib/                  # db singleton, logger
│       └── index.ts              # Redis Streams consumer loop
├── nginx/
│   └── nginx.conf
├── docker-compose.yml
└── .env.example
```

## Useful commands

```bash
# Rebuild and restart a single service
docker compose up -d --build api

# Type-check without building
cd api && npx tsc --noEmit
cd worker && npx tsc --noEmit

# Apply schema changes (project uses db push — no migration files)
docker compose exec api npx prisma db push

# Regenerate Prisma client after schema change
docker compose exec api npx prisma generate

# Seed development data
docker compose exec api npx prisma db seed

# View structured logs
docker compose logs -f api
docker compose logs -f worker

# Inspect Redis state
docker compose exec redis redis-cli KEYS '*'
docker compose exec redis redis-cli XLEN tasks:events
docker compose exec redis redis-cli XLEN tasks:events:dead

# Postgres shell
docker compose exec postgres psql -U $POSTGRES_USER -d $POSTGRES_DB

# Teardown (keep data)
docker compose down

# Teardown + wipe volumes
docker compose down -v
```
