import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent, MouseEvent } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { CalendarClock, Home as HomeIcon, MapPin, Plus, Ruler, Sprout, Tractor, TriangleAlert } from "lucide-react";
import { api } from "../../lib/api";
import type { FarmListItem, WeatherData } from "../../lib/api-types";
import { invalidate, useResource } from "../../lib/useResource";
import { RESOURCE_KEYS } from "../../lib/resourceKeys";
import { useSession } from "../../lib/session";
import { t } from "../../lib/i18n";
import { formatDate, formatNumber } from "../../lib/format";
import { careToneClass, cropLabel, stageLabel, farmCareSuggestion } from "../../lib/labels";
import { actionableRisks } from "../../lib/weatherRisks";
import { getWeatherCoords } from "../../lib/geo";
import { mapError } from "../../lib/errors-ui";
import { track } from "../../lib/analytics";
import { Badge, BlockError, Button, Card, EmptyState, Field, Input, PageHeader, SectionHeader, Skeleton, StatTile, useToast } from "../../components/ui";
import { FarmDetail, bighaText, plotCountText } from "./FarmDetail";
import { PlotForm } from "./PlotForm";

/** Router state set when a farm is opened from the list, so "Back" can pop that entry. */
interface FarmNavState {
  fromFarmList?: boolean;
}

const LINK_FOCUS =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-color)] focus-visible:ring-offset-2 ring-offset-[var(--color-surface-bg)]";

export default function MyFarm() {
  const { session } = useSession();
  const lang = session?.lang ?? "bn";
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();

  // Two independent reads: a failed weather read cannot hide the farm records,
  // and a failed farm read leaves the weather risk on screen.
  const farmsRes = useResource<FarmListItem[]>(RESOURCE_KEYS.farms, () => api<FarmListItem[]>("GET", "/farms"));
  // Weather is localised to the profile district, so a district change refetches.
  const weatherRes = useResource<WeatherData>(
    RESOURCE_KEYS.weather,
    () => {
      const coords = getWeatherCoords(session?.district);
      return api<WeatherData>("GET", `/weather?lat=${coords.lat}&lng=${coords.lng}`);
    },
    [session?.district]
  );

  // Memoised so the fallback keeps its identity for the memos below.
  const farms = useMemo(() => farmsRes.data ?? [], [farmsRes.data]);
  // A failed weather read shows no risk rather than a stale one.
  const weather = weatherRes.error ? null : weatherRes.data;
  // Only advisories worth acting on reach the UI; see lib/weatherRisks.ts.
  const firstRisk = useMemo(() => actionableRisks(weather)[0], [weather]);

  const [busy, setBusy] = useState(false);
  const [showFarmForm, setShowFarmForm] = useState(false);
  const [plotFor, setPlotFor] = useState<string | null>(null);
  const [cropPlotId, setCropPlotId] = useState<string | null>(null);
  const [formErrs, setFormErrs] = useState<Record<string, string>>({});

  // The open farm lives in the URL (`/farm?farm=<id>`): browser and Android
  // Back return to the list, and a farm can be linked to directly.
  const selectedFarm = searchParams.get("farm");
  const farmDetail = selectedFarm ? farms.find((f) => f.id === selectedFarm) ?? null : null;

  const stats = useMemo(() => {
    const plots = farms.flatMap((f) => f.plots);
    const cycles = plots.flatMap((p) => p.cropCycles.filter((c) => c.status === "ACTIVE"));
    const totalBigha = farms.reduce((sum, f) => sum + (f.totalAreaBigha ?? 0), 0);
    return { farms: farms.length, plots: plots.length, crops: cycles.length, totalBigha };
  }, [farms]);

  // Care suggestions derived from each crop's real stage and planting date.
  const todayTasks = useMemo(() => {
    const cycles = farms.flatMap((f) => f.plots.flatMap((p) => p.cropCycles.filter((c) => c.status === "ACTIVE").map((c) => ({ ...c, plotName: p.name, farmName: f.name, farmId: f.id }))));
    return cycles.slice(0, 3).map((c) => ({ ...c, care: farmCareSuggestion(c, lang) }));
  }, [farms, lang]);

  // Focus follows the view: the detail heading on open, and the farm's own
  // "View plots" button on the way back, so keyboard and screen-reader users
  // keep their place.
  const headingRef = useRef<HTMLHeadingElement>(null);
  const lastOpened = useRef<string | null>(null);
  const detailId = farmDetail?.id ?? null;
  useEffect(() => {
    if (detailId) {
      headingRef.current?.focus();
      lastOpened.current = detailId;
      return;
    }
    if (lastOpened.current) {
      document.getElementById(`farm-open-${lastOpened.current}`)?.focus();
      lastOpened.current = null;
    }
  }, [detailId]);

  function openFarm(id: string) {
    setSearchParams({ farm: id }, { state: { fromFarmList: true } satisfies FarmNavState });
  }

  function closeFarm(e: MouseEvent<HTMLAnchorElement>) {
    // Opened from the list: pop that history entry so Back and this link agree.
    // Opened from a deep link: let the link navigate to the list.
    if ((location.state as FarmNavState | null)?.fromFarmList) {
      e.preventDefault();
      navigate(-1);
    }
  }

  /** Every farm mutation refetches the farm list and the district weather. */
  function refetchAfterWrite() {
    invalidate(RESOURCE_KEYS.farms);
    invalidate(RESOURCE_KEYS.weather);
  }

  async function createFarm(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const name = String(fd.get("name") ?? "").trim();
    // Area is optional, but a provided one must be a positive number: a typed
    // 0 must be rejected, not silently dropped.
    const areaRaw = String(fd.get("area") ?? "").trim();
    const errs: Record<string, string> = {};
    if (name.length < 2) errs.name = t("errNameTooShort", lang);
    if (areaRaw) {
      const area = Number(areaRaw);
      if (!Number.isFinite(area) || area <= 0) errs.area = t("errAreaPositive", lang);
    }
    setFormErrs(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    try {
      await api("POST", "/farms", { name, district: String(fd.get("district") ?? "").trim() || undefined, totalAreaBigha: areaRaw ? Number(areaRaw) : undefined });
      track("farm_created");
      toast.success(t("farmCreatedToast", lang));
      setShowFarmForm(false);
      (e.target as HTMLFormElement).reset();
      refetchAfterWrite();
    } catch (err) {
      toast.error(mapError(err, lang));
    } finally {
      setBusy(false);
    }
  }

  async function createPlot(e: FormEvent<HTMLFormElement>, farmId: string) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const area = Number(fd.get("area"));
    if (!fd.get("name") || !area || area <= 0) {
      toast.error(t("errFieldRequired", lang));
      return;
    }
    setBusy(true);
    try {
      await api("POST", `/farms/${farmId}/plots`, { name: fd.get("name"), areaBigha: area, soilType: String(fd.get("soil") ?? "").trim() || undefined });
      toast.success(t("plotCreatedToast", lang));
      setPlotFor(null);
      (e.target as HTMLFormElement).reset();
      refetchAfterWrite();
    } catch (err) {
      toast.error(mapError(err, lang));
    } finally {
      setBusy(false);
    }
  }

  async function createCrop(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    if (!cropPlotId || !fd.get("crop") || !fd.get("date")) {
      toast.error(t("errFieldRequired", lang));
      return;
    }
    setBusy(true);
    try {
      await api("POST", "/farms/crops", { plotId: cropPlotId, cropName: fd.get("crop"), plantedAt: new Date(fd.get("date") as string).toISOString() });
      toast.success(t("cropCreatedToast", lang));
      setCropPlotId(null);
      (e.target as HTMLFormElement).reset();
      refetchAfterWrite();
    } catch (err) {
      toast.error(mapError(err, lang));
    } finally {
      setBusy(false);
    }
  }

  if (farmDetail) {
    return (
      <FarmDetail
        farm={farmDetail}
        lang={lang}
        busy={busy}
        headingRef={headingRef}
        plotFormOpen={plotFor === farmDetail.id}
        onTogglePlotForm={() => setPlotFor(plotFor === farmDetail.id ? null : farmDetail.id)}
        onCreatePlot={(e) => void createPlot(e, farmDetail.id)}
        cropPlotId={cropPlotId}
        onToggleCropForm={(plotId) => setCropPlotId(cropPlotId === plotId ? null : plotId)}
        onCreateCrop={(e) => void createCrop(e)}
        onBack={closeFarm}
      />
    );
  }

  const hasFarms = !farmsRes.loading && farms.length > 0;
  const showWeatherNote = !farmsRes.loading && !weatherRes.loading && (Boolean(firstRisk) || Boolean(weatherRes.error));
  const showTasks = !farmsRes.loading && todayTasks.length > 0;

  return (
    <div className="min-w-0 space-y-5">
      <PageHeader
        icon={<Tractor className="h-5 w-5" aria-hidden />}
        title={t("myFarm", lang)}
        action={
          <Button onClick={() => setShowFarmForm((s) => !s)} aria-expanded={showFarmForm}>
            <Plus className="h-4 w-4" aria-hidden />
            {t("addFarm", lang)}
          </Button>
        }
      />

      {/* The farm list is the page's primary read; its retry refetches that resource alone. */}
      <BlockError error={farmsRes.error} retryLabel={t("retry", lang)} onRetry={() => void farmsRes.reload()} />

      {showFarmForm && (
        <Card className="max-w-2xl">
          <form onSubmit={createFarm} noValidate className="grid gap-4 sm:grid-cols-2">
            <Field label={t("farmNamePh", lang)} htmlFor="fm-name" error={formErrs.name} className="sm:col-span-2">
              <Input id="fm-name" name="name" aria-invalid={Boolean(formErrs.name)} aria-describedby={formErrs.name ? "fm-name-err" : undefined} />
            </Field>
            <Field label={t("districtPh", lang)} htmlFor="fm-district">
              <Input id="fm-district" name="district" />
            </Field>
            <Field label={t("areaBigha", lang)} htmlFor="fm-area" error={formErrs.area}>
              <Input
                id="fm-area"
                name="area"
                type="number"
                step="0.1"
                min="0.1"
                inputMode="decimal"
                aria-invalid={Boolean(formErrs.area)}
                aria-describedby={formErrs.area ? "fm-area-err" : undefined}
              />
            </Field>
            <div className="flex flex-wrap gap-2 sm:col-span-2">
              <Button type="submit" loading={busy}>
                {t("save", lang)}
              </Button>
              <Button type="button" variant="ghost" onClick={() => setShowFarmForm(false)}>
                {t("cancel", lang)}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {farmsRes.loading && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Skeleton className="h-40 w-full rounded-card" />
          <Skeleton className="h-40 w-full rounded-card" />
        </div>
      )}

      {!farmsRes.loading && !farmsRes.error && farms.length === 0 && !showFarmForm && (
        <EmptyState
          icon={<Tractor className="h-6 w-6" aria-hidden />}
          title={t("noFarmsYet", lang)}
          action={
            <Button onClick={() => setShowFarmForm(true)}>
              <Plus className="h-4 w-4" aria-hidden />
              {t("addFarm", lang)}
            </Button>
          }
        />
      )}

      {hasFarms && (
        <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatTile icon={<Sprout className="h-5 w-5" />} value={formatNumber(stats.crops, lang)} label={t("myFarmActiveCropsStat", lang)} />
          <StatTile icon={<MapPin className="h-5 w-5" />} value={formatNumber(stats.plots, lang)} label={t("myFarmPlotsStat", lang)} />
          <StatTile icon={<Ruler className="h-5 w-5" />} value={formatNumber(Math.round(stats.totalBigha * 10) / 10, lang)} label={t("totalLand", lang)} />
          <StatTile icon={<HomeIcon className="h-5 w-5" />} value={formatNumber(stats.farms, lang)} label={t("farms", lang)} />
        </section>
      )}

      {(hasFarms || showWeatherNote || showTasks) && (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
          {/* Aside first in the DOM so phones read the weather risk and today's
              work before the farm list; from lg it moves to the right column. */}
          {(showWeatherNote || showTasks) && (
            <aside className="min-w-0 space-y-4 lg:col-start-2 lg:row-start-1">
              {showWeatherNote &&
                (weatherRes.error ? (
                  <div className="space-y-2 rounded-card border border-surface-border bg-surface-subdued px-4 py-3">
                    <p className="flex items-start gap-2 text-sm text-stone-700">
                      <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-stone-500" aria-hidden />
                      {t("weatherUnavailable", lang)}
                    </p>
                    <Button variant="outline" size="sm" onClick={() => void weatherRes.reload()}>
                      {t("retry", lang)}
                    </Button>
                  </div>
                ) : (
                  firstRisk && (
                    <p className="flex items-start gap-2 rounded-card border border-warning-border bg-warning-bg px-4 py-3 text-sm font-medium text-warning-text">
                      <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                      {lang === "bn" ? firstRisk.titleBn : firstRisk.titleEn}
                    </p>
                  )
                ))}

              {showTasks && (
                <Card padded={false}>
                  <h2 className="card-title flex items-center gap-2 px-4 pb-2 pt-4 text-stone-900 sm:px-5">
                    <CalendarClock className="h-[18px] w-[18px] text-stone-500" aria-hidden />
                    {t("todayTasks", lang)}
                  </h2>
                  <ul className="divide-y divide-surface-border">
                    {todayTasks.map((task) => (
                      <li key={task.id}>
                        <Link
                          to={`?farm=${encodeURIComponent(task.farmId)}`}
                          state={{ fromFarmList: true } satisfies FarmNavState}
                          className={`flex items-start gap-3 px-4 py-3 hover:bg-stone-50 sm:px-5 ${LINK_FOCUS}`}
                        >
                          <span className="min-w-0 flex-1">
                            <span className="block text-sm font-medium text-stone-900">{task.care.task}</span>
                            <span className="mt-0.5 block text-xs text-stone-500">
                              {task.farmName} · {task.plotName} — {cropLabel(task.cropName, lang)} · {stageLabel(task.stage, lang)} · {formatDate(task.plantedAt, lang)}
                            </span>
                          </span>
                          <span className={`mt-0.5 shrink-0 rounded-md border px-1.5 py-0.5 text-xs font-semibold ${careToneClass(task.care.tone)}`}>{task.care.label}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </Card>
              )}
            </aside>
          )}

          {hasFarms && (
            <section className="min-w-0 lg:col-start-1 lg:row-start-1">
              <SectionHeader title={t("myFarmListTitle", lang)} />
              <div className="grid gap-4 sm:grid-cols-2">
                {farms.map((farm) => {
                  const activeCrops = farm.plots.flatMap((p) => p.cropCycles).filter((c) => c.status === "ACTIVE").length;
                  const place = [farm.district, farm.totalAreaBigha ? bighaText(farm.totalAreaBigha, lang) : null].filter(Boolean).join(" · ");
                  const counts = `${plotCountText(farm.plots.length, lang)} · ${formatNumber(activeCrops, lang)} ${t(activeCrops === 1 ? "myFarmCropCountOne" : "myFarmCropCount", lang)}`;
                  return (
                    <Card
                      key={farm.id}
                      variant="interactive"
                      padded={false}
                      className="flex cursor-pointer flex-col"
                      // Pointer shortcut only: a tap on the card's own surface opens the
                      // farm. Controls and the inline form are exempt, so filling in the
                      // plot form cannot swap the view. Keyboard and screen-reader users
                      // get the same action from the real "View plots" button; the card
                      // is not a role="button" because it contains buttons and a form.
                      onClick={(e) => {
                        if ((e.target as HTMLElement).closest("button, a, input, select, textarea, label, form")) return;
                        openFarm(farm.id);
                      }}
                    >
                      <div className="flex flex-1 items-start justify-between gap-3 p-4 sm:p-5">
                        <div className="min-w-0">
                          <h3 className="card-title break-words text-stone-900">{farm.name}</h3>
                          {place && <p className="mt-0.5 text-sm text-stone-500">{place}</p>}
                          <p className="mt-0.5 text-sm text-stone-700">{counts}</p>
                        </div>
                        <Badge tone={activeCrops > 0 ? "success" : "warning"} className="shrink-0">
                          {activeCrops > 0 ? t("myFarmStatusActive", lang) : t("myFarmNeedsAttention", lang)}
                        </Badge>
                      </div>
                      <div className="flex gap-2 border-t border-surface-border px-4 py-3 sm:px-5">
                        <Button
                          variant="outline"
                          size="sm"
                          className="flex-1"
                          aria-expanded={plotFor === farm.id}
                          onClick={() => setPlotFor(plotFor === farm.id ? null : farm.id)}
                        >
                          <Plus className="h-4 w-4" aria-hidden />
                          {t("addPlot", lang)}
                        </Button>
                        <Button id={`farm-open-${farm.id}`} size="sm" className="flex-1" onClick={() => openFarm(farm.id)}>
                          {t("myFarmViewPlots", lang)}
                        </Button>
                      </div>
                      {plotFor === farm.id && (
                        <div className="border-t border-surface-border bg-surface-subdued p-4 sm:px-5">
                          <PlotForm lang={lang} busy={busy} onSubmit={(e) => void createPlot(e, farm.id)} />
                        </div>
                      )}
                    </Card>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
