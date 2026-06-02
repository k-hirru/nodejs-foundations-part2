# FlowBoard — Dev-Task Backlog

Generated from the client readiness assessment (2026-06-02).  
Each task was verified against the live codebase before being written.

---

## Start here

Three tasks must be done before building any meaningful client UI:

| # | Why it's blocking |
|---|---|
| **01 — Task status transitions** | Status is permanently `TODO`. The core task-manager workflow does not work. Requires an open decision before implementation — see the task file. |
| **03 — GET /me** | No way to retrieve the current user's identity from the server. JWT decode works as a workaround but is fragile and leaks internal token structure to the UI layer. |
| **04 — Cross-board task list** | Any "all my tasks" view requires N+1 requests today. Design this endpoint with Task 07's filter params in mind before a client integration locks in the current board-scoped-only API. |

Also do **05 (validation field paths)** before any client depends on the current 422 shape — it's a breaking change to the error envelope and is cheapest to absorb before integration begins.

---

## Task index

| ID | Title | Tier | Status | Effort |
|---|---|---|---|---|
| [01](01-task-status-transitions.md) | Task status transitions | blocker | todo | 1 session |
| [02](02-token-expiry-distinction.md) | Distinguish expired vs invalid tokens | soon | todo | 30 min |
| [03](03-get-me-endpoint.md) | GET /api/v1/me endpoint | soon | todo | 30 min |
| [04](04-cross-board-task-list.md) | Cross-board task list | soon | todo | 1 session |
| [05](05-validation-field-paths.md) | Validation error field paths (422) | soon | todo | 1 session |
| [06](06-task-table-index.md) | DB index on (boardId, createdAt) | soon | todo | 30 min |
| [07](07-task-filtering-sorting.md) | Task filtering and sorting | later | todo | 1–2 sessions |
| [08](08-task-due-date.md) | dueDate field on Task model | later | todo | 1 session |
| [09](09-board-updated-at.md) | Board updatedAt field | later | todo | 30 min |
| [10](10-openapi-spec.md) | OpenAPI / Swagger spec | later | todo | 1–2 sessions |
| [11](11-multiple-cors-origins.md) | Multiple CORS origins | later | todo | 30 min |
| [12](12-bulk-task-operations.md) | Bulk task operations | later | todo | 1–2 sessions |
| [13](13-search.md) | Search | later | todo | 2+ sessions |

---

## Sequencing notes

### Hard dependencies (must be done in order)

```
08 (dueDate schema) → 07 (filtering, if due-date filter is in scope)
```

The `dueDate` field does not exist in the schema today. Task 07 cannot implement due-date filtering until Task 08 adds it. If you implement Task 07 without Task 08, define the filter parameter contract but gate due-date filtering on a feature flag or simply leave it out of scope with a TODO comment.

### Design dependencies (read before implementing, not necessarily before starting)

```
07 (filter/sort design) → 04 (cross-board list route)
```

Task 04 should accept the same filter and sort query parameters that Task 07 will define, even before filtering is implemented. Adding `?status=&priority=&sort=` to the GET /tasks route on day one costs nothing. Adding them after a client has integrated against the parameterless endpoint is a breaking change. Read Task 07's query param contract before implementing Task 04.

### Breaking changes — do early

**Task 05 (validation field paths)** changes the 422 error body from:
```json
{ "success": false, "message": "Title is required", "code": "VALIDATION_ERROR" }
```
to a shape that includes a `details` array. Any client code that parses the `message` string will break. Do this before a client exists, not after.

**Task 02 (token expiry distinction)** adds a new error code `TOKEN_EXPIRED`. Clients that switch on `UNAUTHORIZED` and treat it as "log out" will over-logout users after this change (they should refresh instead). Communicate the new code before clients are built around the old behavior.

### Independent — can be done in any order

Tasks 03, 06, 09, 10, 11 have no dependencies on other tasks in this backlog.  
Task 12 (bulk) and 13 (search) are also independent but should be designed after Task 04's route shape stabilizes.

---

## How to pick up a task

1. Read the task file. Check the **Open decisions** section — if any decision is unresolved, resolve it before writing code.
2. Confirm the **Problem** `file:line` citations still match the live code (the codebase may have changed since this backlog was written).
3. Run `npx tsc --noEmit` in `api/` and `worker/` to confirm a clean baseline before touching anything.
4. Follow the Explore → Plan → Act → Verify cycle scoped to the task's **Scope** section.
5. Tick every checkbox in **Acceptance criteria** before marking the task done.
6. Update this README's **Status** column to `done` when the task is complete.
