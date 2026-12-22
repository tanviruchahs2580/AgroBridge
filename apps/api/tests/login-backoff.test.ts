import { describe, expect, it } from "vitest";
import { uniquePhone } from "./helpers.js";
import {
  assertLoginAllowed,
  clearLoginFailures,
  loginBackoffSeconds,
  loginPhoneKey,
  recordLoginFailure,
} from "../src/modules/auth/accountThrottle.js";
import { prisma } from "../src/infrastructure/database/prisma.js";

// Progressive back-off replaces the hard 15-minute lock: after 5 failures
// each further attempt waits min(2^(n-5), 300)s since the last failure, so
// nobody can keep a farmer locked out indefinitely, but guessing stays slow.

describe("login backoff curve", () => {
  it("is zero below the threshold and doubles to the 300s cap", () => {
    expect(loginBackoffSeconds(0)).toBe(0);
    expect(loginBackoffSeconds(4)).toBe(0);
    expect(loginBackoffSeconds(5)).toBe(1);
    expect(loginBackoffSeconds(6)).toBe(2);
    expect(loginBackoffSeconds(7)).toBe(4);
    expect(loginBackoffSeconds(13)).toBe(256);
    expect(loginBackoffSeconds(14)).toBe(300);
    expect(loginBackoffSeconds(30)).toBe(300);
  });
});

describe("login backoff enforcement", () => {
  it("blocks inside the window, allows after it, and resets on success", async () => {
    const phone = uniquePhone();
    const backdate = async (ms: number) => {
      await prisma.loginAttempt.update({
        where: { phoneKey: loginPhoneKey(phone) },
        data: { lastFailureAt: new Date(Date.now() - ms) },
      });
    };

    for (let i = 0; i < 5; i++) await recordLoginFailure(phone);
    await expect(assertLoginAllowed(phone)).rejects.toMatchObject({ status: 429, code: "ACCOUNT_LOCKED" });

    await backdate(2_000); // 1s window for failure #5 has passed
    await expect(assertLoginAllowed(phone)).resolves.toBeUndefined();

    await recordLoginFailure(phone); // 6th failure → 2s window
    await expect(assertLoginAllowed(phone)).rejects.toMatchObject({ status: 429, code: "ACCOUNT_LOCKED" });
    await backdate(1_000); // still inside the 2s window
    await expect(assertLoginAllowed(phone)).rejects.toMatchObject({ status: 429, code: "ACCOUNT_LOCKED" });
    await backdate(3_000); // past it
    await expect(assertLoginAllowed(phone)).resolves.toBeUndefined();

    await clearLoginFailures(phone);
    await expect(assertLoginAllowed(phone)).resolves.toBeUndefined();
  });

  it("still honours a legacy lockedUntil window", async () => {
    const phone = uniquePhone();
    await recordLoginFailure(phone);
    await prisma.loginAttempt.update({
      where: { phoneKey: loginPhoneKey(phone) },
      data: { lockedUntil: new Date(Date.now() + 60_000) },
    });
    await expect(assertLoginAllowed(phone)).rejects.toMatchObject({ status: 429, code: "ACCOUNT_LOCKED" });
    await clearLoginFailures(phone);
  });
});
