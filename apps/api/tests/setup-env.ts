// Runs in every vitest worker BEFORE app modules are imported.
process.env.NODE_ENV = "test";
process.env.DATABASE_URL = process.env.DATABASE_URL ?? "file:./test.db";
process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET ?? "test-access-secret-0123456789abcdef";
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET ?? "test-refresh-secret-fedcba9876543210";
process.env.WEATHER_PROVIDER = process.env.WEATHER_PROVIDER ?? "mock";
process.env.AI_PROVIDER = process.env.AI_PROVIDER ?? "offline";
process.env.PAYMENT_PROVIDER = process.env.PAYMENT_PROVIDER ?? "sandbox";
// Required by the SSLCommerz webhook signature path; must exist before the app
// (and its env schema) is imported by tests/helpers.js. STORE_ID is inert
// while PAYMENT_PROVIDER stays "sandbox" — it exists so the live adapter can
// be constructed and exercised against a stubbed fetch
// (payments-reconciliation-amount.test.ts).
process.env.SSLCOMMERZ_STORE_PASSWORD = process.env.SSLCOMMERZ_STORE_PASSWORD ?? "test-store-password";
process.env.SSLCOMMERZ_STORE_ID = process.env.SSLCOMMERZ_STORE_ID ?? "test-store-id";
// Dev-only auth shortcuts as an EXPLICIT switch (F-77): the suite registers
// hundreds of accounts and drives the OTP flows directly, so it opts in the
// same way a developer running the local stack does. Without this the suite
// would exercise the production verification path for every helper — which is
// a different test, not a broken one, and would hide the shortcut branch.
process.env.DEV_AUTH_SHORTCUTS = process.env.DEV_AUTH_SHORTCUTS ?? "1";
// Guards the scheduled-ops endpoint (tests/ops-retention-endpoint.test.ts);
// must exist before the app's env schema parses.
process.env.CRON_SECRET = process.env.CRON_SECRET ?? "test-cron-secret";
// The auth suites deliberately exercise brute-force paths (per-account lock
// thresholds, timing equalisation) which exceed the human-scale per-IP login
// policy. The limiter's own behaviour is pinned by auth-rate-limit-envelope
// (OTP limiter) and rate-limit-envelope (financial limiter) tests; CI sets this
// same documented variable for its e2e job.
process.env.LOGIN_RATE_LIMIT_MAX = process.env.LOGIN_RATE_LIMIT_MAX ?? "500";
// SEC-04: the step-up gates (withdrawals, account deletion) stay ENFORCED in
// the suite so their behaviour is pinned regardless of the SMS provider the
// CI/local environment happens to run (production waives them while SMS is a
// placeholder — see stepUpEnforcementEnabled in config/env.ts).
process.env.STEP_UP_ENFORCEMENT = process.env.STEP_UP_ENFORCEMENT ?? "1";
// The suite predates the Origin-based transport split: helpers and journey
// tests drive the body transport supertest-style (no Origin header), so the
// default suite runs `legacy`; auth-transport-origin.test.ts flips it to
// origin-policy for its cases and restores this after itself.
process.env.SESSION_TRANSPORT = process.env.SESSION_TRANSPORT ?? "legacy";
// AUTH-18: every TOTP suite runs with sealed secrets (a fixed, test-only key).
process.env.TOTP_ENCRYPTION_KEY = process.env.TOTP_ENCRYPTION_KEY ?? "0f1e2d3c4b5a69788796a5b4c3d2e1f00f1e2d3c4b5a69788796a5b4c3d2e1f0";

export {};