/**
 * PLT-4: .dockerignore patterns are anchored at the build-context root.
 *
 * Docker matches `*.db` against root-level paths only; a nested `apps/api/prisma/dev.db` is not
 * excluded by it. docker/web.Dockerfile copies apps/api/prisma and then the whole context, so a
 * developer's local SQLite files (password and refresh-token hashes), nested .env files and logs
 * reached the builder layer. Every pattern that keeps a secret-bearing or local-only file out of
 * the image must also exclude it at any depth.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const lines = readFileSync(resolve(__dirname, "../../../.dockerignore"), "utf8")
  .split("\n")
  .map((l) => l.trim())
  .filter((l) => l && !l.startsWith("#"));

const MUST_MATCH_AT_ANY_DEPTH = ["*.db", "*.db-journal", "*.sqlite", "*.sqlite3", ".env", ".env.*", "*.log", "*.apk"];

describe(".dockerignore excludes secret-bearing files at any depth (PLT-4)", () => {
  it.each(MUST_MATCH_AT_ANY_DEPTH)("%s has a **/ counterpart", (pattern) => {
    expect(lines).toContain(pattern);
    expect(lines).toContain(`**/${pattern}`);
  });

  it("the .env.example exception is re-included at any depth after its exclusions", () => {
    const exception = lines.lastIndexOf("!**/.env.example");
    expect(exception).toBeGreaterThan(lines.indexOf("**/.env.*"));
  });
});
