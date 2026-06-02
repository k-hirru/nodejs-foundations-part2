# 03 — GET /api/v1/me endpoint

**Tier:** soon  
**Status:** todo  
**Effort:** 30 min  
**Dependencies:** none

---

## Open decisions

**What fields should /me return?**

The `User` model has `id`, `email`, `createdAt`, `password` (hashed), and relations (`boards`, `auditLogs`).

The response should return `{ id, email, createdAt }`. The `password` field must never be included. Relations should not be included (they are paginated via their own endpoints).

This is straightforward but must be explicitly spelled out in the controller to prevent accidental field leakage if the schema grows.

---

## Problem

There is no `GET /me` endpoint. The only way for a client to know the current user's identity after login is to decode the JWT access token on the client side. The token payload (`api/src/types/auth.ts:1–6`) contains `userId` and `email`, so decoding works — but it:
- Requires the client to import and use a JWT library
- Exposes the token's internal structure as a stable contract
- Gives no access to fields that aren't in the token (e.g., `createdAt`, and any future profile fields)

Manifests as an absence: no `/me` route exists in `api/src/routes/auth.ts` (verified — the file has only `/register`, `/login`, `/refresh`, `/logout`).

---

## Why it matters

Every authenticated UI needs to show "logged in as X." The JWT workaround works today but is fragile: if the token payload shape changes (e.g., adding a `role` or removing `email`), client-side parsing breaks silently. A stable `/me` endpoint decouples the UI's identity display from the token's internal structure.

---

## Scope

### `api/src/controllers/authController.ts`
- Add a `me` handler: read `userId` from `res.locals.user`, call `db.user.findUnique({ where: { id: userId }, select: { id: true, email: true, createdAt: true } })`, return `{ success: true, data: user }`
- Handle the case where the user no longer exists (deleted after token issue) → 401 `UNAUTHORIZED`

### `api/src/routes/auth.ts`
- Add `router.get('/me', me)` — this route needs `authMiddleware` applied
- Note: the auth router is currently mounted without `authMiddleware` (`app.ts:51`). Either mount `/me` separately behind `authMiddleware` in `app.ts`, or apply `authMiddleware` inline on the single route

### `api/src/app.ts`
- If `/me` is added to the auth router but requires auth, the cleanest option is to apply `authMiddleware` directly on the route in `auth.ts` rather than changing the router mount. Document the choice.

### `README.md`
- Add `GET /api/v1/auth/me` to the Auth section: requires Bearer token, returns `{ id, email, createdAt }`

---

## Acceptance criteria

- [ ] `GET /api/v1/auth/me` with a valid Bearer token returns 200 `{ success: true, data: { id, email, createdAt } }`
- [ ] Response does not include `password`, `boards`, `auditLogs`, or any other field
- [ ] `GET /api/v1/auth/me` without a token returns 401 `UNAUTHORIZED`
- [ ] `GET /api/v1/auth/me` with an expired token returns 401 `TOKEN_EXPIRED` (if Task 02 is done) or `UNAUTHORIZED` (if not)
- [ ] `npx tsc --noEmit` passes in `api/`

---

## Tests required

In `api/tests/integration/auth.test.ts`:
- `GET /me` with valid token → 200, body has `id`, `email`, `createdAt`, no `password`
- `GET /me` with no token → 401 `UNAUTHORIZED`
- `GET /me` with malformed token → 401 `UNAUTHORIZED`

---

## Docs to update

- `README.md` — add to Auth section with route, required header, response shape
- Postman collection — add `GET /me` request with `{{accessToken}}` Bearer header
