# Runbook — Rollback (Vercel instant rollback, database compatibility)

Production is two Vercel projects (`agrobridge-web`,
`agro-bridge-api-vantiq-systems`) over one Neon PostgreSQL database; see
`live-deployment.md` for the topology. This runbook is the reverse path:
how to put the previous release back, and the migration discipline that
makes rollback safe. **Rehearsal status: not yet rehearsed end-to-end**
(planned with the staging environment); timings below are recorded here
after the first rehearsal.

## The rule that makes rollback possible

Every migration ships **expand → migrate → contract** across at least two
releases: a migration may add columns/tables or widen constraints, but
must never drop, rename, or narrow anything the previous release still
reads. The contract step (dropping the old shape) ships only in the
*next* release, after the expand release is live and healthy. If a deploy
is rolled back, the old code must find the schema it expects — that is
the whole reason for the rule. A migration that breaks the previous
release makes `vercel rollback` unsafe; treat such a migration as a
release blocker at review time.

## Instant rollback (Vercel deployment promotion)

Vercel keeps previous production deployments; rollback is a promotion,
not a rebuild:

1. Identify the last known-good deployment in each project (Vercel
   dashboard → Deployments, or `vercel ls`). The deployed commit is also
   printed by `GET /health` (`commit` field) and stamped into the web
   bundle's `version.json`.
2. Promote that deployment to production in **both** projects:
   `vercel promote <deployment-url>` (or the dashboard's "Promote to
   Production"). Promote the API first, then the web, so the older web
   bundle never talks to a newer API than it was built against — the API
   contract is additive, but ordering this way removes the question.
3. Verify: `GET /ready` on the API returns `ready: true`, `db: true`,
   and the expected `schema.latest`; load the web app and run one
   signed-in smoke (login → home renders → one read).
4. Record the incident: what was promoted, from/to commits, wall-clock
   time, and the failure signature in `qa-evidence/receipts/`.

No database step is needed for a code rollback while the compatibility
rule above holds. If a release violated it, stop: rolling code back
against an incompatible schema can corrupt reads. Escalate to the
database owner instead (Neon point-in-time restore to a new branch is
the recovery path; see `restore-drill.md` for the drill tooling).

## Session-transport rollback (one-release switch)

`SESSION_TRANSPORT=legacy` restores dual (body + cookie) refresh-token
transport for one release without a redeploy of code — flip the env var
in the API Vercel project and redeploy/promote. Use it if the
origin-policy transport misbehaves in production topology; reverting to
a previous deployment (above) also works and is preferred if the new
release is suspect for any other reason.

## Rehearsal checklist (staging, once it exists)

- [ ] Deploy N+1 carrying an expand-only migration; confirm `/ready`.
- [ ] Promote deployment N; confirm health, schema state, and one
      signed-in journey against the N schema expectations.
- [ ] Time both directions; record RTO in `qa-evidence/receipts/`.
- [ ] Restore drill: point-in-time restore of the staging branch to a
      new branch at T−1h; row counts + smoke queries; record RPO/RTO.
