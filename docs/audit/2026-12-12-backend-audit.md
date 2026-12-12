# AgroBridge backend audit and remediation — 2026-12-12

| | |
|---|---|
| Scope | `apps/api` end to end (HTTP surface, auth, money path, domain authorisation, AI/disease/storage, data layer, scripts, CI/deploy), plus the web code paths the fixes touch |
| Baseline | `fe8ba7e` (main at audit start) |
| Branch | `claude/sweet-bardeen-8pfvgl`; every fix commit test-first |
| Method | Full gate baseline; five parallel read-only audits (auth, money, domain, AI/storage, platform); lead re-verification at file:line before any fix; red-then-green tests for every fix |
| Verdict | Sound core with **real money-path and auth defects**, now fixed where the fix is code. The remaining High items are **owner or deploy decisions**, not code the auditor should make alone |

---

## 1. Executive summary

AgroBridge's backend is better than most systems at this stage. It has documented decisions (ADR-0001…0025), a route × role matrix under a drift gate, a coverage ratchet, a lint-warning budget, an import-boundary gate, idempotent checkout and payment claims, and an AI layer that is honest about its own uncertainty. A "full redesign" would destroy more value than it creates (see §7).

It still had defects that matter, and the riskiest ones were on the paths the existing gates do not see:

- **Concurrency on one-time secrets.** A correct OTP/step-up code could be spent twice by two parallel requests, so one SMS code could authorise two withdrawals. Two parallel password resets with one code both landed.
- **Rate-limit bypasses by construction.** The global limiter keyed any `Bearer` string. Once that was fixed, it still keyed genuinely signed tokens per token, and every `/refresh` mints a new one. Either way, password spraying moved off the per-address ceiling.
- **Second-factor lockout that never locks.** The login failure counter was cleared after the password matched but *before* the TOTP check, so wrong TOTP codes never accumulated.
- **Stranded money.** A paid booking could be cancelled, and refunds refused every BOOKING payment.
- **A disaster-recovery drill that could drop production.** It vetted the scratch host, then ran `DROP DATABASE` on the source server.

Fifteen findings were fixed on this branch, each with a test written first and seen to fail. One of them (AI-3) was latent; it was fixed because it guards the AI honesty contract. Two architectural seams landed, each behind a gate that only lets the codebase improve. Every remaining finding is listed with evidence, a recommended fix, and the owner who must decide it.

**What the owner must decide next (in order):**

1. **PLT-6 (Node runtime).** Pin `engines.node` to `22.x`. With `>=22`, Vercel builds on its newest Node, not the Node 22 that CI tests.
2. **PAY-10 (product ownership).** Any DEALER can edit any product. The fix needs a schema column on three schema files and two migration chains.
3. **PLT-1 (deploy order).** Migrations run after the code that needs them is already serving.
4. **DOM-1 (territory scoping).** Territory scoping cannot work for farmers until the region mapping is decided (ODL-007).
5. **DOM-11 (critical notifications).** Should CRITICAL notifications be mutable at all? The web currently offers the toggle.

---

## 2. Scope, method, evidence standard

**Baseline.** Before touching the code, every CI-equivalent gate was run on the untouched tree. All 18 local gates passed:
- typecheck;
- the API suite on SQLite (847 passed, 2 skipped, 1 todo, 150 files);
- the API suite on PostgreSQL (848 passed, 1 skipped, 1 todo);
- web unit tests, web lint and web build;
- API eslint, knip, jscpd (0.70%), versioncode, lint budget, drift, todo, versions, links, claims and licence;
- route matrix `--check` and ERD `--check`.

**Deviations from the project pin (AGENTS.md §2), stated so the receipt is not over-read:**
- Node v22.23.5 ✔, but npm is 10.9.9, below the declared `engines.npm >=11`.
- PostgreSQL is a local **16.15** instance, not the CI image's 17. Docker was unavailable.
- During the baseline PG run, one behaviour-equivalent source edit (the `requireAuth` refactor in `864d5f0`) was made while that run was in flight. The final PG run in §9 is the authoritative one.

**Audit.** Five read-only auditors worked in parallel, one per area (auth/middleware, money path, domain authorisation, AI/disease/storage, platform/CI/deploy). Each returned findings with file:line evidence. The lead re-read the code for every finding before fixing it.

Findings are marked:
- **verified**: the lead read the code and, for fixed items, reproduced the defect with a failing test;
- **reported**: auditor evidence, spot-checked only.

Neither label is promoted without that work.

**Rejected or downgraded claims** are in Appendix A. An audit that agrees with every auditor finding is not an audit.

## 3. Severity model

| Severity | Meaning |
|---|---|
| **High** | Loss or misdirection of money, authentication/authorisation bypass, or irreversible data loss, reachable by a realistic actor |
| **Medium** | A control that does not do what its documentation claims, with a bounded or indirect impact; or a High that is latent behind a configuration not yet live |
| **Low** | Correctness, robustness or operability defect with local impact |
| **Info** | Misleading comment, dead code, doc/code contradiction ("AI slop") |

---

## 4. Fixed on this branch

Every row's test was written before its fix and seen to fail, then pass. For two rows the proof was repeated the other way, by reverting the fix and watching the test fail again: the AUTH-1 address ceiling and the PAY-08 web guard.

| ID | Sev | Defect (verified) | Fix | Commit | Test |
|---|---|---|---|---|---|
| LEAD-1 / AUTH-1 | High | Global limiter keyed any `Bearer` string (`rateLimitKeys.ts` `tokenFingerprint`), then per signed token; a forged or rotated token minted a fresh bucket, defeating the address ceiling the per-account login limiter relies on | Key a verified token by its subject (`u:<userId>`). Add a credential-ignoring per-address ceiling on `/login`, `/password/forgot` and `/password/reset`, mounted on the routes so path respelling cannot avoid it. `/refresh` deliberately excluded (SEC-01) | `864d5f0`, `f6542c0` | `rate-limit-forged-credential.test.ts` |
| AUTH-8 / PAY-19 | High | `consumeOtpChallenge` compared, then marked consumed unconditionally (`lib/otp.ts:44-51`). Parallel requests with one correct code all succeeded; two more copies of the logic lived in `auth/routes.ts` | One implementation; the consume is a conditional write in a transaction, and the effect it authorises runs inside it | `96a3c34` | `auth-second-factor-integrity.test.ts` |
| AUTH-3 | Med | `clearLoginFailures` ran before the TOTP check (`auth/routes.ts:342`), so wrong TOTP codes never reached lockout | Clear only after every factor passes | `96a3c34` | same |
| PAY-08 | High | A PAID booking could be cancelled (`services/routes.ts:304-317`); refunds refused BOOKING (`payments/routes.ts:647`). Money was captured against a cancelled booking with no path back | 409 on cancelling a paid booking, with the predicate repeated in the claim. BOOKING refunds cancel the open booking in the payment claim's transaction. The web hides Cancel on paid bookings | `447753c` | `booking-paid-cancel-refund.test.ts`, `Services.test.tsx` |
| PLT-2 | High | Restore drill vetted `SCRATCH_URL`'s host but ran `DROP DATABASE` on a connection built from `DATABASE_URL` (`backup-restore-rehearsal.mjs:97-99`). A drill against production with a same-named localhost scratch DB dropped production. The name also swallowed `?sslmode=` | Maintenance connection derived from the scratch URL; URL helpers unit-tested; structural guard | `c3d5d6e` | `backup-rehearsal-target.test.ts` |
| PAY-09 | Med (High at live) | `verifyPayment` dropped SSLCommerz `risk_level` (`sslcommerz.ts:269-273`), so return/status reconciliation settled exactly what the signed webhook refuses | Risky success stays PENDING on both validator and query paths | `3ca5feb` | `payments-reconciliation-amount.test.ts` |
| LEAD-3 / AI-7 | Med | Hand-rolled multipart parser: preamble, part-header order and CRLF handling non-conformant; whole body buffered | Streaming busboy reader with first-failure-wins, decoy-part tolerance, drain-then-reject; disease module gains its service layer | `b8eea03` | `disease-multipart-conformance.test.ts` |
| LEAD-2 | Low | Logout "cleared" cookies with `Max-Age=604800` and an empty value (Express 4 `clearCookie` + `maxAge`) | Strip `maxAge` before clearing; cookies expire at epoch | `75bcb38` | `auth-cookie-session.test.ts` |
| AUTH-10 | Low | bcrypt fallback re-derived the dummy hash with `hashSync` per unknown-account compare (`bcryptPool.ts:233`), blocking the loop and re-opening the timing gap the dummy exists to close | Derive once, asynchronously; count fallback dummy comparisons | `05b7a42` | `auth-bcrypt-fallback-dummy.test.ts` |
| AUTH-11 | Low | Body-parser client errors (charset, encoding, aborted, too many params) became 500 + "unhandled error" log | All body-parser mapping in one helper; `expose`d 4xx keep their status | `05b7a42` | `error-handler-client-body-errors.test.ts` |
| DOM-12 | Low | `PATCH /notifications/preferences` reset omitted categories to `true` (Zod defaults) | Merge over stored values | `05b7a42` | `notifications-preferences.test.ts` |
| DOM-18 | Low | Admin search compared raw phone input to canonical storage | Also match the normalized number exactly | `d48c341` | `admin-user-search-phone.test.ts` |
| AI-3 | Med (latent) | Hosted adapter's review-note guard used *retrieved* entries even when the support check had rejected them; once any entry is REVIEWED, an invented dose would borrow its provenance | Guard sees supporting entries only; hosted adapter gains the offline engine's evaluation corpus seam | `d48c341` | `ai-provider-adapter.test.ts` |
| LEAD-5 | Low | `POST /products` ran `requireAuth` twice (two user reads) | Rely on the router guard; a structural gate forbids the repeat everywhere | `c7ac2c0` | `route-data-access-ratchet.test.ts` |
| LEAD-4 | Low | `lib/membership.ts` re-exported a module's internals, laundering a cross-module import past the boundary gate (and inverting lib → modules) | Shim deleted; new rule: shared layers never import modules | `fa31485` | `import-boundaries.test.ts` |

---

## 5. Open findings

Ordered by severity, then by how cheaply the fix lands. **Owner** names who has to decide; "code" means an engineer can land it without a product or ops decision.

### 5.1 High

| ID | Status | Evidence | Why it matters | Recommendation | Owner |
|---|---|---|---|---|---|
| PAY-10 | verified | `prisma/schema.prisma` `model Product` has no owner; `marketplace/routes.ts:157-171` updates by id under `products:manage`, which DEALER holds | Any dealer can reprice or zero the stock of any other dealer's product | Add `Product.ownerId` (nullable for platform stock) to all three schema files and both migration chains; scope DEALER writes to own rows; admins unscoped | DB engineer + Security reviewer (schema change, §6) |
| PLT-6 | verified (pin) / reported (Vercel effect) | `engines.node` is `>=22` | Vercel resolves a range to its newest Node major. CI proves Node 22 only, so production can run an untested runtime | Pin `22.x` (and `.nvmrc` stays `22`); confirm the build log's Node version | DevOps (touches Vercel runtime selection, §11) |
| PLT-1 | reported | Deploy workflow builds and promotes before `deploy-migrations.mjs` runs | A release that needs a new column serves errors until someone migrates | Expand/contract migrations, applied before promotion, as a gated step | DevOps |
| DOM-1 | reported | Territory scoping reads `User.region`; farmers never get one | Regional managers see nothing (fail-closed paths) or everything (fail-open paths, DOM-2) | Decide the district → region mapping (ODL-007), then derive region at write time | Product owner |

### 5.2 Medium

| ID | Status | Evidence | Recommendation | Owner |
|---|---|---|---|---|
| AUTH-2 | reported | Reset OTP budget is keyed ip+phone; reissued codes reset the per-challenge cap | Phone-only issuance limiter plus a per-account wrong-code counter across challenges | code |
| AUTH-4 | reported | TOTP accepts the same code twice within its window (`lib/otp.ts` `verifyTotp`) | Persist last accepted step (`totpLastStep`) — schema change | code + DB |
| AUTH-5 | reported | TOTP enroll/activate needs only an access token | Require step-up OTP or password; revoke other sessions on change | code + web |
| AUTH-6 | reported | Refresh reuse revokes *all* of the user's tokens with no grace window; claim and issue are not one transaction | Token families with a short grace window for the racing-tab case | code |
| AUTH-7 | reported | Cross-site production: `ab_csrf` is unreadable to the web origin, and `/refresh` still returns the token in the body | Decide one transport (same-site API domain or body tokens) and remove the other | Architect |
| AUTH-12 / PLT-3 | reported | `NODE_ENV` defaults to `development`, which skips limiters, prod guards and Secure cookies | Default to `production`; make development opt-in | code (ops note) |
| PAY-11 | reported | SSLCommerz in sandbox mode never opens a session (branches on `mode`, not provider) | Branch on provider; sandbox SSLCommerz is a real gateway | code |
| PAY-12 / PAY-13 | reported | Money captured against a voided intent is unrepresentable; booking progress leaves live intents | Model "captured after void" explicitly; void on every terminal transition | code |
| PAY-14 | reported | `PAYMENT_NOT_PAYABLE` still sends "payment successful"; no metric or alert; audit outside the tx | Distinct notification, metric and alert rule | code + SRE |
| PAY-15 | reported | Refunds never restock | Policy: offline fulfilment may have shipped — decide per state | Product owner |
| PAY-16 | reported | Membership purchases overwrite or stack tiers; BRONZE costs 0 and is purchasable | Define upgrade/renewal rules; refuse 0-paisa intents (PAY-21) | Product owner |
| PAY-17 | reported | Procurement payout amounts are self-declared; QC never measures | QC records measured weight/grade; payout derives from it | Product owner |
| DOM-2 | reported | Three hand-rolled territory scopes disagree for a region-less manager | One `lib/territory.ts` scope, fail-closed, used everywhere | code (after DOM-1) |
| DOM-3 | reported | Farm ↔ org link is irreversible; members cannot leave | Unlink and leave endpoints with audit | code |
| DOM-4 | reported | Retention deletes failed purge rows and still answers 200 | Keep failures, report them, alert | code |
| DOM-5 | reported | Withdrawal approver overwritten at MARK_PAID; audit purged at 180 days | Separate approver and payer columns; exempt money audit from purge | code + DB |
| DOM-6 / DOM-7 / DOM-8 / DOM-9 | reported | Unbounded analytics props; unbounded weather cache with provider burn on miss; unbounded groupBy; uncapped org lists | Bounds and caps; bounded LRU cache; paginate | code |
| DOM-11 | verified | CRITICAL notifications can be muted; `bypassPrefs` has no caller | Either always deliver CRITICAL (and drop the toggle) or keep the in-app record and mute only the alert | Product owner |
| AI-1 / AI-6 | reported | JPEG stripper keeps bytes after EOI (MPF/motion-photo trailers), APP13, COM; WebP RIFF size and VP8X flags not rewritten | Strip trailers and those segments; rewrite RIFF/VP8X | code |
| AI-2 / AI-5 | reported | Budget reservation kept on failures never billed; no per-user share of the monthly budget | Release on provably unbilled failures; per-user cap | code |
| AI-4 | reported | PII redaction misses phone/NID numbers with separators | Normalise separators before matching | code |
| PLT-4 / PLT-5 | reported | `.dockerignore` patterns match the root only; `provision-postgres.mjs` has no disposable-target guard and seeds demo admins | `**/` patterns; reuse the drill's host guard | code |

### 5.3 Low and Info (condensed)

- **Money correctness:** PAY-18 (body `clientRequestId` stripped), PAY-20 (int32 overflow on derived totals → 500), PAY-21 (zero-paisa intents), PAY-22 (float arithmetic in procurement/booking price), PAY-23 (inactive product reported as "insufficient stock"), PAY-24 (BANK destination stored as masked phone), PAY-26 (`findFirst` on non-unique provider userId).
- **Auth hygiene:** AUTH-9 (cookie-only logout 401s), AUTH-13 (one Redis connection per limiter), AUTH-17/18 (export incomplete; `totpSecret` kept on deletion, stored in plaintext).
- **Domain:** DOM-13 (capped lists without paging), DOM-14/15/16/17, DOM-19 (OpenWeather daily humidity/wind from the first slot).
- **AI/storage:** AI-8 (health never returns to HEALTHY), AI-9 (Bangla negators with hasanta never match), AI-10 (review notification typed AI/INFO), AI-11/12 (prune ignores `UPLOAD_BASE_DIR`; local storage accepts unprefixed keys).
- **Platform:** PLT-7 (missing retention indexes), PLT-8 (CI attests on PRs; unused `packages: write`), PLT-9 (compose smoke and ZAP against an unmigrated DB), PLT-10 (tests are never typechecked: 8 errors today in 4 files), PLT-11 (runtime image carries web deps; `dotenv` imported at runtime but a devDependency), PLT-12 (no idempotency unique on Booking/Procurement), PLT-13 (deploy-migrations swallows probe errors).
- **Info / slop:** AUTH-20, AI-14, PAY-27, PLT-14, PLT-15.
  - Comments describing behaviour the code does not have: "unconditionally", "base64url" for hex tokens, SEC-11 citations to the wrong file.
  - `lib/*` re-export shims whose header comments claim a "canonical path" that is the shim's own target.
  - AGENTS.md still lists Lighthouse CI and version 1.4.1 (actual 1.4.3).
  - Upload limit mismatch (LEAD-8): Vercel's default 4.5 MB request-body limit sits under the API's documented 8 MB image limit.

---

## 6. Architecture assessment

### 6.1 As built

The shape is a **modular monolith**, which is right for this team and load:
- 15 domain modules;
- Express routers as the only entry points;
- Prisma as the data layer;
- providers for the outside world (AI, payment, SMS, storage, weather);
- a shared kernel (`lib/`, `shared/`, `infrastructure/`).

The boundaries were enforced in one direction only (module → module through `routes.ts`).

The structural weakness is that **`routes.ts` files are the application layer as well as the HTTP adapter.**
- `payments/routes.ts` was 1,094 lines and exported the settlement core that the webhook imported.
- `auth/routes.ts` still carries 27 direct Prisma calls.
- Business rules therefore can only be exercised through supertest. Several of the concurrency defects above lived in exactly that shape: the claim, the check and the effect sat in a handler, and nobody could call them twice in parallel without HTTP.

### 6.2 Target

```
HTTP adapter        modules/<m>/routes.ts     parse · authorise · call · shape          (Express types)
Use cases           modules/<m>/service.ts    rules · transactions · audit · notify     (no Express)
                    modules/payments/settlement.ts (exactly-once money confirmation)
Shared kernel       lib/ shared/ infrastructure/ config/   never import modules/
Adapters            providers/**              never import modules/
Data                Prisma client, called from services; a repository only where a query
                    is shared or dialect-specific (SQLite vs PostgreSQL)
```

**What landed on this branch:**
- `modules/disease/service.ts`;
- `modules/payments/settlement.ts`;
- `service.ts` as a sanctioned second public entry point;
- the shared-layer rule;
- **two ratchets** that only let the structure improve:
  - `route-data-access-ratchet.test.ts` caps direct `prisma.` calls per `routes.ts` at today's counts. It fails if a file grows, and fails if a file shrinks without its cap being lowered.
  - A structural gate stops a route from repeating `requireAuth` under a router-wide guard.

**Extraction order (each one PR, each lowering one cap):**
1. auth (session issuance and OTP flows already partly in `lib/otp.ts`);
2. payments intent and refund;
3. marketplace checkout;
4. services bookings;
5. admin.

### 6.3 Stack currency

Already current: Zod 4, Vitest 4, ESLint 9, TypeScript 5.7, Node 22.

**Express 4 → 5** and **Prisma 6 → 7** are each one migration PR under the dependency policy (`docs/DEPENDENCY_BACKLOG.md`), not a sweep:
- **Express 5:** async rejection handling makes the 106 `try { … } catch (e) { next(e) }` blocks removable. The code is ready for it: no regex-string routes, no `req.param`.
- **Prisma 7:** needs `package.json#prisma` → `prisma.config.ts` (Prisma already warns) and the driver-adapter decision.

---

## 7. Devil's advocate

The brief asked for a full redesign. The strongest argument against each part of that brief, and against this report's own recommendations:

**"Rebuild the backend on the latest stack."** The defects that mattered here were not caused by Express 4 or Prisma 6:
- a missing `WHERE consumedAt IS NULL`;
- a counter cleared one statement too early;
- a limiter keyed on the wrong identity;
- a DROP sent to the wrong server.

A rewrite would have reproduced most of them, discarded the decisions already encoded in ADR-0001…0025, the ratchets and the route matrix, and frozen feature work. The remediation plan's own verdict ("keep TS; no rewrite, microservices, GraphQL or K8s") stands. **Conclusion: renovate, don't rebuild.**

**"Microservices / event-driven."** One team, one Postgres, transactional money flows (claim + side effect + ledger in one transaction). Splitting would turn every one of those transactions into a saga, which is the outbox ADR-0025 the owner has not yet approved (DR-07). **Rejected.**

**"Add a repository layer over Prisma."** Prisma already is a typed data mapper. A repository per aggregate would double the surface without removing a defect. The useful version is narrower: services own transactions, and a repository exists only where a query is shared or must differ between SQLite and PostgreSQL. **Adopted in that narrower form.**

**"Upgrade Express and Prisma now, on this branch."** The project's dependency policy is one major per PR, for good reason: a combined sweep makes any regression unattributable. Both are recommended as separate branches (§6.3). **Not done here, deliberately.**

**"Build an MCP server or plugin for the team."** AGENTS.md §13 requires least privilege and explicit approval for any new MCP server or credential. Nothing in this audit needed one; a repo-local skill (§8) captures the workflow without granting anything. **Not built.**

**Against this report's own fixes:**

- **The per-address login ceiling punishes carrier-grade NAT.** It does, at exactly the level the global limiter already did for every caller without a token. That is every legitimate login. Only callers presenting a token see a change. The alternative (no ceiling) leaves password spraying bounded only by the number of accounts an attacker can register.
- **Refusing to cancel a paid booking removes a user action.** It replaces "cancel and lose the money" with "ask support for a refund, which cancels it". If self-service refunds for unstarted bookings are wanted, that is a product decision on top of this fix, not an argument against it.
- **Booking refunds were "not supported yet" on purpose.** The settlement code's own comment said the money "needs a refund decision", and no path existed to execute one. The new path uses the same permission, separation of duties and ledger entry as order refunds.
- **The Prisma ratchet will be gamed by moving calls to `tx.`.** `tx.` calls are deliberately not counted, so a whole transaction moves to a service as one unit. Splitting a transaction to dodge the count would show in review as a loss of atomicity.
- **Owner-gated items should just be fixed.** PAY-10 and AUTH-4 need schema changes across two migration chains, under §6's mirroring rule and a release-stabilisation policy. DOM-1, DOM-11, PAY-15, PAY-16 and PAY-17 change what users experience. The ledger (ADR-0024, DR-06) and outbox (ADR-0025, DR-07) are finance-gated. An auditor deciding those alone would be the failure mode this project's governance exists to prevent.

---

## 8. Remediation roadmap

| Wave | Content | Gate to exit |
|---|---|---|
| **0 — this branch** | §4 fixes, settlement/disease services, boundary rules, ratchets, repo skill | All gates green on SQLite and PostgreSQL |
| **1 — owner decisions (days)** | PLT-6 pin, PAY-10 schema, PLT-1 deploy order, DOM-11 policy, AUTH-7 transport | Decision recorded in `docs/decisions/`; PR per item |
| **2 — code, no decision needed** | AUTH-2, AUTH-5, AUTH-6, AUTH-12, PAY-11…14, PAY-18…24, DOM-2…9, AI-1, AI-2, AI-4, AI-6, PLT-4, PLT-5, PLT-10 | Test per finding; ratchet caps lowered |
| **3 — structure** | Service extraction in the §6.2 order; Express 5 PR; Prisma 7 PR | Each PR lowers its module's cap; no behaviour change in the contract fixture |
| **4 — gated platform work** | Ledger (DR-06), outbox (DR-07), PG-only (DR-01) | Owner/finance sign-off |

The repo-local skill `.claude/skills/backend-module-change/SKILL.md` encodes the workflow this audit used: test-first, service seams, generated artifacts, gates.

---

## 9. Verification receipt

See [`qa-evidence/receipts/2026-12-12-backend-audit.md`](../../qa-evidence/receipts/2026-12-12-backend-audit.md) for the commands, environments and outcomes of the final run on SQLite and PostgreSQL.

---

## Appendix A — rejected or downgraded

- **"busboy is an unreviewed dependency" (knip KNOWN entry):** resolved. It is now used, and its removal trigger was met.
- **AUTH-16 (`JWT_REFRESH_SECRET` unused):** Info, not a defect. It is documented as reserved, and refresh tokens are opaque by design.
- **AUTH-19 (forgot-password timing):** accepted risk already recorded under SEC-08. Not re-raised.
- **DOM-17 (regional managers see fleet-wide metrics):** plausible by design. Needs a product statement, not a fix.
- **PAY-25 (deletion vs withdrawal race on PG):** plausible only. No reproduction. Left open at Low.
