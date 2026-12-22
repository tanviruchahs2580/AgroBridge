import { describe, expect, it } from "vitest";
import request from "supertest";
import { app, registerFarmer, uniquePhone } from "./helpers.js";
import { LOGIN_THROTTLE, loginPhoneKey } from "../src/modules/auth/accountThrottle.js";
import { prisma } from "../src/infrastructure/database/prisma.js";

/**
 * Per-account login throttling.
 *
 * The per-IP limiter (loginLimiter) bounds one source; these tests pin the
 * account-keyed layer that bounds many sources against one number. The key is
 * hashed, and unknown numbers are throttled the same way, so the throttle
 * state is not an existence oracle. After BACKOFF_AFTER_FAILURES failures the
 * account backs off progressively (429 + Retry-After) instead of hard-locking
 * — the window always lapses, so nobody can lock a farmer out indefinitely.
 */
describe("per-account login throttle", () => {
  it("backs off after repeated failures with 429 ACCOUNT_LOCKED and Retry-After", async () => {
    const f = await registerFarmer();
    for (let i = 0; i < LOGIN_THROTTLE.BACKOFF_AFTER_FAILURES; i++) {
      const res = await request(app).post("/api/v1/auth/login").send({ phone: f.phone, password: "Wrong@0000" });
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe("INVALID_CREDENTIALS");
    }
    const backedOff = await request(app).post("/api/v1/auth/login").send({ phone: f.phone, password: "Wrong@0000" });
    expect(backedOff.status).toBe(429);
    expect(backedOff.body.error.code).toBe("ACCOUNT_LOCKED");
    expect(Number(backedOff.headers["retry-after"])).toBeGreaterThanOrEqual(1);

    // Even the correct password is refused inside the window.
    const withRight = await request(app).post("/api/v1/auth/login").send({ phone: f.phone, password: f.plainPassword });
    expect(withRight.status).toBe(429);
    expect(withRight.body.error.code).toBe("ACCOUNT_LOCKED");

    // Once the (short) window lapses the correct password works again —
    // no hard lock to wait out or weaponize.
    await prisma.loginAttempt.update({
      where: { phoneKey: loginPhoneKey(f.phone) },
      data: { lastFailureAt: new Date(Date.now() - 5_000) },
    });
    const afterWindow = await request(app).post("/api/v1/auth/login").send({ phone: f.phone, password: f.plainPassword });
    expect(afterWindow.status).toBe(200);
  });

  it("a successful login before the threshold clears the counter", async () => {
    const f = await registerFarmer();
    for (let i = 0; i < LOGIN_THROTTLE.BACKOFF_AFTER_FAILURES - 2; i++) {
      await request(app).post("/api/v1/auth/login").send({ phone: f.phone, password: "Wrong@0000" });
    }
    const okLogin = await request(app).post("/api/v1/auth/login").send({ phone: f.phone, password: f.plainPassword });
    expect(okLogin.status).toBe(200);

    // Counter reset: attempts are processed again up to the threshold.
    for (let i = 0; i < LOGIN_THROTTLE.BACKOFF_AFTER_FAILURES - 1; i++) {
      const res = await request(app).post("/api/v1/auth/login").send({ phone: f.phone, password: "Wrong@0000" });
      expect(res.status).toBe(401);
    }
    const last = await request(app).post("/api/v1/auth/login").send({ phone: f.phone, password: "Wrong@0000" });
    expect(last.status).toBe(401);
  });

  it("expired legacy locks reset the counter instead of re-locking instantly", async () => {
    const f = await registerFarmer();
    for (let i = 0; i < LOGIN_THROTTLE.BACKOFF_AFTER_FAILURES; i++) {
      await request(app).post("/api/v1/auth/login").send({ phone: f.phone, password: "Wrong@0000" });
    }
    // A legacy hard-lock row whose window has passed must not carry its
    // count into the back-off regime.
    await prisma.loginAttempt.update({
      where: { phoneKey: loginPhoneKey(f.phone) },
      data: { lockedUntil: new Date(Date.now() - 60_000) },
    });
    const afterWindow = await request(app).post("/api/v1/auth/login").send({ phone: f.phone, password: f.plainPassword });
    expect(afterWindow.status).toBe(200);
  });

  it("unknown numbers are throttled identically (no existence oracle)", async () => {
    const ghost = uniquePhone();
    for (let i = 0; i < LOGIN_THROTTLE.BACKOFF_AFTER_FAILURES; i++) {
      const res = await request(app).post("/api/v1/auth/login").send({ phone: ghost, password: "Wrong@0000" });
      expect(res.status).toBe(401);
    }
    const backedOff = await request(app).post("/api/v1/auth/login").send({ phone: ghost, password: "Wrong@0000" });
    expect(backedOff.status).toBe(429);
    expect(backedOff.body.error.code).toBe("ACCOUNT_LOCKED");
  });
});
