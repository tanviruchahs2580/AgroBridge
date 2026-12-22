import { createHash } from "node:crypto";
import { env } from "../../config/env.js";
import { prisma } from "../../infrastructure/database/prisma.js";
import { accountLocked } from "../../shared/errors/index.js";
import { deriveSubkey } from "../../shared/utils/kdf.js";

/**
 * Per-account login throttling (complements the per-IP limiter on /login).
 *
 * IP-keyed limits alone do not stop credential stuffing distributed across
 * addresses against one account. The counter is keyed by a salted hash of the
 * normalized phone — never the number itself — so the table holds no PII and
 * works identically for phone numbers that have no account (an unknown number
 * that fails the same way is throttled the same way, which keeps the response
 * from becoming an existence oracle).
 *
 * After BACKOFF_AFTER_FAILURES consecutive failures, each further attempt
 * must wait min(2^(n-5), 300) seconds since the last failure. Unlike the
 * previous hard 15-minute lock this cannot be used to lock a farmer out
 * indefinitely — the window always lapses — while guessing stays slow. A
 * successful login (or password reset) clears the counter.
 */
const BACKOFF_AFTER_FAILURES = 5;
const MAX_BACKOFF_SECONDS = 300;

// Domain-separated throttle salt: see shared/utils/kdf.ts. One-time deploy
// effect: previously recorded phoneKeys no longer match, so existing
// throttle counters reset.
const LOGIN_ATTEMPT_SALT = deriveSubkey(env.JWT_ACCESS_SECRET, "login-attempt-salt-v1");

export function loginPhoneKey(phone: string): string {
  return createHash("sha256").update(`login:${phone}:${LOGIN_ATTEMPT_SALT}`).digest("hex");
}

/** Seconds an attempt must wait after `count` consecutive failures. */
export function loginBackoffSeconds(count: number): number {
  if (count < BACKOFF_AFTER_FAILURES) return 0;
  return Math.min(2 ** (count - BACKOFF_AFTER_FAILURES), MAX_BACKOFF_SECONDS);
}

/** Throws 429 (with Retry-After) when the account is inside its back-off window. */
export async function assertLoginAllowed(phone: string): Promise<void> {
  const key = loginPhoneKey(phone);
  const row = await prisma.loginAttempt.findUnique({ where: { phoneKey: key } });
  if (!row) return;
  const now = Date.now();
  // Legacy hard-lock rows (written before the back-off) are still honoured
  // until they lapse, then reset so no counter carries over.
  if (row.lockedUntil && row.lockedUntil.getTime() > now) {
    throw accountLocked(undefined, Math.ceil((row.lockedUntil.getTime() - now) / 1000));
  }
  if (row.lockedUntil) {
    await prisma.loginAttempt.update({ where: { phoneKey: key }, data: { count: 0, lockedUntil: null, lastFailureAt: null } });
    return;
  }
  const waitSeconds = loginBackoffSeconds(row.count);
  if (waitSeconds === 0) return;
  const lastFailure = (row.lastFailureAt ?? row.updatedAt).getTime();
  const remainingMs = waitSeconds * 1000 - (now - lastFailure);
  if (remainingMs > 0) throw accountLocked(undefined, Math.ceil(remainingMs / 1000));
}

export async function recordLoginFailure(phone: string): Promise<void> {
  const key = loginPhoneKey(phone);
  await prisma.loginAttempt.upsert({
    where: { phoneKey: key },
    create: { phoneKey: key, count: 1, lastFailureAt: new Date() },
    update: { count: { increment: 1 }, lastFailureAt: new Date() },
  });
}

/** Clears the counter after a successful login (or a completed password reset). */
export async function clearLoginFailures(phone: string): Promise<void> {
  await prisma.loginAttempt.deleteMany({ where: { phoneKey: loginPhoneKey(phone) } });
}

export const LOGIN_THROTTLE = { BACKOFF_AFTER_FAILURES, MAX_BACKOFF_SECONDS } as const;
