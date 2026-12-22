import type { Prisma } from "@prisma/client";
import { createHash } from "node:crypto";
import { prisma } from "../../infrastructure/database/prisma.js";
import { notify } from "../../providers/notification/service.js";
import { audit } from "../../middleware/audit.js";
import { paymentIntentsTotal } from "../../infrastructure/metrics.js";
import { logger } from "../../shared/logging/logger.js";
import { env } from "../../config/env.js";
import { claimPendingPayment } from "./meta.js";
import { mergePaymentMeta } from "../../lib/pendingIntents.js";

/**
 * Settlement core of the payments module: what happens when money is
 * confirmed. Every confirmation path funnels through here — the sandbox
 * confirm and the live-gateway status/return reconciliation in routes.ts, and
 * the signed IPN in webhook.ts — so the exactly-once claim, the business side
 * effects and the gateway signature rule each live in one place, with no HTTP
 * types in sight. routes.ts and webhook.ts are the HTTP adapters over it.
 */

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
 *
 * Returns whether the purchase was applied. `false` is that reconciliation case:
 * the caller must not report it to the buyer as a success.
 */
export async function applyPaymentSideEffects(
  tx: Prisma.TransactionClient,
  payment: { purposeType: string; purposeId: string; userId: string; id?: string; refNo?: string },
): Promise<boolean> {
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
      return false;
    }
    return true;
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
      return false;
    }
    return true;
  } else if (payment.purposeType === "MEMBERSHIP") {
    // Both reads go through the TRANSACTION client: the outer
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
    return true;
  }
  return false;
}

/**
 * money was captured for an order or booking that had already closed.
 * The buyer is told a refund is due (never "payment successful"), the case gets
 * its own metric status (the PaymentNotPayable alert watches it), and a
 * structured warning carries tender references only.
 */
export async function reportNotPayable(payment: { id: string; userId: string; refNo: string; purposeType: string }): Promise<void> {
  paymentIntentsTotal.inc({ purpose_type: payment.purposeType, status: "not_payable" });
  logger.warn(
    { event: "payment.not_payable", paymentId: payment.id, refNo: payment.refNo, purposeType: payment.purposeType },
    "payment settled against a closed purchase — refund decision needed",
  );
  await notify({
    userId: payment.userId,
    type: "PAYMENT",
    category: "CRITICAL",
    titleBn: `পেমেন্ট পাওয়া গেছে, কিন্তু অর্ডারটি বন্ধ (${payment.refNo})`,
    titleEn: `Payment received for a closed order (${payment.refNo})`,
    bodyBn: "আপনার পেমেন্টের সময় অর্ডার বা বুকিংটি বাতিল হয়ে গিয়েছিল। টাকা ফেরত দেওয়া হবে; সহায়তা দল যোগাযোগ করবে।",
    bodyEn: "The order or booking was closed while you were paying. Your payment will be refunded; support will contact you.",
    refType: "PAYMENT",
    refId: payment.id,
  });
}

/**
 * PAY-12: the gateway verified a capture for an intent that had already been
 * voided (superseded by a newer intent, or its order/booking closed while the
 * buyer was on the hosted page). The row moves FAILED -> CAPTURED_UNAPPLIED so
 * the money is represented and /refund can record its return; the buyer is
 * told once that a refund is due. Returns false when the row was not FAILED
 * (already marked by an earlier delivery, or in another state).
 */
export async function recordCapturedAfterVoid(
  payment: { id: string; userId: string; refNo: string; purposeType: string; metaStr: string | null },
  valId: string | undefined,
): Promise<boolean> {
  const marked = await prisma.payment.updateMany({
    where: { id: payment.id, status: "FAILED" },
    data: { status: "CAPTURED_UNAPPLIED", metaStr: mergePaymentMeta(payment.metaStr, { capturedAfterVoid: true, valId }) },
  });
  if (marked.count !== 1) return false;
  paymentIntentsTotal.inc({ purpose_type: payment.purposeType, status: "captured_unapplied" });
  await notify({
    userId: payment.userId,
    type: "PAYMENT",
    category: "CRITICAL",
    titleBn: `বাতিল হওয়া চেকআউটে পেমেন্ট পাওয়া গেছে (${payment.refNo})`,
    titleEn: `Payment received on a closed checkout (${payment.refNo})`,
    bodyBn: "আপনার পেমেন্ট আসার আগেই এই চেকআউটটি বদলে বা বন্ধ হয়ে গিয়েছিল। টাকা ফেরত দেওয়া হবে; সহায়তা দল যোগাযোগ করবে।",
    bodyEn: "This checkout was replaced or closed before your payment arrived. Your payment will be refunded; support will contact you.",
    refType: "PAYMENT",
    refId: payment.id,
  });
  return true;
}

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
  let applied = false;
  await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    // The claim itself (claimPendingPayment) merges the row's current meta, so
    // a client idempotency key survives settlement — a client retrying intent
    // creation after a lost response still has to find THIS payment once it is
    // no longer PENDING (F-02; the webhook calls the same helper).
    claimed = await claimPendingPayment(tx, payment.id, meta);
    if (!claimed) return;
    applied = await applyPaymentSideEffects(tx, payment);
  }, { timeout: 15000, maxWait: 8000 });

  if (claimed && !applied) {
    await audit({ actorId: payment.userId, action: "PAYMENT_SUCCEEDED", entityType: "Payment", entityId: payment.id, meta });
    await reportNotPayable(payment);
  } else if (claimed) {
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
