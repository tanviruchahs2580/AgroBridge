import { describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { prisma } from "../src/infrastructure/database/prisma.js";
import { registerFarmer } from "./helpers.js";
import { runRetention } from "../src/shared/retention.js";
// @ts-expect-error -- plain-JS production script (no type declarations).
import { reconcileWallets } from "../scripts/reconcile-wallet.mjs";

/**
 * PLT-7: the daily jobs run inside a request-time-limited function.
 *  - Retention issued one unbounded `deleteMany` per table, and the tables it
 *    filters had no index leading with the filtered column, so each delete was
 *    a full scan holding a long write lock. It now deletes in bounded batches,
 *    and the schema carries the supporting indexes.
 *  - Wallet reconciliation issued three aggregates per wallet (3N round trips);
 *    it now issues a fixed number of grouped queries.
 */
const day = (n: number) => new Date(Date.now() - n * 24 * 3600 * 1000);

describe("PLT-7: retention batches its deletes", () => {
  it("removes every expired row even when there are more than one batch", async () => {
    const f = await registerFarmer();
    const marker = `plt7-${randomBytes(4).toString("hex")}`;
    await prisma.notification.createMany({
      data: Array.from({ length: 7 }, (_, i) => ({ userId: f.user.id, type: "SYSTEM", title: `${marker}-${i}`, body: "b", createdAt: day(400) })),
    });
    const fresh = await prisma.notification.create({ data: { userId: f.user.id, type: "SYSTEM", title: `${marker}-fresh`, body: "b" } });

    const deleteCalls: number[] = [];
    const spyClient = new Proxy(prisma, {
      get(target, prop, receiver) {
        const value = Reflect.get(target, prop, receiver) as unknown;
        if (prop !== "notification") return value;
        const delegate = value as typeof prisma.notification;
        return new Proxy(delegate, {
          get(d, p, r) {
            const fn = Reflect.get(d, p, r) as unknown;
            if (p === "deleteMany" && typeof fn === "function") {
              return async (args: Parameters<typeof delegate.deleteMany>[0]) => {
                const out = await (fn as typeof delegate.deleteMany).call(d, args);
                deleteCalls.push(out.count);
                return out;
              };
            }
            return fn;
          },
        });
      },
    });

    const result = await runRetention(spyClient, { drain: () => true, log: () => {}, batchSize: 3 });
    expect(await prisma.notification.count({ where: { title: { startsWith: `${marker}-` }, id: { not: fresh.id } } })).toBe(0);
    expect(await prisma.notification.findUnique({ where: { id: fresh.id } })).not.toBeNull();
    // Bounded: no single delete removed more than one batch.
    expect(Math.max(...deleteCalls)).toBeLessThanOrEqual(3);
    expect(result.notifications).toBeGreaterThanOrEqual(7);
  });

  it("the retention filters are indexed in every schema variant", () => {
    const needles: Array<[string, string]> = [
      ["RefreshToken", "@@index([expiresAt])"],
      ["RefreshToken", "@@index([revokedAt])"],
      ["OtpChallenge", "@@index([expiresAt])"],
      ["OtpChallenge", "@@index([consumedAt])"],
      ["AnalyticsEvent", "@@index([createdAt])"],
      ["Notification", "@@index([createdAt])"],
      ["AdvisoryQuery", "@@index([createdAt])"],
    ];
    for (const file of ["prisma/schema.prisma", "prisma/postgres/schema.prisma", "prisma/schema.postgresql.prisma"]) {
      const schema = readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
      for (const [model, index] of needles) {
        const body = schema.match(new RegExp(`^model ${model} \\{([\\s\\S]*?)^\\}`, "m"))?.[1] ?? "";
        expect(body, `${file}: ${model} ${index}`).toContain(index);
      }
    }
  });
});

describe("PLT-7: wallet reconciliation is a fixed number of queries", () => {
  it("does not issue queries per wallet", async () => {
    for (let i = 0; i < 4; i += 1) await registerFarmer();
    let queries = 0;
    const counting = new Proxy(prisma, {
      get(target, prop, receiver) {
        const value = Reflect.get(target, prop, receiver) as unknown;
        if (!["wallet", "walletTransaction", "withdrawal"].includes(String(prop))) return value;
        return new Proxy(value as object, {
          get(d, p, r) {
            const fn = Reflect.get(d, p, r) as unknown;
            if (typeof fn !== "function") return fn;
            return (...args: unknown[]) => {
              queries += 1;
              return (fn as (...a: unknown[]) => unknown).apply(d, args);
            };
          },
        });
      },
    });
    const { walletsChecked } = await reconcileWallets(counting);
    expect(walletsChecked).toBeGreaterThanOrEqual(4);
    expect(queries).toBeLessThanOrEqual(4);
  });
});
