import { describe, expect, it } from "vitest";
import request from "supertest";
import { consumeOtpChallenge, totpAt } from "../src/lib/otp.js";
import { app, registerFarmer, createUserWithRole, requestStepUpCode } from "./helpers.js";
import { prisma } from "../src/infrastructure/database/prisma.js";
import { LOGIN_THROTTLE } from "../src/modules/auth/accountThrottle.js";

/**
 * Second-factor integrity:
 *  - AUTH-3: a wrong TOTP code after a correct password is a failed login and
 *    must count toward the per-account lockout. The counter used to be cleared
 *    as soon as the password matched — before the TOTP check — so someone who
 *    holds the password could guess codes indefinitely and never lock.
 *  - AUTH-8: a one-time code is single-use under concurrency. Two requests
 *    carrying the same correct code both passed the comparison and both marked
 *    the challenge consumed, so one step-up code could authorise two actions.
 */

const nowStep = () => Math.floor(Date.now() / 30_000);
const IMPOSSIBLE_CODE = "000000";
const MAX_FAILURES = LOGIN_THROTTLE.BACKOFF_AFTER_FAILURES;

async function enrolledAdmin() {
  const admin = await createUserWithRole("ADMIN");
  const auth = { Authorization: `Bearer ${admin.accessToken}` };
  const enroll = await request(app).post("/api/v1/auth/totp/enroll").set(auth).send({ otp: await requestStepUpCode(admin.accessToken) });
  const secret = (enroll.body.data as { secret: string }).secret;
  const activate = await request(app).post("/api/v1/auth/totp/activate").set(auth).send({ code: totpAt(secret, nowStep() - 1) });
  expect(activate.status).toBe(200);
  return { ...admin, secret };
}

describe("AUTH-3 — wrong TOTP codes count toward the account lockout", () => {
  it("repeated wrong codes back the account off, even against the right code", async () => {
    const admin = await enrolledAdmin();
    for (let i = 0; i < MAX_FAILURES; i++) {
      const res = await request(app).post("/api/v1/auth/login").send({ phone: admin.phone, password: "Test@1234", totp: IMPOSSIBLE_CODE });
      expect(res.body.error.code).toBe("TOTP_INVALID");
    }
    const locked = await request(app)
      .post("/api/v1/auth/login")
      .send({ phone: admin.phone, password: "Test@1234", totp: totpAt(admin.secret, nowStep()) });
    expect(locked.status).toBe(429);
    expect(locked.body.error.code).toBe("ACCOUNT_LOCKED");
  });

  it("a login that completes both factors still clears earlier failures", async () => {
    const admin = await enrolledAdmin();
    for (let i = 0; i < MAX_FAILURES - 1; i++) {
      const bad = await request(app).post("/api/v1/auth/login").send({ phone: admin.phone, password: "Test@1234", totp: IMPOSSIBLE_CODE });
      expect(bad.body.error.code).toBe("TOTP_INVALID");
    }
    const good = await request(app)
      .post("/api/v1/auth/login")
      .send({ phone: admin.phone, password: "Test@1234", totp: totpAt(admin.secret, nowStep()) });
    expect(good.status).toBe(200);
    // Counter is back to zero: one more wrong code does not lock.
    const typo = await request(app).post("/api/v1/auth/login").send({ phone: admin.phone, password: "Test@1234", totp: IMPOSSIBLE_CODE });
    expect(typo.body.error.code).toBe("TOTP_INVALID");
  });

  it("the TOTP prompt itself (no code sent) neither counts nor clears", async () => {
    const admin = await enrolledAdmin();
    for (let i = 0; i < MAX_FAILURES - 1; i++) {
      const bad = await request(app).post("/api/v1/auth/login").send({ phone: admin.phone, password: "Test@1234", totp: IMPOSSIBLE_CODE });
      expect(bad.body.error.code).toBe("TOTP_INVALID");
    }
    const prompt = await request(app).post("/api/v1/auth/login").send({ phone: admin.phone, password: "Test@1234" });
    expect(prompt.body.error.code).toBe("TOTP_REQUIRED");
    // Nothing was cleared by the password-only step: the next wrong code
    // reaches the threshold, and the attempt after that is backed off.
    const fifth = await request(app).post("/api/v1/auth/login").send({ phone: admin.phone, password: "Test@1234", totp: IMPOSSIBLE_CODE });
    expect(fifth.body.error.code).toBe("TOTP_INVALID");
    const locked = await request(app).post("/api/v1/auth/login").send({ phone: admin.phone, password: "Test@1234" });
    expect(locked.status).toBe(429);
  });
});

describe("AUTH-8 — a one-time code is consumed exactly once", () => {
  it("two parallel consumptions of one correct step-up code: exactly one succeeds", async () => {
    const f = await registerFarmer();
    const minted = await request(app).post("/api/v1/auth/otp/stepup").set("Authorization", `Bearer ${f.accessToken}`);
    const code = minted.body.data.devCode as string;
    const outcomes = await Promise.all([
      consumeOtpChallenge(f.user.id, "STEP_UP", code),
      consumeOtpChallenge(f.user.id, "STEP_UP", code),
      consumeOtpChallenge(f.user.id, "STEP_UP", code),
    ]);
    expect(outcomes.filter((o) => o === "ok")).toHaveLength(1);
    expect(outcomes.filter((o) => o !== "ok").every((o) => o === "no_active")).toBe(true);
  });

  it("parallel password resets with one code: exactly one changes the password", async () => {
    const f = await registerFarmer();
    const forgot = await request(app).post("/api/v1/auth/password/forgot").send({ phone: f.phone });
    const otp = forgot.body.data.devCode as string;
    expect(otp).toMatch(/^\d{6}$/);
    const results = await Promise.all(
      ["First-new-pass-1", "Second-new-pass-2"].map((newPassword) =>
        request(app).post("/api/v1/auth/password/reset").send({ phone: f.phone, otp, newPassword }),
      ),
    );
    expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
    const loser = results.find((r) => r.status !== 200);
    expect(loser?.body.error.code).toBe("OTP_EXPIRED");
    const resets = await prisma.auditLog.count({ where: { action: "PASSWORD_RESET", entityId: f.user.id } });
    expect(resets).toBe(1);
  });

  it("parallel phone verifications with one code: exactly one succeeds", async () => {
    const f = await registerFarmer();
    await prisma.user.update({ where: { id: f.user.id }, data: { phoneVerified: false } });
    const minted = await request(app).post("/api/v1/auth/otp/request").set("Authorization", `Bearer ${f.accessToken}`);
    const code = minted.body.data.devCode as string;
    const results = await Promise.all(
      [0, 1].map(() => request(app).post("/api/v1/auth/otp/verify").set("Authorization", `Bearer ${f.accessToken}`).send({ code })),
    );
    expect(results.map((r) => r.status).sort()).toEqual([200, 422]);
    const verified = await prisma.auditLog.count({ where: { action: "PHONE_VERIFIED", entityId: f.user.id } });
    expect(verified).toBe(1);
  });
});
