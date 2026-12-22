# Security Waivers

Accepted-risk register for known vulnerabilities that cannot be fixed immediately.
Every waiver needs: reason, compensating control, and an **expiry date** — expired rows
must be re-reviewed or remediated. Reviewed monthly alongside `npm audit` (docs/operations.md).

| CVE/GHSA | Package | Severity | Why accepted | Compensating control | Expiry date |
|---|---|---|---|---|---|
| GHSA-5xrq-8626-4rwp | vitest (+@vitest/*) | Moderate | Dev-only test dependency — never installed in production images (runtime stage uses `npm ci --omit=dev`); fix requires a major-version test-framework bump scheduled separately | Not exposed to network traffic; CI-only execution; production tree audited clean (`npm audit --omit=dev` = 0 findings, verified 2026-09-15) | **2026-12-31** |
| — | @capacitor/cli, autocannon | Moderate | Dev/ops tooling only (Android build, local load test) — not present in any shipped image | Local execution only; not reachable from production | **2026-12-31** |
| GHSA-w5hq-g745-h8pq | uuid (via `xcode`, `hyperid`) | Moderate | Missing bounds check in **v3/v5/v6 when the caller passes a `buf`**. Both consumers call `v4()` only (`xcode/lib/pbxProject.js:90` `uuid.v4()`; `hyperid/uuid-node.js` exports `uuid.v4`) — the vulnerable functions are never invoked. No non-major fix exists: patched is 11.1.1, and the fix path is autocannon 7→9 and @capacitor/cli 8.5→8.6 (which pulls xcode 4). Barred by the release-stabilisation window ("no major dependency bumps", CONTRIBUTING §Dependency policy) | Dev/ops tooling only — xcode serves iOS, which this Android-only repo never builds; autocannon runs only in the local `scripts/loadtest.mjs`. Production tree audited clean (`npm audit --omit=dev` = 0, 2026-11-12) | **2027-01-31** |
| GHSA-g3hv-75wg-m249 | minimatch (via `@typescript-eslint/typescript-estree`) | Moderate | ReDoS-shaped DoS in glob matching. Patched is 11.0.1; the installed 10.2.6 comes from `minimatch@^10.2.2`, declared by the **latest published** typescript-eslint (8.72.2) — no released version accepts 11.x, so clearing it needs a transitive major bump, barred during the stabilisation window | Lint tooling only, executed locally and in CI over the repository's own file paths — no attacker-supplied glob ever reaches it. Production tree audited clean (`npm audit --omit=dev` = 0, 2026-11-12) | **2027-01-31** |
| GHSA-gcqx-w48m-w2h4 | deepmerge (via `vite-plugin-pwa` → `workbox-build` → `@rollup/plugin-node-resolve`) | Low | Prototype pollution in `mergeObject()`. **No fixed release exists** — 4.3.1 is the newest published version, so there is nothing to bump to. Reachable only through `vite-plugin-pwa`, a devDependency this repo deliberately never enables (the service worker is a kill switch; `vite.config.ts` does not list `VitePWA`) | The polluted merge needs attacker-controlled objects in a build config; the only inputs are this repo's own `vite.config.ts` values. Removing the unused devDependency would clear it, but that is a deliberate documented decision (AGENTS.md §8) and an owner call. Production tree audited clean (`npm audit --omit=dev` = 0, 2026-11-12) | **2027-01-31** |

## Static-analysis (CodeQL / gitleaks) triage — 2026-10-18 audit

Alerts that are acknowledged rather than fixed in code. Four of the five open alerts at HEAD
(insecure randomness in the offline queue; three TOCTOU reads in the two `gen-docs.mjs`
scripts) were fixed in code and cleared on the next scan. The alert below was **dismissed on
GitHub on 2026-10-18** (state: dismissed / false positive) under explicit owner instruction,
with this rationale as the dismissal comment; the audit had originally withheld the change.
Because the query stays enabled, a future edit that shifts the flagged lines can surface a new
occurrence — dismiss again with this rationale, or replace the signature helper if the gateway
ever offers a stronger algorithm.

**gitleaks allowlist (`.gitleaksignore`, added 2026-10-18):** four finding fingerprints,
all rule `generic-api-key`, all commit-pinned, all false positives on non-secret test
strings — two in `apps/api/tests/ai-eval-metrics.ts` (commit `9c94a25`, metric-name string
comparisons that the entropy heuristic reads as an assigned secret; the variable was
renamed since), one historical line of the `.gitleaksignore` file itself (commit
`d6c967d`), and one in `apps/web/e2e/console-health.spec.ts` (commit `8512382`, a
password-looking literal used as a deliberately wrong password; the current tree uses a
low-entropy placeholder). No credential is involved in any of them. Commit-pinned entries
cover only those historical snapshots and exempt nothing else, now or later. Re-review by
**2027-01-31**. (An initial path-scoped `.gitleaks.toml` allowlist was tried first and did
not suppress the findings under gitleaks 8.24.3; it was replaced by the fingerprint file.)

| Alert | Location | Severity | Why accepted | Compensating control | Review by |
|---|---|---|---|---|---|
| js/insufficient-password-hash | `apps/api/src/modules/payments/settlement.ts` (`sslcommerzSignature`; moved unchanged from `payments/routes.ts` on 2026-12-12, which re-raised the alert under a new path) | High (false positive) | The MD5 **is the SSLCommerz-mandated signature algorithm**: it hashes the gateway's store credential together with request parameters to sign/verify gateway API calls. It is not password storage, and the gateway offers no stronger option. **Updated 2026-11-23 (ADR-0023):** the implementation now follows the gateway's documented `verify_key` algorithm (developer.sslcommerz.com/docs.html, retrieved 2026-11-22) instead of the retired in-house all-parameters recipe, and the docs-shaped conformance tests no longer sign with the production function. | The credential lives only in env; the hash output is never logged (pino redaction), webhook `verify_sign` comparison is constant-time, and settlement additionally requires a server-to-server Order Validation verdict (PAY-01) | **2027-01-31** |
| AVD-DS-0002 (Trivy config) | `docker/web.Dockerfile` (nginx master runs as root) | High (accepted) | The stock `nginx:alpine` image runs its master as root to bind :80 and :443 and manage cache paths; switching to the unprivileged variant changes runtime ports/paths and is its own reviewed change. **Corrected 2026-11-10 (F-87):** the previous text described this container as serving static assets with *no secrets*, while `docker-compose.prod.yml` mounted a certificate directory for TLS that `docker/web.nginx.prod.conf` never listened on. The container now really does terminate TLS (`listen 443 ssl`, certs from `TLS_CERTS_DIR` mounted read-only at `/etc/nginx/tls`, port 80 redirects), so the waiver is re-accepted on the true cost: this root process holds the TLS private key | The container serves static assets and proxies `/api` only; no NEW_PRIVILEGED caps, no host PID/network; it is the only container publishing ports and the api/db network is internal; the certificate directory is a read-only mount and every location ships the shared security header set (`docker/nginx/security-headers.conf`); the API container is non-root; suppression is scoped to this one path in `.trivyignore.yaml` with the same expiry. Terminating TLS in a front proxy instead (no key in this container, only :80 published) is the documented alternative | **2027-01-31** |

Resolved by remediation (2026-09-15, no longer waived):
qs (GHSA via body-parser/express/superagent `~6.15.x`) and deepmerge-ts (`@prisma/config` chain)
were pulled to fixed versions via root `overrides` in `package.json`
(`qs@^6.16.0`, `deepmerge-ts@^8.0.0`); `npm audit --omit=dev` is now **0 findings**
and CI fails the build on any moderate+ production finding.

Resolved by remediation (2026-11-12) — 12 of the 15 Dependabot alerts open on `main`, cleared by
`npm update` inside the ranges their parents already declared (no `overrides` needed, no major
moved, so the release-stabilisation window is respected):

| Package | Was | Now | Cleared |
|---|---|---|---|
| undici (via jsdom) | 8.10.2 | **8.12.4** | 4 high + 1 moderate — GHSA-4w7w-5xrc-9h26, GHSA-2m5v-pch6-74hx, GHSA-qrxm-fqhp-jwvm, GHSA-xjj6-f33q-929c, GHSA-9fm3-97px-rjf6 |
| fast-uri (via ajv, @commitlint/config-validator) | 3.1.8 | **3.1.9** | 1 moderate + 3 low — GHSA-w74x-v6f9-j3xg, GHSA-xhq7-xmqj-769h, GHSA-wjr9-j795-jxcr, GHSA-333x-w4r6-6crp |
| postcss-selector-parser (via tailwindcss, postcss-nested) | 6.1.4 | **6.1.6** | 1 moderate — GHSA-rj75-hqrm-r3gf |
| serialize-javascript (via `@rollup/plugin-terser`) | 7.1.1 | **7.1.4** | 2 low — GHSA-m5mm-p8h7-m29v, GHSA-gfhx-hw2g-v5hg |

The four replaced their existing Dependabot PRs (`undici-8.12.3`, `fast-uri-3.1.9`,
`postcss-selector-parser-6.1.5`, `serialize-javascript-7.1.4`), which can be closed as superseded.
`npm audit --omit=dev` remains **0 findings**.

Resolved by remediation (2026-11-22) — effect (GHSA-7589-6fvf-x4pw, ReDoS in `Schema.TemplateLiteral`
compiled regex, **high**): `prisma@6.19.3 → @prisma/config@6.19.3` pins `effect` at exactly `3.21.0`
(no range for `npm update` to move, and 6.19.3 is the newest 6.x), so the fix went through a root
`overrides` entry — `effect: "^3.22.1"` → resolved **3.22.5**, the same major and the pattern this
register already records for `qs`/`deepmerge-ts` ("parent's range too narrow"). `@prisma/config` is
CLI-side (config loading); the query engine is unaffected. Verified: `npm audit --omit=dev` is **0
findings**, the prisma CLI (migrate deploy / generate / db seed via the test suite's global setup)
runs clean under 3.22.5, and the API suite is green.

Resolved by remediation (2026-12-21, master-plan WP-1.1): `cross-spawn` (critical,
GHSA-ghv9-86vm-4v8m + 2 high) forced to `^7.1.2` and the nested `@babel/*` `semver` copies
(GHSA-rfgr-cjwv-66j6) forced to `^7.8.6`, both via root `overrides` — the parents' ranges pinned the
vulnerable copies, the fixed versions are same-major. `vite@6.4.5 → 6.4.6` (exact pin),
`@capacitor/* 8.5.2 → 8.7.1`, `helmet 8.3.0 → 8.3.1`, and the unused `vite-plugin-pwa` removed.
Verified: `npm audit --omit=dev --audit-level=moderate` = **0 findings**; full tree has no
critical/high findings. The 16 remaining moderate nodes are all dev-only tooling chains, waived
below until their gated major bumps land.

| CVE/GHSA | Package | Severity | Why accepted | Compensating control | Expiry date |
|---|---|---|---|---|---|
| GHSA-3g3m-2fjr-6pw4, GHSA-qxr8-q827-836c, GHSA-c6wh-w8c3-cv3g (via `minimatch`) | glob, flat-cache, rimraf, file-entry-cache, eslint (web) | Moderate | The chain enters through ESLint 8.57.1 (web), end-of-life upstream; every fix path is ESLint 10, which is master-plan WP-2.5 (gated on the runtime work). No in-range fix exists | Web lint tooling only, run locally and in CI over this repository's own paths; never installed in production images. Production tree audited clean (2026-12-21) | **2027-02-19** |
| GHSA-g3hv-75wg-m249, GHSA-c859-jr93-m5j4 | minimatch (via `@typescript-eslint/*`, knocked on into `eslint-plugin-vitest`, `typescript-eslint`) | Moderate | Patched minimatch is 11.x; the installed copies come from ranges declared by the current typescript-eslint line, so clearing it needs that major refresh (master-plan WP-2.5). Supersedes the 2026-11-12 minimatch row above (same GHSA-g3hv) | Lint tooling only over repository-owned paths; no attacker-supplied glob reaches it. Production tree audited clean (2026-12-21) | **2027-02-19** |
| GHSA-w5hq-g745-h8pq (via `uuid`) | autocannon, hyperid, uuid | Moderate | `autocannon` is pinned at 7.15 by master-plan WP-6.2 (8.x/9.x are single releases with no patch, barred by the version policy §3.3). The vulnerable `uuid` functions are never invoked — see the 2026-11-12 row above for the per-caller proof | Local load-test tooling only (`scripts/loadtest.mjs`); not present in any shipped image. Production tree audited clean (2026-12-21) | **2027-02-19** |
| GHSA-rwwr-mcmf-whxp (via `plist`/`simple-plist`, `xcode`, `native-run`, `@capacitor/cli`) | @capacitor/cli dev chain | High | `plist` <5.0.1 reachable only through `@capacitor/cli`'s iOS tooling (`xcode`, `native-run`). This repository is Android-only: no iOS target exists, no workflow runs iOS project generation, and the Android build/sync paths do not load those parsers. The fixed `plist` 5.x is a major its immediate parents do not accept; clearing it needs a Capacitor major (master-plan WP-2.9, device-gated) | DevDependency of the web workspace only; never in production images or the APK's runtime. Production tree audited clean (2026-12-22). Revisit with WP-2.9 | **2027-02-19** |

Rules:

- No waivers for runtime dependencies without staff-engineer + security-engineer sign-off.
- Dev-dependency waivers may be accepted by any engineer but still expire.
- On expiry: bump the package or renew the waiver with fresh justification — silent rollover is not allowed.
