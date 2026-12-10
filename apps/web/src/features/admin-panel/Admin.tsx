import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Banknote, Bot, ClipboardList, Clock3, Home as HomeIcon, Package, Search, ShieldCheck, Sprout, UserCheck, Users } from "lucide-react";
import { api } from "../../lib/api";
import type { AdminAnalyticsSummary, AdminAuditLogsData, AdminMetrics, AdminUser, AdminUsersData, AdminWithdrawalItem } from "../../lib/api-types";
import { invalidate, useResource } from "../../lib/useResource";
import { useSession } from "../../lib/session";
import { t } from "../../lib/i18n";
import type { DictKey } from "../../lib/i18n";
import { formatBDT, formatDateTime, formatNumber } from "../../lib/format";
import { channelLabel, roleLabel, tierLabel, userStatusLabel } from "../../lib/labels";
import { mapError } from "../../lib/errors-ui";
import {
  Badge, BlockError, Button, Card, EmptyState, Input, PageHeader, Skeleton, StatTile, useConfirm, useToast,
} from "../../components/ui";
import { analyticsEventLabel, auditActionLabel, humanizeCode } from "./adminLabels";

const FOCUS_RING =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-color)] focus-visible:ring-offset-2 ring-offset-[var(--color-surface-bg)]";

/**
 * A destructive action that still sits on every row: outline, danger-coloured
 * text, and the fill only on hover. The confirm dialog carries the weight.
 */

const ELEVATED_ROLES = new Set(["ADMIN", "SUPER_ADMIN"]);

type MetricTone = "brand" | "sky" | "ai" | "warning" | "success";

/** Card with a title row (title + optional count) and edge-to-edge body. */
function Panel({ title, count, countTone = "default", action, children }: { title: string; count?: string; countTone?: "default" | "warning"; action?: ReactNode; children: ReactNode }) {
  return (
    <Card padded={false} className="min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 pb-3 pt-4 sm:px-5">
        <div className="flex min-w-0 items-center gap-2">
          <h2 className="card-title text-stone-900">{title}</h2>
          {count !== undefined && <Badge tone={countTone} className="tabular-nums">{count}</Badge>}
        </div>
        {action}
      </div>
      {children}
    </Card>
  );
}

export default function AdminPanel() {
  const { session } = useSession();
  const lang = session?.lang ?? "bn";
  const toast = useToast();
  const confirm = useConfirm();

  /**
   * Fail closed on the role, synchronously, so a non-admin never sees the
   * console paint while the guarded reads are in flight. The server is still
   * the authority (every /admin route refuses a farmer with 403); this mirrors
   * the shell's own decision about the admin nav link (App.tsx).
   */
  const roleDenied = !session || (session.role !== "ADMIN" && session.role !== "SUPER_ADMIN");
  const selfId = session?.userId;

  const [search, setSearch] = useState("");
  const [denied, setDenied] = useState(false);
  // Per-row draft regions (PATCH on save)
  const [regionDrafts, setRegionDrafts] = useState<Record<string, string>>({});
  const [rowBusy, setRowBusy] = useState<string | null>(null);

  /**
   * A 403 is the role guard, not a section failure: the page shows the denied
   * state (`e2e/admin-guard.spec.ts`) instead of a "forbidden" banner.
   * Returns true when it was a 403.
   */
  function guard403(err: unknown): boolean {
    if ((err as { status?: number }).status === 403) {
      setDenied(true);
      return true;
    }
    return false;
  }

  /**
   * Read that carries the guard: a 403 from metrics, users or the audit log
   * flips the whole panel to denied. Analytics and withdrawals stay plain reads
   * whose failures remain their own section's state.
   */
  async function guardedGet<T>(path: string): Promise<T> {
    try {
      return await api<T>("GET", path);
    } catch (err) {
      guard403(err);
      throw err;
    }
  }

  // Debounced search (400 ms): the input updates on every keystroke, and the
  // users resource depends on the settled term.
  const [searchTerm, setSearchTerm] = useState("");
  useEffect(() => {
    const h = setTimeout(() => setSearchTerm(search), 400);
    return () => clearTimeout(h);
  }, [search]);

  // Five independent reads: each section owns its skeleton, error and retry.
  const metricsRes = useResource<AdminMetrics>("admin-metrics", () => guardedGet<AdminMetrics>("/admin/metrics"));
  const usersRes = useResource<AdminUsersData>(
    "admin-users",
    () => guardedGet<AdminUsersData>(`/admin/users?pageSize=50${searchTerm ? `&search=${encodeURIComponent(searchTerm)}` : ""}`),
    [searchTerm]
  );
  const auditRes = useResource<AdminAuditLogsData>("admin-audit-logs", () => guardedGet<AdminAuditLogsData>("/admin/audit-logs?pageSize=30"));
  const analyticsRes = useResource<AdminAnalyticsSummary>("admin-analytics", () => api<AdminAnalyticsSummary>("GET", "/admin/analytics/summary"));
  const withdrawalsRes = useResource<AdminWithdrawalItem[]>("admin-withdrawals", () => api<AdminWithdrawalItem[]>("GET", "/admin/withdrawals?status=PENDING"));

  const metrics = metricsRes.data;
  const users = usersRes.data?.items ?? [];
  const audit = auditRes.data?.items ?? [];
  const analytics = analyticsRes.data;
  const withdrawals = withdrawalsRes.data ?? [];

  async function toggleSuspend(u: AdminUser) {
    const suspending = u.status !== "SUSPENDED";
    const okToAct = await confirm(
      suspending
        ? {
            title: t("suspendConfirmTitle", lang),
            body: t("suspendConfirmBody", lang, { name: u.fullName }),
            danger: true,
            confirmLabel: t("actionSuspend", lang),
            cancelLabel: t("cancel", lang),
          }
        : {
            title: t("reactivateConfirmTitle", lang),
            confirmLabel: t("actionReactivate", lang),
            cancelLabel: t("cancel", lang),
          }
    );
    if (!okToAct) return;
    setRowBusy(u.id);
    try {
      await api("PATCH", `/admin/users/${u.id}`, { status: suspending ? "SUSPENDED" : "ACTIVE" });
      toast.success(t("userUpdatedToast", lang));
      invalidate("admin-users");
    } catch (err) {
      if (!guard403(err)) toast.error(mapError(err, lang));
    } finally {
      setRowBusy(null);
    }
  }

  async function saveRegion(u: AdminUser) {
    const value = (regionDrafts[u.id] ?? u.region ?? "").trim();
    if (value === (u.region ?? "")) return;
    setRowBusy(u.id);
    try {
      await api("PATCH", `/admin/users/${u.id}`, { region: value || null });
      toast.success(t("regionSavedToast", lang));
      // Show the edit at once, then reconcile: the PATCH reply does not echo
      // `region`, so only the reload can make the row the server's value.
      const current = usersRes.data;
      if (current) {
        usersRes.setData({
          ...current,
          items: current.items.map((x) => (x.id === u.id ? { ...x, region: value || null } : x)),
        });
      }
      invalidate("admin-users");
    } catch (err) {
      if (!guard403(err)) toast.error(mapError(err, lang));
    } finally {
      setRowBusy(null);
    }
  }

  async function decide(w: AdminWithdrawalItem, action: "APPROVE" | "REJECT") {
    const okToAct = await confirm({
      title: `${t(action === "APPROVE" ? "actionApprove" : "actionReject", lang)} · ${w.refNo}`,
      body: action === "APPROVE" ? t("wdApproveConfirmBody", lang, { amount: formatBDT(w.amountPaisa, lang) }) : t("wdRejectConfirmBody", lang),
      danger: action === "REJECT",
      confirmLabel: t(action === "APPROVE" ? "actionApprove" : "actionReject", lang),
      cancelLabel: t("cancel", lang),
    });
    if (!okToAct) return;
    setRowBusy(w.id);
    try {
      await api("POST", `/admin/withdrawals/${w.id}/decision`, { action });
      toast.success(t(action === "APPROVE" ? "withdrawalApprovedToast" : "withdrawalRejectedToast", lang));
      invalidate("admin-withdrawals");
    } catch (err) {
      if (!guard403(err)) toast.error(mapError(err, lang));
    } finally {
      setRowBusy(null);
    }
  }

  if (denied || roleDenied) {
    return (
      <div className="mx-auto mt-10 max-w-md">
        <EmptyState icon={<ShieldCheck className="h-6 w-6" aria-hidden />} title={t("adminOnly", lang)} />
      </div>
    );
  }

  const tiles: { labelKey: DictKey; value: string; icon: ReactNode; tone: MetricTone }[] = metrics
    ? [
        { labelKey: "farmers", value: formatNumber(metrics.farmers, lang), icon: <Users className="h-5 w-5" />, tone: "brand" },
        { labelKey: "metricActiveFarmers", value: formatNumber(metrics.activeFarmers, lang), icon: <UserCheck className="h-5 w-5" />, tone: "brand" },
        { labelKey: "farms", value: formatNumber(metrics.farms, lang), icon: <HomeIcon className="h-5 w-5" />, tone: "brand" },
        { labelKey: "metricActiveCrops", value: formatNumber(metrics.activeCrops, lang), icon: <Sprout className="h-5 w-5" />, tone: "brand" },
        { labelKey: "orders", value: formatNumber(metrics.orders, lang), icon: <Package className="h-5 w-5" />, tone: "sky" },
        { labelKey: "bookings", value: formatNumber(metrics.bookings, lang), icon: <ClipboardList className="h-5 w-5" />, tone: "sky" },
        { labelKey: "metricPendingProcurement", value: formatNumber(metrics.pendingProcurement, lang), icon: <Clock3 className="h-5 w-5" />, tone: "warning" },
        { labelKey: "revenue", value: formatBDT(metrics.revenuePaisa, lang), icon: <Banknote className="h-5 w-5" />, tone: "success" },
        { labelKey: "metricAiQueries", value: formatNumber(metrics.aiAdvisoryQueries, lang), icon: <Bot className="h-5 w-5" />, tone: "ai" },
      ]
    : [];

  // An unknown tier still reads as words, not as a raw enum.
  const tierText = (raw: string) => {
    const label = tierLabel(raw, lang);
    return label !== raw ? label : humanizeCode(raw);
  };

  const usersTotal = usersRes.data?.total;
  const th = "px-3 py-2.5 font-medium first:pl-4 last:pr-4 sm:first:pl-5 sm:last:pr-5";
  const td = "px-3 py-3 align-middle first:pl-4 last:pr-4 sm:first:pl-5 sm:last:pr-5";

  return (
    <div className="min-w-0 space-y-5">
      <nav aria-label={t("breadcrumbNavAria", lang)} className="-mb-3 text-sm text-stone-500">
        <ol className="flex items-center gap-1">
          <li>
            <Link to="/" className={`-ml-1 inline-flex min-h-[44px] items-center rounded-md px-1 text-link hover:underline ${FOCUS_RING}`}>
              {t("home", lang)}
            </Link>
          </li>
          <li aria-hidden>/</li>
          <li aria-current="page">{t("admin", lang)}</li>
        </ol>
      </nav>
      <PageHeader icon={<ShieldCheck className="h-5 w-5" aria-hidden />} title={t("adminControlTower", lang)} />

      {/* The banner sits above the tiles, not instead of them: a failed reload
          keeps the last-known numbers on screen with the error marking them. */}
      <BlockError error={metricsRes.error} retryLabel={t("retry", lang)} onRetry={() => void metricsRes.reload()} />
      {metrics ? (
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {tiles.map((c) => (
            <StatTile key={c.labelKey} icon={c.icon} tone={c.tone} value={c.value} label={t(c.labelKey, lang)} />
          ))}
        </section>
      ) : metricsRes.loading ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
            <Skeleton key={i} className="h-[74px] w-full rounded-card" />
          ))}
        </div>
      ) : null}

      {/* Withdrawal approval queue: the one panel that waits on the operator. */}
      <Panel
        title={t("withdrawalsQueue", lang)}
        count={withdrawalsRes.loading || withdrawalsRes.error ? undefined : formatNumber(withdrawals.length, lang)}
        countTone={withdrawals.length > 0 ? "warning" : "default"}
      >
        <div className="px-4 pb-4 empty:hidden sm:px-5">
          <BlockError error={withdrawalsRes.error} retryLabel={t("retry", lang)} onRetry={() => void withdrawalsRes.reload()} />
          {withdrawalsRes.loading ? (
            <div className="space-y-2">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : withdrawals.length === 0 && !withdrawalsRes.error ? (
            // A failed queue must not read as "nothing pending".
            <p className="text-sm text-stone-500">{t("noWithdrawals", lang)}</p>
          ) : null}
        </div>
        {!withdrawalsRes.loading && withdrawals.length > 0 && (
          <ul className="divide-y divide-surface-border border-t border-surface-border">
            {withdrawals.map((w) => (
              <li key={w.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-stone-900">
                    <span className="tabular-nums">{formatBDT(w.amountPaisa, lang)}</span> · {channelLabel(w.channel, lang)}
                  </p>
                  <p className="mt-0.5 text-xs text-stone-500">
                    {w.refNo} · {w.user?.fullName ?? "—"}
                    {w.destination ? ` · ${t("destinationLabel", lang)}: ${w.destination}` : ""} · {formatDateTime(w.createdAt, lang)}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button variant="danger-outline" size="sm" loading={rowBusy === w.id} onClick={() => void decide(w, "REJECT")}>
                    {t("actionReject", lang)}
                  </Button>
                  <Button size="sm" loading={rowBusy === w.id} onClick={() => void decide(w, "APPROVE")}>
                    {t("actionApprove", lang)}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      {/* User directory */}
      <Panel
        title={t("users", lang)}
        count={usersTotal !== undefined ? formatNumber(usersTotal, lang) : undefined}
        action={
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-500" aria-hidden />
            <Input
              type="search"
              aria-label={t("searchUsersAria", lang)}
              placeholder={t("searchPh", lang)}
              className="pl-10"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        }
      >
        {usersRes.error && (
          <div className="px-4 pb-3 sm:px-5">
            <BlockError error={usersRes.error} retryLabel={t("retry", lang)} onRetry={() => void usersRes.reload()} />
          </div>
        )}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead className="border-y border-surface-border bg-surface-subdued text-xs text-stone-500">
              <tr>
                <th scope="col" className={th}>{t("thName", lang)}</th>
                <th scope="col" className={th}>{t("thPhone", lang)}</th>
                <th scope="col" className={th}>{t("thRole", lang)}</th>
                <th scope="col" className={th}>{t("thTier", lang)}</th>
                <th scope="col" className={th}>{t("thStatus", lang)}</th>
                <th scope="col" className={th}>{t("thRegion", lang)}</th>
                <th scope="col" className={th}><span className="sr-only">{t("actionSuspend", lang)}</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-border">
              {usersRes.loading &&
                users.length === 0 &&
                [0, 1, 2].map((i) => (
                  <tr key={i}>
                    <td colSpan={7} className={td}><Skeleton className="h-8 w-full" /></td>
                  </tr>
                ))}
              {users.map((u) => {
                const isSelf = Boolean(selfId) && u.id === selfId;
                return (
                  <tr key={u.id} className="hover:bg-stone-50">
                    <td className={td}>
                      <span className="font-medium text-stone-900">{u.fullName}</span>
                      {isSelf && <Badge tone="outline" className="ml-2">{t("adminYou", lang)}</Badge>}
                    </td>
                    <td className={`${td} tabular-nums text-stone-700`}>{u.phone}</td>
                    <td className={td}>
                      <Badge tone={ELEVATED_ROLES.has(u.role) ? "brand" : "default"}>{roleLabel(u.role, lang)}</Badge>
                    </td>
                    <td className={`${td} text-stone-700`}>{u.farmerProfile?.membershipTier ? tierText(u.farmerProfile.membershipTier) : "—"}</td>
                    <td className={td}>
                      <Badge tone={u.status === "ACTIVE" ? "success" : "danger"}>{userStatusLabel(u.status, lang)}</Badge>
                    </td>
                    <td className={td}>
                      <div className="flex items-center gap-1.5">
                        <div className="w-40">
                          <Input
                            aria-label={`${t("thRegion", lang)} — ${u.fullName}`}
                            defaultValue={u.region ?? ""}
                            onChange={(e) => setRegionDrafts((prev) => ({ ...prev, [u.id]: e.target.value }))}
                            placeholder={t("regionPlaceholder", lang)}
                            disabled={rowBusy === u.id}
                          />
                        </div>
                        <Button variant="ghost" size="sm" disabled={rowBusy === u.id} onClick={() => void saveRegion(u)}>
                          {t("save", lang)}
                        </Button>
                      </div>
                    </td>
                    <td className={`${td} text-right`}>
                      {/* No suspend control on the operator's own row: suspending
                          yourself ends your session and locks you out. */}
                      {!isSelf && (
                        <Button
                          variant={u.status === "SUSPENDED" ? "outline" : "danger-outline"}
                          size="sm"
                          loading={rowBusy === u.id}
                          onClick={() => void toggleSuspend(u)}
                        >
                          {u.status === "SUSPENDED" ? t("actionReactivate", lang) : t("actionSuspend", lang)}
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {!usersRes.loading && users.length === 0 && !usersRes.error && (
                <tr>
                  <td colSpan={7} className="px-4 py-6 text-center text-sm text-stone-500">{t("adminNoEntries", lang)}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Panel>

      <div className="grid gap-5 lg:grid-cols-[360px_minmax(0,1fr)] lg:items-start">
        {/* Analytics events summary */}
        <Panel title={analytics ? t("analyticsSummary", lang, { days: formatNumber(analytics.windowDays, lang) }) : t("analyticsHeading", lang)}>
          <div className="px-4 pb-4 empty:hidden sm:px-5">
            <BlockError error={analyticsRes.error} retryLabel={t("retry", lang)} onRetry={() => void analyticsRes.reload()} />
            {analyticsRes.loading ? (
              <Skeleton className="h-24 w-full" />
            ) : analytics && analytics.events.length === 0 ? (
              <p className="text-sm text-stone-500">{t("adminNoEntries", lang)}</p>
            ) : null}
          </div>
          {!analyticsRes.loading && analytics && analytics.events.length > 0 && (
            <ul className="divide-y divide-surface-border border-t border-surface-border">
              {analytics.events.map((ev) => (
                <li key={ev.name} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm sm:px-5">
                  {/* The raw event name stays on hover for operators who search logs by it. */}
                  <span className="min-w-0 break-words text-stone-800" title={ev.name}>{analyticsEventLabel(ev.name, lang)}</span>
                  <span className="shrink-0 font-semibold tabular-nums text-stone-900">{formatNumber(ev.count, lang)}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        {/* Audit log */}
        <Panel title={t("auditLogs", lang)}>
          <div className="px-4 pb-4 empty:hidden sm:px-5">
            <BlockError error={auditRes.error} retryLabel={t("retry", lang)} onRetry={() => void auditRes.reload()} />
            {auditRes.loading ? (
              <Skeleton className="h-24 w-full" />
            ) : audit.length === 0 && !auditRes.error ? (
              <p className="text-sm text-stone-500">{t("adminNoEntries", lang)}</p>
            ) : null}
          </div>
          {!auditRes.loading && audit.length > 0 && (
            // No inner scroll box: the page scrolls, so the list needs no focus stop of its own.
            <div className="border-t border-surface-border">
              <ul className="divide-y divide-surface-border">
                {audit.map((a) => {
                  const { label, known } = auditActionLabel(a.action, lang);
                  const who = a.actor?.fullName ? `${a.actor.fullName} (${roleLabel(a.actor.role ?? "", lang)})` : null;
                  const meta = [who, known ? null : a.entityType].filter(Boolean).join(" · ");
                  return (
                    <li key={a.id} className="flex items-start justify-between gap-3 px-4 py-2.5 sm:px-5">
                      <div className="min-w-0">
                        <p className="break-words text-sm font-medium text-stone-900" title={a.action}>{label}</p>
                        {meta && <p className="mt-0.5 break-words text-xs text-stone-500">{meta}</p>}
                      </div>
                      <time dateTime={a.createdAt} className="shrink-0 text-xs tabular-nums text-stone-500">
                        {formatDateTime(a.createdAt, lang)}
                      </time>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}
