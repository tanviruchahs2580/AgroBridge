import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { collectInventory, countCases, shrinkageProblems } from "./test-inventory.mjs";

function fixtureRoot() {
  const root = mkdtempSync(join(tmpdir(), "test-inventory-"));
  mkdirSync(join(root, "apps/api/tests"), { recursive: true });
  mkdirSync(join(root, "apps/web/src/features/x"), { recursive: true });
  mkdirSync(join(root, "apps/web/e2e"), { recursive: true });
  mkdirSync(join(root, "scripts/qa"), { recursive: true });
  writeFileSync(
    join(root, "apps/api/tests/a.test.ts"),
    'test("one", () => {});\nit("two", () => {});\nit.skipIf(false)("three", () => {});\n',
  );
  writeFileSync(join(root, "apps/web/src/features/x/y.test.tsx"), 'it("four", () => {});\n');
  writeFileSync(join(root, "apps/web/e2e/z.spec.ts"), 'test("five", async () => {});\n');
  return root;
}

test("countCases counts test/it calls including variants", () => {
  assert.equal(countCases('test("a") it("b") test.only("c") it.skipIf(x)("d") describe("e")'), 4);
  assert.equal(countCases("const wait = (test) => test;"), 0);
});

test("collectInventory counts files and cases per suite", () => {
  const root = fixtureRoot();
  try {
    const inv = collectInventory(root);
    assert.equal(inv.suites.api.fileCount, 1);
    assert.equal(inv.suites.api.caseCount, 3);
    assert.equal(inv.suites["web-unit"].caseCount, 1);
    assert.equal(inv.suites["web-e2e"].caseCount, 1);
    assert.equal(inv.totals.files, 3);
    assert.equal(inv.totals.cases, 5);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("shrinkageProblems flags a deleted file and a dropped count, not growth", () => {
  const root = fixtureRoot();
  try {
    const baseline = collectInventory(root);
    assert.deepEqual(shrinkageProblems(baseline, collectInventory(root)), []);

    rmSync(join(root, "apps/web/e2e/z.spec.ts"));
    let problems = shrinkageProblems(baseline, collectInventory(root));
    assert.equal(problems.length, 1);
    assert.match(problems[0], /missing since baseline/);

    writeFileSync(join(root, "apps/web/e2e/z.spec.ts"), 'test("five", async () => {});\ntest("six", async () => {});\n');
    problems = shrinkageProblems(baseline, collectInventory(root));
    assert.deepEqual(problems, [], "growth must not be flagged");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
