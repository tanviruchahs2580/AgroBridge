import { describe, expect, it } from "vitest";
import request from "supertest";
import { app, createUserWithRole } from "./helpers.js";
import { prisma } from "../src/infrastructure/database/prisma.js";

/**
 * DOM-14: the farm capability table (`ORG_MEMBER_CAPABILITIES`) says `write`
 * covers events and `read` covers seeing the farm. Three sibling handlers
 * disagreed with it:
 *   - `POST /farms/:id/events` answered 404 to every non-owner, including an
 *     org MEMBER/ADMIN who may already write plots and crop cycles (and whose
 *     crop-cycle create writes a PLANTING event as the author anyway);
 *   - `GET /farms` listed org farms only to CORPORATE/COOPERATIVE accounts,
 *     while `GET /farms/crops` and `GET /farms/:id` showed them to a member of
 *     any account role.
 * One rule now: events follow `write`, lists follow `read`.
 */
async function orgFarm() {
  const owner = await createUserWithRole("CORPORATE");
  const auth = { Authorization: `Bearer ${owner.accessToken}` };
  const org = await request(app).post("/api/v1/organizations").set(auth).send({ name: `Dom14 ${Date.now()}`, type: "COOPERATIVE" });
  expect(org.status).toBe(201);
  const orgId = org.body.data.id as string;
  const farm = await request(app)
    .post("/api/v1/farms")
    .set(auth)
    .send({ name: "Dom14 Farm", district: "Rangpur", lat: 25.9, lng: 89.1, totalAreaBigha: 5, organizationId: orgId });
  expect(farm.status).toBe(201);
  async function invite(role: "ADMIN" | "MEMBER" | "VIEWER") {
    const user = await createUserWithRole("FARMER");
    const res = await request(app).post(`/api/v1/organizations/${orgId}/members`).set(auth).send({ userId: user.userId, role });
    expect(res.status).toBe(201);
    return user;
  }
  return { owner, farmId: farm.body.data.id as string, invite };
}

describe("DOM-14: one capability rule across the farm routes", () => {
  it("an org MEMBER (write) may record a farm event, authored as themselves", async () => {
    const { farmId, invite } = await orgFarm();
    const member = await invite("MEMBER");
    const res = await request(app)
      .post(`/api/v1/farms/${farmId}/events`)
      .set("Authorization", `Bearer ${member.accessToken}`)
      .send({ type: "IRRIGATION", title: "Watered the plot" });
    expect(res.status).toBe(201);
    const stored = await prisma.farmEvent.findUniqueOrThrow({ where: { id: res.body.data.id } });
    expect(stored.actorId).toBe(member.userId);
    expect(stored.farmId).toBe(farmId);
  });

  it("an org VIEWER (read only) still gets 404 on event creation", async () => {
    const { farmId, invite } = await orgFarm();
    const viewer = await invite("VIEWER");
    const res = await request(app)
      .post(`/api/v1/farms/${farmId}/events`)
      .set("Authorization", `Bearer ${viewer.accessToken}`)
      .send({ type: "IRRIGATION", title: "Not allowed" });
    expect(res.status).toBe(404);
  });

  it("a FARMER-account org member sees the org farm in GET /farms, as GET /farms/crops already did", async () => {
    const { farmId, invite } = await orgFarm();
    const viewer = await invite("VIEWER");
    const res = await request(app).get("/api/v1/farms").set("Authorization", `Bearer ${viewer.accessToken}`);
    expect(res.status).toBe(200);
    const ids = (res.body.data as { id: string }[]).map((f) => f.id);
    expect(ids).toContain(farmId);
  });

  it("a stranger still sees neither the farm nor can write its events", async () => {
    const { farmId } = await orgFarm();
    const stranger = await createUserWithRole("FARMER");
    const list = await request(app).get("/api/v1/farms").set("Authorization", `Bearer ${stranger.accessToken}`);
    expect((list.body.data as { id: string }[]).map((f) => f.id)).not.toContain(farmId);
    const ev = await request(app)
      .post(`/api/v1/farms/${farmId}/events`)
      .set("Authorization", `Bearer ${stranger.accessToken}`)
      .send({ type: "IRRIGATION", title: "Stranger event" });
    expect(ev.status).toBe(404);
  });
});
