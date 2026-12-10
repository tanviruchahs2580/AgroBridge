import { createHash } from "node:crypto";
import type { Request } from "express";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { readCookie, REFRESH_COOKIE } from "../lib/sessionCookies.js";
import { normalizeBdPhone } from "../shared/utils/phone.js";

/**
 * Rate-limit key strategies (F-03 / F-04 from the 10k-concurrency audit).
 *
 * Every limiter used to fall back to express-rate-limit's default key: `req.ip`.
 * In Bangladesh most farmers reach the API through carrier-grade NAT, so one
 * public address fronts thousands of users — an IP-keyed quota is a quota shared
 * by strangers, and the first requests of the window consume it for everybody
 * behind that address. The audit measured the effect directly: 10 000 distinct
 * authenticated users produced exactly 30 successful AI requests and 1 063
 * `429`s, because the "30/hour per user" quota was keyed by IP.
 *
 * Keys are chosen per endpoint by what the limit actually protects:
 *  - an already-authenticated request → that principal (`userOrIpKey`);
 *  - a request that names an account (login, refresh) → that account, so one
 *    account's brute-force budget is its own and a NAT neighbour cannot spend it
 *    (`accountOrIpKey`);
 *  - everything else → the verified subject of the access token when there is
 *    one, else the address (`credentialOrIpKey`).
 *
 * Keys are opaque strings and are never the raw secret: the limiter store is not
 * a credential store, so a refresh token contributes only a truncated SHA-256.
 */

/**
 * The subject of a correctly signed, unexpired access token; null otherwise.
 * Only a token the server issued may earn its own bucket: keying on the raw
 * header let any random string open a fresh one, which made the global limit
 * meaningless for anyone willing to vary the header (BE-01).
 */
function verifiedSubject(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) return null;
  try {
    const payload = jwt.verify(header.slice(7).trim(), env.JWT_ACCESS_SECRET, {
      issuer: "agrobridge",
      algorithms: ["HS256"],
    }) as { sub?: unknown };
    return typeof payload.sub === "string" && payload.sub ? `u:${payload.sub}` : null;
  } catch {
    return null;
  }
}

/**
 * The account a request is acting on, when its body names one, in canonical
 * form. Normalising matters: without it `+8801710000001`, `8801710000001` and
 * `01710000001` would be three separate budgets for one account, and the limit
 * would be trivially bypassed by reformatting the same number.
 */
export function accountRateKeyPhone(rawPhone: unknown): string | null {
  if (typeof rawPhone !== "string") return null;
  return normalizeBdPhone(rawPhone);
}

/** Authenticated endpoint: per principal, per address before auth. */
export function userOrIpKey(req: Request): string {
  const userId = req.auth?.userId;
  return userId ? `u:${userId}` : `ip:${req.ip ?? "unknown"}`;
}

/**
 * Credential-naming endpoint (login/refresh): per account, per address when the
 * body carries no usable phone. Bound to the *account* rather than the address
 * so a shared NAT cannot lock a user out of their own account, and so
 * credential-stuffing across many accounts still runs into `ip:` limits from
 * other limiters on the same route.
 */
export function accountOrIpKey(req: Request): string {
  const phone = accountRateKeyPhone((req.body as { phone?: unknown } | undefined)?.phone);
  return phone ? `a:${phone}` : `ip:${req.ip ?? "unknown"}`;
}

/**
 * Refresh endpoint (SEC-01): the presented refresh token IS the session the
 * request acts on, so the rotation budget belongs to that token — not to the
 * address. A refresh body carries no phone, so the login limiter this route
 * used to share always fell back to `ip:`; with 15-minute access tokens and
 * carrier-grade NAT as the norm, a few dozen users on one address could spend
 * each other's refresh window and log each other out mid-session. The
 * truncated SHA-256 keeps the store keyless-credential-safe (a forged token
 * only ever mints a bucket for itself); address-level flood control stays on
 * the global limiter.
 */
export function refreshKey(req: Request): string {
  const raw = (req.body as { refreshToken?: unknown } | undefined)?.refreshToken;
  // The cookie transport carries the same token outside the body (BE-11).
  const token = typeof raw === "string" && raw.length >= 10 ? raw : readCookie(req, REFRESH_COOKIE);
  if (token && token.length >= 10) {
    return `rt:${createHash("sha256").update(token).digest("hex").slice(0, 32)}`;
  }
  return `ip:${req.ip ?? "unknown"}`;
}

/**
 * Global limiter: a signed-in caller is accounted per user, anyone else —
 * including a forged or expired token — per address.
 */
export function credentialOrIpKey(req: Request): string {
  return verifiedSubject(req) ?? `ip:${req.ip ?? "unknown"}`;
}
