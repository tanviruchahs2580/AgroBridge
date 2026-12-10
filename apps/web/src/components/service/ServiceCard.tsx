import { useState } from "react";
import { Star, Users } from "lucide-react";
import type { ServiceWithProviders } from "../../lib/api-types";
import { formatBDT, formatNumber } from "../../lib/format";
import { serviceCategoryLabel, priceUnitLabel } from "../../lib/labels";
import { t } from "../../lib/i18n";
import type { Lang } from "../../lib/i18n";
import { Button } from "../ui";
import { AgriIconBox } from "../icons/AgriIcons";
import { serviceHeroImage } from "./heroImages";

/** Cards in the first row load their photo eagerly; the rest wait for scroll. */
const EAGER_PHOTOS = 3;

interface Props {
  title: string;
  category: string;
  pricePaisa: number;
  priceUnit: string;
  description?: ServiceWithProviders["description"];
  providers: ServiceWithProviders["providers"];
  lang: Lang;
  onBook: () => void;
  /** Grid position: decides eager or lazy loading of the category photo. */
  index?: number;
}

export function ServiceCard({
  title,
  category,
  pricePaisa,
  priceUnit,
  description,
  providers,
  lang,
  onBook,
  index = 0,
}: Props) {
  const hero = serviceHeroImage(category);
  const providerCount = providers.length;
  // A photo that 404s or is blocked is removed; the category mark beneath it
  // then fills the slot instead of an empty hole.
  const [heroFailed, setHeroFailed] = useState(false);
  // The "illustrative" tag belongs to the photo, so it waits for the photo.
  const [heroLoaded, setHeroLoaded] = useState(false);

  // Rating aggregated across providers; absent when nobody has rated yet.
  const totals = providers.reduce(
    (acc, p) => ({ sum: acc.sum + (p.ratingSum ?? 0), count: acc.count + (p.ratingCount ?? 0) }),
    { sum: 0, count: 0 },
  );
  const avg = totals.count > 0 ? totals.sum / totals.count : null;
  // Only what the provider wrote; no filler copy in their name.
  const desc = description?.trim() ?? "";
  const catLabel = serviceCategoryLabel(category, lang);

  return (
    <article className="flex h-full flex-col overflow-hidden rounded-card border border-surface-border bg-surface-card">
      {/* The photo is a stock picture of the category, not the provider's own
          machine: alt="" plus a visible "illustrative" tag, never a caption
          naming the service. */}
      <div className="relative h-44 w-full overflow-hidden bg-surface-subdued">
        <div aria-hidden className="absolute inset-0 flex items-center justify-center">
          <AgriIconBox category={category} size={48} />
        </div>
        {!heroFailed && (
          <>
            <img
              src={hero}
              alt=""
              className="relative h-full w-full object-cover"
              loading={index < EAGER_PHOTOS ? "eager" : "lazy"}
              decoding="async"
              onLoad={() => setHeroLoaded(true)}
              onError={() => setHeroFailed(true)}
            />
            {heroLoaded && (
              <span className="absolute bottom-2 left-2 rounded-md bg-black/60 px-1.5 py-0.5 text-2xs font-medium text-white">
                {t("svcPhotoIllustrative", lang)}
              </span>
            )}
          </>
        )}
      </div>

      <div className="flex flex-1 flex-col p-4 sm:p-5">
        <p className="text-xs font-medium text-stone-500">{catLabel}</p>
        <h3 className="card-title mt-1 line-clamp-2 text-stone-900">{title}</h3>
        {desc && <p className="mt-1.5 line-clamp-2 text-sm text-stone-700">{desc}</p>}

        <div className="mt-auto pt-4">
          <p className="flex flex-wrap items-baseline gap-x-1">
            <span className="text-lg font-semibold tabular-nums text-stone-900">{formatBDT(pricePaisa, lang)}</span>
            <span className="text-xs text-stone-500">{priceUnitLabel(priceUnit, lang)}</span>
          </p>
          {(avg !== null || providerCount > 0) && (
            <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-stone-500">
              {avg !== null && (
                <span className="inline-flex items-center gap-1">
                  <Star className="h-3.5 w-3.5 fill-current text-enterprise-warning" aria-hidden />
                  <span className="sr-only">{t("svcRatingSr", lang)}</span>
                  <span className="font-medium tabular-nums text-stone-700">{formatNumber(avg, lang)}</span>
                  <span>({t(totals.count === 1 ? "svcRatingOne" : "svcRatingMany", lang, { n: formatNumber(totals.count, lang) })})</span>
                </span>
              )}
              {providerCount > 0 && (
                <span className="inline-flex items-center gap-1">
                  <Users className="h-3.5 w-3.5" aria-hidden />
                  {formatNumber(providerCount, lang)} {providerCount === 1 ? t("svcProviderOne", lang) : t("svcProviderMany", lang)}
                </span>
              )}
            </p>
          )}
          {/* One action: booking is the detail view. */}
          <Button className="mt-4 w-full" onClick={onBook}>
            {t("bookNow", lang)}
          </Button>
        </div>
      </div>
    </article>
  );
}

/** Same geometry as ServiceCard (h-44 photo, same padding and rows) so loading does not shift the grid. */
export function ServiceCardSkeleton() {
  return (
    <div aria-hidden className="flex h-full flex-col overflow-hidden rounded-card border border-surface-border bg-surface-card">
      <div className="skeleton-shimmer h-44 w-full" />
      <div className="flex flex-1 flex-col p-4 sm:p-5">
        <div className="skeleton-shimmer h-3.5 w-20 rounded-full" />
        <div className="skeleton-shimmer mt-1.5 h-5 w-3/4 rounded-lg" />
        <div className="skeleton-shimmer mt-2 h-4 w-full rounded-lg" />
        <div className="mt-auto pt-4">
          <div className="skeleton-shimmer h-6 w-24 rounded-lg" />
          <div className="skeleton-shimmer mt-1.5 h-4 w-36 rounded-lg" />
          <div className="skeleton-shimmer mt-4 h-11 w-full rounded-button" />
        </div>
      </div>
    </div>
  );
}
