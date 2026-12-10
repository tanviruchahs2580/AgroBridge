import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../../lib/api";
import type { FarmListItem } from "../../lib/api-types";
import { invalidate, useResource } from "../../lib/useResource";
import { RESOURCE_KEYS } from "../../lib/resourceKeys";
import { useSession } from "../../lib/session";
import { t } from "../../lib/i18n";
import { mapError } from "../../lib/errors-ui";
import { track } from "../../lib/analytics";
import { roleLabel } from "../../lib/labels";
import { formatNumber } from "../../lib/format";
import { toAsciiDigits } from "../../lib/digits";
import { BlockError, Button, Card, ErrorBanner, Field, Input, PageHeader, Skeleton, useToast } from "../../components/ui";

type Step = "district" | "farm";

/** The key Settings reads the profile under; refreshed after the district is saved here. */
const ME_KEY = "auth-me";

/**
 * First-run setup: the profile district (weather is localised by it), then the
 * first farm. Safe to repeat: a user who already has a farm only gets the
 * district step, so finishing never creates a second farm.
 */
export default function Onboarding() {
  const nav = useNavigate();
  const toast = useToast();
  const { session, refresh } = useSession();
  const lang = session?.lang ?? "bn";

  const disabled = import.meta.env.VITE_FEATURE_ONBOARDING === "false";
  useEffect(() => {
    if (disabled) nav("/");
  }, [disabled, nav]);

  // Same key as Home and My Farm, so a farm created here refreshes them too.
  const farmsRes = useResource<FarmListItem[]>(RESOURCE_KEYS.farms, () => api<FarmListItem[]>("GET", "/farms"));
  const hasFarm = (farmsRes.data?.length ?? 0) > 0;
  const steps: Step[] = hasFarm ? ["district"] : ["district", "farm"];

  const [stepIdx, setStepIdx] = useState(0);
  const step = steps[Math.min(stepIdx, steps.length - 1)];
  const isLast = stepIdx >= steps.length - 1;

  const [district, setDistrict] = useState(session?.district ?? "");
  const [farmName, setFarmName] = useState("");
  const [area, setArea] = useState("");
  const [areaErr, setAreaErr] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const farmCreated = useRef(false);

  // Each step's heading takes focus when the step changes, so a screen reader
  // hears where it is and Tab continues from the new step's fields.
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    headingRef.current?.focus();
  }, [stepIdx]);

  function areaError(value: string): string | undefined {
    if (!value.trim()) return undefined;
    const n = Number(value);
    if (!Number.isFinite(n)) return t("errAreaInvalid", lang);
    if (n <= 0) return t("errAreaPositive", lang);
    return undefined;
  }

  async function finish() {
    const aErr = step === "farm" ? areaError(area) : undefined;
    setAreaErr(aErr);
    if (aErr) return;

    setBusy(true);
    setError("");
    try {
      const d = district.trim();
      // The ref, not only `hasFarm`: after a later failure the farm list may not
      // have refetched yet, and a retry must not post the same farm twice.
      if (!hasFarm && !farmCreated.current && farmName.trim()) {
        await api("POST", "/farms", {
          name: farmName.trim(),
          district: d || undefined,
          totalAreaBigha: area.trim() ? Number(area) : undefined,
        });
        farmCreated.current = true;
        track("farm_created");
        invalidate(RESOURCE_KEYS.farms);
        toast.success(t("farmCreatedToast", lang));
      }
      // Weather reads the profile district (session.district), so it is saved on
      // the profile through the same call Settings uses.
      if (d && d !== (session?.district ?? "")) {
        await api("PATCH", "/auth/me", { district: d });
        invalidate(ME_KEY);
        await refresh();
      }
      nav("/");
    } catch (e) {
      setError(mapError(e, lang));
    } finally {
      setBusy(false);
    }
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (isLast) void finish();
    else setStepIdx((i) => i + 1);
  }

  const total = steps.length;

  return (
    <div className="mx-auto max-w-xl">
      <PageHeader title={t("onboarding", lang)} />
      {session && (
        <p className="-mt-3 mb-5 text-sm text-stone-600">
          {session.fullName} · {roleLabel(session.role, lang)}
        </p>
      )}

      {farmsRes.loading ? (
        <Card className="space-y-4" aria-busy="true">
          <Skeleton className="h-5 w-1/3" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-11 w-full" />
        </Card>
      ) : farmsRes.error && !farmsRes.data ? (
        // Without the farm list the screen cannot tell whether a farm exists, so
        // it offers no farm creation until the list loads.
        <Card className="space-y-4">
          <BlockError error={farmsRes.error} retryLabel={t("retry", lang)} onRetry={() => void farmsRes.reload()} />
          <Button type="button" variant="ghost" onClick={() => nav("/")}>
            {t("skipForNow", lang)}
          </Button>
        </Card>
      ) : (
        <form onSubmit={onSubmit} noValidate>
          <Card className="space-y-5">
            {total > 1 && (
              <div>
                <p className="text-sm text-stone-500 tabular-nums">
                  {t("obStepOf", lang, { step: formatNumber(stepIdx + 1, lang), total: formatNumber(total, lang) })}
                </p>
                <div aria-hidden className="mt-2 grid grid-cols-2 gap-1.5">
                  {steps.map((s, i) => (
                    <span key={s} className={`h-1.5 rounded-full ${i <= stepIdx ? "bg-action" : "bg-stone-200"}`} />
                  ))}
                </div>
              </div>
            )}

            {step === "district" ? (
              <>
                <h2 ref={headingRef} tabIndex={-1} className="card-title text-stone-900 outline-none">
                  {t("obDistrictTitle", lang)}
                </h2>
                <Field label={t("districtPh", lang)} htmlFor="ob-district" hint={t("districtWeatherHintShort", lang)}>
                  <Input
                    id="ob-district"
                    autoComplete="address-level1"
                    placeholder={t("districtExample", lang)}
                    value={district}
                    onChange={(e) => setDistrict(e.target.value)}
                  />
                </Field>
                {hasFarm && (
                  <p className="rounded-input border border-surface-border bg-surface-subdued px-3 py-2.5 text-sm text-stone-700">
                    {t("obHasFarmNote", lang)}{" "}
                    <Link to="/farm" className="font-semibold text-link hover:underline">
                      {t("myFarm", lang)}
                    </Link>
                  </p>
                )}
              </>
            ) : (
              <>
                <h2 ref={headingRef} tabIndex={-1} className="card-title text-stone-900 outline-none">
                  {t("obFarmTitle", lang)}
                </h2>
                <Field label={t("farmNamePh", lang)} htmlFor="ob-farm" hint={t("obFarmOptionalHint", lang)}>
                  <Input id="ob-farm" placeholder={t("farmNamePh", lang)} value={farmName} onChange={(e) => setFarmName(e.target.value)} />
                </Field>
                <Field label={t("obAreaTitle", lang)} htmlFor="ob-area" error={areaErr}>
                  <Input
                    id="ob-area"
                    inputMode="decimal"
                    placeholder={t("areaExample", lang)}
                    value={area}
                    // Bangla keyboards type ০-৯; Number() needs ASCII digits.
                    onChange={(e) => { setArea(toAsciiDigits(e.target.value)); setAreaErr(undefined); }}
                    aria-invalid={Boolean(areaErr)}
                    aria-describedby={areaErr ? "ob-area-err" : undefined}
                  />
                </Field>
              </>
            )}

            {error && <ErrorBanner message={error} />}

            <div className="flex flex-col-reverse gap-2 border-t border-surface-border pt-4 sm:flex-row sm:items-center sm:justify-between">
              <Button type="button" variant="ghost" onClick={() => nav("/")} disabled={busy}>
                {t("skipForNow", lang)}
              </Button>
              <div className="flex gap-2">
                {stepIdx > 0 && (
                  <Button type="button" variant="outline" className="flex-1 sm:flex-none" onClick={() => setStepIdx((i) => i - 1)} disabled={busy}>
                    {t("back", lang)}
                  </Button>
                )}
                <Button type="submit" className="flex-1 sm:flex-none" loading={busy}>
                  {isLast ? t("getStarted", lang) : t("next", lang)}
                </Button>
              </div>
            </div>
          </Card>
        </form>
      )}
    </div>
  );
}
