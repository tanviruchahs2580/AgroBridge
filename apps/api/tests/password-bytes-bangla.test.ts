import { describe, expect, it } from "vitest";
import request from "supertest";
import { app, uniquePhone } from "./helpers.js";

// bcrypt truncates at 72 BYTES. A Bengali char is 3 bytes in UTF-8, so a
// character cap silently truncates long Bengali passwords: different
// passwords sharing the first 24 Bengali chars would verify as equal. The
// ceiling must be enforced in bytes at every password-setting schema, and
// the login schema needs a generous cap so the check itself is bounded.

const BENGALI_CHAR = "প"; // 3 bytes in UTF-8

function registerBody(password: string) {
  return { fullName: "Test Farmer", phone: uniquePhone(), password, langPref: "bn", consent: true };
}

describe("password byte ceiling", () => {
  it("rejects a 25-char Bengali password (75 bytes) at registration", async () => {
    const password = BENGALI_CHAR.repeat(25);
    expect(Buffer.byteLength(password, "utf8")).toBe(75);
    const res = await request(app).post("/api/v1/auth/register").send(registerBody(password));
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("BAD_REQUEST");
  });

  it("accepts a 24-char Bengali password (exactly 72 bytes) at registration", async () => {
    const password = BENGALI_CHAR.repeat(24);
    expect(Buffer.byteLength(password, "utf8")).toBe(72);
    const res = await request(app).post("/api/v1/auth/register").send(registerBody(password));
    expect(res.status).toBe(201);
  });

  it("caps the login password length", async () => {
    const res = await request(app)
      .post("/api/v1/auth/login")
      .send({ phone: uniquePhone(), password: "a".repeat(1025) });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("BAD_REQUEST");
  });
});
