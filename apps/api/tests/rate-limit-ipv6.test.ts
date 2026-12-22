import { describe, expect, it } from "vitest";
import type { Request } from "express";
import { ipKey } from "../src/middleware/rateLimitKeys.js";

// IPv6 clients can rotate addresses inside their /64 freely; a limiter
// keyed on the full address is therefore no limit at all. IP fallbacks key
// on the /56 prefix instead (express-rate-limit's ipKeyGenerator).

const reqWithIp = (ip: string) => ({ ip }) as unknown as Request;

describe("IP-keyed limiter bucket", () => {
  it("shares one bucket inside a /56 and separates different /56s", () => {
    expect(ipKey(reqWithIp("2001:db8:1:2::1"))).toBe(ipKey(reqWithIp("2001:db8:1:9::99")));
    expect(ipKey(reqWithIp("2001:db8:1::1"))).not.toBe(ipKey(reqWithIp("2001:db8:2::1")));
  });

  it("leaves IPv4 addresses whole", () => {
    expect(ipKey(reqWithIp("103.152.67.9"))).toBe("ip:103.152.67.9");
  });

  it("falls back to a shared unknown bucket without an address", () => {
    expect(ipKey(reqWithIp(undefined as unknown as string))).toBe("ip:unknown");
  });
});
