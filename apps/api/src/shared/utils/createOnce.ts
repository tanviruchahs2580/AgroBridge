/**
 * Create a row at most once per client idempotency key (PLT-12).
 *
 * With no key this is a plain create. With a key: an existing row for the key
 * is replayed before anything is written; otherwise the row is created, and a
 * unique-constraint conflict (P2002 — a concurrent request with the same key
 * committed first) replays the winner. `replayed` tells the caller to skip the
 * side effects (notifications, audit) that belong to the first request only.
 * The composite unique index on (userId, clientRequestId) is what makes the
 * race safe; this function only turns its conflict into a replay.
 */
export async function createOnce<T>(
  key: string | undefined,
  find: (key: string) => Promise<T | null>,
  create: () => Promise<T>,
): Promise<{ row: T; replayed: boolean }> {
  if (!key) return { row: await create(), replayed: false };
  const existing = await find(key);
  if (existing) return { row: existing, replayed: true };
  try {
    return { row: await create(), replayed: false };
  } catch (e) {
    if ((e as { code?: unknown }).code !== "P2002") throw e;
    const winner = await find(key);
    if (!winner) throw e;
    return { row: winner, replayed: true };
  }
}
