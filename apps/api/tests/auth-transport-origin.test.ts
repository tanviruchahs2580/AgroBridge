import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { app, uniquePhone } from "./helpers.js";
import { env } from "../src/config/env.js";

// Session transport by Origin (the production web/API are cross-site, so the
// cookie pair must be first-party via the same-origin rewrite; until that
// rewrite is configured the transport still follows the browser-set Origin):
// - web origin or no Origin → cookie-only: no refresh token in any body, a
//   body-carried refresh token is rejected, refresh needs the CSRF pair.
// - native app origin (NATIVE_APP_ORIGINS) → body transport kept, because
//   the Android WebView cannot rely on cross-site cookies.
// SESSION_TRANSPORT=legacy restores dual transport for one release.

const WEB_ORIGIN = "https://agrobridge-web.vercel.app";
const NATIVE_ORIGIN = "https://localhost";

beforeAll(() => {
  env.SESSION_TRANSPORT = "origin-policy";
  env.NATIVE_APP_ORIGINS = NATIVE_ORIGIN;
});

afterAll(() => {
  env.SESSION_TRANSPORT = "legacy";
  env.NATIVE_APP_ORIGINS = undefined;
});

function cookiePairs(res: { headers: Record<string, unknown> }): Map<string, string> {
  const raw = (res.headers["set-cookie"] as string[] | undefined) ?? [];
  const pairs = new Map<string, string>();
  for (const line of raw) {
    const pair = line.split(";")[0];
    const eq = pair.indexOf("=");
    if (eq > 0) pairs.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
  }
  return pairs;
}

function cookieHeader(pairs: Map<string, string>): string {
  return [...pairs.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
}

async function registerWithOrigin(origin?: string) {
  const phone = uniquePhone();
  let req = request(app).post("/api/v1/auth/register");
  if (origin) req = req.set("Origin", origin);
  const res = await req.send({ fullName: "Transport Tester", phone, password: "Test@1234", langPref: "bn", consent: true });
  expect(res.status).toBe(201);
  return { phone, res };
}

describe("session transport by Origin", () => {
  it("web origin: login response carries no refresh token, cookies are HttpOnly and auth-scoped", async () => {
    const { res } = await registerWithOrigin(WEB_ORIGIN);
    expect(res.body.data.accessToken).toBeTruthy();
    expect(res.body.data.refreshToken).toBeUndefined();

    const setCookie = ((res.headers["set-cookie"] as unknown) as string[]).join("\n");
    expect(setCookie).toContain("ab_rt=");
    expect(setCookie).toMatch(/HttpOnly/i);
    expect(setCookie).toContain("Path=/api/v1/auth");
    expect(setCookie).not.toMatch(/Partitioned/i);
    expect(setCookie).toContain("ab_csrf=");
  });

  it("no Origin at all also gets cookie-only transport", async () => {
    const { res } = await registerWithOrigin();
    expect(res.body.data.refreshToken).toBeUndefined();
  });

  it("native origin keeps the body transport", async () => {
    const { res } = await registerWithOrigin(NATIVE_ORIGIN);
    expect(typeof res.body.data.refreshToken).toBe("string");
    expect(res.body.data.refreshToken.length).toBeGreaterThan(20);
  });

  it("cookie refresh needs the CSRF pair and rotates the cookie, never the body", async () => {
    const { res: login } = await registerWithOrigin(WEB_ORIGIN);
    const pairs = cookiePairs(login);
    const cookie = cookieHeader(pairs);

    const noCsrf = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", cookie)
      .send({});
    expect(noCsrf.status).toBe(401);

    const rotated = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", cookie)
      .set("X-CSRF-Token", pairs.get("ab_csrf") ?? "")
      .send({});
    expect(rotated.status).toBe(200);
    expect(rotated.body.data.accessToken).toBeTruthy();
    expect(rotated.body.data.refreshToken).toBeUndefined();
    const rotatedPairs = cookiePairs(rotated);
    expect(rotatedPairs.get("ab_rt")).toBeTruthy();
    expect(rotatedPairs.get("ab_rt")).not.toBe(pairs.get("ab_rt"));
  });

  it("a body-carried refresh token from a web origin is rejected", async () => {
    const { res: login } = await registerWithOrigin(WEB_ORIGIN);
    const bodyToken = cookiePairs(login).get("ab_rt") ?? "";
    expect(bodyToken.length).toBeGreaterThan(20);

    const res = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Origin", WEB_ORIGIN)
      .set("Cookie", cookieHeader(cookiePairs(login)))
      .set("X-CSRF-Token", cookiePairs(login).get("ab_csrf") ?? "")
      .send({ refreshToken: bodyToken });
    expect(res.status).toBe(401);
  });
});
