import { Link } from "react-router-dom";
import type { ReactNode } from "react";
import {
  ArrowRight, Bot, CalendarCheck, CloudSun, Droplets, FlaskConical, Leaf,
  Sprout, Stethoscope, TriangleAlert, Wind,
} from "lucide-react";
import { api } from "../../lib/api";
import type { FarmListItem, NotificationsData, WeatherData } from "../../lib/api-types";
import { useResource } from "../../lib/useResource";
import { RESOURCE_KEYS } from "../../lib/resourceKeys";
import { useSession } from "../../lib/session";
import { t } from "../../lib/i18n";
import type { DictKey, Lang } from "../../lib/i18n";
import { formatLongDate, formatNumber } from "../../lib/format";
import { careToneClass, cropLabel, stageLabel, weatherConditionLabel } from "../../lib/labels";
import { actionableRisks } from "../../lib/weatherRisks";
import { deriveTodayTasks } from "./todayTasks";
import { weatherProvenanceLine } from "./weatherProvenance";
import { getWeatherCoords, isDistrictResolved } from "../../lib/geo";
import { Button, ErrorBanner, Skeleton } from "../../components/ui";
import { RiceEarMedallion } from "../../components/icons/AgriIcons";
import { QuickServices } from "./QuickServices";

/**
 * Advisor shortcuts. Each carries the question it stands for into the advisor
 * (router state → the composer), so a tap lands on a ready-to-send question
 * instead of an empty box. The photo shortcut has no text: the advisor's photo
 * control needs the user's own tap to open the file picker.
 */
const AI_ACTIONS: { key: DictKey; icon: typeof Bot; prefill: boolean }[] = [
  { key: "aiActionDiagnose", icon: Stethoscope, prefill: false },
  { key: "aiActionPlant", icon: Sprout, prefill: true },
  { key: "aiActionFertilizer", icon: FlaskConical, prefill: true },
  { key: "aiActionWeather", icon: CloudSun, prefill: true },
];

const LINK_FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-color)] focus-visible:ring-offset-2";

/** One figure in the farm summary: a count the app actually holds, never a score. */
function SummaryFigure({ value, label, tone = "plain" }: { value: string; label: string; tone?: "plain" | "warn" }) {
  return (
    <div className="min-w-0">
      <div className={`text-2xl font-semibold tabular-nums leading-tight ${tone === "warn" ? "text-[color:var(--color-warning)]" : "text-white"}`}>{value}</div>
      {/* Wraps rather than truncates: "আবহাওয়া সতর্কতা" is cut to "সত…" at 390px. */}
      <div className="mt-0.5 text-xs leading-snug text-white/75">{label}</div>
    </div>
  );
}

/** Card with a quiet title row, a body, and an optional footer link. */
function HomeCard({ icon, title, meta, footer, children }: { icon: ReactNode; title: string; meta?: ReactNode; footer?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col rounded-card border border-surface-border bg-surface-card">
      <div className="flex items-start gap-3 px-4 pt-4">
        <span aria-hidden className="flex h-9 w-9 shrink-0 items-center justify-center rounded-iconBox bg-stone-100 text-stone-700">{icon}</span>
        <div className="min-w-0 flex-1">
          <h2 className="card-title text-stone-900">{title}</h2>
          {meta && <div className="truncate text-xs text-stone-500">{meta}</div>}
        </div>
      </div>
      <div className="flex-1 px-4 pb-4 pt-3">{children}</div>
      {footer}
    </div>
  );
}

function CardFooterLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className={`flex min-h-[44px] items-center justify-between gap-1 rounded-b-card border-t border-surface-border px-4 text-sm font-semibold text-link transition-colors hover:bg-stone-50 ${LINK_FOCUS}`}>
      {children} <ArrowRight aria-hidden className="h-4 w-4" />
    </Link>
  );
}

export default function Home() {
  const { session } = useSession();
  const lang: Lang = session?.lang ?? "bn";

  // Three independent reads: a failed weather read cannot blank the farm data,
  // and a failed farm read leaves weather and the unread count on screen.
  // `farms` shares MyFarm's key, so adding a farm there refreshes this list.
  const farmsRes = useResource<FarmListItem[]>(RESOURCE_KEYS.farms, () => api<FarmListItem[]>("GET", "/farms"));
  const notifRes = useResource<NotificationsData>(RESOURCE_KEYS.notifications, () => api<NotificationsData>("GET", "/notifications"));
  // Weather is localised to the profile district, so a district change refetches.
  const weatherRes = useResource<WeatherData>(
    RESOURCE_KEYS.weather,
    () => {
      const coords = getWeatherCoords(session?.district);
      return api<WeatherData>("GET", `/weather?lat=${coords.lat}&lng=${coords.lng}`);
    },
    [session?.district]
  );

  const farms = farmsRes.data ?? [];
  const weather = weatherRes.data;
  const unread = notifRes.data?.unread ?? 0;
  // "No farms" and "the farm read failed" are different states; so are "no
  // unread notifications" and "the count is unknown". Each is said separately.
  const farmsUnavailable = Boolean(farmsRes.error);
  const unreadKnown = !notifRes.error && notifRes.data !== null;
  // Up to three suggestions derived from real crop cycles. No checkboxes:
  // there is no task-completion API, so a tick would be local fiction.
  const todayTasks = deriveTodayTasks(farms, lang);

  const cropCycles = farms.flatMap((f) => f.plots.flatMap((p) => p.cropCycles));
  const primaryCrop = cropCycles[0];
  const riskCount = actionableRisks(weather).length;
  const hasRisk = riskCount > 0;
  const today = formatLongDate(new Date(), lang);

  const summaryHeading = farmsUnavailable
    ? t("farmDataUnavailable", lang)
    : farms.length === 0
      ? t("aiFarmEmptyTitle", lang)
      : hasRisk
        ? t("aiFarmAttention", lang)
        : // An unread forecast is not a clean one: "no alerts" needs a weather
          // answer, so loading and failure each say what is actually known.
          !weather
          ? weatherRes.loading
            ? t("aiFarmCheckingWeather", lang)
            : t("aiFarmNoWeather", lang)
          : t("aiFarmHealthy", lang);

  return (
    <div className="min-w-0 space-y-5">
      <section className="px-0.5">
        <h1 className="h1 text-stone-900 sm:text-2xl sm:leading-[38px]">
          {t("greeting", lang, { name: session?.fullName ?? "" })}
        </h1>
        <p className="mt-1 text-sm text-stone-500">{today}</p>
      </section>

      {/* Only the farm read owns a page-level error; weather and notifications
          degrade inside their own cards. */}
      {farmsRes.error && (
        <div className="space-y-2">
          <ErrorBanner message={t("errorGeneric", lang)} />
          <Button variant="outline" onClick={() => void farmsRes.reload()}>{t("retry", lang)}</Button>
        </div>
      )}

      {/* Farm summary. Every figure is a count the app holds — farms, active
          crops, actionable weather alerts — so the panel states facts instead of
          scoring a farm it has never seen. The field photo is decoration; its
          scrim comes from the token layer and keeps white text at AA. */}
      <section className="relative overflow-hidden rounded-card bg-hero" aria-labelledby="farm-summary-heading">
        <img src="/images/hero-farm.jpg" alt="" aria-hidden decoding="async" className="absolute inset-0 h-full w-full object-cover" />
        <div aria-hidden className="absolute inset-0 bg-[image:var(--gradient-hero-scrim-narrow)] md:bg-[image:var(--gradient-hero-scrim-wide)]" />
        <div className="relative flex flex-col gap-5 p-5 sm:p-6 md:flex-row md:items-end md:justify-between">
          <div className="min-w-0 max-w-xl">
            <p className="text-xs font-medium text-white/75">{t("farmReadiness", lang)}</p>
            <h2 id="farm-summary-heading" className="mt-1 text-xl font-semibold leading-snug text-white sm:text-2xl">
              {summaryHeading}
            </h2>
            {!farmsUnavailable && farms.length > 0 && !hasRisk && (weather || !weatherRes.loading) && (
              <p className="mt-1.5 text-sm text-white/85">{weather ? t("aiFarmHealthySub", lang) : t("farmReadinessBasisNoWeather", lang)}</p>
            )}
            {!farmsUnavailable && farms.length === 0 && (
              <p className="mt-1.5 text-sm text-white/85">{t("aiFarmEmptyMeter", lang)}</p>
            )}
            <Link
              to="/farm"
              className="mt-4 inline-flex min-h-[44px] items-center gap-1.5 rounded-button bg-white px-4 text-sm font-semibold text-brand-900 transition-colors hover:bg-brand-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-transparent"
            >
              {farms.length === 0 && !farmsUnavailable ? t("addFarm", lang) : t("viewDetails", lang)}
              <ArrowRight aria-hidden className="h-4 w-4" />
            </Link>
          </div>
          {farmsUnavailable ? (
            <div className="flex items-center gap-2 text-sm text-white/85">
              <TriangleAlert className="h-5 w-5 shrink-0" aria-hidden />
              {t("farmDataUnavailable", lang)}
            </div>
          ) : farms.length > 0 ? (
            <div className="grid grid-cols-3 gap-5 rounded-xl border border-white/15 bg-black/15 px-4 py-3 md:min-w-[320px]">
              <SummaryFigure value={formatNumber(farms.length, lang)} label={t("farms", lang)} />
              <SummaryFigure value={formatNumber(cropCycles.length, lang)} label={t("myFarmActiveCropsStat", lang)} />
              <SummaryFigure
                value={weather ? formatNumber(riskCount, lang) : "—"}
                label={t("weatherAlertsStat", lang)}
                tone={hasRisk ? "warn" : "plain"}
              />
            </div>
          ) : null}
        </div>
      </section>

      <section className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {/* Today's tasks */}
        <HomeCard icon={<CalendarCheck className="h-[18px] w-[18px]" />} title={t("todayTasks", lang)} footer={<CardFooterLink to="/farm">{t("viewAllTasks", lang)}</CardFooterLink>}>
          {farmsRes.loading ? (
            <div className="space-y-2"><Skeleton className="h-11 w-full" /><Skeleton className="h-11 w-full" /></div>
          ) : todayTasks.length > 0 ? (
            <ul className="space-y-3">
              {todayTasks.map((task) => (
                <li key={task.id} className="flex items-start gap-3">
                  <span className={`mt-0.5 shrink-0 rounded-md border px-1.5 py-0.5 text-2xs font-semibold ${careToneClass(task.care.tone)}`}>{task.care.label}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-stone-800">{task.care.task}</span>
                    <span className="mt-0.5 block truncate text-xs text-stone-500">
                      {task.farmName} · {task.plotName} — {cropLabel(task.cropName, lang)} · {stageLabel(task.stage, lang)}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="flex items-center gap-2 py-2 text-sm text-stone-600">
              <Sprout className="h-4 w-4 shrink-0 text-brand-600" aria-hidden />
              {t("noActiveCrops", lang)}
            </p>
          )}
        </HomeCard>

        {/* Weather */}
        <HomeCard
          icon={<CloudSun className="h-[18px] w-[18px]" />}
          title={t("weather", lang)}
          meta={
            // Resolved from the profile district; otherwise say so plainly
            // rather than presenting a national default as local advice.
            isDistrictResolved(session?.district) ? (
              session?.district
            ) : (
              <Link to="/settings" className="font-semibold text-link hover:underline">
                {t("districtWeatherHintShort", lang)}
              </Link>
            )
          }
        >
          {weatherRes.loading ? (
            <div className="space-y-2"><Skeleton className="h-10 w-28" /><Skeleton className="h-4 w-32" /></div>
          ) : weather ? (
            <>
              <div className="flex items-baseline gap-3">
                <span className="text-display font-semibold tabular-nums tracking-[var(--tracking-display)] text-stone-900">{formatNumber(weather.current.tempC, lang)}°</span>
                <span className="text-sm text-stone-600">{weatherConditionLabel(weather.current.condition, lang)}</span>
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-2">
                <div className="min-w-0 rounded-xl bg-stone-100 px-3 py-2">
                  <dt className="flex items-center gap-1.5 truncate text-xs text-stone-500">
                    <Droplets aria-hidden className="h-3.5 w-3.5 shrink-0 text-sky-600" />
                    {t("humidityLabel", lang)}
                  </dt>
                  <dd className="mt-0.5 text-sm font-semibold tabular-nums text-stone-800">{formatNumber(weather.current.humidityPct, lang)}%</dd>
                </div>
                <div className="min-w-0 rounded-xl bg-stone-100 px-3 py-2">
                  <dt className="flex items-center gap-1.5 truncate text-xs text-stone-500">
                    <Wind aria-hidden className="h-3.5 w-3.5 shrink-0 text-sky-600" />
                    {t("windLabel", lang)}
                  </dt>
                  <dd className="mt-0.5 text-sm font-semibold tabular-nums text-stone-800">{formatNumber(weather.current.windKmh, lang)} {t("kmPerHour", lang)}</dd>
                </div>
              </dl>
              {/* Provenance: the ORIGINAL fetch time and source, and "cached
                  copy" when the provider payload was reused. */}
              <p className="mt-3 text-xs text-stone-500">{weatherProvenanceLine(weather, lang)}</p>
            </>
          ) : (
            <div className="space-y-3">
              <p className="flex items-start gap-1.5 text-sm text-warning-text">
                <TriangleAlert aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
                {t("weatherUnavailable", lang)}
              </p>
              <Button variant="outline" size="sm" onClick={() => void weatherRes.reload()}>
                {t("retry", lang)}
              </Button>
            </div>
          )}
        </HomeCard>

        {/* Active crops */}
        <HomeCard icon={<Leaf className="h-[18px] w-[18px]" />} title={t("activeCropsTitle", lang)} footer={<CardFooterLink to="/farm">{t("viewDetails", lang)}</CardFooterLink>}>
          {primaryCrop ? (
            <div className="flex items-center gap-4">
              <RiceEarMedallion size={64} />
              <div className="min-w-0">
                <p className="text-lg font-semibold text-stone-900">{cropLabel(primaryCrop.cropName, lang)}</p>
                <span className="mt-1 inline-flex items-center gap-1 rounded-md bg-brand-50 px-2 py-0.5 text-xs font-semibold text-accent">
                  <Sprout aria-hidden className="h-3 w-3" />
                  {stageLabel(primaryCrop.stage, lang)}
                </span>
                {cropCycles.length > 1 && (
                  <p className="mt-1.5 text-xs text-stone-500">+{formatNumber(cropCycles.length - 1, lang)}</p>
                )}
              </div>
            </div>
          ) : (
            <p className="flex items-center gap-2 py-2 text-sm text-stone-600">
              <Sprout className="h-4 w-4 shrink-0 text-brand-600" aria-hidden />
              {t("noActiveCrops", lang)}
            </p>
          )}
        </HomeCard>
      </section>

      {/* Advisor entry — the advisory teal marks generated advice. */}
      <section className="rounded-card border border-surface-border bg-surface-card p-4 sm:p-5" aria-labelledby="ask-ai-heading">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span aria-hidden className="flex h-9 w-9 items-center justify-center rounded-iconBox bg-enterprise-ai-light text-enterprise-ai"><Bot className="h-[18px] w-[18px]" /></span>
            <h2 id="ask-ai-heading" className="card-title text-stone-900">{t("aiAskTitle", lang)}</h2>
          </div>
          <Link
            to="/advisor"
            className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-button bg-enterprise-ai-strong px-4 text-sm font-semibold text-white transition-[filter] hover:brightness-110 motion-reduce:hover:brightness-100 ${LINK_FOCUS}`}
          >
            {t("askNow", lang)} <ArrowRight aria-hidden className="h-4 w-4" />
          </Link>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2 lg:grid-cols-4">
          {AI_ACTIONS.map(({ key, icon: Icon, prefill }) => (
            <Link
              key={key}
              to="/advisor"
              state={prefill ? { prompt: t(key, lang) } : undefined}
              className={`flex min-h-[48px] items-center gap-2.5 rounded-xl border border-surface-border px-3 py-2 text-sm font-medium text-stone-800 transition-colors hover:border-indigo-200 hover:bg-enterprise-ai-light ${LINK_FOCUS}`}
            >
              <Icon aria-hidden className="h-4 w-4 shrink-0 text-enterprise-ai" /> {t(key, lang)}
            </Link>
          ))}
        </div>
      </section>

      <QuickServices lang={lang} unread={unread} unreadKnown={unreadKnown} />
    </div>
  );
}
