import type { FormEvent, MouseEvent, RefObject } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, ChevronRight, Leaf, MapPin, Plus, ShoppingBag, Wrench } from "lucide-react";
import type { FarmListItem } from "../../lib/api-types";
import { t } from "../../lib/i18n";
import type { Lang } from "../../lib/i18n";
import { formatDate, formatNumber } from "../../lib/format";
import { CROPS, CROP_KEYS, careToneClass, cropLabel, farmCareSuggestion, stageLabel } from "../../lib/labels";
import { Button, Card, EmptyState, Field, Input, Select } from "../../components/ui";
import { PlotForm } from "./PlotForm";

type FarmPlot = FarmListItem["plots"][number];

const LINK_FOCUS =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-color)] focus-visible:ring-offset-2 ring-offset-[var(--color-surface-bg)]";

/** "2.5 bigha" in the session language. */
export function bighaText(value: number, lang: Lang): string {
  return `${formatNumber(value, lang)} ${t("bighaShort", lang)}`;
}

/** "2 plots" with the count in the session's digits and the right plural. */
export function plotCountText(n: number, lang: Lang): string {
  return `${formatNumber(n, lang)} ${t(n === 1 ? "myFarmPlotCountOne" : "myFarmPlotCount", lang)}`;
}

/**
 * One farm, opened from the list (`/farm?farm=<id>`). It owns the page's only
 * `h1` while it is shown; MyFarm moves focus to that heading on open.
 */
export function FarmDetail({
  farm,
  lang,
  busy,
  headingRef,
  plotFormOpen,
  onTogglePlotForm,
  onCreatePlot,
  cropPlotId,
  onToggleCropForm,
  onCreateCrop,
  onBack,
}: {
  farm: FarmListItem;
  lang: Lang;
  busy: boolean;
  headingRef: RefObject<HTMLHeadingElement>;
  plotFormOpen: boolean;
  onTogglePlotForm: () => void;
  onCreatePlot: (e: FormEvent<HTMLFormElement>) => void;
  cropPlotId: string | null;
  onToggleCropForm: (plotId: string) => void;
  onCreateCrop: (e: FormEvent<HTMLFormElement>) => void;
  onBack: (e: MouseEvent<HTMLAnchorElement>) => void;
}) {
  const meta = [farm.district, farm.totalAreaBigha ? bighaText(farm.totalAreaBigha, lang) : null, plotCountText(farm.plots.length, lang)]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="min-w-0 space-y-5">
      <div>
        <Link
          to="/farm"
          onClick={onBack}
          className={`-ml-2 inline-flex min-h-[44px] items-center gap-1.5 rounded-button px-2 text-sm font-medium text-link hover:bg-stone-100 ${LINK_FOCUS}`}
        >
          <ArrowLeft className="h-4 w-4" aria-hidden />
          {t("back", lang)}
        </Link>
        <div className="mt-1 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            {/* Programmatic focus target only (tabIndex -1): opening a farm lands here. */}
            <h1 ref={headingRef} tabIndex={-1} className="h1 break-words text-stone-900 outline-none">
              {farm.name}
            </h1>
            <p className="mt-0.5 text-sm text-stone-500">{meta}</p>
          </div>
          <Button variant="outline" onClick={onTogglePlotForm} aria-expanded={plotFormOpen}>
            <Plus className="h-4 w-4" aria-hidden />
            {t("addPlot", lang)}
          </Button>
        </div>
      </div>

      {plotFormOpen && (
        <Card className="max-w-2xl">
          <PlotForm lang={lang} busy={busy} wide onSubmit={onCreatePlot} />
        </Card>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start">
        <div className="min-w-0 space-y-4">
          {farm.plots.length === 0 ? (
            <EmptyState
              icon={<MapPin className="h-6 w-6" aria-hidden />}
              title={t("myFarmNoPlots", lang)}
              action={
                !plotFormOpen && (
                  <Button onClick={onTogglePlotForm}>
                    <Plus className="h-4 w-4" aria-hidden />
                    {t("addPlot", lang)}
                  </Button>
                )
              }
            />
          ) : (
            farm.plots.map((plot) => (
              <PlotCard
                key={plot.id}
                plot={plot}
                lang={lang}
                busy={busy}
                cropFormOpen={cropPlotId === plot.id}
                onToggleCropForm={() => onToggleCropForm(plot.id)}
                onCreateCrop={onCreateCrop}
              />
            ))
          )}
        </div>

        <Card padded={false} className="overflow-hidden">
          <ul className="divide-y divide-surface-border">
            <li>
              <Link to="/services" className={`flex min-h-[52px] items-center gap-3 px-4 text-sm font-medium text-stone-800 hover:bg-stone-50 ${LINK_FOCUS}`}>
                <Wrench className="h-4 w-4 shrink-0 text-stone-500" aria-hidden />
                <span className="flex-1">{t("myFarmViewHarvester", lang)}</span>
                <ChevronRight className="h-4 w-4 text-stone-500" aria-hidden />
              </Link>
            </li>
            <li>
              <Link to="/market" className={`flex min-h-[52px] items-center gap-3 px-4 text-sm font-medium text-stone-800 hover:bg-stone-50 ${LINK_FOCUS}`}>
                <ShoppingBag className="h-4 w-4 shrink-0 text-stone-500" aria-hidden />
                <span className="flex-1">{t("myFarmViewInputs", lang)}</span>
                <ChevronRight className="h-4 w-4 text-stone-500" aria-hidden />
              </Link>
            </li>
          </ul>
        </Card>
      </div>
    </div>
  );
}

function PlotCard({
  plot,
  lang,
  busy,
  cropFormOpen,
  onToggleCropForm,
  onCreateCrop,
}: {
  plot: FarmPlot;
  lang: Lang;
  busy: boolean;
  cropFormOpen: boolean;
  onToggleCropForm: () => void;
  onCreateCrop: (e: FormEvent<HTMLFormElement>) => void;
}) {
  return (
    <Card padded={false}>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-surface-border px-4 py-3 sm:px-5">
        <h2 className="card-title flex min-w-0 items-center gap-2 text-stone-900">
          <MapPin className="h-4 w-4 shrink-0 text-stone-500" aria-hidden />
          <span className="break-words">{plot.name}</span>
        </h2>
        <span className="text-sm tabular-nums text-stone-500">
          {bighaText(plot.areaBigha, lang)}
          {plot.soilType ? ` · ${plot.soilType}` : ""}
        </span>
      </div>

      {plot.cropCycles.length > 0 ? (
        <ul className="divide-y divide-surface-border">
          {plot.cropCycles.map((c) => {
            const care = farmCareSuggestion(c, lang);
            return (
              <li key={c.id} className="flex items-start gap-3 px-4 py-3 sm:px-5">
                <span aria-hidden className="flex h-9 w-9 shrink-0 items-center justify-center rounded-iconBox bg-stone-100 text-stone-700">
                  <Leaf className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-stone-900">
                    {cropLabel(c.cropName, lang)} • {stageLabel(c.stage, lang)}
                  </p>
                  <p className="mt-0.5 text-sm text-stone-700">{care.task}</p>
                  <p className="mt-0.5 text-xs text-stone-500">
                    {t("plantedAtLabel", lang)}: {formatDate(c.plantedAt, lang)}
                  </p>
                </div>
                <span className={`shrink-0 rounded-md border px-2 py-0.5 text-xs font-semibold ${careToneClass(care.tone)}`}>{care.label}</span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="px-4 py-3 text-sm text-stone-500 sm:px-5">{t("noPlotsYet", lang)}</p>
      )}

      <div className="border-t border-surface-border px-4 py-2 sm:px-5">
        <Button size="sm" variant="ghost" className="-ml-2" onClick={onToggleCropForm} aria-expanded={cropFormOpen}>
          <Plus className="h-4 w-4" aria-hidden />
          {t("addCrop", lang)}
        </Button>
        {cropFormOpen && (
          <form onSubmit={onCreateCrop} className="grid gap-3 pb-2 pt-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-start">
            <Field label={t("cropName", lang)} htmlFor={`crop-${plot.id}`}>
              <Select id={`crop-${plot.id}`} name="crop" defaultValue="" required>
                <option value="" disabled>
                  {t("selectCropPrompt", lang)}
                </option>
                {CROPS.map((c) => (
                  <option key={c} value={c}>
                    {t(CROP_KEYS[c], lang)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t("plantedAtLabel", lang)} htmlFor={`planted-${plot.id}`}>
              <Input id={`planted-${plot.id}`} name="date" type="date" required />
            </Field>
            <Button type="submit" loading={busy} className="sm:self-end">
              {t("submit", lang)}
            </Button>
          </form>
        )}
      </div>
    </Card>
  );
}
