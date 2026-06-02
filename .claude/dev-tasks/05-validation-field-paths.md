# 05 — Validation error field paths in 422 responses

**Tier:** soon  
**Status:** todo  
**Effort:** 1 session  
**Dependencies:** none — but do this before any client depends on the current 422 shape

---

## Open decisions

**What should the new 422 response shape look like?**

Current shape:
```json
{ "success": false, "message": "Title is required", "code": "VALIDATION_ERROR" }
```

Proposed shape:
```json
{
  "success": false,
  "message": "Validation failed",
  "code": "VALIDATION_ERROR",
  "details": [
    { "field": "title", "message": "Title is required" },
    { "field": "priority", "message": "Invalid enum value" }
  ]
}
```

The `details` array is new and a breaking change to the error envelope. The `message` field changes from the first error string to a generic summary. Clients that parse `message` to show field-level errors will break.

**Decision needed:** confirm the proposed shape before implementing. The `details` field name and per-item structure (`field`, `message`) should be recorded in `decisions.md`.

---

## Problem

`validateBody` and `validateQuery` in `api/src/middleware/validate.ts` pass only the first Zod error to `AppError`:

```typescript
// validate.ts:11
next(new AppError(result.error.errors[0]?.message ?? 'Validation error', 422, 'VALIDATION_ERROR'));
```

The `result.error` object from Zod's `.safeParse()` contains the full list of all field failures, including field paths. Zod's `.flatten()` method produces `{ fieldErrors: Record<string, string[]>, formErrors: string[] }` which maps cleanly to a `details` array. None of this is exposed today — only the first error's human-readable message reaches the client.

Manifests at:
- `api/src/middleware/validate.ts:11` (body validation)
- `api/src/middleware/validate.ts:25` (query validation)

---

## Why it matters

A form with two required fields (e.g., `title` and `priority`) currently returns one error. The user fixes that field, resubmits, and gets the second error. Proper field-level errors let the UI highlight all invalid fields at once. Without `details`, the client must duplicate all validation logic client-side to give acceptable UX, defeating the purpose of server-side validation.

---

## Scope

### `api/src/errors/AppError.ts`
- Add an optional `details?: Array<{ field: string; message: string }>` property to the `AppError` class and `IErrorResponse` interface
- Include `details` in the error response body when present

### `api/src/middleware/validate.ts`
- Use `result.error.flatten()` to extract `fieldErrors`
- Build a `details` array from `fieldErrors`: for each field, take the first error message (or all messages — decide)
- Throw `AppError` with `message: "Validation failed"` and pass `details` as a new constructor parameter or via a factory method
- Apply the same change to both `validateBody` and `validateQuery`

### `README.md`
- Update the 422 `VALIDATION_ERROR` description to document the new `details` array
- Add an example 422 response showing the new shape

### `decisions.md`
- Add a resolved decision entry for the new shape, the `details` field name, and confirmation that this is a breaking change to the error envelope

---

## Acceptance criteria

- [ ] `POST /api/v1/tasks` with `{ "title": "", "priority": "INVALID" }` returns 422 with `details` containing entries for both `title` and `priority`
- [ ] Each item in `details` has a `field` key (the Zod path) and a `message` key (the human-readable error)
- [ ] The top-level `message` is a generic summary (e.g., `"Validation failed"`)
- [ ] Single-field failures still produce a `details` array with one entry
- [ ] Query param validation (`validateQuery`) also returns `details`
- [ ] Existing tests that check 422 responses are updated for the new shape
- [ ] `npx tsc --noEmit` passes in `api/`

---

## Tests required

In `api/tests/integration/tasks.test.ts` and `boards.test.ts`:
- Submit body with two bad fields → `details` array has two entries, each with `field` and `message`
- Submit body with one bad field → `details` has one entry
- Check that existing 422 test assertions are updated (they likely assert on `body.message` string — update to assert on `body.details`)

In `api/tests/integration/error-paths.test.ts`:
- Verify the new shape is consistent across body and query validation failures

---

## Docs to update

- `README.md` — error codes table (update 422 description and add example)
- `conventions.md` — update Error Handling Conventions section to show the new 422 body shape
- `decisions.md` — resolved decision entry
- Postman collection — update any 422 example responses
