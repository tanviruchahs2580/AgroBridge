import { useMemo, useState } from "react";
import type { FormEvent } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Search, TriangleAlert, Wrench } from "lucide-react";
import { api } from "../../lib/api";
import type { BookingWithRelations, FarmListItem, ServiceWithProviders } from "../../lib/api-types";
import { invalidate, useResource } from "../../lib/useResource";
import { RESOURCE_KEYS } from "../../lib/resourceKeys";
import { useSession } from "../../lib/session";
import { t } from "../../lib/i18n";
import { formatBDT, formatDateTime, formatNumber } from "../../lib/format";
import { bookingStatusLabel, priceUnitLabel, serviceCategoryLabel } from "../../lib/labels";
import { statusTone } from "../../lib/status-tone";
import { mapError } from "../../lib/errors-ui";
import { track } from "../../lib/analytics";
import { Badge, BlockError, Button, Card, EmptyState, Field, Input, Modal, PageHeader, SectionHeader, Select, Skeleton, useConfirm, useToast } from "../../components/ui";
import { Chip, ChipRow } from "../../components/Chip";
import { ServiceCard, ServiceCardSkeleton } from "../../components/service/ServiceCard";
import { serviceHeroImage } from "../../components/service/heroImages";

type FilterKey = "ALL" | "MECH" | "ADVISORY" | "TEST";
const FILTER_MAP: Record<FilterKey, string[]> = {
  ALL: [],
  MECH: ["TRACTOR", "COMBINE_HARVESTER", "POWER_TILLER", "THRESHER", "LAND_LEVELLER"],
  ADVISORY: ["AGRONOMIST", "DRONE"],
  TEST: ["SOIL_TESTING"],
};
const CHIP_KEY: Record<FilterKey, "svcFilterAll" | "svcFilterMech" | "svcFilterAdvisory" | "svcFilterTest"> = {
  ALL: "svcFilterAll",
  MECH: "svcFilterMech",
  ADVISORY: "svcFilterAdvisory",
  TEST: "svcFilterTest",
};
type SortKey = "default" | "priceAsc" | "priceDesc";

/** A destructive row action: outline with danger text; the confirm dialog carries the weight. */

/**
 * `YYYY-MM-DDTHH:mm` for a `<input type="datetime-local">`, in the user's own
 * timezone. `toISOString().slice(0, 16)` produces UTC, which is the wrong wall
 * clock for the picker's `min` bound anywhere east or west of Greenwich.
 */
function localDateTimeInput(epochMs: number): string {
  const d = new Date(epochMs);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function Services() {
  const { session } = useSession();
  const lang = session?.lang ?? "bn";
  const toast = useToast();
  const confirm = useConfirm();

  // Three independent reads: a failure in any one block leaves the others on screen.
  const servicesRes = useResource<ServiceWithProviders[]>("services", () => api<ServiceWithProviders[]>("GET", "/services"));
  const bookingsRes = useResource<BookingWithRelations[]>("services-bookings", () => api<BookingWithRelations[]>("GET", "/bookings"));
  const farmsRes = useResource<FarmListItem[]>(RESOURCE_KEYS.farms, () => api<FarmListItem[]>("GET", "/farms"));

  const bookings = bookingsRes.data ?? [];
  const farms = farmsRes.data ?? [];

  const [selected, setSelected] = useState<ServiceWithProviders | null>(null);
  const [formErrs, setFormErrs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState<FilterKey>("ALL");
  const [sort, setSort] = useState<SortKey>("default");

  // Search, category filter and price sort run client-side over the catalogue.
  const filtered = useMemo(() => {
    let out = (servicesRes.data ?? []).filter((s) => {
      const cats = FILTER_MAP[activeFilter];
      const matchesFilter = activeFilter === "ALL" || cats.includes(s.category);
      const q = query.trim().toLowerCase();
      const matchesQ = !q || s.name.toLowerCase().includes(q) || s.category.toLowerCase().includes(q) || (s.description ?? "").toLowerCase().includes(q);
      return matchesFilter && matchesQ;
    });
    if (sort === "priceAsc") out = [...out].sort((a, b) => a.basePricePaisa - b.basePricePaisa);
    if (sort === "priceDesc") out = [...out].sort((a, b) => b.basePricePaisa - a.basePricePaisa);
    return out;
  }, [servicesRes.data, activeFilter, query, sort]);

  function clearErr(field: string) {
    setFormErrs((p) => {
      const n = { ...p };
      delete n[field];
      return n;
    });
  }

  async function book(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!selected || busy) return;
    const fd = new FormData(e.currentTarget);
    const errs: Record<string, string> = {};
    if (!fd.get("farm")) errs.farm = t("errFieldRequired", lang);
    const dateStr = fd.get("date") as string;
    if (!dateStr) errs.date = t("errFieldRequired", lang);
    else if (new Date(dateStr).getTime() < Date.now() - 60_000) errs.date = t("errDateFuture", lang);
    const area = Number(fd.get("area"));
    if (!area || area <= 0) errs.area = t("errAreaInvalid", lang);
    setFormErrs(errs);
    if (Object.keys(errs).length > 0) return;

    setBusy(true);
    try {
      await api("POST", "/bookings", {
        farmId: fd.get("farm"),
        serviceId: selected.id,
        providerId: (fd.get("provider") as string) || undefined,
        scheduledFor: new Date(dateStr).toISOString(),
        areaBigha: area,
      });
      track("booking_created", { serviceCategory: selected.category });
      toast.success(t("bookingReceivedToast", lang));
      setSelected(null);
      // A booking changes the bookings list only; the catalogue and the farm
      // list are inputs to this dialog, so they are not refetched.
      invalidate("services-bookings");
    } catch (err) {
      toast.error(mapError(err, lang));
    } finally {
      setBusy(false);
    }
  }

  async function cancelBooking(b: BookingWithRelations) {
    if (cancellingId) return;
    const ok = await confirm({
      title: t("cancelBookingConfirmTitle", lang),
      body: `${b.service?.name ?? ""} · ${formatDateTime(b.scheduledFor, lang)} — ${t("cancelBookingBody", lang)}`,
      danger: true,
      confirmLabel: t("cancelBooking", lang),
      cancelLabel: t("keepBooking", lang),
    });
    if (!ok) return;
    setCancellingId(b.id);
    try {
      await api("POST", `/bookings/${b.id}/status`, { status: "CANCELLED" });
      toast.success(t("bookingCancelledToast", lang));
      // A status change moves the bookings list only.
      invalidate("services-bookings");
    } catch (err) {
      toast.error(mapError(err, lang));
    } finally {
      setCancellingId(null);
    }
  }

  return (
    <div className="min-w-0 space-y-5">
      <PageHeader icon={<Wrench className="h-5 w-5" aria-hidden />} title={t("services", lang)} />

      {/* Farms feed the booking dialog; their failure and the "add a farm
          first" hint share this slot so neither takes the catalogue down. */}
      <BlockError error={farmsRes.error} retryLabel={t("retry", lang)} onRetry={() => void farmsRes.reload()} />

      {!farmsRes.loading && !farmsRes.error && farms.length === 0 && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-card border border-warning-border bg-warning-bg px-4 py-1 text-sm font-medium text-warning-text">
          <TriangleAlert className="h-4 w-4 shrink-0" aria-hidden />
          <span className="min-w-0 flex-1 py-2">{t("needFarmFirst", lang)}</span>
          <Link
            to="/farm"
            className="inline-flex min-h-[44px] items-center gap-1 font-semibold underline underline-offset-2 hover:no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-color)]"
          >
            {t("myFarm", lang)}
            <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
        <div className="min-w-0 space-y-4">
          <section aria-labelledby="discover-title" className="space-y-3">
            <h2 id="discover-title" className="sr-only">{t("svcDiscoverSr", lang)}</h2>
            <div className="flex flex-col gap-3 sm:flex-row">
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-500" aria-hidden />
                <Input
                  type="search"
                  placeholder={t("svcSearchPh", lang)}
                  aria-label={t("svcSearchLabel", lang)}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  className="pl-10"
                />
              </div>
              {/* The default option names the ordering, not the field's label. */}
              <Select value={sort} onChange={(e) => setSort(e.target.value as SortKey)} aria-label={t("svcSortLabel", lang)} className="sm:w-56">
                <option value="default">{t("svcSortDefault", lang)}</option>
                <option value="priceAsc">{t("svcSortAsc", lang)}</option>
                <option value="priceDesc">{t("svcSortDesc", lang)}</option>
              </Select>
            </div>
            <ChipRow label={t("svcFilterAria", lang)}>
              {(Object.keys(CHIP_KEY) as FilterKey[]).map((k) => (
                <Chip key={k} selected={activeFilter === k} onClick={() => setActiveFilter(k)}>
                  {t(CHIP_KEY[k], lang)}
                </Chip>
              ))}
            </ChipRow>
            <p className="text-sm text-stone-500" aria-live="polite">
              {t("svcCount", lang, { n: formatNumber(filtered.length, lang) })}
              {query || activeFilter !== "ALL" ? ` ${t("svcFoundWord", lang)}` : ""}
            </p>
          </section>

          <BlockError error={servicesRes.error} retryLabel={t("retry", lang)} onRetry={() => void servicesRes.reload()} />

          {servicesRes.loading ? (
            <div className="grid gap-4 sm:grid-cols-2">
              {[0, 1, 2, 3].map((i) => (
                <ServiceCardSkeleton key={i} />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            // A failed catalogue must not read as "no services exist".
            servicesRes.error ? null : <EmptyState title={t("svcEmptyTitle", lang)} />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {filtered.map((s, i) => (
                <ServiceCard
                  key={s.id}
                  index={i}
                  title={s.name}
                  category={s.category}
                  pricePaisa={s.basePricePaisa}
                  priceUnit={s.priceUnit}
                  description={s.description}
                  providers={s.providers}
                  lang={lang}
                  onBook={() => {
                    setFormErrs({});
                    setSelected(s);
                  }}
                />
              ))}
            </div>
          )}
        </div>

        {/* My bookings — real data only */}
        <section id="my-bookings" className="min-w-0 scroll-mt-20">
          <SectionHeader
            title={t("myBookings", lang)}
            action={bookingsRes.loading || bookingsRes.error ? undefined : <Badge className="tabular-nums">{formatNumber(bookings.length, lang)}</Badge>}
          />
          <div className="space-y-3">
            <BlockError error={bookingsRes.error} retryLabel={t("retry", lang)} onRetry={() => void bookingsRes.reload()} />
            {bookingsRes.loading ? (
              <Card className="space-y-3">
                <Skeleton className="h-5 w-2/3" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-1/2" />
              </Card>
            ) : bookings.length === 0 ? (
              // A failed list must not read as "no bookings".
              bookingsRes.error ? null : <EmptyState headingLevel={3} title={t("noBookings", lang)} />
            ) : (
              <Card padded={false}>
                <ul className="divide-y divide-surface-border">
                  {bookings.map((b) => (
                    <li key={b.id} className="space-y-1.5 px-4 py-3">
                      <div className="flex items-start justify-between gap-3">
                        <p className="min-w-0 break-words text-sm font-semibold text-stone-900">{b.service?.name ?? b.bookingNo}</p>
                        <Badge tone={statusTone(b.status)} className="shrink-0">{bookingStatusLabel(b.status, lang)}</Badge>
                      </div>
                      <p className="text-xs text-stone-500">
                        {[formatDateTime(b.scheduledFor, lang), b.farm?.name, b.provider?.name ? `${t("providerLabel", lang)}: ${b.provider.name}` : null]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm text-stone-700">
                          {t("estimatedPrice", lang)}: <span className="font-semibold tabular-nums text-stone-900">{formatBDT(b.estimatedPricePaisa, lang)}</span>
                        </p>
                        {(b.status === "REQUESTED" || b.status === "ASSIGNED") && (
                          <Button variant="danger-outline" size="sm" loading={cancellingId === b.id} onClick={() => void cancelBooking(b)}>
                            {t("cancelBooking", lang)}
                          </Button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </Card>
            )}
          </div>
        </section>
      </div>

      {/* Booking dialog: shared Modal (focus trap, scroll lock, Escape, focus restore). */}
      {selected && (
        <Modal title={selected.name} onClose={() => setSelected(null)} closeLabel={t("close", lang)}>
          <div className="mb-4 flex items-center gap-3">
            {/* Category illustration, not the provider's machine: decorative. */}
            <img src={serviceHeroImage(selected.category)} alt="" className="h-14 w-20 shrink-0 rounded-xl object-cover" />
            <div className="min-w-0">
              <p className="text-xs text-stone-500">{serviceCategoryLabel(selected.category, lang)}</p>
              <p className="flex flex-wrap items-baseline gap-x-1">
                <span className="text-base font-semibold tabular-nums text-stone-900">{formatBDT(selected.basePricePaisa, lang)}</span>
                <span className="text-xs text-stone-500">{priceUnitLabel(selected.priceUnit, lang)}</span>
              </p>
            </div>
          </div>
          <form onSubmit={book} noValidate className="grid gap-4 sm:grid-cols-2">
            <Field label={t("farmLabel", lang)} htmlFor="bk-farm" error={formErrs.farm}>
              <Select
                id="bk-farm"
                name="farm"
                defaultValue=""
                onChange={() => clearErr("farm")}
                aria-invalid={Boolean(formErrs.farm)}
                aria-describedby={formErrs.farm ? "bk-farm-err" : undefined}
              >
                <option value="" disabled>
                  {t("selectFarmPrompt", lang)}
                </option>
                {farms.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t("scheduleLabel", lang)} htmlFor="bk-date" error={formErrs.date}>
              <Input
                id="bk-date"
                name="date"
                type="datetime-local"
                // Local wall clock, not UTC: in UTC+6 a `toISOString()` minimum
                // would offer slots six hours in the past that submit then rejects.
                min={localDateTimeInput(Date.now())}
                onChange={() => clearErr("date")}
                aria-invalid={Boolean(formErrs.date)}
                aria-describedby={formErrs.date ? "bk-date-err" : undefined}
              />
            </Field>
            <Field label={t("areaBigha", lang)} htmlFor="bk-area" error={formErrs.area}>
              <Input
                id="bk-area"
                name="area"
                type="number"
                step="0.1"
                min="0.1"
                inputMode="decimal"
                onChange={() => clearErr("area")}
                aria-invalid={Boolean(formErrs.area)}
                aria-describedby={formErrs.area ? "bk-area-err" : undefined}
              />
            </Field>
            <Field label={t("providerLabel", lang)} htmlFor="bk-provider">
              <Select id="bk-provider" name="provider" defaultValue="">
                <option value="">{t("providerDefaultOption", lang)}</option>
                {selected.providers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                    {p.district ? ` · ${p.district}` : ""}
                  </option>
                ))}
              </Select>
            </Field>
            <div className="flex flex-col-reverse gap-2 sm:col-span-2 sm:flex-row sm:justify-end">
              <Button type="button" variant="outline" onClick={() => setSelected(null)}>
                {t("cancel", lang)}
              </Button>
              <Button type="submit" className="sm:min-w-[10rem]" loading={busy}>
                {t("submit", lang)}
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
