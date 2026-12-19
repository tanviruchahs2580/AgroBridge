import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
// @ts-expect-error — plain .mjs helper shared with the operator script; no declaration file.
import { scratchAdminUrl, databaseNameOf } from "../scripts/scratch-db-lib.mjs";

/**
 * PLT-2: the restore drill's disposable-target guard checked the SCRATCH host,
 * but the DROP/CREATE DATABASE ran over a maintenance connection built from the
 * SOURCE url. During a real drill the source is production: with a localhost
 * scratch database named like the production one, the guard passed and
 * `DROP DATABASE "<name>"` ran on the production server. The maintenance
 * connection now comes from the scratch url — the one the guard vetted — and
 * the database name no longer swallows a `?sslmode=…` query.
 */
describe("restore drill — destructive statements target the vetted scratch server", () => {
  it("the maintenance url keeps the scratch host, port, credentials and query", () => {
    const admin = new URL(scratchAdminUrl("postgresql://drill:dummy@localhost:5433/agrobridge?sslmode=disable"));
    expect([admin.hostname, admin.port, admin.username, admin.pathname, admin.search]).toEqual(["localhost", "5433", "drill", "/postgres", "?sslmode=disable"]);
  });

  it("the database name excludes the query string", () => {
    expect(databaseNameOf("postgresql://u@localhost/agrobridge?sslmode=require")).toBe("agrobridge");
    expect(databaseNameOf("postgresql://u@localhost:5433/scratch_db")).toBe("scratch_db");
  });

  it("the script never derives a maintenance connection from the source url", () => {
    const script = readFileSync(fileURLToPath(new URL("../scripts/backup-restore-rehearsal.mjs", import.meta.url)), "utf8");
    expect(script).not.toMatch(/srcUrl\.replace\(/);
    expect(script).toMatch(/scratchAdminUrl\(scratchUrl\)/);
  });
});
