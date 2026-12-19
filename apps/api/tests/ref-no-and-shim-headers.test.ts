import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { refNo } from "../src/shared/utils/money.js";

// PAY-27: reference numbers are read by people in Bangladesh, so the date in
// them is the Asia/Dhaka calendar day, whatever the server's time zone (AGENTS.md §5).
describe("refNo date (PAY-27)", () => {
  afterEach(() => vi.useRealTimers());

  it("uses the Dhaka day when UTC is still on the previous day", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-11T20:30:00Z")); // 02:30 on 12 Dec in Dhaka
    expect(refNo("ORD")).toMatch(/^ORD-20261212-[0-9A-F]{8}$/);
  });

  it("uses the Dhaka day late in the Dhaka evening", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-31T17:59:00Z")); // 23:59 on 31 Dec in Dhaka
    expect(refNo("PAY")).toMatch(/^PAY-20261231-/);
  });
});

// PLT-14: every lib/* re-export shim's header names the module it re-exports.
describe("re-export shim headers (PLT-14)", () => {
  const dir = path.resolve(__dirname, "../src/lib");
  const shims = readdirSync(dir)
    .filter((f) => f.endsWith(".ts"))
    .map((f) => ({ f, src: readFileSync(path.join(dir, f), "utf8") }))
    .filter(({ src }) => src.startsWith("// Re-export shim"));

  it("finds the shims", () => expect(shims.length).toBeGreaterThan(0));

  it.each(shims.map((s) => [s.f, s.src]))("%s cites its real target", (_f, src) => {
    const cited = /canonical path:\s*(\S+)/.exec(src)?.[1];
    const target = /from "([^"]+)"/.exec(src)?.[1];
    expect(cited).toBe(target);
  });
});
