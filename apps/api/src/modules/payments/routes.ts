import { Router } from "express";
import type { Payment, Prisma } from "@prisma/client";
import { z } from "zod";
import rateLimit from "express-rate-limit";
import { createHash } from "node:crypto";
import { prisma } from "../../lib/prisma.js";
import { requireAuth } from "../../middleware/auth.js";
import { requirePermission, hasPermission } from "../../middleware/rbac.js";
import { validate } from "../../middleware/validate.js";
import { notFound, unprocessable, forbidden, phoneNotVerified, conflict, paymentGatewayUnconfigured, paymentGatewayUnavailable, otpExpired } from "../../shared/errors/index.js";
import { ok, idempotencyKeyOf } from "../../middleware/context.js";
import { acceptIdempotencyKeyHeader } from "../../middleware/idempotency.js";
import { refNo, MAX_SINGLE_AMOUNT_PAISA, MAX_SINGLE_AMOUNT_MESSAGE } from "../../lib/money.js";
import { getActiveMembership } from "../../lib/membership.js";
import { notify } from "../../providers/notification/service.js";
import { audit } from "../../middleware/audit.js";
import { paymentIntentsTotal } from "../../lib/metrics.js";
import { logger } from "../../lib/logger.js";
import { env, isProd } from "../../config/env.js";
import { createRedisStore } from "../../lib/rateLimitRedis.js";
import { rateLimitHandler } from "../../middleware/rateLimitResponse.js";
import { getPaymentProvider } from "../../providers/payment/index.js";
import { assertMayActOnProcurementOffer, assertNotSelfDealing } from "../../lib/separationOfDuties.js";
import { paymentMetaOf, idempotencyKeyOfMeta, voidPendingIntents } from "../../lib/pendingIntents.js";
import { claimPendingPayment } from "./meta.js";
import { maskPhone } from "../../shared/utils/mask.js";
import { assertStepUpOk, consumeOtpChallenge } from "../../lib/otp.js";
import { stepUpEnforced } from "../../config/env.js";
import { getAuth } from "../../shared/auth-context.js";

export const paymentsRouter = Router();

/** Params contract for the /:id routes (AUD-V3 L-3: raw params were unvalidated). */
const idParams = z.object({ id: z.string().min(1).max(64) });
export const walletRouter = Router();
export const membershipRouter = Router();

paymentsRouter.use(requireAuth);

// Financial hot paths get stricter limits than the global one.
// Keyed by authenticated user so one busy user cannot exhaust another's quota.
// (Defined at module top: used by both paymentsRouter and walletRouter.)
const financialStore = env.REDIS_URL ? createRedisStore(env.REDIS_URL, 60 * 60 * 1000, "financial") : undefined;
const financialLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.auth?.userId ?? req.ip ?? "unknown",
  store: financialStore,
  // Standardized 429 envelope: requestId + ok:false/error shape, with
  // this limiter's own message preserved.
  handler: rateLimitHandler,
  message: { ok: false, error: { code: "RATE_LIMITED", message: "Too many financial operations. Please slow down." } },
});

/** Mask a payout destination for storage/display (never store full account). */
function maskDestination(phone: string): string {
  // Delegates to the one shared masking definition (SEC-10 consolidation).
  return maskPhone(phone);
}

// The meta helpers live in lib/pendingIntents.ts (shared with the void paths in
// other modules); re-exported here because existing importers reach for
// `paymentMetaOf` on this module's public entry point.
export { paymentMetaOf } from "../../lib/pendingIntents.js";

/** Checkout URL stored at creation time, so a keyed replay resumes the same session. */
function metaRedirectUrl(metaStr: string | null): string | undefined {
  const url = paymentMetaOf(metaStr).redirectUrl;
  return typeof url === "string" ? url : undefined;
}

/** The prisma surface the keyed lookup needs — satisfied by the client and a tx client alike. */
type PaymentFinder = Pick<typeof prisma, "payment">;

/**
 * Keyed replay lookup: one `Idempotency-Key` = one payment for its lifetime
 * (the payments analogue of checkout's one key = one order).
 *
 * Primary lookup is the indexed `intentKey` column (F-03): since 2026-11-10
 * every intent stores its key there, so the exact-match confirmation is a
 * single equality. Legacy rows created before that date carry the key only
 * inside `metaStr`; the migration lifts the keys it can parse, and for the rest
 * (corrupt JSON) a containment prefilter narrows the rows and the parsed value
 * confirms the exact match — a JSON substring can never be mistaken for the key
 * itself. Restricting the fallback to `intentKey: null` keeps it off rows the
 * column already answers for.
 */
async function findPaymentByClientKey(db: PaymentFinder, userId: string, key: string): Promise<Payment | null> {
  const byColumn = await db.payment.findFirst({ where: { userId, intentKey: key }, orderBy: { createdAt: "desc" } });
  if (byColumn) return byColumn;

  const fragment = `"idempotencyKey":${JSON.stringify(key)}`;
  const candidates = await db.payment.findMany({
    where: { userId, intentKey: null, metaStr: { contains: fragment } },
    orderBy: { createdAt: "desc" },
    take: 5,
  });
  return candidates.find((p) => idempotencyKeyOfMeta(p.metaStr) === key) ?? null;
}

/**
 * Response envelope for a CREATED or REPLAYED intent — a replay must look
 * exactly like the response the original creation returned (same paymentId,
 * refNo, amount), so a retrying client cannot tell it apart from the first
 * success. `redirectUrl` comes from the stored metadata when present.
 */
function paymentIntentEnvelope(payment: Payment, redirectUrl?: string) {
  const provider = getPaymentProvider();
  return {
    paymentId: payment.id,
    refNo: payment.refNo,
    amountPaisa: payment.amountPaisa,
    providerMode: env.PAYMENT_PROVIDER,
    ...(redirectUrl ? { redirectUrl } : {}),
    messageBn: provider.mode === "sandbox" ? "স্যান্ডবক্স মোড — কোনো প্রকৃত অর্থ লেনদেন হবে না।" : undefined,
    messageEn: provider.mode === "sandbox" ? "Sandbox mode — no real money will move." : undefined,
  };
}

/**
 * Base URL of the MOUNTED API, used to build gateway callback URLs. Prefers the
 * explicit `API_PUBLIC_URL` (stable behind any proxy); otherwise derives it
 * from the request, honouring the configured trust-proxy so the scheme reflects
 * the edge that terminated TLS.
 *
 * The `/api/v1` mount prefix is appended here, and here only: `API_PUBLIC_URL`
 * is documented in three places (config/env.ts, .env.example,
 * docs/env-reference.md) as the API's public base WITHOUT the mount path, while
 * the gateway routes live under `/api/v1` (`app.ts` mounts every router on that
 * prefix). Building the callback without it sent the buyer to
 * `/payments/gateway/return/...` → 404 after a successful charge (F-04).
 */
const API_MOUNT_PREFIX = "/api/v1";

function apiPublicBaseUrl(req: import("express").Request): string {
  const origin = env.API_PUBLIC_URL ? env.API_PUBLIC_URL.replace(/\/+$/, "") : `${req.protocol}://${req.get("host")}`;
  return `${origin}${API_MOUNT_PREFIX}`;
}

/**
 * Business side effects of a successful payment. Called exactly once per
 * payment because callers must first win the PENDING->SUCCEEDED claim.
 * Side effects themselves are conditional where possible (defense in depth):
 * each predicate re-asserts the target is still PAYABLE, so a payment that
 * settles against an object someone already cancelled or refunded cannot
 * resurrect it.
 *
 * When a side effect finds nothing payable the money is at the gateway while
 * the object is closed. That is not an error to swallow — it is the
 * reconciliation case, so it is audited with the payment reference and left for
 * support (the refund endpoint accepts a SUCCEEDED ORDER or BOOKING payment for exactly
 * this shape).
 */
export async function applyPaymentSideEffects(
  tx: Prisma.TransactionClient,
  payment: { purposeType: string; purposeId: string; userId: string; id?: string; refNo?: string },
) {
  if (payment.purposeType === "ORDER") {
    // CONFIRMED is part of the predicate, not decoration: cancellation sets
    // CANCELLED and returns the stock to the pool, so flipping a cancelled
    // order to PAID would leave the buyer's money captured against goods that
    // are no longer committed to them.
    const applied = await tx.order.updateMany({
      where: { id: payment.purposeId, status: "CONFIRMED", paymentStatus: "UNPAID" },
      data: { status: "PAID", paymentStatus: "PAID" },
    });
    if (applied.count !== 1) {
      await audit({
        actorId: null,
        action: "PAYMENT_NOT_PAYABLE",
        entityType: "Payment",
        entityId: payment.id ?? payment.purposeId,
        meta: {
          refNo: payment.refNo ?? null,
          purposeType: payment.purposeType,
          purposeId: payment.purposeId,
          reason: "order no longer CONFIRMED+UNPAID when the payment settled — captured money needs a refund decision",
        },
      });
    }
  } else if (payment.purposeType === "BOOKING") {
    const applied = await tx.booking.updateMany({
      where: { id: payment.purposeId, status: { in: ["REQUESTED", "ASSIGNED"] }, paymentStatus: "UNPAID" },
      data: { paymentStatus: "PAID" },
    });
    if (applied.count !== 1) {
      await audit({
        actorId: null,
        action: "PAYMENT_NOT_PAYABLE",
        entityType: "Payment",
        entityId: payment.id ?? payment.purposeId,
        meta: {
          refNo: payment.refNo ?? null,
          purposeType: payment.purposeType,
          purposeId: payment.purposeId,
          reason: "booking was cancelled or already settled when the payment settled — captured money needs a refund decision",
        },
      });
    }
  } else if (payment.purposeType === "MEMBERSHIP") {
    // Both reads go through the TRANSACTION client (AUD-V3): the outer
    // client read a different snapshot, so an expiry extension racing this
    // claim could compute "extend from" on a stale base even though the
    // writes correctly used tx.
    const plan = await tx.membershipPlan.findUnique({ where: { tier: payment.purposeId } });
    const durationDays = plan?.durationDays ?? 365;
    const profile = await tx.farmerProfile.findUnique({
      where: { userId: payment.userId },
      select: { membershipExpiresAt: true },
    });
    // Extend from existing expiry when still active, else from now.
    const base = profile?.membershipExpiresAt && profile.membershipExpiresAt > new Date() ? profile.membershipExpiresAt : new Date();
    const expiresAt = new Date(base.getTime() + durationDays * 86_400_000);
    await tx.farmerProfile.upsert({
      where: { userId: payment.userId },
      update: { membershipTier: payment.purposeId, membershipExpiresAt: expiresAt },
      create: { userId: payment.userId, membershipTier: payment.purposeId, membershipExpiresAt: expiresAt },
    });
  }
}

/**
 * Payment intent creation. With SSLCommerz configured the provider session is
 * created for real and the caller receives the hosted-checkout URL; with the
 * sandbox provider (development, or a production pilot that opted in via
 * ALLOW_SANDBOX_PAYMENTS_IN_PRODUCTION) the response says so explicitly.
 *
 * A production deployment that has no gateway refuses to hand back a payable
 * intent: simulate-and-succeed would mark orders PAID without collecting money.
 */
paymentsRouter.post(
  "/intent",
  financialLimiter,
  // Same header contract as checkout (ARC-10): a malformed key is a 400 and a
  // present key maps into the body, never silently ignored — an intent made
  // with a key the server dropped would turn a retry into a duplicate fee.
  acceptIdempotencyKeyHeader,
  validate({
    body: z.object({
      // PROCUREMENT is deliberately absent: payouts flow through the
      // procurement /payouts route; advertising it here just to refuse it
      // made the validation contract lie (AUD-V3 L-7).
      purposeType: z.enum(["ORDER", "BOOKING", "MEMBERSHIP"]),
      purposeId: z.string().min(5),
    }),
  }),
  async (req, res, next) => {
    try {
      // The body is validated by zod above; the cast narrows it to the same
      // union the schema enforces (voidPendingIntents is typed against it).
      const { purposeType, purposeId } = req.body as { purposeType: "ORDER" | "BOOKING" | "MEMBERSHIP"; purposeId: string };
      const userId = getAuth(req).userId;
      const clientKey = idempotencyKeyOf(req);

      // Keyed replay fast path: this key already produced a payment (retry
      // after a lost response, duplicate submit) — return the ORIGINAL intent
      // with 200 before any supersede/creation side effect, mirroring
      // checkout's keyed order replay. Replay answers even when the deployment
      // would refuse a NEW intent: nothing is fabricated by returning a row
      // that already exists.
      if (clientKey) {
        const replay = await findPaymentByClientKey(prisma, userId, clientKey);
        if (replay) {
          ok(res, paymentIntentEnvelope(replay, metaRedirectUrl(replay.metaStr)), 200);
          return;
        }
      }

      if (isProd && env.PAYMENT_PROVIDER === "sandbox" && env.ALLOW_SANDBOX_PAYMENTS_IN_PRODUCTION !== "1") {
        throw paymentGatewayUnconfigured();
      }

      let amountPaisa: number;
      if (purposeType === "ORDER") {
        const order = await prisma.order.findFirst({ where: { id: purposeId, userId, status: { in: ["CONFIRMED", "PENDING"] }, paymentStatus: "UNPAID" } });
        if (!order) throw notFound("Payable order");
        amountPaisa = order.totalPaisa;
      } else if (purposeType === "BOOKING") {
        const b = await prisma.booking.findFirst({ where: { id: purposeId, userId, paymentStatus: "UNPAID", status: { in: ["REQUESTED", "ASSIGNED"] } } });
        if (!b) throw notFound("Payable booking");
        amountPaisa = b.estimatedPricePaisa;
      } else {
        const plan = await prisma.membershipPlan.findUnique({ where: { tier: purposeId } });
        if (!plan || !plan.isActive) throw notFound("Membership plan");
        amountPaisa = plan.pricePaisa;
      }

      // One reference number is generated up front and used for BOTH the
      // gateway session (tran_id) and our Payment row, so the webhook can match
      // the two without a second lookup key.
      const paymentRefNo = refNo("PAY");

      // Ask the configured gateway for a session BEFORE persisting the payment,
      // so a gateway outage leaves no orphaned PENDING row behind.
      const provider = getPaymentProvider();
      const customer = await prisma.user.findUnique({ where: { id: userId }, select: { phone: true, fullName: true } });
      const customerPhone = customer?.phone ?? "";
      let gatewayRedirectUrl: string | undefined;
      let gatewayRef: string;
      let gatewayMeta: Record<string, unknown> = { mode: env.PAYMENT_PROVIDER };

      if (provider.mode === "live") {
        const returnBaseUrl = apiPublicBaseUrl(req);
        let intent: Awaited<ReturnType<typeof provider.createPayment>>;
        try {
          intent = await provider.createPayment({
            amountPaisa,
            refNo: paymentRefNo,
            customerPhone,
            // SSLCommerz v4 expects cus_name; the buyer's own name is what the
            // hosted page shows them back (F-05 payload).
            customerName: customer?.fullName ?? undefined,
            returnBaseUrl,
          });
        } catch (e) {
          throw paymentGatewayUnavailable({ reason: (e as Error).message });
        }
        if (!intent.redirectUrl) throw paymentGatewayUnavailable({ reason: "gateway returned no checkout URL" });
        gatewayRef = intent.providerRef;
        gatewayRedirectUrl = intent.redirectUrl;
        // The checkout URL is stored alongside the gateway metadata so a
        // keyed replay can hand the client back the SAME session.
        gatewayMeta = { ...gatewayMeta, ...(intent.meta ?? {}), redirectUrl: intent.redirectUrl };
      } else {
        gatewayRef = `SBX-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      }

      let payment: Payment;
      let replayed = false;
      try {
        const claim = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
          // Re-check inside the transaction: two same-key requests that both
          // passed the fast path must still produce exactly ONE payment — the
          // loser replays the winner's row instead of superseding it. (In a
          // live-gateway race the loser's just-created gateway session is
          // orphaned; it holds no payment row, so a webhook for it can never
          // settle anything.)
          if (clientKey) {
            const existing = await findPaymentByClientKey(tx, userId, clientKey);
            if (existing) return { payment: existing, replayed: true };
          }

          // Cancel any stale PENDING intents for the same purpose so exactly one
          // live intent exists at a time (prevents double-confirm double-spend).
          // Scoped to THIS user: purposeId is a shared business key (e.g. the
          // membership tier), so an unscoped supersede would cancel other users'
          // in-flight checkouts. The void merges rather than replaces metaStr so
          // a superseded keyed intent still answers a keyed retry (F-23).
          await voidPendingIntents(tx, { purposeType, purposeId, userId, reason: "superseded_by_new_intent" });

          const created = await tx.payment.create({
            data: {
              refNo: paymentRefNo,
              userId,
              purposeType,
              purposeId,
              amountPaisa,
              method: "MOBILE_WALLET",
              providerRef: gatewayRef,
              // The key lands in BOTH places on purpose: `intentKey` is the
              // indexed, enforced column (F-03), while metaStr keeps the shape
              // older clients and support tooling already read. The replay
              // lookup prefers the column.
              ...(clientKey ? { intentKey: clientKey } : {}),
              metaStr: JSON.stringify(clientKey ? { ...gatewayMeta, idempotencyKey: clientKey } : gatewayMeta),
              // Correlation for support/audit joins (X-Request-Id of this request).
              requestId: req.requestId,
            },
          });
          return { payment: created, replayed: false };
        });
        payment = claim.payment;
        replayed = claim.replayed;
      } catch (e) {
        // Lost-race replay on the new (userId, intentKey) unique index (F-03):
        // under PostgreSQL READ COMMITTED two same-key requests can both pass
        // the lookups above without seeing each other's uncommitted row, so the
        // database backstop makes the loser's INSERT fail with P2002. The
        // violation itself proves the winner committed (its index entry is what
        // blocked this INSERT), so the replay lookup finds it and answers the
        // SAME intent — no second payable intent, no second gateway charge. A
        // P2002 from any other index finds nothing here and rethrows.
        if (clientKey) {
          const replay = await findPaymentByClientKey(prisma, userId, clientKey).catch(() => null);
          if (replay) {
            ok(res, paymentIntentEnvelope(replay, metaRedirectUrl(replay.metaStr)), 200);
            return;
          }
        }
        throw e;
      }
      if (!replayed) paymentIntentsTotal.inc({ purpose_type: purposeType, status: "created" });
      // Intent creation is a security-adjacent money event: without a trail row,
      // a stale-intent supersede (right above) is invisible to the audit log.
      // Replays are answered, not re-logged — one intent, one trail row.
      if (!replayed) {
        await audit({
          actorId: userId,
          action: "PAYMENT_INTENT_CREATED",
          entityType: "Payment",
          entityId: payment.id,
          meta: { purposeType, purposeId, amountPaisa, providerMode: env.PAYMENT_PROVIDER },
        });
      }

      ok(res, paymentIntentEnvelope(payment, metaRedirectUrl(payment.metaStr) ?? gatewayRedirectUrl), replayed ? 200 : 201);
    } catch (e) {
      next(e);
    }
  }
);

/**
 * Claims a PENDING payment and applies its side effects exactly once. Both the
 * sandbox confirm path and the live gateway reconciliation path funnel through
 * here so the idempotency guarantee lives in one place.
 * Returns false when the payment was not claimable (already final, superseded).
 */
export async function claimAndApplyPayment(
  payment: { id: string; userId: string; refNo: string; purposeType: string; purposeId: string },
  meta: Record<string, unknown>
): Promise<boolean> {
  let claimed = false;
  await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    // The claim itself (claimPendingPayment) merges the row's current meta, so
    // a client idempotency key survives settlement — a client retrying intent
    // creation after a lost response still has to find THIS payment once it is
    // no longer PENDING (F-02; the webhook calls the same helper).
    claimed = await claimPendingPayment(tx, payment.id, meta);
    if (!claimed) return;
    await applyPaymentSideEffects(tx, payment);
  }, { timeout: 15000, maxWait: 8000 });

  if (claimed) {
    await audit({ actorId: payment.userId, action: "PAYMENT_SUCCEEDED", entityType: "Payment", entityId: payment.id, meta });
    await notify({
      userId: payment.userId,
      type: "PAYMENT",
      category: "CRITICAL",
      titleBn: `পেমেন্ট সফল (${payment.refNo})`,
      titleEn: `Payment successful (${payment.refNo})`,
      bodyBn: meta.sandbox ? "স্যান্ডবক্স লেনদেন।" : "পেমেন্ট নিশ্চিত হয়েছে।",
      bodyEn: meta.sandbox ? "Sandbox transaction." : "Payment confirmed.",
      refType: "PAYMENT",
      refId: payment.id,
    });
    paymentIntentsTotal.inc({ purpose_type: payment.purposeType, status: "confirmed" });
  }
  return claimed;
}

/**
 * Reconciliation rule shared by every live-gateway confirmation path
 * (`GET /:id/status`, gateway return): the webhook's own standard — a verdict
 * from the gateway proves the SESSION succeeded, not that it belongs to THIS
 * charge — applied to the amount before any PENDING→SUCCEEDED claim. A
 * mismatched, missing, or non-finite amount leaves the payment PENDING (the
 * signed webhook remains the final authority) and is audited so a partial
 * payment can be reconciled by an operator instead of silently dropping.
 */
export async function reconcileLiveVerdict(
  payment: { id: string; userId: string; refNo: string; purposeType: string; purposeId: string; amountPaisa: number },
  verdict: { status: "SUCCEEDED" | "FAILED" | "PENDING"; amountPaisa?: number }
): Promise<{ reconciled: boolean; reason?: "amount_mismatch" }> {
  if (verdict.status === "FAILED") {
    const failed = await prisma.payment.updateMany({ where: { id: payment.id, status: "PENDING" }, data: { status: "FAILED" } });
    // The PaymentFailures alert watches this series; before this line no code
    // path emitted it, so a critical alert could never fire. Only a GENUINE
    // gateway verdict counts — superseded intents are cancellations, not
    // failures, and must not page anyone.
    if (failed.count === 1) {
      paymentIntentsTotal.inc({ purpose_type: payment.purposeType, status: "failed" });
    }
    return { reconciled: false };
  }
  if (verdict.status !== "SUCCEEDED") return { reconciled: false };

  if (verdict.amountPaisa !== payment.amountPaisa) {
    logger.warn(
      { paymentId: payment.id, refNo: payment.refNo, expectedPaisa: payment.amountPaisa, verdictPaisa: verdict.amountPaisa ?? null },
      "live-gateway reconciliation amount mismatch — payment left PENDING"
    );
    await audit({
      actorId: payment.userId,
      action: "PAYMENT_RECONCILE_AMOUNT_MISMATCH",
      entityType: "Payment",
      entityId: payment.id,
      meta: { expectedPaisa: payment.amountPaisa, verdictPaisa: verdict.amountPaisa ?? null },
    });
    return { reconciled: false, reason: "amount_mismatch" };
  }

  const claimed = await claimAndApplyPayment(payment, {
    mode: env.PAYMENT_PROVIDER,
    verified: true,
    amountPaisa: verdict.amountPaisa,
  });
  return claimed ? { reconciled: true } : { reconciled: false };
}

/**
 * Sandbox confirm: simulates the gateway return path. Only available when the
 * sandbox provider is actually in use, and — in production — only for a
 * deployment that explicitly opted in (ALLOW_SANDBOX_PAYMENTS_IN_PRODUCTION).
 * Live gateways move money exclusively through the verified webhook.
 * Idempotent under concurrency: only the first PENDING->SUCCEEDED claim wins.
 */
paymentsRouter.post("/:id/confirm", validate({ params: idParams }), async (req, res, next) => {
  try {
    if (env.PAYMENT_PROVIDER !== "sandbox") {
      throw forbidden("Direct confirmation is disabled; complete payment through the gateway");
    }
    if (isProd && env.ALLOW_SANDBOX_PAYMENTS_IN_PRODUCTION !== "1") {
      throw paymentGatewayUnconfigured();
    }
    const payment = await prisma.payment.findFirst({ where: { id: req.params.id, userId: getAuth(req).userId } });
    if (!payment) throw notFound("Payment");
    if (payment.status !== "PENDING") throw conflict(`Payment already ${payment.status}`);

    const claimed = await claimAndApplyPayment(payment, { mode: "sandbox", sandbox: true });
    if (!claimed) throw conflict(`Payment already ${payment.status}`);
    const updated = await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } });
    ok(res, updated);
  } catch (e) {
    next(e);
  }
});

/**
 * Reconciles a payment with the gateway. Used by the client after returning
 * from hosted checkout, so a confirmation does not depend solely on the
 * webhook reaching us. Verification is idempotent and only a SUCCEEDED result
 * from the provider can move a payment forward.
 */
paymentsRouter.get("/:id/status", validate({ params: idParams }), async (req, res, next) => {
  try {
    const payment = await prisma.payment.findFirst({ where: { id: req.params.id, userId: getAuth(req).userId } });
    if (!payment) throw notFound("Payment");
    if (payment.status !== "PENDING") {
      ok(res, { status: payment.status, reconciled: false });
      return;
    }

    const provider = getPaymentProvider();
    if (provider.mode !== "live") {
      ok(res, { status: payment.status, reconciled: false, providerMode: env.PAYMENT_PROVIDER });
      return;
    }

    let verdict: Awaited<ReturnType<typeof provider.verifyPayment>>;
    try {
      verdict = await provider.verifyPayment(payment.providerRef ?? payment.refNo, paymentMetaOf(payment.metaStr));
    } catch (e) {
      throw paymentGatewayUnavailable({ reason: (e as Error).message });
    }

    // SUCCEEDED verdicts still face the amount cross-check the signed webhook
    // enforces (reconcileLiveVerdict) before any PENDING→SUCCEEDED claim.
    const { reconciled, reason } = await reconcileLiveVerdict(payment, verdict);
    const final = await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } });
    ok(res, { status: final.status, reconciled, reason, providerMode: env.PAYMENT_PROVIDER, providerVerdict: verdict.status });
  } catch (e) {
    next(e);
  }
});

paymentsRouter.get("/", async (req, res, next) => {
  try {
    // F-08: the inline `["ADMIN","SUPER_ADMIN"]` list is replaced by the
    // declared `payments:read:any` capability (held by the ADMIN tier only, so
    // the granted set is identical). The permission decides the SCOPE here
    // rather than gating the route: this one route serves both the buyer's own
    // list and the admin/finance all-rows view, so a route-level gate would
    // 403 a farmer's own Wallet list. tests/permission-migration-equivalence
    // asserts the 13-role access matrix is unchanged by this swap.
    const isPrivileged = hasPermission(getAuth(req).role, "payments:read:any");
    // X-Total-Count: admin/finance see ALL payments while a user
    // sees their own; either way the body is a capped slice (100) and the
    // header carries the scope's true total so truncation is visible.
    const where = isPrivileged ? {} : { userId: getAuth(req).userId };
    const [payments, total] = await Promise.all([
      prisma.payment.findMany({
        where,
        include: { user: { select: { fullName: true } } },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
      prisma.payment.count({ where }),
    ]);
    res.setHeader("X-Total-Count", String(total));
    ok(res, payments);
  } catch (e) {
    next(e);
  }
});

// ---------------- Refunds (platform-initiated, orders only in v1) ----------------

/**
 * The booking side of a BOOKING refund (PAY-08), inside the payment claim's
 * transaction. A refunded booking that has not been delivered cannot proceed,
 * so it is cancelled with the refund reason; a completed one keeps its history
 * and only its payment side changes. A booking that was cancelled before the
 * money settled (the PAYMENT_NOT_PAYABLE case) is UNPAID and left as it is —
 * the payment row alone records the refund.
 */
async function refundBooking(tx: Prisma.TransactionClient, bookingId: string, reason: string): Promise<void> {
  await tx.booking.updateMany({
    where: { id: bookingId, paymentStatus: "PAID", status: { in: ["REQUESTED", "ASSIGNED", "IN_PROGRESS"] } },
    data: { status: "CANCELLED", paymentStatus: "REFUNDED", cancelReason: reason },
  });
  await tx.booking.updateMany({ where: { id: bookingId, paymentStatus: "PAID" }, data: { paymentStatus: "REFUNDED" } });
}

/**
 * `gatewayRef` is the reference the LIVE gateway returned when the operator
 * issued the refund in its dashboard. This endpoint never calls the gateway —
 * with a live provider it records the already-issued refund bookkeeping-style,
 * and refuses without the operator-supplied reference so a made-up refundRef
 * can never masquerade as a real gateway refund.
 */
const refundSchema = z.object({
  reason: z.string().trim().min(3).max(500),
  gatewayRef: z.string().min(4).max(64).optional(),
});

paymentsRouter.post(
  "/:id/refund",
  requirePermission("payments:refund"),
  validate({ params: idParams, body: refundSchema }),
  async (req, res, next) => {
    try {
      // Same provider resolution as /intent (getPaymentProvider). Sandbox: this
      // endpoint moves simulated money (a wallet-ledger entry). Live: the real
      // refund must already have been issued in the gateway dashboard and the
      // operator supplies the gateway's refund reference — otherwise we would
      // report REFUNDED while the buyer's money is still with the gateway.
      const provider = getPaymentProvider();
      const liveGateway = provider.mode !== "sandbox";
      const { reason, gatewayRef } = req.body as z.infer<typeof refundSchema>;
      if (liveGateway && !gatewayRef) {
        throw unprocessable(
          "Live-gateway refunds are issued in the gateway dashboard first; then record the completed refund here with the gateway's refund reference (gatewayRef)"
        );
      }
      if (!liveGateway && isProd && env.ALLOW_SANDBOX_PAYMENTS_IN_PRODUCTION !== "1") {
        throw paymentGatewayUnconfigured();
      }

      const payment = await prisma.payment.findUnique({ where: { id: req.params.id } });
      if (!payment) throw notFound("Payment");
      // Separation of duties (F-75): the permission gate above decides WHO may
      // refund; this decides WHOSE. One actor must not be both the holder of
      // the payment and the one who records its refund. SUPER_ADMIN remains the
      // documented break-glass exception inside assertNotSelfDealing.
      // (assertNotSelfDealing is synchronous; it throws `forbidden`.)
      assertNotSelfDealing(getAuth(req).userId, payment.userId, getAuth(req).role, "This refund");
      if (payment.purposeType === "MEMBERSHIP") {
        throw unprocessable("Membership purchases are non-refundable while active (see Terms)");
      }
      if (payment.purposeType !== "ORDER" && payment.purposeType !== "BOOKING") {
        throw unprocessable(`Refunds for ${payment.purposeType} are not supported yet`);
      }

      // Narrowed here, outside the transaction closure: TypeScript does not
      // carry the `!gatewayRef` guard above into the callback.
      const liveRefundRef: string | undefined = liveGateway ? gatewayRef : undefined;

      await prisma.$transaction(async (tx) => {
        // Atomic claim: only one refund can transition SUCCEEDED -> REFUNDED.
        // Live mode stores the operator-supplied gateway reference verbatim;
        // sandbox generates its own RFND- ref (unchanged).
        const claimed = await tx.payment.updateMany({
          where: { id: payment.id, status: "SUCCEEDED" },
          data: { status: "REFUNDED", refundedAt: new Date(), refundRef: liveRefundRef ?? refNo("RFND") },
        });
        if (claimed.count !== 1) throw conflict(`Payment already ${payment.status}`);

        if (payment.purposeType === "ORDER") {
          await tx.order.updateMany({
            where: { id: payment.purposeId, paymentStatus: "PAID" },
            data: { status: "REFUNDED", paymentStatus: "REFUNDED" },
          });
        } else {
          await refundBooking(tx, payment.purposeId, reason);
        }

        // Compensating ledger entry. Balance may go negative on deliberate
        // refunds exceeding wallet balance — documented ops behaviour.
        const wallet = await tx.wallet.upsert({
          where: { userId: payment.userId },
          update: { balancePaisa: { decrement: payment.amountPaisa } },
          create: { userId: payment.userId, balancePaisa: -payment.amountPaisa },
        });
        await tx.walletTransaction.create({
          data: {
            userId: payment.userId,
            direction: "DEBIT",
            amountPaisa: payment.amountPaisa,
            reason: `Refund ${payment.refNo}`,
            balanceAfterPaisa: wallet.balancePaisa,
            refType: "PAYMENT",
            refId: payment.id,
          },
        });
      }, { timeout: 15000, maxWait: 8000 });

      const updated = await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } });
      await audit({
        actorId: getAuth(req).userId,
        action: "PAYMENT_REFUNDED",
        entityType: "Payment",
        entityId: payment.id,
        meta: {
          reason,
          walletImpact: "PLATFORM_BOOKKEEPING_DEBIT",
          ...(liveGateway ? { gatewayRef, gatewayRefund: true } : {}),
        },
      });
      await notify({
        userId: payment.userId,
        type: "PAYMENT",
        category: "CRITICAL",
        // Honest copy, mode-specific: sandbox is a wallet adjustment (not
        // gateway money); live is a record of a refund the operator already
        // issued in the gateway dashboard (the wallet entry documents it). Both
        // say plainly that the ledger entry is platform bookkeeping, not a
        // wallet movement the buyer made (F-25).
        ...(liveGateway
          ? {
              titleBn: "রিফান্ড রেকর্ড হয়েছে (গেটওয়ে)",
              titleEn: "Refund recorded (gateway)",
              bodyBn: `গেটওয়ে রেফারেন্স ${gatewayRef} দিয়ে রিফান্ড রেকর্ড করা হয়েছে; প্ল্যাটফর্ম ওয়ালেটের ডেবিট এন্ট্রি এটির নথি (প্ল্যাটফর্ম হিসাবরক্ষণ, ওয়ালেট থেকে অর্থ উত্তোলন নয়)।`,
              bodyEn: `Refund recorded with gateway reference ${gatewayRef}; the platform-wallet debit entry documents it (platform bookkeeping, not a wallet movement).`,
            }
          : {
              titleBn: "রিফান্ড রেকর্ড (স্যান্ডবক্স)",
              titleEn: "Refund recorded (sandbox)",
              bodyBn: "স্যান্ডবক্স রিফান্ড — প্ল্যাটফর্ম ওয়ালেট থেকে সমপরিমাণ অর্থ ডেবিট এন্ট্রি হয়েছে; প্রকৃত গেটওয়ে অর্থ ফেরত নয় (প্ল্যাটফর্ম হিসাবরক্ষণ, ওয়ালেট থেকে অর্থ উত্তোলন নয়)।",
              bodyEn: "Sandbox refund — the amount was recorded as a platform-wallet debit entry; no real gateway money was returned (platform bookkeeping, not a wallet movement).",
            }),
        refType: "PAYMENT",
        refId: payment.id,
      });
      // F-25 (policy, behaviour deliberately unchanged — BR-35 and tested): the
      // compensating wallet debit is platform bookkeeping, not a wallet movement
      // the buyer made. The response labels it so a farmer (or a client reading
      // the payload) cannot mistake it for a withdrawal of their funds.
      ok(res, { ...updated, walletImpact: "PLATFORM_BOOKKEEPING_DEBIT" });
    } catch (e) {
      next(e);
    }
  }
);

// Procurement payout to farmer wallet
const payoutSchema = z.object({ poId: z.string().min(5) });

paymentsRouter.post(
  "/payouts",
  requirePermission("procurement:pay"),
  validate({ body: payoutSchema }),
  async (req, res, next) => {
    try {
      const po = await prisma.procurementOrder.findUnique({ where: { id: (req.body as { poId: string }).poId }, include: { user: { select: { phoneVerified: true } } } });
      if (!po) throw notFound("Procurement order");
      // Money leaving the platform: confined to the actor's region, and never
      // the actor's own offer (one role holds both review and pay).
      await assertMayActOnProcurementOffer({ userId: getAuth(req).userId, role: getAuth(req).role }, po.userId);
      if (!po.user.phoneVerified && isProd) throw phoneNotVerified();
      if (po.status !== "COLLECTED") throw unprocessable(`Cannot pay out PO in status ${po.status}`);
      if (po.netPayablePaisa <= 0) throw unprocessable("Nothing payable");

      const result = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
        // Atomic claim: only the first COLLECTED -> PAID transition wins; concurrent
        // payouts lose the race and abort (prevents double-crediting under PostgreSQL).
        const claimed = await tx.procurementOrder.updateMany({
          where: { id: po.id, status: "COLLECTED" },
          data: { status: "PAID" },
        });
        if (claimed.count !== 1) throw conflict("Procurement order already paid");

        const payment = await tx.payment.create({
          data: {
            refNo: refNo("POUT"),
            userId: po.userId,
            purposeType: "PROCUREMENT",
            purposeId: po.id,
            amountPaisa: po.netPayablePaisa,
            method: "WALLET_CREDIT",
            status: "SUCCEEDED",
            requestId: req.requestId,
          },
        });

        // Atomic increment; ledger row records the resulting balance for auditability.
        const updatedWallet = await tx.wallet.upsert({
          where: { userId: po.userId },
          update: { balancePaisa: { increment: po.netPayablePaisa } },
          create: { userId: po.userId, balancePaisa: po.netPayablePaisa },
        });
        await tx.walletTransaction.create({
          data: {
            userId: po.userId,
            direction: "CREDIT",
            amountPaisa: po.netPayablePaisa,
            reason: `Procurement ${po.poNo}`,
            balanceAfterPaisa: updatedWallet.balancePaisa,
            refType: "PROCUREMENT_ORDER",
            refId: po.id,
          },
        });

        return { payment, newBalance: updatedWallet.balancePaisa };
      }, { timeout: 15000, maxWait: 8000 });

      await notify({
        userId: po.userId,
        type: "PAYMENT",
        category: "CRITICAL",
        titleBn: `ফসলের মূল্য পরিশোধ (${po.poNo})`,
        titleEn: `Crop payment credited (${po.poNo})`,
        bodyEn: `৳${(po.netPayablePaisa / 100).toFixed(2)} credited to your AgroBridge wallet.`,
        refType: "PAYMENT",
        refId: result.payment.id,
      });

      ok(res, { payment: result.payment, walletBalancePaisa: result.newBalance }, 201);
    } catch (e) {
      next(e);
    }
  }
);

// ---------------- Wallet ----------------
walletRouter.use(requireAuth);

walletRouter.get("/", async (req, res, next) => {
  try {
    // X-Total-Count: the ledger body is a capped slice (50); the
    // header is the same user scope's true count so the UI can say "showing
    // 50 of N" without a second query shape.
    //
    // A read must not write (AUD-V3): the old upsert created a wallet row on
    // every first GET. Registration creates the wallet; a missing row here
    // means zero ever moved, so the balance is derived instead of inserted.
    const txWhere = { userId: getAuth(req).userId };
    const [wallet, transactions, txTotal] = await Promise.all([
      prisma.wallet.findUnique({ where: { userId: getAuth(req).userId } }),
      prisma.walletTransaction.findMany({ where: txWhere, orderBy: { createdAt: "desc" }, take: 50 }),
      prisma.walletTransaction.count({ where: txWhere }),
    ]);
    res.setHeader("X-Total-Count", String(txTotal));
    ok(res, { balancePaisa: wallet?.balancePaisa ?? 0, transactions });
  } catch (e) {
    next(e);
  }
});

/**
 * Re-exported for existing importers (timezone-boundaries tests): the
 * implementation moved to shared/utils so the AI budget window can use the
 * same Dhaka business calendar without importing a payments route module.
 */
import { dhakaMonthStart } from "../../shared/utils/dhakaMonth.js";
export { dhakaMonthStart };

/** Financial month-in/out + pending holds + membership snapshot. */
walletRouter.get("/summary", async (req, res, next) => {
  try {
    const startOfMonth = dhakaMonthStart();

    const [credits, debits, held, membership] = await Promise.all([
      prisma.walletTransaction.aggregate({
        where: { userId: getAuth(req).userId, direction: "CREDIT", createdAt: { gte: startOfMonth } },
        _sum: { amountPaisa: true },
      }),
      prisma.walletTransaction.aggregate({
        where: { userId: getAuth(req).userId, direction: "DEBIT", createdAt: { gte: startOfMonth } },
        _sum: { amountPaisa: true },
      }),
      // heldPaisa is maintained transactionally under the wallet row lock at
      // request/approve/reject time; it is the source of truth for in-flight
      // withdrawal holds (a cross-check against the Withdrawal table lives in
      // scripts/reconcile-wallet.mjs).
      prisma.wallet.findUnique({ where: { userId: getAuth(req).userId }, select: { heldPaisa: true } }),
      getActiveMembership(getAuth(req).userId),
    ]);

    ok(res, {
      monthCreditsPaisa: credits._sum.amountPaisa ?? 0,
      monthDebitsPaisa: debits._sum.amountPaisa ?? 0,
      pendingWithdrawalsPaisa: held?.heldPaisa ?? 0,
      membership,
    });
  } catch (e) {
    next(e);
  }
});

// ---------------- Withdrawals ----------------

const MIN_WITHDRAWAL_PAISA = 10_000; // ৳100

const withdrawalSchema = z.object({
  amountPaisa: z.number().int().min(MIN_WITHDRAWAL_PAISA).max(MAX_SINGLE_AMOUNT_PAISA, MAX_SINGLE_AMOUNT_MESSAGE),
  channel: z.enum(["BKASH", "NAGAD", "BANK"]).default("BKASH"),
  // Same key contract as checkout (ARC-10): the `Idempotency-Key` header is
  // mapped onto this field by acceptIdempotencyKeyHeader, and the body field
  // stays supported for clients that cannot set headers (the shipped web
  // `api()` helper sends it in the body). Bounded 8..100 so a hostile client
  // cannot stuff unbounded keys into the unique index.
  clientRequestId: z.string().min(8).max(100).optional(),
  // SEC-04 step-up: a fresh SMS factor is consumed per withdrawal request
  // (enforced only while SMS delivers — see stepUpEnforced). Keyed replays
  // skip this gate — the replay returns the stored result, and re-charging an
  // OTP on a replay would break the one-key-one-withdrawal contract the
  // idempotency middleware exists to keep.
  otp: z.string().regex(/^\d{6}$/).optional(),
});

/** Replay lookup used both up-front and after a lost race: one key = one withdrawal. */
async function findWithdrawalByClientKey(userId: string, clientRequestId: string) {
  return prisma.withdrawal.findFirst({ where: { userId, clientRequestId } });
}

/**
 * Reserves the hold and creates the Withdrawal row atomically.
 *
 * Serialize all hold maintenance behind the wallet row's write lock: the no-op
 * increment UPDATE locks the row (PG) / defers the next writer (SQLite) until
 * this transaction commits. Re-reading AFTER the lock is what closes the
 * previous race where two parallel requests both passed the aggregate
 * availability check with the same pre-lock snapshot.
 */
async function createWithdrawalWithHold(params: {
  userId: string;
  phone: string;
  amountPaisa: number;
  channel: string;
  clientRequestId?: string;
}) {
  const { userId, phone, amountPaisa, channel, clientRequestId } = params;
  return prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    await tx.wallet.upsert({
      where: { userId },
      update: { heldPaisa: { increment: 0 } },
      create: { userId },
    });
    const wallet = await tx.wallet.findUniqueOrThrow({ where: { userId } });
    const available = wallet.balancePaisa - wallet.heldPaisa;
    if (amountPaisa > available) {
      throw unprocessable("Insufficient available balance (pending withdrawals are held)");
    }
    await tx.wallet.update({
      where: { userId },
      data: { heldPaisa: { increment: amountPaisa } },
    });
    return tx.withdrawal.create({
      data: {
        refNo: refNo("WDL"),
        userId,
        amountPaisa,
        channel,
        destination: maskDestination(phone),
        ...(clientRequestId ? { clientRequestId } : {}),
      },
    });
  }, { timeout: 15000, maxWait: 8000 });
}

/**
 * Withdrawal request. Idempotent when a key is supplied (F-01): the first
 * request that creates a withdrawal with a key owns it, and a retry —
 * sequential, after a network failure, or racing in parallel — replays THAT
 * row with 200 and reserves no second hold. The `@@unique([userId,
 * clientRequestId])` index is the database backstop; the balance/hold check
 * below is unchanged for keyless requests and is what bounds a duplicate at
 * the available balance, but with a key it is no longer the only guard.
 */
walletRouter.post(
  "/withdrawals",
  financialLimiter,
  // A malformed key is a 400, not silently ignored — the client sent it
  // expecting replay protection.
  acceptIdempotencyKeyHeader,
  validate({ body: withdrawalSchema }),
  async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: getAuth(req).userId } });
    if (!user) throw notFound("User");
    if (!user.phoneVerified && isProd) throw phoneNotVerified();

    const { amountPaisa, channel, clientRequestId: bodyKey } = req.body as {
      amountPaisa: number;
      channel: string;
      clientRequestId?: string;
    };
    // The header wins when both are present; either way the value lands in the
    // same column, so replays from header- and body-carrying clients resolve
    // through the same lookup (mirrors checkout).
    const clientRequestId = idempotencyKeyOf(req) ?? bodyKey;

    // Fast path: this key already produced a withdrawal — replay it before any
    // hold is reserved.
    if (clientRequestId) {
      const replay = await findWithdrawalByClientKey(getAuth(req).userId, clientRequestId);
      if (replay) {
        ok(res, replay);
        return;
      }
    }

    // SEC-04 step-up: moving money OUT of a wallet demands a fresh SMS factor.
    // Consumed AFTER the keyed replay (a replay must not need a second code)
    // and BEFORE the hold (fail cheap, spend nothing). Waived while SMS is a
    // placeholder — enforcing a code the user can never receive would strand
    // pilot users; the waiver is disclosed in the startup manifest and re-arms
    // automatically when SMS delivers.
    if (stepUpEnforced) {
      const stepUpOtp = (req.body as { otp?: string }).otp;
      if (!stepUpOtp) throw otpExpired("Request a verification code first — it arrives by SMS");
      assertStepUpOk(await consumeOtpChallenge(getAuth(req).userId, "STEP_UP", stepUpOtp));
    }

    try {
      const withdrawal = await createWithdrawalWithHold({
        userId: getAuth(req).userId,
        phone: user.phone,
        amountPaisa,
        channel,
        ...(clientRequestId ? { clientRequestId } : {}),
      });

      await audit({ actorId: getAuth(req).userId, action: "WITHDRAWAL_REQUESTED", entityType: "Withdrawal", entityId: withdrawal.id, meta: { amountPaisa } });
      ok(res, withdrawal, 201);
    } catch (e) {
      // Lost-race replay: P2002 on (userId, clientRequestId) — or an
      // availability refusal that a racing same-key attempt already won —
      // means the winner's row exists. Replay it with 200; the loser's hold
      // was rolled back with its aborted transaction, so no funds stay held
      // for a withdrawal that was never created. Without a key this branch is
      // skipped and the original error stands.
      if (clientRequestId) {
        const replay = await findWithdrawalByClientKey(getAuth(req).userId, clientRequestId).catch(() => null);
        if (replay) {
          ok(res, replay);
          return;
        }
      }
      throw e;
    }
  } catch (e) {
    next(e);
  }
});

walletRouter.get("/withdrawals", async (req, res, next) => {
  try {
    const withdrawals = await prisma.withdrawal.findMany({
      where: { userId: getAuth(req).userId },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    ok(res, withdrawals);
  } catch (e) {
    next(e);
  }
});

// ---------------- Membership ----------------
membershipRouter.get("/plans", async (_req, res, next) => {
  try {
    const plans = await prisma.membershipPlan.findMany({ where: { isActive: true }, orderBy: { pricePaisa: "asc" } });
    ok(
      res,
      plans.map((p) => ({ ...p, benefits: JSON.parse(p.benefitsStr ?? "[]") as string[] }))
    );
  } catch (e) {
    next(e);
  }
});

/**
 * SSLCommerz IPN signature validation — the algorithm the gateway documents
 * (developer.sslcommerz.com/docs.html, IPN section, retrieved 2026-11-22,
 * ADR-0023): hash ONLY the parameters named in `verify_key` (comma-separated)
 * together with `store_passwd` as the lowercase MD5 of the store password,
 * key-sorted, joined as `key=value&…`, MD5'd. The retired in-house recipe
 * hashed every posted parameter, so real IPNs could never verify and the tests
 * only proved self-consistency (PAY-01/TST-01). A missing `verify_key` is the
 * documented `false`: "" can never pass the webhook's length check.
 */
export function sslcommerzSignature(params: Record<string, string>, storePassword: string): string {
  if (!params.verify_key) return "";
  const named = params.verify_key
    .split(",")
    .map((k) => k.trim())
    .filter(Boolean);
  const data = new Map<string, string>();
  for (const k of named) {
    if (typeof params[k] === "string") data.set(k, params[k]);
  }
  data.set("store_passwd", createHash("md5").update(storePassword, "utf8").digest("hex"));
  const hashString = [...data.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join("&");
  // PHP md5() yields lowercase; the webhook normalises both sides to upper
  // case for the constant-time compare, so hex case is equivalence here.
  return createHash("md5").update(hashString, "utf8").digest("hex").toUpperCase();
}
