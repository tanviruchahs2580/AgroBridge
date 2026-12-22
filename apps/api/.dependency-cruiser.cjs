/**
 * Module-boundary rules (mirrors tests/import-boundaries.test.ts as a graph
 * check; AGENTS.md §4 is the policy):
 * - a module's internals are private: cross-module imports go through the
 *   owning module's index.ts public entry only;
 * - routes.ts is an HTTP adapter: only the composition root (app.ts) and a
 *   module index may import it;
 * - shared layers (lib/, shared/, infrastructure/, config/) never import a
 *   module — that is how a re-export used to launder internals;
 * - no circular dependencies anywhere in src/.
 */
const fs = require("node:fs");
const path = require("node:path");

const modulesDir = path.join(__dirname, "src", "modules");
const moduleNames = fs
  .readdirSync(modulesDir, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name);

const crossModuleRules = [];
for (const from of moduleNames) {
  for (const to of moduleNames) {
    if (from === to) continue;
    crossModuleRules.push({
      name: `no-${from}-to-${to}-internals`,
      comment: `Import ${to} only through its index.ts public entry (AGENTS.md §4).`,
      severity: "error",
      from: { path: `^src/modules/${from}/` },
      to: { path: `^src/modules/${to}/`, pathNot: "index\\.ts$" },
    });
  }
}

module.exports = {
  forbidden: [
    ...crossModuleRules,
    {
      name: "routes-only-from-app-or-index",
      comment: "routes.ts is imported only by app.ts (composition root) or a module index.",
      severity: "error",
      from: { pathNot: ["^src/app\\.ts$", "^src/modules/[^/]+/index\\.ts$"] },
      to: { path: "^src/modules/[^/]+/routes\\.ts$" },
    },
    {
      name: "shared-layers-dont-import-modules",
      comment: "lib/, shared/, infrastructure/ and config/ must not import modules.",
      severity: "error",
      from: { path: "^src/(lib|shared|infrastructure|config)/" },
      to: { path: "^src/modules/" },
    },
    {
      name: "no-circular",
      comment: "Circular dependencies make module boundaries unenforceable.",
      severity: "error",
      from: {},
      to: { circular: true },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    tsConfig: { fileName: "tsconfig.json" },
  },
};
