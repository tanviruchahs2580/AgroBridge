import { describe, expect, it } from "vitest";
import request from "supertest";
import { app, createUserWithRole, registerFarmer } from "./helpers.js";
import { prisma } from "../src/infrastructure/database/prisma.js";

/**
 * DOM-3: linking a farm to an organisation could not be undone and members
 * could not leave. PATCH stripped organizationId, a FARMER member lacks
 * org:manage, and a removed member's farm stayed linked — so the remaining org
 * ADMINs kept read, write and delete over a non-member's farm.
 */
async function coopWithFarmer() {
  const admin = await createUserWithRole("COOPERATIVE");
  const farmer = await registerFarmer();
  const org = await prisma.organization.create({
    data: {
      name: `DOM-3 ${Date.now()}`,
      type: "COOPERATIVE",
      members: { create: [{ userId: admin.userId, role: "ADMIN" }, { userId: farmer.user.id, role: "MEMBER" }] },
    },
  });
  const farm = await prisma.farm.create({ data: { ownerId: farmer.user.id, organizationId: org.id, name: "Linked farm" } });
  return { admin, farmer, org, farm };
}

describe("farm unlink and organisation leave (DOM-3)", () => {
  it("the farm owner can unlink their farm with organizationId: null", async () => {
    const { farmer, farm } = await coopWithFarmer();
    const res = await request(app).patch(`/api/v1/farms/${farm.id}`).set("Authorization", `Bearer ${farmer.accessToken}`).send({ organizationId: null });
    expect(res.status).toBe(200);
    expect((await prisma.farm.findUniqueOrThrow({ where: { id: farm.id } })).organizationId).toBeNull();
  });

  it("an org admin cannot unlink someone else's farm through PATCH", async () => {
    const { admin, farm, org } = await coopWithFarmer();
    const res = await request(app).patch(`/api/v1/farms/${farm.id}`).set("Authorization", `Bearer ${admin.accessToken}`).send({ organizationId: null });
    expect(res.status).toBe(403);
    expect((await prisma.farm.findUniqueOrThrow({ where: { id: farm.id } })).organizationId).toBe(org.id);
  });

  it("a member can leave, which unlinks their farms; the org loses access", async () => {
    const { admin, farmer, org, farm } = await coopWithFarmer();
    const left = await request(app).post(`/api/v1/organizations/${org.id}/leave`).set("Authorization", `Bearer ${farmer.accessToken}`);
    expect(left.status).toBe(200);
    expect(await prisma.organizationMember.count({ where: { organizationId: org.id, userId: farmer.user.id } })).toBe(0);
    expect((await prisma.farm.findUniqueOrThrow({ where: { id: farm.id } })).organizationId).toBeNull();
    const peek = await request(app).get(`/api/v1/organizations/${org.id}/farms`).set("Authorization", `Bearer ${admin.accessToken}`);
    expect((peek.body.data as { id: string }[]).map((f) => f.id)).not.toContain(farm.id);
  });

  it("removing a member unlinks their farms too", async () => {
    const { admin, farmer, org, farm } = await coopWithFarmer();
    const res = await request(app).delete(`/api/v1/organizations/${org.id}/members/${farmer.user.id}`).set("Authorization", `Bearer ${admin.accessToken}`);
    expect(res.status).toBe(200);
    expect((await prisma.farm.findUniqueOrThrow({ where: { id: farm.id } })).organizationId).toBeNull();
  });

  it("the last admin cannot leave", async () => {
    const { admin, org } = await coopWithFarmer();
    const res = await request(app).post(`/api/v1/organizations/${org.id}/leave`).set("Authorization", `Bearer ${admin.accessToken}`);
    expect(res.status).toBe(409);
  });
});
