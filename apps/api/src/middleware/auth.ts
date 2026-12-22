import jwt from "jsonwebtoken";
import type { NextFunction, Request, Response } from "express";
import { env } from "../config/env.js";
import { phoneNotVerified, unauthorized } from "../shared/errors/index.js";
import { prisma } from "../infrastructure/database/prisma.js";

interface AccessPayload {
  sub: string;
  role: string;
}

export function signAccessToken(userId: string, role: string): string {
  return jwt.sign({ sub: userId, role }, env.JWT_ACCESS_SECRET, {
    expiresIn: env.ACCESS_TOKEN_TTL,
    issuer: "agrobridge",
  } as jwt.SignOptions);
}

/**
 * The subject of an access token this API signed, or null. Signature, issuer
 * and algorithm are always checked (the HS256 pin removes `alg` confusion as a
 * class); `allowExpired` exists for attribution only — the rate-limit key may
 * keep a just-expired token in its own bucket, but authorization never does.
 */
export function verifiedAccessSubject(token: string, opts: { allowExpired?: boolean } = {}): string | null {
  try {
    const payload = jwt.verify(token, env.JWT_ACCESS_SECRET, {
      issuer: "agrobridge",
      algorithms: ["HS256"],
      ignoreExpiration: opts.allowExpired === true,
    }) as Partial<AccessPayload>;
    return typeof payload?.sub === "string" && payload.sub.length > 0 ? payload.sub : null;
  } catch {
    return null;
  }
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) return next(unauthorized());
  const subject = verifiedAccessSubject(header.slice(7));
  if (!subject) return next(unauthorized("Invalid or expired access token"));

  // Status and role are re-read on every request so suspension and role
  // changes take effect immediately; a cache would widen that to "within the
  // TTL, per instance". The raw minimal projection is the cheap form of that
  // read (mean ≈1.2 ms vs ≈3.0 ms for findUnique over 3 000 calls on
  // PostgreSQL 17). `subject` is a bound parameter, and the quoted "User"
  // matches the table both migration chains create.
  try {
    const rows = await prisma.$queryRaw<{ status: string; role: string; phoneVerified: boolean }[]>`
      SELECT "status", "role", "phoneVerified" FROM "User" WHERE "id" = ${subject}`;
    const user = rows[0];
    if (!user || user.status !== "ACTIVE") return next(unauthorized("Account is not active"));
    // Registration policy: in verified-only mode an unverified account may
    // read, but every write outside /auth (where verification itself lives)
    // answers PHONE_NOT_VERIFIED. Default mode `open` changes nothing.
    if (
      env.REGISTRATION_MODE === "verified-only" &&
      !user.phoneVerified &&
      !["GET", "HEAD", "OPTIONS"].includes(req.method)
    ) {
      const path = (req.originalUrl ?? "").split("?")[0];
      if (!path.startsWith("/api/v1/auth/") && path !== "/api/v1/auth") return next(phoneNotVerified());
    }
    req.auth = { userId: subject, role: user.role };
    return next();
  } catch (e) {
    return next(e);
  }
}
