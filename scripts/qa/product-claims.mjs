/**
 * Phrases that describe the product as more than it ships (MP-PRD-07).
 *
 * The advisor is keyword retrieval over a pilot knowledge base that is not yet
 * agronomist-reviewed, and a disease photo is queued for a person to review —
 * no model classifies it. A document that states what ships must not call the
 * product "AI-powered" or the knowledge base a "curated Bangladesh-crop
 * knowledge base". The in-app name ("AI Agro Agent") is a UI-copy decision the
 * owner owns (master plan D-23), so it is deliberately not listed here.
 */
const OVERCLAIM = /\bAI[- ]powered\b|curated Bangladesh-crop knowledge base/gi;

/** Every overclaiming phrase in `text`, in order of appearance. */
export function overclaims(text) {
  return text.match(OVERCLAIM) ?? [];
}
