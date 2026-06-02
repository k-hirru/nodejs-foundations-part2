# 01 — Task status transitions

**Tier:** blocker  
**Status:** todo  
**Effort:** 1 session  
**Dependencies:** none

---

## Open decisions — resolve before implementing

> **Stop.** Do not write code until this decision is made.

**How should task status change?**

Option A — **User-controlled via PATCH** (recommended):  
Add `status` to `updateTaskSchema` in `api/src/routes/tasks.ts`. The client sends `{ status: "IN_PROGRESS" }` and the API persists it. The worker is not involved in status transitions.

Option B — **Worker-automated**:  
The worker reads from the Redis Stream and advances status based on some rule (e.g., CREATE → IN_PROGRESS after N seconds). This requires defining the automation rules, adding a `db.task.update` call to `worker/src/index.ts`, and keeping the HTTP endpoint read-only for status.

The README currently says status is "read-only via HTTP — set by the worker" but the worker (`worker/src/index.ts`) never updates `Task.status`. That claim is aspirational documentation, not current behavior. Whichever option is chosen, the README and conventions.md must be corrected.

**This decision belongs to the project owner. Record the choice in `decisions.md` before implementing.**

---

## Problem

`PATCH /api/v1/tasks/:id` accepts only `title` and `priority`. The `status` field cannot be updated via HTTP. The worker (`worker/src/index.ts`) writes only `AuditLog` rows — it never calls `db.task.update`. Every task is created with `status: "TODO"` (the Prisma schema default at `api/prisma/schema.prisma:32`) and stays there indefinitely.

Manifests at:
- `api/src/routes/tasks.ts:22–26` — `updateTaskSchema` has no `status` field
- `api/src/controllers/taskController.ts:82–84` — `db.task.update` passes only `{ title, priority }`
- `worker/src/index.ts:71–83` — `processMessage` creates `AuditLog`, never touches `Task`
- `README.md` line in Tasks table — "status (read-only via HTTP — set by the worker)" is inaccurate

---

## Why it matters

A task manager UI that cannot move tasks between states is non-functional. Every task shows TODO. Any Kanban board, status filter, or completion tracking built on top of this API has no data to work with.

---

## Scope (assuming Option A — user-controlled)

### `api/src/routes/tasks.ts`
- Add `status: z.enum(['TODO', 'IN_PROGRESS', 'REVIEW', 'DONE']).optional()` to `updateTaskSchema` (line 22)
- Update `TUpdateTaskBody` type (inferred automatically)

### `api/src/controllers/taskController.ts`
- Destructure `status` from `req.body` in `updateTask` (line 73)
- Add `status` to the `db.task.update` data object (line 83)
- Update the `publishTaskEvent` payload to include `status` (line 89)

### `README.md`
- Correct the task shape documentation: remove "read-only via HTTP — set by the worker"
- Update the PATCH /tasks/:id body table to include `status?`
- Update the task shape to clarify status is user-writable

### `decisions.md`
- Add a resolved decision entry: which option was chosen, why, and the date

### Optional — if Option B is chosen instead
- `worker/src/index.ts`: add `db.task.update({ where: { id: taskId }, data: { status: derivedStatus } })` inside `processMessage`
- Define the status-advancement rules in `decisions.md`
- Keep `status` out of `updateTaskSchema`

---

## Acceptance criteria

- [ ] `PATCH /api/v1/tasks/:id` with `{ "status": "IN_PROGRESS" }` returns 200 with `status: "IN_PROGRESS"` in the response
- [ ] `PATCH /api/v1/tasks/:id` with `{ "status": "INVALID" }` returns 422 `VALIDATION_ERROR`
- [ ] Updating only `title` still works (status field is optional)
- [ ] Updating only `priority` still works
- [ ] `GET /api/v1/tasks/:id` after a status update reflects the new status
- [ ] The decision is recorded in `decisions.md`
- [ ] README task shape and PATCH description are accurate
- [ ] `npx tsc --noEmit` passes in `api/`

---

## Tests required

In `api/tests/integration/tasks.test.ts`:
- `PATCH /:id { status: "IN_PROGRESS" }` → 200, response body has `status: "IN_PROGRESS"`
- `PATCH /:id { status: "DONE" }` → 200, `GET /:id` confirms status persisted
- `PATCH /:id { status: "INVALID" }` → 422 `VALIDATION_ERROR`
- `PATCH /:id { title: "new title" }` (no status) → 200, status unchanged

---

## Docs to update

- `README.md` — PATCH /tasks body table, task shape description, remove worker-sets-status claim
- `decisions.md` — new resolved decision entry
- `conventions.md` — if a new convention is established for worker-driven vs client-driven fields
- Postman collection — add status to the PATCH /tasks example request
