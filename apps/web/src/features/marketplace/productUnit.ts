import { t } from "../../lib/i18n";
import type { DictKey, Lang } from "../../lib/i18n";

/** Product units are free strings on the API; the known ones get a Bangla word. */
const PRODUCT_UNIT_KEYS: Record<string, DictKey> = {
  KG: "kgUnit",
  BAG: "prodUnitBAG",
  PACK: "prodUnitPACK",
  PCS: "prodUnitPCS",
  BOTTLE: "prodUnitBOTTLE",
};

export function productUnitLabel(raw: string, lang: Lang): string {
  const key = PRODUCT_UNIT_KEYS[raw.trim().toUpperCase()];
  return key ? t(key, lang) : raw.trim().toLowerCase();
}
