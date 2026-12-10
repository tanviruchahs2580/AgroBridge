import { reasonLabel } from "../../lib/labels";
import { t } from "../../lib/i18n";
import type { DictKey, Lang } from "../../lib/i18n";

/**
 * A human reference (`PAY-20261110-1A2B3C4D`, `PRC-…`, `WD-…`) the server writes
 * into some ledger reasons. Internal database ids never match this shape, so a
 * row can show the reference without exposing an id.
 */
const HUMAN_REF = /\b[A-Z]{2,6}-\d{8}-[0-9A-F]{6,}\b/;

export function referenceFromReason(reason: string): string | null {
  return HUMAN_REF.exec(reason)?.[0] ?? null;
}

/** Reasons written as internal codes rather than prefixed sentences. */
const CODE_REASONS: Record<string, DictKey> = {
  DEMO_SEED_GRANT: "walletDemoCredit",
};

/**
 * Ledger reason → farmer-facing label. An unrecognised reason is internal
 * vocabulary (an enum or an English sentence), so it reads as the direction of
 * the movement instead of leaking verbatim.
 */
export function ledgerReasonLabel(reason: string, credit: boolean, lang: Lang): string {
  const code = CODE_REASONS[reason.trim()];
  if (code) return t(code, lang);
  const label = reasonLabel(reason, lang);
  if (label !== reason) return label;
  return t(credit ? "walletCreditGeneric" : "walletDebitGeneric", lang);
}

