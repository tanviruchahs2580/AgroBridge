// The global limiter buckets signed-in callers per account and everyone else per
// address. A bucket per credential is only safe if the credential is real and
// the bucket belongs to the account, not to the token:
//  - keying on a hash of ANY bearer string let a client mint a fresh bucket per
//    request (`Authorization: Bearer <random>`);
//  - keying on a hash of a SIGNED token still let one account mint a bucket per
//    rotation (every /refresh issues a new access token).
// Either way a caller walked past the address-level ceiling the per-account
// login limiter relies on against password spraying. This file pins a tiny
// budget to prove the key is the verified subject, and that the endpoints that
// establish a credential are capped per address whatever token is presented.
process.env.RATE_LIMIT_MAX = "3";

import { randomBytes } from "node:crypto";
import jwt from "jsonwebtoken";
import { describe, expect, it } from "vitest";
import request from "supertest";
import type { Request } from "express";

const { app } = await import("./helpers.js");
const { signAccessToken } = await import("../src/middleware/auth.js");
const { credentialOrIpKey, refreshKey } = await import("../src/middleware/rateLimitKeys.js");

const accessSecret = String(process.env.JWT_ACCESS_SECRET);
const forged = () => `Bearer ${randomBytes(24).toString("hex")}`;

function fakeReq(init: { authorization?: string; cookie?: string; body?: unknown; ip?: string }): Request {
  return {
    headers: { authorization: init.authorization, cookie: init.cookie },
    body: init.body,
    ip: init.ip ?? "203.0.113.7",
  } as unknown as Request;
}

describe("global limiter key — forged bearer strings cannot mint buckets", () => {
  it("a forged token is keyed by address, a signed one by the account it names", () => {
    expect(credentialOrIpKey(fakeReq({ authorization: forged() }))).toBe("ip:203.0.113.7");
    const real = signAccessToken("user-a", "FARMER");
    expect(credentialOrIpKey(fakeReq({ authorization: `Bearer ${real}` }))).toBe("u:user-a");
  });

  it("every token one account is issued shares that account's bucket (rotation mints nothing)", () => {
    const first = signAccessToken("user-r", "FARMER");
    const rotated = jwt.sign({ sub: "user-r", role: "FARMER", jti: "rotation-2" }, accessSecret, { issuer: "agrobridge", expiresIn: 900 });
    expect(rotated).not.toBe(first);
    expect(credentialOrIpKey(fakeReq({ authorization: `Bearer ${first}` }))).toBe(credentialOrIpKey(fakeReq({ authorization: `Bearer ${rotated}` })));
  });

  it("an expired token this API signed still attributes the caller (refresh-time NAT safety)", () => {
    const expired = jwt.sign({ sub: "user-b", role: "FARMER", exp: Math.floor(Date.now() / 1000) - 60 }, accessSecret, {
      issuer: "agrobridge",
    });
    expect(credentialOrIpKey(fakeReq({ authorization: `Bearer ${expired}` }))).toBe("u:user-b");
  });

  it("a token signed with another secret or issuer is not a credential", () => {
    const otherSecret = jwt.sign({ sub: "x", role: "ADMIN" }, "not-this-api-secret-0123456789", { issuer: "agrobridge" });
    const otherIssuer = jwt.sign({ sub: "x", role: "ADMIN" }, accessSecret, { issuer: "someone-else" });
    expect(credentialOrIpKey(fakeReq({ authorization: `Bearer ${otherSecret}` }))).toBe("ip:203.0.113.7");
    expect(credentialOrIpKey(fakeReq({ authorization: `Bearer ${otherIssuer}` }))).toBe("ip:203.0.113.7");
  });

  it("behaviour: rotating forged tokens meets the address budget; a signed token keeps its own", async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 5; i++) {
      const res = await request(app).get("/api/v1/auth/me").set("Authorization", forged());
      statuses.push(res.status);
    }
    // Budget 3: the first three reach requireAuth (401), the rest are shed.
    expect(statuses.slice(0, 3)).toEqual([401, 401, 401]);
    expect(statuses.slice(3)).toEqual([429, 429]);

    // Same address, genuinely signed token (no such user, so requireAuth 401s):
    // its bucket is the account's, so the exhausted address budget does not apply.
    const signed = await request(app).get("/api/v1/auth/me").set("Authorization", `Bearer ${signAccessToken("no-such-user", "FARMER")}`);
    expect(signed.status).toBe(401);
  });

  it("behaviour: the credential endpoints keep an address ceiling whatever token is presented", async () => {
    // Each guess presents a token for a different account, so no per-account
    // bucket ever fills: only a credential-ignoring address budget can stop it.
    let n = 0;
    const bearer = () => `Bearer ${signAccessToken(`sprayer-${n++}`, "FARMER")}`;
    const guesses: number[] = [];
    for (let i = 0; i < 3; i++) {
      const res = await request(app).post("/api/v1/auth/login").set("Authorization", bearer()).send({ phone: "01710000099", password: "wrong-password" });
      guesses.push(res.status);
    }
    expect(guesses).not.toContain(429);

    // Budget 3, shared by every credential endpoint at this address.
    const login = await request(app).post("/api/v1/auth/login").set("Authorization", bearer()).send({ phone: "01710000099", password: "wrong-password" });
    const forgot = await request(app).post("/api/v1/auth/password/forgot").set("Authorization", bearer()).send({ phone: "01710000099" });
    const reset = await request(app)
      .post("/api/v1/auth/password/reset")
      .set("Authorization", bearer())
      .send({ phone: "01710000099", otp: "123456", newPassword: "Another-pass-123" });
    expect([login.status, forgot.status, reset.status]).toEqual([429, 429, 429]);

    // Respelling the path is not a way around it: Express routes are
    // case-insensitive and tolerate a trailing slash, and the ceiling is mounted
    // on the route itself rather than matched by path.
    const respelled = await request(app).post("/api/v1/AUTH/login/").set("Authorization", bearer()).send({ phone: "01710000099", password: "x" });
    expect(respelled.status).toBe(429);
  });
});

describe("refresh limiter key — both transports are keyed per token", () => {
  it("cookie transport is keyed on the cookie token, not on the shared address", () => {
    const token = randomBytes(48).toString("hex");
    const viaBody = refreshKey(fakeReq({ body: { refreshToken: token } }));
    const viaCookie = refreshKey(fakeReq({ cookie: `ab_rt=${token}`, body: {} }));
    expect(viaBody).toMatch(/^rt:[0-9a-f]{32}$/);
    expect(viaCookie).toBe(viaBody);
  });

  it("no token in either transport falls back to the address", () => {
    expect(refreshKey(fakeReq({ body: {} }))).toBe("ip:203.0.113.7");
  });
});
