import { describe, expect, it } from "vitest";
import request from "supertest";
import { app, registerFarmer, createFarmWithCrop } from "./helpers.js";
import { prisma } from "../src/lib/prisma.js";
import { exceedsAmountCap, MAX_SINGLE_AMOUNT_PAISA, refNo } from "../src/lib/money.js";

/**
 * BE-18: each input is capped at the request edge, but their product was not.
 * A computed amount past MAX_SINGLE_AMOUNT_PAISA overflows the int32 money
 * columns on PostgreSQL (a 500) and is stored silently on SQLite; it is now a 422.
 */
describe("computed money amounts are capped", () => {
  it("exceedsAmountCap", () => {
    expect(exceedsAmountCap(MAX_SINGLE_AMOUNT_PAISA)).toBe(false);
    expect(exceedsAmountCap(MAX_SINGLE_AMOUNT_PAISA + 1)).toBe(true);
    expect(exceedsAmountCap(Number.NaN)).toBe(true);
    expect(exceedsAmountCap(1.5)).toBe(true);
  });

  it("a procurement offer whose value overflows is refused, and nothing is stored", async () => {
    const f = await registerFarmer();
    const { farmId } = await createFarmWithCrop(f.accessToken);
    const before = await prisma.procurementOrder.count({ where: { userId: f.user.id } });
    const res = await request(app)
      .post("/api/v1/procurement/offers")
      .set("Authorization", `Bearer ${f.accessToken}`)
      // 1,000,000 kg is inside the quantity cap; × the mustard rate it is not.
      .send({ farmId, cropName: "MUSTARD", quantityKg: 1_000_000, qualityGrade: "A" });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe("UNPROCESSABLE");
    expect(await prisma.procurementOrder.count({ where: { userId: f.user.id } })).toBe(before);
  });

  it("a booking estimate that overflows is refused", async () => {
    const f = await registerFarmer();
    const { farmId } = await createFarmWithCrop(f.accessToken);
    const service = await prisma.service.create({
      data: { code: `CAP_${Date.now()}`, name: "Cap test", category: "OTHER", basePricePaisa: 1_000_000, priceUnit: "PER_BIGHA" },
    });
    const res = await request(app)
      .post("/api/v1/bookings")
      .set("Authorization", `Bearer ${f.accessToken}`)
      .send({ farmId, serviceId: service.id, scheduledFor: new Date(Date.now() + 86_400_000).toISOString(), areaBigha: 5000 });
    expect(res.status).toBe(422);
    expect(await prisma.booking.count({ where: { serviceId: service.id } })).toBe(0);
  });

  it("a checkout whose total overflows is refused and releases the claimed stock", async () => {
    const f = await registerFarmer();
    const product = await prisma.product.create({
      data: { sku: `CAP-${Date.now()}`, name: "Cap test", category: "EQUIPMENT", pricePaisa: 1_500_000_000, stockQty: 5 },
    });
    const add = await request(app)
      .post("/api/v1/cart/items")
      .set("Authorization", `Bearer ${f.accessToken}`)
      .send({ productId: product.id, qty: 2 });
    expect(add.status).toBeLessThan(300);

    const res = await request(app)
      .post("/api/v1/orders/checkout")
      .set("Authorization", `Bearer ${f.accessToken}`)
      .send({ shippingName: "Cap Test", shippingPhone: f.phone, shippingAddress: "Savar, Dhaka" });
    expect(res.status).toBe(422);
    const after = await prisma.product.findUniqueOrThrow({ where: { id: product.id } });
    expect(after.stockQty).toBe(5);
    expect(await prisma.order.count({ where: { userId: f.user.id } })).toBe(0);
  });
});

describe("refNo dates in Asia/Dhaka (BE-22)", () => {
  it("uses the Dhaka calendar date, not the host's", () => {
    const real = Date.now;
    try {
      // 19:30Z on 1 March is 01:30 on 2 March in Dhaka.
      Date.now = () => Date.parse("2026-03-01T19:30:00Z");
      expect(refNo("PAY")).toMatch(/^PAY-20260302-[0-9A-F]{8}$/);
    } finally {
      Date.now = real;
    }
  });
});
