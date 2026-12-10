import { describe, expect, it } from "vitest";
import request from "supertest";
import { app, registerFarmer, createFarmWithCrop, createUserWithRole } from "./helpers.js";
import { prisma } from "../src/lib/prisma.js";

/**
 * BE-10: ServiceProvider is one row per service, so a provider account can hold
 * several profiles. The status route used `findFirst` on the non-unique userId
 * and 404'd bookings assigned to whichever profile it did not pick.
 */
describe("booking status — provider with several profiles", () => {
  async function servicesFor(token: string) {
    const res = await request(app).get("/api/v1/services").set("Authorization", `Bearer ${token}`);
    return res.body.data as { id: string; code: string }[];
  }

  it("progresses a booking assigned to any of the caller's profiles", async () => {
    const f = await registerFarmer();
    const sp = await createUserWithRole("SERVICE_PROVIDER");
    const all = await servicesFor(f.accessToken);
    expect(all.length).toBeGreaterThanOrEqual(2);
    const first = all[0];
    const second = all[1];
    if (!first || !second) throw new Error("seed needs two services");

    // Profile on the first service is created first, so an unordered findFirst
    // would usually return it; the booking goes to the second profile.
    await prisma.serviceProvider.create({ data: { serviceId: first.id, userId: sp.userId, name: `SP first ${Date.now()}` } });
    const secondProfile = await prisma.serviceProvider.create({ data: { serviceId: second.id, userId: sp.userId, name: `SP second ${Date.now()}` } });

    const { farmId } = await createFarmWithCrop(f.accessToken);
    const booking = await request(app)
      .post("/api/v1/bookings")
      .set("Authorization", `Bearer ${f.accessToken}`)
      .send({ farmId, serviceId: second.id, providerId: secondProfile.id, scheduledFor: new Date(Date.now() + 2 * 86_400_000).toISOString(), areaBigha: 1 });
    expect(booking.status).toBe(201);

    const started = await request(app)
      .post(`/api/v1/bookings/${booking.body.data.id}/status`)
      .set("Authorization", `Bearer ${sp.accessToken}`)
      .send({ status: "IN_PROGRESS" });
    expect(started.status).toBe(200);
    expect(started.body.data.status).toBe("IN_PROGRESS");
  });

  it("a provider's own customer booking can be cancelled but not progressed by them", async () => {
    const f = await registerFarmer();
    const sp = await createUserWithRole("SERVICE_PROVIDER");
    const svc = (await servicesFor(f.accessToken))[0];
    if (!svc) throw new Error("seed needs a service");
    const otherProvider = await createUserWithRole("SERVICE_PROVIDER");
    const assigned = await prisma.serviceProvider.create({ data: { serviceId: svc.id, userId: otherProvider.userId, name: `Other ${Date.now()}` } });
    const { farmId } = await createFarmWithCrop(f.accessToken);

    // The provider is the buyer here (booked through another provider).
    const own = await prisma.booking.create({
      data: {
        userId: sp.userId,
        farmId,
        serviceId: svc.id,
        providerId: assigned.id,
        scheduledFor: new Date(Date.now() + 2 * 86_400_000),
        areaBigha: 1,
        bookingNo: `BK-T-${Date.now()}`,
        estimatedPricePaisa: 10_000,
        status: "ASSIGNED",
      },
    });

    const progress = await request(app)
      .post(`/api/v1/bookings/${own.id}/status`)
      .set("Authorization", `Bearer ${sp.accessToken}`)
      .send({ status: "COMPLETED" });
    expect(progress.status).toBe(403);

    const cancel = await request(app)
      .post(`/api/v1/bookings/${own.id}/status`)
      .set("Authorization", `Bearer ${sp.accessToken}`)
      .send({ status: "CANCELLED" });
    expect(cancel.status).toBe(200);
    expect(cancel.body.data.status).toBe("CANCELLED");
  });
});
