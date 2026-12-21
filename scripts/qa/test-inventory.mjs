// Test-inventory ratchet: proves no test file disappears and no suite's case
// count drops below the committed baseline without an explicit, recorded
// reason (qa-evidence/test-inventory-decrease.md naming the replacement).
//
//   node scripts/qa/test-inventory.mjs --write   refresh the baseline (growth)
//   node scripts/qa/test-inventory.mjs --check   fail on shrinkage
//
// Case counting is a deterministic textual heuristic — occurrences of
// `test(`/`it(` including `.skip`/`.only`/`.each`/`skipIf` variants — applied
// identically at write and check time, so only shrinkage registers, never
// formatting. Playwright specs count their `test(` calls the same way.
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const INVENTORY_PATH = "qa-evidence/test-inventory.json";
export const DECREASE_PATH = "qa-evidence/test-inventory-decrease.md";

const SUITES = [
  { name: "api", dir: "apps/api/tests", exts: [".test.ts"] },
  { name: "web-unit", dir: "apps/web/src", exts: [".test.ts", ".test.tsx"] },
  { name: "web-e2e", dir: "apps/web/e2e", exts: [".spec.ts"] },
  { name: "scripts", dir: "scripts", exts: [".test.mjs"] },
];

const CASE_RE = /\b(?:test|it)\s*(?:\.\w+)*\s*\(/g;

function listFiles(root, suite) {
  const base = join(root, suite.dir);
  if (!existsSync(base)) return [];
  const found = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
        walk(full);
      } else if (suite.exts.some((ext) => entry.name.endsWith(ext))) {
        found.push(full);
      }
    }
  };
  walk(base);
  return found.sort();
}

export function countCases(source) {
  return (source.match(CASE_RE) || []).length;
}

export function collectInventory(root) {
  const suites = {};
  let totalFiles = 0;
  let totalCases = 0;
  for (const suite of SUITES) {
    const files = {};
    let cases = 0;
    for (const file of listFiles(root, suite)) {
      const rel = relative(root, file).split(sep).join("/");
      const n = countCases(readFileSync(file, "utf8"));
      files[rel] = n;
      cases += n;
    }
    const fileCount = Object.keys(files).length;
    suites[suite.name] = { fileCount, caseCount: cases, files };
    totalFiles += fileCount;
    totalCases += cases;
  }
  return {
    version: 1,
    generatedBy: "node scripts/qa/test-inventory.mjs --write",
    counting: "test(/it( call occurrences per file, including .skip/.only/.each/skipIf variants",
    totals: { files: totalFiles, cases: totalCases },
    suites,
  };
}

// Shrinkage problems of `current` against `baseline`. Growth (new files,
// higher counts) is never a problem.
export function shrinkageProblems(baseline, current) {
  const problems = [];
  for (const [suiteName, base] of Object.entries(baseline.suites ?? {})) {
    const now = current.suites?.[suiteName];
    if (!now) {
      problems.push(`${suiteName}: suite missing entirely (was ${base.fileCount} files)`);
      continue;
    }
    for (const [file, baseCases] of Object.entries(base.files)) {
      if (!(file in now.files)) {
        problems.push(`${suiteName}: test file missing since baseline: ${file} (${baseCases} cases)`);
      } else if (now.files[file] < baseCases) {
        problems.push(`${suiteName}: case count dropped for ${file} (${baseCases} -> ${now.files[file]})`);
      }
    }
  }
  return problems;
}

const isMain = process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

function main() {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
  const args = process.argv.slice(2);
  const inventoryFile = join(root, INVENTORY_PATH);

  if (args.includes("--write")) {
    const inventory = collectInventory(root);
    mkdirSync(dirname(inventoryFile), { recursive: true });
    writeFileSync(inventoryFile, `${JSON.stringify(inventory, null, 2)}\n`);
    console.log(
      `test inventory written: ${inventory.totals.files} files, ${inventory.totals.cases} cases (${INVENTORY_PATH})`,
    );
    return 0;
  }

  if (!existsSync(inventoryFile)) {
    console.error(`test inventory baseline missing: ${INVENTORY_PATH} (run --write and commit it)`);
    return 1;
  }
  const baseline = JSON.parse(readFileSync(inventoryFile, "utf8"));
  const problems = shrinkageProblems(baseline, collectInventory(root));
  if (problems.length === 0) {
    console.log(
      `test inventory OK: ${baseline.totals.files} baseline files, ${baseline.totals.cases} baseline cases, no shrinkage`,
    );
    return 0;
  }
  if (existsSync(join(root, DECREASE_PATH))) {
    console.warn(
      `test inventory shrank (${problems.length} item(s)) but ${DECREASE_PATH} records the replacement; treating as justified:`,
    );
    for (const p of problems) console.warn(`  - ${p}`);
    return 0;
  }
  console.error(`test inventory shrank below baseline (${problems.length} item(s)):`);
  for (const p of problems) console.error(`  - ${p}`);
  console.error(
    `Restore the missing tests, or record each removal and its replacement in ${DECREASE_PATH} and re-run with --write.`,
  );
  return 1;
}

if (isMain) {
  process.exit(main());
}
