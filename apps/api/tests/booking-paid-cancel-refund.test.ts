import { describe, expect, it } from "vitest";
import request from "supertest";
import { app, registerFarmer, getAdmin, createFarmWithCrop } from "./helpers.js";
import { prisma } from "../src/infrastructure/database/prisma.js";

/**
 * PAY-08: a PAID booking could be cancelled through the status route, and the
 * refund endpoint refused every BOOKING payment ("not supported yet"). The
 * buyer's money was then captured against a cancelled booking with no route to
 * give it back. Now:
 *  - the status route refuses to cancel a paid booking (the claim itself
 *    carries the predicate, so a payment that settles mid-request also wins);
 *  - a refund of a BOOKING payment cancels the open booking and marks it
 *    REFUNDED in the same transaction as the payment claim;
 *  - a refund of a payment that settled against an already-cancelled booking
 *    (the PAYMENT_NOT_PAYABLE reconciliation case) is accepted too.
 */
async function paidBooking() {
  const f = await registerFarmer();
  const farm = await createFarmWithCrop(f.accessToken);
  const services = await request(app).get("/api/v1/services").set("Authorization", `Bearer ${f.accessToken}`);
  const created = await request(app)
    .post("/api/v1/bookings")
    .set("Authorization", `Bearer ${f.accessToken}`)
    .send({ farmId: farm.farmId, serviceId: services.body.data[0].id, scheduledFor: new Date(Date.now() + 3 * 86400000).toISOString(), areaBigha: 1 });
  expect(created.status).toBe(201);
  const bookingId = created.body.data.id as string;
  const intent = await request(app)
    .post("/api/v1/payments/intent")
    .set("Authorization", `Bearer ${f.accessToken}`)
    .send({ purposeType: "BOOKING", purposeId: bookingId });
  expect(intent.status).toBe(201);
  const paymentId = intent.body.data.paymentId as string;
  const confirm = await request(app).post(`/api/v1/payments/${paymentId}/confirm`).set("Authorization", `Bearer ${f.accessToken}`);
  expect(confirm.status).toBe(200);
  return { f, bookingId, paymentId };
}

describe("PAY-08 — paid bookings are refunded, not silently cancelled", () => {
  it("the buyer cannot cancel a paid booking; nothing changes", async () => {
    const { f, bookingId } = await paidBooking();
    const cancel = await request(app)
      .post(`/api/v1/bookings/${bookingId}/status`)
      .set("Authorization", `Bearer ${f.accessToken}`)
      .send({ status: "CANCELLED", reason: "changed my mind" });
    // 409 like a paid order's cancel: the state, not the request, is the problem.
    expect(cancel.status).toBe(409);
    expect(cancel.body.error.message).toMatch(/paid/i);
    const booking = await prisma.booking.findUniqueOrThrow({ where: { id: bookingId } });
    expect([booking.status, booking.paymentStatus]).toEqual(["REQUESTED", "PAID"]);
  });

  it("a refund cancels the open booking and records it as refunded", async () => {
    const { bookingId, paymentId } = await paidBooking();
    const admin = await getAdmin();
    const refund = await request(app)
      .post(`/api/v1/payments/${paymentId}/refund`)
      .set("Authorization", `Bearer ${admin.accessToken}`)
      .send({ reason: "provider unavailable" });
    expect(refund.status).toBe(200);
    const booking = await prisma.booking.findUniqueOrThrow({ where: { id: bookingId } });
    expect([booking.status, booking.paymentStatus]).toEqual(["CANCELLED", "REFUNDED"]);
    expect(booking.cancelReason).toBe("provider unavailable");
    expect((await prisma.payment.findUniqueOrThrow({ where: { id: paymentId } })).status).toBe("REFUNDED");
  });

  it("a completed booking keeps its history: only the payment side is refunded", async () => {
    const { bookingId, paymentId } = await paidBooking();
    await prisma.booking.update({ where: { id: bookingId }, data: { status: "COMPLETED", completedAt: new Date() } });
    const admin = await getAdmin();
    const refund = await request(app)
      .post(`/api/v1/payments/${paymentId}/refund`)
      .set("Authorization", `Bearer ${admin.accessToken}`)
      .send({ reason: "service quality dispute" });
    expect(refund.status).toBe(200);
    const booking = await prisma.booking.findUniqueOrThrow({ where: { id: bookingId } });
    expect([booking.status, booking.paymentStatus]).toEqual(["COMPLETED", "REFUNDED"]);
  });

  it("money captured against an already-cancelled booking can be refunded", async () => {
    const { bookingId, paymentId } = await paidBooking();
    // The reconciliation shape: settlement found nothing payable, so the
    // booking is CANCELLED+UNPAID while the payment SUCCEEDED.
    await prisma.booking.update({ where: { id: bookingId }, data: { status: "CANCELLED", paymentStatus: "UNPAID" } });
    const admin = await getAdmin();
    const refund = await request(app)
      .post(`/api/v1/payments/${paymentId}/refund`)
      .set("Authorization", `Bearer ${admin.accessToken}`)
      .send({ reason: "captured after cancellation" });
    expect(refund.status).toBe(200);
    const booking = await prisma.booking.findUniqueOrThrow({ where: { id: bookingId } });
    expect([booking.status, booking.paymentStatus]).toEqual(["CANCELLED", "UNPAID"]);
    expect((await prisma.payment.findUniqueOrThrow({ where: { id: paymentId } })).status).toBe("REFUNDED");
  });
});
