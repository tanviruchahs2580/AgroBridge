import { prisma } from "../../infrastructure/database/prisma.js";
import { badRequest } from "../../shared/errors/index.js";
import { afterCursor, splitPage } from "../../shared/utils/cursor.js";

/**
 * One page of the caller's notifications, newest first (DOM-13). `where` is
 * already scoped to the caller; a cursor outside that scope is refused rather
 * than used as an anchor.
 */
export async function listNotificationsPage(where: { userId: string; category?: string }, take: number, cursor?: string) {
  if (cursor && !(await prisma.notification.findFirst({ where: { ...where, id: cursor }, select: { id: true } }))) {
    throw badRequest("Invalid cursor");
  }
  const rows = await prisma.notification.findMany({
    where,
    take: take + 1,
    ...afterCursor(cursor),
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
  return splitPage(rows, take);
}
