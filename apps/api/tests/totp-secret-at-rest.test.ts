import { describe, expect, it } from "vitest";
import request from "supertest";
import { totpAt } from "../src/lib/otp.js";
import { app, createUserWithRole, requestStepUpCode } from "./helpers.js";
import { prisma } from "../src/infrastructure/database/prisma.js";

/**
 * AUTH-18: the TOTP secret sat in `User.totpSecret` as plaintext base32, so a
 * database read (backup, replica, SQL injection) yielded every administrator's
 * second factor. With `TOTP_ENCRYPTION_KEY` set (the suite sets one in
 * tests/setup-env.ts) the secret is sealed with AES-256-GCM; a legacy plaintext
 * row keeps working and is sealed on its next accepted code.
 */
const step = () => Math.floor(Date.now() / 30_000);

describe("AUTH-18: TOTP secrets are encrypted at rest", () => {
  it("enrolment stores a sealed secret, never the base32 the user scans", async () => {
    const admin = await createUserWithRole("ADMIN");
    const auth = { Authorization: `Bearer ${admin.accessToken}` };
    const enroll = await request(app).post("/api/v1/auth/totp/enroll").set(auth).send({ otp: await requestStepUpCode(admin.accessToken) });
    expect(enroll.status).toBe(200);
    const secret = enroll.body.data.secret as string;
    const stored = await prisma.user.findUniqueOrThrow({ where: { id: admin.userId } });
    expect(stored.totpSecret).toMatch(/^enc:v1:/);
    expect(stored.totpSecret).not.toContain(secret);

    const activate = await request(app).post("/api/v1/auth/totp/activate").set(auth).send({ code: totpAt(secret, step() - 1) });
    expect(activate.status).toBe(200);
    const login = await request(app).post("/api/v1/auth/login").send({ phone: admin.phone, password: "Test@1234", totp: totpAt(secret, step()) });
    expect(login.status).toBe(200);
  });

  it("a legacy plaintext secret still verifies and is sealed after use", async () => {
    const admin = await createUserWithRole("ADMIN");
    const legacy = "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP";
    await prisma.user.update({ where: { id: admin.userId }, data: { totpSecret: legacy, totpEnabledAt: new Date(), totpLastStep: null } });
    const login = await request(app).post("/api/v1/auth/login").send({ phone: admin.phone, password: "Test@1234", totp: totpAt(legacy, step()) });
    expect(login.status).toBe(200);
    const stored = await prisma.user.findUniqueOrThrow({ where: { id: admin.userId } });
    expect(stored.totpSecret).toMatch(/^enc:v1:/);
  });
});
