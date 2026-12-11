# AgroBridge — Enterprise QA, Audit and Redesign Report

**Report ID:** AUD-2026-12-10-ENT
**Date:** 2026-12-10
**Audited revision:** `fe8ba7e` (`ci(deps): add busboy for multipart image intake (#123)`), the tip of `main` when the work started.
**Delivered on:** branch `claude/keen-ride-ij2ugw`, seven commits on top of `fe8ba7e`. Nothing was pushed to `main`, nothing was deployed, and no pull request was opened.
**Scope:** both workspaces, all of them:
- `apps/web`: every routed screen, the shared primitives, tokens, motion, i18n, the unit suite and the e2e suite;
- `apps/api`: every module, middleware, the payment path, auth, RBAC, data and the test suite;
- the repository gates.

**Mode:** audit, then remediation and redesign. Unlike AUD-2026-11-10-FULL this report is **not read-only**: it records findings *and* what was changed for each one, with the commit.

**Revisions**

| Rev | Date | Change |
|---|---|---|
| 1 | 2026-12-10 | First issue: audit register, remediation status, redesign, adversarial review, devil's advocate. |

**How to read the status column.**
- **Fixed** means the change is on the branch and a test or gate proves it.
- **Partly** means the change is real but does not close the finding.
- **Deferred** means it needs an owner decision, a schema change, or a new route that was out of scope for one branch. Each deferral names its reason.
- **Owner** means the finding conflicts with something the owner approved, so it waits for the owner.

---

## 1. Executive summary

### 1.1 Verdict

> **The branch is ready for review and staging. It is not ready to go live with real payments until the three Deferred money items in §6 have owner decisions.**

AgroBridge entered this audit with a strong engineering core. The previous audit established this, and this one confirms it:
- integer-paisa money end to end;
- a 13-role permission table under drift gates;
- a migration chain that reproduces the schema exactly;
- an API suite that runs on SQLite and PostgreSQL;
- AI surfaces that are honest by construction.

The weaknesses were in three places:

1. **The farmer-facing experience.** The audit found 46 web findings, 5 of them High. The worst were:
   - a withdrawal that could never be submitted on a waived step-up deployment;
   - logout silently throwing away unsynced offline work;
   - an unpaid order with no way forward;
   - a Home screen that told a farmer with no crops and no weather data that "your farm is healthy";
   - an offline badge that said wallet changes were pending when the queue never holds wallet writes.
2. **The visual system.** There were four competing visual languages, glassmorphism on 10 surfaces, hover-lift on 41 cards that cannot be clicked, exit animations that never ran, and a fake progress bar.
3. **A set of backend edge cases.** There were 24 findings, 2 of them High:
   - the global rate limiter could be bypassed with any random Bearer string;
   - any DEALER can edit any product. That one is an owner decision.

  Several more sat on the money path and stayed quiet only because live payments are not switched on yet.

**What changed.**
- Every screen was rebuilt on one design system, **Field Ledger** (§5).
- All 5 High web findings and the High rate-limit bypass are fixed.
- 38 of 46 web findings are Fixed, 7 are Partly fixed and 1 waits on the owner.
- 12 of 24 backend findings are Fixed, 5 are Partly fixed and 7 are Deferred with a named reason.
- Two defects that were *not* in the audit were found while fixing it, and both are fixed with tests (N-01, N-02).

A separate adversarial review of the finished redesign found 8 more issues. Seven are fixed; one is kept as a deliberate trade-off (§4.4).

**The two things a reviewer should look at first:**
1. **N-02** (§4.3): the API took payment intents for PENDING orders that settlement would never mark paid. That captured money and stranded it. It is fixed, and it is the most consequential change in the branch.
2. **The login screen** (§7, DA-12): the redesign departs from the owner-approved mobile login mock of 2026-11-12. The owner-approved *copy* was restored verbatim after review. The *layout* change waits for owner sign-off.

### 1.2 Severity ledger

| Register | Total | High | Medium | Low | Info | Fixed | Partly | Deferred / Owner |
|---|---|---|---|---|---|---|---|---|
| Web (FE-01…FE-46) | 46 | 5 | 31 | 9 | 1 | 38 | 7 | 1 Owner |
| Backend (BE-01…BE-24) | 24 | 2 | 9 | 9 | 4 | 12 | 5 | 7 |
| Found while fixing (N-01, N-02) | 2 | 1 | 1 | — | — | 2 | — | — |
| Adversarial review (AR-01…AR-08) | 8 | — | 4 | 4 | — | 7 | — | 1 kept (trade-off) |

The severity definitions are the house definitions from AUD-2026-11-10-FULL §1.2:
- **High** blocks a release, or is a live money, authorisation or legal defect, or a safety claim that cannot be verified.
- **Medium** is a real defect with bounded impact.
- **Low** is a minor defect or drift.
- **Info** is hygiene.

### 1.3 Scorecard (dimension by dimension, evidence-based)

| Dimension | At `fe8ba7e` | On the branch | Evidence |
|---|---|---|---|
| Money correctness | Strong. Latent stranded-capture paths (BE-04, BE-05, N-02) | Stronger. N-02 is closed, computed totals are capped (BE-18), and BE-05 settlement is aligned with the webhook. BE-04 refund path is still deferred | `order-intent-payable-state.test.ts`, `computed-amount-cap.test.ts` |
| Auth and abuse resistance | Good. Limiter bypass (BE-01), TOTP lockout reset (BE-02), concurrent OTP reuse (BE-13) | Fixed for all three | API suite (§8) |
| AI honesty | Good, with two overclaims (FE-04, FE-06) | The farm summary states only facts. The confidence badge is never green beside UNSOURCED sources. "Weather unknown" is no longer shown as "no alerts" (AR-01) | `Home.test.tsx`, `Advisor.test.tsx` |
| Farmer UX flows | 5 High dead ends and data-loss paths | All 5 closed; unpaid orders can be paid or cancelled | `MyOrders.test.tsx`, `Wallet.test.tsx`, e2e |
| Bangla-first i18n | Latin digits in Bangla, device time zone, Bengali digits rejected in inputs | Bangla numerals everywhere they were found, Asia/Dhaka for display, Bengali digits accepted | `digits.test.ts`, `format.test.ts`, e2e `offline.spec` |
| Visual system | 4 visual languages, glass, hover-lift, dead motion | One system (Field Ledger), flat, one entrance per page, working exits | §5, screenshots |
| Accessibility | Toasts behind dialogs, nested live regions, radio group without arrow keys, sub-44 px targets | Fixed, except the Confirm role (FE-41, Partly). axe e2e (`a11y.spec`) passes on light and dark | e2e (§8) |
| Bundle budget | Entry 129.6 kB of 132 kB | Entry 131.9 kB of 132 kB. **Passing, but with 0.1 kB headroom** (DA-17) | preflight |
| Test integrity | Tests pinned Latin digits and Tailwind strings; 8 type errors in API tests with no gate | Latin-digit pins removed; API tests now type-check under a new `typecheck:tests` script | §8 |

### 1.4 AI-slop assessment

"AI slop" here means text, UI or code that *looks* finished and trustworthy but is not true, not used or not needed. The audit found these instances; their status is in the register.

| Kind | Instance at `fe8ba7e` | Status |
|---|---|---|
| Fabricated metric | A 94% "farm readiness" ring computed from nothing the app measures (FE-04) | **Removed.** The panel shows counts the app holds: farms, active crops, actionable weather alerts |
| Fake progress | A time-based splash bar ending "Your farm is ready", and a 400 ms top bar on every navigation (FE-14) | **Removed.** The splash makes no claim, and the top bar tracks real navigation |
| Overclaiming copy | "No middlemen, fair prices", "AI in the farmer's hands" (FE-31) | **Owner.** This copy was owner-approved on 2026-11-12. It is restored verbatim and the claim goes to the owner (§6, OD-07) |
| Decorative motion | Three stagger mechanisms, hover-lift on static cards, exits that never ran (FE-11, FE-12, FE-13) | **Fixed** |
| Diary comments | Comments that narrate history ("was X, now Y"), some of them false (FE-32) | **Partly.** Removed in every file touched; untouched files keep theirs |
| Dead tokens and CSS | Unused auth glass tokens, a dead mobile-auth CSS block, a dead line-height override (FE-23, FE-26) | **Fixed** for the ones found |

---

## 2. Method, environment and evidence discipline

### 2.1 How the work was done

1. **Baseline.**
   - `npm ci` on Node **22.23.5** (the project pin; ambient Node here was also 22, so §2 of AGENTS.md is satisfied).
   - The repository gates were run at `fe8ba7e`.
   - Screenshots were taken of every screen: 390×844 light, 390×844 dark, and 1366×860 desktop.
2. **Audit.** Two independent read-only audits ran against `fe8ba7e`, one for the web and one for the backend. Every finding cites `file:line` at `fe8ba7e`.
3. **Foundation.**
   - Tokens, primitives, motion, the app shell, Home and Advisor were rebuilt first and committed (`6f59ff8`).
   - A written design brief then fixed the rules every later screen had to follow.
4. **Screens.**
   - Four parallel agents rebuilt the remaining screens against the brief and a **preservation contract**: the IDs, accessible names, roles, texts, API calls, idempotency keys and confirm steps that tests and users rely on.
   - Their work was integrated, gated and committed as one change (`61719f1`).
5. **Backend.** Findings were fixed test-first where possible. Each new test was run against the old code to show it fails there, then against the fix to show it passes.
6. **Adversarial review.**
   - A separate reviewer was told to break the redesign: lost features, money paths, AI honesty, security, §8 decisions.
   - Its 8 findings were triaged and fixed in this branch (§4.4).
7. **Verification.** The full gates, the full API suite, the full chromium e2e suite and after-screenshots (§8).

### 2.2 Evidence labels

- **Test-proven:** a test fails on the old code and passes on the new.
- **Gate-proven:** a repository gate covers it.
- **Visual:** confirmed from rendered screenshots.
- **By reading:** confirmed by reading code only.

Each fix in §4 carries the strongest label that applies.

### 2.3 What was not run, so do not infer it

| Not run | Why | What it means |
|---|---|---|
| PostgreSQL API profile (`test:pg`) | No PostgreSQL in this environment | The SQLite suite passes. Engine-specific behaviour (the int32 overflow that BE-18 guards against, READ COMMITTED races) is proven only by CI |
| Android debug APK | No Java, Gradle or ADB here (AGENTS.md §10) | No native build was attempted. No change touches `apps/web/android/` |
| Lighthouse CI | No Lighthouse runner here | The preflight's static budgets pass; Lighthouse scores are unmeasured |
| Firefox and WebKit e2e projects | Only chromium was run | Cross-engine behaviour of the new CSS (`:has()` for toast placement, AR-06) is unverified on those engines |
| ZAP, Trivy, CodeQL, gitleaks | CI-only tools | Not reproduced locally |
| Real SSLCommerz | Sandbox only | Live-gateway behaviour is proven by the existing provider tests, not end to end |

---

## 3. Gate results at the baseline (`fe8ba7e`)

| Gate | Result |
|---|---|
| `npm run typecheck` | Clean |
| API suite (SQLite) | 150 files, **847 passed**, 2 skipped, 1 todo |
| Web unit (`vitest`) | 44 files, **330 passed** |
| Web lint | 0 warnings |
| API lint | 140 warnings (budget 143) |
| Web build and preflight | Passed. Entry 129.6 kB of 132 kB |
| API test files under `tsc` | **8 type errors**, caught by no gate (BE-23) |

---

## 4. Findings register and remediation

### 4.1 Web (FE-01…FE-46)

**Commits** (FE-01…FE-46 are referenced by these letters in the Commit column):

| Letter | Commit | Subject |
|---|---|---|
| A | `6f59ff8` | Foundation, app shell, Home and Advisor |
| C | `61719f1` | Every screen redesigned |
| E | `5a91364` | Dialogs, suspension copy, e2e digits |
| F | this report's commit | Adversarial-review fixes |

| ID | Sev | Finding (at `fe8ba7e`) | Status | Commit | Proof |
|---|---|---|---|---|---|
| FE-01 | High | Withdrawal can never be submitted when step-up OTP is waived | Fixed: a waived deployment submits without a code and posts no `otp` | C | `Wallet.test.tsx` |
| FE-02 | High | Logout silently discards unsynced offline writes | Fixed: when the queue is not empty, logout asks first and names the count | C | `App.test.tsx` |
| FE-03 | High | An unpaid order is a dead end | Fixed: My Orders offers Pay now and Cancel order on the owner's own unpaid confirmed orders, through the same intent path as checkout | C, F | `MyOrders.test.tsx` |
| FE-04 | High | "Your farm is healthy" with no crops and no weather | Fixed: the score is removed; the panel states counts, and a missing forecast says so (AR-01) | A, F | `Home.test.tsx` |
| FE-05 | High | Offline badge on the Wallet tab says wallet changes are pending | Fixed: the pending-sync badge moved to the header with neutral copy | A, C | `App.test.tsx` |
| FE-06 | Medium | Green source-match badge beside UNSOURCED sources | Fixed: the badge is never green when any grounded source is UNSOURCED | A | `Advisor.test.tsx` |
| FE-07 | Medium | Confirm dialogs default to Bangla in English mode | Fixed: the language context falls back to `<html lang>` | C | `ui.test.tsx` |
| FE-08 | Medium | Bengali digits rejected in phone, OTP and number inputs | Fixed: input is normalised through `toAsciiDigits` | C | `digits.test.ts`, auth tests |
| FE-09 | Medium | Latin digits in Bangla screens | Fixed for every site found. Three more were caught in review and fixed (AR-07) | C, F | unit and e2e |
| FE-10 | Medium | Dates in the device time zone, not Asia/Dhaka | Fixed: every display formatter pins `Asia/Dhaka` | C | `format.test.ts` |
| FE-11 | Medium | Hover-lift on 41 non-interactive cards | Fixed: lift only on `Card variant="interactive"` | A, C | Visual |
| FE-12 | Medium | Stacked entrance animations, three stagger mechanisms | Fixed: one shell-level entrance per page | A, C | By reading |
| FE-13 | Medium | Exit animations are dead code | Fixed: the dead `exit` props were removed from Modal and Confirm; toast and menu exits sit inside `AnimatePresence` and run | E | By reading |
| FE-14 | Medium | Fake progress (splash, top bar) | Fixed: the splash makes no progress claim (1.7 s, DA-15) | C | `Splash.test.tsx`, e2e `splash-verify` |
| FE-15 | Medium | Splash live region rewritten every frame | Fixed | C | `Splash.test.tsx` |
| FE-16 | Medium | Home AI chips open a blank Advisor | Fixed: the chips prefill the composer. The prefill is single-use (AR-08) | A, F | `Advisor.test.tsx` |
| FE-17 | Medium | Farm detail is a state swap with no URL | Fixed: `/farm/:id` route with its own `h1`; Back works | C | unit and e2e |
| FE-18 | Medium | Notifications are dead ends; unread shown only by tint | Fixed: notifications route through an allow-list of internal routes; unread has a text label | C | unit tests |
| FE-19 | Medium | Toasts cannot be paused or closed, and render behind dialogs | Fixed: pause on hover and focus, close button, swipe, above dialogs, moved to the top edge while a dialog is open (AR-06) | C, F | `ui.test.tsx` |
| FE-20 | Medium | Nested and doubled live regions | Fixed | C | By reading |
| FE-21 | Medium | Language radio group has no arrow keys | Fixed: roving tabindex | C | `Register.test.tsx` |
| FE-22 | Medium | Chips and tabs hand-built five ways | Fixed: shared `Chip` and `ChipRow` with `aria-pressed`; the selected-count contrast was fixed in dark mode | C, F | unit tests |
| FE-23 | Medium | Token sprawl; unmapped steps are not dark-aware | Partly: unused tokens removed and icons moved to tokens. Palette aliases remain | C | preflight |
| FE-24 | Medium | Radius and arbitrary-value drift | Partly: raw radii 41 → 2, but arbitrary utilities 208 → 220 (DA-18) | C | grep counts |
| FE-25 | Medium | Four visual languages; glass on 10 surfaces | Fixed: one system; glass only on the bottom nav | A, C | Visual |
| FE-26 | Medium | Bangla line-height wiring is dead CSS | Fixed: `text-*` sizes read `--lh-*`, which `html[lang="bn"]` switches | C | preflight, Visual |
| FE-27 | Medium | Onboarding orphaned, repeatable, stores district on the farm | Fixed: reached after registration, idempotent, district saved to the profile | C | `Onboarding.test.tsx` |
| FE-28 | Medium | Settings language applies before Save | Fixed | C | `Settings.test.tsx` |
| FE-29 | Medium | 13 hand-rolled loading spinners | Fixed: `Button loading` | C | By reading |
| FE-30 | Medium | Cancel-booking dialog says "Cancel" and "Back" | Fixed: "Cancel booking" and "Keep booking" | C | unit tests |
| FE-31 | Medium | Overclaiming marketing copy | **Owner.** Splash claim removed (FE-14). Login copy is owner-approved (2026-11-12), restored verbatim, and goes to the owner as OD-07 | C, F | By reading |
| FE-32 | Medium | Diary comments, some false | Partly: removed in every touched file | C | By reading |
| FE-33 | Medium | Giant components | Partly: Chip, Stepper, role labels, admin labels, FarmDetail and PlotForm split out. `Market.tsx` and `Settings.tsx` are still large | C | By reading |
| FE-34 | Medium | Tests coupled to Tailwind strings | Partly: the touched tests assert behaviour, but class-string asserts remain elsewhere | C | By reading |
| FE-35 | Medium | Coverage gaps | Partly: tests added for the waived step-up path, Onboarding and Legal. AuthShell, StepUpAuth and QuickServices still have no own test file (QuickServices is covered through `Home.test.tsx`) | C | test files |
| FE-36 | Medium | e2e pins Latin digits in Bangla copy | Fixed: the assertions accept the script-correct digit | E | e2e |
| FE-37 | Low | SellCrop hint has no link; Stepper never completes | Fixed | C | unit tests |
| FE-38 | Low | MyOrders double padding, REFUNDED counted as active, one empty state | Fixed | C | `MyOrders.test.tsx` |
| FE-39 | Low | Touch targets under 44 px | Fixed for every site found (`min-h-[44px]`) | C | By reading |
| FE-40 | Low | Raw units, enums, IDs and ISO dates leak into the UI | Fixed: `productUnit`, wallet labels, tier labels, formatted dates. Short human references (`orderNo`, `refNo`) stay by design | C | unit tests |
| FE-41 | Low | Modal and Confirm use `aria-label`; Confirm is not an `alertdialog` | Partly: both now use `aria-labelledby` and `aria-describedby`. Confirm keeps `role="dialog"`: `alertdialog` would change 21 test selectors, so it is roadmap R-13 | C | `ui.test.tsx` |
| FE-42 | Low | Stock photos captioned as the service; CLS; one-line clamp on Bangla | Fixed | C | Visual |
| FE-43 | Low | ErrorBoundary retry loops with no way home | Fixed | C | `ErrorBoundary.test.tsx` |
| FE-44 | Low | Full `motion` import and `layout` bypass `LazyMotion` | Fixed: `m` only, no `layout` | C | By reading |
| FE-45 | Low | Misleading status colours | Fixed: one `statusTone()` map; amber only for "needs you" | C | unit tests |
| FE-46 | Info | Redundant `motion-reduce` and `aria-hidden` | Fixed: zero `motion-reduce` on `m.` elements | A, C | grep |

### 4.2 Backend (BE-01…BE-24)

**Commits** (BE-01…BE-24 are referenced by these letters in the Commit column):

| Letter | Commit | Subject |
|---|---|---|
| B | `6d72bcb` | Rate limits, lockout, OTP, settlement |
| D | `f9ef91f` | Daily active users, provider scope, profile save |
| D2 | `400d026` | Money caps, Dhaka dates, test type-check |
| F | this report's commit | Intent predicate, role-contract path |

| ID | Sev | Finding | Status | Commit | Proof |
|---|---|---|---|---|---|
| BE-01 | High | Global limiter keyed on an unverified Bearer string | Fixed: keyed on the verified subject, else IP | B | API suite |
| BE-02 | Medium | Correct password resets lockout before the TOTP check | Fixed: lockout clears only after the second factor | B | API suite |
| BE-03 | High (owner) | Any DEALER can edit any product; Product has no owner | **Deferred, OD-01.** Needs a product-ownership model (schema, both chains) and a decision on what DEALER means | — | — |
| BE-04 | Medium (High live) | A paid booking can be cancelled with no refund path | Partly: a paid booking can no longer be cancelled by the user (interim). The BOOKING refund path is **deferred, OD-02** | B | API suite |
| BE-05 | Medium (High live) | Poll and return path settle what the webhook would refuse | Fixed: the poll applies the webhook's checks (risk, currency, tran_id) | B | API suite |
| BE-06 | Medium | Org-linked farm can never be unlinked | **Deferred, OD-03.** Membership semantics are an owner decision | — | — |
| BE-07 | Medium | Unbounded weather cache; no per-user limit on a paid upstream | Fixed: bounded cache and a per-user hourly limit | B | API suite |
| BE-08 | Low | Analytics loads one row per event; mislabelled metric | Fixed: `groupBy` per Dhaka day, real `dailyActiveUsers[]`; contract fixture regenerated | D | `admin-analytics-dau.test.ts` |
| BE-09 | Medium | Unbounded `findMany` on list endpoints | Fixed with hard caps. Pagination UX is deferred | B | API suite |
| BE-10 | Medium | Provider resolved with `findFirst` on a non-unique column | Partly: the status route scopes across *all* of the actor's provider profiles. A provider work-queue listing and `@@index([userId])` are deferred (a new read surface needs a route-matrix entry and schema mirroring) | D | `booking-provider-profiles.test.ts` |
| BE-11 | Medium | Cookie logout always 401s; refresh limiter ignores the cookie | Partly: the refresh limiter honours the cookie token. The logout gate is deferred (it needs a CSRF-safe design for cookie-only logout) | B | API suite |
| BE-12 | Medium | Account deletion ignores bookings, payouts and wallet balance | Partly: in-flight bookings and payouts block deletion. The wallet-balance policy is **deferred, OD-04** | B | API suite |
| BE-13 | Low | OTP and step-up consumption is unconditional | Fixed: conditional, single-winner consumption | B | API suite |
| BE-14 | Low | `/password/forgot` timing reveals registration | **Deferred.** Needs constant-time work on both branches; low exploitability behind the OTP rate limit | — | — |
| BE-15 | Low | Gateway and provider error text returned to clients | Fixed | B | API suite |
| BE-16 | Low | Body-parser 4xx become 500s | Fixed | B | API suite |
| BE-17 | Low | Money notices can be silenced; payout notice has no Bangla | Partly: Bangla body added. `bypassPrefs` for money notices is **deferred, OD-05** | B | API suite |
| BE-18 | Low | Derived money totals uncapped (int32 overflow on PostgreSQL) | Fixed: 422 before any write for procurement, booking and checkout totals | D2 | `computed-amount-cap.test.ts` |
| BE-19 | Low (unverified) | `audit()` uses the global client inside transactions | **Deferred**: refactor | — | — |
| BE-20 | Low | Territory scoping implemented three ways | **Deferred, OD-06**: the no-region fallback is a policy decision (ODL-007) | — | — |
| BE-21 | Info | `JWT_REFRESH_SECRET` required but unused | **Deferred**: removing a required env var is a deploy-config change (§11) | — | — |
| BE-22 | Info | `refNo()` uses server-local dates | Fixed: the Dhaka calendar date | D2 | `computed-amount-cap.test.ts` |
| BE-23 | Info | 8 type errors in API tests; no gate | Fixed: errors corrected and a `typecheck:tests` script added. Wiring it into CI is a DevOps change (§7 of AGENTS.md) | D2 | `tsc -p tsconfig.json` clean |
| BE-24 | Info | Grab-bag (silent analytics failures, indexes, Redis connections, layering) | **Deferred**: each item is independent and none is urgent | — | — |

### 4.3 Found while fixing (not in either audit)

| ID | Sev | Finding | Status | Proof |
|---|---|---|---|---|
| N-01 | Medium | `PATCH /auth/me` returned **404** for any account without a `farmerProfile` row, so a profile-less account could never save its district. Onboarding and Settings both depend on that call | Fixed: an `upsert` of the profile. Commit D | `profile-update-without-farmer-profile.test.ts`, which fails on `fe8ba7e` |
| N-02 | **High** (at live payments) | `POST /payments/intent` accepted orders in **PENDING or CONFIRMED**, but settlement (`applyPaymentSideEffects`) marks an order paid only while it is **CONFIRMED**. A PENDING order could be charged at the gateway, left UNPAID, and the captured money parked in a `PAYMENT_NOT_PAYABLE` audit row for a manual refund. Checkout writes only CONFIRMED today, but PENDING is the column default, so the path was one data change away. The new web Pay button would have exposed it | Fixed: the intent uses the settlement predicate (CONFIRMED + UNPAID), and the web `payable()` matches. Commit F | `order-intent-payable-state.test.ts`, which fails on the old predicate |

### 4.4 Adversarial review of the redesign (AR-01…AR-08)

The reviewer worked read-only against `fe8ba7e..HEAD` on Node 22 (`tsc` clean, 377/377 web unit). It found **no lost features, flows, IDs or API calls**, no money or idempotency regressions, no AI-honesty regression, no security regression, and full respect for the §8 decisions. Its findings:

| ID | Sev | Finding | Resolution |
|---|---|---|---|
| AR-01 | Medium-High | Home headlined "No weather alerts today" while the forecast was **loading or had failed**: a farmer could miss a storm the app never fetched | Fixed: "Checking today's weather alerts…" while loading, "Today's weather alerts are unknown" on failure. Test-proven: the new test fails on the old Home |
| AR-02 | Medium | The offline banner promised that farm-record changes are kept. The queue holds only cart writes and order cancel/remove (`offlineQueueRules.ts`); farm writes fail with an error | Fixed: the copy names exactly what queues |
| AR-03 | Medium | `payable()` offered Pay on PENDING orders | Fixed together with its API root cause, N-02 |
| AR-04 | Low-Medium | My Orders creates the payment intent *before* the confirm dialog, so "Not now" leaves an unused intent | **Kept, deliberately.** The intent is the only source of `providerMode`, and the sandbox disclosure must come *before* the commitment, as checkout already does. The server voids an older pending intent on the next attempt, so no second payable intent exists. A cheaper fix needs a read-only provider-mode endpoint (a new route: matrix, contract, OpenAPI), recorded as roadmap R-07 |
| AR-05 | Medium (process) | Login copy marked owner-approved was rewritten without sign-off | Fixed: restored verbatim; the claim question goes to the owner (OD-07) |
| AR-06 | Low | Toasts (z-75, 10 s on errors) can cover a bottom sheet's actions | Fixed: while any `aria-modal` dialog is open, toasts move to the top edge (`body:has([aria-modal="true"]) .toast-stack`) |
| AR-07 | Low | Latin digits on the Home unread badge, the Advisor case count and the "km/h" unit | Fixed: `formatNumber` and a `kmPerHour` label |
| AR-08 | Low | A Bangla sentence joined with an ASCII period; the Advisor prefill refilled after reload; the account menu's listeners could close it under the logout dialog | Fixed: a `।` join through a dict key (the inline-ternary ratchet stays at zero); the prefill is single-use (history state cleared); the menu closes and parks focus on its trigger before the dialog opens |

One more defect was found during visual verification: the Home summary label "আবহাওয়া সতর্কতা" was cut off at 390 px. It now wraps.

---

## 5. The redesign: Field Ledger

**Principle.** Calm, flat and close to paper. The audience is Bangla-first farmers on low-end Android phones and operators on desktop. Trust comes from clarity, not decoration.

| Layer | Decision |
|---|---|
| Colour | One action green (`brand-700 #1d6b3c`), warm `stone` neutrals (`stone-500` is the lightest allowed text), semantic status tones through one `statusTone()` map, and a separate teal for AI surfaces (`#0f6a73`) so AI output is never mistaken for a system fact. Amber means "needs you", never "waiting on someone else" |
| Surface | Off-white page, bordered cards, no gradients or glow. Glass only on the bottom nav. Hover-lift only on cards you can tap |
| Type | One `h1` per page through `PageHeader`; 600 is the heaviest weight; `tabular-nums` on every figure. Bangla line-heights switch automatically under `html[lang="bn"]` |
| Controls | Shared `Button` (including `loading` and a `danger-outline` variant), 48 px inputs, `Field` wires the label and the error, shared `Chip`/`ChipRow` and `Stepper`, 44 px minimum targets |
| Feedback | Every data block has a skeleton, an error with retry, and an empty state. Toasts can be paused and closed. Destructive confirms name what they destroy |
| Motion | One entrance per page from the shell; `m` + `LazyMotion domAnimation`; durations and easings from `motionTokens`; global `MotionConfig reducedMotion="user"`; exits only where `AnimatePresence` makes them real |
| Numbers | Every number through `formatNumber`, money through `formatBDT` (integer paisa in), dates through the Asia/Dhaka formatters |
| Shell | A new `AppHeader` with an account menu that holds Settings, Logout and the two destinations the six-tab bar has no room for. A real navigation top bar; page transitions |

Every screen was rebuilt on these rules: Home, Advisor, My Farm with a new `/farm/:id` detail, Market and checkout, My Orders, Sell Crop, Services, Wallet, Notifications, Settings, Onboarding, Login, Register, Reset, Legal and Admin.

The design tokens are documented in `docs/design-tokens.md` (rewritten for v3). The conventions drift list is in `docs/engineering/frontend-conventions.md` §11, re-verified on 2026-12-10.

**Preserved deliberately:**
- the service-worker kill switch;
- no VitePWA;
- no web Sentry;
- no state library;
- every element ID, accessible name and API call the tests depend on;
- every idempotency key (`checkout:pendingReqId`, `withdrawal:pendingReqId`);
- every AI-honesty marker: the disclaimer, `kbVersion`, refs, UNSOURCED, PENDING_REVIEW and "not an automatic diagnosis".

---

## 6. Open decisions for the owner

| ID | Decision | Why it is not decided here | Recommendation |
|---|---|---|---|
| OD-01 | What may a DEALER edit? (BE-03) | Needs a product-ownership column in both Prisma variants and both migration chains, plus a role-matrix change | Add `Product.ownerId`; DEALER edits only its own products; ADMIN edits all |
| OD-02 | BOOKING refund path (BE-04) | Refunds are permission-gated and separation-of-duties enforced; policy (full, partial, fee) is a business call | Mirror the ORDER refund path; until then, keep the interim block |
| OD-03 | Unlinking a farm from an organisation (BE-06) | Membership semantics | The farmer can unlink; org rights end at unlink |
| OD-04 | Account deletion with a positive wallet balance (BE-12) | Money held for a user is a legal and finance question | Block deletion until the balance is withdrawn or written off by an operator |
| OD-05 | Can users silence money notices? (BE-17) | Product and regulatory call | No: money and security notices bypass preferences |
| OD-06 | Territory-scoped role with no region (BE-20, ODL-007) | Policy | Deny by default, log loudly |
| OD-07 | The login claims "সরাসরি বাজার — ন্যায্য দাম, মধ্যস্বত্বভোগী নেই" ("Direct market, fair prices, no middlemen") and "AI কৃষকের হাতে" ("AI in the farmer's hands") (FE-31) | Owner-approved on 2026-11-12. The audit cannot verify "fair prices" or "no middlemen" against the product | Either substantiate them, or adopt checkable statements. A draft alternative is in the branch history (`61719f1`, `lib/i18n.ts`) |
| OD-08 | The mobile login layout (DA-12) | Owner-approved composition of 2026-11-12, replaced by the redesign | Review both on a phone (screenshots in §8); keep or restore |

---

## 7. Devil's advocate

This section argues against this report and this branch. Each point is a reason a reviewer could reject or slow the work, with my answer.

| ID | Challenge | Answer |
|---|---|---|
| DA-01 | *The same author audited the code and then graded its own fixes.* | True, and it is the biggest weakness here. Two mitigations: an independent adversarial reviewer found 8 issues the author missed (§4.4), and every Fixed claim cites a test or gate rather than an opinion. A human review is still needed |
| DA-02 | *Much of the audit was static reading, not runtime reproduction.* | Most web findings were confirmed by rendering (screenshots, e2e), and most backend fixes are test-proven against the old code. BE-19 remains unverified and is deferred, not fixed |
| DA-03 | *This lands a full redesign during a release-stabilisation window.* | Valid. CONTRIBUTING.md's window favours small changes. The branch is reviewable in seven commits, each gated on its own; it can be merged in that order or split further. Nothing was pushed to `main` |
| DA-04 | *"Latest tech stack" was requested, yet React 19, Tailwind 4, ESLint 9 and the `motion` package were not adopted.* | AGENTS.md §11 forbids dependency changes without an explicit request, and each is a breaking migration. Recommended order: ESLint 9 flat config → Tailwind 4 (token layer already CSS-variable based) → React 19 → `motion`. Each is its own PR with Dependabot policy applied (R-01…R-04) |
| DA-05 | *Removing the readiness ring removed the one "delightful" element on Home.* | The ring showed 94% computed from nothing the app measures. A beautiful number that is false is the defining case of AI slop. If the owner wants a score, it needs a defined, sourced formula first |
| DA-06 | *Flat and paper-like can read as plain.* | It is a deliberate trade for legibility on low-end screens and in sunlight. The visual interest now comes from the field photography, real data and type hierarchy, not effects. Screenshots in §8 let the owner judge |
| DA-07 | *The AI teal is close to the brand green.* | They differ in hue (teal vs green) and the AI surfaces also carry an "AI" label and icon, so colour is never the only signal. A colour-blind review on a real device is still advisable |
| DA-08 | *Logout is now one tap deeper (inside the account menu).* | True. It moved to make room for an account menu and to stop accidental logouts from the header. With unsynced changes it also asks first (FE-02) |
| DA-09 | *Ten-second error toasts are long.* | WCAG 2.2.1 favours enough time; errors carry the information needed to recover. Toasts pause on hover and focus and can be closed or swiped away, and they no longer cover dialog actions (AR-06) |
| DA-10 | *The weather limit (300 per user per hour) may throttle a power user.* | Home reads once per load and the cache absorbs repeats. The limit protects a paid upstream (BE-07). Watch the `429` rate after release |
| DA-11 | *BE-05 makes settlement stricter, so some payments now settle later (by webhook only).* | Intended: the poll used to settle payments the webhook would refuse (risk-flagged, wrong currency). Slower and correct beats fast and wrong on the money path |
| DA-12 | *The mobile login departs from an owner-approved, pixel-verified mock.* | Valid; this is OD-08. The redesign keeps the photo, brand, tagline, copy and the features strip in the same order, but swaps the full-bleed dark skin for a short photo header and a light form sheet. The owner decides; a revert is local to `AuthShell.tsx` |
| DA-13 | *Blocking cancellation of paid bookings (BE-04 interim) will create support load.* | True. A support ticket is better than captured money with no refund path. OD-02 removes the interim |
| DA-14 | *Four parallel agents built the screens; integration bugs are likely.* | That is why the integration commit was fully gated, a separate reviewer audited it, and the full chromium e2e suite was re-run (§8). The residual risk is in flows no test covers |
| DA-15 | *The splash is 1.7 s, which is slow for a cold start.* | It runs only on a cold start and has passed `splash-verify` with margin. It is also the first candidate to shorten if cold-start metrics disagree |
| DA-16 | *Admin labels now live outside the global dictionary.* | Deliberate, to keep operator-only vocabulary out of the farmer entry bundle. They keep the `{ bn, en }` shape and have their own tests |
| DA-17 | *The entry bundle is 131.9 kB against a 132 kB budget.* | Passing, but with no headroom; the next copy change may break it. Recommended: split `dict` by route so farmer screens don't carry every key (R-05). The budget must not be raised to make room |
| DA-18 | *Arbitrary Tailwind utilities grew from 208 to 220.* | True; FE-24 is only Partly fixed. Most of the new ones are token references (`text-[color:var(--…)]`). Promote the repeated ones to named utilities (R-06) |
| DA-19 | *Local e2e differs from CI (the dev database, STEP_UP_ENFORCEMENT).* | ADM-01 needs `E2E_DB_URL` pointed at `dev.db` locally; CI sets its own. UX-02 had a real race on the baseline too (reproduced on `fe8ba7e`) and was hardened, not masked |
| DA-20 | *AR-04 was left as is.* | Disclosure before commitment is an honesty requirement; the churn is bounded (the server voids older intents). R-07 removes the trade-off properly |

---

## 8. Verification evidence (final, on the branch tip)

All results below were produced on Node 22.23.5 against the branch tip containing this report.

| Gate | Result |
|---|---|
| `npm run typecheck` | Clean |
| API `tsc -p tsconfig.build.json` and `tsc -p tsconfig.json` (tests included) | Clean |
| API suite (SQLite) | 155 files, **867 passed**, 2 skipped, 1 todo; coverage thresholds met. An order-dependent checkout test (`audit-events-and-trace`) was hardened to create its own product |
| API lint | 141 warnings (budget 143, baseline 140) |
| Web unit | 50 files, **378 passed** |
| Web lint | 0 warnings (budget 0) |
| `i18n:check` | 0 missing keys; inline language ternaries 0 (hard-zero ratchet) |
| Web build and preflight | Passed: entry 131.9 kB of 132; all JS 211.6 of 225; CSS 11.7 of 15; no raw hex; 117 classes resolve |
| `qa:knip`, jscpd (3%), `lint-budget`, `drift-check`, `todo-gate`, `claims-check`, `link-check`, `check-versions`, licence gate | All pass |
| Route matrix | Up to date (92 routes) |
| e2e chromium (full) | **83 passed**, 2 skipped, 1 failed: the dark-theme axe scan caught a selected-chip count (`text-white/85`) under AA contrast on `/notifications`. It was fixed (full white) and all 5 `a11y.spec` scans re-run green, so the suite is 84 passed, 2 skipped, 0 failed |
| Screenshots | 40 after-screenshots (light, dark, desktop) of every screen, compared with the 40 baseline shots |

---

## 9. Roadmap

| ID | Item | Effort | Depends on |
|---|---|---|---|
| R-01 | ESLint 9 flat config | S | Dependency approval |
| R-02 | Tailwind 4 migration (tokens are already CSS variables) | M | R-01 |
| R-03 | React 19 | M | R-02; check framer-motion and react-router compatibility |
| R-04 | `framer-motion` → `motion` package | S | R-03 |
| R-05 | Split `dict` by route to restore entry-bundle headroom (DA-17) | M | — |
| R-06 | Promote repeated arbitrary utilities to named utilities (FE-24) | S | — |
| R-07 | Read-only payment provider-mode endpoint so confirm can precede intent (AR-04) | S | Route matrix, contract fixture, OpenAPI |
| R-08 | Own tests for AuthShell, StepUpAuth, QuickServices (FE-35) | S | — |
| R-09 | Wire `typecheck:tests` into CI `quality-gates` (BE-23) | XS | DevOps owner |
| R-10 | Owner decisions OD-01…OD-08, then their implementation | — | Owner |
| R-11 | Run the firefox and webkit e2e projects; verify `:has()` toast placement (AR-06) | XS | CI |
| R-12 | Provider work-queue listing + `@@index([userId])` on ServiceProvider (BE-10) | M | Schema mirroring, route matrix |
| R-13 | Confirm as `role="alertdialog"`, with the 21 dialog selectors in unit and e2e tests updated in the same change (FE-41) | S | — |
