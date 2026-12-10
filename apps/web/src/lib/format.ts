// Bilingual formatting + money conversion helpers.
import type { Lang } from "./i18n";

const CURRENCY_LOCALE: Record<Lang, string> = { bn: "bn-BD", en: "en-GB" };
const DATE_LOCALE: Record<Lang, string> = { bn: "bn-BD", en: "en-GB" };

/**
 * Times travel as UTC and are shown in Bangladesh time, whatever zone the
 * device is set to (AGENTS.md §5): a phone on another zone must not show a
 * booking or planting date one day off near midnight.
 */
const DISPLAY_TIME_ZONE = "Asia/Dhaka";

type DateInput = Date | string | number;

function toDate(d: DateInput): Date {
  return d instanceof Date ? d : new Date(d);
}

/**
 * Format paisa as BDT. Whole taka render without decimals; amounts carrying
 * paisa (e.g. a 3% tier discount) render with 2 decimals. Rounding every line
 * of a breakdown to whole taka independently made displayed line items fail to
 * sum to the displayed total (1,850 − 55.50 + 50 looked like 1,845, not 1,844.50).
 *
 * Two formatters per locale, created once: `Intl.NumberFormat` construction is the
 * expensive part and this runs per price per row — the market grid, the wallet
 * ledger and the admin cards all call it while rendering — on the low-end Android
 * devices this app targets. One instance for whole-taka amounts and one for
 * amounts carrying paisa, because the digit settings differ and the separators are
 * locale-specific (bn-BD has a different decimal mark from en-GB), so a formatted
 * string cannot be post-processed reliably.
 */
const bdtFormatters = new Map<Lang, { whole: Intl.NumberFormat; withPaisa: Intl.NumberFormat }>();

function bdtFormatter(lang: Lang) {
  let pair = bdtFormatters.get(lang);
  if (!pair) {
    pair = {
      whole: new Intl.NumberFormat(CURRENCY_LOCALE[lang], {
        style: "currency",
        currency: "BDT",
        minimumFractionDigits: 0,
        maximumFractionDigits: 0,
      }),
      withPaisa: new Intl.NumberFormat(CURRENCY_LOCALE[lang], {
        style: "currency",
        currency: "BDT",
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }),
    };
    bdtFormatters.set(lang, pair);
  }
  return pair;
}

export function formatBDT(paisa: number, lang: Lang): string {
  const hasPaisa = paisa % 100 !== 0;
  const { whole, withPaisa } = bdtFormatter(lang);
  return hasPaisa ? withPaisa.format(paisa / 100) : whole.format(Math.floor(paisa / 100));
}

type DateStyle = "date" | "dateTime" | "time" | "long";
const DATE_OPTIONS: Record<DateStyle, Intl.DateTimeFormatOptions> = {
  date: { dateStyle: "medium" },
  dateTime: { dateStyle: "medium", timeStyle: "short" },
  time: { hour: "2-digit", minute: "2-digit" },
  long: { weekday: "long", day: "numeric", month: "long", year: "numeric" },
};
// One formatter per (language, style): construction is the expensive part and
// these run per row in lists on low-end phones.
const dateFormatters = new Map<string, Intl.DateTimeFormat>();

function dateFormatter(lang: Lang, style: DateStyle): Intl.DateTimeFormat {
  const key = `${lang}:${style}`;
  let fmt = dateFormatters.get(key);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat(DATE_LOCALE[lang], { ...DATE_OPTIONS[style], timeZone: DISPLAY_TIME_ZONE });
    dateFormatters.set(key, fmt);
  }
  return fmt;
}

export function formatDate(d: DateInput, lang: Lang): string {
  return dateFormatter(lang, "date").format(toDate(d));
}

/** Clock time only (e.g. "09:27"), in Bangladesh time. */
export function formatTime(d: DateInput, lang: Lang): string {
  return dateFormatter(lang, "time").format(toDate(d));
}

/** Weekday and full date (e.g. "Thursday, 10 December 2026"), in Bangladesh time. */
export function formatLongDate(d: DateInput, lang: Lang): string {
  return dateFormatter(lang, "long").format(toDate(d));
}

/**
 * Locale-aware plain-number formatting — the single numeral policy. Money goes
 * through formatBDT, but every other displayed quantity (farm stats, weather,
 * percentages, readiness score) went through raw `{value}` interpolation and
 * stayed Latin digits even in Bangla mode, sitting next to ৳১,৮৫০ prices
 * rendered in Bengali numerals. Route any displayed number through here so a
 * view never mixes digit systems. Same one-instance-per-locale caching as the
 * BDT formatters above — this runs per stat per render on low-end Android.
 */
const numberFormatters = new Map<Lang, Intl.NumberFormat>();

export function formatNumber(value: number, lang: Lang): string {
  let fmt = numberFormatters.get(lang);
  if (!fmt) {
    fmt = new Intl.NumberFormat(CURRENCY_LOCALE[lang], {
      maximumFractionDigits: 1,
    });
    numberFormatters.set(lang, fmt);
  }
  return fmt.format(value);
}

export function formatDateTime(d: DateInput, lang: Lang): string {
  return dateFormatter(lang, "dateTime").format(toDate(d));
}

/**
 * Locale tag for `toLocaleDateString`-style calls in components — one source
 * (DATE_LOCALE) instead of `lang === "bn" ? "bn-BD": "en-GB"` at each call site.
 */
export function dateLocale(lang: Lang): string {
  return DATE_LOCALE[lang];
}

export function takaToPaisa(taka: number): number {
  return Math.round(taka * 100);
}

export function paisaToTaka(paisa: number): number {
  return paisa / 100;
}
