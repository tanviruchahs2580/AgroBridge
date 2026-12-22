import { describe, expect, it } from "vitest";
import request from "supertest";
import { app, createUserWithRole, getAdmin, registerFarmer } from "./helpers.js";
import { prisma } from "../src/infrastructure/database/prisma.js";
import { ORG_LIST_CAPS } from "../src/modules/organizations/routes.js";

/**
 * DOM-6 / DOM-8 / DOM-9: reads and writes whose size the caller controls.
 *  - analytics props had no cap on the number or length of keys, so one
 *    authenticated client could write arbitrarily wide rows;
 *  - the admin summary grouped events by their raw `createdAt`, which is one
 *    group per event: the read grew with traffic and `activeDaysSample`
 *    counted timestamps, not days;
 *  - GET /organizations and GET /organizations/:id/farms returned every row,
 *    and the farm list loaded every member of the organisation to check one.
 */
describe("analytics props are bounded (DOM-6)", () => {
  it("refuses more than 20 keys and keys longer than 40 characters", async () => {
    const f = await registerFarmer();
    const wide = Object.fromEntries(Array.from({ length: 21 }, (_, i) => [`k${i}`, i]));
    const tooWide = await request(app)
      .post("/api/v1/analytics/events")
      .set("Authorization", `Bearer ${f.accessToken}`)
      .send({ events: [{ name: "probe_event", props: wide }] });
    expect(tooWide.status).toBe(400);

    const longKey = await request(app)
      .post("/api/v1/analytics/events")
      .set("Authorization", `Bearer ${f.accessToken}`)
      .send({ events: [{ name: "probe_event", props: { ["k".repeat(41)]: 1 } }] });
    expect(longKey.status).toBe(400);

    const fine = await request(app)
      .post("/api/v1/analytics/events")
      .set("Authorization", `Bearer ${f.accessToken}`)
      .send({ events: [{ name: "probe_event", props: Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`k${i}`, i])) }] });
    expect(fine.status).toBe(202);
  });
});

describe("admin analytics summary counts days, not timestamps (DOM-8)", () => {
  it("many events today make one active day", async () => {
    const f = await registerFarmer();
    const now = Date.now();
    await prisma.analyticsEvent.createMany({
      data: Array.from({ length: 30 }, (_, i) => ({ name: "dom8_probe", userId: f.user.id, createdAt: new Date(now - i * 1000) })),
    });
    const admin = await getAdmin();
    const res = await request(app).get("/api/v1/admin/analytics/summary").set("Authorization", `Bearer ${admin.accessToken}`);
    expect(res.status).toBe(200);
    expect(res.body.data.activeDaysSample).toBeGreaterThanOrEqual(1);
    expect(res.body.data.activeDaysSample).toBeLessThanOrEqual(8);
  });
});

describe("organisation lists are capped (DOM-9)", () => {
  it("GET /organizations/:id/farms returns at most farmsPerOrg rows", async () => {
    const coop = await createUserWithRole("COOPERATIVE");
    const org = await prisma.organization.create({
      data: { name: "DOM-9 coop", type: "COOPERATIVE", members: { create: { userId: coop.userId, role: "ADMIN" } } },
    });
    await prisma.farm.createMany({
      data: Array.from({ length: ORG_LIST_CAPS.farmsPerOrg + 3 }, (_, i) => ({ ownerId: coop.userId, organizationId: org.id, name: `F${i}` })),
    });
    const res = await request(app).get(`/api/v1/organizations/${org.id}/farms`).set("Authorization", `Bearer ${coop.accessToken}`);
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(ORG_LIST_CAPS.farmsPerOrg);
  });

  it("a non-member is still refused (404 since DOM-16: no existence oracle)", async () => {
    const coop = await createUserWithRole("COOPERATIVE");
    const outsider = await createUserWithRole("COOPERATIVE");
    const org = await prisma.organization.create({
      data: { name: "DOM-9 closed", type: "COOPERATIVE", members: { create: { userId: coop.userId } } },
    });
    const res = await request(app).get(`/api/v1/organizations/${org.id}/farms`).set("Authorization", `Bearer ${outsider.accessToken}`);
    expect(res.status).toBe(404);
  });

  it("GET /organizations returns at most orgsPerList rows", async () => {
    const admin = await getAdmin();
    const existing = await prisma.organization.count();
    const need = Math.max(0, ORG_LIST_CAPS.orgsPerList + 1 - existing);
    if (need > 0) {
      await prisma.organization.createMany({ data: Array.from({ length: need }, (_, i) => ({ name: `DOM-9 bulk ${i}`, type: "NGO" })) });
    }
    const res = await request(app).get("/api/v1/organizations").set("Authorization", `Bearer ${admin.accessToken}`);
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(ORG_LIST_CAPS.orgsPerList);
  });
});
