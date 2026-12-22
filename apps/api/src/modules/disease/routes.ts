import { Router } from "express";
import { z } from "zod";
import rateLimit from "express-rate-limit";
import { requireAuth } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import { userOrIpKey } from "../../middleware/rateLimitKeys.js";
import { rateLimitHandler } from "../../middleware/rateLimitResponse.js";
import { readSingleFileUpload } from "../../middleware/multipart.js";
import { badRequest } from "../../shared/errors/index.js";
import { requirePermission } from "../../middleware/rbac.js";
import { ok } from "../../middleware/context.js";
import { getAuth } from "../../shared/auth-context.js";
import { env } from "../../config/env.js";
import { createRedisStore } from "../../infrastructure/rateLimitRedis.js";
import { DISEASE_IMAGE_MAX_BYTES, getCase, listOwnCases, readCaseImage, reviewCase, submitDiseaseCase } from "./service.js";

export const diseaseRouter = Router();
diseaseRouter.use(requireAuth);

/** Accepted photo uploads per user per hour. */
export const DISEASE_UPLOAD_LIMIT_PER_HOUR = 20;

const uploadStore = env.REDIS_URL ? createRedisStore(env.REDIS_URL, 60 * 60 * 1000, "disease-upload") : undefined;

/**
 * Each accepted photo writes stored bytes plus a case row — the most expensive
 * per-user write outside money — so it carries its own per-user budget
 * (requireAuth runs first). Not skipped in tests, so the 429 envelope is real.
 */
const uploadLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: DISEASE_UPLOAD_LIMIT_PER_HOUR,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: userOrIpKey,
  store: uploadStore,
  message: { ok: false, error: { code: "RATE_LIMITED", message: "Too many photo uploads. Please try again later." } },
  handler: rateLimitHandler,
});

diseaseRouter.post("/cases", uploadLimiter, async (req, res, next) => {
  try {
    if (!(req.headers["content-type"] ?? "").includes("multipart/form-data")) {
      throw badRequest("multipart/form-data with an image file is required");
    }
    const upload = await readSingleFileUpload(req, {
      fileField: "image",
      maxFileBytes: DISEASE_IMAGE_MAX_BYTES,
      fileTooLargeMessage: `Image exceeds ${DISEASE_IMAGE_MAX_BYTES / 1024 / 1024}MB limit`,
      fieldNames: ["cropCycleId", "cropGuess"],
      maxFieldBytes: 1024,
    });
    const kase = await submitDiseaseCase(getAuth(req), {
      image: upload.file,
      cropCycleId: upload.fields.cropCycleId,
      cropGuess: upload.fields.cropGuess,
    });
    ok(res, kase, 201);
  } catch (e) {
    next(e);
  }
});

diseaseRouter.get("/cases", async (req, res, next) => {
  try {
    ok(res, await listOwnCases(getAuth(req)));
  } catch (e) {
    next(e);
  }
});

diseaseRouter.get("/cases/:id", async (req, res, next) => {
  try {
    ok(res, await getCase(getAuth(req), req.params.id));
  } catch (e) {
    next(e);
  }
});

const idParams = z.object({ id: z.string().min(1).max(64) });

diseaseRouter.get(
  "/cases/:id/image",
  validate({ params: idParams }),
  async (req, res, next) => {
    try {
      const { bytes, contentType } = await readCaseImage(getAuth(req), req.params.id);
      res.setHeader("Content-Type", contentType);
      res.setHeader("Content-Length", String(bytes.length));
      // One farmer's photo: intermediaries must not cache it.
      res.setHeader("Cache-Control", "private, max-age=300");
      // Rendered in place, never offered as a download with a client-chosen name.
      res.setHeader("Content-Disposition", "inline");
      res.send(bytes);
    } catch (e) {
      next(e);
    }
  }
);

const reviewSchema = z.object({
  diagnosis: z.string().trim().min(3).max(500),
  severity: z.enum(["LOW", "MODERATE", "HIGH"]),
  recommendation: z.string().trim().min(5).max(2000),
});

diseaseRouter.post(
  "/cases/:id/review",
  requirePermission("disease:review"),
  validate({ body: reviewSchema }),
  async (req, res, next) => {
    try {
      ok(res, await reviewCase(getAuth(req), req.params.id, req.body as z.infer<typeof reviewSchema>));
    } catch (e) {
      next(e);
    }
  }
);
