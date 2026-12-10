import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../../lib/api";
import type { FarmListItem, ProcurementListItem } from "../../lib/api-types";
import { invalidate, useResource } from "../../lib/useResource";
import { RESOURCE_KEYS } from "../../lib/resourceKeys";
import { useSession } from "../../lib/session";
import { t } from "../../lib/i18n";
import type { DictKey, Lang } from "../../lib/i18n";
import { formatBDT, formatNumber } from "../../lib/format";
import { CROPS, CROP_KEYS, cropLabel, GRADES, PROC_PIPELINE, procurementStatusLabel, qualityGradeLabel } from "../../lib/labels";
import { mapError } from "../../lib/errors-ui";
import { track } from "../../lib/analytics";
import { ArrowRight, Coins, Sprout, TriangleAlert } from "lucide-react";
import {
  Badge, BlockError, Button, Card, EmptyState, Field, Input, PageHeader, SectionHeader, Select, Skeleton, useConfirm, useToast,
} from "../../components/ui";
import { Stepper } from "../../components/Stepper";

const PIPE_KEYS: Record<string, DictKey> = {
  SUBMITTED: "pipeSUBMITTED", QC: "pipeQC", PURCHASE_ORDER: "pipePO",
  COLLECTED: "pipeCOLLECTED", PAID: "pipePAID",
};

const LAST_STAGE = PROC_PIPELINE.length - 1;

/** Stage states for an offer at pipeline index `idx`; the final stage, once reached, is done. */
function pipelineSteps(idx: number, lang: Lang) {
  return PROC_PIPELINE.map((stage, i) => ({
    label: t(PIPE_KEYS[stage], lang),
    state: i < idx || (i === idx && idx === LAST_STAGE) ? ("done" as const) : i === idx ? ("current" as const) : ("todo" as const),
  }));
}

export default function SellCrop() {
  const { session } = useSession();
  const lang = session?.lang ?? "bn";
  const toast = useToast();
  const confirm = useConfirm();

  // Two endpoints, two resources: a failed farm fetch does not blank the
  // offers list, and vice versa.
  const farmsRes = useResource<FarmListItem[]>(RESOURCE_KEYS.farms, () => api<FarmListItem[]>("GET", "/farms"));
  const offersRes = useResource<ProcurementListItem[]>("sell-crop-offers", () => api<ProcurementListItem[]>("GET", "/procurement"));

  const farms = farmsRes.data ?? [];
  const offers = offersRes.data ?? [];
  const noFarms = farms.length === 0 && !farmsRes.loading && !farmsRes.error;

  const [formErrs, setFormErrs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  function clearErr(field: string) {
    setFormErrs((prev) => {
      const n = { ...prev };
      delete n[field];
      return n;
    });
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    // An offer is not idempotent; without this a double activation files two.
    if (busy) return;
    const form = e.currentTarget;
    const fd = new FormData(form);
    const errs: Record<string, string> = {};
    if (!fd.get("farm")) errs.farm = t("errFieldRequired", lang);
    if (!fd.get("crop")) errs.crop = t("errFieldRequired", lang);
    const qty = Number(fd.get("qty"));
    // Mirrors the server's 1..1,000,000 kg bound so the error is instant and localized.
    if (!qty || qty < 1 || qty > 1_000_000) errs.qty = t("errQuantityInvalid", lang);
    const moistureRaw = fd.get("moisture") as string;
    if (moistureRaw) {
      // Parse first: NaN fails every comparison, and JSON turns it into null.
      const moisture = Number(moistureRaw);
      if (!Number.isFinite(moisture) || moisture < 0 || moisture > 60) errs.moisture = t("errValidation", lang);
    }
    setFormErrs(errs);
    if (Object.keys(errs).length > 0 || !farms.length) return;

    const cropValue = String(fd.get("crop"));
    const okToSubmit = await confirm({
      title: t("submitOfferTitle", lang),
      body: t("submitOfferBody", lang, {
        crop: t(CROP_KEYS[cropValue], lang),
        qty: formatNumber(qty, lang),
        unit: t("kgUnit", lang),
      }),
      confirmLabel: t("submit", lang),
      cancelLabel: t("cancel", lang),
    });
    if (!okToSubmit) return;

    setBusy(true);
    try {
      await api("POST", "/procurement/offers", {
        farmId: fd.get("farm"),
        cropName: cropValue,
        quantityKg: qty,
        moisturePct: moistureRaw ? Number(moistureRaw) : undefined,
        qualityGrade: fd.get("grade"),
      });
      track("offer_submitted", { crop: cropValue });
      toast.success(t("offerSubmittedToast", lang));
      form.reset();
      invalidate("sell-crop-offers");
    } catch (err) {
      toast.error(mapError(err, lang));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-w-0 space-y-5">
      <PageHeader icon={<Coins className="h-5 w-5" aria-hidden />} title={t("sellCrop", lang)} />

      <div className="grid gap-5 xl:grid-cols-2 xl:items-start">
        <section aria-labelledby="new-offer-heading" className="min-w-0 max-w-2xl space-y-3 xl:max-w-none">
          {/* A failed farm list shows its own error with retry; the "add a farm"
              hint stays hidden, so a failure never reads as "you have no farms". */}
          <BlockError error={farmsRes.error} retryLabel={t("retry", lang)} onRetry={() => void farmsRes.reload()} />

          <Card>
            <h2 id="new-offer-heading" className="card-title mb-4 text-stone-900">{t("newOfferTitle", lang)}</h2>

            {noFarms && (
              <div className="mb-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl border border-warning-border bg-warning-bg px-3.5 py-2 text-sm text-warning-text">
                <p className="flex items-start gap-2 py-1.5">
                  <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                  {t("needFarmFirstSell", lang)}
                </p>
                <Link
                  to="/farm"
                  className="inline-flex min-h-[44px] items-center gap-1 rounded-button font-semibold underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-color)]"
                >
                  {t("addFarm", lang)} <ArrowRight className="h-4 w-4" aria-hidden />
                </Link>
              </div>
            )}

            <form onSubmit={submit} noValidate className="grid grid-cols-2 gap-x-3 gap-y-4">
              <Field label={t("farmLabel", lang)} htmlFor="of-farm" error={formErrs.farm} required className="col-span-2 sm:col-span-1">
                <Select id="of-farm" name="farm" defaultValue="" onChange={() => clearErr("farm")} aria-invalid={Boolean(formErrs.farm)} aria-describedby={formErrs.farm ? "of-farm-err" : undefined}>
                  <option value="" disabled>{t("selectFarmPrompt", lang)}</option>
                  {farms.map((f) => (
                    <option key={f.id} value={f.id}>{f.name}</option>
                  ))}
                </Select>
              </Field>
              <Field label={t("cropName", lang)} htmlFor="of-crop" error={formErrs.crop} required className="col-span-2 sm:col-span-1">
                <Select id="of-crop" name="crop" defaultValue="" onChange={() => clearErr("crop")} aria-invalid={Boolean(formErrs.crop)} aria-describedby={formErrs.crop ? "of-crop-err" : undefined}>
                  <option value="" disabled>{t("selectCropPrompt", lang)}</option>
                  {CROPS.map((c) => (
                    <option key={c} value={c}>{t(CROP_KEYS[c], lang)}</option>
                  ))}
                </Select>
              </Field>
              <Field label={t("quantityKg", lang)} htmlFor="of-qty" error={formErrs.qty} required className="col-span-2">
                <Input
                  id="of-qty"
                  name="qty"
                  type="number"
                  inputMode="numeric"
                  min="1"
                  step="1"
                  onChange={() => clearErr("qty")}
                  onBlur={(e) => { const v = Number((e.target as HTMLInputElement).value); if (v && v < 1) setFormErrs((prev) => ({ ...prev, qty: t("errQuantityInvalid", lang) })); }}
                  aria-invalid={Boolean(formErrs.qty)}
                  aria-describedby={formErrs.qty ? "of-qty-err" : undefined}
                />
              </Field>
              <Field label={t("moisturePct", lang)} htmlFor="of-moisture" error={formErrs.moisture}>
                <Input
                  id="of-moisture"
                  name="moisture"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  max="60"
                  step="0.5"
                  onChange={() => clearErr("moisture")}
                  aria-invalid={Boolean(formErrs.moisture)}
                  aria-describedby={formErrs.moisture ? "of-moisture-err" : undefined}
                />
              </Field>
              <Field label={t("qualityGrade", lang)} htmlFor="of-grade">
                <Select id="of-grade" name="grade" defaultValue="A">
                  {GRADES.map((g) => (
                    <option key={g} value={g}>{qualityGradeLabel(g, lang)}</option>
                  ))}
                </Select>
              </Field>
              <Button type="submit" className="col-span-2" loading={busy} disabled={farms.length === 0}>
                {t("submit", lang)}
              </Button>
            </form>
          </Card>
        </section>

        <section className="min-w-0">
          <SectionHeader title={t("myOffers", lang)} />
          <div className="space-y-3">
            {/* The offers list owns its error with retry; a failed list is not "no offers". */}
            <BlockError error={offersRes.error} retryLabel={t("retry", lang)} onRetry={() => void offersRes.reload()} />
            {offersRes.loading ? (
              <Card className="space-y-3">
                <Skeleton className="h-5 w-1/2" />
                <Skeleton className="h-10 w-full" />
              </Card>
            ) : offers.length === 0 ? (
              offersRes.error ? null : <EmptyState headingLevel={3} icon={<Sprout className="h-6 w-6" aria-hidden />} title={t("noOffers", lang)} />
            ) : (
              <ul className="space-y-3">
                {offers.map((o) => {
                  const rejected = o.status === "REJECTED";
                  const idx = PROC_PIPELINE.indexOf(o.status as (typeof PROC_PIPELINE)[number]);
                  return (
                    <li key={o.id}>
                      <Card>
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <h3 className="card-title break-words text-stone-900 [overflow-wrap:anywhere]">{cropLabel(o.cropName, lang)}</h3>
                            <p className="mt-0.5 text-sm text-stone-700">
                              <span className="tabular-nums">{formatNumber(o.quantityKg, lang)} {t("kgUnit", lang)}</span>
                              {" · "}
                              {o.qualityGrade ? qualityGradeLabel(o.qualityGrade, lang) : "—"}
                            </p>
                            <p className="mt-0.5 break-all font-mono text-xs text-stone-500 [overflow-wrap:anywhere]">{o.poNo}</p>
                          </div>
                          <div className="flex shrink-0 flex-col items-end gap-1.5">
                            <p className={`text-md font-semibold tabular-nums ${rejected ? "text-stone-500" : "text-stone-900"}`}>
                              {formatBDT(o.netPayablePaisa, lang)}
                            </p>
                            {rejected && <Badge tone="danger">{procurementStatusLabel(o.status, lang)}</Badge>}
                          </div>
                        </div>
                        {!rejected && (
                          <div className="mt-4">
                            <Stepper steps={pipelineSteps(idx, lang)} />
                          </div>
                        )}
                      </Card>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
