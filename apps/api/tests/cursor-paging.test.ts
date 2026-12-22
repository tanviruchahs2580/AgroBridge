import { describe, expect, it } from "vitest";
import request from "supertest";
import { app, createUserWithRole } from "./helpers.js";
import { prisma } from "../src/infrastructure/database/prisma.js";
import { FARM_LIST_CAPS } from "../src/modules/farms/routes.js";

/**
 * DOM-13: the farm list caps bound one response, and the comment promised that
 * callers "get more" from the dedicated endpoints — but those endpoints had the
 * same cap and no paging, so plot 51, event 101 and notification 101 could be
 * written and never read back. Each list now pages with `?cursor=<id>`; the
 * next cursor travels in the `X-Next-Cursor` header so the body shapes (and the
 * response contract) are unchanged.
 */
async function collect(path: string, token: string, pick: (body: unknown) => { id: string }[]) {
  const seen: string[] = [];
  let cursor: string | undefined;
  for (let guard = 0; guard < 20; guard += 1) {
    const url = cursor ? `${path}${path.includes("?") ? "&" : "?"}cursor=${cursor}` : path;
    const res = await request(app).get(url).set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    seen.push(...pick(res.body.data).map((r) => r.id));
    cursor = res.headers["x-next-cursor"] as string | undefined;
    if (!cursor) break;
  }
  return seen;
}

async function farmFor(token: string) {
  const res = await request(app)
    .post("/api/v1/farms")
    .set("Authorization", `Bearer ${token}`)
    .send({ name: "Paging Farm", district: "Bogura", lat: 24.8, lng: 89.3, totalAreaBigha: 1000 });
  expect(res.status).toBe(201);
  return res.body.data.id as string;
}

describe("DOM-13: capped lists page with a cursor", () => {
  it("every plot past the cap is reachable through GET /farms/:id/plots", async () => {
    const u = await createUserWithRole("FARMER");
    const farmId = await farmFor(u.accessToken);
    const total = FARM_LIST_CAPS.plotsPerFarm + 7;
    const base = Date.now();
    await prisma.plot.createMany({
      data: Array.from({ length: total }, (_, i) => ({ farmId, name: `P${i}`, areaBigha: 1, createdAt: new Date(base + i * 1000) })),
    });
    const ids = await collect(`/api/v1/farms/${farmId}/plots`, u.accessToken, (b) => b as { id: string }[]);
    expect(ids).toHaveLength(total);
    expect(new Set(ids).size).toBe(total);
  });

  it("every event is reachable through GET /farms/:id/events, newest first", async () => {
    const u = await createUserWithRole("FARMER");
    const farmId = await farmFor(u.accessToken);
    const total = FARM_LIST_CAPS.eventsPerRequest + 5;
    const base = Date.now();
    await prisma.farmEvent.createMany({
      data: Array.from({ length: total }, (_, i) => ({
        farmId,
        actorId: u.userId,
        type: "OTHER",
        title: `E${i}`,
        // Pairs share a timestamp: the id tie-break must keep the order total.
        occurredAt: new Date(base - Math.floor(i / 2) * 1000),
      })),
    });
    const ids = await collect(`/api/v1/farms/${farmId}/events?limit=${FARM_LIST_CAPS.eventsPerRequest}`, u.accessToken, (b) => b as { id: string }[]);
    expect(ids).toHaveLength(total);
    expect(new Set(ids).size).toBe(total);
  });

  it("every notification is reachable through GET /notifications", async () => {
    const u = await createUserWithRole("FARMER");
    const total = 112;
    await prisma.notification.createMany({
      data: Array.from({ length: total }, (_, i) => ({ userId: u.userId, type: "SYSTEM", title: `N${i}`, body: "b", category: "INFO" })),
    });
    const ids = await collect("/api/v1/notifications", u.accessToken, (b) => (b as { items: { id: string }[] }).items);
    expect(ids.length).toBeGreaterThanOrEqual(total);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("a cursor from another tenant's list is rejected, not used as an anchor", async () => {
    const a = await createUserWithRole("FARMER");
    const b = await createUserWithRole("FARMER");
    const farmA = await farmFor(a.accessToken);
    const farmB = await farmFor(b.accessToken);
    const plotB = await prisma.plot.create({ data: { farmId: farmB, name: "B", areaBigha: 1 } });
    const res = await request(app).get(`/api/v1/farms/${farmA}/plots?cursor=${plotB.id}`).set("Authorization", `Bearer ${a.accessToken}`);
    expect(res.status).toBe(400);
  });
});
