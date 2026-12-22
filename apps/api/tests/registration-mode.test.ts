import { afterEach, describe, expect, it } from "vitest";
import request from "supertest";
import { app, registerFarmer, uniquePhone } from "./helpers.js";
import { env } from "../src/config/env.js";
import { prisma } from "../src/infrastructure/database/prisma.js";

// Registration policy while SMS cannot deliver (owner decision pending; the
// env default stays `open` so pilot behaviour is unchanged until the owner
// flips it):
// - closed: POST /auth/register is 403 unless the normalized phone is
//   listed in REGISTRATION_ALLOWED_PHONES.
// - verified-only: reads work for unverified accounts, but every write
//   outside /auth answers PHONE_NOT_VERIFIED until the phone is verified.

function registerBody(phone: string) {
  return { fullName: "Test Farmer", phone, password: "Test@1234", langPref: "bn", consent: true };
}

afterEach(() => {
  env.REGISTRATION_MODE = "open";
  env.REGISTRATION_ALLOWED_PHONES = undefined;
});

describe("REGISTRATION_MODE=closed", () => {
  it("refuses an unlisted phone with 403 REGISTRATION_CLOSED", async () => {
    env.REGISTRATION_MODE = "closed";
    env.REGISTRATION_ALLOWED_PHONES = "";
    const res = await request(app).post("/api/v1/auth/register").send(registerBody(uniquePhone()));
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("REGISTRATION_CLOSED");
  });

  it("admits a listed phone (normalization applies to the list too)", async () => {
    const phone = uniquePhone();
    env.REGISTRATION_MODE = "closed";
    env.REGISTRATION_ALLOWED_PHONES = `+880${phone.slice(1)}, 01800000000`;
    const res = await request(app).post("/api/v1/auth/register").send(registerBody(phone));
    expect(res.status).toBe(201);
  });
});

describe("REGISTRATION_MODE=verified-only", () => {
  it("blocks writes for an unverified account but allows reads", async () => {
    const f = await registerFarmer();
    await prisma.user.update({ where: { id: f.user.id }, data: { phoneVerified: false } });
    env.REGISTRATION_MODE = "verified-only";

    const write = await request(app).post("/api/v1/farms").set("Authorization", `Bearer ${f.accessToken}`).send({ name: "X" });
    expect(write.status).toBe(403);
    expect(write.body.error.code).toBe("PHONE_NOT_VERIFIED");

    const read = await request(app).get("/api/v1/farms").set("Authorization", `Bearer ${f.accessToken}`);
    expect(read.status).toBe(200);
  });

  it("defaults back to open behaviour (unverified writes allowed)", async () => {
    const f = await registerFarmer();
    await prisma.user.update({ where: { id: f.user.id }, data: { phoneVerified: false } });
    expect(env.REGISTRATION_MODE).toBe("open");
    const res = await request(app).post("/api/v1/farms").set("Authorization", `Bearer ${f.accessToken}`).send({ name: "X" });
    expect(res.status).not.toBe(403);
  });
});
