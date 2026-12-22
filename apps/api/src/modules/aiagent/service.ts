import { KNOWLEDGE_BASE, sourceRefOf, type KbSourceRef } from "../../providers/ai/knowledge.js";

/**
 * Stored `groundedRefs` may point at KB entries removed after the answer was
 * persisted. Resolve them against the current KB at read time and return
 * only refs that still exist, preserving stored order. The field is
 * additive, so existing clients keep working; a removed entry simply
 * disappears from a history row instead of being served as a live citation.
 */
export function liveGroundedRefs(stored: string | null): string[] {
  if (!stored) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(stored);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const live = new Set(KNOWLEDGE_BASE.map((e) => e.id));
  const out: string[] = [];
  for (const ref of parsed) {
    if (typeof ref === "string" && live.has(ref) && !out.includes(ref)) out.push(ref);
  }
  return out;
}

/**
 * Live citation metadata for a set of grounded ids. Unknown ids — an entry
 * removed after the answer was stored — resolve to nothing rather than to a
 * guessed title, and the order of the incoming ids is preserved.
 */
export function liveGroundedSources(ids: string[]): KbSourceRef[] {
  const byId = new Map(KNOWLEDGE_BASE.map((e) => [e.id, e]));
  const out: KbSourceRef[] = [];
  for (const id of ids) {
    const entry = byId.get(id);
    if (entry) out.push(sourceRefOf(entry));
  }
  return out;
}
