import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Architecture ratchet (ARC-01 / WP-16): `routes.ts` is the HTTP adapter of a
 * module — parse, authorise, call a use case, shape the response. Data access
 * and business rules belong in the module's service/settlement files, where
 * they can be called without an Express request and tested without supertest.
 *
 * The codebase predates that split, so this is a ratchet, not a ban: each
 * routes.ts may make at most as many direct `prisma.` calls as it made when
 * the gate landed. A new file starts at zero. When an extraction lowers a
 * file's count, the budget below must be lowered to match in the same change —
 * the test fails until it is — so the ceiling only ever moves down.
 *
 * `tx.` calls inside a transaction callback are not counted: moving a whole
 * transaction into a service is the unit of extraction, and counting its
 * statements would reward splitting one transaction into many.
 */
const BUDGET: Record<string, number> = {
  admin: 24,
  aiagent: 6,
  analytics: 2,
  auth: 25,
  disease: 0,
  farms: 27,
  marketplace: 20,
  notifications: 10,
  ops: 1,
  organizations: 11,
  payments: 28,
  procurement: 6,
  services: 20,
  weather: 0,
};

const modulesDir = fileURLToPath(new URL("../src/modules", import.meta.url));

function directPrismaCalls(source: string): number {
  return source.match(/\bprisma\.[A-Za-z$]/g)?.length ?? 0;
}

describe("route data-access ratchet", () => {
  const modules = readdirSync(modulesDir).filter((m) => existsSync(join(modulesDir, m, "routes.ts")));

  it.each(modules)("modules/%s/routes.ts stays within its direct-Prisma budget", (mod) => {
    const count = directPrismaCalls(readFileSync(join(modulesDir, mod, "routes.ts"), "utf8"));
    const budget = BUDGET[mod] ?? 0;
    expect(count, `modules/${mod}/routes.ts makes ${count} direct prisma calls; budget ${budget}. Move data access into the module's service.`).toBeLessThanOrEqual(budget);
    expect(count, `modules/${mod}/routes.ts is down to ${count}; lower its budget in this test to ${count} so the ratchet holds.`).toBe(budget);
  });

  it("every budget names a module that still has a routes.ts", () => {
    expect(Object.keys(BUDGET).filter((m) => !modules.includes(m))).toEqual([]);
  });
});

describe("authentication runs once per request", () => {
  // requireAuth re-reads the user's status and role from the database on every
  // call (immediate revocation), so a route that repeats it on a router which
  // already applies it file-wide pays two user reads per request for nothing.
  const files = readdirSync(modulesDir)
    .map((m) => join(modulesDir, m, "routes.ts"))
    .filter((f) => existsSync(f));

  it.each(files)("%s does not repeat requireAuth under a router-wide requireAuth", (file) => {
    const source = readFileSync(file, "utf8");
    const routersWithAuth = [...source.matchAll(/(\w+)\.use\(\s*requireAuth\s*\)/g)].map((m) => m[1]);
    const repeats = routersWithAuth.flatMap((router) =>
      [...source.matchAll(new RegExp(`${router}\\.(get|post|put|patch|delete)\\(\\s*["'\`][^"'\`]*["'\`]\\s*,\\s*requireAuth\\b`, "g"))].map(
        (m) => `${router}.${m[1]}`,
      ),
    );
    expect(repeats).toEqual([]);
  });
});
