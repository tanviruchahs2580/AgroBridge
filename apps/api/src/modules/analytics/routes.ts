import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../infrastructure/database/prisma.js";
import { requireAuth } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import { ok } from "../../middleware/context.js";
import { getAuth } from "../../shared/auth-context.js";

/**
 * First-party product analytics. Lightweight, privacy-respecting (no PII in
 * props), self-hosted — feeds the activation/funnel KPIs defined in the
 *product audit without shipping user data to third parties.
 */
export const analyticsRouter = Router();

const eventSchema = z.object({
  events: z
    .array(
      z.object({
        name: z.string().regex(/^[a-z_]{3,64}$/),
        sessionId: z.string().max(64).optional(),
        // DOM-6: at most 20 keys of at most 40 characters, so one client
        // cannot write arbitrarily wide rows. zod v4 record needs an explicit
        // key type (security upgrade).
        props: z
          .record(z.string().max(40), z.union([z.string().max(120), z.number(), z.boolean()]))
          .refine((o) => Object.keys(o).length <= 20, { message: "at most 20 props" })
          .optional(),
      })
    )
    .min(1)
    .max(20),
});

analyticsRouter.post("/events", requireAuth, validate({ body: eventSchema }), (req, res, next) => {
  try {
    const { events } = req.body as z.infer<typeof eventSchema>;
    // Fire-and-forget ingest: never block the caller on analytics.
    void prisma.analyticsEvent
      .createMany({
        data: events.map((e) => ({
          name: e.name,
          userId: getAuth(req).userId,
          sessionId: e.sessionId,
          propsStr: e.props ? JSON.stringify(e.props) : undefined,
        })),
      })
      .catch(() => undefined);
    // The standard envelope helper, not a hand-rolled 202 body: the
    // literal shape happened to match today, but a change to `ok` (a new
    // field, a renamed key) would silently miss this one route.
    ok(res, { accepted: events.length }, 202);
  } catch (e) {
    next(e);
  }
});
