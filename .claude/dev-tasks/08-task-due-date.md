# 08 — dueDate field on Task model

**Tier:** later  
**Status:** todo  
**Effort:** 1 session  
**Dependencies:** none (but Task 07 cannot filter by due date until this is done)

---

## Open decisions

**Is dueDate required or optional on task creation?**

Almost certainly optional — tasks can exist without a deadline. Confirm before writing the schema.

**What is the date format accepted on input?**

ISO 8601 string (`"2026-06-15T00:00:00.000Z"`) is the natural choice for JSON. Zod's `z.coerce.date()` accepts ISO strings and converts to a Date object, which Prisma maps to `DateTime`. Confirm this is acceptable or if a date-only string (`"2026-06-15"`) is preferred.

**What happens to null dueDate in filtering?**

If Task 07 adds `?dueDate=` filtering, tasks without a due date should be excluded from results when a due date filter is active. Document this behavior in `decisions.md`.

---

## Problem

The `Task` model (`api/prisma/schema.prisma:29–38`) has no `dueDate` field. There is no concept of a task deadline in the API today. Task 07's due-date filtering and any UI calendar or "due today" view are blocked on this field existing.

---

## Why it matters

A task without a due date is just a note. For a personal project, due dates are the primary mechanism for prioritization and daily planning. Without `dueDate`, the API cannot support any time-based task view.

---

## Scope

### `api/prisma/schema.prisma`
- Add `dueDate DateTime?` to the `Task` model (optional field)
- Run `npx prisma db push` to apply

### `api/src/routes/tasks.ts`
- Add `dueDate: z.coerce.date().optional().nullable()` to `createTaskSchema`
- Add `dueDate: z.coerce.date().optional().nullable()` to `updateTaskSchema`

### `api/src/controllers/taskController.ts`
- Destructure `dueDate` from `req.body` in `createTask` and `updateTask`
- Include `dueDate` in the `db.task.create` and `db.task.update` data objects
- Include `dueDate` in `publishTaskEvent` payloads

### `README.md`
- Add `dueDate` (optional, ISO 8601 string or null) to the POST /tasks body table
- Add `dueDate` (optional, ISO 8601 string or null) to the PATCH /tasks/:id body table
- Update the task shape to include `dueDate: string | null`

---

## Acceptance criteria

- [ ] `POST /api/v1/tasks` with `{ ..., "dueDate": "2026-06-15T00:00:00.000Z" }` persists the due date and returns it in the response
- [ ] `POST /api/v1/tasks` without `dueDate` creates a task with `dueDate: null`
- [ ] `PATCH /api/v1/tasks/:id` with `{ "dueDate": "2026-07-01T00:00:00.000Z" }` updates the due date
- [ ] `PATCH /api/v1/tasks/:id` with `{ "dueDate": null }` clears the due date
- [ ] `GET /api/v1/tasks/:id` includes `dueDate` in the response (null or ISO string)
- [ ] Invalid date string returns 422 `VALIDATION_ERROR`
- [ ] `npx tsc --noEmit` passes in `api/`

---

## Tests required

In `api/tests/integration/tasks.test.ts`:
- Create task with `dueDate` → response includes the value, `GET /:id` confirms persistence
- Create task without `dueDate` → response has `dueDate: null`
- Update `dueDate` to a new value → confirmed in subsequent GET
- Set `dueDate: null` to clear it → confirmed in subsequent GET
- Invalid date string → 422

---

## Docs to update

- `README.md` — POST and PATCH body tables, task shape
- `decisions.md` — resolved decisions for optional/required, format, null filter behavior
- Postman collection — add `dueDate` to task create/update examples
