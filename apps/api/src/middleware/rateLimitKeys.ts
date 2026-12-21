import { createHash } from "node:crypto";
import type { Request } from "express";
import { ipKeyGenerator } from "express-rate-limit";
import { normalizeBdPhone } from "../shared/utils/phone.js";
import { verifiedAccessSubject } from "./auth.js";
import { readCookie, REFRESH_COOKIE } from "../lib/sessionCookies.js";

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
 *  - everything else → the account a presented access token was signed for,
 *    else the address (`credentialOrIpKey`).
 *
 * Keys never hold a raw secret: the limiter store is not a credential store, so
 * a refresh token contributes only a truncated SHA-256.
 */

function fingerprint(prefix: string, secret: string): string {
  return `${prefix}:${createHash("sha256").update(secret).digest("hex").slice(0, 32)}`;
}

/**
 * The account a presented access token was signed for. The bucket belongs to
 * the account, not to the token: a per-token key let a client mint a bucket per
 * request with a random string, and an account mint one per /refresh with
 * genuinely signed tokens. An expired token still counts — it was issued under
 * login's limits, and refreshing clients routinely present one.
 */
function tokenSubject(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) return null;
  return verifiedAccessSubject(header.slice(7).trim(), { allowExpired: true });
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

/**
 * Address bucket: IPv6 addresses are masked to their /56 prefix, because a
 * client can rotate freely inside its /64 — a full-address key would be a
 * new budget per address. IPv4 passes through whole.
 */
function ipBucket(req: Request): string {
  const ip = req.ip ?? "";
  return ip ? `ip:${ipKeyGenerator(ip, 56)}` : "ip:unknown";
}

/** Authenticated endpoint: per principal, per address before auth. */
export function userOrIpKey(req: Request): string {
  const userId = req.auth?.userId;
  return userId ? `u:${userId}` : ipBucket(req);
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
  return phone ? `a:${phone}` : ipBucket(req);
}

/**
 * Refresh endpoint (SEC-01): the presented refresh token IS the session the
 * request acts on, so the rotation budget belongs to that token — not to the
 * address — in both transports (body, or the `ab_rt` cookie a second tab
 * uses). Refresh tokens are opaque, so a forged one does mint a bucket here;
 * that is bounded by the global limiter, which keys a request without a signed
 * access token by address.
 */
export function refreshKey(req: Request): string {
  const fromBody = (req.body as { refreshToken?: unknown } | undefined)?.refreshToken;
  const raw = typeof fromBody === "string" ? fromBody : readCookie(req, REFRESH_COOKIE);
  if (typeof raw === "string" && raw.length >= 10) return fingerprint("rt", raw);
  return ipBucket(req);
}

/**
 * Global limiter: a caller presenting an access token this API signed is
 * accounted per account, everyone else per address. The endpoints that
 * establish a credential (login, password reset) do not rely on this key for
 * their address ceiling — a token says nothing about who is guessing a
 * password — and carry their own address-keyed limiter (`ipKey`).
 */
export function credentialOrIpKey(req: Request): string {
  const subject = tokenSubject(req);
  return subject ? `u:${subject}` : ipKey(req);
}

/** The caller's address bucket, ignoring any credential the request carries. */
export function ipKey(req: Request): string {
  return ipBucket(req);
}
