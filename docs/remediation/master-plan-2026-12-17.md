# AgroBridge — Enterprise Master Plan (audit, remediation, modernization)

| | |
|---|---|
| Repository | `github.com/tanviruchahs2580/AgroBridge` — `main` @ `8839b31` ("chore(deps): bump react-router and react-router-dom (#126)") |
| App version | `1.4.3` / versionCode `14003` (`version.json`) |
| Audit date | 2026-12-17 (Asia/Dhaka) |
| Audit mode | Devil's advocate: every finding re-checked against source; every "latest" claim checked against the npm registry or vendor docs on the audit date |
| Owner decision already taken | **UI freeze — visuals stay identical** (2026-12-17). Bugs, accessibility, states and framework upgrades are allowed behind a pixel-diff gate |
| Methodology | Specializes the owner's *Universal Enterprise Software QA, Validation, Debugging & Production Readiness Master Prompt* for this repository. Where the two differ, this plan wins (see §10, challenge 9) |

> **For agentic workers:** Execute this plan work package by work package (§8). Before starting a work package, expand it into a test-first task plan (use `superpowers:writing-plans` and execute with `superpowers:executing-plans` or `superpowers:subagent-driven-development` when those skills exist). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Take AgroBridge from a well-tested pilot whose core capabilities are simulated to an enterprise-grade product whose claims match reality, on a current and supported stack, with production-topology security, isolated environments, observability, and verifiable money integrity.

**Architecture (target):** One deployment path — Vercel (web static + Express 5 API function) in the region nearest the database, PostgreSQL-only on Neon with Prisma 7 driver adapters, Redis for shared rate limits, object storage for uploads, a Postgres outbox for side effects, a double-entry ledger for money, OpenTelemetry + Sentry for operations. The web app reaches the API same-origin through a rewrite so session cookies are first-party; the Android app uses native secure storage.

**Tech stack (target, verified 2026-12-17):** Node 26 LTS · npm 12 · TypeScript 6.0 · Express 5.3 · Prisma 7.10 · PostgreSQL 17 (19 later, gated) · Zod 4.6 · React 19.3 · React Router 8.5 · Vite 8.4 · Vitest 5.1 · Tailwind 3.4 LTS (4.x only if the browser floor allows) · motion 14 · Capacitor 8.7 (9.x later, gated) · ESLint 10 + Prettier 3 · Playwright 1.66. Full matrix and gates: §5.

**Spec:** This document plus the owner's attached universal QA master prompt (methodology). Repository truth sources the agent must keep in sync: `AGENTS.md`, `CONTRIBUTING.md`, `docs/STATUS.md`, `docs/adr/`, `docs/remediation/finding-register.md`, `docs/remediation/PROGRESS.md`.

---

## Table of contents

0. Agent contract — read before touching anything
1. Verdict
2. What was actually executed (evidence)
3. Global constraints
4. Review focus — failure modes no current test covers
5. Target stack and version matrix
6. Issue register — every parameter
7. AI-slop inventory
8. Roadmap — phases and work packages
9. Owner decision register
10. Devil's advocate review of this plan
11. Definition of done and release decision
- Appendix A — Gate commands
- Appendix B — Mapping to the repository's existing register and work packages
- Appendix C — External facts used, with sources

---

## 0. Agent contract — read before touching anything

### 0.1 Authority and precedence

1. The owner's explicit instructions (chat, PR review, issue comment).
2. This plan, including decisions marked **DECIDED** in §9.
3. `AGENTS.md` and `CONTRIBUTING.md` — after WP-0.5 updates them to match this plan. Until then, where `AGENTS.md` conflicts with an item this plan lists as an owner decision (for example "do not enable `noUncheckedIndexedAccess`", "ask before changing a dependency"), this plan wins for that item only.
4. The owner's universal QA master prompt — methodology (evidence discipline, debugging protocol, release taxonomy).

By handing this plan to the agent, the owner pre-approves the dependency changes listed in §5 and in the work packages. Any other dependency change needs approval.

### 0.2 Evidence rules

- **Status vocabulary** for every finding, gate and claim: `VERIFIED` · `PARTIALLY VERIFIED` · `BLOCKED BY ENVIRONMENT` · `BLOCKED BY OWNER` · `NOT IMPLEMENTED` · `FAILED` · `NOT REPRODUCED`. A blocked item stays blocked until it runs; it never becomes a pass.
- **Evidence is an artifact:** a CI run URL plus job name, or command output written by a script into `qa-evidence/receipts/<date>-<topic>/` in the same PR. Every number in a PR description, doc or report comes from a command recorded in that PR.
- **No scores and no certification language.** Report gate counts (executed / passed / failed / blocked). In PRs, docs and reports, words such as "certified", "enterprise-grade" or "production ready" appear only in the §11 release decision, and only when its gates support the verdict.
- **Reproduce before fixing.** A finding marked `Plausible` in §6 gets a failing test or a recorded reproduction first. If it does not reproduce, record the attempt and mark it `NOT REPRODUCED`.

### 0.3 Work loop (one work package = one or more small PRs)

1. Branch `wp/<id>-<slug>` from `main`.
2. Expand the work package into a test-first task plan at `docs/plans/WP-<id>.md`.
3. Write the red test or reproduction for each issue the package closes.
4. Make the smallest change that turns it green. One major-version dependency change per PR.
5. Run the gate set (Appendix A) locally and in CI. All jobs green, including `Web — Visual freeze` once WP-0.3 exists.
6. PR description: issues closed (IDs), evidence links, risks, rollback. Update every doc the change makes stale in the same PR.
7. Stop for the owner where §0.4 applies; otherwise merge per `CONTRIBUTING.md` (squash).
8. Update `docs/remediation/PROGRESS.md` (status vocabulary above) and the issue's status in §6 via the register file (WP-0.5 moves §6 into `docs/remediation/finding-register.md`).

### 0.4 Stop and ask the owner before

- deploying to production, promoting a deployment, or running any deploy/release workflow (`.github/workflows/deploy-staging.yml`, `deploy-verify.yml`, `android-release.yml`, `play-upload.yml`);
- changing Vercel or Neon project settings, environment variables, domains, regions or plans;
- creating, rotating, reading or sharing any secret or signing key;
- running a migration or any write against a non-disposable database (production, or a branch holding production data);
- sending a real SMS, enabling live payments, or raising a payment or withdrawal limit;
- changing branch-protection rulesets, required checks or reviewers;
- force-pushing, rewriting history, or deleting branches or tags;
- changing legal text (privacy policy, terms, data-safety answers) or any user-visible copy or visual (§3.1);
- promoting a knowledge-base entry to `REVIEWED`, or adding agronomy content;
- enabling a service worker;
- adopting a vendor or paid service not already in use.

When blocked, finish everything else that is locally verifiable, then report the blocked item with the exact owner action needed.

### 0.5 Guardrails (each stated as the target behaviour)

- **Tests only grow.** Keep every existing test. Replace a test only with an equivalence proof in the same PR; the inventory ratchet (WP-0.4) enforces this.
- **Gates only tighten.** Coverage floors, lint budgets, size budgets and licence lists move in the strict direction only.
- **Visuals stay identical** unless a change is on the owner-approved list (§9, D-23).
- **Domain invariants hold** (§3.2): integer paisa, UTC storage, `normalizeBdPhone`, server-side RBAC plus ownership/territory scoping on every endpoint.
- **AI stays truthful:** knowledge-base entries keep their real provenance; citations come only from real sources supplied by the owner's agronomists; disease photos are never presented as diagnosed.
- **Secrets stay out** of git, logs, test fixtures, screenshots and PR text. Tests generate their own secrets.
- **Versions are exact and stable** (§3.3). Prerelease, RC, canary and `@latest` installs are out of policy.
- **Root causes get fixed.** A symptom patch ships only with a linked issue and an owner-visible note.

### 0.6 Reporting format (every PR and the final report)

| Gate | Command | Result | Evidence |
|---|---|---|---|

Then: issues closed / reopened / newly found (IDs), remaining risks, owner actions needed. No narrative beyond that.

---

## 1. Verdict

**For a public, farmer-facing launch: 🔴 RELEASE BLOCKED.**
Three P1 issues remain (fixture weather shown as live with farming advisories; unsourced fertilizer and pesticide guidance served as "AI" advice; any visitor can register any phone number because SMS verification cannot complete), and one P0 candidate needs a one-query check (demo accounts with the public password `Demo@1234` in the production database).

**For the current pilot:** `docs/STATUS.md` is honest about what is simulated, but `README.md`, the prepared store-listing copy and the product's own naming ("AI Agro Agent") claim more than ships.

**Engineering baseline (devil's advocate, credit where due):** for a solo-maintained pilot the test, CI and supply-chain scaffolding is unusually strong — 44 web test files with 330 tests passed in this audit, 150 API test files exist, SHA-pinned actions, SBOM, provenance attestations, CodeQL, Trivy, ZAP, gitleaks, digest-pinned images. The gap is not code volume. It is:

1. **Truth** — simulated capabilities presented as real.
2. **Production topology** — security hardening that works on localhost and is inert in the deployed cross-site setup.
3. **Operations** — no alerting sink, no rollback rehearsal, no isolated preview or staging, and a free-tier database according to the deployment runbook.
4. **Toolchain age** — two end-of-life linters, Node 22 four months from end of life, several majors behind.
5. **Slop** — about 24,000 lines of Markdown, self-awarded "certified 9.1/10" reports, and 46% comment-to-code density in the API, which cost every future agent attention.

### 1.1 Top risks (ranked)

| # | ID | Sev | Risk in one line |
|---|---|---|---|
| 1 | MP-PRD-06 | P0? | Demo identities with the public password may exist in production (they did once, in the Render era) — verify with one query |
| 2 | MP-PRD-01 | P1 | Production weather is fixture data stamped with the current time; spray, rain and irrigation advice derives from it |
| 3 | MP-PRD-02 | P1 | The "AI Agro Agent" answers from 7 hard-coded, all-unsourced entries, including urea and pesticide guidance |
| 4 | MP-PRD-03 | P1 | Unverified phone registration: anyone can claim any farmer's number and use every feature except payout and withdrawal |
| 5 | MP-SEC-01 | P2 | The HttpOnly-cookie session hardening is inert across sites; refresh tokens stay in JavaScript-readable storage |
| 6 | MP-CICD-01 | P2 | Every PR preview can only talk to the production API and database |
| 7 | MP-SEC-02 / MP-SEC-16 | P2/P3 | Rate limits are per serverless instance and IPv6-rotatable; SMS pumping risk the day real SMS goes live |
| 8 | MP-WEB-01 | P2 | The UI freeze has no pixel gate; the screenshot suite was silently disabled earlier |
| 9 | MP-SEC-08 | P2 | The production `npm audit` gate fails today; the dev server is network-exposed with a critical RCE advisory |
| 10 | MP-OPS-01 / MP-CICD-03 | P2 | No alert sink, no paging, no rollback rehearsal |
| 11 | MP-DATA-04 | P2 | Money is single-entry with a mutable balance; the double-entry ledger is only a proposal |
| 12 | MP-OPS-06 / MP-GOV-01 | P2 | Production database on Neon's free tier (per the runbook); Bangladesh's Personal Data Protection Ordinance 2025 is not addressed anywhere in the repository |

---

## 2. What was actually executed (evidence)

Environment: Node `v22.23.5`, npm `11.17.0` (installed to match `packageManager`), 2 vCPU Linux, shallow clone of `main` @ `8839b31`. `binaries.prisma.sh` was refused by the audit sandbox's network policy, so the Prisma engine download failed; every gate that needs a generated Prisma client or a migration engine is `BLOCKED BY ENVIRONMENT` here. WP-0.1 re-runs all of them with network access.

| Gate | Command | Result |
|---|---|---|
| Install | `npm ci` (npm 11.17.0) | Dependencies installed with 11 deprecation warnings: `prom-client` 15.1.3 (a direct API dependency, MP-OPS-02); ESLint 8.57.1 (web) and 9.39.5 (API), both direct dev dependencies (MP-DEP-01), with ESLint 8 pulling in `@humanwhocodes/*` and the `flat-cache` → `rimraf` 3 → `glob` 7 → `inflight` chain; `uuid` 7 via `@capacitor/cli` 8.5.2; `glob` 11 via `vite-plugin-pwa`; `uuid` 8 via `autocannon` 7. All but `prom-client` are development-only; WP-1.1, WP-2.5 and WP-5.1 remove all but the `autocannon` one. Root `postinstall` (`prisma generate`) failed — engine download refused (environment) |
| Web typecheck | `npm run typecheck --workspace apps/web` | VERIFIED pass |
| Web lint | `npm run lint --workspace apps/web` (ESLint 8) | VERIFIED pass (0 errors, 0 warnings) |
| Web unit | `npm run test:unit --workspace apps/web` (Vitest 4.1.12) | VERIFIED pass — 44 files, 330 tests, 52.6 s |
| Web build | `npm run build --workspace apps/web` (Vite 6.4.5) | VERIFIED pass — entry `index-*.js` 417.05 kB (133.08 kB gzip), CSS 64.18 kB (12.97 kB gzip), `Services` chunk 63.99 kB; warning: `apps/web/src/lib/offlineQueue.ts` is dynamically imported by `apps/web/src/lib/api.ts` and statically by `apps/web/src/App.tsx` |
| API typecheck | `npm run typecheck --workspace apps/api` | BLOCKED BY ENVIRONMENT — 15 errors, all caused by the ungenerated Prisma client |
| API lint | `cd apps/api && npx eslint src tests` | BLOCKED for errors (1,793 of 1,799 are `no-unsafe-*` from untyped Prisma); the 140 warnings are real (budget 143) |
| API tests | `npm run test --workspace apps/api` | BLOCKED BY ENVIRONMENT — `prisma migrate deploy` needs the engine |
| Migration drift | `node scripts/drift-check.mjs` | BLOCKED BY ENVIRONMENT |
| Production audit | `npm audit --omit=dev --audit-level=moderate` | **FAILED** — `semver` 7.8.5 via `jsonwebtoken` 9.0.3, GHSA-rfgr-cjwv-66j6 (fixed in 7.8.6) |
| Full audit | `npm audit --audit-level=moderate` | **FAILED** — 24 advisories: 2 critical (`vite` 6.4.5 GHSA-p4f5-76q4-ffq7; `cross-spawn`), 1 high (`tar` 7.5.22 via `@capacitor/cli` 8.5.2), 21 moderate |
| Structural gates | `npm run qa:knip`, `npx jscpd --threshold 3 …`, `npm run qa:versioncode`, `scripts/todo-gate.mjs`, `scripts/check-versions.mjs`, `scripts/qa/link-check.mjs`, `scripts/qa/claims-check.mjs`, `scripts/licence-gate.mjs`, `npm run i18n:check -w apps/web`, `apps/api/scripts/route-matrix.mjs --check`, `apps/api/scripts/gen-erd.mjs --check` | VERIFIED pass (all) |
| Lint budget | `node scripts/qa/lint-budget.mjs` | Fails here only because of the BLOCKED API errors; warnings 140 ≤ budget 143 |
| Secret patterns | `git grep` for AWS, OpenAI, GitHub, Slack, Google key formats and private-key headers | No matches |
| Registry versions | `npm view <pkg> version dist-tags peerDependencies engines time` | Recorded in §5 |

Static review covered every top-level config, all CI workflows, Docker and compose files, Android config, the API's `app.ts`, `server.ts`, `config/env.ts`, auth, OTP, session cookie, rate-limit, validation, error and storage modules, the payments webhook, the AI knowledge base and engine, the weather providers, and the web's entry, routing, API client, session manager, Vite config and service worker. Measurements (comment density, audit-ID counts, import counts, file sizes) come from scripts run on this checkout.

---

## 3. Global constraints

Every work package implicitly includes this section.

### 3.1 UI freeze (DECIDED 2026-12-17)

- Allowed without approval: bug fixes that restore intended behaviour, accessibility attributes that change no pixels (`aria-*`, labels, focus order), loading, empty and error *states* that reuse existing components and existing i18n keys, and framework upgrades that pass the pixel gate.
- Needs owner approval per change (§9, D-23): any pixel change, any new or changed user-visible string, any new screen. Safety corrections (MP-PRD-01, MP-PRD-02, MP-PRD-03) are pre-listed in D-23 for a fast decision.
- Gate: `Web — Visual freeze` (WP-0.3). Updating baselines requires the PR label `visual-change-approved`, applied by the owner.

### 3.2 Domain invariants (from `AGENTS.md` §5 — keep)

Money is integer paisa (BigInt once the ledger lands). Time is stored and sent in UTC and converted to `Asia/Dhaka` at the edge. Phones always pass through `normalizeBdPhone`. Roles come from the database on every request (`requireAuth`), and every endpoint applies `requirePermission` plus ownership or territory scoping. Separation of duties (`lib/separationOfDuties.ts`) holds for refunds, payouts and withdrawals. The AI budget guard returns `429 AI_BUDGET_EXCEEDED`. Disease photos stay `PENDING_REVIEW` until a human agronomist acts.

### 3.3 Version policy

Adopt the newest **stable** major that (a) has been generally available for at least 30 days and has at least one patch release, (b) is inside the peer and engine ranges of every package in this repo that depends on it (`npm view <pkg>@<ver> peerDependencies engines`), and (c) passes every gate including the visual freeze. Otherwise take the newest patch of the previous major and write a re-check date into `docs/DEPENDENCY_BACKLOG.md`. Pin exact versions in `package.json` for runtime-critical packages and commit the lockfile.

Trap to avoid: Prisma's `latest` dist-tag points at `8.0.0-rc.43` on the audit date (`npm view prisma dist-tags`). Install `prisma@7.10.1` and `@prisma/client@7.10.1` (or the newest 7.x at execution time) by exact version.

### 3.4 Browser floor

Until D-15 decides otherwise, keep today's effective floor — Vite 6's `modules` target (`es2020`, Chrome 87, Edge 88, Firefox 78, Safari 14). Vite 7 and 8 raise the default (Chrome 107, then 111), and Tailwind 4 depends on Chrome 111, Safari 16.4 and Firefox 128 (Appendix C). Older Android System WebViews are plausible in this user base, so any upgrade sets `build.target` explicitly and passes the `es-check` gate (WP-2.8).

### 3.5 Data residency and privacy

Production data lives in US East today (`PRIVACY_POLICY.md` §6; Vercel `iad1`, Neon co-located per ADR-0018). Any region move is decision D-17. Logs, traces, Sentry events and AI prompts carry no phone numbers, tokens, coordinates or full request bodies (the redaction list in `apps/api/src/shared/logging/logger.ts` is the baseline).

### 3.6 One change at a time

One major dependency per PR. A refactor PR changes no behaviour; a behaviour PR does no refactoring. Schema changes follow expand → migrate → contract across at least two releases, so the previous release keeps running during a rollback.

---

## 4. Review focus — failure modes no current test covers

Each line names the condition, the behaviour a person would expect, and the work package that adds the pinning test.

1. **Production topology sessions** — web and API on different sites, a reload, a second tab, the Android WebView. Expected: the session survives; no token is ever readable from Web Storage. Test: `apps/web/e2e/session-prod-topology.spec.ts` (WP-1.3).
2. **Old Android WebViews** after the Vite and Tailwind upgrades. Expected: every screen still renders on the approved floor. Test: `es-check` on `dist/assets/*.js` at the approved ES level plus a CSS feature check (WP-2.8).
3. **Bengali input in passwords** — passwords longer than 24 Bengali characters, and the same password typed as NFC or NFD. Expected: a password works exactly as typed, and no two different passwords collide. Tests: `password-bytes-bangla.test.ts` (WP-1.5) and `password-unicode-normalization.test.ts` (WP-2.7). (Bengali digits in phone numbers are already covered by `phone-normalisation.test.ts`.)
4. **Slow and flaky rural networks** — an offline queue replay that crosses a token refresh, and a retried checkout. Expected: each queued write applies once; the session is not dropped. Test: `offline-queue-refresh-race.test.ts` (WP-1.3).
5. **Money under concurrency on PostgreSQL** — duplicate webhooks, parallel withdrawals, refund during payout. Expected: every ledger transaction balances to zero; no balance goes negative. Test: property-based `ledger-invariants.pg.test.ts` with `fast-check` (WP-3.3).

---

## 5. Target stack and version matrix

"Now" is what the lockfile resolves on `8839b31`. "Target" applies the §3.3 policy on 2026-12-17; re-run `npm view` at execution time because these move.

| Layer | Now | Target | Later (gated) | Why, and the devil's-advocate gate |
|---|---|---|---|---|
| Node runtime | 22 (`.nvmrc`; `engines: >=22` is open-ended; Docker `node:22-alpine`) | **26 LTS** — `engines.node: "26.x"`, `.nvmrc 26`, digest-pinned `node:26-alpine` | — | Node 22 reaches end of life on 2027-04-30. Node 26 is LTS and Vercel's default for new projects. Fallback: Node 24 LTS if any gate fails on 26 |
| npm | 11.17.0 | **12.2.3** | — | npm 12 keeps `allow-scripts` and `strict-allow-scripts` (checked in this audit); engines `^22.22.2 \|\| ^24.15.0 \|\| >=26.0.0` |
| TypeScript | 5.9.3 | **6.0.3** | 7.x when `typescript-eslint` allows it | `typescript-eslint` 8.76.0 declares `typescript: >=4.8.4 <6.1.0`, so TS 7.0.2 would break type-aware linting |
| HTTP framework | Express 4.22.3 (maintenance until Dec 2027) | **Express 5.3.0** + `@types/express` 5.0.6 | — | Removes 94 `try/catch → next(e)` blocks. Rewriting to Fastify or Hono buys little at this scale |
| ORM | Prisma 6.19.3 (Rust engine, `binaryTargets`, a post-build patch script) | **Prisma 7.10.1** + `@prisma/adapter-pg` 7.10.1 + `prisma.config.ts` | Prisma 8 once GA (RC today) | Removes engine downloads, `binaryTargets` and `apps/api/scripts/patch-vercel-output.mjs` |
| Database | PostgreSQL 17 (prod, CI), 16 (local compose) | **17 everywhere** | 19 after Prisma confirms support, a 19.x point release exists, and a Neon migration is rehearsed | PostgreSQL 19 went GA on 2026-11-19; a major-version DB change is not worth taking during remediation |
| Validation | Zod 4.6.7 | 4.6.7 | — | Already current |
| Logging | pino 9.14.0 | **pino 10.4.0** | — | |
| Security headers | helmet 8.3.0 | **8.3.1** | 9.x after 2027-01-08 | helmet 9.0.0 was released 2026-12-09, inside the 30-day window |
| Rate limiting | express-rate-limit 7.5.1, in-memory in production | **8.7.6** with `ipKeyGenerator` + Redis store | — | v8 masks IPv6 to a /56 by default; v7 with raw `req.ip` is bypassable (MP-SEC-16) |
| Redis client | ioredis 6.0.0 (unused in production) | **6.2.0** against a provisioned Redis | — | Keep the existing, tested store; only provision Redis |
| JWT | jsonwebtoken 9.0.3 (pulls vulnerable `semver`) | **jose 6.3.1** | — | Interim fix in WP-1.1 is `semver` 7.8.6 |
| Password hashing | bcryptjs 2.4.3 + 286-line worker pool | **Argon2id via `@node-rs/argon2` 2.2.2**, rehash on login | — | OWASP's first choice; removes the 72-byte truncation (MP-SEC-05) and the pool |
| TOTP | hand-rolled RFC 6238 + base32 | **`otpauth` 9.6.0**, or keep the code with the RFC 6238 test vectors — plus sealed secrets and replay guard | — | Vet with `supermatt:dependency-vetting` |
| Image intake | hand-rolled JPEG, PNG and WebP metadata strippers | **sharp 0.35.x re-encode** (`limitInputPixels`, max edge 1600 px, strip metadata) | — | Native module: verify on Vercel and on Alpine (musl) |
| UI runtime | React 18.3.1 | **React 19.3.1** + `@types/react` 19 | — | Small surface: 3 `forwardRef`, 0 `defaultProps` |
| Router | react-router-dom 7.18.7 (28 importing files) | **react-router 8.5.5** | — | Peer: React ≥19.2.7, Node ≥22.22 |
| Bundler | Vite 6.4.5 (critical advisory) | **6.4.6 now**, then **Vite 8.4.4** + `@vitejs/plugin-react` 6.3.1 with explicit `build.target` | — | §3.4 browser floor |
| Unit tests | Vitest 4.1.12, jsdom 30 | **Vitest 5.1.2**, jsdom 31.3.0 | — | Vitest 5 engines `^22.12 \|\| ^24 \|\| >=26` |
| CSS | Tailwind 3.4.19 (`v3-lts` dist-tag) | **3.4.19** | 4.3.x only if D-15 accepts Chrome 111, Safari 16.4 and Firefox 128 | For a frozen UI the gains are build-time; the cost is the browser floor and visual drift |
| Animation | framer-motion 13.3.0 (8 importing files) | **`motion` 14.14.0** (`motion/react`) | 15.x after 2027-01-03 | `motion` 15.0.0 was released 2026-12-04 |
| Icons | lucide-react 1.x | newest 1.x | — | |
| Lint | ESLint 8.57.1 (web, end of life 2024-10-05), ESLint 9.39.5 (API, end of life 2026-08-06) | **ESLint 10.x**, one root flat config; `typescript-eslint` 8.76; `eslint-plugin-react-hooks` 7.1; `jsx-a11y` through `@eslint/compat` | — | `eslint-plugin-jsx-a11y` 6.10.2 (last release 2024-10-26) declares ESLint ≤9; fallback is `eslint-plugin-jsx-a11y-x` |
| Formatting | none | **Prettier 3.10** | — | One formatting commit listed in `.git-blame-ignore-revs` |
| E2E | Playwright 1.62 | **1.66.0** | — | |
| Mobile | Capacitor 8.5.2 | **8.7.1** (depends on `tar` ^8.0.2) | 9.x after 2026-12-30 (needs Node ≥24 and on-device verification) | Capacitor 9.0.0 was released 2026-11-30 |
| Error tracking | none | **Sentry** (`@sentry/react`, `@sentry/node` 11.x, Capacitor SDK) | — | Owner account and DSN (D-21) |
| Telemetry | prom-client (instance-local on serverless) | **OpenTelemetry via `@vercel/otel` 2.3** → OTLP backend | — | Backend choice is D-21 |
| Shared state | none (memory) | **Redis** in the API region | — | D-24 |
| Uploads | bytes in PostgreSQL (`StoredObject.data`) | **object storage** behind the existing adapter: Vercel Blob (private) or S3/R2 | — | D-04 |
| Async work | inline | **Postgres outbox** + scheduled worker | Vercel Queues when GA | D-03 |

---

## 6. Issue register — every parameter

Severity follows the owner's QA prompt: **P0** blocker · **P1** critical (release normally stops) · **P2** high (release only with an explicit documented decision) · **P3** medium (release with documented follow-up) · **P4** low.
**Check** says how the finding was established: **Exec** (a command was run here), **Static** (read in source or config at the cited lines), **Registry** (npm registry), **Doc** (vendor documentation, Appendix C), **Plausible** (strong static evidence; WP-0.1 or WP-0.2 must reproduce it before the fix).
Paths are repository-relative. Line numbers refer to `8839b31`.

### 6.1 Product truth and safety (PRD)

| ID | Sev | Finding | Evidence | Check | Fix in |
|---|---|---|---|---|---|
| MP-PRD-01 | P1 | Production serves fixture weather as if it were current. The mock provider returns fixed values (0 mm rain, 78% humidity, "Partly cloudy"); spray, rain, heat, irrigation and fungal advisories are computed from them; the provenance line shows "as of ‹current time› · mock", and the raw id `mock` means nothing to a Bangla-speaking farmer | `apps/api/src/config/env.ts:146` (default `mock`); `apps/api/src/providers/weather/mock.ts:11-41`; `apps/web/src/features/home/weatherProvenance.ts:24` (uses `fetchedAt` and the raw `source`); `docs/STATUS.md:83` (placeholder accepted in production) | Static | WP-1.2, WP-4.1 |
| MP-PRD-02 | P1 | The advertised "AI Agro Agent" is deterministic keyword retrieval over **7** hard-coded entries (`rice-blast`, `rice-urea`, `wheat-rust`, `jute-stem-rot`, `mustard-aphid`, `soil-test`, `irrigation-general`), every one `UNSOURCED`, including fertilizer and pesticide guidance. Production runs `AI_PROVIDER=offline`. The owner's earlier "serve with warning" decision (WP-11) stands until D-12 | `apps/api/src/providers/ai/knowledge.ts:70-182`; `AGENTS.md` §5; `README.md:5,29`; `docs/STATUS.md:84` | Exec (module loaded: `KNOWLEDGE_BASE.length === 7`, all `UNSOURCED`) | WP-1.2, WP-4.3 |
| MP-PRD-03 | P1 | Registration in production creates `phoneVerified: false` and immediately issues tokens. Only procurement payout and withdrawal check verification. SMS is sandbox, so no real user can verify, and `phone` is unique: any visitor can register any farmer's number and use the marketplace, farm records, advisor and uploads | `apps/api/src/modules/auth/routes.ts:271`; `apps/api/src/modules/payments/routes.ts:752,974`; `docs/STATUS.md:85` | Static | WP-1.5 (D-16), WP-4.2 |
| MP-PRD-04 | P2 | "Disease detection" is intake only: no classifier, and no reviewer queue UI, so photos wait in `PENDING_REVIEW` with nobody to review them | `docs/STATUS.md:86`; `README.md:32-33` | Static | WP-1.2 (claims), WP-4.4 |
| MP-PRD-05 | P2 | Payments are sandbox. If `ALLOW_SANDBOX_PAYMENTS_IN_PRODUCTION=1` is set, production holds orders marked PAID with no money behind them | `apps/api/src/config/env.ts:180`; `docs/STATUS.md:81` | Plausible | WP-0.2, WP-4.5 |
| MP-PRD-06 | P0? | Demo identities with the public password `Demo@1234` (the `README.md` table lists SUPER_ADMIN `01700000000`) were once seeded into production ("P0 exposure found in QA 2026-09-15", Render era). A guard now blocks it, and the Render database expired, but nothing in the repository proves the current Neon database is clean | `apps/api/prisma/seed.ts:10-16`; `docs/runbooks/live-deployment.md:11-14` | Plausible | WP-0.2 |
| MP-PRD-07 | P3 | Public claims exceed what ships: "AI-powered", "curated Bangladesh-crop knowledge base", "Disease detection"; the app itself names the advisor "এআই কৃষি সহকারী" / "AI Agro Agent" and says "AI in the farmer's hands" | `README.md:5,29,32`; `apps/web/src/lib/i18n.ts:15,90,218`; also review `docs/play/listing-copy.md` | Static | WP-0.6 (README), WP-1.2 (listing, legal, in-app copy via D-23) |

### 6.2 Security and privacy (SEC)

| ID | Sev | Finding | Evidence | Check | Fix in |
|---|---|---|---|---|---|
| MP-SEC-01 | P2 | Repository WP-08b is marked DONE but is inert in production. Web (`agrobridge-web.vercel.app`) and API (`agro-bridge-api-vantiq-systems.vercel.app`) are different sites (`vercel.app` is a public suffix). The SPA reads `ab_csrf` from `document.cookie`, which can never contain a cookie set by the API host. So cookie-transport refresh can never pass the double-submit check, and every production refresh uses the body token. That token is mirrored in `sessionStorage`, returned in every refresh response, and broadcast to other tabs. The same file's comments assert browser behaviour that is not true (Chrome still stores unpartitioned third-party cookies; Appendix C) | `apps/web/src/lib/api.ts:340-347,358-365`; `apps/web/src/lib/sessionManager.ts:53-54,268`; `apps/api/src/modules/auth/routes.ts:450`; `apps/api/src/lib/sessionCookies.ts:19-28,60-67`; `apps/web/.env.production:1` | Plausible (high confidence) | WP-1.3 |
| MP-SEC-02 | P2 | Rate limits fail open in production. With no `REDIS_URL`, every serverless instance keeps its own windows, so the effective quota is instances × limit. That includes OTP send (5 per hour per key per instance), which becomes SMS-pumping exposure the day real SMS is enabled | `apps/api/src/app.ts:22-39`; `apps/api/src/modules/auth/routes.ts:97-117`; `docs/STATUS.md:44` | Static | WP-1.6 |
| MP-SEC-03 | P2 | TOTP secrets are stored in plaintext (`User.totpSecret`). Any database or backup exposure bypasses admin MFA | `apps/api/prisma/schema.prisma:25`; `apps/api/src/modules/auth/routes.ts:806` | Static | WP-1.5 |
| MP-SEC-04 | P3 | A TOTP code can be replayed within the ±1-step window (about 90 s); no last-used step is stored (RFC 6238 §5.2) | `apps/api/src/lib/otp.ts:110-117` | Static | WP-1.5 |
| MP-SEC-05 | P3 | Passwords are capped at 72 **characters** while bcrypt truncates at 72 **bytes**. A Bengali character is 3 bytes in UTF-8, so only the first 24 Bengali characters count. The login schema has no maximum at all | `apps/api/src/modules/auth/routes.ts:208,218,718` | Static | WP-1.5 (interim), WP-2.7 |
| MP-SEC-06 | P3 | A hard 15-minute lock after 10 failures, keyed only by phone, lets anyone lock any farmer out repeatedly | `apps/api/src/modules/auth/accountThrottle.ts:20-21` | Static | WP-1.5 |
| MP-SEC-07 | P2 (developer machines) | The Vite dev and preview servers bind `0.0.0.0` with `cors: true`, while Vite 6.4.5 carries a critical advisory for network-exposed dev servers (GHSA-p4f5-76q4-ffq7). `cors: true` also re-opens the cross-origin read path Vite closed by default in January 2025 (GHSA-vg6x-rcgg-rjx6) | `apps/web/vite.config.ts:79,82,93,96` | Static + Exec (audit) | WP-1.1 |
| MP-SEC-08 | P2 | The required CI step `npm audit --omit=dev --audit-level=moderate` fails today (`semver` 7.8.5 via `jsonwebtoken`). The full tree has 24 advisories | §2 | Exec | WP-1.1 |
| MP-SEC-09 | P3 | One root secret feeds unrelated purposes: the OTP pepper and the login-throttle salt are HKDF-derived from `JWT_ACCESS_SECRET`, so rotating the JWT key after a leak silently invalidates OTPs and throttle state | `apps/api/src/lib/otp.ts:22`; `apps/api/src/modules/auth/accountThrottle.ts:26` | Static | WP-2.7 |
| MP-SEC-10 | P3 | Security-sensitive parsing and protocol code is hand-rolled: TOTP and base32, the multipart parser (complexity 18), and JPEG, PNG and WebP metadata strippers (complexity 20–22) that read attacker-supplied bytes | `apps/api/src/lib/otp.ts`; `apps/api/src/modules/disease/routes.ts:371`; `apps/api/src/shared/utils/jpeg.ts:34`, `apps/api/src/shared/utils/png.ts:45`, `apps/api/src/shared/utils/webp.ts` | Static + Exec (lint warnings) | WP-2.7, WP-3.5 |
| MP-SEC-11 | P4 | The OTP hash is compared with `!==` rather than in constant time | `apps/api/src/lib/otp.ts:49` | Static | WP-1.5 |
| MP-SEC-12 | P4 | `/ready` is unauthenticated, sits outside both the admission guard and the global limiter (mounted on `/api/` only), and pings the database on every call | `apps/api/src/app.ts:136-137,184-224` | Static | WP-1.6 |
| MP-SEC-13 | P4 | The production CORS allow-list includes the generic Capacitor origin `https://localhost` with credentials | `apps/api/src/config/env.ts:443-466`; `apps/web/capacitor.config.ts` (no `server.hostname`) | Static | WP-1.3 |
| MP-SEC-14 | P3 | No external penetration test has ever run (the archived certification lists it as "not commissioned") | `docs/archive/2026-08-09/ENTERPRISE_CERTIFICATION_REPORT_v1.2.0.md:102` | Static | WP-5.4 |
| MP-SEC-15 | P4 | The CSP allows `style-src 'unsafe-inline'`, yet `apps/web/index.html` and `apps/web/src` contain no `<style>` element or `style=` attribute string (React and motion set styles through the CSSOM, which CSP does not restrict), so the allowance may be unnecessary | `vercel.json:13`; `apps/web/vercel.json:13`; `grep -n "<style\|style=" apps/web/index.html` → no matches | Static | WP-5.4 |
| MP-SEC-16 | P3 | IP-keyed limiters use the full IPv6 address, so a client can rotate addresses inside its /64 to bypass per-IP limits. express-rate-limit v8 provides `ipKeyGenerator` (default /56) and warns about exactly this pattern | `apps/api/src/middleware/rateLimitKeys.ts:51,63,82,92`; installed `express-rate-limit` 7.5.1 | Static + Registry | WP-1.6 |

### 6.3 Data and database (DATA)

| ID | Sev | Finding | Evidence | Check | Fix in |
|---|---|---|---|---|---|
| MP-DATA-01 | P2 | Dual-dialect persistence: SQLite for development and tests, PostgreSQL in production; three schema files, two migration chains, a parity test and a drift job; no native enums or CHECK constraints (roles and statuses are free strings). The owner decision DR-01 is still open | `apps/api/prisma/` tree; `docs/decisions/DR-01-postgres-only.md`; `AGENTS.md` §6 | Static | WP-2.2, WP-3.6 |
| MP-DATA-02 | P3 | `prisma/schema.postgresql.prisma` is a third copy used only by a CI `validate`, the backup rehearsal's `db push` and the parity test; its header tells readers it is a SQLite connector | `apps/api/prisma/schema.postgresql.prisma:10-11`; `.github/workflows/ci.yml:110`; `apps/api/scripts/backup-restore-rehearsal.mjs:102` | Static | WP-2.2 |
| MP-DATA-03 | P3 | Upload bytes live inside PostgreSQL (`StoredObject.data Bytes`, `STORAGE_PROVIDER=db` in production): database bloat, larger PITR and backups, and serving through a function capped at 4.5 MB per response | `apps/api/prisma/postgres/schema.prisma` (`model StoredObject`); `docs/STATUS.md` (Storage row); Vercel limits (Appendix C) | Static + Doc | WP-3.5 |
| MP-DATA-04 | P2 | Money is single-entry: a mutable `Wallet.balancePaisa` plus appended `WalletTransaction` rows with no balancing constraint. ADR-0024's double-entry ledger is "proposed — nothing here is implemented". It must land before live payments | `docs/adr/0024-double-entry-ledger.md:3-14` | Static | WP-3.3 |
| MP-DATA-05 | P3 | The "restore drill" is an application-level JSON copy script, not the production mechanism (Neon point-in-time restore or `pg_dump`/`pg_restore`). No production restore has been rehearsed | `apps/api/scripts/backup-restore-rehearsal.mjs:1-30` | Static | WP-5.2 |
| MP-DATA-06 | P4 | Local compose runs PostgreSQL 16 while CI and production run 17 | `docker-compose.yml:17`; `docker-compose.prod.yml:39` | Static | WP-2.2 |
| MP-DATA-07 | P3 | Prisma 6's Rust engine forces `binaryTargets`, a post-build patch of the Vercel output, a generator-selecting postinstall, and a deprecation warning on every command (`package.json#prisma`) | `apps/api/prisma/postgres/schema.prisma:4`; `apps/api/scripts/patch-vercel-output.mjs`; `scripts/generate-prisma.mjs`; §2 gate logs (`api-tests`, `drift-check`) | Static + Exec | WP-2.3 |
| MP-DATA-08 | P3 | Side effects (SMS, notifications, post-payment effects) run inline in requests; ADR-0025's outbox is "proposed" only | `docs/adr/0025-outbox-and-scheduled-workers.md:3-14` | Static | WP-3.4 |

### 6.4 Payments (PAY)

| ID | Sev | Finding | Evidence | Check | Fix in |
|---|---|---|---|---|---|
| MP-PAY-01 | P3 | Payment domain logic lives in a 1,094-line route file and the webhook imports business functions from it; handler complexity reaches 28 (route) and 26 (webhook) | `apps/api/src/modules/payments/webhook.ts:16`; ESLint `complexity` at `apps/api/src/modules/payments/routes.ts:249`, `apps/api/src/modules/payments/webhook.ts:73` | Static + Exec | WP-3.1 |

Live-payment readiness (ledger, external penetration test, real sandbox IPN capture, reconciliation) is tracked by MP-DATA-04, MP-SEC-14 and WP-4.5.

### 6.5 AI advisory (AI)

| ID | Sev | Finding | Evidence | Check | Fix in |
|---|---|---|---|---|---|
| MP-AI-01 | P3 | The knowledge base is TypeScript source (617 lines): content changes need a code deploy, there is no stored review workflow, and retrieval is keyword-only with no multilingual semantic search | `apps/api/src/providers/ai/knowledge.ts` | Static | WP-4.3 |
| MP-AI-02 | P4 | The hosted-model default is hard-coded to a 2024-era model id (`gpt-4o-mini`) | `apps/api/src/config/env.ts:157` | Static | WP-4.3 |
| MP-AI-03 | P3 | No answer-faithfulness evaluation exists for the hosted-LLM path, and no Bangla evaluation set covers more than the 7 entries | `apps/api/tests/ai-eval*.test.ts`; `apps/api/tests/fixtures/ai-eval/questions.json` | Static | WP-4.3 |

### 6.6 Architecture and code quality (ARCH)

| ID | Sev | Finding | Evidence | Check | Fix in |
|---|---|---|---|---|---|
| MP-ARCH-01 | P3 (repo ARC-01: High) | God route modules mix HTTP, domain rules and persistence: auth 1,020 lines, payments 1,094, marketplace 611, farms 550. ESLint warnings: complexity 39 (`apps/api/src/modules/disease/routes.ts:66`), 28 (`apps/api/src/modules/payments/routes.ts:249`), 26 (`apps/api/src/modules/payments/webhook.ts:73`), 23 (`apps/api/src/modules/auth/routes.ts:308`); 15 functions over 60 lines; 4 files over 400 lines | §2 API lint warnings | Exec | WP-3.1 |
| MP-ARCH-02 | P4 | A half-finished layering left six two-line re-export shims in `src/lib/`: 57 imports in `src/` and `tests/` go through shims and 14 through canonical paths. Two shim comments cite wrong paths. `lib/membership.ts` re-exports `modules/membership/service.js`, letting marketplace and payments import another module's internals while the boundary test stays green | `apps/api/src/lib/{logger,membership,metrics,money,prisma,rateLimitRedis}.ts`; `apps/api/src/lib/logger.ts:1`, `apps/api/src/lib/prisma.ts:1`; `apps/api/src/modules/marketplace/routes.ts:10`; `apps/api/src/modules/payments/routes.ts:14` | Static | WP-3.2 |
| MP-ARCH-03 | P3 | Instance-local state on serverless — rate-limit windows, the weather single-flight cache, the bcrypt worker pool, the prom-client registry, the schema-state cache — behaves differently per instance and is invisible across the fleet | `apps/api/src/app.ts:22-39`; `apps/api/src/modules/weather/cache.ts`; `apps/api/src/modules/auth/bcryptPool.ts`; `apps/api/src/infrastructure/metrics.ts` | Static | WP-1.6, WP-2.3, WP-2.7, WP-5.1 |
| MP-ARCH-04 | P3 | Express 4 is in maintenance. Ninety-four `next(e)` blocks exist only because it cannot forward rejected promises; helmet and express-rate-limit are bound through a namespace-default interop hack; `validate()` assigns `req.query`, which throws under Express 5's getter | `apps/api/src/app.ts:3-8`; `apps/api/src/middleware/validate.ts` (assigns `req[part]`); `grep -rc "next(e)" apps/api/src` | Static | WP-2.6 |
| MP-ARCH-05 | P4 | No formatter is configured (for example `export function createApp() {  const app = express();`) | `apps/api/src/app.ts:74`; no Prettier or Biome config in the repository | Static | WP-2.5 |
| MP-ARCH-06 | P3 | `noUncheckedIndexedAccess` is off, and `AGENTS.md` forbids enabling it | `apps/api/tsconfig.json`; `apps/web/tsconfig.json`; `AGENTS.md:60` | Static | WP-2.4 |
| MP-ARCH-07 | P4 | Hand-rolled infrastructure where maintained libraries exist: circuit breaker (`providers/resilience.ts`, 270 lines), data layer (`useResource` + `offlineQueue`, ADR-0002), i18n (861-line module). Acceptable today; reassess only when a work package needs a change there | files cited | Static | D-20 |
| MP-ARCH-08 | P4 | The web router repeats the same `Shell → ErrorBoundary → Suspense → PageTransition` chain on 12 routes instead of one layout route | `apps/web/src/App.tsx:400-411` | Static | WP-2.8 |

### 6.7 Web and user experience (WEB)

| ID | Sev | Finding | Evidence | Check | Fix in |
|---|---|---|---|---|---|
| MP-WEB-01 | P2 | The UI freeze has no pixel-level gate. The screenshot suite was disabled by renaming it to an ignored `.bak` file "in a commit that never mentioned it", and was replaced with structural checks, so any upgrade can change visuals unnoticed | `apps/web/e2e/visual-contract.spec.ts:6-24` | Static | WP-0.3 |
| MP-WEB-02 | P3 | Major versions behind current stable: React 18, react-router-dom 7, Vite 6, framer-motion 13 (§5) | lockfile; Registry | Registry | WP-2.8 |
| MP-WEB-03 | P2 | No explicit `build.target` or browserslist. Vite 7 and 8 and Tailwind 4 raise the minimum browser, so upgrades can silently drop older Android WebViews | `apps/web/vite.config.ts` (no `build.target`); Appendix C | Static + Doc | D-15, WP-2.8 |
| MP-WEB-04 | P3 | 44 web unit test files and 22 Playwright specs are never type-checked: the only tsconfig excludes `src/**/*.test.*` and `e2e`, and Vitest does not type-check | `apps/web/tsconfig.json:17` | Exec (`tsc --listFilesOnly` lists 0 test files) | WP-0.4 |
| MP-WEB-05 | P4 | `vite-plugin-pwa` is imported and installed but deliberately unused, and it drags the vulnerable `workbox-build` → `glob` subtree into the audit | `apps/web/vite.config.ts:3`; `apps/web/package.json` | Static + Exec | WP-1.1 |
| MP-WEB-06 | P4 | The service-worker kill switch calls `self.registration.getRegistrations()`, which does not exist on `ServiceWorkerRegistration`; the `catch` hides the TypeError | `apps/web/public/sw.js:19` | Static | WP-1.1 |
| MP-WEB-07 | P3 | The API accepts 8 MB uploads but Vercel rejects request bodies over 4.5 MB with `413 FUNCTION_PAYLOAD_TOO_LARGE`. When client compression fails (for example on HEIC), the original file is sent | `apps/api/src/modules/disease/routes.ts:28`; `apps/web/src/features/advisor/Advisor.tsx:47`; Appendix C | Static + Doc | WP-1.7 |
| MP-WEB-08 | P3 | Entry bundle 417 kB raw / 133 kB gzip plus 64 kB CSS. The build reports that `offlineQueue.ts` is both statically and dynamically imported, so the lazy import does nothing | §2 build output | Exec | WP-6.1 |
| MP-WEB-09 | P2 | No crash reporting on web, API or Android (`ErrorBoundary` only logs to the console) | `AGENTS.md` §8, §14 | Static | WP-1.8 |
| MP-WEB-10 | P4 | The user profile object (`ab_session`) persists in `localStorage` | `apps/web/src/lib/sessionManager.ts:311` | Static | WP-1.3 |

### 6.8 Android (MOB)

| ID | Sev | Finding | Evidence | Check | Fix in |
|---|---|---|---|---|---|
| MP-MOB-01 | P3 | Release builds ship without R8 shrinking or obfuscation (repository QW-07, blocked on owner device verification) | `apps/web/android/app/build.gradle:77` | Static | WP-2.9 |
| MP-MOB-02 | P3 | The app keeps refresh tokens in WebView JavaScript storage; the Keystore-backed migration (repository WP-08a) is not done, and Android WebView blocks third-party cookies by default, so the cookie transport cannot serve the app | `docs/remediation/PROGRESS.md` (WP-08 row) | Static | WP-1.3 |
| MP-MOB-03 | P4 | Dependabot covers npm, GitHub Actions and Docker but not Gradle, so AndroidX and the Android Gradle Plugin are never proposed for update | `.github/dependabot.yml` | Static | WP-5.5 |
| MP-MOB-04 | P4 | Capacitor 8.5.2 → 8.7.1 is a patch-level step (it moves `tar` to ^8.0.2); Capacitor 9.2.0 needs Node ≥24 and is inside the 30-day window | Registry | Registry | WP-1.1, WP-2.9 |

### 6.9 Testing and QA (TEST)

| ID | Sev | Finding | Evidence | Check | Fix in |
|---|---|---|---|---|---|
| MP-TEST-01 | P3 | No test-inventory ratchet: a test file can disappear without failing CI, which has already happened once (MP-WEB-01) | CI workflows | Static | WP-0.4 |
| MP-TEST-02 | P3 | Backend tests default to SQLite locally while production is PostgreSQL (CI also runs a PostgreSQL job) | `apps/api/tests/global-setup.ts:229-233`; `.github/workflows/ci.yml:195-263` | Static | WP-2.2 |
| MP-TEST-03 | P4 | Expected-error tests print full stack traces (`ErrorBoundary.test.tsx`), which hides real warnings in the log | §2 web unit log | Exec | WP-0.4 |
| MP-TEST-04 | P3 | No test runs the production topology: end-to-end tests are same-origin through the Vite proxy, which is why MP-SEC-01 passed every suite | `apps/web/vite.config.ts:88-90`; `apps/web/playwright.config.ts` | Static | WP-1.3, WP-1.4 |

### 6.10 Dependencies and toolchain (DEP)

| ID | Sev | Finding | Evidence | Check | Fix in |
|---|---|---|---|---|---|
| MP-DEP-01 | P2 | End-of-life toolchain: ESLint 8.57.1 on the web (end of life 2024-10-05) and ESLint 9.39.5 on the API (end of life 2026-08-06); Node 22 reaches end of life on 2027-04-30 | `apps/web/package.json:42`; `apps/web/.eslintrc.json`; Appendix C | Registry + Doc | WP-2.1, WP-2.5 |
| MP-DEP-02 | P2 | Runtime drift. `engines.node` is `>=22`; Vercel documents that a range allowing 26 builds on Node 26 from the next deployment after 2026-10-29. CI, Docker and `AGENTS.md` assume Node 22, so production very likely runs an untested major. `/health` does not report the runtime | `package.json` (`engines`); `.nvmrc`; Appendix C (Vercel changelog) | Static + Doc (confirm in the build log) | WP-0.2, WP-2.1 |
| MP-DEP-03 | P3 | Majors behind current stable across the stack (§5) | Registry | Registry | Phase 2 |
| MP-DEP-04 | P3 | Upgrade trap: Prisma's `latest` dist-tag is `8.0.0-rc.43`, so `npm i prisma@latest` installs a release candidate | `npm view prisma dist-tags` | Registry | §3.3, WP-2.3 |
| MP-DEP-05 | P4 | TypeScript 7 is out, but `typescript-eslint` 8.76 supports `<6.1.0`; target 6.0.3 | Registry | Registry | WP-2.4 |
| MP-DEP-06 | P4 | Two licence gates with different policies. The CI gate matches whole licence strings against a list hard-coded in the script, plus per-package overrides in `scripts/licence-allowlist.json`; the local `npm run qa:licenses` parses SPDX expressions against `license-allowlist.json`. Only the CI gate accepts `Artistic-2.0` and `(MIT OR GPL-3.0-or-later)`; only the local list accepts `MPL-2.0`, `OFL-1.1` and `UNLICENSED` | `scripts/licence-gate.mjs:13-19`; `scripts/qa/check-licenses.mjs:26`; `AGENTS.md` §9 | Static | WP-5.5 |
| MP-DEP-07 | P4 | Root `npm test` runs only the API suite; root `dev` uses a shell `&` that orphans processes; the API has no `lint` script | `package.json:17,19`; `apps/api/package.json` | Static | WP-2.5 |

### 6.11 CI/CD and release (CICD)

| ID | Sev | Finding | Evidence | Check | Fix in |
|---|---|---|---|---|---|
| MP-CICD-01 | P2 | Previews are not isolated: API previews are skipped for every branch except `main`, and the web bundle and its CSP pin the production API, so every PR preview reads and writes production data | `apps/api/vercel.json:23`; `apps/web/.env.production:1`; `vercel.json:13` (`connect-src`); `scripts/vercel-build-web.mjs` (no per-environment override) | Static | WP-1.4 |
| MP-CICD-02 | P2 | The staging workflow has never run (it needs SSH secrets that do not exist); there is no pre-production environment | `AGENTS.md` §14; `.github/workflows/deploy-staging.yml` | Static | WP-1.4 |
| MP-CICD-03 | P2 | No rollback runbook and no rollback rehearsal | `AGENTS.md` §14 | Static | WP-5.2 |
| MP-CICD-04 | P3 | Five CI jobs are not required checks (migration drift, quality gates, compose smoke, IaC scan, ZAP), and required approvals are 0 | `docs/STATUS.md:112`; `AGENTS.md` §9 | Static | WP-5.5 |
| MP-CICD-05 | P4 | `ci.yml` is 1,058 lines and repeats the checkout, setup-node and npm-pin block in roughly ten jobs | `.github/workflows/ci.yml` | Static | WP-5.5 |
| MP-CICD-06 | P4 | Two Vercel configs (`vercel.json`, `apps/web/vercel.json`) duplicate the header set, and a gate exists only to keep them equal | both files | Static | WP-1.4 |

### 6.12 Operations and observability (OPS)

| ID | Sev | Finding | Evidence | Check | Fix in |
|---|---|---|---|---|---|
| MP-OPS-01 | P2 | No alert sink and no paging; the uptime probe has "no paging sink yet" | `AGENTS.md` §14; `docs/STATUS.md` (OD-06) | Static | WP-1.8, WP-5.1 |
| MP-OPS-02 | P3 | `/metrics` (prom-client) on serverless yields per-instance counters that reset on recycle, and nothing scrapes production (`monitoring/` targets the Docker stack), so the metrics exist only on paper. `prom-client` 15.1.3 is also deprecated upstream (`npm ci` warns that it was replaced by `@prometheus-io/client`) | `apps/api/src/infrastructure/metrics.ts`; `monitoring/prometheus.yml`; §2 install log | Static + Exec | WP-5.1 |
| MP-OPS-03 | P3 | The API runs in `iad1` (US East, Vercel's default) for users in Bangladesh; the region is not pinned in the repository and the Bangladesh-side latency measurement (DR-11) is pending | `docs/STATUS.md:48`; `docs/decisions/DR-11-region.md` | Static + Doc | WP-3.7 |
| MP-OPS-04 | P3 | Two deployment topologies are maintained — Vercel in production, and Docker, compose, nginx, Prometheus and Grafana plus an SSH staging workflow that never ran — so they drift and cost upkeep | `docker/`, `monitoring/`, `.github/workflows/deploy-staging.yml` | Static | WP-5.6 |
| MP-OPS-05 | P4 | `/health` reports neither the Node runtime nor the region, so runtime drift (MP-DEP-02) is invisible | `apps/api/src/app.ts:147-155` | Static | WP-2.1 |
| MP-OPS-06 | P2 | The production database is a Neon **free-tier** resource. Verify its storage, compute, history-retention and scale-to-zero limits before real users; the web already pings `/health` at boot to mask cold starts. Also confirm the Vercel plan: Hobby is limited to non-commercial personal use | `docs/runbooks/live-deployment.md:9`; `apps/web/src/lib/api.ts` (`wakeBackend`); Appendix C | Static + Doc | WP-0.2, D-25 |

### 6.13 Compliance and governance (GOV)

| ID | Sev | Finding | Evidence | Check | Fix in |
|---|---|---|---|---|---|
| MP-GOV-01 | P2 | Bangladesh's Personal Data Protection Ordinance 2025 (approved 9 October 2025, gazetted) is not referenced anywhere in `docs/`, `PRIVACY_POLICY.md` or the in-app legal text. The app processes phone numbers, farm locations, payments and photos, and hosts them in the United States | `grep -rniE "PDPO\|Personal Data Protection\|ordinance"` → no matches; `PRIVACY_POLICY.md:155-161` | Exec + Doc | WP-5.3 |
| MP-GOV-02 | P3 | Solo maintainer with zero required approvals, so nobody reviews the money and auth paths (repository OD-11) | `.github/CODEOWNERS` header; `docs/STATUS.md:112` | Static | WP-5.5 |
| MP-GOV-03 | P3 | `AGENTS.md` depends on files outside the repository (`~/.zcode/AGENTS.md`, `~/.zcode/skills/api-contract-change`), so a fresh agent starts with missing rules | `AGENTS.md:3,126` | Static | WP-0.5 |
| MP-GOV-04 | P4 | Legal policies have had no counsel review, and the app has no owned domain (repository OD-09) | `docs/STATUS.md` decision register | Static | D-09 |

### 6.14 Documentation and AI slop (DOC)

| ID | Sev | Finding | Evidence | Check | Fix in |
|---|---|---|---|---|---|
| MP-DOC-01 | P3 | Self-certification with invented scores ("ENTERPRISE-GRADE PRODUCTION CERTIFIED … Quality score 9.1/10"; "9.3/10"), later contradicted by real defects: a Docker image that shipped 23 database files containing password and refresh-token hashes, an OTP bypass reachable by omitting `NODE_ENV`, and an SSLCommerz signature recipe "invented in-house" | `docs/archive/2026-08-09/ENTERPRISE_CERTIFICATION_REPORT_v1.2.0.md:16-18`; `docs/archive/2026-08-09/FINAL_ENTERPRISE_VALIDATION_REPORT.md:55-58`; `docker/api.Dockerfile:40-42`; `apps/api/src/config/env.ts:9-24`; `docs/adr/0023-sslcommerz-ipn-signature-and-order-validation.md:10` | Static | WP-0.6 |
| MP-DOC-02 | P3 | Documentation sprawl: 152 Markdown files under `docs/` (about 24,000 lines including `qa-evidence/`) against about 26,700 lines of application source; 35 archived reports (8,073 lines); a Python script that computes an audit score (`docs/qa/score-current.py`) and a score-deductions page (45.70/100) | `find docs -name '*.md' \| wc -l` | Exec | WP-0.6 |
| MP-DOC-03 | P3 | Comment slop. API source carries 3,888 comment lines against 8,393 code lines (0.46); web 0.31. There are 292 audit-ID tokens (`F-nn`, `AUD-…`, `WP-nn`, `PAY-nn`, `OD-nn`, `SEC-nn`, `OPS-nn`, `DR-nn`) in non-test source, drawn from several audit rounds: some resolve to `docs/audit/` or `docs/remediation/`, others only to the `.audit/**` working tree that `docs/STATUS.md` says is not in the repository. Rationale is duplicated (`apps/api/src/app.ts:157-183` versus `200-208`), and benchmark tables sit in config comments (`apps/api/src/config/env.ts:94-106`) | measurement script (§2) | Exec | WP-0.6 |
| MP-DOC-04 | P4 | Stale or wrong facts: `AGENTS.md:190` says 1.4.1/14001 (actual 1.4.3/14003); `AGENTS.md:57` claims kebab-case library files (they are camelCase, e.g. `offlineQueue.ts`, `sessionManager.ts`); `docs/STATUS.md:34` has a stray commit-message line inside a table; `docs/STATUS.md:85` says sandbox OTP codes "are logged", while `apps/api/src/providers/notification/sms.ts:69-82` deliberately never logs the code; STATUS still reports 1.4.2; `CHANGELOG.md` places `[1.4.3]` (line 20) above `[Unreleased]` (line 87); the repository's own register (AIG-01, AIG-03) says the knowledge base has 8 entries — the module holds 7 | cited lines; `docs/remediation/finding-register.md` | Static + Exec | WP-0.5, WP-0.6 |
| MP-DOC-05 | P4 | Duplicate documents that disagree: `CODE_OF_CONDUCT.md` (28 lines) versus `docs/CODE_OF_CONDUCT.md` (141 lines); `docs/design-tokens.md` (74) versus `apps/web/docs/design-tokens.md` (55) | `diff -q` | Exec | WP-0.6 |
| MP-DOC-06 | P4 | Code comments state platform behaviour that is false (CHIPS, cross-site `document.cookie`) and would mislead the next agent | `apps/api/src/lib/sessionCookies.ts:19-28,60-67` | Static + Doc | WP-1.3 |

**Count:** 90 findings — 1 P0 candidate, 3 P1, 20 P2, 40 P3, 26 P4.

---

## 7. AI-slop inventory

"AI slop" here means output that looks like engineering but carries no verified engineering value, or that misleads the next reader. Each item has a mechanical removal in WP-0.6 or the cited work package.

1. **Self-awarded certifications and scores** — MP-DOC-01, MP-DOC-02. Replaced by gate counts and CI artifacts (§0.2).
2. **Audit theatre in code** — 292 finding IDs and "used to…" narratives in comments (MP-DOC-03). A comment explains *why the code is the way it is now*; history lives in git and ADRs.
3. **Restated rationale** — the same `/ready` argument written twice in one file (`apps/api/src/app.ts:157-183`, `200-208`).
4. **Unreproducible numbers in comments** — "Measured on the audited box…" tables (`apps/api/src/config/env.ts:94-106`, `apps/api/src/middleware/auth.ts:47-51`) with no script or artifact behind them.
5. **Confident but wrong platform claims** — cookie behaviour (MP-DOC-06), a service-worker API that does not exist (MP-WEB-06), and the comment in `scripts/generate-prisma.mjs` claiming the root `prisma` binary is "an unrelated CLI shim" (on this install `node_modules/.bin/prisma` links to the Prisma 6.19.3 CLI).
6. **Copy-paste headers** — a PostgreSQL schema announcing itself as SQLite (MP-DATA-02); shim comments with wrong paths (MP-ARCH-02).
7. **Silently disabled tests** — the pixel suite renamed to `.bak` (MP-WEB-01).
8. **Dead weight kept "for later"** — an unused `VitePWA` import and dependency (MP-WEB-05); a never-run staging pipeline (MP-CICD-02); a third schema file (MP-DATA-02).
9. **Marketing drift** — "AI-powered", "curated knowledge base", "disease detection" (MP-PRD-07).
10. **Duplicated documents that disagree** — MP-DOC-05; two Vercel configs (MP-CICD-06); two licence allow-lists (MP-DEP-06).
11. **Stale facts in the agent's own instructions** — MP-DOC-04, MP-GOV-03. These are the most damaging kind, because the next agent obeys them.
12. **Formatting drift** — no formatter (MP-ARCH-05).

---

## 8. Roadmap — phases and work packages

### 8.1 Phase map

| Phase | Purpose | Work packages | Exit gate |
|---|---|---|---|
| 0 | Safety nets and ground truth; no product behaviour change | WP-0.1 – WP-0.6 | Baseline reproduced with every BLOCKED gate executed; pixel freeze gate required; test inventory ratchet live; `AGENTS.md` self-contained; slop removed with byte-identical build output |
| 1 | Stop the bleeding: small, high-value fixes | WP-1.1 – WP-1.8 | Every P0/P1 closed or owner-blocked with a safety guard in place; audit gates green; previews isolated; sessions correct in the production topology; alerts reach a human |
| 2 | Platform modernization, one major per PR | WP-2.1 – WP-2.9 | §5 "Target" column installed (closes MP-DEP-03); all gates green on Node 26; PostgreSQL-only; Prisma 7; Express 5; ESLint 10 |
| 3 | Architecture and money integrity | WP-3.1 – WP-3.8 | Service layer; module boundaries enforced; double-entry ledger with invariants; outbox; object storage; region decided |
| 4 | Product reality (owner-dependent activations) | WP-4.1 – WP-4.5 | Real weather, real SMS, sourced knowledge base, reviewer queue; live payments only after its gate |
| 5 | Operations, compliance, governance | WP-5.1 – WP-5.6 | SLOs with alerts; rollback and restore rehearsed with timings; PDPO review; external penetration test; required checks; one deployment path |
| 6 | Performance and quality within the freeze | WP-6.1 – WP-6.3 | Budgets met on the approved browser floor; WCAG 2.2 AA checks green |
| 7 | Final verification and release decision | WP-7.1 | §11 |

Ordering inside a phase follows the listed numbering unless a work package says otherwise. Phases 4 and 5 can interleave with phase 3 when owner inputs arrive; a phase-4 activation never precedes its prerequisites.

### 8.2 Phase 0 — Safety nets and ground truth

#### WP-0.1 Reproduce the baseline

**Closes:** confirms §2; reclassifies every `Plausible` finding. **Depends on:** network access to `registry.npmjs.org` and `binaries.prisma.sh`, Docker.

**Files:** create `scripts/qa/run-gates.mjs` (runs a named gate list, writes `qa-evidence/receipts/<date>-<label>/<gate>.log` and `summary.json` with command, exit code and duration); create `qa-evidence/test-inventory.json`.

- [ ] Use the current pins exactly (Node 22, npm 11.17.0) so the baseline describes today's code.
- [ ] `npm ci`; confirm `prisma generate` succeeds.
- [ ] Run every gate in Appendix A, including the API suite on SQLite and on PostgreSQL 17 (`docker compose up -d db`; `DATABASE_URL=postgresql://… node apps/api/scripts/provision-postgres.mjs`, because `vitest.config.pg.ts` expects a provisioned database; then `npm run test:pg -w apps/api`), the web unit suite and Playwright.
- [ ] Record per-file and total test counts (`vitest run --reporter=json`, `playwright test --list`) into `qa-evidence/test-inventory.json` — WP-0.4's ratchet reads it.
- [ ] For each `Plausible` finding, add the reproduction or failing test, or mark it `NOT REPRODUCED` with the attempt attached.

**Verify:** `node scripts/qa/run-gates.mjs --label baseline` → `summary.json` lists every Appendix A gate with an exit code and no gate reads `blocked`.
**Done when:** the receipt is committed, and §6 statuses are updated in `docs/remediation/finding-register.md`.

#### WP-0.2 Production truth probes (read-only; the owner runs anything that needs a secret)

**Closes:** decides MP-PRD-05, MP-PRD-06, MP-DEP-02, MP-OPS-06. **Depends on:** owner.

- [ ] Hand the owner this read-only query for production: `SELECT phone, role, status FROM "User" WHERE phone IN ('01700000000','01700000001','01700000002','01700000003','01700000004');` Expected: 0 rows. Any row is a **P0**: the owner suspends the accounts at once (`status` not `ACTIVE` revokes access on the next request, per `requireAuth`), rotates every admin password, and the agent opens an incident record from `docs/postmortem-template.md`.
- [ ] Owner runs `curl -sH "Authorization: Bearer $METRICS_TOKEN" https://agro-bridge-api-vantiq-systems.vercel.app/ready` and lists the **names** (never values) of the production environment variables. Record `payments.sandbox`, `limiterStore`, `storage`, and whether `ALLOW_PLACEHOLDER_PROVIDERS`, `ALLOW_SANDBOX_PAYMENTS_IN_PRODUCTION`, `STEP_UP_ENFORCEMENT`, `REDIS_URL`, `METRICS_TOKEN` and `CRON_SECRET` exist.
- [ ] If sandbox payments are enabled, the owner counts `PAID` orders and `SUCCEEDED` payments (read-only query supplied by the agent). Record the counts; segregating them before live money is part of WP-4.5.
- [ ] Owner exports the "Node.js version" line from the latest production build log of both Vercel projects (MP-DEP-02).
- [ ] Owner confirms the Vercel plan and the Neon plan with its history-retention window (MP-OPS-06), and that the retired Render service is deleted along with its environment variables.

**Done when:** each probe result is recorded in `qa-evidence/receipts/<date>-prod-probes/README.md`, written from the owner's pasted output with values redacted.

#### WP-0.3 Visual freeze gate (pixel baselines)

**Closes:** MP-WEB-01. **Depends on:** WP-0.1.

**Files:** create `apps/web/playwright.visual.config.ts`, `apps/web/e2e/visual-freeze.spec.ts`, `apps/web/e2e/__screenshots__/**`; modify `.github/workflows/ci.yml` (new job `web-visual-freeze`), `docs/UI_UX_CONTRACT.md` (baseline-update rule).

**Decisions (fixed):**
- Runs only inside the official Playwright image whose tag equals the installed `@playwright/test` version, pinned by digest, locally (`docker run`) and in CI, so rendering is deterministic.
- Deterministic inputs: `page.clock.setFixedTime(new Date("2026-06-15T06:00:00+06:00"))`, which matches `MOCK_REFERENCE_NOW`; the seeded demo data; `WEATHER_PROVIDER=mock`; `animations: "disabled"`; `caret: "hide"`; self-hosted fonts loaded before capture (`document.fonts.ready`).
- Coverage: the 13 screens in `apps/web/docs/screenshots/`, plus Settings, a legal page and the 404 page; light and dark themes; `bn` and `en`; viewports 390×844 and 1280×800.
- Tolerance: `maxDiffPixels: 0`. Masks only for build identity (version, commit) and the live clock.
- Baselines change only in a PR carrying the `visual-change-approved` label applied by the owner.

- [ ] Write the spec with one test per screen × theme × language × viewport.
- [ ] Generate baselines in the container; run the job twice and confirm zero diffs both times (determinism).
- [ ] Prove sensitivity: change one colour token locally (`apps/web/src/tokens.css`), confirm the job fails, revert.
- [ ] Add the CI job; the owner adds it to the required checks.

**Verify:** `docker run --rm --ipc=host -v "$PWD":/w -w /w/apps/web <playwright-image@digest> npx playwright test -c playwright.visual.config.ts` → all tests pass on two consecutive runs.
**Done when:** `Web — Visual freeze` is green and required.

#### WP-0.4 Test safety nets

**Closes:** MP-WEB-04, MP-TEST-01, MP-TEST-03. **Depends on:** WP-0.1.

**Files:** create `apps/web/tsconfig.test.json` (extends `tsconfig.json`, includes `src/**/*.test.*` and `e2e/**`); modify `apps/web/package.json` (`typecheck` runs both configs); create `scripts/qa/test-inventory.mjs`; modify CI (`quality-gates` job), `apps/web/playwright.config.ts` (`forbidOnly: !!process.env.CI`), `apps/web/src/components/ErrorBoundary.test.tsx` (silence the expected `console.error` with a spy).

- [ ] Type-check the web tests; fix the errors found (test code only).
- [ ] Ratchet: `scripts/qa/test-inventory.mjs --check` fails when a test file listed in `qa-evidence/test-inventory.json` is missing or a suite's test count drops, unless the PR adds `qa-evidence/test-inventory-decrease.md` naming each removed test and the test that replaces it. `--write` refreshes the baseline when counts grow.
- [ ] Add a lint rule against focused and skipped tests in both workspaces (the Vitest ESLint plugin's no-focused and no-disabled rules, with justified `eslint-disable` comments only).

**Tests:** `test-inventory.test.mjs` — deleting a fixture test file → `--check` exits 1; adding one → exits 0.
**Verify:** `npm run typecheck -w apps/web` → 0 errors with tests included; `node scripts/qa/test-inventory.mjs --check` → exit 0.

#### WP-0.5 Agent context hygiene (`AGENTS.md`)

**Closes:** MP-GOV-03, the `AGENTS.md` part of MP-DOC-04. **Depends on:** none — do this first among the doc changes, because every later agent reads `AGENTS.md` first.

- [ ] Replace the `~/.zcode/...` references with the rules they carried, written from §0 of this plan (evidence discipline, approval boundaries, secret handling, migration safety, ratchets).
- [ ] Replace restated values with pointers to their source of truth (`version.json`, `package.json`, `.nvmrc`).
- [ ] Correct the naming claim to the real convention (camelCase module files under `apps/web/src/lib/`).
- [ ] Record the owner decisions this plan supersedes, each with a pointer to §9 (UI freeze, PostgreSQL-only once D-01 is approved, `noUncheckedIndexedAccess` via WP-2.4, the pre-approved dependency list in §5).
- [ ] Move §6 of this plan into `docs/remediation/finding-register.md` as the single register (keep the existing IDs; add the `MP-` rows; Appendix B maps overlaps). Commit this plan as `docs/remediation/master-plan-2026-12-17.md`.

**Verify:** `grep -n "~/.zcode" AGENTS.md` → no output; `node scripts/qa/link-check.mjs` → pass.

#### WP-0.6 De-noise: remove comment and documentation slop, proven behaviour-neutral

**Closes:** MP-DOC-01, MP-DOC-02, MP-DOC-03, MP-DOC-04 (remaining), MP-DOC-05, the docs part of MP-PRD-07. **Depends on:** WP-0.4, WP-0.5, D-22.

**Rules (fixed):**
- A code comment stays when it states a non-obvious *why*, an invariant or a security consideration, in three lines or fewer. History ("used to", "before this fix"), finding IDs, audit narration and measurement tables go. Long rationale moves into an ADR or `docs/architecture.md`, and the code keeps a one-line pointer such as `// See ADR-0023.`
- Work module by module, one PR per API module or web feature, so reviews stay small.

**Behaviour-neutral proof for every PR:**
- API: `npx tsc -p apps/api/tsconfig.build.json --removeComments --sourceMap false --outDir /tmp/emit-before` on `main`, the same with `--outDir /tmp/emit-after` on the branch, then `diff -r /tmp/emit-before /tmp/emit-after` → no output. (Source maps are off because they encode line positions, which comment removal changes.)
- Web: the build embeds the commit and the build time (`buildIdentity()` in `apps/web/vite.config.ts`), so first add an `AGRO_BUILD_TIME` override next to the existing `GIT_COMMIT` one (reproducible builds are worth having anyway). Then, in the same checkout directory, build `main` and the branch with `GIT_COMMIT=proof AGRO_BUILD_TIME=1970-01-01T00:00:00.000Z npm run build -w apps/web`, copy each `dist/assets` aside, and run `diff <(cd /tmp/before && sha256sum *.js) <(cd /tmp/after && sha256sum *.js)` → no output. Minified output carries no comments, so identical hashes prove identical code.

**Documentation:**
- [ ] Tag the commit before deletion `docs-archive-2026-12-17` (owner pushes the tag — §0.4).
- [ ] Delete `docs/archive/**`, `docs/qa/score-current.py`, `docs/qa/score-deductions.md`, and the dated audit and condition reports under `docs/audit/` and `docs/qa/` that a newer report supersedes (keep the most recent full audit). Keep every file a script or gate reads — run `grep -rn "docs/qa/\|docs/audit/" scripts apps .github knip.jsonc` first (today `apps/*/scripts/gen-docs.mjs` writes `docs/qa/test-status.md`, and `scripts/knip-gate.mjs` cites `docs/qa/query-plan-receipt.md`).
- [ ] Merge the two codes of conduct into the root `CODE_OF_CONDUCT.md` and the two design-token documents into `docs/design-tokens.md`; delete the duplicates.
- [ ] Fix `docs/STATUS.md` (remove the stray line 34; point to `version.json` instead of restating versions), reorder `CHANGELOG.md` (`[Unreleased]` first, uniform `## [x.y.z] - YYYY-MM-DD` headings), and rewrite the capability claims in `README.md` to match §6.1.

**Ratchet:** create `scripts/qa/comment-slop-gate.mjs`, which scans comments only (via the TypeScript scanner) in `apps/*/src/**/*.{ts,tsx}` and fails on audit-ID tokens (`\b(F|AUD|WP|QW|PAY|SEC|OPS|OD|DR|OA|ARC|DAT|REL|TST|OBS|CLI|AIG|CMP|PRC|API)-[0-9A-Z]+\b`) outside an allow-list of ADR references (`ADR-\d{4}`). Add it to CI.

**Verify:** both proofs above; `node scripts/qa/comment-slop-gate.mjs` → exit 0; `node scripts/qa/link-check.mjs` and `node scripts/qa/claims-check.mjs` → pass. Report the comment-to-code ratio before and after from the measuring script.

### 8.3 Phase 1 — Stop the bleeding

#### WP-1.1 Supply-chain and dev-server hotfix (patch-level only)

**Closes:** MP-SEC-07, MP-SEC-08, MP-WEB-05, MP-WEB-06, the patch half of MP-MOB-04.

**Files:** `package-lock.json`, `apps/web/package.json`, `apps/web/vite.config.ts`, `apps/web/public/sw.js`, `SECURITY_WAIVERS.md`.

- [ ] Raise `semver` to ≥7.8.6 in the lockfile (`npm update semver`); confirm with `npm ls semver --omit=dev`.
- [ ] Pin `vite` to exactly `6.4.6` and dedupe so `npm ls vite` shows one version.
- [ ] `@capacitor/core`, `@capacitor/android` and `@capacitor/cli` to `8.7.1`; `helmet` to `8.3.1`.
- [ ] Remove `vite-plugin-pwa` (dependency and the import on `apps/web/vite.config.ts:3`).
- [ ] Dev and preview servers: `host: process.env.AGRO_DEV_HOST ?? "localhost"`; delete both `cors: true` lines (Vite's default restricts origins). Document `AGRO_DEV_HOST=0.0.0.0` for device testing on a trusted network.
- [ ] `sw.js`: delete the `self.registration.getRegistrations()` block and keep cache deletion, `self.registration.unregister()` and client reload.
- [ ] Re-run both audits. Each remaining advisory without an upstream fix gets an entry in `SECURITY_WAIVERS.md` with the reason, the dev-only scope, and an expiry within 60 days.

**Tests:** `apps/web/src/sw-killswitch.test.ts` — loads `public/sw.js` into a fake service-worker global; after `activate`, `caches.delete` was called for every key, `registration.unregister` was called once, and no error was thrown.
**Verify:** `npm audit --omit=dev --audit-level=moderate` → exit 0; `npm audit --audit-level=high` → exit 0 or only waived items; web build output unchanged except the vendor chunk (pixel gate green).

#### WP-1.2 Product-truth guards (safety before features)

**Closes:** MP-PRD-01 (guard), MP-PRD-02 (guard), MP-PRD-04 and MP-PRD-07 (claims). **Depends on:** D-12, D-13, D-23 (copy approval). D-13 approved with a key turns the weather half into WP-4.1 directly.

**Decisions (fixed):**
- Production never derives advisories from simulated data. When `env.isProd && WEATHER_PROVIDER === "mock"`, `GET /api/v1/weather/*` returns `simulated: true` and `risks: []`, and the web shows the approved localized "sample data" label in the existing provenance line instead of the raw `source` id.
- Treatment and dosage text from an `UNSOURCED` entry follows `AI_UNSOURCED_TREATMENT_MODE` (`withhold` | `warn`). The default is whatever D-12 decides. `withhold` returns the entry's non-treatment guidance plus the existing expert-verification referral.
- Claims: `README.md`, `docs/play/listing-copy.md` and the data-safety answers describe the advisor as "a pilot knowledge base under agronomist review" and disease photos as "sent for expert review" until WP-4.3 and WP-4.4 ship. Store-listing and legal text changes go to the owner (§0.4). The in-app "AI" strings (`apps/web/src/lib/i18n.ts:15,90,218`) are UI copy: the owner decides under D-23 whether they change before WP-4.3.

**Files:** `apps/api/src/modules/weather/routes.ts`, `apps/api/src/providers/weather/types.ts`, `apps/api/src/providers/ai/offline-engine.ts`, `apps/api/src/config/env.ts`, `apps/web/src/features/home/weatherProvenance.ts`, `apps/web/src/lib/i18n.ts` (approved strings only), `contracts/api-response-shapes.json` plus `apps/web/src/lib/api-types.ts` (regenerate per `AGENTS.md` §7).

**Tests:**
- `apps/api/tests/weather-simulated-production.test.ts` — with production env and the mock provider accepted: the response has `simulated === true` and `risks.length === 0`; with `openweather` stubbed, `simulated === false`.
- `apps/api/tests/ai-unsourced-treatment-mode.test.ts` — the question "ধানে কত ইউরিয়া দেব?" ("how much urea should I give rice?") in `withhold` mode returns no dose figures (no ASCII or Bengali digit followed by a unit such as kg, কেজি, g, গ্রাম, ml or মিলি) and includes the referral note; in `warn` mode the current behaviour holds.
- `apps/web/src/features/home/weatherProvenance.test.ts` — the simulated payload renders the approved label and never the string `mock`.

**Verify:** API and web suites green; pixel gate green except the owner-approved provenance string (labelled PR).

#### WP-1.3 Sessions that are correct in the production topology

**Closes:** MP-SEC-01, MP-SEC-13, MP-MOB-02, MP-WEB-10, MP-TEST-04 (part), MP-DOC-06. **Depends on:** D-02 (recommended: same-origin proxy), WP-1.4 for preview verification.

**Decisions (fixed, assuming D-02 = proxy):**
- The web reaches the API at `/api/v1` on its own origin through a Vercel rewrite to the API deployment (WP-1.4 makes the target environment-specific). Cookies become first-party: `ab_rt` is `HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth`; `ab_csrf` is `Secure; SameSite=Strict; Path=/`; no `Partitioned`.
- The transport is chosen by the browser-set `Origin` header, which page scripts cannot forge. Requests from a web origin — and requests with no `Origin` at all (scripts, the e2e request fixture) — get cookie-only sessions: responses never carry `refreshToken`, and a body refresh token is rejected. Requests from a native origin listed in `NATIVE_APP_ORIGINS` (the Capacitor origin) keep the body transport, because the app stores the token in the Android Keystore. Update the e2e request fixture and `scripts/play/create-reviewer-account.mjs` if they rely on body tokens.
- Web client: the access token lives in memory only; nothing token-shaped is written to Web Storage; `BroadcastChannel` messages carry `{ type: "session-changed" }` and never tokens; `ab_session` is removed and the profile comes from `/auth/me`.
- Android: a maintained Keystore-backed Capacitor secure-storage plugin, vetted with `supermatt:dependency-vetting`; give Capacitor a unique `server.hostname` so the app origin is not the generic `https://localhost`, and update `NATIVE_APP_ORIGINS` and CORS to match.
- Android builds keep an absolute API URL: add `apps/web/.env.android` and a `build:android` script (`vite build --mode android`), and use it in `.github/workflows/android-debug-apk.yml:61` and `.github/workflows/android-release.yml:93`, which run `npm run build` today. Web builds use `VITE_API_BASE_URL=/api/v1`; CSP `connect-src 'self'` for the web.

**Interfaces:**
- `apps/api/src/lib/sessionCookies.ts`: `export function sessionTransportFor(req: Request): "cookie" | "cookie+body"`; `setSessionCookies(res, refreshToken, csrfToken)` keeps its signature with the new attributes.
- `apps/api/src/config/env.ts`: `NATIVE_APP_ORIGINS` (comma-separated origins; default empty), `SESSION_TRANSPORT` (`origin-policy` | `legacy`; default `origin-policy`; `legacy` exists for one release as the rollback switch).
- `apps/web/src/lib/sessionManager.ts`: `getAccessToken(): string`, `setAccessToken(token: string): void`, `clearSession(): void`, `onSessionChanged(cb: () => void): () => void`.

**Tests:**
- `apps/api/tests/auth-transport-origin.test.ts` — web `Origin`: login and refresh responses have no `refreshToken`, `Set-Cookie: ab_rt` has `HttpOnly`, `Secure` and `SameSite=Strict`; a body refresh token from a web origin → 401; cookie refresh without `X-CSRF-Token` → 401; with the matching header → 200 and a rotated cookie; native `Origin` → the body token is present.
- `apps/web/src/lib/sessionManager.test.ts` — after `setAccessToken`, `sessionStorage` and `localStorage` hold no `ab_at`, `ab_rt` or `ab_session` keys; every `BroadcastChannel.postMessage` payload has no `accessToken` or `refreshToken` property.
- `apps/web/e2e/session-prod-topology.spec.ts` (Playwright project that serves `vite preview` with a proxy imitating the Vercel rewrite): log in, reload → still signed in; a second tab → signed in; log out in tab A → tab B reaches the login screen; Web Storage never contains a token at any step.
- `apps/web/src/lib/offline-queue-refresh-race.test.ts` (§4 item 4) — a queued write replayed while the access token expires triggers exactly one refresh, and the write applies once.

**Verify:** the suites above; then on a preview deployment (after WP-1.4) the Playwright spec runs against the preview URL with deployment-protection bypass.
**Rollback:** `SESSION_TRANSPORT=legacy` restores today's behaviour for one release.

#### WP-1.4 Isolated previews and a real staging environment

**Closes:** MP-CICD-01, MP-CICD-02, MP-CICD-06, MP-TEST-04 (part). **Depends on:** owner installs the Neon–Vercel integration with a branch per preview; D-26.

- [ ] API: narrow `ignoreCommand` in `apps/api/vercel.json` so pull-request previews build. Each preview gets its own Neon branch from the integration. `scripts/vercel-build-api.mjs` runs `apps/api/scripts/deploy-migrations.mjs` only when `VERCEL_ENV === "preview"` (the branch database); production migrations stay a manual, owner-approved step as today.
- [ ] Web: the owner confirms which Vercel project reads which config (its Root Directory setting). Then replace `vercel.json` and `apps/web/vercel.json` with one `vercel.ts` (Vercel's typed config) that emits the header set once and builds the `/api/(.*)` rewrite destination from `AGROBRIDGE_API_ORIGIN`, set per environment (production, preview, staging). CSP `connect-src 'self'`. Remove the "two configs must match" gate.
- [ ] Staging: a Vercel custom environment `staging` and a Neon `staging` branch holding schema, reference seed and synthetic data — no copy of production personal data. Delete `.github/workflows/deploy-staging.yml` (D-26).
- [ ] Add a CI job that runs the Playwright smoke and `session-prod-topology.spec.ts` against each PR's preview pair.

**Verify:** open a PR → two preview URLs; the preview API's `/ready` reports a Neon branch host different from production (the owner confirms); production row counts are unchanged after the preview smoke (owner-run read-only query).

#### WP-1.5 Identity hardening

**Closes:** MP-SEC-03, MP-SEC-04, MP-SEC-05 (interim), MP-SEC-06, MP-SEC-11, MP-PRD-03 (policy per D-16). **Depends on:** D-16; owner creates `TOTP_ENCRYPTION_KEY` in every environment.

**Files:** create `apps/api/src/shared/crypto/secretBox.ts`; modify `apps/api/src/lib/otp.ts`, `apps/api/src/modules/auth/routes.ts`, `apps/api/src/modules/auth/accountThrottle.ts`, `apps/api/src/config/env.ts`, both Prisma schemas and both migration chains (or the single chain after WP-2.2), `docs/env-reference.md` (regenerate).

**Interfaces:**
- `seal(plaintext: string): string` and `open(sealed: string): string` — AES-256-GCM, 12-byte random IV, format `v1.<base64url iv>.<base64url ciphertext‖tag>`, key `TOTP_ENCRYPTION_KEY` (base64, exactly 32 bytes, required in production). The key is never derived from a JWT secret.
- `matchTotpStep(secret: string, code: string, nowMs?: number): number | null` (replaces the boolean `verifyTotp`).
- `claimTotpStep(userId: string, step: number): Promise<boolean>` — one atomic `updateMany` with `where: { id: userId, OR: [{ totpLastStep: null }, { totpLastStep: { lt: step } }] }`.

**Migration (expand → migrate → contract):** add nullable `totpLastStep Int`; the reader accepts plaintext or `v1.` sealed secrets for one release; `apps/api/scripts/seal-totp-secrets.mjs` (idempotent, dry-run by default) seals the plaintext rows; the next release accepts only sealed values.

**Other changes:**
- OTP comparison uses `timingSafeEqual` on equal-length hex buffers.
- Password rules: reject new passwords above 72 UTF-8 **bytes** (`Buffer.byteLength(pw, "utf8") > 72` → 422 with the existing validation envelope) until WP-2.7; give the login schema a `max(1024)`.
- Throttle: replace the hard lock with progressive back-off per phone. After 5 consecutive failures, each further attempt must wait `min(2^(n−5), 300)` seconds since the last failure (429 with `Retry-After`); success resets the count; the per-IP limiter stays. Alert when one phone passes 50 failures a day.
- Registration policy `REGISTRATION_MODE` (`open` | `verified-only` | `closed`), default from D-16. In `verified-only`, write endpoints outside auth return the existing `PHONE_NOT_VERIFIED` error until the phone is verified. In `closed`, `POST /auth/register` returns 403 with the existing error envelope unless the normalized phone is listed in `REGISTRATION_ALLOWED_PHONES` (comma-separated), which is how the owner admits pilot users and the Play reviewer account (`scripts/play/create-reviewer-account.mjs` registers through this endpoint).

**Tests:** `totp-replay.test.ts` (the same code twice → the second is rejected as `TOTP_REPLAY`); `totp-secret-at-rest.test.ts` (the stored column never equals the base32 secret; `open(seal(x)) === x`; a flipped ciphertext byte throws); `password-bytes-bangla.test.ts` (25 Bengali characters, 75 bytes → 422; 24 characters, 72 bytes → 201) (§4 item 3); `login-backoff.test.ts`; `registration-mode.test.ts` (one case per mode, plus a listed phone in `closed` → 201).
**Verify:** the API suite on PostgreSQL; `node apps/api/scripts/seal-totp-secrets.mjs --dry-run` against a disposable database prints the count of rows to seal.

#### WP-1.6 Shared rate-limit store and abuse controls

**Closes:** MP-SEC-02, MP-SEC-12, MP-SEC-16, the limiter part of MP-ARCH-03. **Depends on:** D-24 (owner provisions Redis in the API region and sets `REDIS_URL` and `REQUIRE_REDIS_LIMITER=1`).

- [ ] `express-rate-limit@8.7.6` (its peer range is `express >= 4.11`, so it does not wait for Express 5). Walk its v8 changelog for removed or renamed options and for the store interface that `createRedisStore` implements. Every IP fallback in `apps/api/src/middleware/rateLimitKeys.ts` becomes `ipKeyGenerator(req.ip ?? "", 56)`.
- [ ] Use the existing `createRedisStore` for every limiter. In production, boot refuses to start without Redis (the existing guard, switched on).
- [ ] OTP send caps, enforced before any SMS provider call: 3 per phone per hour, 10 per phone per day, 10 per IP prefix per hour, and a global ceiling of 300 per hour that trips the SMS circuit and alerts. Destinations limited to Bangladesh mobile numbers after `normalizeBdPhone`.
- [ ] `/ready`: cache the database ping for 5 seconds and add an IP-keyed limiter of 60 per minute.
- [ ] CI: add a pinned `redis:7-alpine` service so limiter tests exercise a real shared store.

**Tests:** `otp-send-caps.test.ts` (the fourth request in an hour for one phone → 429 and no provider call; the global ceiling trips the circuit); `ready-rate-limit.test.ts`; `rate-limit-ipv6.test.ts` (two addresses in one /56 share a bucket; two different /56 prefixes do not).
**Verify:** production `/ready` (owner, with `METRICS_TOKEN`) shows `limiterStore: "redis"`.

#### WP-1.7 Upload limits aligned with the platform

**Closes:** MP-WEB-07.

- [ ] API: `MAX_SIZE_BYTES = 4 * 1024 * 1024` in `apps/api/src/modules/disease/routes.ts`; the multipart parser rejects earlier with the same envelope.
- [ ] Web (`apps/web/src/features/advisor/Advisor.tsx`): when `compressImage` falls back and the original is larger than 4 MB, show the existing upload error state with an existing or owner-approved string (D-23) instead of sending the file.

**Tests:** update `upload-route-limits.test.ts` (4 MB + 1 byte → 413 envelope); extend `uploadStatus.test.tsx` (a 5 MB file whose compression fails → error state, no request sent).

#### WP-1.8 Error tracking and alert routing (minimum viable operations)

**Closes:** MP-WEB-09, MP-OPS-01 (first half). **Depends on:** D-21 (owner creates the projects and DSNs).

- [ ] Sentry on web (`ErrorBoundary` integration), API (Express integration) and Android (Capacitor SDK). `sendDefaultPii: false`; `beforeSend` removes `phone`, `authorization`, `cookie`, `refreshToken`, `accessToken` and coordinates, reusing `LOG_REDACT_PATHS`; release = commit SHA; source maps uploaded privately and never served.
- [ ] Alert routing to the owner's paging sink: a new error in the `auth` or `payments` modules, a 5xx rate above 2% for 5 minutes, any uptime-probe failure (wire `.github/workflows/uptime-probe.yml` to the sink).
- [ ] Keep the entry bundle inside the existing preflight budget (lazy-load the SDK's optional integrations if needed).

**Tests:** `sentry-before-send.test.ts` (an event carrying each sensitive field comes out without it).
**Verify:** an owner-triggered test error from a preview reaches the dashboard with the release SHA, and the alert reaches the sink.

### 8.4 Phase 2 — Platform modernization (one major per PR, every PR behind all gates)

#### WP-2.1 Runtime: Node 26 LTS and npm 12, pinned exactly

**Closes:** MP-DEP-01 (Node), MP-DEP-02, MP-OPS-05. **Depends on:** D-18.

- [ ] `.nvmrc` → `26`; root and workspace `engines.node` → `"26.x"` (no open ranges — Vercel follows the field); `packageManager` → `npm@12.2.3`; every Docker base → digest-pinned `node:26-alpine`; CI keeps `node-version-file: .nvmrc` and the npm pin step.
- [ ] `@types/node` to the major matching the runtime.
- [ ] `/health` adds `runtime: process.version` and `region: process.env.VERCEL_REGION ?? null`.
- [ ] Run every gate. If any dependency fails on 26, switch to 24 LTS in the same PR and record why in `docs/DEPENDENCY_BACKLOG.md`.

**Tests:** extend the `/health` contract test with `runtime` (`/^v\d+\./`) and `region` (string or null).
**Verify:** CI green on 26; the preview build log shows Node 26; preview `/health.runtime` starts with `v26.`.

#### WP-2.2 PostgreSQL-only (retire SQLite)

**Closes:** MP-DATA-01 (schema half), MP-DATA-02, MP-DATA-06, MP-TEST-02. **Depends on:** D-01, WP-2.1.

- [ ] Write ADR-0027 "PostgreSQL-only", superseding ADR-0004.
- [ ] Delete the SQLite schema and chain (`prisma/schema.prisma`, `prisma/migrations/`) and `prisma/schema.postgresql.prisma`. Move `prisma/postgres/schema.prisma` → `prisma/schema.prisma` and `prisma/postgres/migrations/` → `prisma/migrations/` **keeping every folder name unchanged** — production's `_prisma_migrations` table records those names.
- [ ] Local development: `docker compose up -d db` with digest-pinned `postgres:17-alpine`; update `.env.example`.
- [ ] Tests: `apps/api/tests/global-setup.ts` runs `migrate deploy` and the seed once into `agrobridge_template`, then each Vitest worker gets `CREATE DATABASE test_<worker> TEMPLATE agrobridge_template` for isolation and speed.
- [ ] Remove `scripts/generate-prisma.mjs`'s dialect branch, the schema-parity test and the dual drift job. One drift gate remains: `npx prisma migrate diff --from-migrations prisma/migrations --to-schema-datamodel prisma/schema.prisma --shadow-database-url "$SHADOW_DATABASE_URL" --exit-code`.
- [ ] Update `docs/database.md`, `docs/migrations.md` and `AGENTS.md` §6.

**Verify:** `npx prisma migrate status` against a Neon branch cloned from production (owner creates it) → "Database schema is up to date"; the full API suite green on PostgreSQL; the test inventory is unchanged except the deleted parity test, which is listed in `qa-evidence/test-inventory-decrease.md` with the drift gate as its replacement.

#### WP-2.3 Prisma 7 with a driver adapter

**Closes:** MP-DATA-07, MP-DEP-04, the connection-pool part of MP-ARCH-03. **Depends on:** WP-2.2.

- [ ] Exact versions: `prisma@7.10.1`, `@prisma/client@7.10.1`, `@prisma/adapter-pg@7.10.1`, `pg` (current major) — never `@latest` (§3.3).
- [ ] `apps/api/prisma.config.ts`: schema path, migrations path, seed command, and a CLI datasource that uses the unpooled Neon URL (the integration supplies pooled and unpooled URLs — confirm the variable name in the project, for example `DATABASE_URL_UNPOOLED`).
- [ ] Generator `provider = "prisma-client"` with `output = "../src/generated/prisma"`; delete `binaryTargets`, `apps/api/scripts/patch-vercel-output.mjs` (it exists only to copy the Rust engine binary and to undo the SQLite client, both gone after this package and WP-2.2), `scripts/generate-prisma.mjs` and the root `postinstall` (which runs it); delete the `prisma` key in `apps/api/package.json` (its seed command moves into `prisma.config.ts`). Remove the patch script's entry from `scripts/knip-gate.mjs:48` and update `docs/deployment.md`, `docs/runbooks/live-deployment.md` and `docs/runbooks/secret-rotation.md`, which mention the patch step.
- [ ] `infrastructure/database/prisma.ts`: `new PrismaClient({ adapter: new PrismaPg({ connectionString: env.DATABASE_URL, max: env.DATABASE_CONNECTION_LIMIT ?? 5, connectionTimeoutMillis: (env.DATABASE_POOL_TIMEOUT_SECONDS ?? 10) * 1000 }) })` with the pooled Neon URL at runtime. Prisma 7 uses the driver's pool defaults, not Prisma 6's, so the values are explicit. Delete `withPoolParams`.
- [ ] Replace the `$queryRawUnsafe` in `infrastructure/schemaState.ts` with a tagged `$queryRaw`.
- [ ] Move the shadow database URL into `prisma.config.ts` (`datasource.shadowDatabaseUrl`) and drop the `--shadow-database-url` flag from the WP-2.2 drift gate, since Prisma 7 configures it in the config file.
- [ ] Walk the official v7 upgrade guide for the remaining breaking changes (this audit found no `$use` middleware and no `$metrics`).

**Verify:** typecheck, lint and the full suite on PostgreSQL; a preview `/ready` reports `db: true`; cold-start duration recorded before and after from deployment logs.

#### WP-2.4 TypeScript 6.0 and stricter checking

**Closes:** MP-ARCH-06, MP-DEP-05.

- [ ] `typescript@6.0.3` in both workspaces; fix every deprecation (no `ignoreDeprecations`).
- [ ] Enable `noUncheckedIndexedAccess` in the API (one PR), then in the web (one PR); handle each new error with a real check or narrowing.

**Verify:** `npm run typecheck` → 0 errors in both workspaces including tests; the lint warning budget is not exceeded.

#### WP-2.5 Lint and format unification (ESLint 10 and Prettier)

**Closes:** MP-DEP-01 (ESLint), MP-ARCH-05, MP-DEP-07.

- [ ] One root `eslint.config.js` (flat) covering both workspaces: `typescript-eslint` 8.76 `recommendedTypeChecked`, `eslint-plugin-react-hooks` 7 recommended, `jsx-a11y` wrapped with `@eslint/compat`'s `fixupPluginRules`. If any `jsx-a11y` rule crashes under ESLint 10, switch to `eslint-plugin-jsx-a11y-x` and record it. Delete `apps/web/.eslintrc.json`.
- [ ] Keep the existing API rule set (complexity 15, function length 60, file length 400, no non-null assertion). New warnings count against `scripts/qa/lint-warning-budget.json`; the budget may only fall.
- [ ] Prettier 3.10 with `.prettierignore`; one commit `chore: format with prettier` recorded in `.git-blame-ignore-revs`; CI `format:check`.
- [ ] Root scripts: `lint`, `format`, `format:check`, `test` (both workspaces), `dev` through `concurrently` (exact version); add `lint` to the API workspace.

**Verify:** `npm run lint` → 0 errors and warnings within budget; `npm run format:check` → pass; the formatting commit passes both behaviour-neutral proofs from WP-0.6.

#### WP-2.6 Express 5

**Closes:** MP-ARCH-04. **Depends on:** WP-2.4.

- [ ] `express@5.3.0`, `@types/express@5.0.6`, `pino@10.4.0`.
- [ ] `middleware/validate.ts`: stop assigning `req.query`, which is a getter in Express 5. Store parsed values in `res.locals.validated = { body, query, params }` and read them through `getValidated(res)` in `shared/validated.ts`; update every handler that read coerced query values.
- [ ] Route patterns: convert any wildcard to Express 5 path syntax and check every router with the route-matrix gate.
- [ ] Remove the `try { … } catch (e) { next(e) }` wrappers whose only job was forwarding, one module per PR; keep catches that map errors.
- [ ] `apps/api/src/app.ts`: plain default imports for `helmet` and `express-rate-limit`.

**Tests:** `validate-query.test.ts` (coerced query values reach the handler and `req.query` is never written).
**Verify:** full suite; `node apps/api/scripts/route-matrix.mjs --check`; `docs/generated/openapi.json` regenerates with no diff.

#### WP-2.7 Credentials and keys modernization

**Closes:** MP-SEC-05 (final), MP-SEC-09, the TOTP part of MP-SEC-10, the bcrypt-pool part of MP-ARCH-03. **Depends on:** WP-2.6; owner creates `OTP_PEPPER` and `LOGIN_THROTTLE_SALT` secrets.

- [ ] Argon2id via `@node-rs/argon2` 2.2.2 at OWASP's minimum (`memoryCost: 19456` KiB, `timeCost: 2`, `parallelism: 1`); verify it loads on Vercel and on `node:26-alpine` (musl).
- [ ] Login: verify against the stored hash (bcrypt or Argon2id) with the raw input; on success with bcrypt, re-hash `password.normalize("NFC")` with Argon2id and mark the row's normalization (`passwordAlgo` = `argon2id-nfc`). Later logins for `argon2id-nfc` rows normalize first. Unknown phones run a dummy verification whose algorithm comes from `PASSWORD_DUMMY_ALGO` (`bcrypt` by default; the owner switches it to `argon2id` when the count query in the next item shows no bcrypt rows), so the timing of an unknown phone matches most real rows (registration already answers neutrally for taken numbers, so login timing is the remaining oracle).
- [ ] New and reset passwords: 8 to 128 characters, NFC-normalized.
- [ ] Delete `modules/auth/bcryptPool.ts`, `bcryptjs` and `PASSWORD_DUMMY_ALGO` once no bcrypt rows remain (owner-run count query: `SELECT count(*) FROM "User" WHERE "passwordHash" LIKE '$2%'`), and keep a verify-only bcrypt path until then.
- [ ] `jose@6.3.1` replaces `jsonwebtoken` (HS256, issuer and algorithm allow-list unchanged, a `kid` header so keys can rotate).
- [ ] Separate key material: `OTP_PEPPER` and `LOGIN_THROTTLE_SALT` become their own secrets with a one-release dual-read (old derivation, then new).
- [ ] TOTP: adopt `otpauth` 9.6.0 after vetting, or keep the hand-rolled code and add the RFC 6238 Appendix B test vectors; either way the WP-1.5 sealing and replay guard stay.

**Tests:** `password-argon2-migration.test.ts` (a bcrypt user logs in → the row becomes `argon2id-nfc`; the next login succeeds); `password-unicode-normalization.test.ts` (an NFD-typed Bengali password matches the NFC-stored one after migration — §4 item 3); `login-timing-equalisation.test.ts` updated to cover both dummy states (bcrypt rows present, none present); `totp-rfc6238-vectors.test.ts` if the code is kept.

#### WP-2.8 Web platform upgrades, each step behind the pixel gate

**Closes:** MP-WEB-02, MP-WEB-03, MP-ARCH-08. **Depends on:** WP-0.3, WP-2.1, D-15, D-19.

Order, one PR each:
1. `react@19.3.1`, `react-dom@19.3.1`, `@types/react@19`, `@types/react-dom@19`; fix the 3 `forwardRef` sites only if React 19 warns.
2. `react-router@8.5.5` replaces `react-router-dom` (28 importing files), following the official v8 upgrade guide; `BrowserRouter` (used in `apps/web/src/main.tsx`) is still exported by `react-router` 8.5.5, and `react-router-dom` has no v8 release. Collapse the 12 duplicated wrapper chains (`apps/web/src/App.tsx:400-411`) into one layout route with `<Outlet />`, keeping the rendered DOM identical (pixel gate).
3. `motion@14.14.0` replaces `framer-motion` (`import { … } from "motion/react"`), keeping `LazyMotion` and `domAnimation`.
4. `vite@8.4.4` and `@vitejs/plugin-react@6.3.1` with an explicit `build.target` equal to the D-15 floor (default `["es2020", "chrome87", "edge88", "firefox78", "safari14"]`) and a matching `build.cssTarget`. Add an `es-check` CI step at the floor's ES level over `apps/web/dist/assets/*.js` (§4 item 2), plus a check that the built CSS uses no feature unsupported at the floor.
5. `vitest@5.1.2`, `@vitest/coverage-v8@5.1.2`, `jsdom@31.3.0`, `@playwright/test@1.66.0` (refresh the Playwright Docker image digest in WP-0.3's job).
6. Tailwind stays `3.4.19` unless D-19 approves 4.x; if approved, run the official upgrade tool in its own PR behind the pixel gate.
7. `lucide-react` newest 1.x.

**Verify per PR:** typecheck, lint, unit, e2e, `Web — Visual freeze`, `es-check`, preflight budgets.

#### WP-2.9 Android: patch now, Capacitor 9 later, R8 with device verification

**Closes:** MP-MOB-01, MP-MOB-04 (later half). **Depends on:** WP-2.1; owner device matrix (D-08).

- [ ] The 8.7.1 patch already shipped in WP-1.1. After 2026-12-30 and once WP-2.1 is merged: Capacitor 9.x following its official upgrade guide (Android Gradle Plugin, JDK, `minSdkVersion` requirements).
- [ ] Turn on `minifyEnabled true` and `shrinkResources true` for release with Capacitor's ProGuard rules; the debug APK stays unminified.
- [ ] The owner verifies the release build on the device matrix (at least one low-RAM Android 7–8 device on the oldest supported System WebView, and one current device).

**Verify:** CI `android-build` green; APK size before and after recorded; owner's device checklist signed in the PR.

### 8.5 Phase 3 — Architecture and money integrity

#### WP-3.1 Service layer extraction (behaviour-neutral)

**Closes:** MP-ARCH-01, MP-PAY-01. **Depends on:** Phase 2 complete (Express 5 removes most of the boilerplate first).

**Decisions (fixed):** each module becomes `routes.ts` (HTTP only: auth, validation, status codes), `service.ts` (domain rules and transactions; no `req` or `res`), and `schemas.ts` (Zod). There is no generic repository layer — services use Prisma directly inside transactions. `payments/webhook.ts` imports from `payments/service.ts`, never from `routes.ts`. Order of work: payments → auth → marketplace → farms → disease → services → procurement → admin.

- [ ] Per module: move logic without changing behaviour; add focused service tests for every function whose complexity was above 15.
- [ ] After each module, turn `complexity` (15), `max-lines-per-function` (60) and `max-lines` (400) from warn to error for that module's files through an ESLint override (ratchet).

**Verify per PR:** `contracts/api-response-shapes.json`, `docs/generated/route-matrix.json` and `docs/generated/openapi.json` regenerate with **no diff**; the full suite is green; the lint warning count falls.

#### WP-3.2 Module boundaries and shim removal

**Closes:** MP-ARCH-02.

- [ ] Codemod every `../lib/{logger,metrics,money,prisma,rateLimitRedis}.js` import to its canonical path; delete the six shims.
- [ ] Give each module a public entry `modules/<name>/index.ts`; `getActiveMembership` is imported from `modules/membership/index.ts`.
- [ ] `dependency-cruiser` 18.9.1 with `.dependency-cruiser.cjs`: no import into another module except through its `index.ts`; nothing imports a `routes.ts` except `app.ts`; no cycles. Add it to CI. Keep `tests/import-boundaries.test.ts` or replace it under the inventory rule with this check named as the equivalent.

**Verify:** `npx depcruise apps/api/src --config .dependency-cruiser.cjs` → 0 violations; the full suite is green.

#### WP-3.3 Double-entry ledger (prerequisite for live money)

**Closes:** MP-DATA-04. **Depends on:** WP-2.2, WP-3.1 (payments), D-30 (finance sign-off on the model; repository DR-06/OA-14).

**Design (verify against ADR-0024 and update it to "accepted"):**
- Tables `LedgerAccount`, `LedgerTransaction` (unique `idempotencyKey`, `kind`, `reference`) and `LedgerEntry` (`amountPaisa BigInt`, signed).
- A **deferred constraint trigger** checks that each transaction's entries sum to zero at commit. Entries are append-only: a trigger rejects `UPDATE` and `DELETE`, and the application database role has no such privilege.
- `Wallet.balancePaisa` becomes a cache updated in the same transaction as its entries; a nightly reconciliation proves cache = sum of entries for every wallet (extend `apps/api/scripts/reconcile-wallet.mjs`).
- Migration: an opening-balance transaction per wallet from current balances, plus a reconciliation report the owner signs before the old write paths are removed.
- JSON keeps integer paisa as numbers, guarded by `Number.isSafeInteger` and the existing `MAX_SINGLE_AMOUNT_PAISA`.

**Tests:** `ledger-invariants.pg.test.ts` — `fast-check` (already an API dev dependency on 4.x; 5.0.0 appeared on 2026-12-16 and waits for §3.3) generates concurrent sequences of top-up, hold, withdrawal, refund and payout; after each run, every transaction sums to 0, no wallet falls below its floor, and cache = ledger (§4 item 5). Plus `ledger-append-only.pg.test.ts` (an `UPDATE` on `LedgerEntry` raises) and `ledger-idempotency.pg.test.ts` (the same key twice creates one transaction).

#### WP-3.4 Outbox and scheduled worker

**Closes:** MP-DATA-08. **Depends on:** WP-2.2, D-03, D-25 (a plan whose schedule frequency allows minute-level draining — confirm the limit before relying on it).

- [ ] `OutboxEvent` (`topic`, `payload jsonb`, `availableAt`, `attempts`, `lastError`, `processedAt`, `status`, unique `idempotencyKey`), written in the same transaction as the domain change.
- [ ] Drain endpoint `POST /api/v1/ops/outbox/drain` behind `CRON_SECRET`: claims work with `SELECT … FOR UPDATE SKIP LOCKED LIMIT 50`; idempotent handlers per topic; exponential back-off; `DEAD` after 8 attempts with an alert.
- [ ] Topics first: `sms.send`, `notification.create`, `payment.side-effects`.
- [ ] After commit, trigger a best-effort drain so latency stays low; the schedule is the safety net.

**Tests:** `outbox-exactly-once.pg.test.ts` (two drains in parallel → each event handled once); `outbox-dead-letter.test.ts`.

#### WP-3.5 Object storage and a vetted image pipeline

**Closes:** MP-DATA-03, the image part of MP-SEC-10. **Depends on:** D-04; owner creates the store and its credentials.

- [ ] Add the chosen adapter behind `providers/storage` (Vercel Blob private, or the existing S3 adapter for S3 or R2).
- [ ] Intake: `sharp(buffer, { limitInputPixels: 40_000_000 }).rotate().resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })`, then JPEG at quality 82; metadata is dropped because `withMetadata()` is never called. Store the key, SHA-256, size and MIME type in the database.
- [ ] Serve through a short-lived signed URL, or an authenticated API stream, after the ownership check.
- [ ] Migration: `apps/api/scripts/migrate-stored-objects.mjs` copies each `StoredObject` to the store and verifies its SHA-256 (dry run by default). Expand: make `data` nullable and switch reads. Contract (after owner verification): drop the column.
- [ ] Delete the hand-rolled JPEG, PNG and WebP strippers once the sharp path is live; replace their tests with sharp-based ones under the inventory rule.

**Tests:** `image-intake-sharp.test.ts` — EXIF GPS is absent from the stored output; a 30,000 × 30,000 header is rejected; a non-image is rejected with 415.

#### WP-3.6 Database constraints and the zero-downtime playbook

**Closes:** MP-DATA-01 (constraint half). **Depends on:** WP-2.2.

- [ ] Run an orphan and vocabulary report (read-only) listing every row whose role or status falls outside the documented vocabulary; the owner decides how to fix those rows.
- [ ] Convert stable vocabularies (roles, order, payment and booking statuses) to Prisma enums, which become native PostgreSQL enums, through expand → backfill → contract migrations.
- [ ] Write `docs/migrations.md` §"zero downtime": every migration is compatible with the previous release; contract steps ship one release later.

**Tests:** `status-vocabulary.pg.test.ts` — inserting an out-of-vocabulary status fails at the database.

#### WP-3.7 Region decision and co-location

**Closes:** MP-OPS-03. **Depends on:** D-17, WP-5.2 (restore rehearsed first).

- [ ] The owner runs `scripts/qa/latency-probe.mjs` (runbook `docs/runbooks/latency-probe.md`) from at least two Bangladeshi mobile operators and one fixed-line ISP against candidate regions that both Vercel Functions and Neon currently offer (confirm the lists on the day).
- [ ] Choose the region with the best p95. Migrate the database (new Neon project or branch in that region; logical replication or dump-and-restore inside an owner-approved window), set the function region in the API's Vercel config, and verify.
- [ ] The owner updates the hosting statement in `PRIVACY_POLICY.md` §6 (legal text).

**Verify:** `/health.region` equals the chosen region; the p95 from the same probe improves; the data-integrity counts before and after the migration match.

#### WP-3.8 PostgreSQL row-level security (only if D-05 approves)

Defence in depth for personal-data and money tables, using `SET LOCAL app.user_id` inside each transaction through a Prisma client extension, with tests proving cross-user denial at the database level. Default: deferred (§10, challenge 5).

### 8.6 Phase 4 — Product reality

#### WP-4.1 Real weather

**Closes:** MP-PRD-01 (final). **Depends on:** D-13 (key and plan; the owner checks licence terms for commercial use).

- [ ] Production: `WEATHER_PROVIDER=openweather` with `OPENWEATHER_API_KEY`; remove the weather entry from the accepted placeholders.
- [ ] On provider failure show the honest "unavailable" state; production never falls back to mock.
- [ ] Keep the 600-second cache keyed by rounded location, and monitor the plan's call quota.

**Tests:** `weather-provider-unavailable.test.ts` (provider 5xx → an `unavailable` response with no risks and no mock data).

#### WP-4.2 Real SMS and enforced phone verification

**Closes:** MP-PRD-03 (final). **Depends on:** D-14, WP-1.6 (caps live), WP-3.4 (`sms.send` through the outbox).

- [ ] Configure the HTTP SMS adapter for the chosen provider; Bangla OTP templates; delivery receipts become metrics where the provider supports them.
- [ ] `STEP_UP_ENFORCEMENT` turns on automatically (the existing rule); switch `REGISTRATION_MODE` per D-16.
- [ ] The owner runs the existing `apps/api/scripts/smoke-sms.mjs` against their own number only.

**Verify:** the owner receives the OTP; the caps from WP-1.6 block the fourth request in an hour.

#### WP-4.3 Advisory knowledge program (truthful AI)

**Closes:** MP-PRD-02 (final), MP-AI-01, MP-AI-02, MP-AI-03. **Depends on:** D-12, D-27, and the owner's agronomist reviewers.

1. **Content as reviewed files.** Entries move to `content/kb/<id>.md` with front matter (`crop`, `lang`, `status`, `sourceName`, `sourceUrl`, `licence`, `reviewer`, `reviewedAt`). Review happens through pull requests by named agronomists — an audit trail with no new screens. The build compiles the content into the database. `assertKbReviewProvenance` keeps guarding promotion to `REVIEWED`.
2. **Sources** are publications supplied by the owner's agronomists (for example national research and extension guides), with the licence recorded. The agent formats and wires content and never writes agronomy facts.
3. **Retrieval:** PostgreSQL full-text search (`simple` configuration plus `pg_trgm`) combined with `pgvector` embeddings from a multilingual model chosen in D-27, ranked together. `kb-retrieval-v1` stays as the fallback.
4. **Generation (optional, D-27):** the existing OpenAI-compatible adapter returns structured JSON `{ answer, citations: string[], abstained: boolean }` validated with Zod. Reject any citation not in the retrieved set; abstain below the retrieval threshold; allow dose figures only when they appear verbatim in a `REVIEWED` chunk. `OPENAI_MODEL` has no default and is required when the hosted provider is on. PII redaction and the budget guard stay.
5. **Evaluation gate:** a Bangla and English question set approved by the agronomists (owner sets the size). CI reports retrieval recall@5, citation precision, abstention correctness and faithfulness — rubric-scored, with human spot checks recorded — and fails below the owner-approved thresholds.

**Tests:** `ai-citations-subset.test.ts` (an answer citing an unretrieved chunk is rejected); `ai-dose-only-from-reviewed.test.ts`; the evaluation suite with its thresholds.

#### WP-4.4 Disease photo review queue

**Closes:** MP-PRD-04 (final). **Depends on:** D-23 (a new admin screen built from existing components), WP-3.5, WP-3.4.

- [ ] Permission `disease:review` mapped to the role the owner names. Update `contracts/roles.json`, `docs/route-role-matrix.md` and the matrix tests together (`AGENTS.md` §5).
- [ ] Admin queue: list `PENDING_REVIEW` cases, open the photo through a signed URL, record a response, and notify the farmer through the outbox. Track the time to first review as an SLO metric.
- [ ] No automated diagnosis is in scope. A future classifier needs a labelled Bangladeshi dataset, a validation report and an owner decision.

#### WP-4.5 Live payments (last, behind its own gate)

**Closes:** MP-PRD-05 (final). **Depends on:** WP-3.3, WP-3.4, WP-1.6, WP-5.4 (external test passed), D-07, owner credentials.

Gate before switching on:
- A real SSLCommerz sandbox IPN captured and replayed (`docs/runbooks/sslcommerz-sandbox-capture.md`).
- Refunds through the provider API tested.
- Reconciliation green for 14 days in staging.
- The sandbox `PAID` orders and `SUCCEEDED` payments counted in WP-0.2 are marked as simulated by an owner-approved migration (marked, never deleted) and excluded from reconciliation and reports.
- Step-up enforced, and limits set by the owner.

Rollout: an owner-controlled cohort flag, daily value caps, alerts on any signature or validation failure, and manual daily reconciliation for the first two weeks.

### 8.7 Phase 5 — Operations, compliance, governance

#### WP-5.1 Observability and SLOs

**Closes:** MP-OPS-01 (final), MP-OPS-02, the metrics part of MP-ARCH-03. **Depends on:** D-06, D-21.

- [ ] OpenTelemetry through `@vercel/otel` 2.3 with an OTLP exporter to the D-21 backend; spans for HTTP, database (Prisma's instrumentation package), and outbound calls (weather, SMS, LLM, SSLCommerz).
- [ ] Metrics: rate, errors and duration per route; business counters (orders, payment outcomes, OTP sends, AI abstentions, review-queue age) with low-cardinality labels and no identifiers (`AGENTS.md` §12).
- [ ] Logs: pino JSON to a Vercel log drain; retention as in `docs/retention-and-logs.md`.
- [ ] Adopt the SLOs in `docs/slo.md` with burn-rate alerts to the paging sink.
- [ ] Remove `/metrics` and `prom-client` (deprecated upstream) from the API. If D-26 keeps the local Docker monitoring profile, expose the same OpenTelemetry metrics there through `@opentelemetry/exporter-prometheus` instead.
- [ ] Synthetic login and home checks from Bangladesh (the owner picks the provider).

#### WP-5.2 Rollback and restore, rehearsed with timings

**Closes:** MP-CICD-03, MP-DATA-05.

- [ ] `docs/runbooks/rollback.md`: Vercel instant rollback, plus the rule that every migration stays compatible with the previous release.
- [ ] Rehearse in staging: deploy N+1 with an expand migration, roll back to N, confirm health, and record the timings in a receipt.
- [ ] Restore: point-in-time restore of the staging branch to a new branch at T−1h; row counts and smoke queries; record the RTO. In production, the owner schedules a weekly `pg_dump -Fc` to separately owned, encrypted storage and a quarterly restore test that records RPO and RTO.
- [ ] Rename `apps/api/scripts/backup-restore-rehearsal.mjs` to a development tool, or delete it under the inventory rule.

#### WP-5.3 Bangladesh Personal Data Protection Ordinance 2025

**Closes:** MP-GOV-01. **Depends on:** the owner's counsel.

- [ ] The agent writes `docs/compliance/pdpo-2025-data-map.md`: every personal-data field, purpose, storage location and region, processor, retention period, and the existing rights flows (export, deletion, consent capture). This is a data map, not legal advice.
- [ ] Counsel maps the ordinance's obligations to it (consent, rights, cross-border transfer, breach notification, processor contracts); the owner approves policy and in-app text changes (§0.4).
- [ ] Re-check the Google Play data-safety answers against the result.

#### WP-5.4 Security assurance

**Closes:** MP-SEC-14, MP-SEC-15.

- [ ] Refresh `docs/threat-model.md` per flow (auth, sessions, payments, uploads, AI, admin) with STRIDE, after Phases 1–3.
- [ ] Add Semgrep with a committed, pinned ruleset (no network fetch in CI) alongside CodeQL; the ZAP baseline becomes required.
- [ ] External penetration test (vendor chosen by the owner) covering web, API, Android and payments, before WP-4.5. Fix P0–P2 findings and retest.
- [ ] CSP: on a preview, serve a `Content-Security-Policy-Report-Only` header without `'unsafe-inline'` in `style-src` and run the full Playwright suite; if no violation is reported, remove `'unsafe-inline'` from the enforced policy; otherwise record what needs it in `SECURITY_WAIVERS.md` with a review date.
- [ ] The owner enables GitHub secret-scanning push protection.

#### WP-5.5 Governance and CI hygiene

**Closes:** MP-CICD-04, MP-CICD-05, MP-GOV-02, MP-MOB-03, MP-DEP-06. **Depends on:** D-11.

- [ ] The owner makes every CI job a required check, including `Web — Visual freeze`, migration drift, quality gates, the IaC scan and ZAP; reviewer policy per D-11.
- [ ] Dependabot `gradle` ecosystem for `/apps/web/android`; `actions/dependency-review-action` (SHA-pinned) on pull requests.
- [ ] A composite action `.github/actions/setup` (checkout, Node from `.nvmrc`, npm pin, cache) used by every job.
- [ ] One licence gate and one policy: the CI gate parses SPDX expressions (an `OR` expression passes when one operand is allowed; `AND` and `WITH` need every operand) against one id list in the root `license-allowlist.json`, whose final contents the owner approves (the two policies disagree today, MP-DEP-06). `scripts/licence-allowlist.json` keeps only per-package overrides for packages whose npm metadata lacks a licence. Delete `scripts/qa/check-licenses.mjs` and the hard-coded list in `scripts/licence-gate.mjs`; update `AGENTS.md` §9.
- [ ] Release process: semver; `CHANGELOG.md` in Keep a Changelog format; annotated tag `vX.Y.Z`; a GitHub Release carrying the SBOM and provenance artifacts.

#### WP-5.6 One deployment path

**Closes:** MP-OPS-04. **Depends on:** D-26.

- [ ] Vercel is the only production path. Keep `docker/` and `docker-compose.yml` for local development and as an exit strategy, built weekly in CI.
- [ ] Delete `docker-compose.prod.yml`, `docker/web.nginx.prod.conf` and the production monitoring stack unless the owner keeps them for local use.
- [ ] Add `scripts/qa/env-inventory.mjs`: lists the environment variable names the API requires (from `config/env.ts`) and diffs them against names the owner pastes from `vercel env ls` — names only.

### 8.8 Phase 6 — Performance and quality inside the freeze

#### WP-6.1 Web performance

**Closes:** MP-WEB-08.

- [ ] Measure first with `apps/web/e2e/perf-throttled.spec.ts` on the D-15 floor profile; the existing preflight budgets stay the gate.
- [ ] Resolve the ineffective dynamic import: either import `offlineQueue` statically everywhere or make it truly lazy.
- [ ] Re-measure after React 19, React Router 8 and motion 14. Consider splitting the language dictionaries only with measured gains, and the React Compiler only behind the pixel gate with a measured win.
- [ ] Serve service images as AVIF or WebP with explicit dimensions (no pixel change).

#### WP-6.2 API performance

- [ ] Query-budget helper: count queries per request in the journey tests and fail when a route exceeds its budget (N+1 guard).
- [ ] p95 per route from OpenTelemetry; a monthly slow-query review from `pg_stat_statements`.
- [ ] Load test against staging with a Bangladeshi latency profile: k6 (a standalone binary, pinned by version in CI) or the existing `apps/api/scripts/loadtest.mjs`. `autocannon` stays on 7.15 for now: 8.0.0 and 9.0.0 each have a single release with no patch (§3.3).

#### WP-6.3 Accessibility

- [ ] Target WCAG 2.2 AA. The axe Playwright gate stays; add a per-release keyboard and TalkBack checklist that the owner runs on a device.
- [ ] Contrast fixes that change pixels go through D-23.

### 8.9 Phase 7 — Final verification

#### WP-7.1 Release decision

- [ ] On a fresh clone with the target toolchain, run every Appendix A gate and the production probes from WP-0.2.
- [ ] Fill §11's checklist with evidence links; choose exactly one verdict; write the final report in the §0.6 format.

---

## 9. Owner decision register

Each decision has a recommended default. The agent keeps working on everything a pending decision does not block, and lists the open decisions in every report.

| ID | Decision | Options | Recommendation (devil's advocate in brackets) | Blocks |
|---|---|---|---|---|
| D-01 | Retire SQLite | A keep dual-dialect · B PostgreSQL-only | **B now.** DR-01's "release-stabilisation" argument protects users who do not exist yet (no real SMS, no real money). SQLite has no `SELECT … FOR UPDATE SKIP LOCKED` (WP-3.4), no deferred constraint triggers (WP-3.3) and no native enum type (WP-3.6 wants the database to reject bad values; Prisma has offered `enum` and `Json` fields on SQLite since 6.2.0, but as emulations), so every one of those protections would be PostgreSQL-only code that the default SQLite suite never runs. [Cost: Docker becomes mandatory for development — mitigated by template databases] | WP-2.2, 2.3, 3.3, 3.4, 3.6 |
| D-02 | Web session transport | A same-origin proxy (Vercel rewrite) · B own domain with an `api.` subdomain (same-site) | **A now, B later with D-09.** They are compatible. [A adds one proxy hop, measured in WP-1.4] | WP-1.3, 1.4 |
| D-03 | Async mechanism | A Postgres outbox + schedule · B Vercel Workflows (GA) · C Vercel Queues (beta) | **A** — portable, no new vendor; consider B for long multi-step flows later | WP-3.4 |
| D-04 | Object storage | A Vercel Blob (private) · B Cloudflare R2 or AWS S3 through the existing adapter | **A** for fewer vendors. [Choose B if exit portability matters more than vendor count] | WP-3.5 |
| D-05 | Row-level security | A defer · B implement on personal-data and money tables | **A** until Phase 3 completes; revisit for multi-tenant enterprise customers | WP-3.8 |
| D-06 | SLOs | adopt `docs/slo.md` | Adopt, and name who is on call | WP-5.1 |
| D-07 | Live payments | go or no-go | **No-go** until every WP-4.5 gate item is green | WP-4.5 |
| D-08 | Android release | device matrix, Play timing, Capacitor 9 timing | After WP-1.3 (Keystore storage) and WP-2.9 | WP-2.9 |
| D-09 | Domain and legal review | buy an owned domain; counsel review of policies | **Buy now** — needed for D-02 B, the store listing and user trust | WP-1.3, 5.3 |
| D-10 | UI freeze | — | **DECIDED 2026-12-17: freeze visuals** | all |
| D-11 | Review policy | A a second human reviewer for auth, payments and migrations · B solo with compensating controls | **A.** [B is the reality for a solo founder; then every money or auth PR waits 24 h and passes the external test cadence] | WP-5.5 |
| D-12 | Unsourced treatment and dosage content | A withhold until `REVIEWED` · B serve with warning (current) | **A** — a warning does not undo a wrong dose | WP-1.2, 4.3 |
| D-13 | Weather provider | OpenWeather (adapter exists) · another licensed provider | **OpenWeather now**; the owner confirms commercial terms and quota | WP-1.2, 4.1 |
| D-14 | SMS provider | a Bangladeshi gateway | Owner choice; it must support delivery receipts | WP-4.2 |
| D-15 | Browser floor | A keep Chrome 87 / Safari 14 · B raise it to Chrome 111 / Safari 16.4 / Firefox 128 (Vite 8's default floor plus Tailwind 4's Firefox requirement) | **A** until 30 days of real user-agent data shows under 1% of sessions below B | WP-2.8 |
| D-16 | Registration while SMS cannot deliver | A `closed` (pilot phones admitted through `REGISTRATION_ALLOWED_PHONES`) · B `verified-only` · C `open` (status quo) | **A** until WP-4.2, then **B** | WP-1.5, 4.2 |
| D-17 | Region | measure first | The region both vendors offer with the best measured p95 from Bangladesh | WP-3.7 |
| D-18 | Node major | A 26 LTS · B 24 LTS | **A**; B as fallback | WP-2.1 |
| D-19 | Tailwind 4 | follows D-15 | Stay on 3.4 under D-15 A | WP-2.8 |
| D-20 | Data-fetching library | A keep the hand-rolled layer · B TanStack Query | **A** unless D-28 approves offline reads | — |
| D-21 | Observability vendors | Sentry + an OTLP backend | Owner picks on cost; both must offer data-processing terms | WP-1.8, 5.1 |
| D-22 | Documentation archive | tag then delete · keep | **Tag then delete** | WP-0.6 |
| D-23 | UI-freeze exceptions | per item | Pre-listed: sample-weather label (WP-1.2), unsourced-advice text (WP-1.2), in-app "AI" naming (WP-1.2), registration-closed message (WP-1.5), oversized-upload message (WP-1.7), disease review queue screen (WP-4.4), contrast fixes (WP-6.3) | per item |
| D-24 | Redis provider | Upstash through the Vercel Marketplace · another provider in the API region | **Upstash** (serverless-friendly, billed through Vercel) | WP-1.6 |
| D-25 | Platform plans | Vercel Pro (Hobby is non-commercial only) and a Neon paid plan with at least a 7-day restore window | **Approve before any real user** | WP-0.2, 3.4, 5.2 |
| D-26 | Deployment path | Vercel only, Docker for local use · keep both | **Vercel only** | WP-1.4, 5.6 |
| D-27 | LLM generation and models | enable generation? which provider, model and embedding model | **Defer generation** until WP-4.3 steps 1–3 and the evaluation set exist | WP-4.3 |
| D-28 | Offline reads (service worker) | keep the kill switch · enable | Keep until a measured need | — |
| D-29 | Fulfilment module (repository DR-08) | — | Out of scope for this plan | — |
| D-30 | Ledger model sign-off | finance approves ADR-0024 | Approve before WP-3.3 starts | WP-3.3 |

---

## 10. Devil's advocate review of this plan

Each challenge is argued against this plan, then answered.

1. **"Enterprise-grade" is the wrong first goal.** Farmers currently see fixture weather; upgrading Vite first would be polishing the wrong thing. → Phases 0–1 put truth and safety ahead of modernization. If scope must be cut, cut Phase 6 and parts of Phase 5, never Phases 0–1.
2. **"Latest" is not "best".** On the audit date: helmet 9 was 8 days old, motion 15 was 13 days old, Capacitor 9 was 17 days old and needs Node ≥24, PostgreSQL 19 was 4 weeks old with Prisma support unconfirmed, TypeScript 7 is outside typescript-eslint's supported range (`<6.1.0`), Prisma's `latest` tag is a release candidate, and Tailwind 4 and Vite 8 raise the browser floor for older Android phones. → §3.3's policy turns "latest" into "latest stable that the ecosystem supports", with re-check dates.
3. **This repository already shows agents grading their own homework.** After an August report graded the codebase "9.1/10 CERTIFIED", later audits found demo administrator accounts with a published password seeded into production (September, per `apps/api/prisma/seed.ts:10-16`) and the production Docker image shipping 23 development databases with password and refresh-token hashes (October, `docs/qa/2026-10-21-load-10k-and-condition-report.md`). → No scores, artifacts only, an external penetration test, owner-run production probes — and this plan is not exempt: WP-0.1 re-verifies its findings, and the agent must mark any it cannot reproduce as `NOT REPRODUCED`.
4. **Big-bang risk.** Express 5, Prisma 7, PostgreSQL-only and the service layer each touch every route. → One major per PR, in a fixed order (PostgreSQL-only → Prisma 7 → TypeScript 6 → ESLint 10 → Express 5 → service layer), with the contract fixture, route matrix and OpenAPI document required to regenerate with no diff on refactor PRs.
5. **Over-engineering for a solo maintainer.** → The ledger is non-negotiable before real money; the outbox arrives with real SMS; row-level security is deferred; observability starts with Sentry and Vercel logs; Terraform for two managed services is skipped in favour of config-as-code (`vercel.ts` plus the environment inventory).
6. **Dual-dialect looks cheap but is not** (D-01). It doubles every schema change, hides PostgreSQL-only behaviour from the default suite, and blocks the database constraints that protect money.
7. **The UI freeze versus safety.** A freeze that keeps the label "mock" on fixture weather is not neutral. → D-23 pre-lists the minimum safety copy; everything else stays pixel-identical.
8. **Vendor concentration** (Vercel + Neon + Blob + Upstash through one marketplace). → Exit path: the Docker image stays buildable (WP-5.6), PostgreSQL is standard, storage sits behind an adapter, and OTLP is vendor-neutral. Choosing D-04 B lowers lock-in at small cost.
9. **The owner's universal prompt asks for a quality score and full autonomy.** A number invites fabrication — MP-DOC-01 is exactly that — and full autonomy collides with production safety. → Scores are replaced by gate counts; §0.4 defines the stop points; everything else in that prompt is adopted.
10. **Comment cleanup could delete real rationale.** → Rationale moves to ADRs behind one-line pointers; the compiled output must be byte-identical; one module per PR keeps review possible.
11. **Hand-rolled versus library.** → Replace only code that parses untrusted input or implements a security protocol (image strippers; TOTP unless RFC vectors are added). Keep the data layer, i18n and circuit breaker until a work package needs to change them.
12. **Is serverless the wrong runtime?** → The real problem is instance-local state; moving it to Redis and PostgreSQL fixes that, and Fluid compute reuses instances. Revisit only if p95 still misses the SLOs after the region move; a container platform in-region is the alternative.
13. **Where this audit itself may be wrong.**
    - Not run here: API suites, migrations and the drift check (WP-0.1 runs them).
    - Inferred, not observed: production environment flags, the Node version in use, database contents and plan tiers (WP-0.2 confirms them).
    - MP-SEC-01 is high-confidence static analysis awaiting the cross-site reproduction.
    - Checked and dropped as false positives during this audit: `allowScripts` is a real npm 11/12 feature (npm 12.2.3 still exposes `allow-scripts` and `strict-allow-scripts`); the PostgreSQL CI job applies the real migration chain (`apps/api/scripts/provision-postgres.mjs`); Bengali-digit phones are already normalized and tested; photos are compressed client-side, so MP-WEB-07 concerns only the fallback path; all 1,799 API lint errors here traced to the missing Prisma client (1,793 `no-unsafe-*` plus 6 knock-on typing errors), not to the code.

**Pre-mortem — "six months later the plan failed because…"**

| Cause | Mitigation built into the plan |
|---|---|
| Owner decisions stayed open and the agent stalled | Every decision has a recommended default; the agent continues unblocked work and lists open decisions in every report |
| Credentials never arrived, so features stayed simulated | WP-1.2 keeps product claims truthful in the meantime, so the remaining risk stays visible |
| Upgrades broke old phones | §3.4 floor, `es-check`, owner device matrix |
| Refactors broke money | Ledger invariants, contract no-diff rule, PostgreSQL concurrency tests |
| Report churn came back | Slop gate, no-scores rule, artifacts-only evidence |

---

## 11. Definition of done and release decision

Mark every line PASS, FAIL or BLOCKED with an evidence link.

| Area | Gate |
|---|---|
| Functional | Farmer journeys (register and verify, farm records, weather, advisor, marketplace checkout, service booking, sell crop, wallet) and admin journeys (user management, disease review) pass end-to-end on staging |
| Quality | Build; typecheck including tests; lint with 0 errors and warnings within budget; `format:check`; knip; jscpd ≤3%; comment-slop gate; route matrix, ERD and OpenAPI freshness |
| Testing | API suite on PostgreSQL; web unit; Playwright; `Web — Visual freeze`; test inventory ≥ baseline; coverage floors ≥ current ratchets |
| Security | `npm audit --omit=dev --audit-level=moderate` = 0; high = 0 or waived with expiry; CodeQL, Semgrep, Trivy, gitleaks and ZAP clean; external penetration test P0–P2 closed; sessions verified in the production topology; secrets audit clean |
| Product truth | No simulated provider in production (weather, SMS, payments) except an owner-labelled demo; advisor claims match `REVIEWED` content; README, store listing and in-app text accurate |
| Money (live-payments release only) | Ledger invariants; 14 days of clean reconciliation; refund path; captured IPN replay |
| Operations | Sentry live; alerts reach on-call; SLO dashboards; rollback rehearsed with timings; restore rehearsed with RPO and RTO |
| Compliance | PDPO data map with counsel sign-off; privacy policy current; Play data-safety answers consistent |
| Release | Version and versionCode bumped; changelog; annotated tag; SBOM and provenance attached; clean `git status` |

**Verdict rules** (the owner's taxonomy):

- 🟢 **PRODUCTION READY** — every gate PASS.
- 🟡 **PRODUCTION READY WITH DOCUMENTED LIMITATIONS** — only P3/P4 items remain, each with an owner-signed limitation.
- 🟠 **NOT PRODUCTION READY** — a P2 remains without an owner-signed decision, or any required gate is BLOCKED.
- 🔴 **RELEASE BLOCKED** — any P0 or P1 remains.

The app starting is never evidence for 🟢. Live payments are a separate release decision under WP-4.5.

---

## Appendix A — Gate commands

Use the scripts that exist; the new ones are marked with the work package that adds them.

```bash
# Toolchain (must match .nvmrc and package.json#packageManager)
node --version && npm --version
npm ci

# Static gates
npm run typecheck
npm run lint --workspace apps/web            # becomes root `npm run lint` in WP-2.5
(cd apps/api && npx eslint src tests)        # folded into root lint in WP-2.5
npm run format:check                         # WP-2.5
npm run qa:knip
npx jscpd --silent --threshold 3 apps/api/src apps/web/src
node scripts/qa/lint-budget.mjs
node scripts/todo-gate.mjs
node scripts/check-versions.mjs
node scripts/qa/link-check.mjs
node scripts/qa/claims-check.mjs
node scripts/licence-gate.mjs
npm run qa:versioncode
npm run i18n:check --workspace apps/web
node apps/api/scripts/route-matrix.mjs --check
node apps/api/scripts/gen-erd.mjs --check
node scripts/drift-check.mjs                 # single migrate-diff gate after WP-2.2
node scripts/qa/comment-slop-gate.mjs        # WP-0.6
node scripts/qa/test-inventory.mjs --check   # WP-0.4

# Tests
npm run test --workspace apps/api            # SQLite profile until WP-2.2
docker compose up -d db
(cd apps/api && DATABASE_URL=postgresql://… node scripts/provision-postgres.mjs \
  && npx vitest run --config vitest.config.pg.ts)
npm run test:unit --workspace apps/web
npm run test:e2e --workspace apps/web        # needs the local stack and the seeded demo farmer
docker run --rm --ipc=host -v "$PWD":/w -w /w/apps/web <playwright-image@digest> \
  npx playwright test -c playwright.visual.config.ts   # WP-0.3

# Build and budgets
npm run build
npm run preflight --workspace apps/web

# Supply chain
npm audit --omit=dev --audit-level=moderate
npm audit --audit-level=high

# Evidence capture (WP-0.1)
node scripts/qa/run-gates.mjs --label <name>
```

---

## Appendix B — Mapping to the repository's existing register and work packages

| Repository item (status in `docs/remediation/PROGRESS.md`) | This plan |
|---|---|
| WP-08 Token storage (PARTIAL; 08b marked DONE) | **Reopened:** 08b is inert across sites → MP-SEC-01, WP-1.3; 08a (Android) → WP-1.3 |
| WP-10 Error tracking, alerting (TODO) | WP-1.8, WP-5.1 |
| WP-11 Advisory safety switch (DONE, serve-with-warning) | Revisited by D-12; WP-1.2, WP-4.3 |
| WP-14 Admin MFA and step-up (DONE) | Extended: sealed TOTP secrets and replay guard (WP-1.5) |
| WP-04 / WP-05 SMS and Redis readiness (DONE) | Activation and caps: WP-1.6, WP-4.2 |
| WP-09 Latency probe and region memo (DONE) | Measurement and move: WP-3.7 |
| WP-13 Backup tooling (DONE) | Real mechanism and timings: WP-5.2 |
| WP-15a Vocabularies and constraints (PARTIAL) | WP-3.6 |
| WP-15b PostgreSQL-only (BLOCKED, DR-01) | WP-2.2, D-01 |
| WP-16 Service layer (TODO) | WP-3.1 |
| WP-17 Double-entry ledger (BLOCKED, DR-06) | WP-3.3, D-30 |
| WP-18 Outbox and workers (BLOCKED, DR-07) | WP-3.4, D-03 |
| WP-20 Fulfilment (BLOCKED, DR-08) | Out of scope (D-29) |
| WP-21 Offline read cache (BLOCKED, DR-04) | D-28 |
| WP-23 Image intake (DONE, hand-rolled strippers) | Superseded by the sharp pipeline (WP-3.5) |
| WP-24 Tracing and SLOs (BLOCKED, OA-05) | WP-5.1 |
| WP-25 One deployment path, IaC, secrets (TODO) | WP-1.4, WP-5.6 |
| WP-26 Governance (BLOCKED, OA-11) | WP-5.5, D-11 |
| QW-07 Android minify (BLOCKED) | WP-2.9 |
| QW-08 Audit-narrative comments (N/A, "policy") | Made mechanical, with a CI gate: WP-0.6 |

| Repository finding | This plan |
|---|---|
| ARC-01 | MP-ARCH-01 |
| ARC-02 | MP-DATA-01, MP-DATA-02 |
| ARC-04 | MP-DATA-08 |
| ARC-05 | MP-DOC-03 |
| SEC-02 | MP-SEC-01 (reopened) |
| SEC-03 | MP-SEC-09, MP-SEC-11 |
| SEC-04 | MP-SEC-03, MP-SEC-04 |
| SEC-06 | MP-SEC-10 |
| SEC-07 | MP-SEC-02 |
| SEC-09 | WP-2.7 (`kid` and rotation) |
| SEC-11 | MP-SEC-05 |
| SEC-12 | MP-MOB-01 |
| DAT-01 | MP-DATA-01 (constraint half) |
| DAT-06 | MP-DATA-05 |
| PAY-02, PAY-04 | MP-DATA-04 |
| REL-01, REL-06 | MP-OPS-03 |
| REL-03 | MP-OPS-06 |
| TST-03 | MP-TEST-02 |
| OPS-01 | MP-OPS-04 |
| OPS-03, PRC-01 | MP-CICD-04, MP-GOV-02 |
| OPS-04 | MP-CICD-05 |
| OPS-06 | MP-DEP-07 |
| OBS-01, OBS-02 | MP-OPS-01, MP-WEB-09 |
| OBS-03 | MP-CICD-03, MP-DATA-05 |
| OBS-04 | MP-OPS-02 |
| CLI-01 | D-28 |
| CLI-02 | MP-MOB-02 |
| CLI-04 | MP-DEP-01, MP-WEB-02 |
| AIG-01, AIG-03 | MP-PRD-02, MP-AI-01 |
| AIG-02 | MP-PRD-04 |
| AIG-04 | MP-AI-03 |
| CMP-02 | MP-GOV-04 |
| CMP-04 | MP-GOV-01 |
| PRC-02 | MP-DOC-01, MP-DOC-02 |

Repository items without an `MP-` counterpart (ARC-03, ARC-06, ARC-07, SEC-01, SEC-05, SEC-08, SEC-10, DAT-02 through DAT-05, DAT-07 through DAT-09, PAY-01, PAY-03, PAY-05 through PAY-07, API-01 through API-03, REL-02, REL-04, REL-05, TST-01, TST-02, TST-04, TST-05, OPS-02, OPS-05, CLI-03, CLI-05, AIG-05, CMP-01, CMP-03) keep their repository status. The agent re-checks each during WP-0.1 and folds any still open into the phase that owns its area.

---

## Appendix C — External facts used, with sources

Checked on 2026-12-17. Registry facts come from `npm view` and are listed in §5.

- **Node.js:** v22 enters end of life on 2027-04-30; v24 and v26 are LTS lines — nodejs.org/about/releases.
- **Vercel and Node.js:** Node.js 26 is the default for new Vercel projects. A range such as `>=20` in `engines.node` builds on Node 26 from the next deployment; pin `26.x` to control it — vercel.com/changelog/node-js-26-lts-is-now-generally-available-on-vercel (29 Oct 2026).
- **Vercel Functions limits:** request bodies up to 4.5 MB by default (413 `FUNCTION_PAYLOAD_TOO_LARGE`); responses 4.5 MB; default region `iad1` — vercel.com/docs/functions/limitations.
- **Vercel plans:** Hobby is restricted to non-commercial personal use — vercel.com/docs/limits/fair-use-guidelines.
- **Express:** v4.x is in MAINTENANCE until December 2027; v5.x is ACTIVE — expressjs.com/en/support.
- **Prisma 7:** driver adapters for every database, `prisma.config.ts`, the `prisma-client` generator, ESM-first, removed metrics and middleware; Prisma 8 is a release candidate — prisma.io/docs/guides/upgrade-prisma-orm/v7.
- **Vite:** v7 changed the default `build.target` to Baseline Widely Available (Chrome 87→107, Safari 14→16); v8 raises it to Chrome 111, Firefox 114 and Safari 16.4 — vite.dev/blog/announcing-vite7, vite.dev/guide/migration.
- **Tailwind CSS v4:** core functionality depends on Chrome 111, Safari 16.4 and Firefox 128 — tailwindcss.com/docs/compatibility.
- **ESLint:** v9.x reached end of life on 2026-08-06; v8.x on 2024-10-05 — eslint.org/version-support, eslint.org/blog/2024/09/eslint-v8-eol-version-support.
- **TypeScript 6.0** (2026-03-23) is the bridge to the native TypeScript 7; its deprecations are removed in 7 — devblogs.microsoft.com/typescript/announcing-typescript-6-0.
- **Chrome third-party cookies:** Chrome keeps third-party cookies (April 2025 decision); Privacy Sandbox APIs were retired in October 2025; CHIPS remains supported — reporting by The Register (2025-04-22) and Search Engine Land.
- **PostgreSQL 19:** released 2026-11-19; available on Neon — postgresql.org/about/news/postgresql-19-released-3449, neon.com/blog/postgres-19-is-out-try-it-on-neon.
- **Bangladesh Personal Data Protection Ordinance 2025:** approved 9 October 2025 and gazetted; explicit consent; rules for sensitive and cross-border data — Dhaka Tribune, The Daily Star, The Business Standard.
- **express-rate-limit v8:** `ipKeyGenerator(ip, ipv6Subnet = 56)`; the library warns when a custom key uses `req.ip` without it — package source `express-rate-limit@8.7.6`.
- **Vite dev-server CORS:** `server.cors: true` sends `Access-Control-Allow-Origin: *`, which let any website read dev-server responses; Vite changed the default in 6.0.9, 5.4.12 and 4.5.6 (GHSA-vg6x-rcgg-rjx6, CVE-2025-24010, January 2025) — github.com/vitejs/vite/security/advisories/GHSA-vg6x-rcgg-rjx6.
- **Standards:** RFC 6238 §5.2 (one-time use of TOTP values); OWASP Password Storage Cheat Sheet (Argon2id at m = 19 MiB, t = 2, p = 1).
