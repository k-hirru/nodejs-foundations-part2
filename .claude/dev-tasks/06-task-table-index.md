# 06 — DB index on (boardId, createdAt)

**Tier:** soon  
**Status:** todo  
**Effort:** 30 min  
**Dependencies:** none

---

## Open decisions

None. This is a deferred item already called out in `decisions.md` (entry "Task list cursor ordering — createdAt + id vs id-only", index note at the bottom). No new decision required — just implement it.

---

## Problem

`GET /api/v1/boards/:id/tasks` runs this Prisma query:

```typescript
// api/src/controllers/boardController.ts:135–141
db.task.findMany({
  where:   { boardId },
  orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  take:    limit + 1,
  cursor:  cursor !== undefined ? { id: cursor } : undefined,
  skip:    cursor !== undefined ? 1 : 0,
});
```

The `Task` model in `api/prisma/schema.prisma:29–38` has no explicit index. PostgreSQL will use the primary key index on `id` for cursor seeks but must do a sequential scan of all tasks filtered by `boardId` and then sort by `createdAt`. At personal-project scale this is invisible; at any real volume it degrades linearly with total task count.

`decisions.md` (Task list cursor ordering decision) already notes: `@@index([boardId, createdAt]) should be added to api/prisma/schema.prisma before production deployment. Deferred from this session — add it before any production-load migration.`

The same index will also benefit Task 04 (`GET /api/v1/tasks` cross-board list) when that query filters by `board.ownerId` and orders by `createdAt`.

---

## Why it matters

Without the index, task list queries become slower as the total number of tasks grows. The issue is invisible at dozens of rows and noticeable at thousands. Adding the index now is a one-line schema change; adding it later requires a migration on a table that may have data.

---

## Scope

### `api/prisma/schema.prisma`
- Add `@@index([boardId, createdAt])` inside the `Task` model block (after the field definitions, before the closing `}`)

### After schema change
- Run `npx prisma db push` inside the Docker container to apply the index to the running database
- The Prisma client does not need regeneration for an index-only change (indexes are transparent to the client)

### `decisions.md`
- Mark the deferred item as resolved: add "Resolved: [date] — index added in Task 06"

---

## Acceptance criteria

- [ ] `api/prisma/schema.prisma` contains `@@index([boardId, createdAt])` in the `Task` model
- [ ] `npx prisma db push` applies without error
- [ ] `GET /api/v1/boards/:id/tasks` continues to return correct results and correct pagination
- [ ] `npx tsc --noEmit` passes in `api/` (schema change has no TypeScript surface)
- [ ] `decisions.md` deferred item marked resolved

---

## Tests required

No new tests needed — the existing task pagination tests in `api/tests/integration/tasks.test.ts` cover the query behavior. Run the full suite after the schema change to confirm nothing regressed.

---

## Docs to update

- `decisions.md` — mark the deferred item as resolved
- No other documentation needs updating (indexes are an implementation detail, not part of the API contract)
