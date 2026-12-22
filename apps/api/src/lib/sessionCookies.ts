import { randomBytes, timingSafeEqual } from "node:crypto";
import type { CookieOptions, Request, Response } from "express";
import { env, isProd } from "../config/env.js";

/**
 * Session cookies: the refresh token rides an HttpOnly cookie so a
 * successful XSS cannot read it out of browser storage. Two cookies:
 *
 *   ab_rt   — the opaque refresh token; HttpOnly, unreadable by scripts.
 *   ab_csrf — a random token the client echoes in X-CSRF-Token; readable, so
 *             the double-submit check can run.
 *
 * Transport is chosen by the browser-set Origin header (page scripts cannot
 * forge it): web origins and origin-less requests are cookie-only — no
 * refresh token in response bodies, body-carried tokens rejected. Native
 * app origins (NATIVE_APP_ORIGINS, e.g. Capacitor) keep the body transport
 * because the WebView cannot rely on cross-site cookies. SESSION_TRANSPORT=
 * legacy restores dual transport for one release as the rollback switch.
 *
 * Production profile: Secure + SameSite=Strict, first-party once the web
 * reaches the API same-origin. Outside production: SameSite=Lax without
 * Secure (plain http on loopback, where browsers refuse Secure cookies on
 * 127.0.0.1). Never Partitioned: the cookie is first-party by design.
 */

export type SessionTransport = "cookie" | "cookie+body";

/** Transport for this request, from its browser-set Origin (see header). */
export function sessionTransportFor(req: Request): SessionTransport {
  if (env.SESSION_TRANSPORT === "legacy") return "cookie+body";
  const origin = req.headers.origin;
  if (typeof origin !== "string" || origin.length === 0) return "cookie";
  const nativeOrigins = (env.NATIVE_APP_ORIGINS ?? "")
    .split(",")
    .map((o) => o.trim().replace(/\/+$/, ""))
    .filter(Boolean);
  return nativeOrigins.includes(origin.replace(/\/+$/, "")) ? "cookie+body" : "cookie";
}

export const REFRESH_COOKIE = "ab_rt";
export const CSRF_COOKIE = "ab_csrf";
const COOKIE_PATH = "/api/v1/auth";

export function newCsrfToken(): string {
  return randomBytes(16).toString("hex");
}

function cookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? "strict" : "lax",
    path: COOKIE_PATH,
    maxAge: env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
  };
}

export function setSessionCookies(res: Response, refreshToken: string, csrfToken: string): void {
  res.cookie(REFRESH_COOKIE, refreshToken, cookieOptions());
  // The CSRF pair must be readable by the client on ANY document path: the
  // boot gate (hasPlausibleSession) and the double-submit header both read
  // document.cookie, which is path-filtered — a Path=/api/v1/auth cookie is
  // invisible everywhere else, and a cookie-only tab (a second tab, a new tab
  // in production) would boot as a guest with a live cookie in the jar. The
  // CSRF value is not a secret (the double-submit contract), so the wide path
  // costs nothing; ab_rt keeps the narrow auth path.
  res.cookie(CSRF_COOKIE, csrfToken, { ...cookieOptions(), httpOnly: false, path: "/" });
}

export function clearSessionCookies(res: Response): void {
  // Same attributes (a browser matches on name+path) minus maxAge: Express 4
  // recomputes Expires from maxAge, which would turn "clear" into an empty
  // cookie that lives for the whole refresh TTL. Express 5 ignores it.
  const { maxAge: _ttl, ...clearing } = cookieOptions();
  res.clearCookie(REFRESH_COOKIE, clearing);
  res.clearCookie(CSRF_COOKIE, { ...clearing, httpOnly: false, path: "/" });
}

/**
 * Minimal cookie-header reader (no parser dependency): length-capped, one
 * decode, first match wins. Refresh tokens and CSRF tokens are both hex —
 * neither contains `;` or `%`-surprises, so a strict decode-or-raw is
 * sufficient and a malformed header degrades to "cookie absent".
 */
export function readCookie(req: Request, name: string): string | null {
  const header = req.headers.cookie;
  if (typeof header !== "string" || header.length === 0 || header.length > 4096) return null;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    if (part.slice(0, eq).trim() !== name) continue;
    const raw = part.slice(eq + 1).trim();
    if (raw.length === 0 || raw.length > 512) return null;
    try {
      return decodeURIComponent(raw);
    } catch {
      return raw;
    }
  }
  return null;
}

/** Constant-time double-submit comparison (both sides are 32-char hex). */
export function csrfMatches(headerValue: unknown, cookieValue: string | null): boolean {
  if (typeof headerValue !== "string" || headerValue.length === 0 || !cookieValue) return false;
  const a = Buffer.from(headerValue);
  const b = Buffer.from(cookieValue);
  return a.length === b.length && timingSafeEqual(a, b);
}
