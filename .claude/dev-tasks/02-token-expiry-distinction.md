# 02 — Distinguish expired vs invalid tokens

**Tier:** soon  
**Status:** todo  
**Effort:** 30 min  
**Dependencies:** none

---

## Open decisions

None. The change is well-defined. The new error code `TOKEN_EXPIRED` must be added to the README error code table.

---

## Problem

`authMiddleware` catches all JWT verification failures in a single bare `catch` block and maps them to `401 UNAUTHORIZED` regardless of the underlying error type.

Manifests at `api/src/middleware/auth.ts:13–16`:
```typescript
} catch {
  next(new AppError('Unauthorized', 401, 'UNAUTHORIZED'));
}
```

The `jsonwebtoken` library throws two distinct error subtypes:
- `JsonWebTokenError` — signature invalid, malformed token, or algorithm mismatch → client should log out
- `TokenExpiredError` (subclass of `JsonWebTokenError`) — token is structurally valid but past `exp` → client should call `/auth/refresh`

A client receiving `UNAUTHORIZED` cannot tell which case it is. The safe default is to treat all 401s as "log out," which means users are logged out every 15 minutes instead of being silently refreshed.

---

## Why it matters

Without this distinction, a client must choose between:
- Logging the user out on every `UNAUTHORIZED` (bad UX — user is logged out every 15 min)
- Attempting a refresh on every `UNAUTHORIZED` and only logging out if the refresh also fails (correct behavior, but only possible if the client implements a full retry interceptor)

The second approach works but forces every client to implement the retry loop just to handle the normal expiry case. Emitting `TOKEN_EXPIRED` lets the client act immediately without a blind retry.

---

## Scope

### `api/src/middleware/auth.ts`
- Import `TokenExpiredError` from `jsonwebtoken`
- In the catch block, check `if (err instanceof TokenExpiredError)` and emit `TOKEN_EXPIRED` with message `"Token expired"` and status 401
- All other JWT errors continue to emit `UNAUTHORIZED`

### `README.md`
- Add `TOKEN_EXPIRED | 401 | Access token has expired — call /auth/refresh` to the error codes table

### `decisions.md`
- Add a resolved decision entry documenting the code distinction and the client-side behavior it enables

---

## Acceptance criteria

- [ ] Sending an expired access token to any protected route returns `401` with code `TOKEN_EXPIRED`
- [ ] Sending a tampered or malformed token returns `401` with code `UNAUTHORIZED`
- [ ] Sending no token returns `401` with code `UNAUTHORIZED` (unchanged)
- [ ] `npx tsc --noEmit` passes in `api/`
- [ ] README error code table includes `TOKEN_EXPIRED`

---

## Tests required

In `api/tests/integration/auth.test.ts` or `error-paths.test.ts`:
- Sign a token with a past `exp` (e.g., `jwt.sign({ userId: "x" }, secret, { expiresIn: -1 })`) and hit a protected route → 401 `TOKEN_EXPIRED`
- Send a token signed with the wrong secret → 401 `UNAUTHORIZED`
- Send a structurally broken string → 401 `UNAUTHORIZED`

Note: generating a pre-expired token in tests requires calling `jwt.sign` directly with a negative `expiresIn` or a fixed past timestamp. The test helper in `api/tests/integration/helpers/auth.ts` uses the normal flow and produces valid tokens — the expired-token case needs a dedicated helper or inline `jwt.sign` call.

---

## Docs to update

- `README.md` — error codes table
- `decisions.md` — new resolved decision entry
- Postman collection — add an "expired token" example showing `TOKEN_EXPIRED` response
