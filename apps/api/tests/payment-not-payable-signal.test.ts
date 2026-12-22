import { describe, expect, it } from "vitest";
import request from "supertest";
import { app, registerFarmer } from "./helpers.js";
import { prisma } from "../src/infrastructure/database/prisma.js";

/**
 * PAY-14: when a payment settles against an order that is no longer payable (cancelled while the
 * buyer was at the gateway), the money is captured but nothing was bought. The settlement audited
 * PAYMENT_NOT_PAYABLE and then sent the buyer "Payment successful", counted it as confirmed, and
 * raised nothing an operator would see. The buyer is now told the truth (the item was closed; the
 * payment will be refunded), and the case has its own metric status, which an alert watches.
 */
describe("a payment that settles against a closed order is not reported as a success (PAY-14)", () => {
  it("tells the buyer a refund is due and counts the case as not_payable", async () => {
    const f = await registerFarmer();
    const list = await request(app).get("/api/v1/products?pageSize=50").set("Authorization", `Bearer ${f.accessToken}`);
    const product = list.body.data.items.find((p: { stockQty: number }) => p.stockQty > 5);
    await request(app).post("/api/v1/cart/items").set("Authorization", `Bearer ${f.accessToken}`).send({ productId: product.id, qty: 1 });
    const checkout = await request(app).post("/api/v1/orders/checkout").set("Authorization", `Bearer ${f.accessToken}`);
    const intent = await request(app)
      .post("/api/v1/payments/intent")
      .set("Authorization", `Bearer ${f.accessToken}`)
      .send({ purposeType: "ORDER", purposeId: checkout.body.data.id });
    expect(intent.status).toBe(201);
    // The order closes while the buyer is paying.
    await prisma.order.update({ where: { id: checkout.body.data.id }, data: { status: "CANCELLED" } });

    const confirm = await request(app)
      .post(`/api/v1/payments/${intent.body.data.paymentId}/confirm`)
      .set("Authorization", `Bearer ${f.accessToken}`);
    expect(confirm.status).toBeLessThan(300);

    const notes = await prisma.notification.findMany({ where: { userId: f.user.id, refId: intent.body.data.paymentId } });
    expect(notes).toHaveLength(1);
    expect(notes[0]?.title ?? "").not.toMatch(/successful|সফল/i);
    expect(notes[0]?.body ?? "").toMatch(/refund|ফেরত/i);

    const metrics = await (await request(app).get("/metrics")).text;
    expect(metrics).toMatch(/agrobridge_payment_intents_total\{purpose_type="ORDER",status="not_payable"\} [1-9]/);
  });
});
