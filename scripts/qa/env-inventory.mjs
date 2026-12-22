// Environment-variable inventory: lists the variables the API reads (from
// its zod schema in apps/api/src/config/env.ts, plus direct process.env
// references) and diffs them against a name list the operator pastes from
// `vercel env ls` — names only, never values.
//
//   node scripts/qa/env-inventory.mjs                 inventory only
//   node scripts/qa/env-inventory.mjs --vercel-list f.txt
//       exits 1 listing required variables missing from f.txt and names in
//       f.txt that nothing reads any more.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export function extractEnvKeys(source) {
  const schemaKeys = new Map(); // name -> required?
  // Schema fields sit at exactly two-space indent inside z.object({...});
  // a field's declaration runs until the next such field (or the closing
  // brace), across as many continuation lines as the chain needs.
  const fieldRe = /^ {2}([A-Z][A-Z0-9_]*):/gm;
  const starts = [...source.matchAll(fieldRe)];
  for (let i = 0; i < starts.length; i++) {
    const start = starts[i].index;
    const end = i + 1 < starts.length ? starts[i + 1].index : source.indexOf("\n});", start);
    const decl = source.slice(start, end === -1 ? undefined : end);
    const required = !/\.optional\(\)/.test(decl) && !/\.default\(/.test(decl);
    schemaKeys.set(starts[i][1], required);
  }
  const direct = new Set([...source.matchAll(/process\.env\.([A-Z][A-Z0-9_]*)/g)].map((m) => m[1]));
  for (const name of direct) if (!schemaKeys.has(name)) schemaKeys.set(name, false);
  return schemaKeys;
}

function main() {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
  const source = readFileSync(join(root, "apps/api/src/config/env.ts"), "utf8");
  const keys = extractEnvKeys(source);
  const required = [...keys.entries()].filter(([, r]) => r).map(([n]) => n).sort();
  const optional = [...keys.entries()].filter(([, r]) => !r).map(([n]) => n).sort();
  console.log(`required (${required.length}): ${required.join(", ")}`);
  console.log(`optional (${optional.length}): ${optional.join(", ")}`);

  const listIdx = process.argv.indexOf("--vercel-list");
  if (listIdx === -1) return 0;
  const listed = new Set(
    readFileSync(process.argv[listIdx + 1], "utf8")
      .split(/\r?\n/)
      .map((l) => l.trim().split(/\s+/)[0])
      .filter((l) => /^[A-Z][A-Z0-9_]*$/.test(l)),
  );
  const missing = required.filter((n) => !listed.has(n));
  const extra = [...listed].filter((n) => !keys.has(n)).sort();
  if (missing.length) console.error(`missing from the deployed environment (required): ${missing.join(", ")}`);
  if (extra.length) console.error(`deployed but nothing in the API reads them: ${extra.join(", ")}`);
  if (!missing.length) console.log("all required variables are present in the deployed list");
  return missing.length ? 1 : 0;
}

const isMain = process.argv[1] !== undefined && import.meta.url === new URL(`file://${process.argv[1].replaceAll("\\", "/")}`).href;
if (isMain) process.exit(main());
