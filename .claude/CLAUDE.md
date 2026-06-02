# FlowBoard

Production-grade task management API. Monorepo: `api/` (Express + Prisma) and `worker/` (BullMQ processors).

## Agent files
| File | Contains |
|---|---|
| `.claude/rules.md` | Hard rules — read before writing any code |
| `.claude/conventions.md` | Naming, scaffolds, API patterns, error handling, Docker |
| `.claude/decisions.md` | Open TBD questions — check before starting work in that area |
| `.claude/dev-tasks/README.md` | Work queue — backlog of client-readiness tasks with tiers, status, and sequencing notes |

---

## Task routing

| Task | Where to look first |
|---|---|
| New API route | `conventions.md` → Monorepo Structure, API Conventions, Error Handling |
| New DB model | `conventions.md` → Prisma Conventions |
| New background job | `conventions.md` → Monorepo Structure (worker section) |
| Error handling | `conventions.md` → Error Handling Conventions + `rules.md` |
| Security concern | `rules.md` → Security section + `conventions.md` → Security Baseline |
| TypeScript issue | `rules.md` → TypeScript section |
| Docker / infra change | `conventions.md` → Docker Workflow |
| Anything TBD | `decisions.md` — do not guess, surface the question |

---

## Before writing code

1. Read `rules.md` — especially if touching auth, DB, or error paths.
2. Check `decisions.md` — if the work touches a TBD area, stop and surface the question.
3. If working from the backlog: read the task file in `.claude/dev-tasks/`, confirm all **Open decisions** are resolved, then proceed.
4. Run `npx tsc --noEmit` in `api/` and `worker/` to confirm clean baseline.

## Picking up a backlog task

1. Open `.claude/dev-tasks/README.md` and choose a `todo` task.
2. Read the task file (`NN-slug.md`). If **Open decisions** are listed and unresolved, do not write code — surface them first.
3. Confirm the `file:line` citations in the **Problem** section still match the current code.
4. Follow the Explore → Plan → Act → Verify cycle scoped to the task's **Scope** section.
5. Tick all **Acceptance criteria** checkboxes before marking the task done.
6. Update `.claude/dev-tasks/README.md` status column to `done`.

---

## End-of-session checklist

Run this after every session that changes code, config, or architecture.
For each item — fix it if it's broken, update the doc if it's missing.

- [ ] `npx tsc --noEmit` passes with zero errors in `api/` and `worker/`
- [ ] No secrets in committed files — all credentials in `.env` (gitignored)
- [ ] Every new env var is in `.env.example` and in `conventions.md` → Environment Variables table
- [ ] Every new route returns the standard envelope (`{ success, data }` or `{ success, message, code }`)
- [ ] `globalErrorHandler` remains the last middleware in `api/src/app.ts`
- [ ] Any resolved TBD is updated in `decisions.md` with decision, decider, and date
- [ ] Any new naming or API pattern that differs from conventions is added to `conventions.md`
- [ ] No new log statements include `req.body`, `email`, `password`, `token`, or any field from the rules.md PII list
- [ ] No dependencies were installed outside the scope of today's assignment. Any that were have a corresponding decisions.md entry 
      with the date and reason.

---

## Quick start

```bash
cp .env.example .env          # fill in real values
docker compose up --build -d
docker compose ps             # all 5 services healthy
curl http://localhost/health  # { "success": true, "message": "OK" }
```
