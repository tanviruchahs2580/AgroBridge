import { z } from "zod";

// Load ./.env when present (PLT-11). Node's built-in loader replaces
// `dotenv/config`, which was a devDependency imported at runtime — it reached
// the production image only through transitive hoisting. Like dotenv, it never
// overrides a variable the environment already sets; a missing file is normal
// (production reads the real environment).
try {
  process.loadEnvFile();
} catch (e) {
  if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
}

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  WEB_ORIGIN: z.string().default("http://localhost:5173"),
  /**
   * The dev-only auth shortcuts, as an EXPLICIT switch.
   *
   * Two behaviours hang off "not production" in `modules/auth/routes.ts`: a new
   * registration is created with `phoneVerified: true`, and
   * `/auth/otp/request` + `/auth/password/forgot` echo the OTP code in the
   * response as `devCode`. `NODE_ENV` defaults to `development`, so a
   * deployment that simply forgot to set `NODE_ENV=production` auto-verified
   * every phone and returned every OTP in the API response — an OTP bypass
   * reachable by operator omission.
   *
   * They now require this variable to be `1`, IN ADDITION to being outside
   * production. Setting it is the deliberate act of accepting that phone
   * verification and OTP secrecy are disabled on this instance; CI/tests and
   * the local stack set it, a deployment never does. `docs/env-reference.md`
   * records the rule.
   */
  DEV_AUTH_SHORTCUTS: z.enum(["0", "1"]).optional(),
  /**
   * Production escape hatch that re-admits http://localhost origins into the
   * CORS allow-list. Only the local docker stack needs it (NODE_ENV=production
   * there, but the web UI is served from http://localhost:8080). Never set it
   * on a real deployment — a live allow-list containing a dev origin lets any
   * locally-served page make cross-origin calls to this API.
   */
  ALLOW_DEV_ORIGINS: z.enum(["0", "1"]).optional(),
  /**
   * Public base URL of THIS API (no trailing /api/v1). Needed so a payment
   * gateway can post the buyer back to us; derived from the request when unset.
   */
  API_PUBLIC_URL: z.string().url().optional(),
  DATABASE_URL: z.string().min(1),
  /**
   * Prisma pool size for this instance. Unset keeps Prisma's default
   * (`cpus * 2 + 1`), which was 9 connections on the audited box — the fleet's
   * total must stay inside the database's own `max_connections`, so the right
   * value depends on how many instances run, not on a constant. Applied to
   * PostgreSQL URLs only; the SQLite dev/test profile is untouched.
   */
  DATABASE_CONNECTION_LIMIT: z.coerce.number().int().positive().optional(),
  /**
   * Seconds a request may wait for a free pool connection before failing
   * (Prisma default: 10). On expiry the API answers 503 + Retry-After rather
   * than a bare 500 (see errorHandler's P2024 mapping).
   */
  DATABASE_POOL_TIMEOUT_SECONDS: z.coerce.number().int().positive().optional(),
  JWT_ACCESS_SECRET: z.string().min(16),
  JWT_REFRESH_SECRET: z.string().min(16),
  ACCESS_TOKEN_TTL: z.string().default("15m"),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(7),
  RATE_LIMIT_WINDOW_MINUTES: z.coerce.number().positive().default(15),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(300),
  /**
   * Login attempts per window per ACCOUNT (from the 10k audit). Keyed by the
   * account an attempt names, not by address, so one neighbour behind a carrier
   * NAT cannot spend a user's budget — see middleware/rateLimitKeys.ts. CI's e2e
   * job raises it for its throwaway instance because a browser suite signs in far
   * more often than a person (observed 2026-10-17).
   */
  LOGIN_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(20),
  /**
   * Refresh rotations per window per PRESENTED TOKEN. /refresh used to
   * share the login limiter, whose key fell back to the shared address for a
   * body with no phone — a few dozen users behind one carrier-NAT address could
   * log each other out mid-session. Keyed on the token fingerprint now, so the
   * budget belongs to the session rather than the address; address-level flood
   * control remains on the global limiter (see middleware/rateLimitKeys.ts).
   */
  REFRESH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(60),
  /**
   * Account creations per window per ADDRESS. Deliberately still address-keyed:
   * this is the mass-registration control and the key would otherwise be
   * attacker-supplied. Raise it on deployments that legitimately serve a large
   * shared address (a village kiosk or a campus NAT).
   */
  REGISTER_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),
  /**
   * Worker threads used for bcrypt hashing. Unset selects
   * `min(4, cores - 1)`. `0` disables the pool and hashes on the event loop —
   * the pre-fix behaviour, kept as an operational escape hatch.
   */
  BCRYPT_POOL_SIZE: z.coerce.number().int().min(0).max(16).optional(),
  /**
   * Largest number of requests this instance will work on at once. Beyond it the
   * API answers 503 + Retry-After instead of queueing without bound.
   *
   * Measured on the audited box (one instance, ~150 req/s sustainable for a
   * mixed authenticated read load), under a deliberately unbounded 1 000-user
   * burst of the same query mix:
   *
   *   ceiling 256  → 11 438 req served, 143 req/s, p50 1 142 ms, 14.6 % over 30 s, 0 shed
   *   ceiling 24   → 27 267 req handled, 341 req/s, p50 385 ms, 6.1 % over 30 s, 21 807 shed
   *   guard off    → 12 203 req served, 153 req/s, p50 954 ms, 13.1 % over 30 s
   *
   * Too high a ceiling protects nothing: the excess waits in the socket accept
   * backlog, where no middleware runs, so it is neither admitted nor refused and
   * the caller still waits ~50 s. Sized near what the instance actually sustains,
   * the guard turns that wait into an immediate retryable refusal — three times
   * better p50 and 2.4x fewer timeouts, while serving more requests overall.
   * Tune it to the instance; see docs/operations.md. `0` disables the guard.
   */
  MAX_CONCURRENT_REQUESTS: z.coerce.number().int().nonnegative().default(128),
  /**
   * Socket-level timeouts, in milliseconds. Node's defaults are 300 s for
   * a whole request and 60 s for headers, so a stalled or queued request could be
   * held for minutes — longer than any client waits. Both are shortened to fail
   * before the web client's own 45 s timeout expires.
   */
  REQUEST_TIMEOUT_MS: z.coerce.number().int().positive().default(30_000),
  HEADERS_TIMEOUT_MS: z.coerce.number().int().positive().default(20_000),
  /**
   * Idle keep-alive socket lifetime. Unset keeps Node's 5 s default, which is the
   * safe ordering in front of a typical 60 s load-balancer idle timeout: the
   * server closes an idle connection before the balancer tries to reuse it. Only
   * set this when the balancer in front closes idle connections first, and then
   * set it above that idle timeout — and raise HEADERS_TIMEOUT_MS above this value
   * too, or a connection can be closed while its next request's headers are still
   * arriving.
   */
  KEEPALIVE_TIMEOUT_MS: z.coerce.number().int().positive().optional(),
  /**
   * Cap on simultaneous open connections to this instance. Unset keeps Node's no
   * limit. The one measured fact that makes this worth having: at 10 000
   * concurrent sessions the in-process admission guard capped the requests it
   * *handled* (256) while excess demand piled up in the socket accept backlog
   * invisible to it, so callers still waited ~50 s. Refusing the connection at the
   * edge — a faster failure than any application-level response — is what a proxy
   * or load balancer is there to do, and this is that knob inside the process.
   * Set it well above legitimate concurrency, next to whatever sits in front.
   */
  SERVER_MAX_CONNECTIONS: z.coerce.number().int().positive().optional(),
  TRUST_PROXY: z.union([z.coerce.number().int().min(0), z.literal("false")]).default(1),
  METRICS_TOKEN: z.string().optional(), // when set, /metrics requires Authorization: Bearer <token> in production
  /** When set, Vercel cron jobs send it as `Authorization: Bearer <token>`; the ops endpoints fail closed without it. */
  CRON_SECRET: z.string().optional(),
  /**
   * 32-byte key (64 hex chars) that seals TOTP secrets at rest with AES-256-GCM
   * (AUTH-18). Unset = secrets are stored as plaintext base32, as before; set it
   * in production. Legacy plaintext rows keep working and are sealed on their
   * next accepted code. Rotating it strands sealed secrets (re-enrolment needed).
   */
  TOTP_ENCRYPTION_KEY: z.string().regex(/^[0-9a-fA-F]{64}$/, "TOTP_ENCRYPTION_KEY must be 64 hex characters (32 bytes)").optional(),
  /**
   * Who may register while SMS cannot deliver. `open` (default) preserves
   * pilot behaviour: registration issues tokens before phone verification.
   * `verified-only` lets unverified accounts read but answers every write
   * outside /auth with PHONE_NOT_VERIFIED. `closed` refuses registration
   * (403) unless the normalized phone is in REGISTRATION_ALLOWED_PHONES.
   * Flip to `closed`/`verified-only` when real SMS lands (owner decision).
   */
  REGISTRATION_MODE: z.enum(["open", "verified-only", "closed"]).default("open"),
  /** Comma-separated phone numbers admitted while REGISTRATION_MODE=closed. */
  REGISTRATION_ALLOWED_PHONES: z.string().optional(),
  /**
   * Session transport policy. `origin-policy` (default): requests from a web
   * Origin (or no Origin) are cookie-only — responses never carry a refresh
   * token and a body-carried one is rejected; requests from an origin listed
   * in NATIVE_APP_ORIGINS keep the body transport. `legacy` restores dual
   * transport for one release as the rollback switch.
   */
  SESSION_TRANSPORT: z.enum(["origin-policy", "legacy"]).default("origin-policy"),
  /** Comma-separated native-app origins (e.g. the Capacitor origin) that keep body transport. */
  NATIVE_APP_ORIGINS: z.string().optional(),
  /** pino level (debug|info|warn|error|silent); unset = info, silent in tests. */
  LOG_LEVEL: z.string().optional(),
  REDIS_URL: z.string().optional(), // when set, rate limiting uses Redis (multi-instance safe)
  WEATHER_PROVIDER: z.enum(["mock", "openweather"]).default("mock"),
  OPENWEATHER_API_KEY: z.string().optional(),
  /**
   * How long a successful weather fetch is reused, keyed by rounded location
   *. 0 disables caching. Provider failures are never served from
   * cache as "current" — a failure is an honest error, not stale data.
   */
  WEATHER_CACHE_TTL_SECONDS: z.coerce.number().int().nonnegative().default(600),
  AI_PROVIDER: z.enum(["offline", "openai-compatible"]).default("offline"),
  /**
   * What an UNSOURCED knowledge-base entry may serve. `withhold` removes every
   * sentence that names or doses a fertiliser or pesticide and appends the
   * expert-verification referral; `warn` serves the entry unchanged with the
   * review-pending note. The default withholds: a warning does not undo a
   * wrong dose.
   */
  AI_UNSOURCED_TREATMENT_MODE: z.enum(["withhold", "warn"]).default("withhold"),
  OPENAI_API_KEY: z.string().optional(),
  OPENAI_BASE_URL: z.string().url().default("https://api.openai.com/v1"),
  OPENAI_MODEL: z.string().default("gpt-4o-mini"),
  AI_MONTHLY_BUDGET_PAISA: z.coerce.number().int().positive().default(500_00), // soft spend cap (৳500 default)
  /**
   * One account's monthly share of the hosted AI spend (AI-5). Without it the
   * tenant budget above was a single pool, so one heavy account could exhaust
   * it and lock every other farmer out for the month. Default ৳50: a tenth of
   * the default tenant budget.
   */
  AI_USER_MONTHLY_BUDGET_PAISA: z.coerce.number().int().positive().default(50_00),
  /**
   * Advisory requests per hour PER USER. The quota is now charged to the
   * account rather than to the caller's address, so the fleet-wide ceiling is
   * (active users x this) — the monthly budget breaker above guards spend, and
   * this is the per-user fairness knob.
   */
  AI_HOURLY_LIMIT: z.coerce.number().int().positive().default(30),
  AI_COST_PER_1K_TOKENS_PAISA: z.coerce.number().nonnegative().default(0),
  PAYMENT_PROVIDER: z.enum(["sandbox", "sslcommerz"]).default("sandbox"),
  SSLCOMMERZ_STORE_ID: z.string().optional(),
  SSLCOMMERZ_STORE_PASSWORD: z.string().optional(),
  // Only the literals are accepted: sslcommerzMode treats every value
  // except the literal "false" as the sandbox host, so "False", "0" or "1"
  // used to fall through to sandbox silently. Fail fast at parse time instead.
  SSLCOMMERZ_SANDBOX: z.union([z.literal("true"), z.literal("false")]).optional(),
  /**
   * Explicit, auditable opt-in for simulated payments on a production
   * deployment (pilots/demos only). Without it, a production deployment with
   * the sandbox provider refuses to fabricate a successful payment — see
   * modules/payments/routes.ts.
   */
  ALLOW_SANDBOX_PAYMENTS_IN_PRODUCTION: z.enum(["0", "1"]).optional(),
  SMS_PROVIDER: z.enum(["sandbox", "none", "http"]).default("sandbox"),
  /**
   * enforces the step-up gates on withdrawals and account deletion.
   * Auto-on when SMS actually delivers (`SMS_PROVIDER=http`); an explicit
   * opt-out (`0`) or opt-in (`1`) overrides that for deployments running the
   * accepted placeholder providers — a gate whose code can never be delivered
   * would strand pilot users on the Play-mandated deletion path. Waived
   * enforcement is listed in the startup placeholder manifest and closes
   * automatically the moment SMS delivers.
   */
  STEP_UP_ENFORCEMENT: z.enum(["0", "1"]).optional(),
  /**
   * when "1", a production boot without REDIS_URL refuses to start —
   * per-instance in-memory limiters are then a configuration error instead of
   * a quiet fail-open (ADR-0010 stays: the store itself still fails open on
   * Redis errors). Default off; the operator flips it after provisioning Redis
   * (see docs/runbooks/redis-limiter.md).
   */
  REQUIRE_REDIS_LIMITER: z.enum(["0", "1"]).optional(),
  /**
   * Generic HTTP SMS gateway (SMS_PROVIDER=http): a POST endpoint that
   * receives `{ to, text }` with an optional bearer token and sender id.
   * Keeping it provider-agnostic means activating real OTP delivery is an
   * operator env change, not a code change.
   */
  SMS_API_URL: z.string().url().optional(),
  SMS_API_KEY: z.string().optional(),
  SMS_SENDER_ID: z.string().optional(),
  STORAGE_PROVIDER: z.enum(["local", "s3", "db"]).default("local"),
  /** Base directory for STORAGE_PROVIDER=local uploads; default <api cwd>/uploads. */
  UPLOAD_BASE_DIR: z.string().optional(),
  S3_BUCKET: z.string().optional(),
  S3_REGION: z.string().optional(),
  S3_ENDPOINT: z.string().optional(), // for R2/MinIO-compatible stores
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  const issues = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
  throw new Error(`Invalid environment configuration -> ${issues}`);
}

/**
 * Every placeholder / opt-in that is currently accepted, in operator-facing words.
 *
 * Extracted from the production guard so it can be unit-tested and reused: the
 * startup warning must list *everything* simulated on this deployment, including
 * the explicit sandbox-payments opt-in — a money-path flag that would otherwise
 * only be discoverable by reading the environment.
 */
export function placeholderManifest(cfg: {
  SMS_PROVIDER?: string;
  WEATHER_PROVIDER?: string;
  AI_PROVIDER?: string;
  PAYMENT_PROVIDER?: string;
  STORAGE_PROVIDER?: string;
  ALLOW_SANDBOX_PAYMENTS_IN_PRODUCTION?: string;
}): string[] {
  const placeholders: string[] = [];
  if (cfg.SMS_PROVIDER === "none") placeholders.push("SMS_PROVIDER=none (OTP would be undelivered)");
  if (cfg.SMS_PROVIDER === "sandbox") placeholders.push("SMS_PROVIDER=sandbox (OTP codes are logged, not sent — SEC-04 step-up gates are waived until SMS delivers)");
  if (cfg.WEATHER_PROVIDER === "mock") placeholders.push("WEATHER_PROVIDER=mock (fixture weather data)");
  if (cfg.AI_PROVIDER === "offline") placeholders.push("AI_PROVIDER=offline (KB-only answers, no LLM)");
  if (cfg.PAYMENT_PROVIDER === "sandbox")
    placeholders.push("PAYMENT_PROVIDER=sandbox (no real money moves; payments stay simulated)");
  if (cfg.ALLOW_SANDBOX_PAYMENTS_IN_PRODUCTION === "1")
    placeholders.push(
      "ALLOW_SANDBOX_PAYMENTS_IN_PRODUCTION=1 (buyers can COMPLETE simulated payments on this deployment — demo/pilot only, must be removed before store submission)",
    );
  if (cfg.STORAGE_PROVIDER === "local")
    placeholders.push(
      "STORAGE_PROVIDER=local (uploads live on the instance disk and are lost on redeploy — use db for durable uploads, or s3)",
    );
  return placeholders;
}

/**
 * The monthly AI spend breaker multiplies usage by
 * AI_COST_PER_1K_TOKENS_PAISA; with the default 0 it can never trip, so a
 * hosted provider in production would run unbounded. Fail closed
 * rather than shipping an inert money guard. Returns the error text or null.
 * Extracted for unit testing, like placeholderManifest.
 */
export function hostedAiCostProblem(cfg: { AI_PROVIDER?: string; AI_COST_PER_1K_TOKENS_PAISA?: number }): string | null {
  if (cfg.AI_PROVIDER !== "openai-compatible") return null;
  if ((cfg.AI_COST_PER_1K_TOKENS_PAISA ?? 0) > 0) return null;
  return "AI_COST_PER_1K_TOKENS_PAISA must be > 0 with AI_PROVIDER=openai-compatible in production — the monthly spend breaker cannot trip otherwise (set the provider's real per-1K-token price in paisa)";
}

/**
 * The SSLCommerz adapter treats every value except the literal "false" as the
 * sandbox host, so a production deployment that configures live-looking
 * credentials but omits `SSLCOMMERZ_SANDBOX=false` would run against
 * sandbox.sslcommerz.com — where payments succeed without real money — while
 * the API reports a live provider and the UI shows no sandbox notice
 * (AUD-103: a false-paid state). Extracted for unit testing, like
 * placeholderManifest and hostedAiCostProblem.
 */
export function paymentSandboxProblem(cfg: { SSLCOMMERZ_SANDBOX?: string }): string | null {
  if (cfg.SSLCOMMERZ_SANDBOX === "false") return null;
  return 'SSLCOMMERZ_SANDBOX must be the literal "false" with PAYMENT_PROVIDER=sslcommerz in production — any other value routes payments to the SSLCommerz sandbox, where orders are confirmed PAID without real money moving';
}

/**
 * SEC-05: when the live gateway is configured, the gateway callback/IPN URLs
 * are built from API_PUBLIC_URL. The fallback (`req.protocol` + the request's
 * Host header) is attacker-influencable behind proxies and simply wrong for
 * webhook callbacks, so live mode refuses to boot without an https public URL.
 * Sandbox mode has no money attached and keeps working without it. Extracted
 * for unit testing, like paymentSandboxProblem.
 */
export function liveGatewayPublicUrlProblem(cfg: { SSLCOMMERZ_SANDBOX?: string; API_PUBLIC_URL?: string }): string | null {
  if (cfg.SSLCOMMERZ_SANDBOX !== "false") return null;
  if (!cfg.API_PUBLIC_URL) {
    return "API_PUBLIC_URL is required in production when the SSLCommerz gateway is live (SSLCOMMERZ_SANDBOX=false) — gateway callback/IPN URLs must not be built from the request Host header";
  }
  if (!cfg.API_PUBLIC_URL.startsWith("https://")) {
    return "API_PUBLIC_URL must be an https:// URL in production — gateway callbacks cannot be served over plaintext";
  }
  return null;
}

/**
 * WP-05: the opt-in production requirement for the shared limiter store.
 * Extracted for unit testing, like the other production guards — the boot
 * block below is the only caller besides tests.
 */
export function redisLimiterRequirementProblem(cfg: { NODE_ENV?: string; REQUIRE_REDIS_LIMITER?: string; REDIS_URL?: string }): string | null {
  if (cfg.NODE_ENV !== "production") return null;
  if (cfg.REQUIRE_REDIS_LIMITER !== "1") return null;
  if (!cfg.REDIS_URL) {
    return "REQUIRE_REDIS_LIMITER=1 is set but REDIS_URL is missing in production — provision the shared limiter store (docs/runbooks/redis-limiter.md) or unset REQUIRE_REDIS_LIMITER to accept per-instance windows";
  }
  return null;
}

// Warn loudly if running with development defaults outside development.
if (parsed.data.NODE_ENV === "production") {
  const weak =
    parsed.data.JWT_ACCESS_SECRET.includes("change-me") ||
    parsed.data.JWT_REFRESH_SECRET.includes("change-me") ||
    parsed.data.JWT_ACCESS_SECRET.startsWith("dev-");
  if (weak) throw new Error("Refusing to start production with default JWT secrets");
  // RFC 8725 §3.5: HS256 keys should be ≥ 256 bits. Length is the measurable
  // proxy (a 32+ char random string is ~192+ bits of entropy; 16 chars of
  // prose is brute-forceable). The old guard only rejected literal
  // placeholders, so "agrobridge-prod-2026" booted fine (AUD-V3 security M-2).
  // Rotation procedure: docs/runbooks/secret-rotation.md — rotate BEFORE
  // deploying this version if the current value is shorter than 32.
  const shortSecrets = (["JWT_ACCESS_SECRET", "JWT_REFRESH_SECRET"] as const)
    .filter((k) => (parsed.data[k]?.length ?? 0) < 32);
  if (shortSecrets.length) {
    throw new Error(
      `Refusing to start production: ${shortSecrets.join(", ")} must be at least 32 characters (256-bit key material for HS256). ` +
      "Rotate via docs/runbooks/secret-rotation.md before deploying.",
    );
  }
  //fail-fast — placeholder providers (mock/sandbox/offline/none) abort production
  // startup unless the operator explicitly acknowledges them via ALLOW_PLACEHOLDER_PROVIDERS=1.
  // No silent degradation either way: without the flag the process refuses to boot; with it,
  // every placeholder is listed as a startup warning.
  const placeholders = placeholderManifest(parsed.data);
  if (placeholders.length) {
    if (process.env.ALLOW_PLACEHOLDER_PROVIDERS !== "1") {
      throw new Error(
        `Placeholder provider(s) in production: ${placeholders.join("; ")} — configure real providers or set ALLOW_PLACEHOLDER_PROVIDERS=1 to accept them explicitly`,
      );
    }
    console.warn(`[env] Placeholder provider(s) EXPLICITLY ACCEPTED via ALLOW_PLACEHOLDER_PROVIDERS=1: ${placeholders.join("; ")}`);
  }
  // AUTH-18: a warning, not a boot failure — failing closed would take the
  // deployment down until the secret is provisioned, which is an operator step.
  if (!parsed.data.TOTP_ENCRYPTION_KEY) {
    console.warn("[env] TOTP_ENCRYPTION_KEY is not set — administrator TOTP secrets are stored unencrypted (AUTH-18)");
  }
  if (parsed.data.WEATHER_PROVIDER === "openweather" && !parsed.data.OPENWEATHER_API_KEY) {
    throw new Error("OPENWEATHER_API_KEY missing for WEATHER_PROVIDER=openweather in production — startup aborted");
  }
  if (parsed.data.AI_PROVIDER === "openai-compatible" && !parsed.data.OPENAI_API_KEY) {
    throw new Error("OPENAI_API_KEY missing for AI_PROVIDER=openai-compatible in production — startup aborted");
  }
  if (parsed.data.STORAGE_PROVIDER === "s3") {
    const missing = ["S3_BUCKET", "S3_REGION", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"].filter(
      (k) => !parsed.data[k as keyof typeof parsed.data],
    );
    if (missing.length) throw new Error(`STORAGE_PROVIDER=s3 missing in production: ${missing.join(", ")} — startup aborted`);
  }
  if (parsed.data.PAYMENT_PROVIDER === "sslcommerz") {
    if (!parsed.data.SSLCOMMERZ_STORE_ID || !parsed.data.SSLCOMMERZ_STORE_PASSWORD) {
      throw new Error("SSLCOMMERZ_STORE_ID/PASSWORD missing for PAYMENT_PROVIDER=sslcommerz in production — startup aborted");
    }
    const sandboxProblem = paymentSandboxProblem(parsed.data);
    if (sandboxProblem) throw new Error(`${sandboxProblem} — startup aborted`);
    const publicUrlProblem = liveGatewayPublicUrlProblem(parsed.data);
    if (publicUrlProblem) throw new Error(`${publicUrlProblem} — startup aborted`);
  }
  if (parsed.data.SMS_PROVIDER === "http" && (!parsed.data.SMS_API_URL || !parsed.data.SMS_API_KEY)) {
    throw new Error("SMS_API_URL/SMS_API_KEY missing for SMS_PROVIDER=http in production — startup aborted");
  }
  const aiCostProblem = hostedAiCostProblem(parsed.data);
  if (aiCostProblem) throw new Error(`${aiCostProblem} — startup aborted`);
  const redisProblem = redisLimiterRequirementProblem(parsed.data);
  if (redisProblem) throw new Error(`${redisProblem} — startup aborted`);
}

export const env = parsed.data;
export const isProd = env.NODE_ENV === "production";
export const isTest = env.NODE_ENV === "test";

/**
 * Dev-only waivers need NODE_ENV to be SET, not defaulted (AUTH-12). The schema
 * defaults an unset NODE_ENV to "development" so a bare checkout boots, but a
 * deployment that forgot the variable must not thereby lose every rate limiter
 * and start returning raw 500 messages. `.env.example` sets it explicitly.
 */
export function devWaiversEnabled(rawNodeEnv: string | undefined): boolean {
  return rawNodeEnv === "development";
}
export function internalErrorsExposed(rawNodeEnv: string | undefined): boolean {
  return rawNodeEnv === "development" || rawNodeEnv === "test";
}
/** Rate limiters skip themselves only for an explicitly-development process. */
export const limitersWaived = devWaiversEnabled(process.env.NODE_ENV);
/** The 500 handler returns the raw message only in explicit development/test. */
export const exposeInternalErrors = internalErrorsExposed(process.env.NODE_ENV);

/**
 * Whether the SEC-04 step-up gates (withdrawals, account deletion) enforce a
 * fresh SMS code. Auto-on when SMS actually delivers; the explicit override
 * exists for deployments running the accepted placeholder providers, where a
 * code can be issued but never delivered — enforcing there would strand
 * pilot users on the deletion path (see STEP_UP_ENFORCEMENT above and the
 * startup placeholder manifest, which lists the waiver).
 */
export function stepUpEnforcementEnabled(cfg: { STEP_UP_ENFORCEMENT?: string; SMS_PROVIDER?: string }): boolean {
  if (cfg.STEP_UP_ENFORCEMENT === "0") return false;
  if (cfg.STEP_UP_ENFORCEMENT === "1") return true;
  return cfg.SMS_PROVIDER === "http";
}
export const stepUpEnforced = stepUpEnforcementEnabled(env);

/**
 * Whether the dev-only auth shortcuts are active (F-77): a self-registered
 * phone is auto-verified and OTP codes are echoed as `devCode`. Requires BOTH
 * "not production" and the explicit `DEV_AUTH_SHORTCUTS=1` opt-in, so an
 * operator who never set `NODE_ENV` gets real verification rather than an OTP
 * bypass. Pure function so the two-condition rule is unit-testable without
 * re-importing the module.
 */
export function devAuthShortcutsEnabled(cfg: { NODE_ENV?: string; DEV_AUTH_SHORTCUTS?: string }): boolean {
  return cfg.NODE_ENV !== "production" && cfg.DEV_AUTH_SHORTCUTS === "1";
}
export const devAuthShortcuts = devAuthShortcutsEnabled(env);

/** Fallback used when WEB_ORIGIN is empty or unparseable. */
const LOCAL_WEB_ORIGIN = "http://localhost:5173";

/**
 * The single browser origin to send a redirect to.
 *
 * WEB_ORIGIN is an allow-list (comma-separated) because a deployment serves the
 * site *and* the Capacitor app, whose WebView origin is `https://localhost`.
 * CORS wants the whole list; a redirect needs exactly one entry — passing the
 * list straight into `new URL` silently produced a malformed location such as
 * `https://site.example,https/orders`.
 */
export function primaryOriginOf(webOrigin: string): string {
  const first = webOrigin
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)[0];
  if (!first) return LOCAL_WEB_ORIGIN;
  try {
    return new URL(first).origin;
  } catch {
    return LOCAL_WEB_ORIGIN;
  }
}

export const primaryWebOrigin = primaryOriginOf(env.WEB_ORIGIN);

/**
 * Browser origins allowed to call this API.
 *
 * In production, plain-HTTP localhost origins are dropped from the allow-list:
 * they are developer origins, and the live list once still contained
 * `http://localhost:5173`, letting any locally-served page make cross-origin
 * requests to the production API. `https://localhost` is deliberately KEPT —
 * that is the Capacitor WebView origin the Android build uses. The docker
 * development stack opts back in via ALLOW_DEV_ORIGINS=1.
 */
export function corsOrigins(
  webOrigin: string,
  opts: { prod: boolean; allowDevOrigins?: boolean; nativeOrigins?: string },
): string[] {
  const list = webOrigin.split(",").map((s) => s.trim()).filter(Boolean);
  const kept =
    !opts.prod || opts.allowDevOrigins
      ? list
      : list.filter((origin) => {
          let url: URL;
          try {
            url = new URL(origin);
          } catch {
            return false; // unparseable entries cannot be matched safely — drop them
          }
          const localHostname = url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "[::1]";
          return !(url.protocol === "http:" && localHostname);
        });
  // Native app origins are deliberate operator configuration (the Capacitor
  // WebView origin): always admitted, so setting NATIVE_APP_ORIGINS covers
  // both the body session transport and CORS in one place.
  const native = (opts.nativeOrigins ?? "")
    .split(",")
    .map((s) => s.trim().replace(/\/+$/, ""))
    .filter(Boolean);
  return [...new Set([...kept, ...native])];
}

export const corsAllowedOrigins = corsOrigins(env.WEB_ORIGIN, {
  prod: isProd,
  allowDevOrigins: env.ALLOW_DEV_ORIGINS === "1",
  nativeOrigins: env.NATIVE_APP_ORIGINS,
});
