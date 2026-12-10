import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Award, Bell, BellOff, Bot, Check, ChevronRight, CloudSun, CreditCard, Megaphone, Package, Settings, Sprout, Tractor } from "lucide-react";
import { api } from "../../lib/api";
import type { AppNotification, NotificationPreferences, NotificationsData } from "../../lib/api-types";
import { invalidate, useResource } from "../../lib/useResource";
import { RESOURCE_KEYS } from "../../lib/resourceKeys";
import { useSession } from "../../lib/session";
import { t } from "../../lib/i18n";
import type { DictKey, Lang } from "../../lib/i18n";
import { formatDateTime, formatNumber } from "../../lib/format";
import { mapError } from "../../lib/errors-ui";
import { notifCategoryLabel } from "../../lib/labels";
import {
  Badge, BlockError, Button, Card, EmptyState, Label, PageHeader, Skeleton, useToast,
} from "../../components/ui";
import { Chip, ChipRow } from "../../components/Chip";
import { notificationRoute } from "./notificationRoute";

const TYPE_ICONS: Record<string, ReactNode> = {
  ORDER: <Package className="h-[18px] w-[18px]" aria-hidden />,
  BOOKING: <Tractor className="h-[18px] w-[18px]" aria-hidden />,
  PROCUREMENT: <Sprout className="h-[18px] w-[18px]" aria-hidden />,
  PAYMENT: <CreditCard className="h-[18px] w-[18px]" aria-hidden />,
  WEATHER: <CloudSun className="h-[18px] w-[18px]" aria-hidden />,
  AI: <Bot className="h-[18px] w-[18px]" aria-hidden />,
  MEMBERSHIP: <Award className="h-[18px] w-[18px]" aria-hidden />,
  SYSTEM: <Megaphone className="h-[18px] w-[18px]" aria-hidden />,
};

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-color)]";

type TabKey = "ALL" | "CRITICAL" | "ACTION" | "INFO";

/**
 * The list payload travels with the tab it was fetched for: only an ALL-tab
 * response carries the *unfiltered* `unread` (a filtered response's `unread` is
 * the count within the filtered items), so the header counts may be taken from
 * an ALL payload and from nothing else.
 */
interface NotificationsFeed {
  tab: TabKey;
  payload: NotificationsData;
}

/** Toggle switch shared by the three preferences; native role=switch semantics. */
function ToggleSwitch({
  id,
  label,
  checked,
  onToggle,
  busy = false,
}: {
  id: string;
  label: string;
  checked: boolean;
  onToggle: () => void;
  /** The switch's own PATCH is in flight — announced, and non-interactive meanwhile. */
  busy?: boolean;
}) {
  return (
    // A 44px-tall button around the 28px track: the hit area meets the touch
    // target while the switch keeps its size.
    <button
      type="button"
      id={id}
      role="switch"
      aria-checked={checked}
      aria-label={label}
      aria-busy={busy || undefined}
      disabled={busy}
      onClick={onToggle}
      className="relative inline-flex h-11 shrink-0 items-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-color)] focus-visible:ring-offset-2 ring-offset-[var(--color-surface-bg)] disabled:cursor-progress"
    >
      <span
        aria-hidden
        className={`relative h-7 w-12 rounded-full transition-colors motion-reduce:transition-none ${checked ? "bg-action" : "bg-stone-300"}`}
      >
        {/* transform, not `left`: the knob moves on the compositor; 2px inset + 20px travel. */}
        <span
          className={`absolute left-0.5 top-0.5 h-6 w-6 rounded-full bg-white shadow transition-transform motion-reduce:transition-none ${checked ? "translate-x-5" : "translate-x-0"}`}
        />
      </span>
    </button>
  );
}

const TABS: { id: TabKey; key: DictKey }[] = [
  { id: "ALL", key: "tabAll" },
  { id: "CRITICAL", key: "notifCategoryCRITICAL" },
  { id: "ACTION", key: "notifCategoryACTION" },
  { id: "INFO", key: "notifCategoryINFO" },
];

const PREFS: [keyof NotificationPreferences, DictKey][] = [
  ["critical", "prefCategoryCritical"],
  ["action", "prefCategoryAction"],
  ["info", "prefCategoryInfo"],
];

/** The row's content; the caller decides whether it is a link or a plain row. */
function NotificationBody({ n, lang, linked }: { n: AppNotification; lang: Lang; linked: boolean }) {
  const unread = !n.readAt;
  return (
    <>
      <span
        aria-hidden
        className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-iconBox ${unread ? "bg-brand-50 text-accent" : "bg-stone-100 text-stone-600"}`}
      >
        {TYPE_ICONS[n.type] ?? <Megaphone className="h-[18px] w-[18px]" aria-hidden />}
      </span>
      <span className="min-w-0 flex-1">
        {/* Unread is a dot, a heavier title and a text equivalent, never colour alone. */}
        {unread && <span className="sr-only">{t("notifUnread", lang)}: </span>}
        <span className="flex items-start gap-2">
          <span className={`min-w-0 flex-1 break-words text-sm ${unread ? "font-semibold text-stone-900" : "font-medium text-stone-800"}`}>{n.title}</span>
          {unread && <span aria-hidden className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-action" />}
        </span>
        <span className="mt-0.5 block break-words text-sm text-stone-700">{n.body}</span>
        <span className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-stone-500">
          {formatDateTime(n.createdAt, lang)}
          {n.category && n.category !== "INFO" && (
            <Badge tone={n.category === "CRITICAL" ? "danger" : "warning"}>{notifCategoryLabel(n.category, lang)}</Badge>
          )}
        </span>
      </span>
      {linked && <ChevronRight aria-hidden className="mt-2 h-4 w-4 shrink-0 text-stone-400" />}
    </>
  );
}

export default function Notifications() {
  const { session } = useSession();
  const lang = session?.lang ?? "bn";
  const toast = useToast();

  const [tab, setTab] = useState<TabKey>("ALL");
  const [markingAll, setMarkingAll] = useState(false);
  /** Preference key whose PATCH is in flight — serializes the switches. */
  const [prefBusy, setPrefBusy] = useState<keyof NotificationPreferences | null>(null);

  // Two endpoints, two independent resources: a failed preferences fetch never
  // hides the list, and vice versa. The category rides `deps`, so switching
  // tabs refetches the list and nothing else.
  const notificationsRes = useResource<NotificationsFeed>(
    RESOURCE_KEYS.notifications,
    async () => {
      const which = tab;
      const payload = await api<NotificationsData>("GET", `/notifications${which === "ALL" ? "" : `?category=${which}`}`);
      return { tab: which, payload };
    },
    [tab]
  );
  const prefsRes = useResource<NotificationPreferences>("notifications-preferences", () => api<NotificationPreferences>("GET", "/notifications/preferences"));

  const items: AppNotification[] = notificationsRes.data?.payload.items ?? [];
  const prefs = prefsRes.data;

  const [unread, setUnread] = useState(0);
  const [metaCounts, setMetaCounts] = useState<{ critical: number; action: number }>({ critical: 0, action: 0 });

  // Meta carries only the critical/action unread counts; INFO is derived
  // client-side. A filtered result never rewrites the header counts, and a
  // failed load leaves the last good ones in place.
  useEffect(() => {
    const feed = notificationsRes.data;
    if (!feed || feed.tab !== "ALL") return;
    setUnread(feed.payload.unread);
    setMetaCounts({ critical: feed.payload.counts?.critical ?? 0, action: feed.payload.counts?.action ?? 0 });
  }, [notificationsRes.data]);

  async function markAll() {
    setMarkingAll(true);
    try {
      await api("POST", "/notifications/read", { all: true });
      // {all:true} marks everything read server-side, so the counters are
      // zero. A filtered tab never recomputes them (only an ALL result does),
      // so they are zeroed here.
      setUnread(0);
      setMetaCounts({ critical: 0, action: 0 });
      invalidate(RESOURCE_KEYS.notifications);
    } catch (err) {
      toast.error(mapError(err, lang));
    } finally {
      setMarkingAll(false);
    }
  }

  /** Opening an unread notification marks it read; best effort, never blocks the navigation. */
  function markOpened(n: AppNotification) {
    if (n.readAt) return;
    void api("POST", "/notifications/read", { ids: [n.id] })
      .then(() => invalidate(RESOURCE_KEYS.notifications))
      .catch(() => {
        /* it stays unread and can still be marked from the list */
      });
  }

  async function togglePref(key: keyof NotificationPreferences) {
    if (!prefs) return;
    // One in-flight toggle at a time: overlapping full-object PATCHes from the
    // same base could undo each other.
    if (prefBusy) return;
    const next: NotificationPreferences = { ...prefs, [key]: !prefs[key] };
    setPrefBusy(key);
    prefsRes.setData(next); // optimistic: the switch moves immediately
    try {
      const saved = await api<NotificationPreferences>("PATCH", "/notifications/preferences", next);
      // The server owns the stored object; take its answer.
      if (saved) prefsRes.setData(saved);
      toast.success(t("prefsSavedToast", lang));
    } catch (err) {
      // Reconcile with the server rather than restoring a snapshot that a
      // newer successful write may have superseded.
      invalidate("notifications-preferences");
      toast.error(mapError(err, lang));
    } finally {
      setPrefBusy(null);
    }
  }

  const infoCount = items.filter((n) => n.category === "INFO" && !n.readAt).length;

  function tabCount(id: TabKey): number | null {
    if (id === "ALL") return unread;
    if (id === "CRITICAL") return metaCounts.critical;
    if (id === "ACTION") return metaCounts.action;
    return tab === "ALL" ? infoCount : null;
  }

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        icon={<Bell className="h-5 w-5" aria-hidden />}
        title={t("notifications", lang)}
        action={
          // Wraps rather than truncating: Bangla labels must stay whole at 360px.
          <div className="flex flex-wrap items-center justify-end gap-2">
            <a
              href="#notif-prefs"
              className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-button px-3 text-sm font-semibold text-stone-700 hover:bg-stone-100 lg:hidden ${FOCUS}`}
            >
              <Settings className="h-4 w-4" aria-hidden /> {t("prefsTitle", lang)}
            </a>
            {unread > 0 && (
              <Button variant="outline" size="sm" loading={markingAll} onClick={() => void markAll()}>
                <Check className="h-4 w-4" aria-hidden /> {t("markAllRead", lang)}
              </Button>
            )}
          </div>
        }
      />

      {/* The one announcement for the unread count; the tab counts are plain text. */}
      <p role="status" className="sr-only">
        {unread > 0 ? `${formatNumber(unread, lang)} ${t("notifUnreadSr", lang)}` : ""}
      </p>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
        <div className="min-w-0 space-y-4">
          {/* Toggle buttons, not role=tab: these filter one list and there is no tabpanel. */}
          <ChipRow label={t("notifications", lang)}>
            {TABS.map((tb) => {
              const count = tabCount(tb.id);
              return (
                <Chip
                  key={tb.id}
                  selected={tab === tb.id}
                  onClick={() => setTab(tb.id)}
                  count={
                    count !== null && count > 0 ? (
                      <>
                        {formatNumber(count, lang)}
                        <span className="sr-only"> {t("notifUnreadSr", lang)}</span>
                      </>
                    ) : undefined
                  }
                >
                  {t(tb.key, lang)}
                </Chip>
              );
            })}
          </ChipRow>

          <BlockError error={notificationsRes.error} retryLabel={t("retry", lang)} onRetry={() => void notificationsRes.reload()} />

          {notificationsRes.loading ? (
            <Card padded={false} className="divide-y divide-surface-border">
              {[0, 1, 2].map((i) => (
                <div key={i} className="flex gap-3 px-4 py-3.5">
                  <Skeleton className="h-9 w-9" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-4 w-2/3" />
                    <Skeleton className="h-3 w-full" />
                  </div>
                </div>
              ))}
            </Card>
          ) : items.length === 0 && !notificationsRes.error ? (
            <EmptyState icon={<BellOff className="h-6 w-6" aria-hidden />} title={t("noNotifications", lang)} />
          ) : items.length > 0 ? (
            <Card padded={false} className="overflow-hidden">
              <ul className="divide-y divide-surface-border">
                {items.map((n) => {
                  const to = notificationRoute(n);
                  return (
                    <li key={n.id}>
                      {to ? (
                        <Link
                          to={to}
                          onClick={() => markOpened(n)}
                          className={`flex min-h-[44px] gap-3 px-4 py-3.5 transition-colors hover:bg-stone-50 focus-visible:ring-inset sm:px-5 ${FOCUS}`}
                        >
                          <NotificationBody n={n} lang={lang} linked />
                        </Link>
                      ) : (
                        <div className="flex gap-3 px-4 py-3.5 sm:px-5">
                          <NotificationBody n={n} lang={lang} linked={false} />
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </Card>
          ) : null}
        </div>

        {/* Preferences: their own resource, so a failure here never touches the list. */}
        <section id="notif-prefs" aria-labelledby="notif-prefs-heading" className="min-w-0 scroll-mt-20">
          {prefs ? (
            <Card>
              <h2 id="notif-prefs-heading" className="card-title text-stone-900">{t("prefsTitle", lang)}</h2>
              <ul className="mt-2 divide-y divide-surface-border">
                {PREFS.map(([key, labelKey]) => (
                  <li key={key} className="flex items-center justify-between gap-3 py-1.5">
                    <Label className="!mb-0 flex-1 cursor-pointer" htmlFor={`pref-${key}`}>
                      {t(labelKey, lang)}
                    </Label>
                    <ToggleSwitch id={`pref-${key}`} label={t(labelKey, lang)} checked={prefs[key]} busy={prefBusy === key} onToggle={() => void togglePref(key)} />
                  </li>
                ))}
              </ul>
            </Card>
          ) : (
            <Card className="space-y-3">
              <h2 id="notif-prefs-heading" className="card-title text-stone-900">{t("prefsTitle", lang)}</h2>
              {prefsRes.loading ? (
                <Skeleton className="h-24 w-full" />
              ) : (
                <BlockError
                  error={prefsRes.error ? t("errorGeneric", lang) : null}
                  retryLabel={t("retry", lang)}
                  onRetry={() => void prefsRes.reload()}
                />
              )}
            </Card>
          )}
        </section>
      </div>
    </div>
  );
}
