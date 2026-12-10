import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, setCriticalFlow } from "../../lib/api";
import { uuid } from "../../lib/uuid";
import type { Cart, CartLine, Me, Order, PaymentIntent, ProductList, ProductListItem } from "../../lib/api-types";
import { invalidate, useResource } from "../../lib/useResource";
import { useSession } from "../../lib/session";
import { t } from "../../lib/i18n";
import type { DictKey } from "../../lib/i18n";
import { formatBDT, formatNumber } from "../../lib/format";
import { categoryLabel } from "../../lib/labels";
import { mapError, BD_PHONE_RE } from "../../lib/errors-ui";
import { track } from "../../lib/analytics";
import {
  Check, ChevronLeft, ChevronRight, CircleCheck, Clock, FlaskConical, Inbox, Leaf, MapPin, Phone, Plus, Search, ShieldCheck, ShoppingBasket,
  ShoppingCart, Sprout, Trash2, Wrench,
} from "lucide-react";
import {
  BlockError, Button, Card, EmptyState, ErrorBanner, Field, IconButton, Input, Label, Modal, PageHeader, Skeleton, useToast,
} from "../../components/ui";
import { Stepper } from "../../components/Stepper";
import { Chip, ChipRow } from "../../components/Chip";
import { createOrderIntent, isGatewayUnconfigured, settleOrderIntent } from "./orderPayment";
import { productUnitLabel } from "./productUnit";

const CATEGORY_FILTERS: { value: string; key: DictKey }[] = [
  { value: "", key: "catAll" },
  { value: "SEED", key: "catSEED" },
  { value: "FERTILIZER", key: "catFERTILIZER" },
  { value: "BIO_INPUT", key: "catBIO_INPUT" },
  { value: "CROP_PROTECTION", key: "catCROP_PROTECTION" },
  { value: "EQUIPMENT", key: "catEQUIPMENT" },
];

const WIZARD_STEPS: DictKey[] = ["checkoutStepCart", "checkoutStepDelivery", "checkoutStepReview", "checkoutStepPayment", "checkoutStepSuccess"];
const DELIVERY_STEP = 1;
const REVIEW_STEP = 2;
const PAY_STEP = 3;
const SUCCESS_STEP = 4;

/** `GET /products` caps `search` at 80 characters. */
const SEARCH_MAX = 80;
const SEARCH_DEBOUNCE_MS = 350;

/**
 * One checkout idempotency key per attempt, persisted so a page reload or a
 * manual/offline retry re-sends the SAME key — the server then replays the
 * already-created order instead of ordering twice. Cleared on success and
 * whenever the cart is observed empty, so the next checkout mints a fresh key.
 */
const PENDING_CHECKOUT_KEY = "checkout:pendingReqId";

function pendingCheckoutKey(): string {
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(PENDING_CHECKOUT_KEY);
  } catch {
    /* storage blocked (private mode) — no persisted key to reuse */
  }
  if (stored) return stored;
  // `uuid()` never throws (see lib/uuid.ts); a throw here would skip the
  // caller's `finally` and leave the Place-order button spinning.
  const id = uuid();
  try {
    localStorage.setItem(PENDING_CHECKOUT_KEY, id);
  } catch {
    /* not persisted: still idempotent within this page's life */
  }
  return id;
}

function clearPendingCheckoutKey(): void {
  try {
    localStorage.removeItem(PENDING_CHECKOUT_KEY);
  } catch {
    /* storage blocked — nothing to clear */
  }
}

/** Category → icon well. Tints stay off amber, which means "needs you". */
const CATEGORY_ICON: Record<string, { icon: typeof Sprout; well: string }> = {
  SEED: { icon: Sprout, well: "bg-brand-50 text-brand-700" },
  FERTILIZER: { icon: FlaskConical, well: "bg-stone-100 text-stone-700" },
  BIO_INPUT: { icon: Leaf, well: "bg-success-bg text-success-text" },
  CROP_PROTECTION: { icon: ShieldCheck, well: "bg-sky-50 text-sky-800" },
  EQUIPMENT: { icon: Wrench, well: "bg-stone-100 text-stone-700" },
};

const TEXT_LINK =
  "inline-flex min-h-[44px] items-center justify-center rounded-button px-2 text-sm font-semibold text-link underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-color)]";

export default function Market() {
  const { session } = useSession();
  const lang = session?.lang ?? "bn";
  const toast = useToast();

  const [category, setCategory] = useState("");
  /** What the field shows, keystroke by keystroke. */
  const [searchInput, setSearchInput] = useState("");
  /** The settled term the catalogue request carries. */
  const [search, setSearch] = useState("");
  /**
   * Catalogue page. `GET /products` answers a Paged payload; the page is part of
   * the resource identity (deps), so switching it refetches exactly this resource.
   */
  const [page, setPage] = useState(1);
  const [justAddedId, setJustAddedId] = useState<string | null>(null);
  const [cartBusyIds, setCartBusyIds] = useState<Set<string>>(new Set());

  // Typing settles before it reaches the network, and a new term starts again
  // from page 1 so the pager never claims a page the narrower result lacks.
  useEffect(() => {
    const next = searchInput.trim().slice(0, SEARCH_MAX);
    if (next === search) return;
    const handle = window.setTimeout(() => {
      setSearch(next);
      setPage(1);
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(handle);
  }, [searchInput, search]);

  // Two independent endpoints, two independent resources: the catalogue and
  // the cart each load, fail and recover on their own.
  const productsRes = useResource<ProductList>(
    "market-products",
    () =>
      api<ProductList>(
        "GET",
        `/products?pageSize=50&page=${page}${category ? `&category=${category}` : ""}${search ? `&search=${encodeURIComponent(search)}` : ""}`
      ),
    [category, page, search]
  );
  const cartRes = useResource<Cart>("market-cart", () => api<Cart>("GET", "/cart"));

  const products = productsRes.data?.items ?? [];
  const cart = cartRes.data?.items ?? [];
  // The server's own page bounds: the pager is built from total/totalPages so a
  // partial window is visible as one.
  const totalPages = productsRes.data?.totalPages ?? 1;
  const cataloguePage = productsRes.data?.page ?? page;
  const catalogueTotal = productsRes.data?.total ?? products.length;

  // A page beyond the last one (a narrowed category, a shrinking catalogue) is
  // clamped to the last page the server reports.
  useEffect(() => {
    if (productsRes.data && page > totalPages) setPage(totalPages);
  }, [productsRes.data, page, totalPages]);

  // Checkout wizard
  const [wizardOpen, setWizardOpen] = useState(false);
  const [step, setStep] = useState(0);
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState("");
  const [prefillDone, setPrefillDone] = useState(false);
  const [deliveryErrs, setDeliveryErrs] = useState<{ address?: string; phone?: string }>({});
  const [order, setOrder] = useState<Order | null>(null);
  const [paid, setPaid] = useState(false);
  // Server-reported provider mode from POST /payments/intent. Unknown until the
  // intent arrives, so no sandbox claim renders before the server says "sandbox".
  const [intentMode, setIntentMode] = useState<string | null>(null);
  // The intent is created with the order (not at tap time) so the payment
  // surface can disclose the real provider mode before the user commits.
  const [intent, setIntent] = useState<PaymentIntent | null>(null);
  const [placing, setPlacing] = useState(false);
  const [paying, setPaying] = useState(false);
  const [placeOrderError, setPlaceOrderError] = useState<string | null>(null);

  useEffect(() => {
    track("market_view", { category: category || "ALL" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A loaded, empty cart means any pending checkout key is spent or obsolete.
  // Guarded on loaded data so the pre-fetch empty state cannot wipe a key that
  // a reload mid-checkout must reuse.
  useEffect(() => {
    if (cartRes.data && cartRes.data.items.length === 0) clearPendingCheckoutKey();
  }, [cartRes.data]);

  // Leaving the route with the wizard open never runs closeWizard; unmount must
  // release the critical-flow guard, or api.ts keeps swallowing 401s app-wide.
  useEffect(() => () => setCriticalFlow(false), []);

  function markBusy(id: string, busy: boolean) {
    setCartBusyIds((prev) => {
      const next = new Set(prev);
      if (busy) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  function chooseCategory(value: string) {
    setCategory(value);
    setPage(1);
  }

  function clearSearch() {
    setSearchInput("");
    setSearch("");
    setPage(1);
  }

  async function addToCart(p: ProductListItem) {
    markBusy(p.id, true);
    try {
      await api("POST", "/cart/items", { productId: p.id, qty: 1 });
      track("product_added_to_cart", { productId: p.id });
      invalidate("market-cart");
      // Transient acknowledgment on the card; the label returns after 1.2s.
      setJustAddedId(p.id);
      window.setTimeout(() => setJustAddedId((cur) => (cur === p.id ? null : cur)), 1200);
    } catch (err) {
      toast.error(mapError(err, lang));
    } finally {
      markBusy(p.id, false);
    }
  }

  /** POST /cart/items upserts an ABSOLUTE qty. */
  async function changeQty(item: CartLine, delta: number) {
    const productId = item.product?.id ?? item.productId;
    if (!productId) return;
    const nextQty = item.qty + delta;
    markBusy(item.id, true);
    try {
      if (nextQty <= 0) {
        await api("DELETE", `/cart/items/${productId}`);
      } else {
        await api("POST", "/cart/items", { productId, qty: nextQty });
      }
      invalidate("market-cart");
    } catch (err) {
      toast.error(mapError(err, lang));
    } finally {
      markBusy(item.id, false);
    }
  }

  async function removeLine(item: CartLine) {
    const productId = item.product?.id ?? item.productId;
    if (!productId) return;
    markBusy(item.id, true);
    try {
      await api("DELETE", `/cart/items/${productId}`);
      invalidate("market-cart");
    } catch (err) {
      toast.error(mapError(err, lang));
    } finally {
      markBusy(item.id, false);
    }
  }

  async function openWizard() {
    setWizardOpen(true);
    setStep(0);
    setOrder(null);
    setPaid(false);
    setIntentMode(null);
    setIntent(null);
    setDeliveryErrs({});
    setCriticalFlow(true); // no session teardown mid-checkout
    if (!prefillDone) {
      setPrefillDone(true);
      try {
        const me = await api<Me>("GET", "/auth/me");
        const fp = me.farmerProfile;
        setAddress(fp?.address ?? [fp?.district, fp?.upazila].filter(Boolean).join(", "));
        setPhone(me.phone.startsWith("01") ? me.phone : "");
      } catch (err) {
        // Prefill is best-effort — the wizard still works with empty fields.
        console.warn("[market] profile prefill failed", err);
      }
    }
  }

  function closeWizard() {
    setWizardOpen(false);
    setCriticalFlow(false);
  }

  function goDelivery() {
    setDeliveryErrs({});
    setStep(DELIVERY_STEP);
  }

  function submitDelivery(e: React.FormEvent) {
    e.preventDefault();
    const errs: typeof deliveryErrs = {};
    if (address.trim().length < 5) errs.address = t("errFieldRequired", lang);
    if (!BD_PHONE_RE.test(phone.trim())) errs.phone = t("errPhoneInvalid", lang);
    setDeliveryErrs(errs);
    if (Object.keys(errs).length === 0) setStep(REVIEW_STEP);
  }

  async function placeOrder() {
    if (placing) return;
    setPlacing(true);
    setPlaceOrderError(null);
    // Reused across retries/reloads; only cleared once the order is confirmed.
    const clientRequestId = pendingCheckoutKey();
    try {
      // The delivery details travel with the order: fulfilment uses them, and
      // the server rejects a malformed value rather than dropping it.
      const recipient = session?.fullName?.trim() ?? "";
      const o = await api<Order>("POST", "/orders/checkout", {
        clientRequestId,
        ...(recipient.length >= 2 ? { shippingName: recipient } : {}),
        ...(phone.trim() ? { shippingPhone: phone.trim() } : {}),
        ...(address.trim() ? { shippingAddress: address.trim() } : {}),
      });
      // Order confirmed (created or replayed) — this key is spent.
      clearPendingCheckoutKey();
      setOrder(o);
      setStep(PAY_STEP);
      // Best-effort intent so the mode label is truthful BEFORE the tap; a
      // failure leaves intent null and pay() creates it lazily.
      void createOrderIntent(o.id)
        .then((i) => {
          setIntent(i);
          setIntentMode(i.providerMode);
        })
        .catch(() => null);
      // Fire-and-forget: a failed cart reload cannot block payment.
      invalidate("market-cart");
    } catch (err) {
      const msg = mapError(err, lang);
      // Inline in the wizard (a toast is easy to miss mid-checkout), toast as fallback.
      setPlaceOrderError(msg);
      toast.error(msg);
    } finally {
      setPlacing(false);
    }
  }

  async function pay() {
    if (!order || paying) return;
    setPaying(true);
    try {
      let current = intent;
      if (!current) {
        current = await createOrderIntent(order.id);
        setIntent(current);
      }
      // The real mode is whatever the server reports for this deployment.
      setIntentMode(current.providerMode);

      // A live gateway collects the money on its hosted page and returns the
      // buyer to the app; nothing below runs on that path.
      if (current.redirectUrl) track("checkout_payment_redirect", { totalPaisa: order.totalPaisa });
      const outcome = await settleOrderIntent(current);
      if (outcome === "redirected") return;
      if (outcome === "paid") setPaid(true);
      track("checkout_completed", { totalPaisa: order.totalPaisa });
      toast.success(t("checkoutOrderPlaced", lang));
      setStep(SUCCESS_STEP);
      // Stock moved, so the catalogue refetches along with the cart; neither
      // can block the success step.
      invalidate("market-cart");
      invalidate("market-products");
    } catch (err) {
      if (isGatewayUnconfigured(err)) {
        // The order exists and is genuinely unpaid — say exactly that.
        setPaid(false);
        setStep(SUCCESS_STEP);
        invalidate("market-cart");
        return;
      }
      toast.error(mapError(err, lang));
    } finally {
      setPaying(false);
    }
  }

  // A cart line whose joined product is absent must not throw during render.
  // Integer paisa × quantity is exact, so this cannot drift from the server's total.
  const subtotalPaisa = cart.reduce((s, i) => s + (i.product?.pricePaisa ?? 0) * i.qty, 0);
  const cartCountLabel = t("cartItemsCount", lang, { n: formatNumber(cart.length, lang) });

  return (
    <div className="min-w-0 space-y-5">
      <PageHeader icon={<ShoppingCart className="h-5 w-5" aria-hidden />} title={t("market", lang)} />

      <div className="xl:grid xl:grid-cols-[minmax(0,1fr)_320px] xl:items-start xl:gap-6">
        <div className="min-w-0 space-y-4">
          <div className="relative max-w-xl">
            <Label htmlFor="market-search" className="sr-only">{t("marketSearchLabel", lang)}</Label>
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-500" aria-hidden />
            <Input
              id="market-search"
              type="search"
              enterKeyHint="search"
              autoComplete="off"
              maxLength={SEARCH_MAX}
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={t("marketSearchPh", lang)}
              className="pl-10"
            />
          </div>

          <ChipRow label={t("marketCategoryFilter", lang)}>
            {CATEGORY_FILTERS.map((c) => (
              <Chip key={c.value || "all"} selected={category === c.value} onClick={() => chooseCategory(c.value)}>
                {t(c.key, lang)}
              </Chip>
            ))}
          </ChipRow>

          {/* Each block owns its failure and its retry, so neither takes the other down. */}
          <BlockError error={productsRes.error} retryLabel={t("retry", lang)} onRetry={() => void productsRes.reload()} />
          <BlockError error={cartRes.error} retryLabel={t("retry", lang)} onRetry={() => void cartRes.reload()} />

          {/* Names the catalogue region so the h3 product names sit under an h2. */}
          {!productsRes.loading && products.length > 0 && <h2 className="sr-only">{t("marketCatalogSr", lang)}</h2>}

          {productsRes.loading ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 md:grid-cols-2 lg:grid-cols-3">
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <Card key={i} padded={false} className="space-y-3 p-3 sm:p-4">
                  <Skeleton className="h-9 w-9" />
                  <Skeleton className="h-4 w-3/4" />
                  <Skeleton className="h-5 w-1/2" />
                  <Skeleton className="h-11 w-full" />
                </Card>
              ))}
            </div>
          ) : products.length === 0 && !productsRes.error ? (
            search ? (
              <EmptyState
                icon={<Search className="h-6 w-6" aria-hidden />}
                title={t("marketNoSearchResults", lang, { q: search })}
                action={<Button variant="outline" onClick={clearSearch}>{t("marketClearSearch", lang)}</Button>}
              />
            ) : (
              <EmptyState
                icon={<Inbox className="h-6 w-6" aria-hidden />}
                title={t("noProducts", lang)}
                action={category ? <Button variant="outline" onClick={() => chooseCategory("")}>{t("catAll", lang)}</Button> : undefined}
              />
            )
          ) : (
            <ul
              className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 md:grid-cols-2 lg:grid-cols-3"
              style={{ contentVisibility: "auto", containIntrinsicSize: "0 500px" }}
            >
              {products.map((p) => {
                const cat = CATEGORY_ICON[p.category] ?? CATEGORY_ICON.SEED;
                const Icon = cat.icon;
                const added = justAddedId === p.id;
                const inStock = p.stockQty > 0;
                const nameId = `product-${p.id}-name`;
                return (
                  <li key={p.id} className="min-w-0">
                    <Card padded={false} className="flex h-full min-w-0 flex-col p-3 sm:p-4">
                      <div className="flex min-w-0 items-center gap-2">
                        <span aria-hidden className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-iconBox ${cat.well}`}>
                          <Icon className="h-[18px] w-[18px]" />
                        </span>
                        <span className="min-w-0 truncate text-xs text-stone-500">{categoryLabel(p.category, lang)}</span>
                      </div>
                      <h3 id={nameId} className="card-title mt-2.5 line-clamp-2 break-words text-stone-900 [overflow-wrap:anywhere]">
                        {p.name}
                      </h3>
                      <div className="mt-auto pt-2">
                        <p className="tabular-nums">
                          <span className="text-md font-semibold text-stone-900">{formatBDT(p.pricePaisa, lang)}</span>{" "}
                          <span className="text-xs text-stone-500">/ {productUnitLabel(p.unit, lang)}</span>
                        </p>
                        <p className={`text-xs ${inStock ? "text-stone-500" : "font-semibold text-danger-text"}`}>
                          {inStock ? t("stockLeft", lang, { n: formatNumber(p.stockQty, lang) }) : t("outOfStock", lang)}
                        </p>
                        <Button
                          size="sm"
                          variant={added ? "soft" : "outline"}
                          className="mt-3 w-full"
                          disabled={!inStock}
                          loading={cartBusyIds.has(p.id)}
                          aria-describedby={nameId}
                          onClick={() => void addToCart(p)}
                        >
                          {added ? (
                            <Check className="h-4 w-4 shrink-0" aria-hidden />
                          ) : (
                            <Plus className={`h-4 w-4 shrink-0 ${inStock ? "text-brand-600" : ""}`} aria-hidden />
                          )}
                          {/* Wraps instead of overflowing on the narrowest phones. */}
                          <span className="whitespace-normal text-center">{added ? t("addedToCart", lang) : t("addToCart", lang)}</span>
                        </Button>
                      </div>
                    </Card>
                  </li>
                );
              })}
            </ul>
          )}

          {/* Pager. The position line stays for screen readers even when there
              is only one page; the buttons appear only when there is somewhere to go. */}
          {!productsRes.loading && !productsRes.error && productsRes.data && (
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              {totalPages > 1 && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={cataloguePage <= 1 || productsRes.refreshing}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden /> {t("pagerPrev", lang)}
                </Button>
              )}
              <p className="text-sm font-medium tabular-nums text-stone-700" aria-live="polite">
                {t("pagerPageOf", lang, { page: formatNumber(cataloguePage, lang), total: formatNumber(totalPages, lang) })}
                {/* Same live region, so a page change announces the whole position at once. */}
                <span className="ml-2 font-normal text-stone-500">· {t("marketTotalProducts", lang, { n: formatNumber(catalogueTotal, lang) })}</span>
              </p>
              {totalPages > 1 && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={cataloguePage >= totalPages || productsRes.refreshing}
                  onClick={() => setPage((p) => p + 1)}
                >
                  {t("pagerNext", lang)} <ChevronRight className="h-4 w-4" aria-hidden />
                </Button>
              )}
            </div>
          )}
        </div>

        {/* Cart summary: a bar docked above the bottom nav on phones, a sticky
            panel beside the grid on wide screens. One element, so there is only
            ever one Checkout button. */}
        {cart.length > 0 && !wizardOpen ? (
          <div className="sticky bottom-[calc(var(--shell-nav-offset)+env(safe-area-inset-bottom))] z-20 mt-4 md:bottom-[calc(1rem+env(safe-area-inset-bottom))] xl:bottom-auto xl:top-[calc(var(--shell-header-offset)+1.75rem)] xl:mt-0">
            <Card padded={false} className="p-3 shadow-float xl:p-5 xl:shadow-card">
              <div className="flex items-center justify-between gap-3 xl:block">
                <p aria-live="polite" aria-atomic="true" className="flex min-w-0 flex-wrap items-center gap-x-2 text-sm font-semibold text-stone-800">
                  <ShoppingBasket className="h-5 w-5 shrink-0 text-brand-600" aria-hidden />
                  <span>{cartCountLabel}</span>
                  <span aria-hidden className="text-stone-500">·</span>
                  <span className="tabular-nums">{formatBDT(subtotalPaisa, lang)}</span>
                </p>
                <ul className="mt-3 hidden divide-y divide-surface-border border-y border-surface-border xl:block">
                  {cart.map((item) => (
                    <li key={item.id} className="flex items-start justify-between gap-3 py-2 text-sm">
                      <span className="min-w-0 break-words text-stone-700 [overflow-wrap:anywhere]">
                        {item.product?.name} <span className="tabular-nums text-stone-500">× {formatNumber(item.qty, lang)}</span>
                      </span>
                      <span className="shrink-0 tabular-nums text-stone-700">{formatBDT((item.product?.pricePaisa ?? 0) * item.qty, lang)}</span>
                    </li>
                  ))}
                </ul>
                <Button className="shrink-0 xl:mt-4 xl:w-full" onClick={() => void openWizard()}>
                  {t("checkout", lang)} <ChevronRight className="h-4 w-4" aria-hidden />
                </Button>
              </div>
            </Card>
          </div>
        ) : cart.length === 0 && !cartRes.loading && !cartRes.error ? (
          <Card className="hidden xl:sticky xl:top-[calc(var(--shell-header-offset)+1.75rem)] xl:block">
            <p className="flex items-center gap-2 text-sm text-stone-500">
              <ShoppingBasket className="h-5 w-5 shrink-0" aria-hidden /> {t("emptyCart", lang)}
            </p>
          </Card>
        ) : null}
      </div>

      {wizardOpen && (
        <Modal
          title={`${t(WIZARD_STEPS[Math.min(step, WIZARD_STEPS.length - 1)], lang)} · ${t("checkout", lang)}`}
          onClose={step === SUCCESS_STEP ? closeWizard : undefined}
        >
          <div className="mb-5">
            <Stepper
              steps={WIZARD_STEPS.map((key, i) => ({
                label: t(key, lang),
                state: i < step ? "done" : i === step ? "current" : "todo",
              }))}
            />
          </div>

          {/* Step 0: cart review */}
          {step === 0 && (
            <div className="space-y-4">
              {cart.length === 0 ? (
                <EmptyState headingLevel={3} icon={<Inbox className="h-6 w-6" aria-hidden />} title={t("emptyCart", lang)} />
              ) : (
                <>
                  <ul className="divide-y divide-surface-border">
                    {cart.map((item) => (
                      <li key={item.id} className="flex items-center gap-2 py-2.5">
                        <div className="min-w-0 flex-1">
                          <p className="break-words text-sm font-medium text-stone-800 [overflow-wrap:anywhere]">{item.product.name}</p>
                          <p className="text-xs tabular-nums text-stone-500">
                            {formatBDT(item.product.pricePaisa, lang)} / {productUnitLabel(item.product.unit, lang)}
                          </p>
                        </div>
                        <div className="flex items-center gap-1">
                          <IconButton variant="outline" label={t("decrQty", lang)} disabled={cartBusyIds.has(item.id)} onClick={() => void changeQty(item, -1)}>
                            −
                          </IconButton>
                          <span className="w-8 text-center text-sm font-semibold tabular-nums text-stone-900">{formatNumber(item.qty, lang)}</span>
                          <IconButton variant="outline" label={t("incrQty", lang)} disabled={cartBusyIds.has(item.id)} onClick={() => void changeQty(item, 1)}>
                            +
                          </IconButton>
                        </div>
                        <IconButton
                          variant="danger"
                          label={`${t("removeItem", lang)} — ${item.product.name}`}
                          disabled={cartBusyIds.has(item.id)}
                          onClick={() => void removeLine(item)}
                        >
                          <Trash2 className="h-5 w-5" aria-hidden />
                        </IconButton>
                      </li>
                    ))}
                  </ul>
                  <div className="flex items-center justify-between border-t border-surface-border pt-3 text-md font-semibold text-stone-900">
                    <span>{t("orderSubtotal", lang)}</span>
                    <span className="tabular-nums">{formatBDT(subtotalPaisa, lang)}</span>
                  </div>
                </>
              )}
              <div className="flex gap-2 pt-1">
                <Button variant="ghost" className="flex-1" onClick={closeWizard}>{t("cancel", lang)}</Button>
                <Button className="flex-[2]" disabled={cart.length === 0} onClick={goDelivery}>
                  {t("next", lang)} <ChevronRight className="h-4 w-4" aria-hidden />
                </Button>
              </div>
            </div>
          )}

          {/* Step 1: delivery info (prefilled from profile where available) */}
          {step === DELIVERY_STEP && (
            <form onSubmit={submitDelivery} noValidate className="space-y-4">
              <Field label={t("deliveryAddressLabel", lang)} htmlFor="co-address" error={deliveryErrs.address}>
                <Input
                  id="co-address"
                  autoComplete="street-address"
                  value={address}
                  onChange={(e) => { setAddress(e.target.value); setDeliveryErrs((prev) => ({ ...prev, address: undefined })); }}
                  onBlur={() => { if (address.trim().length > 0 && address.trim().length < 5) setDeliveryErrs((prev) => ({ ...prev, address: t("errFieldRequired", lang) })); }}
                  placeholder={t("addressLabel", lang)}
                  aria-invalid={Boolean(deliveryErrs.address)}
                  aria-describedby={deliveryErrs.address ? "co-address-err" : undefined}
                />
              </Field>
              <Field label={t("phone", lang)} htmlFor="co-phone" error={deliveryErrs.phone}>
                <Input
                  id="co-phone"
                  inputMode="numeric"
                  autoComplete="tel"
                  value={phone}
                  onChange={(e) => { setPhone(e.target.value); setDeliveryErrs((prev) => ({ ...prev, phone: undefined })); }}
                  onBlur={() => { if (phone.trim() && !BD_PHONE_RE.test(phone.trim())) setDeliveryErrs((prev) => ({ ...prev, phone: t("errPhoneInvalid", lang) })); }}
                  placeholder={t("phonePlaceholder", lang)}
                  aria-invalid={Boolean(deliveryErrs.phone)}
                  aria-describedby={deliveryErrs.phone ? "co-phone-err" : undefined}
                />
              </Field>
              <div className="flex gap-2 pt-1">
                <Button type="button" variant="ghost" className="flex-1" onClick={() => setStep(0)}>
                  <ChevronLeft className="h-4 w-4" aria-hidden /> {t("back", lang)}
                </Button>
                <Button type="submit" className="flex-[2]">
                  {t("next", lang)} <ChevronRight className="h-4 w-4" aria-hidden />
                </Button>
              </div>
            </form>
          )}

          {/* Step 2: review before creating the order */}
          {step === REVIEW_STEP && (
            <div className="space-y-4">
              {/* No `code`: the raw envelope identifier is not user content. */}
              {placeOrderError && <ErrorBanner message={placeOrderError} />}
              <ul className="divide-y divide-surface-border text-sm">
                {cart.map((item) => (
                  <li key={item.id} className="flex justify-between gap-3 py-2 text-stone-700">
                    <span className="min-w-0 break-words [overflow-wrap:anywhere]">
                      {item.product.name} <span className="tabular-nums text-stone-500">× {formatNumber(item.qty, lang)}</span>
                    </span>
                    <span className="shrink-0 tabular-nums">{formatBDT(item.product.pricePaisa * item.qty, lang)}</span>
                  </li>
                ))}
              </ul>
              <div className="space-y-1.5 rounded-xl bg-surface-subdued px-3 py-2.5 text-sm text-stone-700">
                <p className="flex items-start gap-2">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-stone-500" aria-hidden />
                  <span className="min-w-0 break-words [overflow-wrap:anywhere]">{address}</span>
                </p>
                <p className="flex items-center gap-2">
                  <Phone className="h-4 w-4 shrink-0 text-stone-500" aria-hidden />
                  <span className="break-all tabular-nums">{phone}</span>
                </p>
              </div>
              <div className="flex items-center justify-between text-md font-semibold text-stone-900">
                <span>{t("orderSubtotal", lang)}</span>
                <span className="tabular-nums">{formatBDT(subtotalPaisa, lang)}</span>
              </div>
              <div className="flex gap-2 pt-1">
                <Button variant="ghost" className="flex-1" onClick={() => setStep(DELIVERY_STEP)}>
                  <ChevronLeft className="h-4 w-4" aria-hidden /> {t("back", lang)}
                </Button>
                <Button className="flex-[2]" loading={placing} onClick={() => void placeOrder()}>
                  {t("checkoutPlaceOrder", lang)}
                </Button>
              </div>
            </div>
          )}

          {/* Step 3: pay — the breakdown uses the order response's own fields */}
          {step === PAY_STEP && order && (
            <div className="space-y-4">
              <dl className="space-y-1.5 rounded-xl bg-surface-subdued p-3 text-sm tabular-nums">
                <div className="flex justify-between">
                  <dt className="text-stone-600">{t("orderSubtotal", lang)}</dt>
                  <dd className="font-medium text-stone-800">{formatBDT(order.subtotalPaisa, lang)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-stone-600">{t("orderDiscount", lang)}</dt>
                  <dd className="font-medium text-success-text">−{formatBDT(order.discountPaisa, lang)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-stone-600">{t("orderDeliveryFee", lang)}</dt>
                  <dd className="font-medium text-stone-800">{order.deliveryFeePaisa === 0 ? t("freeLabel", lang) : formatBDT(order.deliveryFeePaisa, lang)}</dd>
                </div>
                <div className="flex justify-between border-t border-surface-border pt-1.5 text-base">
                  <dt className="font-semibold text-stone-900">{t("netPayable", lang)}</dt>
                  <dd className="font-semibold text-stone-900">{formatBDT(order.totalPaisa, lang)}</dd>
                </div>
              </dl>
              {!paid && (
                <Button size="lg" className="w-full" loading={paying} onClick={() => void pay()}>
                  {t("payNow", lang)}
                </Button>
              )}
              {/* The sandbox disclosure comes BEFORE the commitment: whoever taps
                  "Pay now" must already know no real money will move. */}
              {!paid && intentMode === "sandbox" && (
                <p className="text-center text-xs text-stone-500">{t("sandboxPaymentNote", lang)}</p>
              )}
              <div className="space-y-1 border-t border-surface-border pt-3 text-center">
                <Button variant="ghost" className="w-full" onClick={closeWizard}>{t("checkoutPayLater", lang)}</Button>
                <p className="text-xs text-stone-500">{t("checkoutPayLaterNote", lang)}</p>
              </div>
            </div>
          )}

          {/* Step 4: result. A paid order gets the success colour; an unpaid one
              gets a neutral heading and the way back to it. */}
          {step === SUCCESS_STEP && order && (
            <div className="space-y-3 py-2 text-center">
              {paid ? (
                <CircleCheck className="mx-auto h-10 w-10 text-success-text" aria-hidden />
              ) : (
                <Clock className="mx-auto h-10 w-10 text-stone-500" aria-hidden />
              )}
              <h3 className={`text-lg font-semibold ${paid ? "text-success-text" : "text-stone-900"}`}>
                {paid ? t("paymentSuccessTitle", lang) : t("checkoutPlacedUnpaidTitle", lang)}
              </h3>
              <p className="break-all text-sm text-stone-700 [overflow-wrap:anywhere]">{t("checkoutOrderNo", lang, { no: order.orderNo })}</p>
              {!paid && (
                <p className="text-sm text-stone-600">
                  {t("paymentUnavailableNow", lang)} {t("checkoutPayLaterNote", lang)}
                </p>
              )}
              {/* Sandbox wording only when the server reported sandbox mode. */}
              {paid && intentMode === "sandbox" && <p className="text-xs text-stone-500">{t("sandboxPaymentNote", lang)}</p>}
              <p className="text-sm font-semibold tabular-nums text-stone-800">
                {t("netPayable", lang)}: {formatBDT(order.totalPaisa, lang)}
              </p>
              <Button className="w-full" onClick={closeWizard}>{t("done", lang)}</Button>
              {!paid && (
                <Link to="/orders" className={TEXT_LINK} onClick={closeWizard}>
                  {t("myOrders", lang)}
                </Link>
              )}
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}
