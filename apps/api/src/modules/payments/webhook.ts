import { Router } from "express";
import { timingSafeEqual } from "node:crypto";
import type { Prisma } from "@prisma/client";
import rateLimit from "express-rate-limit";
import { prisma } from "../../infrastructure/database/prisma.js";
import { badRequest } from "../../shared/errors/index.js";
import { ok, fail } from "../../middleware/context.js";
import { audit } from "../../middleware/audit.js";
import { notify } from "../../providers/notification/service.js";
import { paymentIntentsTotal } from "../../infrastructure/metrics.js";
import { logger } from "../../shared/logging/logger.js";
import { env, primaryWebOrigin } from "../../config/env.js";
import { createRedisStore } from "../../infrastructure/rateLimitRedis.js";
import { rateLimitHandler } from "../../middleware/rateLimitResponse.js";
import type { OrderValidation } from "../../providers/payment/types.js";
import { sslcommerzSignature, applyPaymentSideEffects, reconcileLiveVerdict, reportNotPayable, recordCapturedAfterVoid } from "./settlement.js";
import { claimPendingPayment } from "./meta.js";
import { paymentMetaOf } from "../../lib/pendingIntents.js";
import { getPaymentProvider } from "../../providers/payment/index.js";

// the webhook is exempt from the global per-address limiter (real IPNs
// arrive from a handful of gateway addresses and must never 429), but it is
// not unbounded either — this generous per-address flood cap exists so a
// non-gateway flood cannot spin signature hashing and DB lookups for free.
// The signature check below remains the webhook's real gate.
const webhookStore = env.REDIS_URL ? createRedisStore(env.REDIS_URL, 15 * 60 * 1000, "payments-webhook") : undefined;
const webhookLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 600,
  standardHeaders: true,
  legacyHeaders: false,
  store: webhookStore,
  message: { ok: false, error: { code: "RATE_LIMITED", message: "Too many webhook posts. Please slow down." } },
  handler: rateLimitHandler,
});

/**
 * Validator-authoritative gate (see ADR-0023): null = the gateway's own
 * Order Validation API agrees, settlement may proceed; otherwise the reason
 * the payment must stay PENDING. Every non-agreeing outcome is retryable on
 * the gateway's side — the webhook answers processed:false over HTTP 200 so
 * the IPN retry schedule keeps running while reconciliation catches up.
 */
async function settleOnlyWhenValidatorAgrees(
  validateOrder: (valId: string) => Promise<OrderValidation>,
  valId: string,
  expectedTranId: string,
  payment: { id: string; amountPaisa: number }
): Promise<{ reason: string } | null> {
  if (!valId) return { reason: "missing_val_id" };
  const verdict = await validateOrder(valId).catch((): OrderValidation => ({ status: "UNKNOWN" }));
  if (verdict.status === "INVALID") return { reason: "validator_invalid" };
  if (verdict.status === "UNKNOWN") return { reason: "validator_unavailable" };
  if (verdict.tranId !== expectedTranId) return { reason: "validator_tran_mismatch" };
  if (verdict.amountPaisa !== payment.amountPaisa) return { reason: "validator_amount_mismatch" };
  if (verdict.currency.toUpperCase() !== "BDT") return { reason: "validator_currency_mismatch" };
  if (verdict.riskLevel === 1) return { reason: "gateway_risk_flag" };
  return null;
}

/**
 * SSLCommerz IPN/webhook endpoint — the ONLY path to success when a real
 * gateway is configured. Unauthenticated by design; every request must carry
 * a valid provider signature (verify_sign). Replay-safe: a webhook for an
 * already-succeeded payment responds idempotently without re-applying
 * side effects.
 */
export const paymentWebhookRouter = Router();

paymentWebhookRouter.post(
  "/webhook/sslcommerz",
  webhookLimiter,
  async (req: import("express").Request, res: import("express").Response, next: import("express").NextFunction) => {
  try {
    const params = (req.body ?? {}) as Record<string, string>;
    if (!params || typeof params !== "object") throw badRequest("Invalid webhook payload");

    const storePassword = env.SSLCOMMERZ_STORE_PASSWORD;
    if (!storePassword) throw badRequest("Payment gateway not configured");

    // Constant-time comparison (both sides are 32-char MD5 hex; a plain !==
    // would leak a timing oracle over the digest).
    const expected = sslcommerzSignature(params, storePassword);
    const provided = (params.verify_sign ?? "").toUpperCase();
    const expectedBuf = Buffer.from(expected, "utf8");
    const providedBuf = Buffer.from(provided, "utf8");
    if (expectedBuf.length !== providedBuf.length || !timingSafeEqual(expectedBuf, providedBuf)) {
      // Log minimal info; never echo payload internals on failure. Routed through
      // fail() so the callback carries the requestId and AB- reference every
      // other error envelope has — this path is where payment incidents land
      //.
      fail(res, 401, "INVALID_SIGNATURE", "Webhook signature verification failed");
      return;
    }

    const tranId = params.tran_id ?? "";
    const valId = params.val_id ?? "";
    const gwStatus = (params.status ?? "").toUpperCase();
    if (!["VALID", "VALIDATED"].includes(gwStatus)) {
      return ok(res, { received: true, processed: false, reason: `status_${gwStatus}` });
    }

    // tran_id convention: our Payment.refNo (set at gateway session creation).
    const payment = await prisma.payment.findFirst({ where: { refNo: tranId } });
    if (!payment) {
      fail(res, 404, "PAYMENT_NOT_FOUND", "Unknown transaction reference");
      return;
    }
    if (payment.status === "SUCCEEDED" || payment.status === "REFUNDED") {
      return ok(res, { received: true, processed: false, reason: "already_final" });
    }

    // Gateway amount verification: a valid signature proves the IPN came from
    // the gateway, not that it belongs to THIS charge. SSLCommerz sends
    // `amount` in BDT (decimals allowed) and `currency`. A mismatch (or a
    // missing/non-numeric amount, which no real IPN has) is refused and the
    // payment deliberately stays PENDING for reconciliation — never confirmed.
    const amountRaw = params.amount;
    const gatewayAmountPaisa = amountRaw != null && amountRaw !== "" ? Math.round(Number(amountRaw) * 100) : NaN;
    if (!Number.isFinite(gatewayAmountPaisa) || gatewayAmountPaisa !== payment.amountPaisa) {
      logger.warn(
        { tranId, paymentId: payment.id, expectedPaisa: payment.amountPaisa, gatewayAmount: amountRaw ?? null },
        "SSLCommerz webhook amount mismatch — payment left PENDING"
      );
      throw badRequest("Webhook amount does not match the payment");
    }
    if (params.currency && params.currency.toUpperCase() !== "BDT") {
      logger.warn({ tranId, paymentId: payment.id, currency: params.currency }, "SSLCommerz webhook currency mismatch — payment left PENDING");
      throw badRequest("Webhook currency is not BDT");
    }

    // Validator-authoritative settlement (PAY-01): the gateway's docs make the
    // Order Validation API mandatory for every transaction
    // (developer.sslcommerz.com/docs.html, retrieved 2026-11-22, ADR-0023).
    // Adapters that expose validateOrder (the SSLCommerz adapter) must be
    // answered VALID/VALIDATED with tran_id, amount, currency and no risk flag
    // before the claim below; every other outcome stays PENDING, is audited and
    // metered, and is answered with processed:false so the gateway retries the
    // IPN while reconciliation catches up. Adapters without it (sandbox) keep
    // the checks above as their contract.
    const provider = getPaymentProvider();
    if (typeof provider.validateOrder === "function") {
      const unvalidated = await settleOnlyWhenValidatorAgrees(provider.validateOrder.bind(provider), valId, tranId, payment);
      if (unvalidated) {
        paymentIntentsTotal.inc({ purpose_type: payment.purposeType, status: `webhook_${unvalidated.reason}` });
        await audit({
          action: "PAYMENT_VALIDATOR_REJECTED",
          entityType: "Payment",
          entityId: payment.id,
          meta: { reason: unvalidated.reason, tranId, valId },
        });
        return ok(res, { received: true, processed: false, reason: unvalidated.reason });
      }
    }

    // The PENDING->SUCCEEDED claim is the idempotency gate: exactly one
    // webhook invocation applies the side effects. A lost claim means another
    // webhook won the race, or the intent was superseded (new intent FAILED
    // this one) despite the gateway collecting money — that case must NOT be
    // answered with processed:true, it is a reconciliation case.
    // The claim helper (shared with the sandbox confirm and reconciliation
    // paths) composes metaStr from the row's CURRENT value, so the client
    // idempotency key survives settlement. The webhook is the ONLY success path
    // for real money, and overwriting metaStr here used to destroy the key —
    // turning a client's keyed retry into a second payable intent (F-02).
    let processed = false;
    let applied = false;
    await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      // providerRef stays the merchant tran_id (stable across gateway
      // session keys); the gateway-side val_id lives in metaStr.
      const claimed = await claimPendingPayment(tx, payment.id, { mode: "sslcommerz", valId, verified: true });
      if (!claimed) return; // lost race / superseded
      processed = true;
      applied = await applyPaymentSideEffects(tx, payment);
    }, { timeout: 15000, maxWait: 8000 });

    if (!processed) {
      // F-24: a captured payment the webhook cannot apply must not be silently
      // swallowed — the money is at the gateway, the Payment row is terminal or
      // superseded, and nothing else watches this case (the reconciliation
      // script does not look at gateway payments). Escalate on all three
      // channels — audit trail, the PaymentFailures series, and a structured
      // warn log — with tender references only, never the payload.
      paymentIntentsTotal.inc({ purpose_type: payment.purposeType, status: "webhook_not_claimable" });
      logger.warn(
        {
          tranId,
          paymentId: payment.id,
          refNo: payment.refNo,
          paymentStatus: payment.status,
          purposeType: payment.purposeType,
          amountPaisa: payment.amountPaisa,
        },
        "SSLCommerz webhook captured money for a payment that is not claimable — needs reconciliation"
      );
      await audit({
        action: "PAYMENT_NOT_CLAIMABLE",
        entityType: "Payment",
        entityId: payment.id,
        meta: { tranId, valId, paymentStatus: payment.status, amountPaisa: payment.amountPaisa },
      });
      // PAY-12: a voided intent the gateway verified as paid is represented
      // (and refundable) rather than left FAILED; the first delivery marks it.
      await recordCapturedAfterVoid(payment, valId);
      return ok(res, { received: true, processed: false, reason: "not_claimable" });
    }

    await audit({ action: "PAYMENT_WEBHOOK_CONFIRMED", entityType: "Payment", entityId: payment.id, meta: { tranId, valId } });
    if (!applied) {
      // PAY-14: captured against a closed purchase — never a "confirmed" notice.
      await reportNotPayable(payment);
      return ok(res, { received: true, processed: true });
    }
    paymentIntentsTotal.inc({ purpose_type: payment.purposeType, status: "webhook_confirmed" });
    await notify({
      userId: payment.userId,
      type: "PAYMENT",
      category: "CRITICAL",
      titleBn: `পেমেন্ট নিশ্চিত হয়েছে (${payment.refNo})`,
      titleEn: `Payment confirmed (${payment.refNo})`,
      bodyBn: "গেটওয়ে থেকে পেমেন্ট নিশ্চিতকরণ এসেছে।",
      bodyEn: "Payment confirmation received from the gateway.",
      refType: "PAYMENT",
      refId: payment.id,
    });

    // SSLCommerz expects a simple acknowledgement.
    ok(res, { received: true, processed: true });
  } catch (e) {
    next(e);
  }
});

/**
 * Hosted-checkout return. The gateway posts the buyer's browser here after
 * payment, so this route is deliberately unauthenticated and trusts NOTHING in
 * the request: the outcome path segment and any posted fields only decide where
 * the browser is sent next. Whether money actually moved is decided by asking
 * the provider (the signed webhook remains the primary path) — this endpoint
 * exists so a buyer is never stranded on a gateway page when an IPN is delayed.
 */
paymentWebhookRouter.all("/gateway/return/:outcome", async (req, res, next) => {
  try {
    const requested = req.params.outcome ?? "fail";
    const outcome = ["success", "fail", "cancel"].includes(requested) ? requested : "fail";
    const body = (req.body ?? {}) as Record<string, unknown>;
    // Only the string forms count: a non-string body parameter must not
    // stringify to "[object Object]" and be treated as a transaction reference.
    const rawRef = body.tran_id ?? req.query.tran_id ?? req.query.ref;
    const refFromRequest = typeof rawRef === "string" ? rawRef : "";
    const payment = refFromRequest ? await prisma.payment.findFirst({ where: { refNo: refFromRequest } }) : null;

    if (payment && payment.status === "PENDING" && outcome === "success") {
      const provider = getPaymentProvider();
      if (provider.name !== "sandbox") {
        try {
          const verdict = await provider.verifyPayment(payment.providerRef ?? payment.refNo, paymentMetaOf(payment.metaStr));
          // Same amount cross-check the signed webhook enforces, via the
          // shared reconciliation rule (reconcileLiveVerdict).
          await reconcileLiveVerdict(payment, verdict);
        } catch {
          // Stay PENDING: the webhook or a later status poll settles it.
        }
      }
    }

    // Send the buyer back to exactly one origin: WEB_ORIGIN is an allow-list
    // (site + Capacitor origin), and feeding the whole list to URL builds a
    // malformed location.
    const target = new URL("/orders", primaryWebOrigin);
    target.searchParams.set("payment", outcome);
    if (payment) target.searchParams.set("ref", payment.refNo);
    res.redirect(303, target.toString());
  } catch (e) {
    next(e);
  }
});

