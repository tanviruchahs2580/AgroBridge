import { describe, expect, it } from "vitest";
import request from "supertest";
import { app } from "./helpers.js";

/**
 * AUTH-11: the body parsers raise client errors the handler did not know
 * (unsupported charset or content encoding, an aborted upload, too many form
 * parameters). Each carries its own 4xx status and `expose: true`, but the
 * handler only recognised parse failures and oversize bodies, so everything
 * else became a 500 with an "unhandled error" log line — an alert on the
 * client's mistake. Client errors now keep their status; server faults stay 500.
 */
describe("error handler — body-parser client errors keep their 4xx", () => {
  it("an unsupported JSON charset is 415, not 500", async () => {
    const res = await request(app)
      .post("/api/v1/auth/login")
      .set("Content-Type", "application/json; charset=latin2")
      .send(JSON.stringify({ phone: "01710000001", password: "x" }));
    expect(res.status).toBe(415);
    expect(res.body.ok).toBe(false);
    expect(res.body.error.code).toBe("UNSUPPORTED_MEDIA_TYPE");
  });

  it("an unsupported content encoding is 415, not 500", async () => {
    const res = await request(app)
      .post("/api/v1/auth/login")
      .set("Content-Type", "application/json")
      .set("Content-Encoding", "x-unknown")
      .send(JSON.stringify({ phone: "01710000001", password: "x" }));
    expect(res.status).toBe(415);
    expect(res.body.error.code).toBe("UNSUPPORTED_MEDIA_TYPE");
  });

  it("malformed JSON keeps its existing 400 INVALID_JSON", async () => {
    const res = await request(app).post("/api/v1/auth/login").set("Content-Type", "application/json").send("{not json");
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("INVALID_JSON");
  });
});
