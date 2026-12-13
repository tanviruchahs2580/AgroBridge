# Receipts — committed verification records

A receipt records what was run, where, on which commit, and what came out — so a later reader can
re-run the same commands instead of trusting prose. This directory is the **committed** evidence
store: `.gitignore` keeps `qa-evidence/*` out of the repository except for this directory
(`.gitignore:89-92`). Raw logs, probe scripts and screenshots stay
untracked in `qa-evidence/` (and in operator workspaces); CI run IDs are the durable evidence for
anything CI produces.

## Index

| Receipt | Date | Baseline | What it covers |
|---|---|---|---|
| [2026-10-17-rounds-10-11.md](2026-10-17-rounds-10-11.md) | 2026-10-17 | `e2741f9` (round 10 + review); round-11 figures from `e665b78`/`1a682e6` | Play-launch preparation and live-delivery rounds: API suite 149/1 skip, web unit 108, typecheck/builds, e2e 24/24, functional sweep (local 39/39, production 38 pass / 2 deliberate skips), production dependency audit clean |
| [2026-10-18-live-verification.md](2026-10-18-live-verification.md) | 2026-10-18 | `6282ca8` (both Vercel projects serving it) | Is production running the reviewed source: local gates on the workstation, PostgreSQL 17 suite, production walkthrough of every screen/parameter, and the defect that walkthrough found |
| [2026-10-18-schema-drift-and-release-contract.md](2026-10-18-schema-drift-and-release-contract.md) | 2026-10-18 | `6786a24` | Production schema drift: three migrations unapplied in production while gates stayed green; the fixes and the release-contract check that now compares the applied chain with the repository (ADR-0007) |
| [2026-10-18-web-edge-and-delivery-perf.md](2026-10-18-web-edge-and-delivery-perf.md) | 2026-10-18 | `6897e7b` (after PR #31) | The static site's edge policy (CSP and friends), before/after live header measurements, and the delivery performance numbers with the guard that fails on divergence (ADR-0008) |
| [2026-11-03-quiet-surfaces.md](2026-11-03-quiet-surfaces.md) | 2026-11-03 | `b8ae2b0`, rebased onto `dd58587` (`refactor/quiet-surfaces`) | The web copy/layout simplification pass: 81 dictionary entries removed (612 → 531), typecheck, lint, unit 214, build, i18n, lint budget, docs gates, e2e chromium 91 + firefox/webkit 12 on an isolated stack (incl. the `E2E_DB_URL` note for `[ADM-01]`), and the 390/1280 visual review |
| [2026-12-12-backend-audit.md](2026-12-12-backend-audit.md) | 2026-12-12 | `fe8ba7e` → `185c87d` (`claude/sweet-bardeen-8pfvgl`) | Backend audit and remediation: typecheck, API suite on SQLite 915 passed and on PostgreSQL 16 916 passed (159 files each), web unit 331, lint budget api 137/143, the structural and docs gates, and the deviations (PostgreSQL 16, not 17; an edit overlapped the PostgreSQL baseline) |
| [2026-12-12-backend-audit-wave2.md](2026-12-12-backend-audit-wave2.md) | 2026-12-12 | `185c87d` → `cd11be8` (`claude/sweet-bardeen-8pfvgl`) | Backend audit waves 2–3: typecheck, API suite on SQLite 1049 passed and on PostgreSQL 16 1050 passed (189 files each; coverage 89.74/81.49/93.68/92.38), migration drift on both chains, web unit 331, lint budget api 136/143, promtool, structural and docs gates, and the deviations (compose/Docker changes not executed; PostgreSQL 16, not 17; four over-long commit headers reworded with approval) |

## The remediation wave (2026-10-19)

No receipt for the remediation wave is committed in this directory yet as of 2026-10-19. Its
gate results were produced as run logs outside the committed tree, and the durable evidence is
CI: the workflow runs for the branch are the record of what passed, and the code/document state
at the merge commit is what reviewers check against. When a wave receipt is committed here, use
the naming and template below so the set stays uniform.

## Adding a receipt

Conventions used by every file above:

1. **Name:** `YYYY-MM-DD-<topic>.md` (a second receipt on the same day gets a distinct topic).
2. **Header:** why the file exists, the machine/tool versions, and the exact baseline commit.
3. **Body:** a table of gate → command → result, with the actual numbers; deviations and
   re-runs recorded rather than hidden (the existing receipts keep their mid-round failures and
   the reason).
4. **Durability rule:** if CI produced the result, record the run/job ID; if the workstation
   produced it, record the command so it can be reproduced.
5. **Scope rule:** receipts record observations; they do not restate audit findings or make
   forward-looking claims. If a number moves later, add a new receipt — do not edit the old one's
   numbers.

Related, not receipts: `docs/qa/test-traceability.md` (capability → test → CI job map),
`docs/qa/flake-register.md` (non-reproducing failures and their assessment), and
`qa-evidence/` at the top level (untracked working logs and probe scripts).
