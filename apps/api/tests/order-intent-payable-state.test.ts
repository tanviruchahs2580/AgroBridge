import { describe, expect, it } from "vitest";
import request from "supertest";
import { app, getAdmin, registerFarmer } from "./helpers.js";
import { prisma } from "../src/lib/prisma.js";

/**
 * Intent creation and settlement must agree on what "payable" means.
 *
 * Settlement (`applyPaymentSideEffects`) flips an order to PAID only while it is
 * CONFIRMED + UNPAID. The intent route used to accept PENDING as well, so a
 * PENDING order could be charged at the gateway and then left UNPAID, with the
 * captured money parked in a PAYMENT_NOT_PAYABLE audit row for a manual refund.
 * Checkout only ever writes CONFIRMED, but PENDING is the column default, so the
 * predicate is pinned here rather than trusted to stay unreachable.
 */

async function checkoutOrder(token: string): Promise<string> {
  const admin = await getAdmin();
  const product = await request(app).post("/api/v1/products").set("Authorization", `Bearer ${admin.accessToken}`).send({
    sku: `OIP-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name: "Payable-state item",
    category: "EQUIPMENT",
    unit: "PCS",
    pricePaisa: 7_500,
    stockQty: 5,
  });
  expect(product.status).toBe(201);
  const added = await request(app).post("/api/v1/cart/items").set("Authorization", `Bearer ${token}`).send({ productId: product.body.data.id, qty: 1 });
  expect(added.status).toBe(201);
  const checkout = await request(app).post("/api/v1/orders/checkout").set("Authorization", `Bearer ${token}`);
  expect(checkout.status).toBe(201);
  return checkout.body.data.id as string;
}

function intent(token: string, orderId: string) {
  return request(app)
    .post("/api/v1/payments/intent")
    .set("Authorization", `Bearer ${token}`)
    .set("Idempotency-Key", `oip-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`)
    .send({ purposeType: "ORDER", purposeId: orderId });
}

describe("Order payment intent — only what settlement can settle", () => {
  it("accepts a CONFIRMED, UNPAID order", async () => {
    const f = await registerFarmer();
    const orderId = await checkoutOrder(f.accessToken);
    const res = await intent(f.accessToken, orderId);
    expect(res.status).toBe(201);
  });

  it("refuses a PENDING order, so no payment is created that settlement would strand", async () => {
    const f = await registerFarmer();
    const orderId = await checkoutOrder(f.accessToken);
    await prisma.order.update({ where: { id: orderId }, data: { status: "PENDING" } });

    const res = await intent(f.accessToken, orderId);
    expect(res.status).toBe(404);
    expect(await prisma.payment.count({ where: { purposeId: orderId } })).toBe(0);
  });
});
