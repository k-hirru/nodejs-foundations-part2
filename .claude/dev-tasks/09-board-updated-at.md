# 09 — Board updatedAt field

**Tier:** later  
**Status:** todo  
**Effort:** 30 min  
**Dependencies:** none

---

## Open decisions

None. This is a straightforward schema addition.

---

## Problem

The `Board` model in `api/prisma/schema.prisma:20–27` has only `createdAt`. There is no `updatedAt` field. The `Task` model has both (`createdAt` and `updatedAt @updatedAt`). A client that wants to show "last modified" on a board or sort boards by recent activity has no data to work with.

This is a minor inconvenience today but becomes relevant as soon as any UI shows board metadata beyond the name.

---

## Why it matters

Board updates (renaming) are tracked in the AuditLog but not on the board record itself. A client cannot sort boards by "recently modified" or show a "last updated" timestamp without this field.

---

## Scope

### `api/prisma/schema.prisma`
- Add `updatedAt DateTime @updatedAt` to the `Board` model (after `createdAt`)
- Run `npx prisma db push` to apply — Prisma sets `updatedAt` to `now()` for all existing rows on push

### `README.md`
- Update the board shape from `{ id, name, ownerId, createdAt }` to `{ id, name, ownerId, createdAt, updatedAt }`

No controller or route changes are required — Prisma automatically populates `@updatedAt` on every `update` call.

---

## Acceptance criteria

- [ ] `GET /api/v1/boards/:id` response includes `updatedAt`
- [ ] `GET /api/v1/boards` list response includes `updatedAt` on each board
- [ ] `PATCH /api/v1/boards/:id` (rename) updates `updatedAt` to the current timestamp
- [ ] `npx tsc --noEmit` passes in `api/`

---

## Tests required

In `api/tests/integration/boards.test.ts`:
- After `PATCH /:id`, the `updatedAt` in the response is more recent than `createdAt`
- Verify `updatedAt` appears in list responses

---

## Docs to update

- `README.md` — board shape in the Boards section
