import { retrieve, KbEntry, KB_VERSION, kbVersionOf, sourceRefOf } from "./knowledge.js";
import {
  AiContext,
  AiAnswer,
  abstainAnswer,
  expertVerificationNote,
  unreviewedTreatmentNote,
  unreviewedTreatmentRequired,
  LOW_CONFIDENCE_THRESHOLD,
  AiProvider,
} from "./types.js";
import { retrievalConfidence } from "./scoring.js";
import { servedGuidance, UnsourcedTreatmentMode } from "./treatment.js";
import { env } from "../../config/env.js";

/**
 * Deterministic, grounded, offline AI engine.
 * Retrieves from the curated KB; never fabricates beyond retrieved entries;
 * attaches an explicit expert-verification note when confidence is low, and a
 * review-pending note when unsourced chemical-input guidance is served (A4-09).
 */
export class OfflineAgroEngine implements AiProvider {
  readonly name = "offline-agro-engine";
  readonly model = "kb-retrieval-v1";

  /**
   * Version of the corpus this instance retrieves from. Production engines use
   * the frozen `KB_VERSION` constant; an evaluation-only corpus override
   * (degradation runs) gets its own content hash so a test answer can never
   * masquerade as grounded in the production KB.
   */
  private readonly kbVersion: string;

  /**
   * `corpus` and `treatmentMode` are evaluation-only overrides (degradation
   * runs); production constructs the engine with no arguments, retrieves from
   * the built-in KB and follows AI_UNSOURCED_TREATMENT_MODE.
   */
  constructor(
    private readonly opts: { corpus?: KbEntry[]; treatmentMode?: UnsourcedTreatmentMode } = {}
  ) {
    this.kbVersion = opts.corpus ? kbVersionOf(opts.corpus) : KB_VERSION;
  }

  // eslint-disable-next-line @typescript-eslint/require-await -- async by provider contract (hosted engines await I/O); the offline engine retrieves synchronously.
  async ask(question: string, ctx: AiContext): Promise<AiAnswer> {
    const q = question.toLowerCase();
    const { entries, scores } = retrieve(q, ctx.cropName, this.opts.corpus);

    if (entries.length === 0) {
      return {
        answer: abstainAnswer(ctx.lang),
        confidence: 0.3,
        provider: this.name,
        model: this.model,
        lowConfidenceFlag: true,
        groundedRefs: [],
        groundedSources: [],
        kbVersion: this.kbVersion,
      };
    }

    const primary = entries[0];
    // The trailing line names the entry the answer came from, in the answer's
    // own language: a Bengali answer ending in an English corpus title asked the
    // farmer to read a language they may not have chosen (seen on the live
    // advisor). The resolved source row below the answer still carries both
    // titles, so nothing is lost for a Bengali reader.
    const primaryTitle = ctx.lang === "bn" ? primary.titleBn ?? primary.titleEn : primary.titleEn;
    // An unsourced entry serves its non-treatment sentences only (treatment.ts).
    const guidance = servedGuidance(primary, ctx.lang, this.opts.treatmentMode ?? env.AI_UNSOURCED_TREATMENT_MODE);
    // An entry that is all treatment leaves nothing to serve: the answer is the
    // abstention, and nothing from the entry is cited.
    if (guidance.withheld && !guidance.text) {
      return {
        answer: abstainAnswer(ctx.lang),
        confidence: 0.3,
        provider: this.name,
        model: this.model,
        lowConfidenceFlag: true,
        groundedRefs: [],
        groundedSources: [],
        kbVersion: this.kbVersion,
      };
    }
    const answer = guidance.text + "\n\n— " + primaryTitle;

    // Calibrated confidence: an entry's stored confidence is only earned by
    // multi-hit / phrase matches; a single keyword hit lands in "probably right
    // topic" territory. Reporting the stored value verbatim (the old behaviour)
    // advertised off-topic answers at 85% just because one keyword matched.
    // Scores are TOPICAL: the farm-context hint only breaks ranking ties and is
    // excluded here, so farm state cannot inflate the reported confidence.
    const topical = Number(retrievalConfidence(entries, scores).toFixed(2));
    // Guidance with its treatment removed is not the reviewed answer, whatever
    // the topical score, so it is reported in the low-confidence band.
    const confidence = guidance.withheld ? Math.min(topical, LOW_CONFIDENCE_THRESHOLD - 0.05) : topical;
    const lowConfidenceFlag = guidance.withheld || topical < LOW_CONFIDENCE_THRESHOLD;

    let text = answer;
    if (lowConfidenceFlag) {
      text += expertVerificationNote(ctx.lang);
    }
    // A4-09: an answer that names or doses an agrochemical input must be either
    // source-reviewed or explicitly flagged unverified. Every built-in entry is
    // currently UNSOURCED, so chemical guidance carries the review-pending note
    // regardless of the (heuristic) confidence band. Shared with the hosted
    // adapter via `unreviewedTreatmentRequired` (F-44).
    if (unreviewedTreatmentRequired(guidance.withheld ? guidance.text : answer, entries)) {
      text += unreviewedTreatmentNote(ctx.lang);
    }

    return {
      answer: text,
      confidence,
      provider: this.name,
      model: this.model,
      lowConfidenceFlag,
      groundedRefs: entries.map((e) => e.id),
      groundedSources: entries.map(sourceRefOf),
      kbVersion: this.kbVersion,
    };
  }
}
