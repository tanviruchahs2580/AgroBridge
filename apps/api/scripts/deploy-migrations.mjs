#!/usr/bin/env node
/**
 * Dialect-aware migration deploy (QA 2026-09-15; P1: the live PostgreSQL DB was
 * originally created with `prisma db push`, so its _prisma_migrations table is
 * empty and a naive `migrate deploy` fails on the init migration with
 * "table already exists").
 *
 * Behavior:
 *  - SQLite URL (dev/test): plain `prisma migrate deploy` (SQLite chain).
 *  - PostgreSQL URL:
 *      1. For each PG migration, probe whether its schema artifacts already
 *         exist in the target DB; if so, mark it applied via the Prisma-native
 *         `migrate resolve --applied` (baseline procedure).
 *      2. Then `migrate deploy` applies whatever is genuinely missing
 *         (e.g. the heldPaisa ALTER on the live DB; full chain on a fresh DB).
 *  Idempotent: re-running is a no-op when everything is applied.
 *
 * Errors are not "absence" (PLT-13). Only a missing `_prisma_migrations` table
 * (PostgreSQL 42P01, a pre-baseline database) reads as "nothing recorded"; any
 * other failure — wrong credentials, network, permissions — stops the deploy.
 * Treating those as "artifacts missing" sent `migrate deploy` at a live
 * database to re-run the init migration.
 *
 * Usage: DATABASE_URL=... node scripts/deploy-migrations.mjs
 */
import { execSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { PrismaClient } from "@prisma/client";

const PG_SCHEMA = "prisma/postgres/schema.prisma";

/** migration name -> predicate proving it is applied (must return > 0). */
export const PROBES = {
  "20260915071201_init_postgres":
    "SELECT COUNT(*)::int AS n FROM information_schema.tables WHERE table_schema='public' AND table_name='User'",
  "20260915071238_wallet_held_paisa":
    "SELECT COUNT(*)::int AS n FROM information_schema.columns WHERE table_schema='public' AND table_name='Wallet' AND column_name='heldPaisa'",
};

/** PostgreSQL "undefined_table" (42P01), as Prisma surfaces it from a raw query. */
function isUndefinedTable(e) {
  const meta = /** @type {{ meta?: { code?: string } }} */ (e)?.meta;
  if (meta?.code === "42P01") return true;
  return /42P01|relation "?_prisma_migrations"? does not exist/i.test(String(/** @type {Error} */ (e)?.message ?? ""));
}

/**
 * Which baseline migrations to mark applied. Throws on any database error other
 * than a missing `_prisma_migrations` table.
 * @param {{ $queryRawUnsafe: (sql: string) => Promise<any[]> }} client
 * @param {Record<string, string>} probes
 * @returns {Promise<{ resolve: string[]; recorded: string[]; missing: string[] }>}
 */
export async function planBaseline(client, probes = PROBES) {
  let recorded = [];
  try {
    recorded = await client.$queryRawUnsafe("SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL");
  } catch (e) {
    if (!isUndefinedTable(e)) throw e;
    recorded = [];
  }
  const recordedSet = new Set(recorded.map((r) => r.migration_name));
  const plan = { resolve: [], recorded: [], missing: [] };
  for (const [name, probe] of Object.entries(probes)) {
    if (recordedSet.has(name)) {
      plan.recorded.push(name);
      continue;
    }
    // information_schema always exists: a failure here is a real error.
    const rows = await client.$queryRawUnsafe(probe);
    if (Number(rows?.[0]?.n ?? 0) > 0) plan.resolve.push(name);
    else plan.missing.push(name);
  }
  return plan;
}

function run(cmd) {
  console.log(`> ${cmd}`);
  execSync(cmd, { stdio: "inherit" });
}

async function main() {
  const url = process.env.DATABASE_URL ?? "";
  const isPostgres = url.startsWith("postgresql://") || url.startsWith("postgres://");
  if (!isPostgres) {
    run("npx prisma migrate deploy");
    return;
  }
  const prisma = new PrismaClient();
  let plan;
  try {
    plan = await planBaseline(prisma);
  } finally {
    await prisma.$disconnect();
  }
  for (const name of plan.recorded) console.log(`[deploy-migrations] ${name}: already recorded as applied`);
  for (const name of plan.missing) console.log(`[deploy-migrations] ${name}: artifacts missing -> deploy will apply it`);
  for (const name of plan.resolve) {
    console.log(`[deploy-migrations] ${name}: artifacts present -> marking applied`);
    execSync(`npx prisma migrate resolve --applied ${name} --schema ${PG_SCHEMA}`, { stdio: "inherit" });
  }
  run(`npx prisma migrate deploy --schema ${PG_SCHEMA}`);
  console.log("[deploy-migrations] done");
}

const isMain = process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  main().catch((e) => {
    console.error(`[deploy-migrations] aborted — ${(e instanceof Error ? e.message : String(e)).trim()}`);
    process.exit(1);
  });
}
