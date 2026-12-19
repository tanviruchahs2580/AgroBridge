# WP-1.2 — Product-truth guards

> **For agentic workers:** implement task by task, test first: each task's test is written, seen to fail, then made to pass. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** production never presents simulated weather or unsourced treatment guidance as real advice.

**Architecture:** the weather route reports `simulated` and, in production, derives no advisories from a sample provider; the web labels sample weather in the existing provenance line and stops treating an empty advisory list as good news. Advisory answers serve an unsourced entry's non-treatment sentences only (`AI_UNSOURCED_TREATMENT_MODE`, default `withhold`), on both the offline and the hosted path.

**Tech stack:** Express 4, Zod, vitest (API); React 18, vitest (web); recorded contract fixture `contracts/api-response-shapes.json`.

**Spec:** `docs/remediation/master-plan-2026-12-17.md` §8.3 "WP-1.2", decisions D-12 (withhold) and D-23 (sample-weather label), finding register MP-PRD-01, MP-PRD-02, MP-PRD-07.

## Global constraints

- UI freeze (D-10): the only pixel changes are the pre-listed safety copy — the sample-data label in the provenance line and the readiness ring no longer scoring sample weather.
- No agronomy content is authored: withholding removes sentences; it never adds or rewrites one.
- Money, time, phone and RBAC rules are untouched. `GET /api/v1/weather` keeps `requireAuth`.
- Contract change is additive: `simulated: boolean` is a new field; `risks` may now be empty, which no deployed client mishandles (see Compatibility).
- Tests only grow; the API coverage floors (82 / 72 / 84 / 84) and the web lint budget (0 warnings) may not fall.

## Compatibility

- **Additive** for every client: a deployed web bundle or Android build that does not know `simulated` ignores it and still renders. An older client receiving `risks: []` shows no advisory; its readiness ring would award the empty-list bonus until it updates, which is the pre-existing behaviour for a payload with no actionable risk and is no worse than today's fixture-derived advisories.
- The web half ships in the same pull request and closes that gap.

## Review Focus

- Sample weather in production with `ALLOW_PLACEHOLDER_PROVIDERS=1`: expect the reading, labelled, and no advisory — task 1.
- A real provider in production: expect `simulated: false` and advisories as today — task 1.
- Sample weather outside production (the local demo): expect advisories still derived, so the demo is unchanged — task 1.
- An entry whose every sentence is treatment (the urea schedule): expect the existing abstain answer plus the referral, with no citations — task 3.
- A `REVIEWED` entry in withhold mode: expect its guidance served whole — task 3.
- The hosted model repeating a dose from memory: expect the dose sentence removed from the served answer — task 4.

---

### Task 1: Weather reports `simulated`; production derives no advisories from a sample

**Files:**
- Modify: `apps/api/src/providers/weather/types.ts`, `apps/api/src/providers/weather/mock.ts`
- Modify: `apps/api/src/modules/weather/routes.ts`
- Test: `apps/api/tests/weather-simulated-production.test.ts` (new), `apps/api/tests/weather-provenance.test.ts`

- [x] **Step 1: Write the failing tests**

`weather-simulated-production.test.ts` boots with `NODE_ENV=production` and `ALLOW_PLACEHOLDER_PROVIDERS=1`, replaces `getWeatherProvider` through `vi.mock`, and asserts:

```ts
expect(res.body.data.simulated).toBe(true);
expect(res.body.data.risks).toEqual([]);
expect(typeof res.body.data.current.tempC).toBe("number");
```

and, with `OpenWeatherProvider` and a stubbed `fetch` returning a 36 °C reading:

```ts
expect(res.body.data.simulated).toBe(false);
expect(res.body.data.risks.length).toBeGreaterThan(0);
```

`weather-provenance.test.ts` gains: the mock envelope outside production has `simulated === true` and a non-empty `risks`.

- [x] **Step 2: Run both files and confirm the new assertions fail** on `simulated` being `undefined` and on production risks being non-empty.
- [x] **Step 3: Implement.** `WeatherProvider` gains `readonly simulated?: boolean`; `MockWeatherProvider` sets `true`. The route adds `simulated: provider.simulated === true` to the envelope and computes `risks` as `[]` when `simulated && isProd`, otherwise as today.
- [x] **Step 4: Both files pass.**
- [x] **Step 5: Regenerate the contract fixture** with `WRITE_CONTRACT_FIXTURE=1` on `tests/response-contract.test.ts`.

### Task 2: The web labels sample weather and does not score it as good news

**Files:**
- Modify: `apps/web/src/lib/api-types.ts`, `apps/web/src/lib/i18n.ts`, `apps/web/src/features/home/weatherProvenance.ts`, `apps/web/src/features/home/Home.tsx`
- Test: `apps/web/src/features/home/weatherProvenance.test.ts`, `apps/web/src/features/home/Home.test.tsx`

- [x] **Step 1: Write the failing tests.** The provenance line for `{ source: "mock", simulated: true }` contains the sample-data label and never `mock`, in both languages; for `{ source: "openweather", simulated: false }` it still shows `openweather`. `Home.test.tsx`: a payload with `risks: []` renders the ring at the score that farms and crop cycles alone produce (no weather term).
- [x] **Step 2: Confirm they fail** on the missing label and on the ring including the empty-list bonus.
- [x] **Step 3: Implement.** `WeatherData.simulated?: boolean` (optional: an older API may omit it). `weatherProvenanceLine` uses `t("weatherSampleData", lang)` in place of the source id when `simulated`. `computeHealthScore`: the weather term applies only when `weather.risks.length > 0` — an empty list means no advisory was computed, neither good news nor bad.
- [x] **Step 4: Web gates pass** — `typecheck`, `lint`, `test:unit`, `i18n:check`, `build`, `preflight`.

### Task 3: Unsourced treatment guidance is withheld by default (offline engine)

**Files:**
- Create: `apps/api/src/providers/ai/treatment.ts`
- Modify: `apps/api/src/config/env.ts`, `.env.example`, `docs/env-reference.md` (regenerated), `apps/api/src/providers/ai/offline-engine.ts`
- Test: `apps/api/tests/ai-unsourced-treatment-mode.test.ts` (new)

**Interfaces:**
- `splitSentences(text: string): string[]`
- `servedGuidance(entry, lang, mode): { text: string; withheld: boolean }` — for an `UNSOURCED` entry in `withhold` mode, the entry's sentences that do not name or dose an agrochemical input; otherwise the entry's answer unchanged.
- `env.AI_UNSOURCED_TREATMENT_MODE: "withhold" | "warn"`, default `"withhold"`.

- [x] **Step 1: Write the failing tests.** Default mode, the question "ধানে কত ইউরিয়া দেব?" returns an answer with no digit-followed-by-unit (`kg`, `কেজি`, `g`, `গ্রাম`, `ml`, `মিলি`), carries the expert-verification referral, and cites no source. Every built-in entry, in both languages, serves text that `containsAgrochemGuidance` rejects. A `REVIEWED` entry is served whole. In `warn` mode the current behaviour holds: the urea schedule and the review-pending note.
- [x] **Step 2: Confirm they fail** on the default mode being unknown and on doses being served.
- [x] **Step 3: Implement.**
- [x] **Step 4: The new file passes and the existing AI suite still passes** — any existing test that asserts warn-mode text opts into `warn` explicitly, with its assertions unchanged.
- [x] **Step 5: Regenerate `docs/env-reference.md`** with `generate-env-reference.mjs`; the env-parity test passes.

### Task 4: The hosted path withholds the same sentences

**Files:**
- Modify: `apps/api/src/providers/ai/openai-compat.ts`
- Test: `apps/api/tests/ai-provider-adapter.test.ts`

- [x] **Step 1: Write the failing test.** With the hosted provider stubbed to echo a dose sentence, the messages posted contain no dose figure from the unsourced entry and the served answer has that sentence removed, with the referral appended.
- [x] **Step 2: Confirm it fails.**
- [x] **Step 3: Implement.** The grounding passed to `buildChatMessages` uses `servedGuidance`; the generated answer is passed through the same sentence filter; the referral replaces the review-pending note when something was withheld.
- [x] **Step 4: The file passes.**

### Task 5: Claims match what ships

**Files:**
- Modify: `README.md`, `docs/STATUS.md`, `docs/ai.md`, `docs/weather.md`

- [x] README describes the advisor as a pilot knowledge base under agronomist review and disease photos as sent for expert review.
- [x] `docs/STATUS.md` weather and advisory rows state the guard.
- [x] `node scripts/qa/claims-check.mjs` and `node scripts/qa/link-check.mjs` pass. Store-listing and legal copy are left for the owner (plan §0.4).

### Task 6: Ship

- [x] Commit with explicit paths; `npx commitlint --from origin/main --to HEAD` clean.
- [ ] Push, open the pull request with the evidence, wait for every check, squash-merge.
- [ ] Update `docs/remediation/PROGRESS.md`, the finding register and the execution ledger.

## Local evidence (2026-12-20, Node v24.19.0 on the development machine — not the pinned runtime, so not transferable; CI is authoritative)

| Gate | Command | Result |
|---|---|---|
| Typecheck | `npm run typecheck` | exit 0 |
| API suite (SQLite, private `TEST_DB_FILE`, single-file) | `npx vitest run --no-file-parallelism` | 191 files passed; 1066 passed, 2 skipped, 1 todo; exit 0 |
| API lint | `cd apps/api && npx eslint src tests` | 0 errors, 143 warnings (budget 143); exit 0 |
| Web unit | `npm run test:unit --workspace apps/web` | 44 files, 334 passed; exit 0 |
| Web lint / copy parity | `npm run lint --workspace apps/web`; `npm run i18n:check --workspace apps/web` | exit 0; exit 0 |
| Web build / byte budgets | `npm run build --workspace apps/web`; `npm run preflight --workspace apps/web` | exit 0; exit 0 (entry 129.6 kB of 132 kB) |
| Generated docs | `generate-env-reference.mjs --check`, `generate-openapi.mjs --check`, `route-matrix.mjs --check`, `gen-erd.mjs --check`, `scripts/drift-check.mjs` | all exit 0 |
| Static gates | `check-versions`, `todo-gate`, `link-check`, `claims-check`, `qa:versioncode`, `qa:jscpd`, `lint-budget`, `node --test scripts/qa/product-claims.test.mjs` | all exit 0 |
| Commit messages | `npx commitlint --from origin/main --to HEAD` | exit 0 |

Not run locally: `qa:knip` (the tool cannot start on this machine), the PostgreSQL suite and Playwright
(no usable Docker; port 5173 reserved) — each runs in CI on the pull request.
