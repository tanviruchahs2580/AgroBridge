import { randomInt } from "node:crypto";
import { prisma } from "../../lib/prisma.js";
import { otpHash } from "../../lib/otp.js";

/**
 * Auth use cases with no Express types: OTP challenge issuance and the
 * per-account reset-code budget (AUTH-2).
 */

export const OTP_TTL_MINUTES = 5;
// OTP_MAX_ATTEMPTS and the peppered hash live in lib/otp.ts (SEC-03): the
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
export async function issueOtpChallenge(
  user: { id: string; phone: string },
  purpose: "PHONE_VERIFY" | "PASSWORD_RESET" | "STEP_UP",
): Promise<{ code: string; challenge: { expiresAt: Date } }> {
  // Supersede-then-create, retried once on the unique-index race: the partial
  // index OtpChallenge_user_purpose_live_key (one live challenge per user and
  // purpose) means two concurrent requests cannot both leave a live row —
  // the loser's create hits P2002, re-supersedes whatever won, and retries
  // exactly once (AUD-V3; previously both could go live and verification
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
