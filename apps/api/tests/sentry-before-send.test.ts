import { describe, expect, it } from "vitest";
import { redactSensitive } from "../src/shared/logging/redactSensitive.js";

// The error-reporting sink is not provisioned yet; this pins the redaction
// the `beforeSend` hook must apply so enabling it later cannot become a PII
// leak. Every sensitive field below must be gone, at any depth, while the
// diagnostic payload survives intact.

const SECRETS = ["01710000001", "Bearer abc.def.ghi", "refresh-secret-value", "access-secret-value", "hunter2", "25.900000"];

function sampleEvent() {
  return {
    message: "login failed",
    level: "error",
    extra: {
      phone: SECRETS[0],
      attempts: 3,
      nested: { latitude: "25.900000", note: "kept" },
    },
    request: {
      url: "/api/v1/auth/login",
      headers: { authorization: SECRETS[1], cookie: "ab_rt=x", "x-request-id": "rid-1" },
      data: { password: SECRETS[4], refreshToken: SECRETS[2], accessToken: SECRETS[3], phoneNumber: SECRETS[0] },
    },
    user: { id: "user-1", phone: SECRETS[0] },
    contexts: { geo: { lat: SECRETS[5], lng: SECRETS[5], city: "Rangpur" } },
    tags: ["auth"],
    list: [{ token: SECRETS[3] }, { keep: true }],
  };
}

describe("error-report redaction", () => {
  it("strips every sensitive field at any depth and keeps the rest", () => {
    const redacted = redactSensitive(sampleEvent()) as unknown as ReturnType<typeof sampleEvent>;
    const serialized = JSON.stringify(redacted);
    for (const secret of SECRETS) expect(serialized).not.toContain(secret);

    expect(redacted.message).toBe("login failed");
    expect(redacted.extra.attempts).toBe(3);
    expect(redacted.extra.nested).toEqual({ note: "kept" });
    expect(redacted.request.url).toBe("/api/v1/auth/login");
    expect(redacted.request.headers).toEqual({ "x-request-id": "rid-1" });
    expect(redacted.request.data).toEqual({});
    expect(redacted.user).toEqual({ id: "user-1" });
    expect(redacted.contexts.geo).toEqual({ city: "Rangpur" });
    expect(redacted.list).toEqual([{}, { keep: true }]);
  });

  it("passes primitives through untouched", () => {
    expect(redactSensitive("plain")).toBe("plain");
    expect(redactSensitive(42)).toBe(42);
    expect(redactSensitive(null)).toBeNull();
  });
});
