import { describe, expect, it } from "vitest";
import request from "supertest";
import { app, createUserWithRole } from "./helpers.js";
import { prisma } from "../src/lib/prisma.js";

describe("PATCH /auth/me — account with no farmer profile", () => {
  it("saves the district by creating the profile instead of failing", async () => {
    const staff = await createUserWithRole("FIELD_AGENT");
    // Accounts seeded or provisioned outside /auth/register have no profile row.
    await prisma.farmerProfile.deleteMany({ where: { userId: staff.userId } });

    const res = await request(app)
      .patch("/api/v1/auth/me")
      .set("Authorization", `Bearer ${staff.accessToken}`)
      .send({ fullName: "Field Agent", district: "রংপুর" });
    expect(res.status).toBe(200);
    expect(res.body.data.farmerProfile.district).toBe("রংপুর");

    // A second save updates the same row.
    const again = await request(app)
      .patch("/api/v1/auth/me")
      .set("Authorization", `Bearer ${staff.accessToken}`)
      .send({ district: "দিনাজপুর" });
    expect(again.status).toBe(200);
    expect(again.body.data.farmerProfile.district).toBe("দিনাজপুর");
    expect(await prisma.farmerProfile.count({ where: { userId: staff.userId } })).toBe(1);
  });
});
