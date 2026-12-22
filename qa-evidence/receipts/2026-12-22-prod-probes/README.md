# Production truth probes — owner-run (WP-0.2 handover)

These probes need production credentials only the owner holds. Run them
read-only, paste the outputs back with values redacted where noted, and
the results are recorded here. Nothing below writes to production.

## 1. Demo-account exposure (MP-PRD-06, P0 candidate)

Against the production Neon database (read-only):

```sql
SELECT phone, role, status FROM "User"
WHERE phone IN ('01700000000','01700000001','01700000002','01700000003','01700000004');
```

Expected: **0 rows**. Any row is a P0: suspend the account at once
(`status` not `ACTIVE` revokes access on the next request), rotate every
admin password, then open an incident record.

## 2. Production configuration posture (MP-PRD-05, MP-SEC-02, MP-OPS-06)

```bash
curl -sH "Authorization: Bearer $METRICS_TOKEN" \
  https://agro-bridge-api-vantiq-systems.vercel.app/ready
```

Record from the response (names/booleans only): `payments.sandbox`,
`limiterStore`, `storage.durable`.

Then list the **names only** (never values) of production environment
variables in both Vercel projects (`vercel env ls`), and confirm which of
these exist: `ALLOW_PLACEHOLDER_PROVIDERS`,
`ALLOW_SANDBOX_PAYMENTS_IN_PRODUCTION`, `STEP_UP_ENFORCEMENT`,
`REDIS_URL`, `METRICS_TOKEN`, `CRON_SECRET`, `TOTP_ENCRYPTION_KEY`,
`SESSION_TRANSPORT`, `NATIVE_APP_ORIGINS`, `REGISTRATION_MODE`.

If sandbox payments are enabled in production, also count (read-only):

```sql
SELECT count(*) FROM "Order" WHERE "paymentStatus" = 'PAID';
SELECT count(*) FROM "Payment" WHERE status = 'SUCCEEDED';
```

## 3. Runtime actually in use (MP-DEP-02)

Export the "Node.js version" line from the latest production build log of
both Vercel projects. `engines.node` historically allowed a range, so
production may be building on a newer Node than the pinned 22.

## 4. Plan tiers (MP-OPS-06)

Confirm the Vercel plan (Hobby is non-commercial-use only) and the Neon
plan with its history-retention window; confirm the retired Render
service is deleted with its environment variables.

## 5. Before deploying the session-transport change

Set in the API project (production): `NATIVE_APP_ORIGINS=https://agrobridge.local`
(the Capacitor origin) — without it, a deployed APK falls back to
cookie-only transport and cannot refresh. `SESSION_TRANSPORT=legacy`
remains the one-release rollback switch.

## Recording results

Paste redacted outputs under this heading per probe with the date run.
A probe that has not run stays `BLOCKED BY OWNER`; it never counts as a
pass.
