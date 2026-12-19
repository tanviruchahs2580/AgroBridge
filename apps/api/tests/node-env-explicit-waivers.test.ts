import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { devWaiversEnabled, internalErrorsExposed } from "../src/config/env.js";

/**
 * AUTH-12: `NODE_ENV` defaults to "development" when unset, and every rate
 * limiter skipped itself on `isDev` while the error handler returned raw 500
 * messages to the caller. A deployment that forgot NODE_ENV (the F-77
 * situation) therefore ran with no rate limiting at all. The waivers now need
 * NODE_ENV to be SET to development (or test); an unset NODE_ENV enforces.
 */
describe("AUTH-12: dev-only waivers need an explicit NODE_ENV", () => {
  it("limiters are waived only when NODE_ENV is explicitly development", () => {
    expect(devWaiversEnabled("development")).toBe(true);
    expect(devWaiversEnabled(undefined)).toBe(false);
    expect(devWaiversEnabled("")).toBe(false);
    expect(devWaiversEnabled("production")).toBe(false);
    expect(devWaiversEnabled("test")).toBe(false);
  });

  it("raw internal error messages need an explicit development or test NODE_ENV", () => {
    expect(internalErrorsExposed("development")).toBe(true);
    expect(internalErrorsExposed("test")).toBe(true);
    expect(internalErrorsExposed(undefined)).toBe(false);
    expect(internalErrorsExposed("production")).toBe(false);
  });

  it("no limiter or error path still keys off the defaulted isDev", () => {
    for (const file of ["src/app.ts", "src/modules/auth/routes.ts", "src/middleware/errorHandler.ts"]) {
      const src = readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
      expect(src, file).not.toMatch(/skip: \(\w*\) => isDev\b/);
      expect(src, file).not.toMatch(/\bisDev \|\|/);
    }
  });
});
