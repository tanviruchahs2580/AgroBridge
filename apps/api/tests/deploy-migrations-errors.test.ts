import { describe, expect, it } from "vitest";
// @ts-expect-error -- plain-JS deploy script (no type declarations).
import { planBaseline } from "../scripts/deploy-migrations.mjs";

/**
 * PLT-13: the baseline probe swallowed every error. A wrong password or a
 * network failure read as "no migrations recorded, artifacts missing", and the
 * deploy then ran the init migration against a live database. Only a missing
 * `_prisma_migrations` table (42P01) may read as "nothing recorded".
 */
const probes = { m1: "probe-1", m2: "probe-2" };

function client(handler: (sql: string) => unknown) {
  return { $queryRawUnsafe: async (sql: string) => handler(sql) };
}

describe("PLT-13: deploy-migrations does not mistake errors for absence", () => {
  it("a connection error stops the plan instead of reading as 'not applied'", async () => {
    const c = client(() => {
      throw new Error("Can't reach database server at db:5432");
    });
    await expect(planBaseline(c, probes)).rejects.toThrow(/Can't reach database server/);
  });

  it("a failing artifact probe stops the plan", async () => {
    const c = client((sql) => {
      if (sql.includes("_prisma_migrations")) return [];
      throw Object.assign(new Error("permission denied for schema information_schema"), { meta: { code: "42501" } });
    });
    await expect(planBaseline(c, probes)).rejects.toThrow(/permission denied/);
  });

  it("a pre-baseline database (no _prisma_migrations table) probes artifacts", async () => {
    const c = client((sql) => {
      if (sql.includes("_prisma_migrations")) {
        throw Object.assign(new Error('relation "_prisma_migrations" does not exist'), { meta: { code: "42P01" } });
      }
      return [{ n: sql === "probe-1" ? 1 : 0 }];
    });
    await expect(planBaseline(c, probes)).resolves.toEqual({ resolve: ["m1"], recorded: [], missing: ["m2"] });
  });

  it("recorded migrations are not probed again", async () => {
    const seen: string[] = [];
    const c = client((sql) => {
      seen.push(sql);
      if (sql.includes("_prisma_migrations")) return [{ migration_name: "m1" }];
      return [{ n: 0 }];
    });
    await expect(planBaseline(c, probes)).resolves.toEqual({ resolve: [], recorded: ["m1"], missing: ["m2"] });
    expect(seen).not.toContain("probe-1");
  });
});
