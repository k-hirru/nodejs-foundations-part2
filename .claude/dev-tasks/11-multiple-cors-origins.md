# 11 — Multiple CORS origins

**Tier:** later  
**Status:** todo  
**Effort:** 30 min  
**Dependencies:** none

---

## Open decisions

None. The fix is well-defined. The `.env.example` comment already claims comma-separation works — the fix makes the code match the documentation.

---

## Problem

`app.ts:33` passes the raw `CORS_ORIGIN` env string directly to `cors({ origin: _corsOrigin })`:

```typescript
// api/src/app.ts:20–33
const _corsOrigin = ((): string => {
  const origin = process.env['CORS_ORIGIN'];
  // ...
  return origin ?? '*';
})();
app.use(cors({ origin: _corsOrigin }));
```

The `cors` package treats a string as a single exact origin match (or `*` for wildcard). It does not parse comma-separated values. If a developer sets `CORS_ORIGIN=http://localhost:3000,http://localhost:5173`, both origins are rejected — the cors middleware receives the literal string `"http://localhost:3000,http://localhost:5173"` as the allowed origin and rejects every request because no browser sends that string as its `Origin` header.

The `.env.example` comment says "Comma-separated list of allowed origins or a single origin" — this is currently incorrect.

---

## Why it matters

Running two local services simultaneously (e.g., a Vite dev server on port 5173 and a Storybook on port 6006) requires two origins in the allowlist. Today, setting two origins silently breaks CORS for both. The developer gets an opaque browser CORS error with no indication that the origin string itself is the problem.

---

## Scope

### `api/src/app.ts`
- Change `_corsOrigin` from `string` to `string | string[]`
- Parse the env var: if it contains a comma, `split(',').map(s => s.trim())` to produce an array; otherwise use the string as-is
- Pass the array (or string, or `*`) to `cors({ origin: value })`
- The `cors` package accepts `string | string[] | RegExp | ...` for `origin` — no other changes needed

### `.env.example`
- No change needed — the comment already describes the intended behavior; the code will now match it

---

## Acceptance criteria

- [ ] `CORS_ORIGIN=http://localhost:3000` allows requests from `http://localhost:3000` and rejects others
- [ ] `CORS_ORIGIN=http://localhost:3000,http://localhost:5173` allows requests from both origins
- [ ] `CORS_ORIGIN=*` allows all origins (unchanged behavior)
- [ ] Unset `CORS_ORIGIN` in development defaults to `*` (unchanged behavior)
- [ ] Unset `CORS_ORIGIN` in production still crashes at startup (unchanged behavior)
- [ ] `npx tsc --noEmit` passes in `api/`

---

## Tests required

The CORS behavior is enforced by the `cors` package and is not easily unit-testable with Supertest (Supertest doesn't send an `Origin` header by default). Manual verification with a browser or curl is sufficient:

```bash
curl -H "Origin: http://localhost:3000" -I http://localhost/health
# Expect: Access-Control-Allow-Origin: http://localhost:3000

curl -H "Origin: http://localhost:5173" -I http://localhost/health
# Expect: Access-Control-Allow-Origin: http://localhost:5173 (when both are in CORS_ORIGIN)
```

Add a note in the test suite or README that CORS behavior requires browser-level testing.

---

## Docs to update

- `README.md` — confirm the CORS_ORIGIN description is accurate after the fix (it currently says "origin controlled by CORS_ORIGIN env var" — update to say comma-separation is supported)
- No other docs need changes
