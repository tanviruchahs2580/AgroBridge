import { describe, expect, it } from "vitest";
import request from "supertest";
import { totpAt } from "../src/lib/otp.js";
import { app, createUserWithRole, requestStepUpCode } from "./helpers.js";
import { prisma } from "../src/infrastructure/database/prisma.js";

/**
 * AUTH-5: binding or shedding a second factor was possible with an access token
 * alone. A stolen token could enrol the thief's authenticator (locking the
 * owner out of their next login) and every other session survived the change.
 *   - enrolment now demands a fresh STEP_UP SMS code before a secret is issued;
 *   - activation and disable revoke every other refresh session; the caller's
 *     own session survives when its refresh token is presented.
 */
const step = () => Math.floor(Date.now() / 30_000);

async function login(phone: string) {
  const res = await request(app).post("/api/v1/auth/login").send({ phone, password: "Test@1234" });
  return res;
}

describe("AUTH-5: TOTP enrolment needs step-up and ends other sessions", () => {
  it("enrolment without a step-up code is refused and stores no secret", async () => {
    const admin = await createUserWithRole("ADMIN");
    const res = await request(app).post("/api/v1/auth/totp/enroll").set("Authorization", `Bearer ${admin.accessToken}`).send({});
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("OTP_EXPIRED");
    const stored = await prisma.user.findUniqueOrThrow({ where: { id: admin.userId } });
    expect(stored.totpSecret).toBeNull();
  });

  it("with a step-up code it enrols; activation revokes every other session but the caller's", async () => {
    const admin = await createUserWithRole("ADMIN");
    const other = await login(admin.phone);
    expect(other.status).toBe(200);
    const keep = await login(admin.phone);
    const keepRefresh = keep.body.data.refreshToken as string;
    const auth = { Authorization: `Bearer ${keep.body.data.accessToken}` };

    const otp = await requestStepUpCode(keep.body.data.accessToken);
    const enroll = await request(app).post("/api/v1/auth/totp/enroll").set(auth).send({ otp });
    expect(enroll.status).toBe(200);
    const activate = await request(app)
      .post("/api/v1/auth/totp/activate")
      .set(auth)
      .send({ code: totpAt(enroll.body.data.secret, step()), refreshToken: keepRefresh });
    expect(activate.status).toBe(200);

    const otherRefresh = await request(app).post("/api/v1/auth/refresh").send({ refreshToken: other.body.data.refreshToken });
    expect(otherRefresh.status).toBe(401);
    const keptRefresh = await request(app).post("/api/v1/auth/refresh").send({ refreshToken: keepRefresh });
    expect(keptRefresh.status).toBe(200);
  });
});
