import type { NextFunction, Request, Response } from "express";
import { randomBytes, randomUUID } from "node:crypto";
import { AppError } from "../shared/errors/index.js";
import { logger } from "../shared/logging/logger.js";
import { exposeInternalErrors } from "../config/env.js";
import { fail } from "./context.js";

/**
 * Stable human-referenceable support code (AB-XXXXX) attached to every error
 * response so a farmer can quote it and support can correlate the exact log line.
 */
function referenceCode(): string {
  return `AB-${randomBytes(3).toString("hex").toUpperCase()}`;
}

/**
 * The correlation id for an error response, guaranteed present.
 *
 * `requestContext` generates it, but an error raised BEFORE that middleware runs
 * — a body-parser rejection used to be the live example (F-73), and a failure
 * inside requestContext itself would be the same shape — must still answer with
 * a correlation handle. This is the backstop: it mints an id and echoes it, so
 * `requestId: undefined` and a missing `X-Request-Id` are no longer possible on
 * any error path. Kept in one place rather than repeated in all nine branches.
 */
function correlationId(req: Request, res: Response): string {
  const id = req.requestId || randomUUID();
  req.requestId = id;
  if (!res.headersSent && !res.getHeader("X-Request-Id")) res.setHeader("X-Request-Id", id);
  return id;
}

/** Prisma known-error mappings (avoid leaking internals); null when unmapped. */
function prismaKnownError(anyErr: { code?: string }): { status: number; code: string; message: string; log: string | null } | null {
  if (anyErr?.code === "P2002") {
    return { status: 409, code: "CONFLICT", message: "A record with these unique values already exists", log: "prisma P2002 conflict" };
  }
  if (anyErr?.code === "P2025") {
    return { status: 404, code: "NOT_FOUND", message: "Resource not found", log: null };
  }
  // Foreign-key restriction: the row is referenced by other records that must
  // not be cascaded (e.g. a farm with bookings or purchase orders). Without
  // this mapping the conflict surfaced as a raw 500.
  if (anyErr?.code === "P2003") {
    return { status: 409, code: "DEPENDENT_RECORDS", message: "This record is still referenced by other data and cannot be removed yet", log: "prisma P2003 foreign key restriction" };
  }
  return null;
}

function setRetryAfter(res: Response, err: AppError): void {
  if (err.retryAfterSeconds !== undefined && !res.headersSent) {
    res.setHeader("Retry-After", String(Math.max(0, Math.ceil(err.retryAfterSeconds))));
  }
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  const reference = referenceCode();
  const requestId = correlationId(req, res);

  if (err instanceof AppError) {
    logger.info({ requestId, method: req.method, path: req.path, reference, code: err.code, status: err.status }, "app error");
    setRetryAfter(res, err);
    return fail(res, err.status, err.code, err.message, err.details, reference);
  }

  // Prisma known errors -> structured API errors (avoid leaking internals)
  const anyErr = err as { code?: string; message?: string };
  const known = prismaKnownError(anyErr);
  if (known) {
    if (known.log) logger.warn({ requestId, method: req.method, path: req.path, reference }, known.log);
    return fail(res, known.status, known.code, known.message, undefined, reference);
  }

  // Pool exhaustion. Prisma stops waiting for a free connection after
  // `pool_timeout` and raises P2024; that is a capacity condition, not a defect
  // in the request. It must be an honest, retryable 503 rather than a bare 500
  // that reads as "the server is broken" (F-06). Retry-After is short because a
  // pool frees up as soon as the in-flight queries drain.
  if (anyErr?.code === "P2024") {
    logger.warn({ requestId, method: req.method, path: req.path, reference }, "prisma pool timeout — shedding");
    res.setHeader("Retry-After", "2");
    return fail(
      res,
      503,
      "DB_POOL_EXHAUSTED",
      "The service is busy right now. Please retry in a moment.",
      undefined,
      reference
    );
  }

  const clientBodyError = bodyParserError(err);
  if (clientBodyError) {
    return fail(res, clientBodyError.status, clientBodyError.code, clientBodyError.message, undefined, reference);
  }

  logger.error(
    { requestId, method: req.method, path: req.path, reference, err: anyErr?.message, stack: anyErr instanceof Error ? anyErr.stack : undefined },
    "unhandled error"
  );

  // Farmer-friendly generic error; technical detail only in non-production responses.
  return fail(
    res,
    500,
    "INTERNAL_ERROR",
    exposeInternalErrors ? (anyErr?.message ?? "Internal server error") : "Service temporarily unavailable. Please try again shortly.",
    undefined,
    reference
  );
}

/**
 * Body-parser failures are the client's: malformed JSON, an oversize body, and
 * (AUTH-11) everything else body-parser marks with a 4xx and `expose: true` —
 * an unsupported charset or content encoding, an aborted upload, too many form
 * parameters. Those used to fall through to the 500 path and log as unhandled
 * errors. Returns null for anything that is not one.
 */
function bodyParserError(err: unknown): { status: number; code: string; message: string } | null {
  const e = err as { type?: unknown; status?: unknown; expose?: unknown; message?: unknown } | null;
  if (typeof e?.type !== "string") return null;
  if (e.type === "entity.parse.failed") return { status: 400, code: "INVALID_JSON", message: "Request body is not valid JSON" };
  if (e.type === "entity.too.large") return { status: 413, code: "PAYLOAD_TOO_LARGE", message: "Request payload exceeds the allowed limit" };
  if (e.expose !== true || typeof e.status !== "number" || e.status < 400 || e.status >= 500) return null;
  const code = e.status === 415 ? "UNSUPPORTED_MEDIA_TYPE" : e.status === 413 ? "PAYLOAD_TOO_LARGE" : "BAD_REQUEST";
  return { status: e.status, code, message: typeof e.message === "string" ? e.message : "The request body could not be read" };
}

export function notFoundHandler(req: Request, res: Response) {
  const reference = referenceCode();
  const requestId = correlationId(req, res);
  logger.warn({ requestId, method: req.method, path: req.path, reference }, "route not found");
  fail(res, 404, "ROUTE_NOT_FOUND", `No route for ${req.method} ${req.path}`, undefined, reference);
}
