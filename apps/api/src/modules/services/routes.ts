import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../infrastructure/database/prisma.js";
import { requireAuth } from "../../middleware/auth.js";
import { requirePermission, hasPermission } from "../../middleware/rbac.js";
import { validate } from "../../middleware/validate.js";
import { notFound, forbidden, unprocessable, conflict } from "../../shared/errors/index.js";
import { ok } from "../../middleware/context.js";
import { audit } from "../../middleware/audit.js";
import { refNo, MAX_SINGLE_AMOUNT_PAISA, MAX_SINGLE_AMOUNT_MESSAGE, perBighaPricePaisa } from "../../shared/utils/money.js";
import { notify } from "../../providers/notification/service.js";
import { actorRegionLimit, assertSubjectInRegion } from "../../lib/territory.js";
import { getAuth } from "../../shared/auth-context.js";
import { acceptIdempotencyKeyHeader } from "../../middleware/idempotency.js";
import { createBookingOnce } from "./service.js";
import { voidPendingIntents } from "../../lib/pendingIntents.js";
import { dhakaDateLabel } from "../../shared/utils/dhakaMonth.js";

export const servicesRouter = Router();
export const bookingsRouter = Router();

servicesRouter.use(requireAuth);

servicesRouter.get("/", async (req: import("express").Request, res: import("express").Response, next: import("express").NextFunction) => {
  try {
    const services = await prisma.service.findMany({
      where: { isActive: true },
      include: {
        providers: { where: { isActive: true }, select: { id: true, name: true, district: true, ratingSum: true, ratingCount: true } },
      },
      orderBy: [{ category: "asc" }, { name: "asc" }],
    });
    ok(res, services);
  } catch (e) {
    next(e);
  }
});

const serviceBody = z.object({
  code: z.string().trim().min(2).max(40),
  name: z.string().trim().min(2).max(120),
  category: z.enum(["DRONE", "TRACTOR", "COMBINE_HARVESTER", "RICE_TRANSPLANTER", "POWER_TILLER", "LAND_LEVELLER", "THRESHER", "SOIL_TESTING", "AGRONOMIST", "OTHER"]),
  basePricePaisa: z.number().int().positive().max(MAX_SINGLE_AMOUNT_PAISA, MAX_SINGLE_AMOUNT_MESSAGE),
  priceUnit: z.string().default("PER_BIGHA"),
  description: z.string().trim().max(1000).optional(),
});

servicesRouter.post("/", requirePermission("services:manage"), validate({ body: serviceBody }), async (req: import("express").Request, res: import("express").Response, next: import("express").NextFunction) => {
  try {
    const body = req.body as z.infer<typeof serviceBody>;
    ok(res, await prisma.service.create({
      data: {
        code: body.code,
        name: body.name,
        category: body.category,
        basePricePaisa: body.basePricePaisa,
        priceUnit: body.priceUnit,
        description: body.description,
      },
    }), 201);
  } catch (e) {
    next(e);
  }
});

const providerBody = z.object({
  serviceId: z.string().min(5),
  userId: z.string().optional(),
  name: z.string().trim().min(2).max(120),
  phone: z.string().trim().max(20).optional(),
  district: z.string().trim().max(60).optional(),
});

servicesRouter.post("/providers", requirePermission("providers:manage"), validate({ body: providerBody }), async (req: import("express").Request, res: import("express").Response, next: import("express").NextFunction) => {
  try {
    const body = req.body as z.infer<typeof providerBody>;
    ok(res, await prisma.serviceProvider.create({
      data: {
        serviceId: body.serviceId,
        userId: body.userId,
        name: body.name,
        phone: body.phone,
        district: body.district,
      },
    }), 201);
  } catch (e) {
    next(e);
  }
});

// ---------------- Bookings ----------------
bookingsRouter.use(requireAuth);

const bookingCreate = z.object({
  farmId: z.string().min(5),
  serviceId: z.string().min(5),
  providerId: z.string().optional(),
  scheduledFor: z.coerce.date(),
  areaBigha: z.number().positive().max(10000),
  // PLT-12: client idempotency key (the Idempotency-Key header lands here too).
  clientRequestId: z.string().min(8).max(100).optional(),
});

bookingsRouter.post(
  "/",
  acceptIdempotencyKeyHeader,
  validate({ body: bookingCreate }),
  async (req: import("express").Request, res: import("express").Response, next: import("express").NextFunction) => {
    try {
      const b = req.body as z.infer<typeof bookingCreate>;

      // Ownership + validation
      const farm = await prisma.farm.findFirst({ where: { id: b.farmId, ownerId: getAuth(req).userId } });
      if (!farm) throw forbidden("Farm not found in your account");
      const service = await prisma.service.findFirst({ where: { id: b.serviceId, isActive: true } });
      if (!service) throw notFound("Service");
      if (b.scheduledFor.getTime() < Date.now() - 60_000) throw unprocessable("Scheduled time must be in the future");

      let providerId: string | undefined;
      if (b.providerId) {
        const p = await prisma.serviceProvider.findFirst({ where: { id: b.providerId, serviceId: service.id, isActive: true } });
        if (!p) throw unprocessable("Selected provider does not serve this service");
        providerId = p.id;
      }

      // Pricing rule: only PER_BIGHA is area-scaled. Every other unit
      // (PER_MAUND / PER_SAMPLE / PER_VISIT / PER_HOUR /...) describes a flat
      // job, so it is charged once (×1) regardless of the booked area.
      const isPerBigha = service.priceUnit.toUpperCase() === "PER_BIGHA";
      const estimatedPricePaisa = isPerBigha
        ? perBighaPricePaisa(service.basePricePaisa, b.areaBigha)
        : service.basePricePaisa;

      const { row: booking, replayed } = await createBookingOnce({
          clientRequestId: b.clientRequestId,
          bookingNo: refNo("BKG"),
          userId: getAuth(req).userId,
          farmId: farm.id,
          serviceId: service.id,
          providerId,
          scheduledFor: b.scheduledFor,
          areaBigha: b.areaBigha,
          estimatedPricePaisa,
          status: providerId ? "ASSIGNED" : "REQUESTED",
      });
      if (replayed) {
        ok(res, booking);
        return;
      }

      await notify({
        userId: getAuth(req).userId,
        type: "BOOKING",
        titleBn: `সার্ভিস বুকিং গৃহীত (${booking.bookingNo})`,
        titleEn: `Service booking received (${booking.bookingNo})`,
        // Both lines format in Asia/Dhaka, not the server's zone: the API runs
        // on UTC, so a visit scheduled for 06:00 Dhaka was announced as the
        // previous day (AUD-119).
        bodyBn: `${service.name} — তারিখ: ${dhakaDateLabel(booking.scheduledFor, "bn-BD")}`,
        bodyEn: `${service.name} on ${dhakaDateLabel(booking.scheduledFor, "en-GB")}`,
        refType: "BOOKING",
        refId: booking.id,
      });

      ok(res, booking, 201);
    } catch (e) {
      next(e);
    }
  }
);

bookingsRouter.get("/", async (req: import("express").Request, res: import("express").Response, next: import("express").NextFunction) => {
  try {
    // F-63a: this list used to be `["ADMIN","SUPER_ADMIN"]`-or-own, so
    // REGIONAL_MANAGER/AREA_MANAGER could ASSIGN a booking by id
    // (`bookings:assign`) but could not see the queue they are asked to work —
    // the assign flow was unusable for the roles it exists for. The capability
    // is `bookings:read:any` (declared in the permission table), and it is
    // territory-scoped like every other manager read:  a manager sees the
    // bookings of farmers in its own region, an unassigned manager falls back
    // to its own rows, and only the platform admin tier is unrestricted.
    const actor = getAuth(req);
    // The capability check is written with the permission literal at the call
    // site so the reachability guard (tests/permission-reachability.test.ts)
    // can see that `bookings:read:any` is live.
    const canReadAny = hasPermission(actor.role, "bookings:read:any");
    let scope: Record<string, unknown> = { userId: actor.userId };
    if (canReadAny) {
      if (actor.role === "ADMIN" || actor.role === "SUPER_ADMIN") {
        scope = {};
      } else {
        const me = await prisma.user.findUnique({ where: { id: actor.userId }, select: { region: true } });
        scope = me?.region ? { user: { region: me.region } } : { userId: actor.userId };
      }
    }
    const bookings = await prisma.booking.findMany({
      where: scope,
      include: { service: { select: { name: true, category: true } }, farm: { select: { name: true } }, provider: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    ok(res, bookings);
  } catch (e) {
    next(e);
  }
});

const assignSchema = z.object({ providerId: z.string().min(5) });

bookingsRouter.post("/:id/assign", requirePermission("bookings:assign"), validate({ body: assignSchema }), async (req: import("express").Request, res: import("express").Response, next: import("express").NextFunction) => {
  try {
    const booking = await prisma.booking.findUnique({ where: { id: req.params.id } });
    if (!booking) throw notFound("Booking");
    // A territory-scoped assigner may only act on bookings from their region.
    await assertSubjectInRegion(
      await actorRegionLimit(getAuth(req).userId, getAuth(req).role),
      booking.userId,
      "This booking"
    );
    if (!["REQUESTED", "ASSIGNED"].includes(booking.status)) throw unprocessable(`Cannot assign booking in status ${booking.status}`);

    // Provider assignment must respect the same service-compatibility rule as
    // booking creation — a provider registered for another service is not
    // assignable here.
    const provider = await prisma.serviceProvider.findFirst({ where: { id: (req.body as { providerId: string }).providerId, serviceId: booking.serviceId, isActive: true } });
    if (!provider) throw unprocessable("Selected provider does not serve this service");

    // Claim-atomic like /status below: the status predicate in the updateMany
    // settles a cancel racing this assign — the assign can no longer
    // resurrect a booking the user just cancelled (AUD-V3).
    const claimed = await prisma.booking.updateMany({
      where: { id: booking.id, status: { in: ["REQUESTED", "ASSIGNED"] } },
      data: { providerId: provider.id, status: "ASSIGNED" },
    });
    if (claimed.count !== 1) {
      const current = await prisma.booking.findUniqueOrThrow({ where: { id: booking.id }, select: { status: true } });
      throw unprocessable(`Cannot assign booking in status ${current.status}`);
    }
    const updated = await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } });

    await notify({
      userId: booking.userId,
      type: "BOOKING",
      titleBn: "সেবা প্রদানকারী নিয়োগ হয়েছে",
      titleEn: "Service provider assigned",
      bodyBn: `প্রদানকারী: ${provider.name}`,
      bodyEn: `Provider: ${provider.name}`,
      refType: "BOOKING",
      refId: booking.id,
    });
    ok(res, updated);
  } catch (e) {
    next(e);
  }
});

bookingsRouter.post("/:id/status", validate({ body: z.object({ status: z.enum(["IN_PROGRESS", "COMPLETED", "CANCELLED"]), reason: z.string().max(300).optional() }) }), async (req: import("express").Request, res: import("express").Response, next: import("express").NextFunction) => {
  try {
    const role = getAuth(req).role;
    // "May act on any booking" is the declared `bookings:manage:any`
    // capability, and "may act on my own assigned bookings" is
    // `bookings:manage:own` — the permission table, not a second role list
    // (F-08). The two scopes are the same object predicates as before, so this
    // is a mechanism change: the admin tier stays unrestricted, a
    // SERVICE_PROVIDER stays limited to the bookings assigned to it, and any
    // other caller stays limited to its own rows.
    const isAdmin = hasPermission(role, "bookings:manage:any");
    let scope: Record<string, unknown>;
    if (isAdmin) {
      scope = {};
    } else if (hasPermission(role, "bookings:manage:own")) {
      // PAY-26: one account may hold a ServiceProvider row per service, so the
      // scope is every row it owns, not whichever findFirst returned.
      const providers = await prisma.serviceProvider.findMany({ where: { userId: getAuth(req).userId }, select: { id: true } });
      if (providers.length === 0) throw notFound("Provider profile");
      scope = { providerId: { in: providers.map((p) => p.id) } };
    } else {
      scope = { userId: getAuth(req).userId };
    }
    const booking = await prisma.booking.findFirst({
      where: { id: req.params.id, ...scope },
    });
    if (!booking) throw notFound("Booking");

    const { status, reason } = req.body as { status: string; reason?: string };

    // ---- Lifecycle guard (parity with the procurement state machine) ----
    // Terminal states are final: no un-cancelling, no re-completing.
    if (booking.status === "COMPLETED" || booking.status === "CANCELLED") {
      throw conflict(`Booking already ${booking.status}`);
    }
    // Legal transitions. ASSIGNED -> COMPLETED stays open for admins: field
    // services are commonly settled in cash on site (offline settlement).
    const allowed: Record<string, string[]> = {
      REQUESTED: ["CANCELLED"],
      ASSIGNED: ["IN_PROGRESS", "COMPLETED", "CANCELLED"],
      IN_PROGRESS: ["COMPLETED", "CANCELLED"],
    };
    if (!allowed[booking.status]?.includes(status)) {
      throw unprocessable(`Cannot transition booking from ${booking.status} to ${status}`);
    }
    if (role !== "SERVICE_PROVIDER" && !isAdmin && status !== "CANCELLED") {
      throw forbidden("Only the assigned provider can progress a booking");
    }
    if (status === "CANCELLED" && booking.status === "IN_PROGRESS" && !isAdmin && role !== "SERVICE_PROVIDER") {
      throw forbidden("Work is in progress; only the provider or an admin can cancel now");
    }
    // A paid booking is cancelled by refunding its payment (PAY-08): the refund
    // endpoint cancels the booking in the same transaction that claims the
    // payment. Cancelling here would leave the money captured against a
    // cancelled booking. The claim below repeats the predicate, so a payment
    // that settles while this request is in flight also wins.
    if (status === "CANCELLED" && booking.paymentStatus === "PAID") {
      throw conflict("Booking cannot be cancelled — it is already paid; a paid booking is cancelled by refunding its payment");
    }

    // Write only the fields belonging to the transition — never null out
    // history (completedAt / cancelReason) as a side effect of moving on.
    // Claim-atomic: the expected current status is part of the WHERE clause, so
    // two racing transitions cannot both apply — the loser updates 0 rows.
    const updated = await prisma.$transaction(async (tx) => {
      // Every transition leaves the payable states (REQUESTED/ASSIGNED — the
      // only ones settlement applies a BOOKING payment to), so every
      // transition voids a live intent first (PAY-13): the buyer may still be
      // on the gateway's checkout page, and the void and the gateway's
      // PENDING->SUCCEEDED claim are mutually exclusive on the same row. For a
      // cancel, a payment that already settled keeps the cancel from applying.
      await voidPendingIntents(tx, {
        purposeType: "BOOKING",
        purposeId: booking.id,
        userId: booking.userId,
        reason: `booking_${status.toLowerCase()}`,
      });
      const claimed = await tx.booking.updateMany({
        where: { id: booking.id, status: booking.status, ...(status === "CANCELLED" ? { paymentStatus: { not: "PAID" } } : {}) },
        data:
          status === "CANCELLED"
            ? { status, cancelReason: reason ?? null }
            : status === "COMPLETED"
              ? { status, completedAt: new Date() }
              : { status },
      });
      if (claimed.count !== 1) throw conflict("Booking status changed concurrently — reload and retry");
      return tx.booking.findUniqueOrThrow({ where: { id: booking.id } });
    }, { timeout: 15000, maxWait: 8000 });

    await notify({
      userId: booking.userId,
      type: "BOOKING",
      titleBn: status === "COMPLETED" ? "সার্ভিস সম্পন্ন হয়েছে" : status === "CANCELLED" ? "বুকিং বাতিল হয়েছে" : "সার্ভিস চলমান",
      titleEn: status === "COMPLETED" ? "Service completed" : status === "CANCELLED" ? "Booking cancelled" : "Service in progress",
      refType: "BOOKING",
      refId: booking.id,
    });
    // A booking transition moves money (cancellation voids a live payment
    // intent) and closes out a paid service; the module had no audit trail at
    // all (F-72).
    await audit({ actorId: getAuth(req).userId, action: "BOOKING_STATUS_CHANGED", entityType: "Booking", entityId: booking.id, meta: { from: booking.status, to: status } });
    ok(res, updated);
  } catch (e) {
    next(e);
  }
});

const ratingSchema = z.object({ rating: z.number().int().min(1).max(5) });

bookingsRouter.post("/:id/rating", validate({ body: ratingSchema }), async (req: import("express").Request, res: import("express").Response, next: import("express").NextFunction) => {
  try {
    const booking = await prisma.booking.findFirst({ where: { id: req.params.id, userId: getAuth(req).userId } });
    if (!booking) throw forbidden("Not your booking");
    if (booking.status !== "COMPLETED") throw unprocessable("Only completed bookings can be rated");
    if (booking.rating != null) throw conflict("Booking already rated");

    const { rating } = req.body as { rating: number };
    // Claim-atomic: the update predicate includes the unrated state, so exactly
    // one concurrent (or repeated) submission can apply the rating. Provider
    // aggregates move only for the winning claim — a double-rating can no
    // longer inflate ratingCount/ratingSum.
    const updatedBooking = await prisma.$transaction(async (tx) => {
      const claimed = await tx.booking.updateMany({
        where: { id: booking.id, status: "COMPLETED", rating: null },
        data: { rating },
      });
      if (claimed.count !== 1) throw conflict("Booking already rated");
      if (booking.providerId) {
        await tx.serviceProvider.update({
          where: { id: booking.providerId },
          data: { ratingSum: { increment: rating }, ratingCount: { increment: 1 } },
        });
      }
      return tx.booking.findUniqueOrThrow({ where: { id: booking.id } });
    });
    ok(res, updatedBooking);
  } catch (e) {
    next(e);
  }
});
