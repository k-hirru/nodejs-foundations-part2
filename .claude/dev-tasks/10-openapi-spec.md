# 10 — OpenAPI / Swagger spec

**Tier:** later  
**Status:** todo  
**Effort:** 1–2 sessions  
**Dependencies:** Do after Tasks 01–09 are settled — the spec is only useful when the contract is stable

---

## Open decisions

**How should the spec be generated and maintained?**

Option A — **Code-first with a library** (e.g., `tsoa`, `@asteasolutions/zod-to-openapi`):  
Annotations or Zod schema adapters generate the spec from source. The spec stays in sync with the code automatically but adds a build step and a library dependency.

Option B — **Handwritten YAML** (`api/openapi.yaml`):  
Written once, manually kept in sync. Simpler to start, diverges from code over time unless a CI lint check validates it.

Option C — **Postman collection export** (current state):  
Already exists. Not OpenAPI-compatible but covers the major cases. A stopgap, not a solution.

**Decide before starting.** Option A is recommended for a maintained API; Option B is faster to ship.

---

## Problem

There is no machine-readable API specification. A client developer must read the README (prose + tables) and optionally the Postman collection. There is no spec that can be used to:
- Generate a TypeScript client (e.g., `openapi-typescript`)
- Validate requests/responses in tests
- Render interactive documentation (Swagger UI, Redoc)
- Lint the API contract in CI

---

## Why it matters

For a personal project consumed by a single frontend, a README is sufficient today. As the client grows in complexity, having a generated TypeScript client from an OpenAPI spec eliminates an entire class of integration bugs (wrong field names, missing optionals, wrong response types).

---

## Scope

### If Option A (code-first)
- Evaluate `@asteasolutions/zod-to-openapi` — it wraps existing Zod schemas with metadata (summary, description, tags) and generates a spec. This fits the existing codebase well since all route schemas are already Zod.
- Add `api/src/openapi.ts` to generate and export the spec
- Optionally add a `GET /openapi.json` route (behind a dev-only guard) to serve the spec live

### If Option B (handwritten)
- Create `api/openapi.yaml` covering all routes in `api/src/routes/`
- Define reusable components: `TaskSchema`, `BoardSchema`, `ErrorSchema`, `PaginationOffset`, `PaginationCursor`
- Add a CI step (or `npx tsc`-equivalent) to lint the YAML: `npx @redocly/cli lint api/openapi.yaml`

### Both options
- `README.md` — add a link to the spec and instructions for rendering it locally

---

## Acceptance criteria

- [ ] A valid OpenAPI 3.x spec exists and covers all 14 routes (health, ready, register, login, refresh, logout, me, boards CRUD, board task list, tasks CRUD, cross-board task list)
- [ ] The spec validates without errors against an OpenAPI linter
- [ ] At least one client artifact can be generated from the spec (e.g., TypeScript types via `openapi-typescript`)
- [ ] `npx tsc --noEmit` passes in `api/`

---

## Tests required

If Option A: add a test that runs the spec generator and asserts the output is valid JSON/YAML (prevents silent spec breakage on schema changes).

---

## Docs to update

- `README.md` — link to spec, instructions for Swagger UI or Redoc rendering
- `decisions.md` — resolved decision for generation approach
