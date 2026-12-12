/**
 * Outbound PII redaction for model-bound text.
 *
 * The hosted provider is a third party: a phone number, NID or email a farmer
 * types into a question must not be forwarded (audit P3; `AGENTS.md` §13
 * "send the minimum necessary data"). The project had no content-level outbound
 * redactor — `LOG_REDACT_PATHS` is field-name based and covers the log stream
 * only — so this module is the AI path's redactor. It is deliberately narrow
 * and deterministic: recognised identifiers are replaced with typed
 * placeholders, and nothing else is rewritten, so the agronomy intent of the
 * question survives.
 *
 * The original question is still persisted on the owner-scoped advisory row
 * (`AdvisoryQuery`); only the text sent to the third-party model is redacted.
 *
 * Both ASCII and Bengali digits are handled: a farmer may well type
 * "০১৭১২৩৪৫৬৭৮", and a guard that only reads `\d` would miss it.
 */
const BD_PHONE_RE = /(?:\+?880|0)1[3-9]\d{8}(?!\d)/g;
const BD_PHONE_BN_RE = /(?:\+?৮৮০|০)১[৩-৯][০-৯]{8}(?![০-৯])/g;
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
/**
 * Standalone digit runs that look like identifiers: NID (10/13/17 digits) and
 * bank/account numbers (12–19). The phone patterns run first, so an 11-digit
 * phone is already replaced and cannot be re-matched here.
 */
const ID_NUMBER_RE = /(?<!\d)\d{10,19}(?!\d)/g;
const ID_NUMBER_BN_RE = /(?<![০-৯])[০-৯]{10,19}(?![০-৯])/g;

/**
 * AI-4 — identifiers typed with separators ("017-1234-5678", "+880 1712 345678",
 * "123 456 7890"). A candidate is a run of digit groups joined by single spaces,
 * hyphens or dots; it is judged on its digits alone:
 *   - a Bangladeshi mobile number once the separators are gone → phone;
 *   - otherwise 10–19 digits in groups of at least 3 → identifier.
 * The group-size floor is what keeps agronomy numbers intact: dates
 * ("2024-12-12"), fertiliser ratios ("20-10-10") and day ranges ("7-10") all
 * have shorter groups. Unbroken runs are left to the patterns below.
 */
const BN_DIGITS = "০১২৩৪৫৬৭৮৯";
const SEPARATED_RE = /\+?(?<![0-9০-৯])[0-9০-৯]+(?:[ .-][0-9০-৯]+)+(?![0-9০-৯])/g;
const PHONE_DIGITS_RE = /^(?:8800?|0)1[3-9]\d{8}$/;

function toAsciiDigits(s: string): string {
  return s.replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)));
}

function redactSeparated(span: string): string {
  const groups = toAsciiDigits(span).replace(/^\+/, "").split(/[ .-]/);
  const digits = groups.join("");
  if (PHONE_DIGITS_RE.test(digits)) return "[redacted-phone]";
  if (digits.length >= 10 && digits.length <= 19 && groups.every((g) => g.length >= 3)) return "[redacted-number]";
  return span;
}

export function redactOutboundPii(text: string): string {
  return text
    .replace(SEPARATED_RE, redactSeparated)
    .replace(BD_PHONE_RE, "[redacted-phone]")
    .replace(BD_PHONE_BN_RE, "[redacted-phone]")
    .replace(EMAIL_RE, "[redacted-email]")
    .replace(ID_NUMBER_RE, "[redacted-number]")
    .replace(ID_NUMBER_BN_RE, "[redacted-number]");
}
