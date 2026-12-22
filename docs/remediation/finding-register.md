# Finding register — 2026-11-21 audit (v1.4.3)

Verbatim copy of Appendix A of *AgroBridge-Remediation-Master-Prompt-v1.0.md* (the corrected finding
register from the cross-checked audit). Work-package mapping and current status live in
`docs/remediation/PROGRESS.md`. `*` = severity rises to High at the live-payments gate (ADR-0013 trigger).

| ID | Sev | Finding | WP |
|---|---|---|---|
| ARC-01 | High | Route files mix HTTP, rules and Prisma (god modules) | 16 |
| ARC-02 | Medium | Dual-dialect schema: 3 files, 2 chains (ADR-0004) | 15b (DR-01) |
| ARC-03 | Low | No shared contracts package; types are fixture-guarded | 19 |
| ARC-04 | Medium | No async boundary; side effects inline (ADR-0010) | 18 |
| ARC-05 | Medium | Audit narratives in code comments | QW-08 |
| ARC-06 | Low | Roles/permissions declared without routes | 20 |
| ARC-07 | Medium | Multi-tenancy over-claimed in docs | 29, QW-03 |
| SEC-01 | High | Refresh throttled per IP; a 429 logs users out | 01 |
| SEC-02 | Medium* | Tokens in `localStorage` (ADR-0003) | 08 |
| SEC-03 | Medium | OTP attempts non-atomic; raw-phone limiter key; shared pepper | 06 |
| SEC-04 | Medium* | No MFA/step-up (ADR-0013) | 14 |
| SEC-05 | Medium | Callback URL from `Host` when `API_PUBLIC_URL` unset | 07 |
| SEC-06 | Medium | Hand-rolled multipart; PNG/WebP metadata kept | 23 |
| SEC-07 | Medium | Rate limits per instance without Redis; fails open | 05 |
| SEC-08 | Low | "Neutral" registration response is distinguishable | QW-02 |
| SEC-09 | Low | One HS256 secret, no `kid`/rotation overlap | 25 |
| SEC-10 | Low | PII in audit metadata | QW-01 |
| SEC-11 | Low | bcryptjs; length-only password policy | backlog |
| SEC-12 | Low | Android hardening (minify, FileProvider, integrity) | QW-07 |
| DAT-01 | High | String "enums" unconstrained; drift (`REFUNDED`, `DELETED`) | 15a |
| DAT-02 | Medium | 32-bit money columns | QW-05, 17 |
| DAT-03 | Medium | JSON stored as strings | 15b |
| DAT-04 | Medium | Polymorphic refs without FKs; ledger `userId` has no FK | 15a, 17 |
| DAT-05 | Medium | Audit log mutable | 30 |
| DAT-06 | High | Backup/PITR/DR unproven | 13 |
| DAT-07 | Low | Growth tables unpartitioned | 33 |
| DAT-08 | Low | Geo as floats | backlog |
| DAT-09 | Low | Forward-only migrations without a playbook | 15a |
| PAY-01 | High | Gateway signature unproven; tests circular | 03 |
| PAY-02 | High | Single-entry ledger; refund debits buyer; manual payouts | 17 |
| PAY-03 | Medium | Webhook shares the global IP limiter | 03 |
| PAY-04 | Medium | Locking idiom relies on a no-op `UPDATE` | 17 |
| PAY-05 | Medium | No fulfilment workflow | 20 |
| PAY-06 | High | Buyer can hard-delete a `PAID` order | 02 |
| PAY-07 | Low | `SSLCOMMERZ_SANDBOX` is a free string | QW-04 |
| API-01 | Low | No OpenAPI (deferred by ADR-0021) | 19 |
| API-02 | Low | Offset pagination | backlog |
| API-03 | Low | No deprecation/sunset policy | 19 |
| REL-01 | Medium | Client↔API round trip to `iad1` for Bangladesh users | 09 |
| REL-02 | Low | Auth status read per request (cheap when co-located) | 22 |
| REL-03 | Medium | Serverless cold starts / pool contract | 25 |
| REL-04 | Medium | No back-pressure for slow dependencies | 18 |
| REL-05 | Medium | Cron inside HTTP functions; no lock or missed-run alert | 18 |
| REL-06 | Low | Single region, no failover | 25 |
| TST-01 | Medium | Circular payment tests | 03 |
| TST-02 | Medium | Web coverage modest; two shells at 0 % | 32 |
| TST-03 | Medium | SQLite-first default suite | 15b, 32 |
| TST-04 | Low | No mutation/fuzz/pentest | 31, 32 |
| TST-05 | Low | Hand-written counts drift | QW-06 |
| OPS-01 | Medium | Two deployment paths (Compose scaffold never run) | 25 |
| OPS-02 | Medium | No IaC or secrets manager | 25 |
| OPS-03 | Medium | Zero required approvals; CODEOWNERS unenforced | 26 |
| OPS-04 | Low | `ci.yml` is 1,047 lines | backlog |
| OPS-05 | Low | nginx master runs as root; no canary | backlog |
| OPS-06 | Low | `dev` script portability; untyped `.mjs` scripts | backlog |
| OBS-01 | High | No alert sink or on-call | 10 |
| OBS-02 | Medium | No error tracking or tracing backend | 10, 24 |
| OBS-03 | Medium | SLOs unadopted; DR unverified | 13, 24 |
| OBS-04 | Low | Monitoring stack exists only in the Docker topology | 25 |
| CLI-01 | High (product) | No offline reads (ADR-0008/0009) | 21 |
| CLI-02 | Medium | Capacitor wrapper: no secure storage, FCM, background sync | 08, 28 |
| CLI-03 | Low | Large `ui.tsx`/`i18n.ts` (data layer is deliberate, ADR-0002) | backlog |
| CLI-04 | Low | Toolchain drift (ESLint 8, React 18, Tailwind 3) | 34 |
| CLI-05 | Low | No Bangla voice / icon-first flows | 27 |
| AIG-01 | High | KB entirely unsourced (7 entries, all `UNSOURCED`; corrected 2026-12-21 — was misstated as 8) | 11 |
| AIG-02 | High (product) | No disease classifier or reviewer UI | 27 |
| AIG-03 | Medium | Keyword retrieval over 7 entries (corrected 2026-12-21) | 27 |
| AIG-04 | Medium | Governance gaps (eval gates, PII coverage, DPIA) | 11, 27, 31 |
| AIG-05 | Info | Hosted-LLM path not activated | 27 |
| CMP-01 | High | Deletion guard inconsistent with the order lifecycle | 02 |
| CMP-02 | Medium | Legal documents await counsel; no production domain | OA-08 |
| CMP-03 | Medium | MIT licence on a proprietary product | 12 |
| CMP-04 | Low | No Bangladesh regulatory mapping or DPIA | 31 |
| PRC-01 | High | Bus factor 1; zero required approvals | 26 |
| PRC-02 | Medium | Documentation volume and drift; unverifiable citations | QW-03 |

## Master-plan findings (2026-12-17)

From `docs/remediation/master-plan-2026-12-17.md` §6 (evidence, line references and `Check` class
there; Appendix B maps overlaps with the register above). Execution: `docs/plans/master-execution-2026-12-21.md`.
Status vocabulary: `OPEN` · `IN-PROGRESS` · `GUARD-DONE` (behaviour guarded, final WP still open) ·
`DONE` · `BLOCKED-OWNER` · `BLOCKED-ENVIRONMENT`. Every status here is re-checked against HEAD before
its fix lands; a finding that does not reproduce is marked `NOT REPRODUCED` with the attempt attached.

| ID | Sev | Finding (short) | Master-plan WP | Status 2026-12-21 |
|---|---|---|---|---|
| MP-PRD-01 | P1 | Fixture weather served as live in production; advisories derived from it | WP-1.2 guard, WP-4.1 final | GUARD-DONE on `wp/1.2-product-truth-guards` (re-verification in the 2026-12-21 execution) |
| MP-PRD-02 | P1 | "AI Agro Agent" over 7 hard-coded, all-unsourced entries incl. urea/pesticide doses | WP-1.2 guard, WP-4.3 final | GUARD-DONE on `wp/1.2-product-truth-guards` (same re-verification) |
| MP-PRD-03 | P1 | Registration issues tokens with `phoneVerified: false`; anyone can claim any number | WP-1.5 (D-16), WP-4.2 | GUARD-DONE (REGISTRATION_MODE implemented; default `open` pending D-16) |
| MP-PRD-04 | P2 | Disease intake only; no classifier, no reviewer queue UI | WP-1.2 claims, WP-4.4 | PARTIALLY VERIFIED (claims done in WP-1.2; reviewer queue WP-4.4 BLOCKED-OWNER) |
| MP-PRD-05 | P2 | Sandbox payments in production behind one flag | WP-0.2, WP-4.5 | BLOCKED-OWNER (probe) |
| MP-PRD-06 | P0? | Demo accounts with public password `Demo@1234` may exist in production DB | WP-0.2 | BLOCKED-OWNER (one read-only query) |
| MP-PRD-07 | P3 | Public claims exceed what ships | WP-0.6, WP-1.2 | IN-PROGRESS |
| MP-SEC-01 | P2 | Cookie session hardening inert cross-site; refresh token in JS-readable storage | WP-1.3 | PARTIALLY VERIFIED (origin-policy transport + memory-only client done and unit/integration-tested 2026-12-22; production-topology verification needs WP-1.4 previews) |
| MP-SEC-02 | P2 | Rate limits per serverless instance; fail open without Redis | WP-1.6 | PARTIALLY VERIFIED (Redis wiring verified in WP-05; OTP DB caps added 2026-12-22; Redis provisioning BLOCKED-OWNER D-24) |
| MP-SEC-03 | P2 | TOTP secrets stored in plaintext | WP-1.5 | DONE (sealed at rest when TOTP_ENCRYPTION_KEY set; seal script added 2026-12-22; setting the key in production is the remaining owner action) |
| MP-SEC-04 | P3 | TOTP replayable within ±1 step | WP-1.5 | DONE (verified already present in code 2026-12-22: totpLastStep atomic claim + tests) |
| MP-SEC-05 | P3 | 72-character cap vs bcrypt 72-byte truncation; login schema uncapped | WP-1.5 interim, WP-2.7 final | GUARD-DONE (72-byte cap + login max 2026-12-22; Argon2id final in WP-2.7) |
| MP-SEC-06 | P3 | Hard 15-min lock keyed by phone = anyone can lock out any farmer | WP-1.5 | DONE (progressive back-off 2026-12-22) |
| MP-SEC-07 | P2 | Vite dev/preview on `0.0.0.0` + `cors: true` with critical advisory | WP-1.1 | DONE (loopback default, blanket CORS removed 2026-12-21) |
| MP-SEC-08 | P2 | Production `npm audit` gate failing (`semver` via `jsonwebtoken`) | WP-1.1 | DONE (production audit 0 findings; critical dev-only cross-spawn forced fixed) |
| MP-SEC-09 | P3 | One root secret feeds OTP pepper + throttle salt via HKDF | WP-2.7 | OPEN |
| MP-SEC-10 | P3 | Hand-rolled TOTP/multipart/image strippers parse untrusted bytes | WP-2.7, WP-3.5 | OPEN |
| MP-SEC-11 | P4 | OTP hash compared with `!==`, not constant-time | WP-1.5 | DONE (timingSafeEqual 2026-12-22) |
| MP-SEC-12 | P4 | `/ready` unauthenticated, unthrottled, DB ping per call | WP-1.6 | DONE (/ready 5s ping cache + 60/min limiter 2026-12-22) |
| MP-SEC-13 | P4 | Generic Capacitor `https://localhost` in credentialed CORS list | WP-1.3 | PARTIALLY VERIFIED (NATIVE_APP_ORIGINS replaces the generic origin assumption 2026-12-22; deployed WEB_ORIGIN update is an owner env change) |
| MP-SEC-14 | P3 | No external penetration test ever run | WP-5.4 | BLOCKED-OWNER |
| MP-SEC-15 | P4 | CSP `style-src 'unsafe-inline'` possibly unnecessary | WP-5.4 | OPEN |
| MP-SEC-16 | P3 | Full IPv6 in limiter keys; /64 rotation bypasses per-IP limits | WP-1.6 | DONE (ipKeyGenerator /56 masking 2026-12-22) |
| MP-DATA-01 | P2 | Dual-dialect SQLite/PostgreSQL; free-string statuses; DR-01 open | WP-2.2, WP-3.6 | BLOCKED-OWNER (D-01) |
| MP-DATA-02 | P3 | Third schema copy `schema.postgresql.prisma` | WP-2.2 | OPEN |
| MP-DATA-03 | P3 | Upload bytes in PostgreSQL (`StoredObject.data`) | WP-3.5 | BLOCKED-OWNER (D-04) |
| MP-DATA-04 | P2 | Single-entry money; mutable balance, no balancing constraint | WP-3.3 | BLOCKED-OWNER (D-30) |
| MP-DATA-05 | P3 | Restore drill is an app-level JSON copy, not PITR/`pg_dump` | WP-5.2 | OPEN |
| MP-DATA-06 | P4 | Local compose PostgreSQL 16 vs 17 in CI/prod | WP-2.2 | OPEN |
| MP-DATA-07 | P3 | Prisma 6 Rust engine: `binaryTargets`, patch script, postinstall | WP-2.3 | OPEN |
| MP-DATA-08 | P3 | Side effects inline; ADR-0025 outbox proposed only | WP-3.4 | BLOCKED-OWNER (D-03) |
| MP-PAY-01 | P3 | Payment logic in 1,094-line route file; webhook imports from routes | WP-3.1 | OPEN |
| MP-AI-01 | P3 | KB is TypeScript source; no review workflow; keyword-only retrieval | WP-4.3 | BLOCKED-OWNER (agronomists) |
| MP-AI-02 | P4 | Hosted-model default hard-coded to 2024-era model id | WP-4.3 | OPEN |
| MP-AI-03 | P3 | No faithfulness evaluation for hosted path; tiny Bangla eval set | WP-4.3 | OPEN |
| MP-ARCH-01 | P3 | God route modules (auth/payments/marketplace/farms) | WP-3.1 | OPEN (WP-16 seams partially landed) |
| MP-ARCH-02 | P4 | Six `lib/` re-export shims; boundary laundered via `lib/membership.ts` | WP-3.2 | PARTIALLY VERIFIED (shims deleted, canonical imports, depcruise gate 2026-12-22; index.ts entries exist where cross-imported) |
| MP-ARCH-03 | P3 | Instance-local state (limiters, weather cache, bcrypt pool, prom registry) | WP-1.6/2.3/2.7/5.1 | OPEN |
| MP-ARCH-04 | P3 | Express 4 maintenance; 94 `next(e)` blocks; `req.query` assignment | WP-2.6 | OPEN |
| MP-ARCH-05 | P4 | No formatter configured | WP-2.5 | OPEN |
| MP-ARCH-06 | P3 | `noUncheckedIndexedAccess` off (forbidden by old AGENTS.md) | WP-2.4 | OPEN |
| MP-ARCH-07 | P4 | Hand-rolled infra (circuit breaker, data layer, i18n) | D-20 | OPEN (accepted today) |
| MP-ARCH-08 | P4 | Router repeats wrapper chain on 12 routes | WP-2.8 | OPEN |
| MP-WEB-01 | P2 | UI freeze has no pixel gate; screenshot suite silently disabled | WP-0.3 | BLOCKED-ENVIRONMENT (Docker) |
| MP-WEB-02 | P3 | React 18 / router 7 / Vite 6 / framer-motion 13 behind | WP-2.8 | OPEN |
| MP-WEB-03 | P2 | No explicit `build.target`/browserslist; upgrades can drop old WebViews | WP-2.8 (D-15) | OPEN |
| MP-WEB-04 | P3 | Web tests/e2e never type-checked | WP-0.4 | DONE (web tests type-checked 2026-12-21) |
| MP-WEB-05 | P4 | `vite-plugin-pwa` imported/installed but unused; drags vulnerable subtree | WP-1.1 | DONE (vite-plugin-pwa removed 2026-12-21) |
| MP-WEB-06 | P4 | Kill switch calls non-existent `self.registration.getRegistrations()` | WP-1.1 | DONE (kill-switch fix + test 2026-12-21) |
| MP-WEB-07 | P3 | API accepts 8 MB uploads; Vercel rejects bodies over 4.5 MB | WP-1.7 | DONE (4MB ceiling both sides + tests 2026-12-21) |
| MP-WEB-08 | P3 | Entry bundle large; `offlineQueue` dynamic import ineffective | WP-6.1 | PARTIALLY VERIFIED (offlineQueue truly lazy 2026-12-22, entry −5.2kB raw; re-measure after Phase 2) |
| MP-WEB-09 | P2 | No crash reporting on web/API/Android | WP-1.8 | PARTIALLY VERIFIED (redaction helper + test done 2026-12-22; Sentry activation BLOCKED-OWNER D-21) |
| MP-WEB-10 | P4 | Profile object (`ab_session`) in `localStorage` | WP-1.3 | DONE (ab_session removed 2026-12-22) |
| MP-MOB-01 | P3 | Release builds without R8 shrinking/obfuscation | WP-2.9 | BLOCKED-OWNER (device verification) |
| MP-MOB-02 | P3 | Refresh tokens in WebView JS storage; no Keystore plugin | WP-1.3 | PARTIALLY VERIFIED (memory-only tokens; Keystore plugin BLOCKED-OWNER) |
| MP-MOB-03 | P4 | Dependabot lacks Gradle ecosystem | WP-5.5 | DONE (gradle Dependabot 2026-12-22) |
| MP-MOB-04 | P4 | Capacitor 8.5.2 → 8.7.1 patch step; 9.x gated | WP-1.1, WP-2.9 | PARTIALLY VERIFIED (8.7.1 shipped 2026-12-21; Capacitor 9 in WP-2.9) |
| MP-TEST-01 | P3 | No test-inventory ratchet; a suite vanished silently once | WP-0.4 | DONE (inventory ratchet live in CI 2026-12-21) |
| MP-TEST-02 | P3 | Backend tests default to SQLite; production is PostgreSQL | WP-2.2 | OPEN |
| MP-TEST-03 | P4 | Expected-error tests print full stack traces | WP-0.4 | OPEN |
| MP-TEST-04 | P3 | No test runs the production topology (same-origin e2e only) | WP-1.3, WP-1.4 | PARTIALLY VERIFIED (transport-origin integration tests 2026-12-22; prod-topology Playwright BLOCKED-ENVIRONMENT) |
| MP-DEP-01 | P2 | EOL toolchain: ESLint 8 (web) / 9 (API); Node 22 EOL 2027-04-30 | WP-2.1, WP-2.5 | OPEN |
| MP-DEP-02 | P2 | Open `engines.node` range → Vercel may build on untested Node 26 | WP-0.2, WP-2.1 | BLOCKED-OWNER (build-log check) |
| MP-DEP-03 | P3 | Majors behind across the stack | Phase 2 | OPEN |
| MP-DEP-04 | P3 | Prisma `latest` dist-tag is an RC — install trap | §3.3, WP-2.3 | OPEN |
| MP-DEP-05 | P4 | TypeScript 7 out but `typescript-eslint` supports `<6.1.0` | WP-2.4 | OPEN |
| MP-DEP-06 | P4 | Two licence gates, two policies | WP-5.5 | OPEN |
| MP-DEP-07 | P4 | Root `test` API-only; `dev` orphans processes; API has no `lint` script | WP-2.5 | OPEN |
| MP-CICD-01 | P2 | Previews not isolated; preview web pins production API | WP-1.4 | BLOCKED-OWNER (Neon–Vercel integration) |
| MP-CICD-02 | P2 | Staging workflow never ran; no pre-production environment | WP-1.4 | BLOCKED-OWNER |
| MP-CICD-03 | P2 | No rollback runbook or rehearsal | WP-5.2 | PARTIALLY VERIFIED (rollback runbook written 2026-12-22; rehearsal BLOCKED-ENVIRONMENT until staging exists) |
| MP-CICD-04 | P3 | Five CI jobs not required checks; approvals 0 | WP-5.5 | BLOCKED-OWNER (ruleset) |
| MP-CICD-05 | P4 | `ci.yml` ~1,058 lines repeating setup blocks | WP-5.5 | OPEN |
| MP-CICD-06 | P4 | Two Vercel configs duplicating headers | WP-1.4 | BLOCKED-OWNER |
| MP-OPS-01 | P2 | No alert sink, no paging | WP-1.8, WP-5.1 | BLOCKED-OWNER (D-21) |
| MP-OPS-02 | P3 | `/metrics` per-instance on serverless; `prom-client` deprecated | WP-5.1 | OPEN |
| MP-OPS-03 | P3 | API in `iad1` for Bangladesh users; region unpinned, DR-11 pending | WP-3.7 | BLOCKED-OWNER (D-17) |
| MP-OPS-04 | P3 | Two deployment topologies maintained and drifting | WP-5.6 | OPEN |
| MP-OPS-05 | P4 | `/health` reports neither runtime nor region | WP-2.1 | OPEN |
| MP-OPS-06 | P2 | Production DB on Neon free tier; Vercel plan unconfirmed | WP-0.2 (D-25) | BLOCKED-OWNER |
| MP-GOV-01 | P2 | Bangladesh PDPO 2025 unaddressed anywhere | WP-5.3 | PARTIALLY VERIFIED (PDPO data map written 2026-12-22; counsel mapping BLOCKED-OWNER) |
| MP-GOV-02 | P3 | Solo maintainer, zero required approvals | WP-5.5 | BLOCKED-OWNER (D-11) |
| MP-GOV-03 | P3 | `AGENTS.md` depended on files outside the repo | WP-0.5 | DONE (2026-12-21: rules inlined) |
| MP-GOV-04 | P4 | Legal policies without counsel review; no owned domain | D-09 | BLOCKED-OWNER |
| MP-DOC-01 | P3 | Self-certification scores in archived reports | WP-0.6 | BLOCKED-OWNER (archive deletion waits on the docs-archive tag, D-22) |
| MP-DOC-02 | P3 | Documentation sprawl (~152 md files under `docs/`) | WP-0.6 | BLOCKED-OWNER (same tag gate as MP-DOC-01) |
| MP-DOC-03 | P3 | Comment slop: 292 audit-ID tokens, duplicated rationale | WP-0.6 | DONE (comment-slop gate in CI; 203 tokens swept with byte-identical emit/bundle proof 2026-12-21) |
| MP-DOC-04 | P4 | Stale facts (versions, 8-vs-7 KB, stray STATUS line, CHANGELOG order) | WP-0.5, WP-0.6 | DONE (AGENTS/STATUS/CHANGELOG/register facts corrected 2026-12-21–22) |
| MP-DOC-05 | P4 | Duplicate documents that disagree (CoC, design tokens) | WP-0.6 | DONE (CoC and design-tokens merged 2026-12-22) |
| MP-DOC-06 | P4 | Comments state false platform behaviour (CHIPS, cross-site cookies) | WP-1.3 | DONE (false cookie-platform comments rewritten in WP-1.3, 2026-12-22) |
