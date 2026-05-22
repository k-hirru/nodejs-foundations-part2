# FlowBoard

Production-grade task management REST API. Monorepo with an Express/Prisma API service and a BullMQ/Redis Stream worker.

## Stack

| Layer | Technology |
|---|---|
| Runtime | Node.js 20 (Alpine) |
| Language | TypeScript 5 — strict mode |
| API | Express 4 |
| ORM | Prisma 5 · PostgreSQL 16 |
| Queue / cache | Redis 7 · ioredis · BullMQ 5 |
| Auth | JWT (access 15 m) + refresh token rotation (7 d) |
| Validation | Zod 3 |
| Security | Helmet · CORS · express-rate-limit (Redis-backed) |
| Logging | Winston 3 |
| Proxy | Nginx (port 80 → api:3000) |
| Tests | Jest 30 · Supertest · ts-jest |

## Services

| Service | Image | Port |
|---|---|---|
| `postgres` | postgres:16-alpine | internal |
| `redis` | redis:7-alpine | internal |
| `api` | ./api | 3000 (direct) · 80 (via nginx) |
| `worker` | ./worker | — |
| `nginx` | nginx:alpine | 80 |

## Quick start

```bash
cp .env.example .env          # fill in secrets
docker compose up --build -d
docker compose ps             # all 5 services healthy
curl http://localhost/health  # { "success": true, "message": "OK" }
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
| `NODE_ENV` | `development` or `production` |
| `PORT` | API HTTP port (default `3000`) |

## API reference

All routes prefixed `/api/v1/`. All responses use the standard envelope:

```json
{ "success": true, "data": <T> }
{ "success": false, "message": "...", "code": "ERROR_CODE" }
```

### Auth — no token required · rate-limited (100 req / 15 min per IP)

| Method | Path | Body | Success | Description |
|---|---|---|---|---|
| POST | `/auth/register` | `{ email, password }` | 201 + tokens | Register new user |
| POST | `/auth/login` | `{ email, password }` | 200 + tokens | Login |
| POST | `/auth/refresh` | `{ refreshToken }` | 200 + new tokens | Rotate token pair |
| POST | `/auth/logout` | `{ refreshToken }` | 204 | Invalidate refresh token |

Token response shape: `{ accessToken: string, refreshToken: string }`

### Boards — Bearer token required

| Method | Path | Body | Success | Description |
|---|---|---|---|---|
| GET | `/boards` | — | 200 + array | List own boards |
| POST | `/boards` | `{ name }` | 201 + board | Create board |
| GET | `/boards/:id` | — | 200 + board | Get board |
| PATCH | `/boards/:id` | `{ name }` | 200 + board | Rename board |
| DELETE | `/boards/:id` | — | 204 | Delete board + cascade tasks |

### Tasks — Bearer token required

| Method | Path | Body | Success | Description |
|---|---|---|---|---|
| POST | `/tasks` | `{ title, boardId, priority, description? }` | 201 + task | Create task |
| GET | `/tasks/:id` | — | 200 + task | Get task |
| PATCH | `/tasks/:id` | `{ title?, priority? }` | 200 + task | Update task |
| DELETE | `/tasks/:id` | — | 204 | Delete task |

`priority` enum: `LOW` · `MEDIUM` · `HIGH`  
`status` enum (read-only via HTTP): `TODO` · `IN_PROGRESS` · `REVIEW` · `DONE`

### Error codes

| Code | Status | Meaning |
|---|---|---|
| `UNAUTHORIZED` | 401 | Missing or invalid Bearer token |
| `INVALID_CREDENTIALS` | 401 | Wrong email or password |
| `INVALID_REFRESH_TOKEN` | 401 | Expired, malformed, or already-used refresh token |
| `EMAIL_TAKEN` | 409 | Email already registered |
| `VALIDATION_ERROR` | 422 | Zod schema failure on request body |
| `INVALID_ID` | 400 | Path param is not a valid UUID |
| `BOARD_NOT_FOUND` | 404 | Board does not exist |
| `TASK_NOT_FOUND` | 404 | Task does not exist |
| `FORBIDDEN` | 403 | Resource belongs to another user |
| `RATE_LIMIT_EXCEEDED` | 429 | Auth rate limit hit |
| `INTERNAL_ERROR` | 500 | Unhandled server error |

## Audit logging

Task mutations (create · update · delete) produce two `AuditLog` rows:

1. **Controller (sync)** — written atomically inside the Prisma transaction. `processedAt` is `null`.
2. **Worker (async)** — written by the Redis Stream consumer after it processes `tasks:events`. `processedAt` is a timestamp; `taskId` and `payload` (full event JSON) are populated.

## Testing

Tests run inside the Docker stack against a separate `flowboard_test` database.

```bash
# Run full suite
docker compose exec api npx jest

# Run with coverage report
docker compose exec api npx jest --coverage
```

Before the first run, create `api/.env.test` (gitignored):

```bash
# Get the real credentials from the running container first
docker compose exec api sh -c 'echo $DATABASE_URL'

# Then write api/.env.test — same user/password, different database name:
DATABASE_URL=postgresql://<user>:<password>@postgres:5432/flowboard_test
REDIS_URL=redis://redis:6379
JWT_SECRET=<any 32+ char string>
REFRESH_SECRET=<different 32+ char string>
JWT_EXPIRES_IN=15m
NODE_ENV=test
PORT=3000
```

After editing any test file or `jest.config.ts`, rebuild the api container:

```bash
docker compose up -d --build api
```

### Test coverage

| Suite | File | Tests |
|---|---|---|
| Auth (register · login · refresh · logout) | `auth.test.ts` | 13 |
| Boards (list · create · get · update · delete) | `boards.test.ts` | 19 |
| Tasks (create · get · update · delete) | `tasks.test.ts` | 19 |
| Worker / AuditLog | `worker.test.ts` | 8 |
| Rate limiter | `z_rateLimiter.test.ts` | 3 |
| **Total** | | **62** |

## Project structure

```
.
├── api/
│   ├── prisma/
│   │   ├── schema.prisma
│   │   └── seed.ts
│   ├── src/
│   │   ├── controllers/      # request handlers
│   │   ├── routes/           # Express routers + Zod schemas
│   │   ├── middleware/        # auth, validate, rateLimiter
│   │   ├── errors/           # AppError, globalErrorHandler
│   │   └── lib/              # db, redis, jwt, events
│   ├── tests/integration/    # Jest test files + helpers
│   ├── jest.config.ts
│   ├── tsconfig.json
│   └── tsconfig.test.json
├── worker/
│   └── src/
│       ├── lib/              # db, logger
│       └── index.ts          # Redis Stream consumer loop
├── nginx/
│   └── nginx.conf
├── docker-compose.yml
└── .env.example
```

## Useful commands

```bash
# Rebuild and restart a single service
docker compose up -d --build api

# Apply schema changes (project uses db push, not migrate)
docker compose exec api npx prisma db push

# Regenerate Prisma client after schema change
docker compose exec api npx prisma generate

# Seed development data
docker compose exec api npx prisma db seed

# Prisma Studio (GUI)
docker compose exec api npx prisma studio

# View logs
docker compose logs -f api
docker compose logs -f worker

# Postgres shell
docker compose exec postgres psql -U $POSTGRES_USER -d $POSTGRES_DB

# Teardown (keep data)
docker compose down

# Teardown + wipe volumes
docker compose down -v
```
