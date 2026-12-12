import { describe, expect, it } from "vitest";
import request from "supertest";
import { app, createUserWithRole } from "./helpers.js";

/**
 * DOM-16: organisation membership gaps.
 *  - The only ADMIN could be removed (or remove themself), leaving an
 *    organisation nobody but a platform admin can manage.
 *  - A non-member got 403 for an organisation that exists and 404 for one that
 *    does not, so any org:read caller could probe which ids exist.
 */
async function orgOf(owner: { accessToken: string }) {
  const res = await request(app).post("/api/v1/organizations").set("Authorization", `Bearer ${owner.accessToken}`).send({ name: `DOM-16 ${Date.now()}`, type: "COOPERATIVE" });
  expect(res.status).toBe(201);
  return res.body.data.id as string;
}

describe("organisation membership guards (DOM-16)", () => {
  it("the last ADMIN cannot be removed; with a second admin it can", async () => {
    const owner = await createUserWithRole("COOPERATIVE");
    const orgId = await orgOf(owner);
    const alone = await request(app).delete(`/api/v1/organizations/${orgId}/members/${owner.userId}`).set("Authorization", `Bearer ${owner.accessToken}`);
    expect(alone.status).toBe(409);

    const second = await createUserWithRole("COOPERATIVE");
    const added = await request(app)
      .post(`/api/v1/organizations/${orgId}/members`)
      .set("Authorization", `Bearer ${owner.accessToken}`)
      .send({ userId: second.userId, role: "ADMIN" });
    expect(added.status).toBe(201);
    const removed = await request(app).delete(`/api/v1/organizations/${orgId}/members/${owner.userId}`).set("Authorization", `Bearer ${owner.accessToken}`);
    expect(removed.status).toBe(200);
  });

  it("a non-member cannot tell an existing organisation from a missing one", async () => {
    const owner = await createUserWithRole("COOPERATIVE");
    const outsider = await createUserWithRole("COOPERATIVE");
    const orgId = await orgOf(owner);
    for (const path of ["", "/farms"]) {
      const real = await request(app).get(`/api/v1/organizations/${orgId}${path}`).set("Authorization", `Bearer ${outsider.accessToken}`);
      const fake = await request(app).get(`/api/v1/organizations/nonexistent-org-id${path}`).set("Authorization", `Bearer ${outsider.accessToken}`);
      expect(real.status).toBe(404);
      expect(real.body.error.code).toBe(fake.body.error.code);
      expect(real.body.error.message).toBe(fake.body.error.message);
    }
    const add = await request(app)
      .post(`/api/v1/organizations/${orgId}/members`)
      .set("Authorization", `Bearer ${outsider.accessToken}`)
      .send({ userId: outsider.userId, role: "ADMIN" });
    expect(add.status).toBe(404);
  });
});
