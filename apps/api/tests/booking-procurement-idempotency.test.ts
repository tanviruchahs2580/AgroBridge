import { describe, expect, it } from "vitest";
import request from "supertest";
import { app, registerFarmer, createFarmWithCrop } from "./helpers.js";
import { prisma } from "../src/infrastructure/database/prisma.js";

/**
 * PLT-12: orders, payments and withdrawals had a `(userId, clientRequestId)`
 * idempotency backstop; bookings and procurement offers had none, so a retried
 * POST on a flaky mobile network (or the offline queue replaying it) created a
 * second payable booking or a second crop offer. Both now accept the key — the
 * `Idempotency-Key` header or the body's `clientRequestId` — and a repeat
 * replays the original row with 200 instead of creating another.
 */
async function farmer() {
  const f = await registerFarmer();
  const { farmId } = await createFarmWithCrop(f.accessToken);
  return { token: f.accessToken, userId: f.user.id as string, farmId: farmId as string };
}

async function bookingBody(token: string, farmId: string) {
  const services = await request(app).get("/api/v1/services").set("Authorization", `Bearer ${token}`);
  const svc = services.body.data[0] as { id: string };
  return { farmId, serviceId: svc.id, scheduledFor: new Date(Date.now() + 86_400_000).toISOString(), areaBigha: 2 };
}

describe("PLT-12: bookings and procurement offers are idempotent", () => {
  it("a repeated booking with the same Idempotency-Key replays the first booking", async () => {
    const f = await farmer();
    const body = await bookingBody(f.token, f.farmId);
    const key = `bkg-${Date.now()}-retry`;
    const first = await request(app).post("/api/v1/bookings").set("Authorization", `Bearer ${f.token}`).set("Idempotency-Key", key).send(body);
    expect(first.status).toBe(201);
    const again = await request(app).post("/api/v1/bookings").set("Authorization", `Bearer ${f.token}`).set("Idempotency-Key", key).send(body);
    expect(again.status).toBe(200);
    expect(again.body.data.id).toBe(first.body.data.id);
    expect(await prisma.booking.count({ where: { userId: f.userId } })).toBe(1);
    // The replay is not a second booking: no second "booking received" notice.
    expect(await prisma.notification.count({ where: { userId: f.userId, type: "BOOKING" } })).toBe(1);
  });

  it("concurrent same-key bookings leave exactly one row", async () => {
    const f = await farmer();
    const body = { ...(await bookingBody(f.token, f.farmId)), clientRequestId: `bkg-${Date.now()}-race` };
    const results = await Promise.all(
      [0, 1, 2].map(() => request(app).post("/api/v1/bookings").set("Authorization", `Bearer ${f.token}`).send(body)),
    );
    for (const r of results) expect([200, 201]).toContain(r.status);
    expect(new Set(results.map((r) => r.body.data.id)).size).toBe(1);
    expect(await prisma.booking.count({ where: { userId: f.userId } })).toBe(1);
  });

  it("a repeated procurement offer with the same key replays the first offer", async () => {
    const f = await farmer();
    const body = { farmId: f.farmId, cropName: "Rice", quantityKg: 500, qualityGrade: "A", clientRequestId: `prc-${Date.now()}-retry` };
    const first = await request(app).post("/api/v1/procurement/offers").set("Authorization", `Bearer ${f.token}`).send(body);
    expect(first.status).toBe(201);
    const again = await request(app).post("/api/v1/procurement/offers").set("Authorization", `Bearer ${f.token}`).send(body);
    expect(again.status).toBe(200);
    expect(again.body.data.id).toBe(first.body.data.id);
    expect(await prisma.procurementOrder.count({ where: { userId: f.userId } })).toBe(1);
  });

  it("the same key from two accounts creates two independent rows", async () => {
    const a = await farmer();
    const b = await farmer();
    const key = `shared-${Date.now()}`;
    const ra = await request(app).post("/api/v1/procurement/offers").set("Authorization", `Bearer ${a.token}`)
      .send({ farmId: a.farmId, cropName: "Rice", quantityKg: 100, qualityGrade: "B", clientRequestId: key });
    const rb = await request(app).post("/api/v1/procurement/offers").set("Authorization", `Bearer ${b.token}`)
      .send({ farmId: b.farmId, cropName: "Rice", quantityKg: 100, qualityGrade: "B", clientRequestId: key });
    expect(ra.status).toBe(201);
    expect(rb.status).toBe(201);
    expect(ra.body.data.id).not.toBe(rb.body.data.id);
  });
});
