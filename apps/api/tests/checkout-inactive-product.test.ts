import { describe, expect, it } from "vitest";
import request from "supertest";
import { app, createUserWithRole, registerFarmer } from "./helpers.js";
import { prisma } from "../src/infrastructure/database/prisma.js";

/**
 * PAY-23: the checkout stock claim requires `isActive: true`, and any failed claim was reported
 * as "Insufficient stock for <name>" with the stock count. A product withdrawn after it was put in
 * the cart therefore told the buyer to wait for stock that will never come. A withdrawn product is
 * now reported as no longer available.
 */
describe("checkout names a withdrawn product truthfully (PAY-23)", () => {
  it("says the product is no longer available, not that stock ran out", async () => {
    const dealer = await createUserWithRole("DEALER");
    const created = await request(app)
      .post("/api/v1/products")
      .set("Authorization", `Bearer ${dealer.accessToken}`)
      .send({ sku: `SKU-OFF-${Date.now()}`, name: "Withdrawn seed", category: "SEED", unit: "KG", pricePaisa: 5000, stockQty: 50 });
    expect(created.status).toBe(201);
    const f = await registerFarmer();
    await request(app).post("/api/v1/cart/items").set("Authorization", `Bearer ${f.accessToken}`).send({ productId: created.body.data.id, qty: 1 });
    await prisma.product.update({ where: { id: created.body.data.id }, data: { isActive: false } });

    const res = await request(app).post("/api/v1/orders/checkout").set("Authorization", `Bearer ${f.accessToken}`);
    expect(res.status).toBe(422);
    expect(res.body.error.message).toMatch(/no longer available/i);
    expect(res.body.error.message).not.toMatch(/insufficient stock/i);
  });
});
