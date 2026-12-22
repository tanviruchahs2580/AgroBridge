import { describe, expect, it } from "vitest";
import request from "supertest";
import { totpAt } from "../src/lib/otp.js";
import { app, createUserWithRole, requestStepUpCode } from "./helpers.js";
import { prisma } from "../src/infrastructure/database/prisma.js";

/**
 * AUTH-4: a TOTP code stayed valid for its whole ±1-step window (~90 s), so a
 * code read over the shoulder or replayed from a captured request opened a
 * second session. RFC 6238 §5.2: the verifier must not accept the same code
 * twice. The account now records the last accepted time step and accepts only
 * a strictly later one — across login, activation and disable alike.
 */
const step = () => Math.floor(Date.now() / 30_000);

async function enrolledAdmin() {
  const admin = await createUserWithRole("ADMIN");
  const auth = { Authorization: `Bearer ${admin.accessToken}` };
  const enroll = await request(app).post("/api/v1/auth/totp/enroll").set(auth).send({ otp: await requestStepUpCode(admin.accessToken) });
  const secret = enroll.body.data.secret as string;
  const activate = await request(app).post("/api/v1/auth/totp/activate").set(auth).send({ code: totpAt(secret, step() - 1) });
  expect(activate.status).toBe(200);
  return { ...admin, auth, secret };
}

describe("AUTH-4: a TOTP code is accepted once", () => {
  it("the same code cannot open two sessions", async () => {
    const admin = await enrolledAdmin();
    const code = totpAt(admin.secret, step());
    const first = await request(app).post("/api/v1/auth/login").send({ phone: admin.phone, password: "Test@1234", totp: code });
    expect(first.status).toBe(200);
    const replay = await request(app).post("/api/v1/auth/login").send({ phone: admin.phone, password: "Test@1234", totp: code });
    expect(replay.status).toBe(401);
    expect(replay.body.error.code).toBe("TOTP_INVALID");
  });

  it("an older step than the last accepted one is refused even inside the drift window", async () => {
    const admin = await enrolledAdmin();
    const now = await request(app)
      .post("/api/v1/auth/login")
      .send({ phone: admin.phone, password: "Test@1234", totp: totpAt(admin.secret, step()) });
    expect(now.status).toBe(200);
    const older = await request(app)
      .post("/api/v1/auth/login")
      .send({ phone: admin.phone, password: "Test@1234", totp: totpAt(admin.secret, step() - 1) });
    expect(older.status).toBe(401);
  });

  it("the activation code cannot be replayed to disable the factor", async () => {
    const admin = await enrolledAdmin();
    const res = await request(app).post("/api/v1/auth/totp/disable").set(admin.auth).send({ code: totpAt(admin.secret, step() - 1) });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("TOTP_INVALID");
    const stored = await prisma.user.findUniqueOrThrow({ where: { id: admin.userId } });
    expect(stored.totpEnabledAt).not.toBeNull();
  });
});
