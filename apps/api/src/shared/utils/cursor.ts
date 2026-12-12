import { z } from "zod";

/**
 * Keyset paging over `id` (DOM-13). A list fetches `take + 1` rows ordered by
 * its sort key with `id` as the tie-break; the extra row only says whether
 * another page exists. The next cursor is the last returned row's id, sent in
 * the `X-Next-Cursor` response header so list bodies keep their shape.
 *
 * The caller must check that the cursor row belongs to the same scoped list
 * before using it as an anchor (`cursorBelongs`): Prisma resolves a cursor by
 * id alone, so a foreign id would otherwise position the page by another
 * tenant's row.
 */
export const NEXT_CURSOR_HEADER = "X-Next-Cursor";

export const cursorQuery = z.string().trim().min(1).max(64).optional();

export function splitPage<T extends { id: string }>(rows: T[], take: number): { items: T[]; nextCursor: string | null } {
  if (rows.length <= take) return { items: rows, nextCursor: null };
  const items = rows.slice(0, take);
  return { items, nextCursor: items[items.length - 1]?.id ?? null };
}

/** Prisma `findMany` arguments for the page after `cursor` (none for the first page). */
export function afterCursor(cursor: string | undefined): { cursor?: { id: string }; skip?: number } {
  return cursor ? { cursor: { id: cursor }, skip: 1 } : {};
}
