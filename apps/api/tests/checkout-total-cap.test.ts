import { describe, expect, it } from "vitest";
import request from "supertest";
import { app, createUserWithRole, registerFarmer } from "./helpers.js";
import { prisma } from "../src/infrastructure/database/prisma.js";

/**
 * PAY-20: each input amount is capped at MAX_SINGLE_AMOUNT_PAISA (inside int32), but derived
 * totals were not. A unit price at the cap times a quantity of 2 is past 2^31: PostgreSQL's
 * Int columns reject it and checkout answered 500 (SQLite silently stored it). Checkout now
 * refuses an order whose total exceeds the single-payment cap with a 422 and leaves the cart,
 * the stock and the order table untouched.
 */
describe("checkout refuses a total past the single-payment cap (PAY-20)", () => {
  it("answers 422 instead of overflowing, and changes nothing", async () => {
    const dealer = await createUserWithRole("DEALER");
    const created = await request(app)
      .post("/api/v1/products")
      .set("Authorization", `Bearer ${dealer.accessToken}`)
      .send({ sku: `SKU-CAP-${Date.now()}`, name: "Cap product", category: "SEED", unit: "KG", pricePaisa: 1_500_000_000, stockQty: 5 });
    expect(created.status).toBe(201);
    const productId = created.body.data.id as string;

    const f = await registerFarmer();
    const add = await request(app)
      .post("/api/v1/cart/items")
      .set("Authorization", `Bearer ${f.accessToken}`)
      .send({ productId, qty: 2 });
    expect(add.status).toBeLessThan(300);

    const ordersBefore = await prisma.order.count({ where: { userId: f.user.id } });
    const res = await request(app).post("/api/v1/orders/checkout").set("Authorization", `Bearer ${f.accessToken}`);
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe("AMOUNT_TOO_LARGE");
    expect(await prisma.order.count({ where: { userId: f.user.id } })).toBe(ordersBefore);
    expect((await prisma.product.findUniqueOrThrow({ where: { id: productId } })).stockQty).toBe(5);
    const cart = await request(app).get("/api/v1/cart").set("Authorization", `Bearer ${f.accessToken}`);
    expect(cart.body.data.items).toHaveLength(1);
  });
});
