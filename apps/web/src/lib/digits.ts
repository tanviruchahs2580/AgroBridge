/**
 * Bangla keyboards (Gboard Bangla, Ridmik) type ০-৯. Validation, `Number()` and
 * the API all expect ASCII digits, so numeric input is normalised through here
 * before it is checked or sent; everything that is not a Bengali digit passes
 * through unchanged.
 */
const BENGALI_ZERO = 0x09e6;

export function toAsciiDigits(s: string): string {
  return s.replace(/[০-৯]/g, (d) => String(d.charCodeAt(0) - BENGALI_ZERO));
}
