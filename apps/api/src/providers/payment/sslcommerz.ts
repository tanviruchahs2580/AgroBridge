import { env } from "../../config/env.js";
import type { CreatePaymentInput, OrderValidation, PaymentIntent, PaymentProvider } from "./types.js";
import { logger } from "../../lib/logger.js";

/**
 * The provider is constructed only when both credentials are configured
 * (providers/payment/index.ts gates on them), so a missing value here is a
 * wiring bug — fail with a named error instead of a non-null assertion.
 */
function requireCredential(value: string | undefined, name: string): string {
  if (!value) throw new Error(`${name} is required when SSLCommerzProvider is instantiated`);
  return value;
}

/**
 * SSLCommerz adapter — production gateway.
 * Requires SSLCOMMERZ_STORE_ID / PASSWORD. Intent creation posts to SSLCommerz
 * session API; payment verification chains through:
 *   1. SSLCommerz Validation Server API (primary)
 *   2. Transaction Query API (fallback)
 *   3. Webhook-driven confirmation (async, not visible in this module)
 *
 * The `val_id` returned from createPayment is captured and used for
 * synchronous verification. If val_id is missing we fall back to
 * transaction_id matching via the query API.
 *
 * Until credentials are present the provider is not instantiated (sandbox remains).
 */
/**
 * The sandbox/live decision for SSLCommerz, as one pure function so the
 * adapter's reported `mode` and its host selection can never disagree — and so
 * the mapping is testable without credentials. Only the literal "false"
 * selects the live host; anything else (unset, "", "FALSE") is the sandbox.
 */
export function sslcommerzMode(sandboxFlag: string | undefined): "sandbox" | "live" {
  return sandboxFlag === "false" ? "live" : "sandbox";
}

/** Gateway amounts arrive as BDT decimals; paisa must round exactly once. */
function gatewayAmountToPaisa(raw: unknown): number | undefined {
  if (raw == null || raw === "") return undefined;
  const paisa = Math.round(Number(raw) * 100);
  return Number.isFinite(paisa) ? paisa : undefined;
}

/**
 * Order Validation API response → verdict. The documented statuses
 * (developer.sslcommerz.com/docs.html, Order Validation section, retrieved
 * 2026-11-22): VALID (first successful validation), VALIDATED (the same val_id
 * validated more than once), INVALID_TRANSACTION (bad val_id). A success is
 * only usable with an amount, a tran_id and a currency to cross-check against
 * the stored payment; anything else — including an undocumented status — is
 * UNKNOWN so the caller never settles on a guess. `risk_level` 1 is the
 * gateway's own risk flag and travels to the caller for a conservative
 * hold (a risky VALID is not settled automatically).
 */
function parseOrderValidation(j: Record<string, unknown>): OrderValidation {
  const rawStatus = j.transactionStatus ?? j.status;
  const txStatus = typeof rawStatus === "string" ? rawStatus : "";
  if (txStatus === "VALID" || txStatus === "VALIDATED") {
    return successfulValidation(txStatus, j);
  }
  if (txStatus === "INVALID_TRANSACTION" || txStatus === "INVALID" || txStatus === "FAILED" || txStatus === "CANCELLED") {
    return { status: "INVALID" };
  }
  return { status: "UNKNOWN" };
}

/** A documented success is only usable with an amount, a tran_id and a currency to
 * cross-check against the stored payment; a risk flag travels to the caller. */
function successfulValidation(txStatus: "VALID" | "VALIDATED", j: Record<string, unknown>): OrderValidation {
  const amountPaisa = gatewayAmountToPaisa(j.amount);
  const tranId = typeof j.tran_id === "string" ? j.tran_id : "";
  const currency = typeof j.currency === "string" ? j.currency : "";
  if (amountPaisa === undefined || !tranId || !currency) {
    logger.warn({ status: txStatus }, "SSLCom validator success missing amount/tran_id/currency — verdict UNKNOWN");
    return { status: "UNKNOWN" };
  }
  const riskLevel = Number(j.risk_level ?? 0) === 1 ? 1 : 0;
  return {
    status: txStatus,
    amountPaisa,
    currency,
    tranId,
    riskLevel,
    riskTitle: typeof j.risk_title === "string" ? j.risk_title : undefined,
  };
}

export class SSLCommerzProvider implements PaymentProvider {
  readonly name = "sslcommerz";
  private storeId = requireCredential(env.SSLCOMMERZ_STORE_ID, "SSLCOMMERZ_STORE_ID");
  private storePass = requireCredential(env.SSLCOMMERZ_STORE_PASSWORD, "SSLCOMMERZ_STORE_PASSWORD");
  private isSandbox = sslcommerzMode(env.SSLCOMMERZ_SANDBOX) === "sandbox";

  /**
   * Which SSLCommerz host this instance actually talks to — reported honestly,
   * because `mode` decides whether a payment is labelled a sandbox payment and
   * whether `/ready` says real money can move. A hard-coded "live" here let a
   * deployment holding sandbox credentials confirm orders as PAID with no money
   * collected, while telling the buyer nothing (AUD-103). Production
   * additionally refuses to boot with `SSLCOMMERZ_SANDBOX` unset
   * (config/env.ts), so "sandbox" in production now means the operator opted
   * into a sandbox deployment on purpose.
   */
  get mode(): "sandbox" | "live" {
    return this.isSandbox ? "sandbox" : "live";
  }

  private baseUrl() {
    return this.isSandbox
      ? "https://sandbox.sslcommerz.com/gwprocess/v4/api.php"
      : "https://securepay.sslcommerz.com/gwprocess/v4/api.php";
  }

  private validatorUrl() {
    return this.isSandbox
      ? "https://sandbox.sslcommerz.com/validator/api/validationserverAPI.php"
      : "https://securepay.sslcommerz.com/validator/api/validationserverAPI.php";
  }

  private transactionQueryUrl() {
    return this.isSandbox
      ? "https://sandbox.sslcommerz.com/lp/txn/query"
      : "https://securepay.sslcommerz.com/lp/txn/query";
  }

  // -----------------------------------------------------------------------
  // Payment intent creation
  // -----------------------------------------------------------------------

  async createPayment(input: CreatePaymentInput): Promise<PaymentIntent> {
    if (!this.storeId || !this.storePass) throw new Error("SSLCommerz credentials not configured");

    try {
      const res = await fetch(this.baseUrl(), {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        signal: AbortSignal.timeout(10_000),
        body: new URLSearchParams({
          store_id: this.storeId,
          store_passwd: this.storePass,
          total_amount: (input.amountPaisa / 100).toFixed(2),
          currency: "BDT",
          tran_id: input.refNo,
          // Callback base comes from the caller and already carries the API
          // mount prefix (`/api/v1`); without it the buyer 404s after paying
          // (F-04).
          success_url: `${input.returnBaseUrl}/payments/gateway/return/success`,
          fail_url: `${input.returnBaseUrl}/payments/gateway/return/fail`,
          cancel_url: `${input.returnBaseUrl}/payments/gateway/return/cancel`,
          // IPN target: the signed webhook is the ONLY success path for real
          // money. Without notify_url SSLCommerz does not POST it, so a
          // browser-less payment (or a buyer who closes the tab) never settles
          // (F-05).
          notify_url: `${input.returnBaseUrl}/payments/webhook/sslcommerz`,
          cus_name: input.customerName?.trim() || "AgroBridge Customer",
          cus_phone: input.customerPhone,
          // The v4 session call expects an address/city/country triple, but the
          // payment context carries no address (the buyer profile is not part of
          // createPayment). Documented placeholders: a missing field is what
          // makes the gateway answer FAILED with no GatewayPageURL, while a
          // placeholder keeps the session open.
          cus_add1: "N/A",
          cus_city: "Dhaka",
          cus_country: "Bangladesh",
          product_name: "AgroBridge purchase",
          product_category: "general",
          product_profile: "general",
          shipping_method: "NO",
          num_of_item: "1",
        }).toString(),
      });

      if (!res.ok) throw new Error(`SSLCommerz create failed ${res.status}`);

      // Try JSON first (v4 API typically returns JSON)
      let j: Record<string, string>;
      const ct = res.headers.get("content-type") ?? "";
      if (ct.includes("application/json")) {
        j = await res.json() as Record<string, string>;
      } else {
        // Fallback: parse form-encoded response
        const text = await res.text();
        const params = new URLSearchParams(text);
        j = Object.fromEntries(params.entries());
      }

      const gatewayUrl = j.GatewayPageURL ?? j.gatewayPageURL;
      const sessionKey = j.sessionkey ?? j.Sessionkey;
      const valId = j.val_id ?? j.Val_id;
      const trxId = j.transactionId ?? j.tran_id;

      if (gatewayUrl) {
        return {
          provider: this.name,
          // providerRef is the MERCHANT reference (tran_id = our refNo): it is
          // the only key the Transaction Query API accepts, and it stays
          // resolvable even when the gateway session keys rotate. The
          // gateway-side keys (val_id, sessionkey) travel in meta, where
          // verifyPayment picks them up for the Validation API.
          providerRef: input.refNo,
          redirectUrl: gatewayUrl,
          meta: { valId, sessionKey, transactionId: trxId, provider: this.name },
        };
      }

      throw new Error(`SSLCommerz unexpected response ${JSON.stringify(j).slice(0, 300)}`);
    } catch (e) {
      const err = e as Error;
      logger.warn({ err: err.message }, "SSLCommerz createPayment failed, caller must handle");
      // DEF-09: When the gateway is unreachable, surface a clear error so the
      // caller (payments.service / checkout flow) can fall back to sandbox or
      // surface a user-friendly message instead of a hard 500.
      throw err;
    }
  }

  // -----------------------------------------------------------------------
  // Payment verification
  // -----------------------------------------------------------------------

  /**
   * Order Validation API (the gateway's own settlement authority — its docs
   * make validating each transaction mandatory, PAY-01). Bounded timeout; any
   * unreachable/unreadable/undocumented answer is UNKNOWN, which callers treat
   * as "do not settle, retry later" — never as a failure verdict.
   */
  async validateOrder(valId: string): Promise<OrderValidation> {
    if (!valId || !this.storeId || !this.storePass) return { status: "UNKNOWN" };
    try {
      const res = await fetch(this.validatorUrl(), {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        signal: AbortSignal.timeout(15_000),
        body: new URLSearchParams({
          val_id: valId,
          store_id: this.storeId,
          store_passwd: this.storePass,
          format: "json",
        }).toString(),
      });
      if (!res.ok) return { status: "UNKNOWN" };
      const j = (await res.json()) as Record<string, unknown>;
      return parseOrderValidation(j);
    } catch (e) {
      logger.debug({ err: (e as Error).message, val_id: valId }, "SSLCom validator API failed — verdict UNKNOWN");
      return { status: "UNKNOWN" };
    }
  }

  async verifyPayment(
    providerRef: string,
    meta?: Record<string, unknown>
  ): Promise<{ status: "SUCCEEDED" | "FAILED" | "PENDING"; amountPaisa?: number }> {
    if (!this.storeId || !this.storePass) {
      return { status: "PENDING" };
    }

    // The Validation Server API resolves a val_id (issued at session creation
    // and stored in payment meta); the Transaction Query API resolves the
    // merchant orderNo (our refNo/tran_id). Using either key for the other
    // API silently degrades every reconciliation to PENDING — so each API
    // gets exactly the key it understands.
    const metaValId = meta?.valId;
    const valId = typeof metaValId === "string" && metaValId ? metaValId : "";

    // ── Primary: Validation Server API (val_id from payment meta) ───────
    if (valId) {
      const verdict = await this.validateOrder(valId);
      if (verdict.status === "VALID" || verdict.status === "VALIDATED") {
        // Same gate as the webhook (BE-05): a risk-flagged, foreign-currency or
        // mismatched-tran VALID stays PENDING for review instead of settling.
        if (verdict.riskLevel === 1 || verdict.currency.toUpperCase() !== "BDT" || verdict.tranId !== providerRef) {
          logger.warn({ orderNo: providerRef, riskLevel: verdict.riskLevel }, "SSLCom VALID verdict held for review — not settled automatically");
          return { status: "PENDING" };
        }
        return { status: "SUCCEEDED", amountPaisa: verdict.amountPaisa };
      }
      if (verdict.status === "INVALID") {
        return { status: "FAILED" };
      }
      // UNKNOWN — fall through to transaction query
    }

    // ── Fallback: Transaction Query API (orderNo = our refNo) ───────────
    try {
      const queryRes = await fetch(this.transactionQueryUrl(), {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        signal: AbortSignal.timeout(15_000),
        body: new URLSearchParams({
          orderNo: providerRef,
          store_id: this.storeId,
          store_passwd: this.storePass,
        }).toString(),
      });

      if (queryRes.ok) {
        const j = (await queryRes.json()) as Record<string, unknown>;
        const txStatus = (j.transactionStatus ?? j.status ?? "") as string;

        if (txStatus === "VALID" || txStatus === "VALIDATED" || txStatus === "Completed") {
          const amountPaisa = gatewayAmountToPaisa(j.amount);
          if (amountPaisa === undefined) {
            logger.warn({ orderNo: providerRef }, "SSLCom transaction query returned success without a usable amount — staying PENDING");
            return { status: "PENDING" };
          }
          // Settle only on a BDT, not-risk-flagged answer; a response without
          // those fields stays PENDING and the signed webhook decides (BE-05).
          const currency = typeof j.currency === "string" ? j.currency.toUpperCase() : "";
          const riskFlagged = j.risk_level === 1 || j.risk_level === "1";
          if (currency !== "BDT" || riskFlagged) {
            logger.warn({ orderNo: providerRef }, "SSLCom transaction query success held — currency or risk not confirmed");
            return { status: "PENDING" };
          }
          return { status: "SUCCEEDED", amountPaisa };
        }

        if (txStatus === "INVALID" || txStatus === "FAILED" || txStatus === "CLOSED") {
          return { status: "FAILED" };
        }

        // Still unknown — store the partial result and mark pending for
        // retry. The async webhook will be the final authority.
        logger.debug({ txStatus, orderNo: providerRef }, "SSLCom transaction query returned unknown status — pending retry");
      }
    } catch (e) {
      logger.debug({ err: (e as Error).message }, "SSLCom transaction query API also failed");
    }

    // ── Graceful fallback: unknown or unreachable gateway ───────────────
    // Do NOT default to SUCCEEDED — that would confirm payments that may
    // have failed. Return PENDING so the caller (or webhook) can retry.
    return { status: "PENDING" };
  }

  static isConfigured(): boolean {
    return Boolean(env.SSLCOMMERZ_STORE_ID && env.SSLCOMMERZ_STORE_PASSWORD);
  }
}
