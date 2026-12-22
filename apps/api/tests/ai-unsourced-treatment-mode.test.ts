import { afterEach, describe, expect, it } from "vitest";
import { containsAgrochemGuidance } from "../src/providers/ai/types.js";
import { KNOWLEDGE_BASE } from "../src/providers/ai/knowledge.js";
import { OfflineAgroEngine } from "../src/providers/ai/offline-engine.js";
import { servedGuidance, splitSentences } from "../src/providers/ai/treatment.js";
import { env } from "../src/config/env.js";

/**
 * MP-PRD-02 / decision D-12: every built-in knowledge-base entry is UNSOURCED,
 * yet several carry fertiliser and pesticide guidance with dose figures. An
 * unsourced entry may serve its non-treatment sentences only; treatment and
 * dosage sentences are withheld until an agronomist reviews the entry. The
 * operator can restore the previous behaviour (`warn`: serve with the
 * review-pending note) through AI_UNSOURCED_TREATMENT_MODE.
 */
const DOSE_FIGURE = /[\d০-৯]+\s*(?:kg|kgs|কেজি|g|gm|grams?|গ্রাম|ml|মিলি|litre|liter|লিটর)\b/i;
/** The expert-verification referral, in either language. */
const REFERRAL = /উপজেলা কৃষি অফিসার|DAE agronomist/;
/** The review-pending note that `warn` mode appends to served treatment text. */
const REVIEW_PENDING = /এখনো বিশেষজ্ঞ-যাচাইকৃত নয়|not yet agronomist-reviewed/;

afterEach(() => {
  env.AI_UNSOURCED_TREATMENT_MODE = "withhold";
});

describe("sentence splitting", () => {
  it("splits Bangla at the dari and keeps the punctuation", () => {
    expect(splitSentences("প্রথম বাক্য। দ্বিতীয় বাক্য। তৃতীয়।")).toEqual(["প্রথম বাক্য।", "দ্বিতীয় বাক্য।", "তৃতীয়।"]);
  });

  it("splits English at sentence ends, but not inside abbreviations, decimals or numbered steps", () => {
    const text = "Rust appears as pustules. Use fungicides (e.g. tricyclazole) at 0.5 kg/ha. Remove stubble. 4) Rotate crops.";
    expect(splitSentences(text)).toEqual([
      "Rust appears as pustules.",
      "Use fungicides (e.g. tricyclazole) at 0.5 kg/ha.",
      "Remove stubble.",
      "4) Rotate crops.",
    ]);
  });

  it("splits on blank lines and drops empties", () => {
    expect(splitSentences("First.\n\nSecond.\n")).toEqual(["First.", "Second."]);
  });
});

describe("servedGuidance — what an unsourced entry may serve", () => {
  it("withholds every sentence that names or doses an agrochemical input, in both languages, for every built-in entry", () => {
    for (const entry of KNOWLEDGE_BASE) {
      for (const lang of ["bn", "en"] as const) {
        const served = servedGuidance(entry, lang, "withhold");
        for (const sentence of splitSentences(served.text)) {
          expect(containsAgrochemGuidance(sentence), `${entry.id} (${lang}): "${sentence}"`).toBe(false);
          expect(sentence, `${entry.id} (${lang}): "${sentence}"`).not.toMatch(/potash|পটাশ|nitrogen|ওষুধ|triazole|ট্রায়াজল/i);
        }
      }
    }
  });

  it("removes something from every treatment-bearing entry and nothing from the entry without treatment", () => {
    for (const entry of KNOWLEDGE_BASE) {
      const expected = entry.id === "irrigation-general" ? false : true;
      expect(servedGuidance(entry, "bn", "withhold").withheld, entry.id).toBe(expected);
      expect(servedGuidance(entry, "en", "withhold").withheld, entry.id).toBe(expected);
    }
    expect(servedGuidance(KNOWLEDGE_BASE.find((e) => e.id === "irrigation-general")!, "en", "withhold").text).toBe(
      KNOWLEDGE_BASE.find((e) => e.id === "irrigation-general")!.answerEn
    );
  });

  it("keeps the non-treatment sentences of an entry whose guidance is mixed", () => {
    const blast = KNOWLEDGE_BASE.find((e) => e.id === "rice-blast")!;
    const served = servedGuidance(blast, "en", "withhold").text;
    expect(served).toContain("Rice blast appears as spindle-shaped lesions");
    expect(served).toContain("Keep fields drained");
    expect(served).toContain("Remove and burn infected stubble");
    expect(served).not.toContain("fungicides");
    expect(served).not.toContain("nitrogen fertiliser");
  });

  it("serves a REVIEWED entry whole, whatever the mode", () => {
    const urea = KNOWLEDGE_BASE.find((e) => e.id === "rice-urea")!;
    const reviewed = { ...urea, status: "REVIEWED" as const, sourceName: "DAE guide", sourceUrl: "https://example.org/guide", reviewedAt: "2026-12-01" };
    expect(servedGuidance(reviewed, "bn", "withhold")).toEqual({ text: urea.answerBn, withheld: false });
    expect(servedGuidance(reviewed, "en", "warn")).toEqual({ text: urea.answerEn, withheld: false });
  });

  it("warn mode serves an unsourced entry unchanged", () => {
    const urea = KNOWLEDGE_BASE.find((e) => e.id === "rice-urea")!;
    expect(servedGuidance(urea, "bn", "warn")).toEqual({ text: urea.answerBn, withheld: false });
  });
});

describe("the offline engine under AI_UNSOURCED_TREATMENT_MODE", () => {
  const engine = new OfflineAgroEngine();

  it("defaults to withhold: the urea question gets no dose figure, the referral, and no citation", async () => {
    expect(env.AI_UNSOURCED_TREATMENT_MODE).toBe("withhold");
    const answer = await engine.ask("ধানে কত ইউরিয়া দেব?", { lang: "bn", cropName: "ধান" });
    expect(answer.answer).not.toMatch(DOSE_FIGURE);
    expect(answer.answer).not.toContain("৩ কিস্তিতে");
    expect(answer.answer).not.toMatch(REVIEW_PENDING);
    expect(answer.answer).toMatch(REFERRAL);
    expect(answer.lowConfidenceFlag).toBe(true);
    expect(answer.groundedRefs).toEqual([]);
    expect(answer.groundedSources).toEqual([]);
  });

  it("withhold: an entry with mixed guidance serves its non-treatment sentences, flagged low confidence", async () => {
    const answer = await engine.ask("ধানের ব্লাস্ট কীভাবে চিনব?", { lang: "bn", cropName: "ধান" });
    expect(answer.groundedRefs).toContain("rice-blast");
    expect(answer.answer).toContain("জমিতে জমা পানি সরিয়ে");
    expect(answer.answer).not.toMatch(/ছত্রাকনাশক|ইউরিয়া|ট্রাইসাইক্লাজল/);
    expect(answer.answer).toMatch(REFERRAL);
    expect(answer.lowConfidenceFlag).toBe(true);
  });

  it("withhold: an entry without treatment is served exactly as in warn mode", async () => {
    const question = "সেচ কখন দেব?";
    const withheldMode = await engine.ask(question, { lang: "bn" });
    expect(withheldMode.groundedRefs).toContain("irrigation-general");
    env.AI_UNSOURCED_TREATMENT_MODE = "warn";
    const warnMode = await engine.ask(question, { lang: "bn" });
    expect(withheldMode).toEqual(warnMode);
  });

  it("warn: the urea schedule and the review-pending note are served as before", async () => {
    env.AI_UNSOURCED_TREATMENT_MODE = "warn";
    const answer = await engine.ask("ধানে কত ইউরিয়া দেব?", { lang: "bn", cropName: "ধান" });
    expect(answer.answer).toContain("৩ কিস্তিতে");
    expect(answer.answer).toMatch(REVIEW_PENDING);
    expect(answer.groundedRefs).toContain("rice-urea");
  });
});
