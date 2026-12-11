import { useState } from "react";
import { Link } from "react-router-dom";
import { api, apiRaw } from "../../lib/api";
import type { OrderWithItems } from "../../lib/api-types";
import { invalidate, useResource } from "../../lib/useResource";
import { useSession } from "../../lib/session";
import { t } from "../../lib/i18n";
import type { DictKey, Lang } from "../../lib/i18n";
import { formatBDT, formatDateTime, formatNumber } from "../../lib/format";
import { orderStatusLabel, paymentStatusLabel } from "../../lib/labels";
import { statusTone } from "../../lib/status-tone";
import { mapError } from "../../lib/errors-ui";
import { track } from "../../lib/analytics";
import { Calendar, ChevronDown, ChevronUp, MapPin, Package, Trash2 } from "lucide-react";
import {
  Badge, BlockError, Button, Card, EmptyState, IconButton, PageHeader, Skeleton, Spinner, useConfirm, useToast,
} from "../../components/ui";
import { Chip, ChipRow } from "../../components/Chip";
import { createOrderIntent, isGatewayUnconfigured, settleOrderIntent } from "../marketplace/orderPayment";

/**
 * Line items arrive as immutable snapshots (`nameSnapshot`/`unitPricePaisa`):
 * the API never joins the live product, so a price change or a delisted product
 * cannot rewrite order history.
 */

type TabKey = "all" | "active" | "delivered";

/**
 * The list plus the server's own total. `GET /orders` is a capped slice with no
 * page parameter, so a total larger than the array is the truncation signal the
 * screen must render.
 */
interface OrdersPage {
  items: OrderWithItems[];
  total: number | null;
}

/** Statuses that are finished one way or another; everything else is in motion. */
const CLOSED_STATUSES = ["DELIVERED", "CANCELLED", "REFUNDED"];

const TAB_EMPTY: Record<TabKey, DictKey> = {
  all: "ordEmptyTitle",
  active: "ordEmptyActive",
  delivered: "ordEmptyDelivered",
};

const TEXT_LINK =
  "inline-flex min-h-[44px] items-center justify-center rounded-button px-3 text-sm font-semibold text-link underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-color)]";

function inTab(order: OrderWithItems, tab: TabKey): boolean {
  if (tab === "active") return !CLOSED_STATUSES.includes(order.status);
  if (tab === "delivered") return order.status === "DELIVERED";
  return true;
}

/** The order map has no REFUNDED entry; the payment map's wording is the same fact. */
function statusText(status: string, lang: Lang): string {
  return status === "REFUNDED" ? paymentStatusLabel(status, lang) : orderStatusLabel(status, lang);
}

/**
 * Removable orders: the same allow-list the API enforces. In-flight orders must
 * be cancelled first and settled ones refunded first, so their delete button is
 * hidden rather than always answered with a 422.
 */
function deletable(order: OrderWithItems): boolean {
  return ["CANCELLED", "REFUNDED"].includes(order.status);
}

/**
 * Settlement marks an order paid only while it is CONFIRMED + UNPAID, and
 * POST /payments/intent applies the same predicate, so nothing else offers Pay.
 */
function payable(order: OrderWithItems): boolean {
  return order.paymentStatus === "UNPAID" && order.status === "CONFIRMED";
}

/** POST /orders/:id/cancel accepts only the owner's UNPAID, CONFIRMED order. */
function cancellable(order: OrderWithItems): boolean {
  return order.paymentStatus === "UNPAID" && order.status === "CONFIRMED";
}

export default function MyOrders() {
  const { session } = useSession();
  const lang = session?.lang ?? "bn";
  const [tab, setTab] = useState<TabKey>("all");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  /** Order id whose DELETE is in flight — guards the handler and drives the button. */
  const [deletingId, setDeletingId] = useState<string | null>(null);
  /** Order id with a payment or cancellation in flight; one money action at a time. */
  const [actingId, setActingId] = useState<{ id: string; action: "pay" | "cancel" } | null>(null);
  const confirm = useConfirm();
  const toast = useToast();

  const ordersRes = useResource<OrdersPage>("orders", async () => {
    // GET /orders returns a plain array and a CAPPED slice (take: 100); only the
    // X-Total-Count header says whether it is the whole history, and `apiRaw` is
    // the one helper that exposes headers.
    const res = await apiRaw<OrderWithItems[] | { items?: OrderWithItems[] }>("GET", "/orders");
    const items = Array.isArray(res.data) ? res.data : (res.data?.items ?? []);
    const header = res.headers.get("X-Total-Count");
    const parsed = header === null ? NaN : Number(header);
    return { items, total: Number.isFinite(parsed) ? parsed : null };
  });

  const orders = ordersRes.data?.items ?? [];
  const ordersTotal = ordersRes.data?.total ?? null;
  /** The API served a window: say how many of the total are on screen. */
  const truncated = ordersTotal !== null && ordersTotal > orders.length;

  /** Pay and cancel act on the caller's own orders only (an admin's list holds other people's). */
  const isMine = (order: OrderWithItems) => Boolean(session?.userId) && order.userId === session?.userId;

  async function removeOrder(order: OrderWithItems) {
    if (deletingId) return;
    const okToDelete = await confirm({
      title: t("confirmTitle", lang),
      body: `${t("deleteOrderConfirm", lang)} ${order.orderNo}`,
      confirmLabel: t("deleteOrder", lang),
      danger: true,
    });
    if (!okToDelete) return;
    setDeletingId(order.id);
    try {
      await api("DELETE", `/orders/${order.id}`);
      toast.success(t("orderDeletedToast", lang));
      invalidate("orders");
    } catch (err) {
      toast.error(mapError(err, lang));
    } finally {
      setDeletingId(null);
    }
  }

  async function payOrder(order: OrderWithItems) {
    if (actingId) return;
    setActingId({ id: order.id, action: "pay" });
    try {
      // The intent comes first so the confirm can disclose the real provider
      // mode before the commitment, as the checkout wizard does.
      const intent = await createOrderIntent(order.id);
      const body = t("ordPayBody", lang, { no: order.orderNo, amount: formatBDT(order.totalPaisa, lang) });
      const okToPay = await confirm({
        title: t("ordPayTitle", lang),
        body: intent.providerMode === "sandbox" ? t("ordPayBodyWithNote", lang, { body, note: t("sandboxPaymentNote", lang) }) : body,
        confirmLabel: t("payNow", lang),
        cancelLabel: t("ordPayNotNow", lang),
      });
      if (!okToPay) return;
      if (intent.redirectUrl) track("checkout_payment_redirect", { totalPaisa: order.totalPaisa });
      const outcome = await settleOrderIntent(intent);
      if (outcome === "redirected") return;
      if (outcome === "paid") {
        track("checkout_completed", { totalPaisa: order.totalPaisa });
        toast.success(t("paymentSuccessTitle", lang));
      } else {
        toast.info(t("paymentUnavailableNow", lang));
      }
      invalidate("orders");
    } catch (err) {
      if (isGatewayUnconfigured(err)) {
        toast.info(t("paymentUnavailableNow", lang));
        return;
      }
      toast.error(mapError(err, lang));
    } finally {
      setActingId(null);
    }
  }

  async function cancelOrder(order: OrderWithItems) {
    if (actingId) return;
    const okToCancel = await confirm({
      title: t("cancelOrderTitle", lang),
      body: t("cancelOrderBody", lang, { no: order.orderNo }),
      confirmLabel: t("cancelOrder", lang),
      cancelLabel: t("keepOrder", lang),
      danger: true,
    });
    if (!okToCancel) return;
    setActingId({ id: order.id, action: "cancel" });
    try {
      await api("POST", `/orders/${order.id}/cancel`);
      toast.success(t("orderCancelledToast", lang));
      // The cancellation puts stock back, so the catalogue refetches too.
      invalidate("orders");
      invalidate("market-products");
    } catch (err) {
      toast.error(mapError(err, lang));
    } finally {
      setActingId(null);
    }
  }

  const filtered = orders.filter((o) => inTab(o, tab));

  const tabs: { key: TabKey; label: string }[] = [
    { key: "all", label: t("tabAll", lang) },
    { key: "active", label: t("ordTabActive", lang) },
    { key: "delivered", label: t("ordTabDelivered", lang) },
  ];

  return (
    <div className="min-w-0 space-y-5">
      <PageHeader icon={<Package className="h-5 w-5" aria-hidden />} title={t("myOrders", lang)} />

      {/* An order history reads top to bottom; a measured column keeps each row scannable on desktop. */}
      <div className="max-w-3xl space-y-5">
        <ChipRow label={t("ordFilterLabel", lang)}>
          {tabs.map((tb) => (
            <Chip
              key={tb.key}
              selected={tab === tb.key}
              onClick={() => setTab(tb.key)}
              count={ordersRes.data ? formatNumber(orders.filter((o) => inTab(o, tb.key)).length, lang) : undefined}
            >
              {tb.label}
            </Chip>
          ))}
        </ChipRow>

        <BlockError error={ordersRes.error} retryLabel={t("retry", lang)} onRetry={() => void ordersRes.reload()} />

        {/* The count is the server's X-Total-Count, not the array's length. */}
        {truncated && (
          <p role="status" className="rounded-xl border border-info-border bg-info-bg px-3.5 py-2.5 text-sm text-info-text">
            {t("ordersTruncatedNotice", lang, { shown: formatNumber(orders.length, lang), total: formatNumber(ordersTotal ?? 0, lang) })}
          </p>
        )}

        {ordersRes.loading && (
          <div className="space-y-3">
            {[0, 1, 2].map((i) => (
              <Card key={i} className="space-y-3">
                <Skeleton className="h-5 w-40" />
                <Skeleton className="h-4 w-28" />
                <Skeleton className="h-6 w-24" />
              </Card>
            ))}
          </div>
        )}

        {!ordersRes.loading && filtered.length === 0 && !ordersRes.error && (
          <EmptyState
            icon={<Package className="h-6 w-6" aria-hidden />}
            title={t(TAB_EMPTY[tab], lang)}
            action={
              tab === "all" ? (
                <Link to="/market" className={TEXT_LINK}>
                  {t("ordBrowseMarket", lang)}
                </Link>
              ) : undefined
            }
          />
        )}

        {!ordersRes.loading && filtered.length > 0 && (
          <ul className="space-y-3">
            {filtered.map((order) => {
              const isExpanded = expandedId === order.id;
              const mine = isMine(order);
              const canPay = mine && payable(order);
              const canCancel = mine && cancellable(order);
              const busy = actingId?.id === order.id;
              const showUnpaid = order.paymentStatus === "UNPAID" && order.status !== "CANCELLED";
              const showRefund = order.paymentStatus === "REFUNDED" && order.status !== "REFUNDED";
              const detailsId = `order-${order.id}-details`;

              return (
                <li key={order.id}>
                  <Card padded={false} className="overflow-hidden">
                    <div className="px-4 pb-2 pt-3.5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="break-all font-mono text-sm font-semibold text-stone-900">{order.orderNo}</p>
                          <p className="mt-0.5 flex items-center gap-1.5 text-xs text-stone-500">
                            <Calendar className="h-3.5 w-3.5 shrink-0" aria-hidden />
                            {formatDateTime(order.createdAt, lang)}
                          </p>
                        </div>
                        <p className="shrink-0 text-md font-semibold tabular-nums text-stone-900">{formatBDT(order.totalPaisa, lang)}</p>
                      </div>
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                          <Badge tone={statusTone(order.status)}>{statusText(order.status, lang)}</Badge>
                          {/* Amber only when the buyer can act on it. */}
                          {showUnpaid && (
                            <Badge tone={canPay ? "warning" : "default"}>{paymentStatusLabel(order.paymentStatus, lang)}</Badge>
                          )}
                          {showRefund && <Badge tone={statusTone(order.paymentStatus)}>{paymentStatusLabel(order.paymentStatus, lang)}</Badge>}
                        </div>
                        <div className="-mr-2 flex shrink-0 items-center">
                          {deletable(order) && (
                            <IconButton
                              variant="danger"
                              label={`${t("deleteOrder", lang)} ${order.orderNo}`}
                              disabled={deletingId === order.id}
                              aria-busy={deletingId === order.id || undefined}
                              onClick={() => void removeOrder(order)}
                            >
                              {deletingId === order.id ? <Spinner className="h-4 w-4" /> : <Trash2 className="h-4 w-4" aria-hidden />}
                            </IconButton>
                          )}
                          <IconButton
                            label={isExpanded ? t("collapseDetails", lang) : t("expandDetails", lang)}
                            onClick={() => setExpandedId(isExpanded ? null : order.id)}
                            aria-expanded={isExpanded}
                            aria-controls={isExpanded ? detailsId : undefined}
                          >
                            {isExpanded ? <ChevronUp className="h-4 w-4" aria-hidden /> : <ChevronDown className="h-4 w-4" aria-hidden />}
                          </IconButton>
                        </div>
                      </div>
                    </div>

                    {canPay && (
                      <div className="flex flex-wrap items-center gap-2 border-t border-surface-border px-4 py-3">
                        <Button size="sm" loading={busy && actingId?.action === "pay"} disabled={Boolean(actingId)} onClick={() => void payOrder(order)}>
                          {t("payNow", lang)}
                        </Button>
                        {canCancel && (
                          <Button
                            size="sm"
                            variant="outline"
                            loading={busy && actingId?.action === "cancel"}
                            disabled={Boolean(actingId)}
                            onClick={() => void cancelOrder(order)}
                          >
                            {t("cancelOrder", lang)}
                          </Button>
                        )}
                      </div>
                    )}

                    {isExpanded && (
                      <div id={detailsId} className="space-y-3 border-t border-surface-border bg-surface-subdued px-4 py-3.5 text-sm">
                        {/* h2: the page h1 is the only heading above it. */}
                        <h2 className="text-xs font-semibold text-stone-500">{t("ordItemsTitle", lang)}</h2>
                        <ul className="divide-y divide-surface-border">
                          {order.items.map((item) => (
                            <li key={item.id} className="flex justify-between gap-3 py-1.5">
                              <span className="min-w-0 break-words text-stone-800 [overflow-wrap:anywhere]">
                                {item.nameSnapshot} <span className="tabular-nums text-stone-500">× {formatNumber(item.qty, lang)}</span>
                              </span>
                              <span className="shrink-0 tabular-nums text-stone-700">{formatBDT(item.unitPricePaisa * item.qty, lang)}</span>
                            </li>
                          ))}
                        </ul>

                        <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs tabular-nums">
                          <dt className="text-stone-500">{t("orderSubtotal", lang)}</dt>
                          <dd className="text-right text-stone-700">{formatBDT(order.subtotalPaisa, lang)}</dd>
                          {order.discountPaisa > 0 && (
                            <>
                              <dt className="text-stone-500">{t("orderDiscount", lang)}</dt>
                              <dd className="text-right font-medium text-success-text">−{formatBDT(order.discountPaisa, lang)}</dd>
                            </>
                          )}
                          <dt className="text-stone-500">{t("orderDeliveryFee", lang)}</dt>
                          <dd className="text-right text-stone-700">
                            {order.deliveryFeePaisa === 0 ? t("freeLabel", lang) : formatBDT(order.deliveryFeePaisa, lang)}
                          </dd>
                        </dl>

                        <div className="rounded-xl border border-surface-border bg-surface-card p-3 text-xs">
                          <p className="flex items-center gap-1.5 font-semibold text-stone-800">
                            <MapPin className="h-3.5 w-3.5 text-stone-500" aria-hidden />
                            {t("deliveryAddressLabel", lang)}
                          </p>
                          {order.shippingAddress ? (
                            <>
                              {order.shippingName && (
                                <p className="mt-1 text-stone-700">
                                  <span className="text-stone-500">{t("ordReceiverLabel", lang)}: </span>
                                  {order.shippingName}
                                </p>
                              )}
                              <p className="mt-0.5 break-words text-stone-700 [overflow-wrap:anywhere]">{order.shippingAddress}</p>
                              {order.shippingPhone && <p className="mt-0.5 tabular-nums text-stone-700">{order.shippingPhone}</p>}
                            </>
                          ) : (
                            // Orders placed before the delivery form existed carry no address.
                            <p className="mt-1 text-stone-500">{t("ordNoAddress", lang)}</p>
                          )}
                          <p className="mt-1.5 text-stone-500">
                            <span>{t("ordPaymentLabel", lang)}: </span>
                            {paymentStatusLabel(order.paymentStatus, lang)}
                          </p>
                        </div>

                        <p className="text-2xs text-stone-500">
                          {t("ordLastUpdated", lang)}: {formatDateTime(order.updatedAt, lang)}
                        </p>
                      </div>
                    )}
                  </Card>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
