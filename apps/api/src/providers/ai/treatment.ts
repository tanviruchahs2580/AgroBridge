import { containsAgrochemGuidance } from "./types.js";
import type { KbEntry } from "./knowledge.js";

/**
 * What an unsourced knowledge-base entry may serve. None of the built-in
 * entries is agronomist-reviewed, and several carry fertiliser or pesticide
 * guidance. `withhold` removes every sentence that names or doses an
 * agrochemical input and leaves the rest — it never adds or rewrites a
 * sentence, so no agronomy content is authored here. `warn` serves the entry
 * unchanged, with the review-pending note the engines append.
 */
export type UnsourcedTreatmentMode = "withhold" | "warn";

const ABBREVIATIONS = ["e.g.", "i.e.", "etc.", "approx.", "vs.", "dr.", "mr.", "mrs.", "sr.", "no."];
/** Wraps a parked abbreviation while the text is split: a private-use code point no prose carries. */
const SENTINEL = "\uE000";

/** Splits guidance into sentences: at the Bangla dari, at an English sentence end, or on a line break. */
export function splitSentences(text: string): string[] {
  const saved: string[] = [];
  const guarded = ABBREVIATIONS.reduce(
    (acc, abbr) =>
      acc.replace(new RegExp(`\\b${abbr.split(".").join("\\.")}`, "gi"), (match) => {
        saved.push(match);
        return `${SENTINEL}${saved.length - 1}${SENTINEL}`;
      }),
    text
  );
  return guarded
    .split(/(?<=[।!?])\s+|(?<=\.)\s+(?=[A-Z0-9("])|\n+/u)
    .map((part) => part.replace(/\uE000(\d+)\uE000/g, (_, index: string) => saved[Number(index)]).trim())
    .filter(Boolean);
}

/**
 * Inputs the shared agrochemical pattern does not name but these entries do:
 * potash and nitrogen as fertilisers, the pesticide classes and products, and
 * the Bengali words for spray, medicine (pesticide) and the named chemicals.
 */
const NAMED_INPUT_RE =
  /\b(potash|nitrogen|triazole|tricyclazole|isothiolane|actives?|spray\w*|products?)\b|পটাশ|নাইট্রোজেন|ওষুধ|স্প্রে|ট্রায়াজল|ট্রাইসাইক্লাজল|আইসোপ্রথিওলেন/i;

/** True for a sentence that names or doses a fertiliser or pesticide — treatment text. */
export function isTreatmentSentence(sentence: string): boolean {
  return containsAgrochemGuidance(sentence) || NAMED_INPUT_RE.test(sentence);
}

/** The non-treatment sentences of `text`, and whether anything was removed. */
export function withholdTreatment(text: string): { text: string; withheld: boolean } {
  const sentences = splitSentences(text);
  const kept = sentences.filter((sentence) => !isTreatmentSentence(sentence));
  return { text: kept.join(" "), withheld: kept.length < sentences.length };
}

/**
 * The guidance an entry may serve in `lang`: an `UNSOURCED` entry in `withhold`
 * mode loses its treatment sentences; anything else is served unchanged.
 */
export function servedGuidance(
  entry: Pick<KbEntry, "status" | "answerBn" | "answerEn">,
  lang: "bn" | "en",
  mode: UnsourcedTreatmentMode
): { text: string; withheld: boolean } {
  const answer = lang === "bn" ? entry.answerBn : entry.answerEn;
  if (mode === "warn" || entry.status === "REVIEWED") return { text: answer, withheld: false };
  return withholdTreatment(answer);
}

/** The entry as a hosted model may see it: same identity and provenance, only servable guidance in both languages. */
export function servableEntry(entry: KbEntry, mode: UnsourcedTreatmentMode): KbEntry {
  return {
    ...entry,
    answerBn: servedGuidance(entry, "bn", mode).text,
    answerEn: servedGuidance(entry, "en", mode).text,
  };
}
