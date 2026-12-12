#!/usr/bin/env node
/**
 * Daily wallet reconciliation:
 *  1. SUM(CREDIT) - SUM(DEBIT) must equal wallet.balancePaisa.
 *  2. wallet.heldPaisa must equal the sum of PENDING withdrawal rows.
 * Exits 1 on mismatch (alert), 0 when clean.
 *
 * How it actually runs (2026-11-10, F-20 — the previous line here said
 * `Run via cron: 0 4 * * * cd /srv/agrobridge/...`, and no such host exists;
 * production is Vercel + Neon):
 *   - scheduled: the Vercel cron in apps/api/vercel.json
 *     (`/api/v1/ops/reconcile-wallet`, `0 4 * * *`) invokes the CRON_SECRET-guarded
 *     ops endpoint, which calls the exported `reconcileWallets` below. Needs
 *     CRON_SECRET set in the API project's environment; without it the endpoint
 *     fails closed with 503 and nothing is reconciled.
 *   - manual: `node scripts/reconcile-wallet.mjs` from apps/api with DATABASE_URL
 *     pointing at the database to check (see docs/runbooks/failed-transaction-recovery.md).
 *
 * The check itself is exported as `reconcileWallets` so
 * tests/reconciliation.test.ts exercises this exact code; importing the module
 * connects nothing and exits nothing — the CLI behaviour lives in the main
 * guard below.
 */
import { PrismaClient } from "@prisma/client";
import { pathToFileURL } from "node:url";

/**
 * Compares every wallet's stored balance/hold against the ledger and the
 * PENDING withdrawal rows.
 *
 * @param {import("@prisma/client").PrismaClient} client
 * @returns {Promise<{ walletsChecked: number; mismatches: Record<string, unknown>[] }>}
 */
export async function reconcileWallets(client) {
  const mismatches = [];
  // PLT-7: three grouped queries for the whole fleet, not three aggregates per
  // wallet (3N round trips inside a request-time-limited function).
  const [wallets, ledger, pendingHolds] = await Promise.all([
    client.wallet.findMany({ select: { userId: true, balancePaisa: true, heldPaisa: true } }),
    client.walletTransaction.groupBy({ by: ["userId", "direction"], _sum: { amountPaisa: true } }),
    client.withdrawal.groupBy({ by: ["userId"], where: { status: "PENDING" }, _sum: { amountPaisa: true } }),
  ]);
  const net = new Map();
  for (const row of ledger) {
    const sign = row.direction === "CREDIT" ? 1 : row.direction === "DEBIT" ? -1 : 0;
    net.set(row.userId, (net.get(row.userId) ?? 0) + sign * (row._sum.amountPaisa ?? 0));
  }
  const held = new Map(pendingHolds.map((row) => [row.userId, row._sum.amountPaisa ?? 0]));
  for (const w of wallets) {
    const computed = net.get(w.userId) ?? 0;
    if (computed !== w.balancePaisa) mismatches.push({ userId: w.userId, stored: w.balancePaisa, computed });
    const heldComputed = held.get(w.userId) ?? 0;
    if (heldComputed !== w.heldPaisa) {
      mismatches.push({ userId: w.userId, heldStored: w.heldPaisa, heldComputed });
    }
  }
  return { walletsChecked: wallets.length, mismatches };
}

const isMain = process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const prisma = new PrismaClient();
  const { walletsChecked, mismatches } = await reconcileWallets(prisma);
  if (mismatches.length) {
    console.error(`reconcile-wallet: ${mismatches.length} mismatches`, JSON.stringify(mismatches.slice(0, 10), null, 2));
    await prisma.$disconnect();
    process.exit(1);
  }
  console.log(`reconcile-wallet: OK — ${walletsChecked} wallets verified`);
  await prisma.$disconnect();
}
