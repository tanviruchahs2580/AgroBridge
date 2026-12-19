/**
 * AI-8: a provider marked DOWN by one runtime failure must come back once a call succeeds.
 *
 * The AI gateway calls markDown("ai", …) on a production failure and nothing ever set the
 * provider back to HEALTHY, so one transient upstream error left the health metric (and the
 * alert keyed on it) at DOWN until the process restarted. Recovery clears only what a runtime
 * failure set: a configuration fault seeded at startup ("OPENAI_API_KEY missing") is not cured
 * by a successful call and must stay DOWN.
 */
import { afterEach, describe, expect, it } from "vitest";
import { getHealthRegistry, initHealthRegistry, markDown, markDegraded, markRecovered } from "../src/providers/health.js";

afterEach(() => initHealthRegistry());

describe("provider health recovers from runtime failures (AI-8)", () => {
  it("a success after a runtime DOWN returns the provider to HEALTHY", () => {
    markDown("ai", "upstream 502");
    expect(getHealthRegistry().ai?.status).toBe("DOWN");
    markRecovered("ai");
    expect(getHealthRegistry().ai?.status).toBe("HEALTHY");
    expect(getHealthRegistry().ai?.reason).toBeUndefined();
  });

  it("a success after a runtime DEGRADED returns the provider to HEALTHY", () => {
    markDegraded("weather", "slow upstream");
    markRecovered("weather");
    expect(getHealthRegistry().weather?.status).toBe("HEALTHY");
  });

  it("a provider that never failed at runtime keeps its startup status", () => {
    const before = getHealthRegistry().sms;
    markRecovered("sms");
    expect(getHealthRegistry().sms?.status).toBe(before?.status);
    expect(getHealthRegistry().sms?.reason).toBe(before?.reason);
  });

  it("recovery happens once: a second success does not rewrite the entry", () => {
    markDown("ai", "upstream 502");
    markRecovered("ai");
    const first = getHealthRegistry().ai?.lastCheckedAt;
    markRecovered("ai");
    expect(getHealthRegistry().ai?.lastCheckedAt).toBe(first);
  });
});
