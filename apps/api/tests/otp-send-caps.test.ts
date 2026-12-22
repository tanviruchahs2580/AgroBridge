import { describe, expect, it } from "vitest";
import request from "supertest";
import { app, registerFarmer } from "./helpers.js";
import { issueOtpChallenge } from "../src/modules/auth/service.js";
import { prisma } from "../src/infrastructure/database/prisma.js";

// SMS send caps enforced in the service (database-backed, so they hold
// across serverless instances): 3 per phone per hour, 10 per phone per
// day, and a 300/hour global ceiling. A refused request creates no
// challenge and therefore never reaches the SMS provider.

describe("OTP send caps (per phone)", () => {
  it("the fourth code in an hour is 429 RATE_LIMITED and creates no challenge", async () => {
    const f = await registerFarmer();
    const auth = { Authorization: `Bearer ${f.accessToken}` };
    for (let i = 0; i < 3; i++) {
      const res = await request(app).post("/api/v1/auth/otp/request").set(auth);
      expect(res.status, `request ${i + 1}`).toBe(200);
    }
    const fourth = await request(app).post("/api/v1/auth/otp/request").set(auth);
    expect(fourth.status).toBe(429);
    expect(fourth.body.error.code).toBe("RATE_LIMITED");

    const count = await prisma.otpChallenge.count({ where: { userId: f.user.id, purpose: "PHONE_VERIFY" } });
    expect(count).toBe(3);
  }, 30_000);

  it("the per-phone day cap refuses after 10 codes in 24h", async () => {
    const f = await registerFarmer();
    const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000);
    await prisma.otpChallenge.createMany({
      data: Array.from({ length: 8 }, () => ({
        userId: f.user.id,
        phone: f.phone,
        codeHash: "backdated",
        purpose: "PHONE_VERIFY" as const,
        expiresAt: new Date(Date.now() - 60 * 1000),
        consumedAt: twoHoursAgo,
        createdAt: twoHoursAgo,
      })),
    });
    try {
      // Day count is 8; two more issuances fit under both caps, the next refuses.
      await issueOtpChallenge({ id: f.user.id, phone: f.phone }, "PHONE_VERIFY");
      await issueOtpChallenge({ id: f.user.id, phone: f.phone }, "PHONE_VERIFY");
      await expect(issueOtpChallenge({ id: f.user.id, phone: f.phone }, "PHONE_VERIFY")).rejects.toMatchObject({ status: 429 });
    } finally {
      await prisma.otpChallenge.deleteMany({ where: { userId: f.user.id } });
    }
  }, 30_000);
});

describe("OTP send caps (global ceiling)", () => {
  it("trips at 300 codes in an hour across all phones", async () => {
    const filler = await registerFarmer();
    const other = await registerFarmer();
    const ids: string[] = [];
    try {
      const rows = await prisma.otpChallenge.createMany({
        data: Array.from({ length: 300 }, () => ({
          userId: filler.user.id,
          phone: filler.phone,
          codeHash: "filler",
          purpose: "STEP_UP" as const,
          // Consumed filler: the caps count issuances by createdAt either
          // way, and consumed rows dodge the one-live-challenge index.
          consumedAt: new Date(),
          expiresAt: new Date(Date.now() + 60 * 1000),
        })),
      });
      ids.push(...(await prisma.otpChallenge.findMany({ where: { userId: filler.user.id, codeHash: "filler" }, select: { id: true } })).map((r) => r.id));
      expect(rows.count).toBe(300);
      await expect(issueOtpChallenge({ id: other.user.id, phone: other.phone }, "PHONE_VERIFY")).rejects.toMatchObject({
        status: 429,
        code: "RATE_LIMITED",
      });
    } finally {
      await prisma.otpChallenge.deleteMany({ where: { id: { in: ids } } });
    }
  }, 60_000);
});
