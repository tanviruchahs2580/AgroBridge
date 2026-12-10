import type { AppNotification } from "../../lib/api-types";

/**
 * The in-app screen a notification is about, when one clearly exists. Only
 * list screens are targeted: the app has no per-order or per-booking route, so
 * a row opens the list that holds the item rather than inventing a deep link.
 * The reference type is the more specific signal; the notification type is the
 * fallback. Anything else (weather, system notices) stays a plain row.
 */
const REF_ROUTES: Record<string, string> = {
  ORDER: "/orders",
  BOOKING: "/services",
  PROCUREMENT_ORDER: "/sell",
  PAYMENT: "/wallet",
  WITHDRAWAL: "/wallet",
  DISEASE_CASE: "/advisor",
};

const TYPE_ROUTES: Record<string, string> = {
  ORDER: "/orders",
  BOOKING: "/services",
  PROCUREMENT: "/sell",
  PAYMENT: "/wallet",
  MEMBERSHIP: "/wallet",
  AI: "/advisor",
};

export function notificationRoute(n: Pick<AppNotification, "type" | "refType">): string | null {
  return (n.refType ? REF_ROUTES[n.refType] : undefined) ?? TYPE_ROUTES[n.type] ?? null;
}
