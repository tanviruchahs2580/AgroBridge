import { afterAll, describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * AI-11: prune-uploads.mjs always scanned `./uploads/disease`, while uploads are written under
 * UPLOAD_BASE_DIR when it is set (the serverless layout). With a base dir configured, the prune
 * walked the wrong directory (or none) and orphans under the real one were never removed. It now
 * resolves the directory the same way LocalStorageProvider does.
 */
const apiDir = fileURLToPath(new URL("..", import.meta.url));
const base = mkdtempSync(path.join(tmpdir(), "ab-prune-"));
afterAll(() => rmSync(base, { recursive: true, force: true }));

describe("prune-uploads honours UPLOAD_BASE_DIR (AI-11)", () => {
  it("removes an old unreferenced file under the configured base directory", () => {
    const disease = path.join(base, "disease");
    mkdirSync(disease, { recursive: true });
    const orphan = path.join(disease, `orphan-${Date.now()}.jpg`);
    writeFileSync(orphan, "x");
    const eightDaysAgo = new Date(Date.now() - 8 * 24 * 3600_000);
    utimesSync(orphan, eightDaysAgo, eightDaysAgo);

    const run = spawnSync(process.execPath, ["scripts/prune-uploads.mjs"], {
      cwd: apiDir,
      env: { ...process.env, UPLOAD_BASE_DIR: base },
      encoding: "utf8",
      timeout: 30_000,
    });
    expect(run.status, run.stderr).toBe(0);
    expect(run.stdout).toMatch(/deleted=1/);
    expect(existsSync(orphan)).toBe(false);
  });
});
