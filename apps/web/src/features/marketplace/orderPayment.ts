import { api, ApiError } from "../../lib/api";
import type { PaymentIntent } from "../../lib/api-types";

/**
 * Paying for an order that already exists. The checkout wizard and My Orders
 * both go through here so an unpaid order follows one path wherever it is paid
 * from. The server voids any older pending intent for the same order, so a
 * retry never leaves two payable intents behind.
 */
export function createOrderIntent(orderId: string): Promise<PaymentIntent> {
  return api<PaymentIntent>("POST", "/payments/intent", { purposeType: "ORDER", purposeId: orderId });
}

export type OrderPaymentOutcome = "redirected" | "paid" | "unpaid";

/**
 * A live gateway hands over to its hosted page (the verified webhook marks the
 * order paid, not this click); the sandbox provider is confirmed in place; any
 * other mode collected nothing, so the order stays unpaid.
 */
export async function settleOrderIntent(intent: PaymentIntent): Promise<OrderPaymentOutcome> {
  if (intent.redirectUrl) {
    window.location.assign(intent.redirectUrl);
    return "redirected";
  }
  if (intent.providerMode === "sandbox") {
    await api("POST", `/payments/${intent.paymentId}/confirm`);
    return "paid";
  }
  return "unpaid";
}

/** The deployment has no gateway: the order exists and is genuinely unpaid. */
export function isGatewayUnconfigured(err: unknown): boolean {
  return err instanceof ApiError && err.code === "PAYMENT_GATEWAY_NOT_CONFIGURED";
}
