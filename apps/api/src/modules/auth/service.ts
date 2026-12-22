import { createHash, randomBytes, randomInt } from "node:crypto";
import { prisma } from "../../infrastructure/database/prisma.js";
import { matchTotpStep, otpHash } from "../../lib/otp.js";
import { needsSealing, openSecret, sealSecret } from "../../lib/secretBox.js";
import { env } from "../../config/env.js";
import { tooMany } from "../../shared/errors/index.js";
import { logger } from "../../shared/logging/logger.js";

/**
 * Auth use cases with no Express types: OTP challenge issuance, the
 * per-account reset-code budget (AUTH-2) and refresh-token rotation (AUTH-6).
 */

export const OTP_TTL_MINUTES = 5;
// OTP_MAX_ATTEMPTS and the peppered hash live in lib/otp.ts: the
// single implementation shared with the STEP_UP gates in lib/otp's consumers.

/**
 * Reset codes one account may be issued per rolling hour, whatever the source
 * address (AUTH-2). The route limiters key on (address, phone) and every new
 * code restarts the per-challenge attempt cap, so without an account-wide
 * budget rotating addresses bought unlimited guesses. Five codes × the
 * per-code attempt cap bounds guesses per account per hour.
 */
const RESET_CODES_PER_ACCOUNT_PER_HOUR = 5;

/** Whether this account may be issued another PASSWORD_RESET code now. */
export async function resetCodeBudgetLeft(userId: string): Promise<boolean> {
  const issued = await prisma.otpChallenge.count({
    where: { userId, purpose: "PASSWORD_RESET", createdAt: { gte: new Date(Date.now() - 60 * 60 * 1000) } },
  });
  return issued < RESET_CODES_PER_ACCOUNT_PER_HOUR;
}

/**
 * Create a fresh challenge for one purpose, invalidating the user's earlier
 * unconsumed challenges OF THAT PURPOSE (a new code always retires the old).
 * Purposes stay separate so a phone-verification challenge can never be
 * consumed by the password-reset flow or vice versa.
 */
/**
 * SMS send caps, counted in the database so they hold across instances
 * without a shared limiter store: 3 codes per phone per hour, 10 per phone
 * per day, and a 300/hour global ceiling that also logs at error level for
 * alerting. PASSWORD_RESET keeps its own stricter per-account hourly budget
 * (`resetCodeBudgetLeft`) instead of these per-phone caps.
 */
export const OTP_SEND_CAPS = { perPhoneHour: 3, perPhoneDay: 10, globalHour: 300 } as const;

async function assertOtpSendWithinCaps(phone: string, purpose: "PHONE_VERIFY" | "PASSWORD_RESET" | "STEP_UP"): Promise<void> {
  const now = Date.now();
  const globalCount = await prisma.otpChallenge.count({
    where: { createdAt: { gte: new Date(now - 60 * 60 * 1000) } },
  });
  if (globalCount >= OTP_SEND_CAPS.globalHour) {
    logger.error({ event: "otp_global_ceiling", count: globalCount }, "OTP global send ceiling reached");
    throw tooMany("Too many verification codes requested. Please try again later.");
  }
  if (purpose === "PASSWORD_RESET") return;
  const hourCount = await prisma.otpChallenge.count({
    where: { phone, createdAt: { gte: new Date(now - 60 * 60 * 1000) } },
  });
  if (hourCount >= OTP_SEND_CAPS.perPhoneHour) {
    throw tooMany("Too many verification codes requested. Please try again later.");
  }
  const dayCount = await prisma.otpChallenge.count({
    where: { phone, createdAt: { gte: new Date(now - 24 * 60 * 60 * 1000) } },
  });
  if (dayCount >= OTP_SEND_CAPS.perPhoneDay) {
    throw tooMany("Too many verification codes requested. Please try again later.");
  }
}

export async function issueOtpChallenge(
  user: { id: string; phone: string },
  purpose: "PHONE_VERIFY" | "PASSWORD_RESET" | "STEP_UP",
): Promise<{ code: string; challenge: { expiresAt: Date } }> {
  await assertOtpSendWithinCaps(user.phone, purpose);
  // Supersede-then-create, retried once on the unique-index race: the partial
  // index OtpChallenge_user_purpose_live_key (one live challenge per user and
  // purpose) means two concurrent requests cannot both leave a live row —
  // the loser's create hits P2002, re-supersedes whatever won, and retries
  // exactly once (; previously both could go live and verification
  // picked a row nondeterministically).
  let challenge;
  let code = "";
  for (let attempt = 0; ; attempt++) {
    await prisma.otpChallenge.updateMany({
      where: { userId: user.id, purpose, consumedAt: null },
      data: { consumedAt: new Date() },
    });
    code = String(randomInt(100000, 999999));
    try {
      challenge = await prisma.otpChallenge.create({
        data: {
          userId: user.id,
          // Already canonical `01[3-9]XXXXXXXX` (normalised at registration),
          // so hashOtp and every verify lookup compare the same string.
          phone: user.phone,
          codeHash: otpHash(user.phone, code),
          purpose,
          expiresAt: new Date(Date.now() + OTP_TTL_MINUTES * 60_000),
        },
      });
      break;
    } catch (e) {
      if ((e as { code?: string })?.code === "P2002" && attempt === 0) continue;
      throw e;
    }
  }
  return { code, challenge };
}

/**
 * A replayed refresh token revoked less than this long ago is treated as two
 * tabs racing, not theft (AUTH-6): the loser gets a 401 and nothing else
 * changes. Older replays still revoke every session the user has.
 *
 * Trade-off, stated plainly: inside the window an attacker who rotated a stolen
 * token first is not ejected by the legitimate client's replay. The window is
 * kept short for that reason; token families (a schema change) would close it.
 */
const REFRESH_REUSE_GRACE_MS = 30_000;

function sha256(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

export type RotationOutcome =
  | { kind: "rotated"; refreshToken: string }
  | { kind: "raced" }
  | { kind: "reused" };

/**
 * Rotates a refresh token: the claim (revoke the presented token) and the
 * issue of its successor commit together, so a failure between them can no
 * longer strand the user with a revoked token and no replacement (AUTH-6).
 * A lost claim is "raced" inside the grace window and "reused" outside it; a
 * reuse revokes every live token the user has.
 */
export async function rotateRefreshToken(stored: { id: string; userId: string; deviceInfo: string | null }): Promise<RotationOutcome> {
  const outcome = await prisma.$transaction(async (tx) => {
    const claimed = await tx.refreshToken.updateMany({ where: { id: stored.id, revokedAt: null }, data: { revokedAt: new Date() } });
    if (claimed.count !== 1) return null;
    const raw = randomBytes(48).toString("hex");
    await tx.refreshToken.create({
      data: {
        userId: stored.userId,
        tokenHash: sha256(raw),
        expiresAt: new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 3600 * 1000),
        deviceInfo: stored.deviceInfo ?? undefined,
      },
    });
    return raw;
  });
  if (outcome) return { kind: "rotated", refreshToken: outcome };

  const current = await prisma.refreshToken.findUnique({ where: { id: stored.id }, select: { revokedAt: true } });
  if (current?.revokedAt && Date.now() - current.revokedAt.getTime() < REFRESH_REUSE_GRACE_MS) return { kind: "raced" };
  await prisma.refreshToken.updateMany({ where: { userId: stored.userId, revokedAt: null }, data: { revokedAt: new Date() } });
  return { kind: "reused" };
}

/**
 * End every refresh session of `userId` except the one `keepToken` names
 * (AUTH-5). Used when the account's second factor changes: a session opened
 * before the change must not outlive it, but the caller who made the change
 * keeps theirs when they present its refresh token (body or cookie).
 */
export async function revokeOtherSessions(userId: string, keepToken: string | undefined): Promise<number> {
  const keepHash = keepToken ? createHash("sha256").update(keepToken).digest("hex") : undefined;
  const { count } = await prisma.refreshToken.updateMany({
    where: { userId, revokedAt: null, ...(keepHash ? { tokenHash: { not: keepHash } } : {}) },
    data: { revokedAt: new Date() },
  });
  return count;
}

/**
 * Accept a TOTP code at most once (AUTH-4, RFC 6238 §5.2). The code must match
 * a step inside the drift window AND that step must be later than the last one
 * this account accepted; the step is claimed with a conditional update, so two
 * concurrent requests carrying the same code cannot both pass.
 */
export async function consumeTotp(userId: string, storedSecret: string, code: string): Promise<boolean> {
  const secret = openSecret(storedSecret);
  const step = matchTotpStep(secret, code);
  if (step === null) return false;
  const { count } = await prisma.user.updateMany({
    where: { id: userId, OR: [{ totpLastStep: null }, { totpLastStep: { lt: step } }] },
    // A legacy plaintext secret is sealed on its first accepted code (AUTH-18).
    data: { totpLastStep: step, ...(needsSealing(storedSecret) ? { totpSecret: sealSecret(secret) } : {}) },
  });
  return count === 1;
}
