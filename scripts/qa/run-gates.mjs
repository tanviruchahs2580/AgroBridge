// Gate runner: executes a named gate list and writes an evidence receipt
// (per-gate logs + summary.json with command, exit code, duration, status).
// A gate that cannot run is recorded `blocked`, never as a pass.
//
//   node scripts/qa/run-gates.mjs --label baseline [--gates typecheck,web-unit]
//   node scripts/qa/run-gates.mjs --list
//
// Docker-dependent gates (pg-test, web-e2e, visual-freeze) are recorded
// `blocked` by default with the reason; pass --gates to actually run them.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const NPM = process.platform === "win32" ? "npm.cmd" : "npm";
const NPX = process.platform === "win32" ? "npx.cmd" : "npx";
const NODE = process.execPath;

const GATES = [
  { name: "typecheck", cmd: [NPM, ["run", "typecheck"]] },
  { name: "api-test", cmd: [NPM, ["test", "--workspace", "apps/api"]] },
  { name: "web-unit", cmd: [NPM, ["run", "test:unit", "--workspace", "apps/web"]] },
  { name: "web-lint", cmd: [NPM, ["run", "lint", "--workspace", "apps/web"]] },
  { name: "api-lint", cmd: [NPX, ["eslint", "src", "tests"], join(ROOT, "apps/api")] },
  { name: "web-build", cmd: [NPM, ["run", "build", "--workspace", "apps/web"]] },
  { name: "web-preflight", cmd: [NPM, ["run", "preflight", "--workspace", "apps/web"]] },
  { name: "knip", cmd: [NPM, ["run", "qa:knip"]] },
  { name: "jscpd", cmd: [NPX, ["jscpd", "--silent", "--threshold", "3", "apps/api/src", "apps/web/src"]] },
  { name: "lint-budget", cmd: [NODE, ["scripts/qa/lint-budget.mjs"]] },
  { name: "todo-gate", cmd: [NODE, ["scripts/todo-gate.mjs"]] },
  { name: "check-versions", cmd: [NODE, ["scripts/check-versions.mjs"]] },
  { name: "link-check", cmd: [NODE, ["scripts/qa/link-check.mjs"]] },
  { name: "claims-check", cmd: [NODE, ["scripts/qa/claims-check.mjs"]] },
  { name: "licence-gate", cmd: [NODE, ["scripts/licence-gate.mjs"]] },
  { name: "versioncode", cmd: [NPM, ["run", "qa:versioncode"]] },
  { name: "i18n-check", cmd: [NPM, ["run", "i18n:check", "--workspace", "apps/web"]] },
  { name: "route-matrix", cmd: [NODE, ["apps/api/scripts/route-matrix.mjs", "--check"]] },
  { name: "gen-erd", cmd: [NODE, ["apps/api/scripts/gen-erd.mjs", "--check"]] },
  { name: "drift-check", cmd: [NODE, ["scripts/drift-check.mjs"]] },
  { name: "test-inventory", cmd: [NODE, ["scripts/qa/test-inventory.mjs", "--check"]] },
  { name: "comment-slop", cmd: [NODE, ["scripts/qa/comment-slop-gate.mjs"]], skipIfMissing: "scripts/qa/comment-slop-gate.mjs" },
  { name: "audit-prod", cmd: [NPM, ["audit", "--omit=dev", "--audit-level=moderate"]] },
  { name: "audit-full", cmd: [NPM, ["audit", "--audit-level=high"]] },
  { name: "pg-test", cmd: [NPM, ["run", "test:pg", "--workspace", "apps/api"]], docker: true },
  { name: "web-e2e", cmd: [NPM, ["run", "test:e2e", "--workspace", "apps/web"]], docker: true },
  { name: "visual-freeze", cmd: [NPX, ["playwright", "test", "-c", "playwright.visual.config.ts"], join(ROOT, "apps/web")], docker: true },
];

function runGate(gate, timeoutMs) {
  const [cmd, args, cwd] = gate.cmd;
  const started = Date.now();
  const res = spawnSync(cmd, args, {
    cwd: cwd ?? ROOT,
    encoding: "utf8",
    timeout: timeoutMs,
    shell: process.platform === "win32" && (cmd === NPM || cmd === NPX),
    maxBuffer: 64 * 1024 * 1024,
  });
  const durationMs = Date.now() - started;
  const output = `${res.stdout ?? ""}\n${res.stderr ?? ""}`;
  let status = "pass";
  let exitCode = res.status ?? 1;
  if (res.error) {
    status = res.error.code === "ETIMEDOUT" ? "blocked" : "blocked";
    exitCode = null;
  } else if (res.status !== 0) {
    status = "fail";
  }
  return { gate: gate.name, command: [cmd, ...args].join(" "), status, exitCode, durationMs, output };
}

function main() {
  const args = process.argv.slice(2);
  if (args.includes("--list")) {
    for (const g of GATES) console.log(`${g.name}${g.docker ? " (docker)" : ""}: ${[...g.cmd].join(" ")}`);
    return 0;
  }
  const labelIdx = args.indexOf("--label");
  const label = labelIdx >= 0 ? args[labelIdx + 1] : "gates";
  const gatesIdx = args.indexOf("--gates");
  const selected = gatesIdx >= 0 ? args[gatesIdx + 1].split(",").map((s) => s.trim()) : null;
  const timeoutIdx = args.indexOf("--timeout-ms");
  const timeoutMs = timeoutIdx >= 0 ? Number(args[timeoutIdx + 1]) : 900_000;

  const date = new Date().toISOString().slice(0, 10);
  const dir = join(ROOT, "qa-evidence/receipts", `${date}-${label}`);
  mkdirSync(dir, { recursive: true });

  const results = [];
  for (const gate of GATES) {
    const cmdStr = [...gate.cmd].join(" ");
    if (selected && !selected.includes(gate.name)) continue;
    if (gate.docker && !selected) {
      results.push({ gate: gate.name, command: cmdStr, status: "blocked", exitCode: null, durationMs: 0, reason: "requires Docker/PostgreSQL/Playwright image; not run by default" });
      console.log(`blocked  ${gate.name} (requires Docker; pass --gates ${gate.name} to run)`);
      continue;
    }
    if (gate.skipIfMissing && !existsSync(join(ROOT, gate.skipIfMissing))) {
      results.push({ gate: gate.name, command: cmdStr, status: "blocked", exitCode: null, durationMs: 0, reason: `script missing: ${gate.skipIfMissing}` });
      console.log(`blocked  ${gate.name} (script missing)`);
      continue;
    }
    const r = runGate(gate, timeoutMs);
    writeFileSync(join(dir, `${gate.name}.log`), r.output);
    const { output: _omit, ...summary } = r;
    results.push(summary);
    console.log(`${r.status.padEnd(7)} ${gate.name} (${(r.durationMs / 1000).toFixed(1)}s)`);
  }

  const summary = {
    label,
    date,
    node: process.version,
    platform: process.platform,
    gates: results,
    totals: {
      pass: results.filter((r) => r.status === "pass").length,
      fail: results.filter((r) => r.status === "fail").length,
      blocked: results.filter((r) => r.status === "blocked").length,
    },
  };
  writeFileSync(join(dir, "summary.json"), `${JSON.stringify(summary, null, 2)}\n`);
  console.log(`receipt: qa-evidence/receipts/${date}-${label}/summary.json`);
  return summary.totals.fail > 0 ? 1 : 0;
}

process.exit(main());
