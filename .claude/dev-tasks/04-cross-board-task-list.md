# 04 — Cross-board task list (GET /api/v1/tasks)

**Tier:** soon  
**Status:** todo  
**Effort:** 1 session  
**Dependencies:** Read Task 07 before implementing (design dependency — see below)

---

## Open decisions

**Pagination style for the cross-board list?**

The board-scoped task list (`GET /boards/:id/tasks`) uses cursor pagination. The new global list should use the same style for consistency with tasks. Confirm before implementing.

**Should filter parameters be accepted on day one even if not yet implemented?**

Yes — see sequencing note below. The route should accept the query params defined in Task 07's contract and silently ignore them until Task 07 is implemented. This avoids a breaking change to the URL contract when filtering is added later.

---

## Problem

The only task list endpoint is `GET /api/v1/boards/:id/tasks`, scoped to a single board. There is no `GET /api/v1/tasks` to list all tasks belonging to the current user across all boards.

Manifests as an absence: `api/src/routes/tasks.ts:33–36` has only `/:id` CRUD routes, no `GET /` list route. The tasks router is mounted at `/api/v1/tasks` in `api/src/app.ts:52`.

To build a "my tasks" dashboard today, a client must:
1. `GET /boards` — get all board IDs (paginated, up to 100 per page)
2. For each board: `GET /boards/:id/tasks` — get tasks for that board

With the default 300 req/15min API rate limit, a user with 15 boards consumes 16 requests for a single "load everything" operation.

---

## Why it matters

Any task dashboard, "due today" view, or cross-board priority queue requires a single endpoint that returns tasks across all of the user's boards. Without it, the client must implement N+1 fan-out logic and coordinate pagination across multiple independent cursor streams.

---

## Sequencing note

**Read Task 07 before writing any code for this task.**

Task 07 defines the filter and sort query parameter contract (`?status=`, `?priority=`, `?sort=`, etc.). That same contract should be accepted by this endpoint from day one — even if the filtering logic is not yet implemented. Accepting the params and ignoring them costs nothing. Adding them to an endpoint that a client already depends on is a breaking change.

Minimum approach: define the query schema with optional filter params (all optional, all ignored in the Prisma query), document them as "accepted but not yet active," and implement the actual filtering in Task 07.

---

## Scope

### `api/src/controllers/taskController.ts`
- Add a `listTasks` handler (different from `boardController.listTasks`):
  - Reads `userId` from `res.locals.user`
  - Queries `db.task.findMany({ where: { board: { ownerId: userId } }, ... })` — ownership via relation join
  - Cursor pagination matching the board-scoped task list style: `cursor`, `limit` params
  - Returns `{ success: true, data: tasks, pagination: { nextCursor } }`

### `api/src/routes/tasks.ts`
- Define a `listTasksQuerySchema` with cursor/limit (and placeholder filter params from Task 07's design)
- Add `router.get('/', validateQuery(listTasksQuerySchema), listTasks)` — this route must come before `router.get('/:id', ...)` in Express route registration order

### `README.md`
- Add `GET /api/v1/tasks` to the Tasks section with query params, response shape, and pagination behavior

### `conventions.md`
- Note the route ordering requirement: `GET /` before `GET /:id` in the same router to avoid Express treating `/` as a param

---

## Acceptance criteria

- [ ] `GET /api/v1/tasks` returns 200 with tasks from all of the authenticated user's boards
- [ ] Tasks from boards belonging to other users are not included
- [ ] Cursor pagination works: `?limit=5` returns 5 tasks; response includes `nextCursor` when more exist
- [ ] `?cursor=<uuid>` fetches the next page from the correct position
- [ ] An empty result (no tasks) returns `{ success: true, data: [], pagination: { nextCursor: null } }`
- [ ] `GET /api/v1/tasks/:id` still works (route ordering is correct)
- [ ] `npx tsc --noEmit` passes in `api/`

---

## Tests required

In `api/tests/integration/tasks.test.ts`:
- User with tasks on multiple boards: `GET /tasks` returns all of them
- User B cannot see User A's tasks: `GET /tasks` for User B returns only User B's tasks
- Cursor pagination: create 6 tasks, `?limit=5` returns 5 + `nextCursor`; follow cursor returns remaining 1 + `nextCursor: null`
- No tasks: returns `{ data: [], pagination: { nextCursor: null } }`
- Unauthenticated: 401

---

## Docs to update

- `README.md` — new route in Tasks section, query params table, response shape, pagination behavior
- Postman collection — add `GET /tasks` request
- `decisions.md` — record the pagination style decision for the cross-board list
