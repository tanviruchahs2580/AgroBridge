import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { calcProcurement, perBighaPricePaisa } from "../src/shared/utils/money.js";

/**
 * PAY-22: procurement pricing multiplied floats (0.92, 0.8, 0.005) and rounded
 * the product, so a true half-paisa could land just below .5 and pay a paisa
 * short. AGENTS §5: money is integer paisa, never floating point. The engine
 * now works in integers — grade multipliers in basis points, quantity in grams,
 * moisture in tenths of a point — and rounds half up exactly.
 */
describe("procurement pricing is exact integer arithmetic (PAY-22)", () => {
  it("pays the exact half-up gross where float rounding fell a paisa short", () => {
    expect(calcProcurement({ quantityKg: 393.018, basePricePerKgPaisa: 81250, grade: "B" }).grossPaisa).toBe(29378096);
    expect(calcProcurement({ quantityKg: 269.965, basePricePerKgPaisa: 2875, grade: "C" }).grossPaisa).toBe(620920);
  });

  it("deducts the exact half-up moisture amount", () => {
    const r = calcProcurement({ quantityKg: 1, basePricePerKgPaisa: 4350750, grade: "A", moisturePct: 30.4 });
    expect(r.grossPaisa).toBe(4350750);
    expect(r.deductionsPaisa).toBe(356762);
    expect(r.netPayablePaisa).toBe(4350750 - 356762);
  });

  it("matches BigInt rational arithmetic on gram/tenth-point inputs", () => {
    const halfUp = (n: bigint, d: bigint) => (2n * n + d) / (2n * d);
    const bp: Record<string, bigint> = { A: 10000n, B: 9200n, C: 8000n };
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 1_000_000_000 }),
        fc.integer({ min: 1, max: 100_000 }),
        fc.constantFrom("A", "B", "C"),
        fc.integer({ min: 0, max: 600 }),
        (grams, base, grade, tenths) => {
          const r = calcProcurement({ quantityKg: grams / 1000, basePricePerKgPaisa: base, grade, moisturePct: tenths / 10 });
          const gross = halfUp(BigInt(grams) * BigInt(base) * bp[grade], 10_000_000n);
          const extra = BigInt(Math.max(0, tenths - 140));
          const ded = halfUp(gross * extra * 5n, 10_000n);
          expect(r.grossPaisa).toBe(Number(gross));
          expect(r.deductionsPaisa).toBe(Number(ded));
        },
      ),
      { numRuns: 2000 },
    );
  });
});

describe("per-bigha booking price is exact (PAY-22)", () => {
  it("rounds half up exactly at hundredths of a bigha", () => {
    expect(perBighaPricePaisa(814725, 155.42)).toBe(126624560);
    expect(perBighaPricePaisa(5000, 1)).toBe(5000);
    expect(perBighaPricePaisa(333, 0.5)).toBe(167);
  });
});
