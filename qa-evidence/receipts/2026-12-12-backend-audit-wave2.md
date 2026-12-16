# Backend audit, waves 2 and 3 — 2026-12-12

Why this file exists: it records the gate results after the second and third remediation waves on
branch `claude/sweet-bardeen-8pfvgl`. The findings, fixes and remaining open items are in
[`docs/audit/2026-12-12-backend-audit.md`](../../docs/audit/2026-12-12-backend-audit.md) §4.2 and §5.
Wave 1's receipt, [`2026-12-12-backend-audit.md`](2026-12-12-backend-audit.md), is unchanged; its
numbers describe `185c87d`, not this run.

- Machine: ephemeral Linux cloud container (kernel 6.18), **no Docker**.
- Node **v22.23.5** (matches `.nvmrc` and `engines.node` `22.x`). npm 10.9.9.
- Database engines: SQLite (the default test profile) and **PostgreSQL 16** (Ubuntu package, port
  5433). CI and production use **PostgreSQL 17**; the PostgreSQL numbers below come from 16 and are
  not directly transferable. CI's PostgreSQL 17 job is the run that counts.
- Range: `185c87d` → `cd11be8` (54 commits; the code is the same at the docs commit that adds this
  receipt).

## Results

| Gate | Command | Wave 1 `185c87d` | Now `cd11be8` |
|---|---|---|---|
| Typecheck (src and tests, PLT-10) | `npm run typecheck` | exit 0 | exit 0 |
| API suite, SQLite, with coverage | `npx vitest run --coverage` (in `apps/api`) | 159 files, 915 passed, 2 skipped, 1 todo | **189 files, 1049 passed, 2 skipped, 1 todo** (exit 0, 151 s) |
| API coverage | same run; ratchet 82 / 72 / 84 / 84 | — | statements 89.74, branches 81.49, functions 93.68, lines 92.38 |
| API suite, PostgreSQL 16 | `npx vitest run --config vitest.config.pg.ts` (after `provision-postgres.mjs`) | 159 files, 916 passed, 1 skipped, 1 todo | **189 files, 1050 passed, 1 skipped, 1 todo** (exit 0, 125 s) |
| Migration drift, both chains | `prisma migrate diff` chain → schema (PostgreSQL against a provisioned database; SQLite through a shadow database) | — | no difference on either chain |
| API eslint / lint budget | `node scripts/qa/lint-budget.mjs` | api 137/143, web 0/0 | **api 136/143**, web 0/0 |
| Web unit | `npm run test:unit --workspace apps/web` | 44 files, 331 passed | 44 files, 331 passed |
| Web lint | `npm run lint --workspace apps/web` | exit 0 | exit 0 |
| Web build | `npm run build --workspace apps/web` | entry 416.61 kB / gzip 132.90 kB | same |
| jscpd | `npm run qa:jscpd` | 0.65 % lines | **0.61 %** lines |
| knip | `npm run qa:knip` | OK | OK (reviewed baseline only) |
| versioncode / versions | `npm run qa:versioncode`; `node scripts/check-versions.mjs` | clean; consistent | clean; consistent (1.4.3 / 14003; Node 22.x pinned) |
| Drift / TODO | `node scripts/drift-check.mjs`; `node scripts/todo-gate.mjs` | exit 0; OK | exit 0; OK |
| Licence | `node scripts/licence-gate.mjs` | 162 production packages | 162 production packages |
| Links / claims | `node scripts/qa/link-check.mjs`; `node scripts/qa/claims-check.mjs` | clean (55 targets); clean | clean (57 targets, with this receipt); clean |
| Route matrix / OpenAPI | `node apps/api/scripts/route-matrix.mjs --check`; `node apps/api/scripts/generate-openapi.mjs --check` | 92 routes | up to date, **93** routes / operations |
| ERD | `node apps/api/scripts/gen-erd.mjs --check` | 33 models | up to date, 33 models |
| Alert rules | `promtool check rules` and `promtool test rules` on `monitoring/alert_rules*.yml` (Prometheus 3.15.0) | — | 11 rules; unit tests SUCCESS |
| commitlint | `npx commitlint --from fe8ba7e --to HEAD` | exit 0 | exit 0 after the reword (deviation 3); one warning, `footer-leading-blank`, on a wave-1 commit |

Not run here: web e2e (Playwright), the Android APK, gitleaks, `npm audit`, Trivy, CodeQL, ZAP,
compose smoke, the Docker image build and deploy verification. These are CI jobs; their run IDs are
the evidence for them.

## Deviations and re-runs

1. **Compose, Dockerfile and workflow changes were not executed.** PLT-8/PLT-9 (`0120626`) changed
   `ci.yml`, `dast.yml` and `docker-compose.yml`; they were checked only by parsing the YAML.
   PLT-11 (`6c991ba`) changed the runtime stage of `docker/api.Dockerfile`; the
   `npm ci --omit=dev --ignore-scripts --workspace apps/api` step was simulated in a scratch
   directory (157 packages, 219 MB; no `react`, `vite` or `@capacitor/core`; `express`, `zod`,
   `@prisma/client`, `jsonwebtoken` present), but no image was built. The CI compose-smoke, ZAP and
   docker-build jobs are the first real execution.
2. **Two full PostgreSQL runs were invalid and were discarded.** Both runs and the SQLite runs
   share one generated Prisma client in `node_modules/.prisma`. The first PostgreSQL run started
   right after the drift script had regenerated the SQLite client. The second was contaminated
   midway: a SQLite test batch started alongside it, and that suite's global setup regenerated the
   client (157 failures, every one "the URL must start with the protocol `file:`"). The figure above
   is a third run on a freshly dropped and re-provisioned database, with nothing else running. `npx
   prisma generate` then restored the SQLite client before the SQLite run. **Lesson: never run the
   two suites concurrently in one checkout.**
3. **commitlint failed on four pushed commits, then was fixed.** The headers of `76b6d01` (101),
   `44bb4a0` (113), `d36f3ca` (104) and `4cd8015` (103), as they were first pushed, exceeded the
   100-character limit, so CI's `quality-gates` commitlint step would have failed on a pull request.
   A first rewrite attempt was not approved and nothing changed. On 2026-12-13 the owner approved:
   the four headers were reworded, the commits rebuilt with `git commit-tree` (trees byte-identical,
   authors and dates kept), and the branch force-pushed with lease against the previous head
   `4f1b7d6`. Every hash from the first reworded commit on changed (now `7639537` … `648893d`), and
   the hashes in this receipt, the index and the audit report were updated. After the rewrite,
   `npx commitlint --from fe8ba7e --to HEAD` exits 0.
4. **DOM-15's race test was run three times on PostgreSQL** before and after the fix (red 2 of 3
   before, green 3 of 3 after); a single run is not proof for a race.
5. **CI on pull request #133 found three problems; each was fixed on the branch.** CI was the first
   real run for PostgreSQL 17, Docker, e2e, Android, gitleaks, `npm audit`, Trivy and CodeQL.
   - The dependency audit failed on `react-router` advisories that `main` also had. The owner
     merged #126 (`8839b31`) and `main` was merged into the branch; `npm audit --omit=dev` then
     reported 0.
   - The heuristic secret scan flagged fixture database URLs in two tests (`pw`, `p`); `4e857d4`
     changed them to `dummy`.
   - Trivy found 7 HIGH CVEs in Alpine `busybox` and OpenSSL: the `apk upgrade` layer had been
     restored from a stale GitHub Actions build cache. `68e1fce` keys that layer to the UTC date
     (`OS_PATCH_DATE` build arg), so it reruns daily.
   - `f4664d6` updated the waiver and runbooks to the SSLCommerz signature check's new path,
     `payments/settlement.ts`. CodeQL re-reported the waived, gateway-mandated MD5 there as a new
     alert because the code moved; the owner dismissed it as a false positive on 2026-12-16.
   - The Android job failed twice on Maven Central rate limiting (HTTP 429), not on code, and
     passed on its own later.

   On `68e1fce` every CI job passed, including PostgreSQL 17, compose smoke, the image build,
   Trivy, ZAP, e2e and the Android APK.
