# Remediation progress ledger

Source of the work-package cards: `AgroBridge-Remediation-Master-Prompt-v1.0.md` (2026-11-21 audit
response). Finding IDs resolve in `docs/remediation/finding-register.md`. The narrative plan and the
owner decisions recorded on 2026-11-22 live in `docs/remediation-plan-2026-11.md`; live/simulated
truth lives in `docs/STATUS.md`.

Status vocabulary: `TODO` · `IN-PROGRESS` · `PR-OPEN` · `BLOCKED-DECISION (DR-nn)` ·
`BLOCKED-OWNER (OA-nn)` · `DONE` · `N/A (evidence)`.

| WP | Card | Status | Evidence / notes |
|---|---|---|---|
| WP-00 | Baseline, ledger, finding register | **DONE** | `qa-evidence/receipts/2026-11-23-remediation-baseline.md`; ledger + register created (docs PR). Baseline: all §5 gates green on `534bad7` except knip (machine-limited, CI runs it); Node-24 deviation recorded |
| WP-01 | Refresh limiter per token; client survives transient 429/5xx | **DONE** (2026-11-22, PR #108) | SEC-01; `tests/auth-refresh-limiter.test.ts` + web `api.test.ts` (429/5xx keep session, 401 clears) |
| WP-02 | Order/account-deletion guards | **DONE** (2026-11-22, PR #108), with a delta | SEC-03/PAY-06/CMP-01: buyer delete restricted to `CANCELLED`/`REFUNDED` (PAID is a record, not erased); `DELETE /auth/me` blocks only in-flight orders. Delta vs the card: shipped the allow-list + DR-03 default rather than `archivedAt` archive semantics — a settled order is deleted only when terminal, which is the stronger guarantee the finding required; archive UI can be layered later if the owner wants it |
| WP-03 | SSLCommerz conformance (docs-derived signature, validator-authoritative settlement) | **DONE** (2026-11-23, PR #112), with owner follow-ups | Signature per official docs + validator-authoritative webhook + docs-derived conformance tests (ADR-0023); receipt `qa-evidence/receipts/2026-11-23-sslcommerz-conformance.md`. Real-fixture capture and the ৳10 live test stay BLOCKED-OWNER (OA-01, gate G2) |
| WP-04 | SMS provider readiness (owner-independent parts) | **DONE** (2026-11-23, PR #113) | send metric + smoke script + adapter tests + activation runbook; OTP-never-logged grep proof in the PR. Activation and real delivery proof BLOCKED-OWNER (OA-02, gate G1); step-up gates un-waive automatically on activation |
| WP-05 | Redis limiter readiness | **DONE** (2026-11-23, PR #114) | store hardening + error metering + boot gauge + REQUIRE_REDIS_LIMITER guard + alert rules (promtool-tested) + runbooks; live-Redis shared-window proof in the receipt. Provisioning itself BLOCKED-OWNER (OA-03) |
| WP-06 | OTP / reset hardening | **DONE** (2026-11-22, PR #108), with a delta | SEC-03: atomic attempt claim, normalised limiter keys. Delta: HKDF domain separation from `JWT_ACCESS_SECRET` (`shared/utils/kdf.ts`) instead of a new `OTP_HMAC_SECRET` env var — one less secret to rotate; recorded in the plan doc §3 |
| WP-07 | Mandatory `API_PUBLIC_URL` for live payments | **DONE** (2026-11-22, PR #108) | SEC-05; `liveGatewayPublicUrlProblem` startup guard |
| WP-08 | Token storage (08a Android secure storage · 08b web cookie) | **PARTIAL** | 08b **DONE** (PR #108: HttpOnly `ab_rt` + CSRF double-submit, zero tokens in localStorage — went past the card's flag-off default on the owner's decision, plan doc §3). 08a BLOCKED-OWNER: Keystore-backed plugin needs an approved dependency change (§9) and UJ-09 device verification, which only the owner can run |
| WP-09 | Latency probe + region decision memo | **DONE** (2026-11-23) | probe script (mechanics verified against a local server, Git-Bash path-conversion caveat documented), runbook, DR-11 memo with options + cutover outline. The Bangladeshi-network measurements and the signed p95 budget stay BLOCKED-OWNER (OA-12) |
| WP-10 | Error tracking, alerting, runbooks | **TODO** | gated: Sentry deps (§9) + DSNs/accounts (OA-05) |
| WP-11 | Advisory safety switch + KB review process | **DONE** (2026-11-23), with owner follow-ups | Owner decision (serve-with-warning) preserved; `assertKbReviewProvenance` CI guard + 5 guard tests + `docs/ai/kb-review-process.md`. Agronomist sign-off itself BLOCKED-OWNER (OA-09, gate G8) |
| WP-12 | Licence/legal-entity memo | **N/A (evidence)** | owner decision recorded 2026-11-22: keep MIT until public release/distribution (plan doc §2, revisit trigger stated) |
| WP-13 | Backup/restore drill tooling | **DONE** (2026-11-23, PR #116) | timed phases + smoke queries + receipt writer + disposable-target guard (all four refusal paths exercised), runbook + receipt template; local drill receipt committed. The populated/Neon-PITR drill and RPO/RTO signature stay BLOCKED-OWNER (OA-06, gate G4) |
| WP-14 | Admin MFA + step-up | **DONE** (2026-11-22, PR #108 + #110), with follow-ups | TOTP (admin tier) + SMS step-up on withdrawals/account deletion; #110 waives the step-up gates while SMS is a placeholder (un-waive = the OA-02 activation). Follow-ups recorded in plan doc §4.2: recovery codes, maker-checker threshold |
| WP-15a | Shared vocabularies, status-scan test, PG CHECK constraints, orphan report, migration playbook | **PARTIAL** | DAT-01 slice done (PR #108: `REFUNDED` in schema comments + vocabulary); the rest TODO |
| WP-15b | PostgreSQL-only | **BLOCKED-DECISION (DR-01)** | ADR-0004 binds until the owner approves a superseding ADR |
| WP-16 | Service-layer refactor | **IN-PROGRESS** (2026-12-12, branch `claude/sweet-bardeen-8pfvgl`) | `modules/disease/service.ts`, `modules/payments/settlement.ts`, and `service.ts` seams in auth, farms, notifications, organizations, services and procurement (ratchet total 182 → 170); `service.ts` is a sanctioned public entry and shared layers may not import modules (`tests/import-boundaries.test.ts`); `tests/route-data-access-ratchet.test.ts` caps direct `prisma.` calls per `routes.ts` and only lets the caps fall. Extraction order: `docs/audit/2026-12-12-backend-audit.md` §6.2 |
| WP-17 | Double-entry ledger | **BLOCKED-DECISION (DR-06)** | design memo only until finance sign-off (OA-14) |
| WP-18 | Outbox + workers | **BLOCKED-DECISION (DR-07)** | design memo only until approved |
| WP-19 | OpenAPI from route inventory + Zod | **DONE** (2026-11-23, PR #120) | generator shares the route-matrix parser (92 ops, 9 PUBLIC cross-checked); x-request-schema on 58 ops; --check + freshness test + CI gate; ADR-0026 supersedes ADR-0021; lifecycle policy. Follow-ups: per-route body schemas (Zod 4), Spectral dep (own ci(deps) PR per R4) | |
| WP-20 | Fulfilment module | **BLOCKED-DECISION (DR-08)** | design memo only |
| WP-21 | Offline read cache | **BLOCKED-DECISION (DR-04)** | memo only; no service worker (ADR-0008/0009 bind) |
| WP-22 | Auth hot-path cache | **N/A (evidence)** | precondition (load-test evidence of a bottleneck) unmet; DB is co-located, per-request read ≈1.2 ms measured |
| WP-23 | Image intake pipeline | **DONE** (PNG/WebP half 2026-11-23, PR #121; busboy half 2026-12-12, branch `claude/sweet-bardeen-8pfvgl`) | Metadata strippers as before; multipart now streams through busboy (`middleware/multipart.ts`) with first-failure-wins, decoy-part tolerance and drain-then-reject; `tests/disease-multipart-conformance.test.ts` |
| WP-24 | Tracing + SLO adoption | **BLOCKED-OWNER (OA-05)** | SLO sign-off + vendor sink; spans need an approved dep |
| WP-25 | One deployment path, IaC, secrets | TODO (memo) | |
| WP-26 | Governance / bus factor | **BLOCKED-OWNER (OA-11)** | docs deliverable this session; ruleset changes are the owner's |
| WP-27–34 | Wave 5 | TODO / BLOCKED | mostly decision-gated; tracked in plan doc §5 P2 |
| QW-01 | Masked audit PII | **DONE** (PR #108) | `tests/audit-pii-masking.test.ts` |
| QW-02 | Registration-response trade-off documented | **IN-PROGRESS** (2026-11-23) | |
| QW-03 | Docs truthfulness | **PARTIAL** | ARC-07 tenancy reword done (PR #108); remaining checks land with the docs pass |
| QW-04 | Literal `SSLCOMMERZ_SANDBOX` | **DONE** (PR #108) | |
| QW-05 | Zod caps on single-amount inputs | **DONE** (2026-11-23, PR #115) | MAX_SINGLE_AMOUNT_PAISA (2B) on product price, service base price, withdrawal amount; boundary tests; DAT-02 storage widening stays with WP-17 | |
| QW-06 | No hand-written counts in docs | **IN-PROGRESS** (2026-11-23) | |
| QW-07 | Android FileProvider/minify | **BLOCKED-OWNER (UJ-09)** | CI-only build; the card forbids merging without owner device verification |
| QW-08 | Audit-narrative comments → why+ADR | **N/A (policy)** | ongoing discipline, applied when touching a file |

## 2026-12-12 backend audit

Findings, fixes and the open list with owners: `docs/audit/2026-12-12-backend-audit.md` (IDs AUTH-*,
PAY-*, DOM-*, AI-*, PLT-*, LEAD-*; they are new IDs, not entries in the 2026-11-21 register above).
Fixed on branch `claude/sweet-bardeen-8pfvgl`, each test-first. Wave 1: LEAD-1/AUTH-1, AUTH-3,
AUTH-8/PAY-19, AUTH-10, AUTH-11, PAY-08, PAY-09, PLT-2, DOM-12, DOM-18, AI-3, LEAD-2…5. Waves 2–3
(report §4.2): PLT-3…13, AUTH-2, AUTH-4, AUTH-5, AUTH-9, AUTH-12, AUTH-13, AUTH-17, AUTH-18, PAY-11…14,
PAY-18, PAY-20…23, PAY-26, DOM-3…9, DOM-13…16, DOM-19, AI-1, AI-2, AI-4…6, AI-8…12, AI-14, PLT-15; AUTH-6,
AUTH-12/PLT-3, AUTH-20, DOM-16, PAY-27 and PLT-14 in part. The direct-Prisma ratchet across `routes.ts` files fell 182 → 170.
Owner decisions waiting: PAY-10, PLT-1, DOM-1 (then DOM-2), DOM-11, AUTH-7, PAY-15…17, setting
`TOTP_ENCRYPTION_KEY`, and approval to reword four over-long commit headers (report §5.3).

Merging policy: every PR treats **every** CI job as required (§5 of the master prompt), including the
non-required-status-check jobs. PRs are squash-merged per repo convention once the full matrix is
green, following the owner-delegated pattern recorded for the 2026-11-22 session.
