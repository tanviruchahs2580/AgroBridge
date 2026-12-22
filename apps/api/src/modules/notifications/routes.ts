import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../infrastructure/database/prisma.js";
import { requireAuth } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import { ok } from "../../middleware/context.js";
import { getAuth } from "../../shared/auth-context.js";
import { cursorQuery, NEXT_CURSOR_HEADER } from "../../shared/utils/cursor.js";
import { listNotificationsPage } from "./service.js";

const NOTIFICATIONS_PER_PAGE = 100;

export const notificationsRouter = Router();
notificationsRouter.use(requireAuth);

const listQuery = z.object({
  // Case-insensitive on input; unknown categories are rejected (400) instead of
  // silently returning the unfiltered list.
  category: z
    .string()
    .transform((s) => s.toUpperCase())
    .pipe(z.enum(["CRITICAL", "ACTION", "INFO"]))
    .optional(),
  // DOM-13: the list pages past its 100-row cap; the next cursor is the
  // X-Next-Cursor response header, so the body keeps its shape.
  cursor: cursorQuery,
});
notificationsRouter.get("/", validate({ query: listQuery }), async (req, res, next) => {
  try {
    const { category, cursor } = req.query as unknown as z.infer<typeof listQuery>;
    const where = {
      userId: getAuth(req).userId,
      ...(category ? { category } : {}),
    };
    const [page, unreadCritical, unreadAction, unreadInfo] = await Promise.all([
      listNotificationsPage(where, NOTIFICATIONS_PER_PAGE, cursor),
      prisma.notification.count({ where: { userId: getAuth(req).userId, readAt: null, category: "CRITICAL" } }),
      prisma.notification.count({ where: { userId: getAuth(req).userId, readAt: null, category: "ACTION" } }),
      prisma.notification.count({ where: { userId: getAuth(req).userId, readAt: null, category: "INFO" } }),
    ]);
    if (page.nextCursor) res.setHeader(NEXT_CURSOR_HEADER, page.nextCursor);
    const notifications = page.items;
    ok(res, {
      items: notifications,
      unread: notifications.filter((n: { readAt: Date | null }) => !n.readAt).length,
      counts: { critical: unreadCritical, action: unreadAction, info: unreadInfo },
    });
  } catch (e) {
    next(e);
  }
});

// ---- Category preferences (which categories reach the app badge) ----

type Prefs = { critical: boolean; action: boolean; info: boolean };
const DEFAULT_PREFS: Prefs = { critical: true, action: true, info: true };

/** PATCH semantics (DOM-12): a category the body omits keeps its stored value. */
const prefsPatchSchema = z.object({
  critical: z.boolean().optional(),
  action: z.boolean().optional(),
  info: z.boolean().optional(),
});

/** Stored preferences over the defaults; a corrupted blob reads as the defaults. */
function readPrefs(stored: string | null | undefined): Prefs {
  if (!stored) return { ...DEFAULT_PREFS };
  try {
    return { ...DEFAULT_PREFS, ...(JSON.parse(stored) as Partial<Prefs>) };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

notificationsRouter.get("/preferences", async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: getAuth(req).userId }, select: { notificationPrefs: true } });
    ok(res, readPrefs(user?.notificationPrefs));
  } catch (e) {
    next(e);
  }
});

notificationsRouter.patch("/preferences", validate({ body: prefsPatchSchema }), async (req, res, next) => {
  try {
    const userId = getAuth(req).userId;
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { notificationPrefs: true } });
    const changes = Object.fromEntries(Object.entries(req.body as z.infer<typeof prefsPatchSchema>).filter(([, v]) => v !== undefined));
    const merged: Prefs = { ...readPrefs(user?.notificationPrefs), ...changes };
    await prisma.user.update({ where: { id: userId }, data: { notificationPrefs: JSON.stringify(merged) } });
    ok(res, merged);
  } catch (e) {
    next(e);
  }
});

notificationsRouter.post(
  "/read",
  validate({ body: z.object({ ids: z.array(z.string()).max(200).optional(), all: z.boolean().optional() }) }),
  async (req, res, next) => {
    try {
      const { ids, all } = req.body as { ids?: string[]; all?: boolean };
      if (all) {
        await prisma.notification.updateMany({ where: { userId: getAuth(req).userId, readAt: null }, data: { readAt: new Date() } });
      } else if (ids?.length) {
        await prisma.notification.updateMany({ where: { userId: getAuth(req).userId, id: { in: ids } }, data: { readAt: new Date() } });
      }
      ok(res, { updated: true });
    } catch (e) {
      next(e);
    }
  }
);
