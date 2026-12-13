# AgroBridge backend audit and remediation — 2026-12-12

| | |
|---|---|
| Scope | `apps/api` end to end (HTTP surface, auth, money path, domain authorisation, AI/disease/storage, data layer, scripts, CI/deploy), plus the web code paths the fixes touch |
| Baseline | `fe8ba7e` (main at audit start) |
| Branch | `claude/sweet-bardeen-8pfvgl`; every fix commit test-first. Wave 1 `fe8ba7e` → `185c87d`; waves 2–3 → `cd11be8` |
| Method | Full gate baseline; five parallel read-only audits (auth, money, domain, AI/storage, platform); lead re-verification at file:line before any fix; red-then-green tests for every fix |
| Verdict | Sound core with **real money-path and auth defects**, now fixed where the fix is code: 75 finding IDs addressed across three waves (68 in full, 7 in part). The three High items still open (PAY-10, PLT-1, DOM-1) are **owner or deploy decisions**, not code the auditor should make alone |

---

## 1. Executive summary

AgroBridge's backend is better than most systems at this stage. It has documented decisions (ADR-0001…0025), a route × role matrix under a drift gate, a coverage ratchet, a lint-warning budget, an import-boundary gate, idempotent checkout and payment claims, and an AI layer that is honest about its own uncertainty. A "full redesign" would destroy more value than it creates (see §7).

It still had defects that matter, and the riskiest ones were on the paths the existing gates do not see:

- **Concurrency on one-time secrets.** A correct OTP/step-up code could be spent twice by two parallel requests, so one SMS code could authorise two withdrawals. Two parallel password resets with one code both landed.
- **Rate-limit bypasses by construction.** The global limiter keyed any `Bearer` string. Once that was fixed, it still keyed genuinely signed tokens per token, and every `/refresh` mints a new one. Either way, password spraying moved off the per-address ceiling.
- **Second-factor lockout that never locks.** The login failure counter was cleared after the password matched but *before* the TOTP check, so wrong TOTP codes never accumulated.
- **Stranded money.** A paid booking could be cancelled, and refunds refused every BOOKING payment.
- **A disaster-recovery drill that could drop production.** It vetted the scratch host, then ran `DROP DATABASE` on the source server.

Wave 1 fixed fifteen findings; waves 2 and 3 closed the rest of the code-owned list: **75 finding IDs in all, 68 in full and 7 in part** (AUTH-6, AUTH-12/PLT-3, AUTH-20, DOM-16, PAY-27, PLT-14; the rest of each is in §5). Each has a test written first and seen to fail, except four rows whose proof §4.2 names instead: a gate run (PLT-6), review of a comment-only change (AUTH-20), a YAML parse (PLT-8/9), an install simulation (PLT-11) and review of comment and doc corrections (AI-14, PLT-15). One (AI-3) was latent; it was fixed because it guards the AI honesty contract. The architectural seams landed behind gates that only let the codebase improve, and the direct-Prisma ratchet has since fallen from 182 calls in `routes.ts` files to 170. Every remaining finding is listed in §5 with evidence, a recommendation, and the owner who must decide it.

**What the owner must decide next (in order):**

1. **PAY-10 (product ownership).** Any DEALER can edit any product. The fix needs a schema column on three schema files and two migration chains, plus a decision on who owns existing rows.
2. **PLT-1 (deploy order).** Migrations run after the code that needs them is already serving. PLT-13 made the migration step fail loudly; ordering it before promotion is a deploy-workflow change (§11).
3. **DOM-1 → DOM-2 (territory scoping).** Territory scoping cannot work for farmers until the region mapping is decided (ODL-007); the unified fail-closed scope follows.
4. **DOM-11 (critical notifications).** Should CRITICAL notifications be mutable at all? The web currently offers the toggle.
5. **`TOTP_ENCRYPTION_KEY` (AUTH-18).** Set it in Vercel. Until then, TOTP secrets stay plaintext and production logs a startup warning. Setting a secret is an owner action (§11).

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

### 4.1 Wave 1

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

### 4.2 Waves 2 and 3

Same rule: test first, seen red, then green. **RED** means the new or changed test failed on the unfixed code; where the proof was something other than a test, the row says so.

| ID | Sev | Defect | Fix | Commit | Proof |
|---|---|---|---|---|---|
| PLT-10 | Low | Tests were never typechecked (8 errors in 4 files) | Errors fixed; `npm run typecheck` covers `tests/` | `4619688` | typecheck gate |
| PLT-6 | High | `engines.node` `>=22` let Vercel pick its newest major | `22.x`, and `check-versions.mjs` fails if `.nvmrc` disagrees | `e7d1d84` | gate run |
| AI-4 | Med | Redaction missed phone/NID numbers typed with separators | Separator-tolerant patterns | `50b3c77` | `ai-pii-redaction.test.ts` |
| AI-9 | Low | Bengali negators spelled with a hasanta never matched | Normalised before matching | `568c982` | `ai-retrieval-regression.test.ts` |
| AI-8 | Low | Provider health never returned to HEALTHY | Success after degradation records recovery | `0338a82` | `provider-health-recovery.test.ts` |
| PAY-21 | Low | A zero-paisa payment intent was accepted | 400 | `e75aa37` | `payment-intent-zero-amount.test.ts` |
| DOM-4 | Med | Retention deleted failed purge rows and answered 200 | Abandoned objects are named in the result, metered and alerted | `d60094d` | `retention-job.test.ts`, promtool |
| PLT-4 | Med | `.dockerignore` patterns matched the root only | `**/` patterns | `077876f` | `dockerignore-depth.test.ts` |
| PLT-5 | Med | `provision-postgres.mjs` would seed demo admins into any database | Non-local target refused unless named | `28e9bb9` | `provision-postgres-target.test.ts` |
| PAY-11 | Med | SSLCommerz in sandbox mode never opened a session | Branch on provider, not mode | `78b4da8` | `payments-gateway-session.test.ts` |
| DOM-7 | Med | Unbounded weather cache | Bounded; expired first, then LRU | `fa8aa83` | `weather-cache-bound.test.ts` |
| AI-11 / AI-12 | Low | Prune ignored `UPLOAD_BASE_DIR`; local storage accepted keys escaping its base | Containment check; prune reads the configured base | `7639537` | `storage-local-containment.test.ts`, `prune-uploads-base-dir.test.ts` |
| PAY-20 | Low | Order totals past int32 overflowed into a 500 | Refused at the single-payment cap | `a0f583a` | `checkout-total-cap.test.ts` |
| PAY-23 | Low | A withdrawn product reported "insufficient stock" | "unavailable" | `cce46c9` | `checkout-inactive-product.test.ts` |
| DOM-19 | Low | OpenWeather daily humidity/wind came from the first 3-hour slot | Mean humidity, peak wind | `fcd5414` | `weather-adapter-fixtures.test.ts` |
| AI-10 | Low | An agronomist review was notified as AI/INFO | Typed as a human review, never an AI diagnosis | `3edf728` | `journey-weather-ai-disease.test.ts` |
| PAY-14 | Med | `PAYMENT_NOT_PAYABLE` still told the payer "payment successful" | Distinct notification, metric and alert; audit in the transaction | `2d2b31f` | `payment-not-payable-signal.test.ts` |
| AI-2 | Med | Every failure kept its full budget reservation | Provider HTTP refusals (unbilled) release it; timeouts and refused 200s keep it | `d28257f` | `ai-budget-release-unbilled.test.ts` |
| AI-1 / AI-6 | Med | JPEG trailers, IPTC, COM and MPF survived stripping; WebP RIFF size and VP8X flags were stale | Stripped; RIFF/VP8X rewritten | `0375a69`, `86f542a` | `image-metadata-trailers.test.ts` |
| AUTH-20 (part) | Info | Session-cookie comments claimed base64url tokens and Secure everywhere | Comments match the code | `5e154a6` | review |
| AUTH-9 | Low | A cookie-only logout answered 401 | Revokes the session with the CSRF pair | `f3b7a3a` | `auth-cookie-session.test.ts` |
| AUTH-17 | Low | Data export omitted withdrawals, sessions, cart, AI usage, analytics; deletion kept `totpSecret` | Export complete; deletion clears TOTP | `b0fada8` | `auth-export.test.ts`, `auth-deletion-completion.test.ts` |
| DOM-6 / DOM-8 / DOM-9 | Med | Unbounded analytics props, admin `groupBy`, org lists | Bounds and caps | `33c32db`, `0e1aaa7` | `unbounded-reads.test.ts`, `org-list-caps.test.ts` |
| PAY-18 | Low | A body `clientRequestId` on a payment intent was stripped, so retries superseded | Replays | `e8e8311` | `idempotency-key.test.ts` |
| PAY-22 | Low | Float arithmetic on procurement and per-bigha prices | Exact integer paisa | `f610a08` | `procurement-exact-money.test.ts` |
| PAY-26 | Low | `findFirst` on a non-unique provider `userId` | Scoped to all of the account's provider rows | `7141abd` | `booking-and-procurement-scope.test.ts` |
| PAY-13 | Med | Booking transitions left live intents; an intent did not re-claim its purpose in the transaction | Every transition voids; re-claim inside the tx | `7c1ce9b` | `order-cancel-payment-race.test.ts` |
| PAY-12 | Med | Money captured on a voided intent was unrepresentable | `CAPTURED_UNAPPLIED`, refundable; envelopes carry status | `a0694e5`, `96a57ce` | `payments-integrity.test.ts`, `payments-webhook-not-claimable.test.ts` |
| AUTH-2 | Med | Reset codes reissued per ip+phone reset the cap | Per-account hourly cap whatever the address | `417f5b6` | `password-reset.test.ts` |
| DOM-16 (part) | Low | Last org ADMIN removable; non-members could probe org ids (403 vs 404) | 409; uniform 404. Consent to being added stays a product decision | `d7864c8` | `org-membership-guards.test.ts` |
| DOM-3 | Med | Farm ↔ org link irreversible; members could not leave | Unlink and leave, audited; removal unlinks the member's farms. No web UI yet | `0e3384c` | `org-unlink-and-leave.test.ts` |
| AUTH-6 (part) | Med | Claim and successor issue not one transaction; a racing tab revoked every session | One transaction; a replay within 30 s answers 401 without revoking the family. Full token families need a schema change | `44adf24` | `auth-session-integrity.test.ts` |
| AI-5 | Med | No per-account share of the monthly AI budget | Per-account share | `0fccd9b` | `ai-user-budget-share.test.ts` |
| DOM-15 | Low | Plot area check and write raced; stages could move backwards; a farm could shrink below its plots | Locked transaction; forward-only stages; shrink refused | `b65b282` | `farm-area-and-stage-rules.test.ts` (PG: red 2/3 runs before, green 3/3 after) |
| DOM-14 | Low | Farm events and farm lists disagreed with the capability table | Both follow `assertFarmAccess` / membership | `f3f245c` | `farm-capability-consistency.test.ts` |
| AUTH-13 | Low | One Redis connection per limiter | One per URL | `61c3b2b` | `rate-limit-redis.test.ts` |
| DOM-13 | Low | Capped lists with no way past the cap | Keyset cursor in `X-Next-Cursor` (plots, farm events, notifications) | `588603c` | `cursor-paging.test.ts` |
| AUTH-5 | Med | TOTP enrol needed only an access token; factor changes kept other sessions | Enrol needs SMS step-up; activate/disable revoke other sessions. Web updated | `a87eb5d` | `totp-enrol-step-up.test.ts`, `Settings.test.tsx` |
| AUTH-4 | Med | A TOTP code was accepted twice within its window | `totpLastStep` claimed with a conditional update (schema + both chains) | `6aba0d5` | `totp-replay.test.ts` |
| PLT-12 | Low | No idempotency on bookings and crop offers | `clientRequestId` + `@@unique([userId, clientRequestId])`; replay 200 without a second notification. Web sends a per-attempt key | `060e6a0` | `booking-procurement-idempotency.test.ts`, `Services.test.tsx` |
| PLT-7 | Low | Retention scanned unindexed columns in one unbounded delete; wallet reconciliation was N+1 | Indexes; batched deletes; three grouped queries | `a169da3` | `retention-batching.test.ts` |
| DOM-5 | Med | MARK_PAID overwrote the approver; money audit purged at 180 days | `paidBy`/`paidAt`; audit written in the tx; money-path audit exempt from retention | `6ed4f46` | `withdrawal-approver-record.test.ts` |
| PLT-13 | Low | `deploy-migrations.mjs` treated any probe error as "nothing recorded" | Only `42P01` on `_prisma_migrations` counts; everything else aborts with exit 1 | `1be5aa6` | `deploy-migrations-errors.test.ts`; run against PG 16 |
| PLT-8 / PLT-9 | Low | CI attested on PRs with an unused `packages: write`; compose smoke and ZAP ran against an unmigrated DB | Attest on `main` pushes only; a `migrate` compose service gates `api`; smoke asserts `/ready` reports the newest migration | `0120626` | YAML parse only — **not run under Docker** |
| AUTH-18 | Low | TOTP secrets stored in plaintext | AES-256-GCM sealing when `TOTP_ENCRYPTION_KEY` is set; legacy rows re-sealed on next accepted code. Production warns, does not fail, without the key | `c503d7c` | `totp-secret-at-rest.test.ts` |
| AUTH-12 / PLT-3 (part) | Med | An unset `NODE_ENV` waived limiters and exposed raw errors | Both waivers need `NODE_ENV=development` set explicitly. Secure cookies and production boot guards still key on `production`, which Vercel, the image and both compose files set | `e639886` | `node-env-explicit-waivers.test.ts` |
| PLT-11 | Low | `dotenv` (a devDependency) imported at runtime; runtime image installed the web tree | `process.loadEnvFile()`; image installs the API workspace only (172 → 157 packages, 285 → 219 MB) | `6c991ba` | install simulated; image not built (no Docker) |
| PAY-27 (part) | Low | `refNo()` stamped the server's local date; on a UTC host a Dhaka order before 06:00 carried the previous day | Asia/Dhaka calendar day, explicitly | `cd11be8` | `ref-no-and-shim-headers.test.ts` |
| PLT-14 (part) | Info | Two `lib/` shim headers cited a `../../` path that does not exist | Headers fixed; a test pins each header to its export target | `cd11be8` | same |
| AI-14 | Info | DEF-09 comment promised a sandbox fallback the caller never had; the SEC-11 citations and the `local.ts` MIME comment were already accurate on re-check | Comment states the real 502 mapping | `cd11be8` | review |
| PLT-15 | Info | AGENTS.md listed Lighthouse CI and version 1.4.1; `deployment.md` said Node 22+ / npm 10+ | Corrected (`185c87d`, `cd11be8`) | `185c87d`, `cd11be8` | `claims-check`, review |

---

## 5. Open findings

Ordered by severity, then by how cheaply the fix lands. **Owner** names who has to decide; "code" means an engineer can land it without a product or ops decision.

### 5.1 High

| ID | Status | Evidence | Why it matters | Recommendation | Owner |
|---|---|---|---|---|---|
| PAY-10 | verified | `prisma/schema.prisma` `model Product` has no owner; `marketplace/routes.ts` updates by id under `products:manage`, which DEALER holds | Any dealer can reprice or zero the stock of any other dealer's product | Add `Product.ownerId` (nullable for platform stock) to all three schema files and both migration chains; scope DEALER writes to own rows; admins unscoped | DB engineer + Security reviewer (schema change and backfill decision) |
| PLT-1 | reported | Deploy workflow builds and promotes before `deploy-migrations.mjs` runs | A release that needs a new column serves errors until someone migrates | Expand/contract migrations, applied before promotion, as a gated step. PLT-13 already makes the step fail closed | DevOps (deploy workflow, §11) |
| DOM-1 | reported | Territory scoping reads `User.region`; farmers never get one | Regional managers see nothing (fail-closed paths) or everything (fail-open paths, DOM-2) | Decide the district → region mapping (ODL-007), then derive region at write time | Product owner |

### 5.2 Medium

| ID | Status | Evidence | Recommendation | Owner |
|---|---|---|---|---|
| AUTH-7 | reported | Cross-site production: `ab_csrf` is unreadable to the web origin, and `/refresh` still returns the token in the body | Decide one transport (same-site API domain or body tokens) and remove the other | Architect |
| AUTH-6 (rest) | reported | Reuse beyond the 30 s grace window still revokes every session, not one family | `RefreshToken.familyId`; revoke the family only — schema change | code + DB |
| PAY-15 | reported | Refunds never restock | Policy: offline fulfilment may have shipped — decide per state | Product owner |
| PAY-16 | reported | Membership purchases overwrite or stack tiers; BRONZE is purchasable (zero-paisa intents are now refused, PAY-21) | Define upgrade/renewal rules | Product owner |
| PAY-17 | reported | Procurement payout amounts are self-declared; QC never measures | QC records measured weight/grade; payout derives from it | Product owner |
| DOM-2 | reported | Three hand-rolled territory scopes disagree for a region-less manager | One `lib/territory.ts` scope, fail-closed, used everywhere | code (after DOM-1) |
| DOM-11 | verified | CRITICAL notifications can be muted; `bypassPrefs` has no caller | Either always deliver CRITICAL (and drop the toggle) or keep the in-app record and mute only the alert | Product owner |
| DOM-5 (rest) | verified | Approver and payer are now recorded apart, but one person may still do both | Enforce payer ≠ approver if finance wants it | Finance owner |
| AUTH-18 (rest) | verified | Sealing is inert until `TOTP_ENCRYPTION_KEY` is set; rotating the key strands sealed secrets (documented) | Set the key in Vercel; key rotation with dual-key read if ever needed | Owner (secret, §11) |

### 5.3 Low and Info

- **Money:** PAY-24 (BANK destination stored as a masked phone; needs a bank-details schema), PAY-25 (deletion vs withdrawal race on PG; plausible only, no reproduction).
- **Domain:** DOM-16 (rest: adding a user to an org without their consent), web UI for DOM-3's unlink/leave endpoints.
- **Structure:** remaining service extractions (§6.2): every `routes.ts` with a non-zero ratchet budget.
- **Info / slop still open:** PAY-27 (rest: `PENDING` orders accepted as payable though checkout creates `CONFIRMED`; dead sandbox-provider methods; harmless, kept to avoid churn on the money path). PLT-14 (rest: the `lib/*` shims themselves, 159 importers, and the duplicate route-matrix and ERD generators; retiring them is a mechanical PR). LEAD-8: Vercel's default 4.5 MB request-body limit sits under the API's documented 8 MB image limit; either raise it on Vercel (beta, §11) or lower the documented limit.
- **Process (resolved 2026-12-13):** four branch commit headers exceeded commitlint's 100-character limit. With the owner's approval they were reworded and the branch force-pushed with lease; the trees are byte-identical, every hash from `7639537` on changed, and the hashes cited here were updated.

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
- `auth/routes.ts` carried 27 direct Prisma calls at baseline (23 now).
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
| **0 — this branch** | §4.1 fixes, settlement/disease services, boundary rules, ratchets, repo skill | **Done** |
| **1 — owner decisions (days)** | PAY-10 schema, PLT-1 deploy order, DOM-11 policy, AUTH-7 transport, `TOTP_ENCRYPTION_KEY`; PLT-6 is done | Decision recorded in `docs/decisions/`; PR per item |
| **2 — code, no decision needed** | Every code-owned item in §4.2 | **Done** on this branch; DOM-2 waits on DOM-1, AUTH-6 families and PAY-24 on schema decisions |
| **3 — structure** | Service extraction in the §6.2 order; Express 5 PR; Prisma 7 PR | Each PR lowers its module's cap; no behaviour change in the contract fixture |
| **4 — gated platform work** | Ledger (DR-06), outbox (DR-07), PG-only (DR-01) | Owner/finance sign-off |

The repo-local skill `.claude/skills/backend-module-change/SKILL.md` encodes the workflow this audit used: test-first, service seams, generated artifacts, gates.

---

## 9. Verification receipt

- Wave 1: [`qa-evidence/receipts/2026-12-12-backend-audit.md`](../../qa-evidence/receipts/2026-12-12-backend-audit.md).
- Waves 2–3: [`qa-evidence/receipts/2026-12-12-backend-audit-wave2.md`](../../qa-evidence/receipts/2026-12-12-backend-audit-wave2.md).

Each records the commands, environments and outcomes of its final run on SQLite and PostgreSQL.

---

## Appendix A — rejected or downgraded

- **"busboy is an unreviewed dependency" (knip KNOWN entry):** resolved. It is now used, and its removal trigger was met.
- **AUTH-16 (`JWT_REFRESH_SECRET` unused):** Info, not a defect. It is documented as reserved, and refresh tokens are opaque by design.
- **AUTH-19 (forgot-password timing):** accepted risk already recorded under SEC-08. Not re-raised.
- **DOM-17 (regional managers see fleet-wide metrics):** plausible by design. Needs a product statement, not a fix.
- **PAY-25 (deletion vs withdrawal race on PG):** plausible only. No reproduction. Left open at Low (§5.3).
