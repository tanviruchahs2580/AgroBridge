// The global limiter buckets signed-in callers per credential and everyone else
// per address. A bucket per credential is only safe if the credential is real:
// keying on a hash of ANY bearer string lets a client mint a fresh bucket per
// request (`Authorization: Bearer <random>`) and so walk past the global budget,
// and with it the address-level ceiling the per-account login limiter relies on
// against password spraying. This file pins a tiny global budget to prove the
// key now requires a signature this API issued.
process.env.RATE_LIMIT_MAX = "3";

import { randomBytes } from "node:crypto";
import jwt from "jsonwebtoken";
import { describe, expect, it } from "vitest";
import request from "supertest";
import type { Request } from "express";

const { app } = await import("./helpers.js");
const { signAccessToken } = await import("../src/middleware/auth.js");
const { credentialOrIpKey, refreshKey } = await import("../src/middleware/rateLimitKeys.js");

const forged = () => `Bearer ${randomBytes(24).toString("hex")}`;

function fakeReq(init: { authorization?: string; cookie?: string; body?: unknown; ip?: string }): Request {
  return {
    headers: { authorization: init.authorization, cookie: init.cookie },
    body: init.body,
    ip: init.ip ?? "203.0.113.7",
  } as unknown as Request;
}

describe("global limiter key — forged bearer strings cannot mint buckets", () => {
  it("a forged token is keyed by address, a signed one by its own fingerprint", () => {
    expect(credentialOrIpKey(fakeReq({ authorization: forged() }))).toBe("ip:203.0.113.7");
    const real = signAccessToken("user-a", "FARMER");
    expect(credentialOrIpKey(fakeReq({ authorization: `Bearer ${real}` }))).toMatch(/^t:[0-9a-f]{32}$/);
  });

  it("an expired token this API signed still attributes the caller (refresh-time NAT safety)", () => {
    const expired = jwt.sign({ sub: "user-b", role: "FARMER", exp: Math.floor(Date.now() / 1000) - 60 }, process.env.JWT_ACCESS_SECRET!, {
      issuer: "agrobridge",
    });
    expect(credentialOrIpKey(fakeReq({ authorization: `Bearer ${expired}` }))).toMatch(/^t:/);
  });

  it("a token signed with another secret or issuer is not a credential", () => {
    const otherSecret = jwt.sign({ sub: "x", role: "ADMIN" }, "not-this-api-secret-0123456789", { issuer: "agrobridge" });
    const otherIssuer = jwt.sign({ sub: "x", role: "ADMIN" }, process.env.JWT_ACCESS_SECRET!, { issuer: "someone-else" });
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
    // its bucket is its own, so the exhausted address budget does not apply.
    const signed = await request(app).get("/api/v1/auth/me").set("Authorization", `Bearer ${signAccessToken("no-such-user", "FARMER")}`);
    expect(signed.status).toBe(401);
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
