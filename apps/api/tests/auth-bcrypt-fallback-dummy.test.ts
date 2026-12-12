import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * AUTH-10: on the in-thread fallback (no worker pool), a comparison for an
 * unknown account re-derived the dummy hash with `bcrypt.hashSync` on EVERY
 * call. That blocked the event loop for a full hash per unknown-phone login and
 * made an unknown account cost a hash plus a compare against a known account's
 * single compare — a timing difference the dummy exists to remove. The dummy is
 * now derived once, asynchronously, and reused, exactly as the workers do.
 */
const spies = vi.hoisted(() => ({ hashSync: vi.fn(), hash: vi.fn() }));

vi.mock("bcryptjs", async (importOriginal) => {
  const actual = await importOriginal<typeof import("bcryptjs") & { default?: typeof import("bcryptjs") }>();
  const real = actual.default ?? actual;
  spies.hashSync.mockImplementation(real.hashSync);
  spies.hash.mockImplementation(real.hash as (s: string, salt: number) => Promise<string>);
  const wrapped = { ...real, hashSync: spies.hashSync, hash: spies.hash };
  return { ...wrapped, default: wrapped };
});

const { bcryptCompare, bcryptPoolStats, shutdownBcryptPool } = await import("../src/modules/auth/bcryptPool.js");
const { env } = await import("../src/config/env.js");

afterEach(async () => {
  await shutdownBcryptPool();
});

describe("bcrypt fallback — the dummy hash is derived once and never synchronously", () => {
  it("three unknown-account comparisons: no hashSync, one dummy derivation, all counted as dummy", async () => {
    const original = env.BCRYPT_POOL_SIZE;
    (env as { BCRYPT_POOL_SIZE?: number }).BCRYPT_POOL_SIZE = 0;
    try {
      const results = await Promise.all([bcryptCompare("a", null), bcryptCompare("b", null), bcryptCompare("c", null)]);
      expect(results).toEqual([false, false, false]);
      expect(spies.hashSync).not.toHaveBeenCalled();
      expect(spies.hash).toHaveBeenCalledTimes(1);
      expect(bcryptPoolStats().dummyComparisons).toBe(3);
      expect(bcryptPoolStats().fallback).toBe(3);
    } finally {
      (env as { BCRYPT_POOL_SIZE?: number }).BCRYPT_POOL_SIZE = original;
    }
  });
});
