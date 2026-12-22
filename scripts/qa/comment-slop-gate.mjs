// Comment-slop gate: application-source comments must explain why the code
// is the way it is now — not narrate old audits. This scan fails when a
// comment carries an audit/finding/work-package ID token (the historical
// families below); ADR references (ADR-nnnn) stay allowed as pointers to
// the decision record. Comments only: the TypeScript scanner tokenises, so
// string literals and identifiers never false-positive.
//
//   node scripts/qa/comment-slop-gate.mjs           gate (CI)
//   node scripts/qa/comment-slop-gate.mjs --report  count only, exit 0
import { createRequire } from "node:module";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join } from "node:path";

const require = createRequire(import.meta.url);
const ts = require("typescript");

const TOKEN_RE = /\b(?:F|AUD|WP|QW|PAY|SEC|OPS|OD|DR|OA|ARC|DAT|REL|TST|OBS|CLI|AIG|CMP|PRC|API)-[0-9A-Z]+(?:-[0-9A-Z]+)*\b/g;
const ROOTS = ["apps/api/src", "apps/web/src"];
const EXTS = new Set([".ts", ".tsx"]);

function* walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules") continue;
      yield* walk(full);
    } else if (EXTS.has(extname(entry.name))) {
      yield full;
    }
  }
}

export function commentTokensIn(source, fileName) {
  const kind = TS_KIND(fileName);
  const scanner = ts.createScanner(ts.ScriptTarget.Latest, false, kind, source);
  const hits = [];
  let token = scanner.scan();
  while (token !== ts.SyntaxKind.EndOfFileToken) {
    if (token === ts.SyntaxKind.SingleLineCommentTrivia || token === ts.SyntaxKind.MultiLineCommentTrivia) {
      const text = scanner.getTokenText();
      const start = scanner.getTokenStart();
      for (const match of text.matchAll(TOKEN_RE)) {
        const at = start + match.index;
        const line = source.slice(0, at).split("\n").length;
        hits.push({ token: match[0], line, character: at - source.lastIndexOf("\n", at - 1) });
      }
    }
    token = scanner.scan();
  }
  return hits;
}

function TS_KIND(fileName) {
  return fileName.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
}

function main() {
  const reportOnly = process.argv.includes("--report");
  const root = process.cwd();
  let totalFiles = 0;
  let totalHits = 0;
  const offenders = [];
  for (const relRoot of ROOTS) {
    for (const file of walk(join(root, relRoot))) {
      totalFiles++;
      const source = readFileSync(file, "utf8");
      const hits = commentTokensIn(source, file);
      if (hits.length > 0) {
        totalHits += hits.length;
        offenders.push({ file, hits });
      }
    }
  }
  if (reportOnly) {
    console.log(`comment-slop scan: ${totalHits} audit-ID token(s) in comments across ${offenders.length}/${totalFiles} files`);
    for (const { file, hits } of offenders.slice(0, 30)) {
      console.log(`  ${file.replace(`${root}\\`, "").replace(`${root}/`, "")}: ${hits.length} (e.g. ${hits[0].token} @${hits[0].line})`);
    }
    return 0;
  }
  if (totalHits > 0) {
    console.error(`comment-slop gate: ${totalHits} audit-ID token(s) in comments (${offenders.length} files).`);
    console.error("Comments state why; history and finding IDs belong in git history and the finding register.");
    for (const { file, hits } of offenders.slice(0, 40)) {
      const rel = file.replace(`${root}\\`, "").replace(`${root}/`, "");
      for (const h of hits.slice(0, 3)) console.error(`  ${rel}:${h.line} ${h.token}`);
    }
    if (offenders.length > 40) console.error(`  …and ${offenders.length - 40} more file(s)`);
    return 1;
  }
  console.log(`comment-slop gate OK: no audit-ID tokens in comments (${totalFiles} files scanned)`);
  return 0;
}

const isMain = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1].replaceAll("\\", "/")}`).href;
if (isMain) process.exit(main());
