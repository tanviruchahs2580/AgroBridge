---
name: backend-module-change
description: Use when changing anything under apps/api in AgroBridge — a route, a request schema, a permission, a response shape, a Prisma model, an env var, a money/OTP/auth path, or moving code between routes.ts and a service — and you need to know which generated artifacts, ratchets and gates the change touches before you push.
---

# Backend module change (AgroBridge API)

A change here is done when its test failed first, the artifacts it invalidates are regenerated in the
same commit, and every gate the change can reach is green. Most misses are not bugs in the change. They
are a generated file nobody regenerated, or a ratchet nobody lowered. Use the map below: find each
thing you changed, and do everything on its row.

## What you changed → what you must also do

| If you changed… | Then, in the same commit |
|---|---|
| A route path, method, middleware chain, or the **name** of a `validate({ body/query/params })` schema | `node apps/api/scripts/route-matrix.mjs` · `node apps/api/scripts/generate-openapi.mjs` · `node apps/api/scripts/generate-route-matrix.mjs` (all three record schema names and guards) |
| A permission string or which roles hold it | `apps/api/src/middleware/rbac.ts` + `contracts/roles.json` + `docs/route-role-matrix.md` (regenerate) + tests. Never invent a permission; read the table |
| A response shape | `WRITE_CONTRACT_FIXTURE=1 npx vitest run tests/response-contract.test.ts` (in `apps/api`), then update `apps/web/src/lib/api-types.ts` and every consumer — one PR |
| A Prisma model or field | Mirror in `prisma/schema.prisma`, `prisma/postgres/schema.prisma`, `prisma/schema.postgresql.prisma`; add a migration to **both** `prisma/migrations/` and `prisma/postgres/migrations/`; `node apps/api/scripts/gen-erd.mjs`. No native enums (strings + comment) |
| `config/env.ts` or `.env.example` | `node apps/api/scripts/generate-env-reference.mjs` |
| An `export` you no longer use elsewhere | Remove the `export` (knip fails on unused exports; `npm run qa:knip`) |
| Direct `prisma.` calls in a `routes.ts` | Never add one. If you removed some, lower that module's number in `apps/api/tests/route-data-access-ratchet.test.ts` to the new count — the test fails until you do |
| Code another module needs | Expose it from your module's `routes.ts` or `service.ts` only. `lib/`, `shared/`, `infrastructure/`, `config/` must never import `modules/**` (`tests/import-boundaries.test.ts`) |
| A route on a router that already does `router.use(requireAuth)` | Do not repeat `requireAuth` in the chain (it re-reads the user from the DB each call; a gate fails the repeat) |

## Where new logic goes

- `modules/<m>/routes.ts`: parse, `requirePermission`, call, shape the response. Express types live here only.
- `modules/<m>/service.ts`: rules, transactions, audit, notify. No `req`/`res`. Take an `Actor { userId, role }`.
  `modules/disease/service.ts` is the worked example. `modules/payments/settlement.ts` is the money-confirmation core.
- Concurrency-sensitive writes are **claims**: `updateMany` whose `where` repeats the state you checked
  (`consumedAt: null`, `status: "PENDING"`, `paymentStatus: "UNPAID"`), then require `count === 1`. A
  read-then-unconditional-update is the defect this codebase has fixed repeatedly; do not write a new one.
- The effect a claim authorises runs in the **same transaction** as the claim
  (`consumeOtpChallenge(userId, purpose, code, (tx) => …)` is the pattern).

## Domain rules that tests will not always catch

Money is integer paisa (`shared/utils/money.ts`). Times are stored as UTC. Phones go through
`normalizeBdPhone` before storage **and** comparison (including search). A new endpoint needs
`requirePermission` **and** ownership/territory scoping. Never log PII, tokens or bodies. Every KB entry
is `UNSOURCED` until it has a real source. Disease cases are `PENDING_REVIEW` and never a diagnosis.

## Test-first, then the gates

1. Write the test. Run it, and see it fail for the reason you expect. A test that already passes proves
   nothing about your fix.
2. Fix. See it pass. For a guard, also revert the guard once and see the test fail again.
3. Before pushing, run all of these from the repo root:

```bash
npm run typecheck
npm run test --workspace apps/api
npm run test:unit --workspace apps/web
npm run lint --workspace apps/web
(cd apps/api && npx eslint src tests)
node scripts/qa/lint-budget.mjs
npm run qa:knip
npx jscpd --silent --threshold 3 apps/api/src apps/web/src
node apps/api/scripts/route-matrix.mjs --check
node apps/api/scripts/generate-openapi.mjs --check
node apps/api/scripts/gen-erd.mjs --check
node scripts/qa/link-check.mjs
node scripts/qa/claims-check.mjs
```

If the change touches transactions, claims or raw SQL, also run the PostgreSQL profile
(`npm run test:pg --workspace apps/api` against a **disposable** database), then run `npx prisma generate`
in `apps/api` to restore the SQLite client.

## Common mistakes

| Mistake | Symptom | Fix |
|---|---|---|
| Renamed a request schema, did not regenerate | `route matrix drift` / `openapi drift` in CI quality-gates | Run the three generators on the first row |
| Lowered a routes.ts Prisma count without lowering the budget | `…is down to N; lower its budget…` | Edit the budget to N |
| New lint warning in a big handler | `lint-budget` fails (api budget is a ceiling, web is 0) | Extract a helper; never raise the budget |
| Re-export "for convenience" in `lib/` | boundary test: shared layer importing a module | Import the module's `service.ts` from the consumer |
| Test passes against SQLite only | PG job fails on locking or ordering | Run `test:pg`; make the claim's `where` carry the predicate |
