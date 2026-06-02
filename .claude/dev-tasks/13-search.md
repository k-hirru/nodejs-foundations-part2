# 13 — Search

**Tier:** later  
**Status:** todo  
**Effort:** 2+ sessions  
**Dependencies:** Task 04 (cross-board task list, which search likely builds on); Task 06 (index — search at scale needs proper indexing)

---

## Open decisions

**What entity types should search cover?**

- Tasks only (title + description)
- Boards + tasks
- Decide scope before designing the route

**What search mechanism?**

Option A — **ILIKE substring match** (Postgres `ILIKE '%query%'`):  
Simple, zero new dependencies. Slow on large datasets without a trigram index. Fine for personal-project scale.

Option B — **Postgres full-text search** (`to_tsvector` / `to_tsquery`):  
Better relevance ranking, native Postgres. Requires a `tsvector` generated column or computed index. No new services.

Option C — **External search service** (Typesense, Meilisearch, Elasticsearch):  
Best relevance and performance. Adds infrastructure complexity and a sync mechanism. Out of scope for a personal project.

**Decide the mechanism before implementing.** Option A is the right starting point; migrate to B if performance becomes a concern.

**What is the response shape?**

A unified search result or separate arrays per entity type:
```json
{
  "success": true,
  "data": {
    "tasks": [ ... ],
    "boards": [ ... ]
  }
}
```
vs a flat results array with a `type` discriminator. Decide before implementing.

**Should search results be paginated?**

Yes — unbounded search results are a performance risk. Define a max (e.g., 20 results per entity type) from the start.

---

## Problem

There is no search endpoint. A client cannot find a specific task by title without knowing which board it belongs to and scrolling through the task list. No route in `api/src/routes/` handles a `?q=` or `/search` pattern.

---

## Why it matters

As task count grows, "find the task about X" becomes the primary navigation pattern. Without search, the client must enumerate all boards and all tasks — an O(n) scan that compounds with pagination.

---

## Scope (assuming Option A — ILIKE, tasks only, for v1)

### `api/src/routes/tasks.ts`
- Add a `searchQuerySchema`: `z.object({ q: z.string().min(1).max(200), limit: ... })`
- Add `router.get('/search', validateQuery(searchQuerySchema), searchTasks)` — before `/:id`

### `api/src/controllers/taskController.ts`
- Add `searchTasks` handler:
  - Query: `db.task.findMany({ where: { board: { ownerId: userId }, OR: [{ title: { contains: q, mode: 'insensitive' } }, { description: { contains: q, mode: 'insensitive' } }] }, take: limit })`
  - Ownership scoped via the board relation — no additional auth check needed
  - Return `{ success: true, data: tasks }` (no cursor pagination for search — results are ranked, not ordered)

### `README.md`
- Add `GET /api/v1/tasks/search?q=<query>&limit=20` to the Tasks section

### `api/prisma/schema.prisma` (if Option B is chosen later)
- Add a trigram index or `tsvector` generated column on Task — this is a larger schema change

---

## Acceptance criteria

- [ ] `GET /api/v1/tasks/search?q=deploy` returns tasks whose title or description contains "deploy" (case-insensitive)
- [ ] Results are scoped to the authenticated user's tasks — no other users' tasks returned
- [ ] Empty query string → 422 `VALIDATION_ERROR`
- [ ] Query matching nothing → `{ success: true, data: [] }`
- [ ] Results are capped at the defined limit
- [ ] `GET /api/v1/tasks/:id` (and other task routes) still work — route ordering is correct
- [ ] `npx tsc --noEmit` passes in `api/`

---

## Tests required

In `api/tests/integration/tasks.test.ts`:
- Create tasks with known titles; search for a substring → correct tasks returned
- Search returns nothing for another user's tasks
- Empty `q` → 422
- No matching results → empty array

---

## Docs to update

- `README.md` — new route in Tasks section
- `decisions.md` — resolved decisions for entity scope, mechanism, and response shape
- Postman collection — add search request example
