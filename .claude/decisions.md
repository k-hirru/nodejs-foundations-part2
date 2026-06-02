# FlowBoard — Open Decisions

These items were TBD at the start of the project. Each must be filled in before work in that area begins. Do not guess or default silently — surface the question and update this file when resolved.

---

## Decisions made — 2026-05-15

### TypeScript compiler options
**Decision**: `module: "Node16"`, `moduleResolution: "node16"`, `target: "ES2022"`, `outDir: "dist"`, `rootDir: "src"`, full strict set (`strict`, `noImplicitAny`, `strictNullChecks`, `strictFunctionTypes`, `strictPropertyInitialization`, `noImplicitReturns`, `noUncheckedIndexedAccess`, `esModuleInterop`).  
**Decided by**: Session setup, 2026-05-15.  
**Applies to**: Both `api/tsconfig.json` and `worker/tsconfig.json` — identical settings.

### Error handling pattern
**Decision**: `AppError` class in `api/src/errors/AppError.ts`. `globalErrorHandler` is the last middleware in `app.ts`. Error envelope is exactly `{ success: false, message: string, code: string }`. Stack traces suppressed when `NODE_ENV === 'production'`. Prisma errors and TypeErrors fall through to the 500 fallback.  
**Decided by**: Session setup, 2026-05-15.

### API response envelope
**Decision**: Success: `{ success: true, data: T }`. Error: `{ success: false, message: string, code: string }`. All routes prefixed `/api/v1/`.  
**Decided by**: Session setup, 2026-05-15.

### Docker infrastructure
**Decision**: Five-service stack — postgres:16-alpine, redis:7-alpine, api (build: ./api), worker (build: ./worker), nginx:alpine. OpenSSL installed in both builder and runner stages of the API image. nginx uses Docker DNS resolver (`127.0.0.11`) with runtime upstream resolution. API health check on `/health` with `start_period: 30s`. Nginx waits for `api: condition: service_healthy`.  
**Decided by**: Session setup, 2026-05-15.

### Worker keep-alive
**Decision**: Worker process stays alive via an ioredis connection. Not a fire-and-forget script — must remain running. SIGTERM handler calls `redis.disconnect()` and exits 0.  
**Decided by**: Session setup, 2026-05-15.

---

## Decisions made — 2026-05-25

### Pagination

**Decision**: Split by entity:

- **Boards** (`GET /api/v1/boards`) — offset-based. Boards are low-cardinality per user; a total count is useful for UI pagination controls; page-jumping is expected. Response shape: `{ data: Board[], total: number, page: number, pageSize: number }`.
- **Tasks** (`GET /api/v1/boards/:boardId/tasks`) — cursor-based (Prisma keyset on `id`). Tasks are high-cardinality and frequently mutated; offset pagination produces ghost rows and skips as inserts/deletes shift the window. Prisma implementation: `cursor: { id: lastId }, skip: 1, take: N`. Response shape: `{ data: Task[], nextCursor: string | null }` where `nextCursor` is the `id` of the last item in the current page, or `null` when no more pages exist.
- **AuditLog GET endpoint** (if added in future) — cursor-based, same shape as tasks. AuditLog is append-only and unbounded; offset scanning at high row counts is costly and total count is not meaningful. The worker itself uses Redis Stream IDs via `XREADGROUP`/`XAUTOCLAIM` — those are already cursor-based and require no separate pagination decision.

**Decided by**: Session, 2026-05-25.  
**Date**: 2026-05-25.

---

### Testing framework
**Question**: Jest or Vitest? Co-located (`*.test.ts`) or `__tests__/` directory?

Options:
- Jest — more ecosystem coverage, heavier setup
- Vitest — faster, native TypeScript, same API as Jest

**Decision**: Jest + Supertest + ts-jest. Test files live in `api/tests/integration/` (one file per router plus `worker` and `z_rateLimiter`). ts-jest is configured with a dedicated `tsconfig.test.json` that overrides `module: "CommonJS"` and `rootDir: "."` so it can compile files outside `src/` without conflicting with the build tsconfig.  
**Decided by**: Session, 2026-05-21.  
**Date**: 2026-05-21.

---

### Coverage target
**Question**: Minimum acceptable test coverage percentage?

**Decision**: 80% lines, functions, branches, and statements. Enforced via Jest `coverageThreshold` in `api/jest.config.ts`. Coverage is collected from `src/controllers/**`, `src/middleware/**`, and `src/routes/**`.  
**Decided by**: Session, 2026-05-21.  
**Date**: 2026-05-21.

---

### Role / permission model
**Question**: Does FlowBoard need roles (`ADMIN`, `MEMBER`) or is ownership-based access sufficient?

Affects: JWT payload shape `IUserPayload`, authorization middleware, Prisma schema.

**Decision**: Ownership-based access is sufficient for now. `Board.ownerId` (FK to `User`) is the single authority for read/write/delete access. Tasks are scoped transitively through their parent board's `ownerId`. No role fields in `IUserPayload` or the schema. Revisit if multi-member boards are required.  
**Decided by**: Session, 2026-05-21.  
**Date**: 2026-05-21.

---

### Auth refresh tokens
**Question**: Should the API issue refresh tokens alongside access tokens?

Affects: auth controller, token storage, security posture.

**Decision**: Refresh token rotation implemented. Access tokens (15m, signed with `JWT_SECRET`) and refresh tokens (7d, signed with `REFRESH_SECRET`) are issued together on register and login. Refresh tokens stored in Redis as `refresh:{userId}:{tokenId}` (value `"1"`, 7d TTL). `POST /api/v1/auth/refresh` rotates both tokens using `redis.getdel()` for atomic replay protection. `POST /api/v1/auth/logout` invalidates the refresh token in Redis and returns 204.  
**Decided by**: Session, 2026-05-21.  
**Date**: 2026-05-21.

---

### Seed data strategy
**Question**: How should development seed data be created and reset?

Options: `prisma/seed.ts` via `prisma db seed`, dedicated `npm run seed` script, or Docker init SQL.

**Decision**: `api/prisma/seed.ts` run via `npx prisma db seed` (hooked through `"prisma.seed"` in `api/package.json`). Uses `upsert` with fixed UUIDs for idempotency. A separate `api/tsconfig.seed.json` extends the main tsconfig with `rootDir: "."` so ts-node can compile the file outside `src/`.  
**Decided by**: Session, 2026-05-15.  
**Date**: 2026-05-15.

---

### Prisma client singleton location
**Question**: Confirm `api/src/lib/db.ts` as the single export point for the Prisma client.

**Decision**: `api/src/lib/db.ts` — single shared `PrismaClient` instance, exported as default. Import as `import db from '../lib/db.js'`. Worker has its own singleton at `worker/src/lib/db.ts` (separate process, separate connection pool).  
**Decided by**: Tasks route implementation session.  
**Date**: 2026-05-15.

---

### TLS / HTTPS

**Decision**: Not implemented at the application or nginx layer. TLS termination belongs at the deployment layer (load balancer, cloud ACM, or a provisioned reverse proxy with certificates). nginx already forwards `X-Forwarded-Proto` so the app is ready for TLS offload without code changes. For this training environment, plaintext on port 80 is acceptable within the Docker internal network.  
**Decided by**: OWASP security audit session, 2026-05-22.  
**Date**: 2026-05-22.  
**Revisit trigger**: When deploying to a real host or cloud provider with a domain name. At that point: obtain certs (e.g., certbot or ACM), configure nginx for SSL termination, add HSTS to nginx config, redirect port 80 → 443.

---

### Redis authentication

**Decision**: No Redis password (`requirepass`) configured. The Redis service is bound to `flowboard_net` (Docker internal bridge network) with no published host port. All containers on that network are trusted services in this stack. Adding `requirepass` requires coordinating a shared secret across all three consumers (api, worker, test runner) and adds operational complexity with no security benefit in the current single-machine Docker setup.  
**Decided by**: OWASP security audit session, 2026-05-22.  
**Date**: 2026-05-22.  
**Revisit trigger**: Multi-tenant hosting, shared infrastructure, or the Redis port is published to the host or an external network.

---

### Rate-limiter fail-open (`passOnStoreError`)

**Decision**: `passOnStoreError: true` on all three rate limiters (`authRateLimiter`, `loginRateLimiter`, `apiRateLimiter`). When Redis is unavailable, requests pass through rather than returning 500. For this training environment where Redis may be stopped and restarted independently, fail-open keeps the API functional during Redis downtime. The tradeoff is that rate limiting is silently disabled during a Redis outage.  
**Decided by**: OWASP security audit session, 2026-05-22.  
**Date**: 2026-05-22.  
**Revisit trigger**: Production deployment where Redis is a managed, always-available service. At that point, set `passOnStoreError: false` so a Redis failure returns 503 rather than bypassing rate limits.

---

### Zod schema strictness (`.strict()` vs strip mode)

**Decision**: All Zod schemas use the default strip mode — unknown fields are silently discarded rather than rejected. `.strict()` is not applied to any schema. `validateBody` assigns `req.body = result.data` after parsing, so only declared fields ever reach controllers. Adding `.strict()` would cause clients that send extra fields to receive 422, a breaking change with no security benefit given the middleware reassignment. Convention documented in `conventions.md` under Error Handling Conventions.  
**Decided by**: OWASP security audit session, 2026-05-22.  
**Date**: 2026-05-22.  
**Revisit trigger**: Never, unless a handler is introduced that reads `req.body` directly without going through `validateBody`.

---

### Audit log strategy — sync transaction vs async Redis Stream
**Question**: Should audit logging be synchronous (in-transaction with the task mutation) or async (via Redis Stream consumer)?

**Decision**: Dual audit trail. Controllers retain the lean `AuditLog` write inside the Prisma transaction (atomicity guarantee — if the DB write fails, no audit entry is created). Separately, after each successful DB write, `publishTaskEvent` is called fire-and-forget (no `await`) to publish to `tasks:events`. The worker consumer group writes a richer `AuditLog` row with `taskId`, `payload` (full JSON), and `processedAt`. Worker entries are distinguishable from controller entries by `processedAt IS NOT NULL`. This avoids replacing a guaranteed-atomic audit with an eventually-consistent one.  
**Decided by**: Session, 2026-05-21.  
**Date**: 2026-05-21.

---

## Decisions made — 2026-05-24

### Structured logger — Pino (replaces Winston)

**Decision**: Pino (`pino@^9`, `pino-http@^10`) is the structured logger for both `api/` and `worker/`. Winston was installed during the Day 8 session (worker consumer loop) without a decision record; it is not specified in the Days 13-14 assignment and has been removed. Pino is lower-overhead, ships its own TypeScript types, and integrates with `pino-http` for request logging. `pino-pretty` is a devDependency in both packages — activated only when `NODE_ENV !== 'production'`.  
**Decided by**: Days 13-14 session, 2026-05-24.

---

### /ready endpoint dependency policy

**Decision**: `GET /ready` returns 200 only when both Postgres and Redis are reachable (Postgres: `SELECT 1`; Redis: `PING`). Without Redis, refresh token rotation fails (tokens stored as `refresh:{userId}:{tokenId}` in Redis), account lockout counters don't write, and rate limiting silently disables. Access tokens are 15 minutes; after expiry no session can be renewed without Redis. Both dependencies are required.  
**Decided by**: Days 13-14 session, 2026-05-24.

---

### Request ID generation source

**Decision**: nginx generates `$request_id` (built-in since nginx 1.11.0) and forwards it to the API as the `X-Request-Id` header. The Express `httpLogger` middleware (`pino-http`) reads `req.headers['x-request-id']` and falls back to `crypto.randomUUID()` if the header is absent (direct container access in dev or nginx bypassed). nginx access logs and Pino API logs share the same ID in normal stack operation.  
**Decided by**: Days 13-14 session, 2026-05-24.

---

### Worker retry count persistence

**Decision**: Retry counts stay in the in-memory `Map<string, number>` (`attemptCounts` in `worker/src/index.ts`). A worker restart resets the counter; the message is reclaimed by `XAUTOCLAIM` (10s idle threshold) and gets at most 3 more attempts per restart cycle before reaching the dead-letter stream — not infinite retries. Acceptable tradeoff for training context. Production deployment should persist counts in a Redis hash keyed by message ID.  
**Decided by**: Days 13-14 session, 2026-05-24.  
**Revisit trigger**: Production deployment or any environment where the worker restarts frequently.

---

### Worker healthcheck strategy

**Decision**: Worker writes `Date.now()` to `/tmp/heartbeat` on startup and every 30 seconds. Docker healthcheck uses `find /tmp/heartbeat -mmin -1` (busybox sh, no extra dependencies). Interval: 30s; retries: 3; start_period: 15s. Detects a running-but-frozen worker; Docker restart policy handles crash recovery.  
**Decided by**: Days 13-14 session, 2026-05-24.

---

## Decisions made — 2026-05-24 (post-audit fixes)

### CORS origin — production startup guard

**Decision**: CORS origin defaults to `*` in development only (`NODE_ENV !== 'production'`). In production, `CORS_ORIGIN` environment variable must be set explicitly; the process throws at startup if it is absent. Rationale: silent wildcard in production is a security vulnerability — all browser clients from any origin would be allowed. `app.ts` enforces this at module load time via an IIFE that throws before Express can bind. `.env.example` documents the requirement.  
**Decided by**: Post-audit fix session, 2026-05-24.

---

### nginx healthcheck — use 127.0.0.1 not localhost

**Decision**: The nginx Docker healthcheck uses `http://127.0.0.1/nginx-health` instead of `http://localhost/nginx-health`. In nginx:alpine, `localhost` resolves to IPv6 `[::1]` but nginx listens on IPv4 only (`listen 80;`), causing every healthcheck to fail with "Connection refused". Forcing `127.0.0.1` ensures the wget probe reaches the IPv4 listener.  
**Decided by**: Post-audit fix session, 2026-05-24.

---

## Decisions made — 2026-05-28

### Ownership violations — 403 vs 404

**Decision**: All ownership violations on existing resources return `403 FORBIDDEN`. When a resource does not exist the response is `404 *_NOT_FOUND`. See `conventions.md → Authorization Conventions` for the full rationale. UUID v4 keys make 403 non-enumerable — IDs are not guessable — so 403 leaks no useful information. A session audit surfaced a recalled "Google Keep model" (404 for wrong owner) that was never actually a formal decision; on audit the code, tests, and `conventions.md` were all consistently 403. 403 is retained. Any new ownership check (including `listTasks`) must match this pattern.  
**Decided by**: Session, 2026-05-28.

---

### Task list cursor ordering — createdAt + id vs id-only

**Decision**: `GET /api/v1/boards/:id/tasks` uses `orderBy: [{ createdAt: 'asc' }, { id: 'asc' }]` — oldest-first, `id` as tiebreaker for same-millisecond creates. This deviates from the implied `id`-only ordering in the Pagination decision (2026-05-25): UUID v4 ordering on `id` alone is non-chronological (random), which is correct for keyset pagination coverage but produces a task order users cannot reason about. The cursor shape is unchanged — `nextCursor` is still the last item's `id` string. Prisma positions the cursor in the sort order defined by `orderBy`, so a unique `id` cursor works correctly with a multi-field `orderBy`.  
**Index note**: `@@index([boardId, createdAt])` should be added to `api/prisma/schema.prisma` before production deployment to support efficient `WHERE boardId = $1 ORDER BY createdAt` queries at scale. Deferred from this session — add it before any production-load migration.  
**Decided by**: Session, 2026-05-28.
