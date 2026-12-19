import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
// @ts-expect-error — plain .mjs helper shared with the operator scripts; no declaration file.
import { isDisposableHost } from "../scripts/scratch-db-lib.mjs";

/**
 * PLT-5: provision-postgres.mjs applies the migration chain and runs the demo seed (which
 * creates demo admin accounts) against whatever DATABASE_URL names. Pointed at production by a
 * stale shell variable, it would seed known demo credentials into the live database. It now
 * refuses any host that is not local unless PROVISION_HOST_ALLOW names it — the same rule the
 * restore drill uses for the database it drops.
 */
describe("disposable-host rule", () => {
  it("accepts local hosts by default", () => {
    for (const url of ["postgresql://u@localhost:5432/x", "postgresql://u@127.0.0.1/x", "postgresql://u@[::1]:5433/x"]) {
      expect(isDisposableHost(url), url).toBe(true);
    }
  });

  it("refuses a remote host unless it is named on the allow-list", () => {
    const url = "postgresql://u:dummy@ep-cool-name.ap-southeast-1.aws.neon.tech/agrobridge?sslmode=require";
    expect(isDisposableHost(url)).toBe(false);
    expect(isDisposableHost(url, "ep-cool-name\\.ap-southeast-1\\.aws\\.neon\\.tech")).toBe(true);
    expect(isDisposableHost("postgresql://u@db:5432/x", "db")).toBe(true);
  });
});

describe("provision-postgres.mjs refuses a non-disposable target (PLT-5)", () => {
  const script = fileURLToPath(new URL("../scripts/provision-postgres.mjs", import.meta.url));

  it("exits non-zero before running anything when DATABASE_URL names a remote host", () => {
    const run = spawnSync(process.execPath, [script], {
      env: { ...process.env, DATABASE_URL: "postgresql://u:p@prod-db.example.com:5432/agrobridge", PROVISION_HOST_ALLOW: "" },
      encoding: "utf8",
      timeout: 20_000,
    });
    expect(run.status).toBe(1);
    expect(run.stderr).toMatch(/REFUSED/);
    expect(run.stdout).not.toMatch(/prisma|migrat/i);
  });
});
