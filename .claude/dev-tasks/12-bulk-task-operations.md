# 12 — Bulk task operations

**Tier:** later  
**Status:** todo  
**Effort:** 1–2 sessions  
**Dependencies:** Task 01 (status transitions should be implemented before bulk status update makes sense); Task 04 (cross-board list gives context for which tasks a bulk operation applies to)

---

## Open decisions

**Which bulk operations should be supported in v1?**

Candidates:
- `PATCH /api/v1/tasks/bulk` — bulk update (status, priority) on a list of task IDs
- `DELETE /api/v1/tasks/bulk` — bulk delete on a list of task IDs
- `POST /api/v1/boards/:id/tasks/bulk` — bulk create tasks within a board

**Decide the scope before designing the route.** A minimal v1 is: bulk status update (mark multiple tasks done at once).

**What is the request body shape?**

Proposal:
```json
{
  "ids": ["uuid1", "uuid2", "uuid3"],
  "data": { "status": "DONE" }
}
```

**What is the response shape for partial failures?**

If the user owns 4 of the 5 submitted IDs and the 5th belongs to someone else, should the operation:
- Fail entirely (atomically reject if any ID is unauthorized)
- Succeed for the 4 owned tasks and report the 1 failure

Decide before implementing. Atomic rejection is simpler and safer.

**What is the maximum number of IDs per bulk request?**

Enforce a cap (e.g., 100) to prevent a single request from locking the DB for a long time.

---

## Problem

Every task mutation requires a separate HTTP request. There is no way to mark 20 tasks as done in one operation — a client must fire 20 `PATCH` requests. With the 300 req/15min rate limit, bulk operations on moderate task counts consume a significant portion of the quota.

No bulk route exists in `api/src/routes/tasks.ts:33–36`.

---

## Why it matters

"Mark all as done," "clear the board," and task imports require either many round trips or a bulk endpoint. For a personal project this matters once the task count grows beyond a handful.

---

## Scope

### `api/src/routes/tasks.ts`
- Define a `bulkUpdateSchema` with `ids: z.array(z.string().uuid()).min(1).max(100)` and a `data` object containing optional updatable fields
- Add `router.patch('/bulk', validateBody(bulkUpdateSchema), bulkUpdateTasks)` — note this route must come before `router.patch('/:id', ...)` to avoid Express treating `bulk` as an ID

### `api/src/controllers/taskController.ts`
- Add `bulkUpdateTasks` handler:
  - Verify all task IDs belong to the authenticated user (via board ownerId join)
  - If any ID fails ownership: return 403 with the unauthorized IDs listed
  - If all IDs pass: run a single `db.task.updateMany({ where: { id: { in: ids } }, data })`
  - Write a single AuditLog entry covering the bulk operation
  - Return `{ success: true, data: { updated: count } }`

### `README.md`
- Add `PATCH /api/v1/tasks/bulk` to the Tasks section with body shape, response shape, and the max-IDs limit

---

## Acceptance criteria

- [ ] `PATCH /api/v1/tasks/bulk` with valid owned IDs updates all tasks and returns `{ updated: N }`
- [ ] Including an ID belonging to another user returns 403 (no partial update)
- [ ] Including a non-existent ID returns 404 (or is treated as unauthorized — decide)
- [ ] Exceeding the max ID count (e.g., 101 IDs) returns 422 `VALIDATION_ERROR`
- [ ] `GET /api/v1/tasks/:id` on a bulk-updated task reflects the change
- [ ] `PATCH /api/v1/tasks/:id` (single update) still works — route ordering is correct
- [ ] `npx tsc --noEmit` passes in `api/`

---

## Tests required

In `api/tests/integration/tasks.test.ts`:
- Bulk update 3 owned tasks → all 3 reflect the change in subsequent GETs
- Mix of owned and unowned IDs → 403, no changes persisted
- Empty `ids` array → 422
- Exceeding max IDs → 422
- Unauthenticated → 401

---

## Docs to update

- `README.md` — new route in Tasks section
- `decisions.md` — resolved decisions for scope, partial failure behavior, and max IDs
- Postman collection — add bulk update example
