// Role → localized label. Lives apart from labels.ts because the app header
// (entry chunk) needs it: a module the entry imports is bundled into the entry
// whole, and labels.ts carries every lazy screen's vocabulary.
import { t } from "./i18n";
import type { DictKey, Lang } from "./i18n";

// Every role in contracts/roles.json, plus the legacy-only QC_OFFICER that file's
// `legacy_labels` block keeps on purpose (a label the server does not issue today,
// so a historical row still renders as words). The vocabulary guard test fails if
// a role the server can assign has no entry here — nine of them were missing, so an
// operator table showed "REGIONAL_MANAGER" verbatim — and it fails equally on an
// entry the contract does not declare.
const ROLE_KEYS: Record<string, DictKey> = {
  FARMER: "roleFARMER", QC_OFFICER: "roleQC_OFFICER", ADMIN: "roleADMIN", SUPER_ADMIN: "roleSUPER_ADMIN",
  SERVICE_PROVIDER: "roleSERVICE_PROVIDER",
  REGIONAL_MANAGER: "roleREGIONAL_MANAGER", AREA_MANAGER: "roleAREA_MANAGER",
  PROCUREMENT_MANAGER: "rolePROCUREMENT_MANAGER", WAREHOUSE_MANAGER: "roleWAREHOUSE_MANAGER",
  COLLECTION_MANAGER: "roleCOLLECTION_MANAGER", FIELD_AGENT: "roleFIELD_AGENT",
  DEALER: "roleDEALER", CORPORATE: "roleCORPORATE", COOPERATIVE: "roleCOOPERATIVE",
};

export function roleLabel(raw: string, lang: Lang): string {
  const key = ROLE_KEYS[raw];
  return key ? t(key, lang) : raw;
}
