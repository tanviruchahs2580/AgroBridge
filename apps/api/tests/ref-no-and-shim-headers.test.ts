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

// The lib/* re-export shims were removed when imports moved to their
// canonical paths; this pins that no shim (or laundering re-export) creeps
// back — the boundary is now also enforced by dependency-cruiser in CI.
describe("no lib re-export shims remain", () => {
  const dir = path.resolve(__dirname, "../src/lib");
  const shims = readdirSync(dir)
    .filter((f) => f.endsWith(".ts"))
    .map((f) => ({ f, src: readFileSync(path.join(dir, f), "utf8") }))
    .filter(({ src }) => src.startsWith("// Re-export shim"));

  it("finds no shims under src/lib", () => expect(shims).toEqual([]));

  it("the canonical money module lives under shared/utils", () => {
    const canonical = path.resolve(__dirname, "../src/shared/utils/money.ts");
    expect(readFileSync(canonical, "utf8")).toContain("export function refNo");
  });
});
