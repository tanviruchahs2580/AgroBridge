import { describe, it, expect } from "vitest";
import request from "supertest";
import { app, getAdmin, registerFarmer } from "./helpers.js";
import { prisma } from "../src/lib/prisma.js";
import { dhakaDayStart } from "../src/shared/utils/dhakaMonth.js";

/**
 * BE-08: the summary used to group by the millisecond `createdAt`, so it read one
 * row per event and reported "distinct timestamps". It now counts distinct
 * signed-in users per Asia/Dhaka day.
 */
describe("GET /admin/analytics/summary — daily active users", () => {
  async function summary() {
    const admin = await getAdmin();
    const res = await request(app)
      .get("/api/v1/admin/analytics/summary")
      .set("Authorization", `Bearer ${admin.accessToken}`);
    expect(res.status).toBe(200);
    return res.body.data as {
      activeDaysSample: number;
      dailyActiveUsers: { day: string; users: number }[];
    };
  }

  it("counts each user once per Dhaka day, however many events they send", async () => {
    // Three days ago at noon Dhaka, well inside the seven-day window.
    const target = new Date(dhakaDayStart().getTime() - 3 * 86_400_000 + 6 * 3_600_000);
    const targetDay = new Date(target.getTime() + 6 * 3_600_000).toISOString().slice(0, 10);

    const before = await summary();
    const beforeUsers = before.dailyActiveUsers.find((d) => d.day === targetDay)?.users ?? 0;

    const a = await registerFarmer();
    const b = await registerFarmer();
    await prisma.analyticsEvent.createMany({
      data: [
        ...Array.from({ length: 5 }, (_, i) => ({ name: "screen_view", userId: a.user.id, createdAt: new Date(target.getTime() + i) })),
        { name: "screen_view", userId: b.user.id, createdAt: target },
        { name: "screen_view", userId: null, createdAt: target },
      ],
    });

    const after = await summary();
    expect(after.dailyActiveUsers).toHaveLength(7);
    expect(after.dailyActiveUsers.map((d) => d.day)).toEqual([...after.dailyActiveUsers.map((d) => d.day)].sort());
    const afterUsers = after.dailyActiveUsers.find((d) => d.day === targetDay)?.users ?? 0;
    // Two distinct users, not seven events; the anonymous event is not counted.
    expect(afterUsers - beforeUsers).toBe(2);
    expect(after.activeDaysSample).toBe(after.dailyActiveUsers.filter((d) => d.users > 0).length);
  });

  it("dhakaDayStart is 18:00Z on the previous UTC day", () => {
    expect(dhakaDayStart(new Date("2026-03-02T17:59:00Z")).toISOString()).toBe("2026-03-01T18:00:00.000Z");
    expect(dhakaDayStart(new Date("2026-03-02T18:00:00Z")).toISOString()).toBe("2026-03-02T18:00:00.000Z");
  });
});
