import { describe, expect, it } from "vitest";
import request from "supertest";
import { app, createFarmWithCrop, registerFarmer } from "./helpers.js";
import { prisma } from "../src/infrastructure/database/prisma.js";

/**
 * DOM-15: farm area and crop-stage rules could be broken.
 *  - The area check and the plot insert were separate statements, so two
 *    concurrent POST /plots both passed and together exceeded the farm.
 *  - PATCH /farms/:id could shrink totalAreaBigha below the plots it holds.
 *  - The lifecycle comment said "forward-only", but an ACTIVE cycle's stage
 *    could go from HARVEST back to SEED.
 */
async function farmOf(token: string, totalAreaBigha: number) {
  const res = await request(app).post("/api/v1/farms").set("Authorization", `Bearer ${token}`).send({ name: "DOM-15 farm", totalAreaBigha });
  expect(res.status).toBe(201);
  return res.body.data.id as string;
}

describe("farm area and crop-stage rules (DOM-15)", () => {
  it("concurrent plots cannot together exceed the farm's area", async () => {
    const f = await registerFarmer();
    const farmId = await farmOf(f.accessToken, 10);
    const post = (name: string) =>
      request(app).post(`/api/v1/farms/${farmId}/plots`).set("Authorization", `Bearer ${f.accessToken}`).send({ name, areaBigha: 6 });
    const results = await Promise.all([post("A"), post("B"), post("C")]);
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    const total = await prisma.plot.aggregate({ where: { farmId }, _sum: { areaBigha: true } });
    expect(total._sum.areaBigha).toBe(6);
  });

  it("a farm cannot shrink below the area of its plots", async () => {
    const f = await registerFarmer();
    const farmId = await farmOf(f.accessToken, 10);
    const plot = await request(app).post(`/api/v1/farms/${farmId}/plots`).set("Authorization", `Bearer ${f.accessToken}`).send({ name: "P", areaBigha: 8 });
    expect(plot.status).toBe(201);
    const shrink = await request(app).patch(`/api/v1/farms/${farmId}`).set("Authorization", `Bearer ${f.accessToken}`).send({ totalAreaBigha: 5 });
    expect(shrink.status).toBe(400);
    const fine = await request(app).patch(`/api/v1/farms/${farmId}`).set("Authorization", `Bearer ${f.accessToken}`).send({ totalAreaBigha: 8 });
    expect(fine.status).toBe(200);
  });

  it("an active crop cycle's stage moves forward only", async () => {
    const f = await registerFarmer();
    const { cropId } = await createFarmWithCrop(f.accessToken);
    const patch = (stage: string) =>
      request(app).patch(`/api/v1/farms/crops/${cropId}`).set("Authorization", `Bearer ${f.accessToken}`).send({ stage });
    expect((await patch("FLOWERING")).status).toBe(200);
    expect((await patch("HARVEST")).status).toBe(200);
    const back = await patch("SEED");
    expect(back.status).toBe(409);
    expect((await prisma.cropCycle.findUniqueOrThrow({ where: { id: cropId } })).stage).toBe("HARVEST");
  });
});
