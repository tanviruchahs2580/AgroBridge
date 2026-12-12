# Backend audit and remediation — 2026-12-12

Why this file exists: it records the gate results before and after the backend audit work on branch
`claude/sweet-bardeen-8pfvgl`. The findings and their reasoning are in
[`docs/audit/2026-12-12-backend-audit.md`](../../docs/audit/2026-12-12-backend-audit.md); this file
records only what was run and what came out.

- Machine: ephemeral Linux cloud container (kernel 6.18), no Docker.
- Node **v22.23.5** (matches `.nvmrc`). npm **10.9.9**, which is **below** the root
  `engines.npm` (`>=11`); no gate checks npm's version, and every gate below passed under it.
- Database engines: SQLite (the default test profile) and **PostgreSQL 16.15** (Ubuntu package,
  started on port 5433). CI and production use **PostgreSQL 17**, and Docker was not available to
  run that version, so the PostgreSQL numbers below come from 16 and are not directly transferable.
  CI's PostgreSQL 17 job is the run that counts.
- Baseline: `fe8ba7e`. Final: `185c87d` (15 commits on top of the baseline, plus the receipt commits).

## Results

| Gate | Command | Baseline `fe8ba7e` | Final `185c87d` |
|---|---|---|---|
| Typecheck | `npm run typecheck` | exit 0 | exit 0 |
| API suite, SQLite | `npm run test --workspace apps/api` | 150 files, 847 passed, 2 skipped, 1 todo | **159 files, 915 passed, 2 skipped, 1 todo** (exit 0, 149 s) |
| API suite, PostgreSQL 16 | `npx vitest run --config vitest.config.pg.ts` (in `apps/api`, after `provision-postgres.mjs`) | 150 files, 848 passed, 1 skipped, 1 todo (see deviation 1) | **159 files, 916 passed, 1 skipped, 1 todo** (exit 0, 162 s) |
| API eslint | `(cd apps/api && npx eslint src tests)` | 0 errors, 140 warnings | 0 errors, **137 warnings** |
| Lint budget | `node scripts/qa/lint-budget.mjs` | api 140/143, web 0/0 | api 137/143, web 0/0 |
| Web unit | `npm run test:unit --workspace apps/web` | 44 files, 330 passed | 44 files, **331 passed** |
| Web lint | `npm run lint --workspace apps/web` | exit 0 | exit 0 |
| Web build | `npm run build --workspace apps/web` | green | green; entry chunk 416.61 kB / gzip 132.90 kB |
| jscpd | `npm run qa:jscpd` | exit 0 | exit 0 (0.65 % lines) |
| knip | `npm run qa:knip` | OK | OK (reviewed baseline only; the `busboy` entry is gone) |
| versioncode | `npm run qa:versioncode` | clean | clean (1.4.3 / 14003) |
| Versions | `node scripts/check-versions.mjs` | consistent | consistent (1.4.3 / 14003) |
| Drift | `node scripts/drift-check.mjs` | exit 0 | exit 0 (no schema drift) |
| TODO gate | `node scripts/todo-gate.mjs` | OK | OK |
| Licence | `node scripts/licence-gate.mjs` | exit 0 | exit 0 (162 production packages) |
| Links | `node scripts/qa/link-check.mjs` | clean | clean (55 relative targets) |
| Claims | `node scripts/qa/claims-check.mjs` | clean | clean |
| Route matrix | `node apps/api/scripts/route-matrix.mjs --check` | up to date | up to date (92 routes) |
| ERD | `node apps/api/scripts/gen-erd.mjs --check` | up to date | up to date (33 models) |
| commitlint | `npx commitlint --from fe8ba7e --to HEAD` (the range CI checks on a pull request) | — | exit 0 after the reword (see deviation 6) |

Not run here: web e2e (Playwright), the Android APK, gitleaks, `npm audit`, Trivy, CodeQL, ZAP,
compose smoke, and deploy verification. These are CI jobs; their run IDs are the evidence for them.

## Deviations and re-runs

1. **Overlapping edit during the PostgreSQL baseline.** While the baseline PostgreSQL suite was
   running, `src/middleware/auth.ts` was edited: a behaviour-equivalent `requireAuth` refactor that
   later became commit `864d5f0`. Tests that loaded that file after the edit ran against it. So the
   baseline PostgreSQL figure is not a pure `fe8ba7e` run. The SQLite baseline was not affected.
2. **The DOM-12 commit `05b7a42` missed regenerating the route matrix and OpenAPI.** The
   `--check` generators caught it, and the fix is the separate commit `4f59737`. It is recorded
   because it is the failure the repository skill `.claude/skills/backend-module-change` was
   written against.
3. **Restarting the local PostgreSQL.** A worker restart left a stale `postmaster.pid` and socket
   lock under the local data directory. Both were removed and the server was restarted with `pg_ctl`.
   After that, the final run used a freshly dropped and recreated `agrobridge` database.
4. **Restoring the Prisma client.** `provision-postgres.mjs` regenerates the Prisma client for
   PostgreSQL. `npx prisma generate` in `apps/api` restored the SQLite client (`activeProvider:
   "sqlite"`) before the final typecheck and lint ran.
5. **`tsc -p apps/api/tsconfig.json`**, the config that includes `tests/`, is not a project gate.
   It reports 8 errors in 4 test files: `adapter-failure-injection`, `kb-review-promotion-guard`,
   `payments-gateway-session` and `permission-migration-equivalence`. This branch does not change
   any of the 4 files, and the errors point at the storage `save` signature, the `KbEntry` shape, a
   `fetch` mock type and an RBAC helper, none of which this branch changes. No test file added on
   this branch reports an error.
6. **Commitlint failed on two pushed commits, then was fixed.** The headers of `05b7a42` and
   `fa31485` were over the 100-character limit. CI's `quality-gates` job runs commitlint over the
   whole pull-request range, so a pull request would have failed. With the owner's approval, the two
   headers were reworded and the branch force-pushed with lease. The rewrite changed every commit
   hash on the branch (the tree is byte-identical), so the hashes in this receipt and the audit
   report were updated to the new ones. After the rewrite, `npx commitlint --from fe8ba7e --to HEAD`
   exits 0, with one remaining warning (`footer-leading-blank` on the `service.ts` commit).
