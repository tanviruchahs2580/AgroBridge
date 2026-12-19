import { randomBytes } from "node:crypto";

/**
 * Upper bound for any single-amount request field (QW-05, DAT-02 immediate
 * part): ৳20,000,000 in paisa, comfortably inside the int32 money columns the
 * schema uses. Without an explicit cap an oversized integer passed validation
 * and died inside Prisma as an overflow 500; a Zod `.max()` on every
 * single-amount input turns it into a 400 with the cap named instead. The
 * ledger work (WP-17) is what eventually widens storage; this cap only guards
 * the request edge.
 */
export const MAX_SINGLE_AMOUNT_PAISA = 2_000_000_000;

export const MAX_SINGLE_AMOUNT_MESSAGE = `exceeds the single-amount cap of ${MAX_SINGLE_AMOUNT_PAISA} paisa`;

// en-CA formats as YYYY-MM-DD; the zone is fixed so the server's TZ never leaks in.
const DHAKA_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka", year: "numeric", month: "2-digit", day: "2-digit" });

/** Reference number `<PREFIX>-<YYYYMMDD>-<8 hex>`; the date is the Asia/Dhaka calendar day (PAY-27). */
export function refNo(prefix: string): string {
  const ymd = DHAKA_DAY.format(new Date()).replaceAll("-", "");
  const rand = randomBytes(4).toString("hex").toUpperCase();
  return `${prefix}-${ymd}-${rand}`;
}

/** Membership discount percent per tier (configurable source of truth = MembershipPlan table benefits; this is the enforced engine). */
export const TIER_DISCOUNT_PCT: Record<string, number> = {
  BRONZE: 0,
  SILVER: 3,
  GOLD: 5,
};

export function tierDiscountPct(tier: string | null | undefined): number {
  const key = tier ?? "BRONZE";
  // Own-property lookup, not a bare index: `TIER_DISCOUNT_PCT["toString"]`
  // would return the inherited Object.prototype function and poison the
  // checkout arithmetic with NaN (the API-04 property tests found this).
  return Object.hasOwn(TIER_DISCOUNT_PCT, key) ? TIER_DISCOUNT_PCT[key] : 0;
}

/** Procurement quality grade price multipliers — auditable calculation (display form). */
export const GRADE_MULTIPLIER: Record<string, number> = {
  A: 1.0,
  B: 0.92,
  C: 0.8,
};

/** The same multipliers in basis points: what the engine actually multiplies by (PAY-22). */
const GRADE_MULTIPLIER_BP: Record<string, bigint> = { A: 10_000n, B: 9_200n, C: 8_000n };

/** Moisture (percent) above which each extra point deducts 0.5% of gross. */
const BASE_MOISTURE_PCT = 14;

/** round(n / d), halves rounded up, exact for non-negative integers. */
function divHalfUp(n: bigint, d: bigint): bigint {
  return (2n * n + d) / (2n * d);
}

/**
 * Auditable procurement price calculation.
 * moisture above BASE_MOISTURE_PCT => 0.5% deduction of gross per extra point.
 *
 * PAY-22: integer arithmetic only (AGENTS §5). Quantity is taken to the gram
 * and moisture to a tenth of a point — the precision the price is defined at —
 * and every product is computed exactly in BigInt before one half-up rounding.
 * The float version (q × base × 0.92, then gross × extra × 0.005) could land a
 * true half-paisa just below .5 and pay a paisa short.
 */
export function calcProcurement(input: {
  quantityKg: number;
  basePricePerKgPaisa: number;
  grade: string;
  moisturePct?: number;
}) {
  // Own-property lookup: an inherited key like "toString" is not a grade and
  // must be refused, not multiplied with (API-04 property tests).
  const gradeBp = Object.hasOwn(GRADE_MULTIPLIER_BP, input.grade) ? GRADE_MULTIPLIER_BP[input.grade] : undefined;
  if (!gradeBp) throw new Error(`Unknown quality grade: ${input.grade}`);
  const grams = BigInt(Math.round(input.quantityKg * 1000));
  const gross = divHalfUp(grams * BigInt(input.basePricePerKgPaisa) * gradeBp, 1000n * 10_000n);
  const extraTenths = input.moisturePct != null ? Math.max(0, Math.round(input.moisturePct * 10) - BASE_MOISTURE_PCT * 10) : 0;
  // 0.5% per point = 5 / 10_000 per tenth of a point.
  const deductions = divHalfUp(gross * BigInt(extraTenths) * 5n, 10_000n);
  const grossPaisa = Number(gross);
  const deductionsPaisa = Number(deductions);
  return { grossPaisa, deductionsPaisa, netPayablePaisa: grossPaisa - deductionsPaisa };
}

/**
 * PER_BIGHA service price for a booked area, exact (PAY-22): the area is taken
 * to a hundredth of a bigha and the product rounded half up in BigInt, rather
 * than Math.round(paisa × float area).
 */
export function perBighaPricePaisa(basePricePaisa: number, areaBigha: number): number {
  const centiBigha = BigInt(Math.round(areaBigha * 100));
  return Number(divHalfUp(BigInt(basePricePaisa) * centiBigha, 100n));
}

/** Flat marketplace delivery fee (paisa) and the subtotal at/above which it is waived. */
export const DELIVERY_FEE_PAISA = 5_000; // BDT 50
export const FREE_DELIVERY_THRESHOLD_PAISA = 500_000; // BDT 5000

/**
 * Marketplace checkout totals — the enforced money engine for `POST /orders/checkout`:
 * tier discount applied to the subtotal (round to nearest paisa), plus the flat
 * delivery fee unless the subtotal reaches the free-delivery threshold.
 */
export function orderTotals(
  subtotalPaisa: number,
  discountPct: number
): { discountPaisa: number; deliveryFeePaisa: number; totalPaisa: number } {
  const discountPaisa = Math.round((subtotalPaisa * discountPct) / 100);
  const deliveryFeePaisa = subtotalPaisa >= FREE_DELIVERY_THRESHOLD_PAISA ? 0 : DELIVERY_FEE_PAISA;
  return { discountPaisa, deliveryFeePaisa, totalPaisa: subtotalPaisa - discountPaisa + deliveryFeePaisa };
}
