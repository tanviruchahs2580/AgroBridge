import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";

// /ready pings the database on every call and sits outside the /api
// limiters; without its own budget it is a free amplification endpoint
// (and a standing load on the pool during an outage). 60/minute per
// address, enforced on the route itself.
describe("GET /ready rate limit", () => {
  it("answers within budget and refuses the 61st call in the minute", async () => {
    const readyApp = createApp();
    for (let i = 0; i < 60; i++) {
      const res = await request(readyApp).get("/ready");
      expect(res.status, `call ${i + 1}`).toBe(200);
    }
    const over = await request(readyApp).get("/ready");
    expect(over.status).toBe(429);
  }, 120_000);
});
