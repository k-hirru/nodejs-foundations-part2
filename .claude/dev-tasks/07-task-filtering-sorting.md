# 07 — Task filtering and sorting

**Tier:** later  
**Status:** todo  
**Effort:** 1–2 sessions  
**Dependencies:** Task 06 (index should be in place before filtering queries run at scale); Task 08 (if due-date filtering is in scope)

---

## Open decisions

**Which filter parameters should be supported in v1?**

Candidates:
- `?status=TODO|IN_PROGRESS|REVIEW|DONE` — filter by a single status value
- `?priority=LOW|MEDIUM|HIGH` — filter by a single priority value
- `?sort=createdAt|updatedAt|priority` — sort field (direction always asc or also a param?)
- `?order=asc|desc` — sort direction
- `?dueDate=2026-06-15` — filter by due date (requires Task 08 first)

**Decide the exact param names and accepted values before implementing.** Once a client integrates against these params, they are a breaking change to remove.

**Should multiple status values be allowed (e.g., `?status=TODO,IN_PROGRESS`)?**

Multi-value params require either repeated params (`?status=TODO&status=IN_PROGRESS`) or comma-split parsing. Decide the approach before writing the Zod schema.

**What is the default sort order for the global task list?**

The board-scoped list defaults to `createdAt ASC`. The global list should match, but confirm.

---

## Problem

All task list endpoints return tasks in a hardcoded order (`createdAt ASC, id ASC`) with no filtering. There is no way to query "all my high-priority tasks" or "tasks in IN_PROGRESS across all boards" without fetching everything and filtering client-side.

Current board-scoped list: `api/src/controllers/boardController.ts:135–141` — no `where` clauses beyond `boardId`.  
No global list exists yet (see Task 04).

Note: `status` filtering is only meaningful after Task 01 (status transitions) is implemented. Without Task 01, every task has `status: "TODO"` and the filter always returns everything or nothing.

---

## Why it matters

"Show me my high-priority tasks" and "show me everything in progress" are the two most common task-manager queries. Without filtering, the client must over-fetch and filter in memory, which breaks down as data grows and is incompatible with server-side pagination.

---

## Scope

### Query param contract (define this first, before code)

Propose and record in `decisions.md`:

| Param | Values | Example |
|---|---|---|
| `status` | `TODO`, `IN_PROGRESS`, `REVIEW`, `DONE` | `?status=IN_PROGRESS` |
| `priority` | `LOW`, `MEDIUM`, `HIGH` | `?priority=HIGH` |
| `sort` | `createdAt`, `updatedAt`, `priority` | `?sort=priority` |
| `order` | `asc`, `desc` | `?order=desc` |

All params optional. Unknown values → 422 `VALIDATION_ERROR`.

### `api/src/routes/boards.ts`
- Extend `listTasksQuerySchema` to include the optional filter/sort params above
- `z.enum([...]).optional()` for status, priority, sort, order

### `api/src/routes/tasks.ts`
- Extend the global `listTasksQuerySchema` (from Task 04) with the same params
- The schema in both routers should be identical or shared via a common module

### `api/src/controllers/boardController.ts` — `listTasks`
- Build a Prisma `where` object from the validated query params
- Build `orderBy` from `sort` and `order` params, falling back to `[{ createdAt: 'asc' }, { id: 'asc' }]`

### `api/src/controllers/taskController.ts` — `listTasks` (Task 04)
- Same filter/sort logic as above, applied to the cross-board query

### `README.md`
- Update both task list endpoint descriptions with the filter/sort query params table

---

## Acceptance criteria

- [ ] `GET /boards/:id/tasks?status=TODO` returns only TODO tasks for that board
- [ ] `GET /boards/:id/tasks?priority=HIGH` returns only HIGH priority tasks
- [ ] `GET /tasks?status=IN_PROGRESS` returns IN_PROGRESS tasks across all boards (requires Task 04)
- [ ] `GET /tasks?sort=priority&order=desc` returns tasks sorted highest priority first
- [ ] Invalid param values (e.g., `?status=INVALID`) return 422 `VALIDATION_ERROR`
- [ ] Combining filters works: `?status=TODO&priority=HIGH` returns tasks matching both
- [ ] Cursor pagination still works correctly when filters are applied
- [ ] No filters (baseline) continues to work as before
- [ ] `npx tsc --noEmit` passes in `api/`

---

## Tests required

In `api/tests/integration/tasks.test.ts` and `boards.test.ts`:
- Create tasks with varied statuses and priorities; assert filtered results are correct
- Assert cursor pagination works with an active filter (cursor position is scoped to the filtered set)
- Assert invalid param values return 422

---

## Docs to update

- `README.md` — both task list route descriptions, new query params table
- `decisions.md` — resolved decision for the filter/sort param contract
- Postman collection — add filtered request examples
