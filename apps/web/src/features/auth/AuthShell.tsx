import { useEffect, useState, type ReactNode } from "react";
import { CloudSun, Sprout, Store } from "lucide-react";
import { t } from "../../lib/i18n";
import type { Lang } from "../../lib/i18n";
import { LangToggle } from "../../lib/publicLanguage";

/**
 * Which hero crop this viewport needs. A `display:none` image is still fetched,
 * so only the crop the viewport shows is rendered (one photo per page load on
 * the Slow-4G budget), with a live listener so a resize still swaps it.
 */
function useIsDesktop(): boolean {
  // jsdom has `window` but no matchMedia: fall back to the desktop layout there.
  const supported = typeof window !== "undefined" && typeof window.matchMedia === "function";
  const [desktop, setDesktop] = useState(() =>
    supported ? window.matchMedia("(min-width: 768px)").matches : true
  );
  useEffect(() => {
    if (!supported) return;
    const mq = window.matchMedia("(min-width: 768px)");
    const onChange = () => setDesktop(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [supported]);
  return desktop;
}

/** A text link or text button with a full 44 px touch target. */
export const TEXT_LINK =
  "inline-flex min-h-[44px] items-center gap-0.5 rounded px-1 font-semibold text-link hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-color)]";

/** The hero photo is the page's LCP element: first in the queue, decoded off the main thread. */
const LCP_IMG = { fetchpriority: "high", decoding: "async" } as const;

const NUMBER_LOCALE: Record<Lang, string> = { bn: "bn-BD", en: "en-GB" };

/** A year in the page's digits, without the thousands separator formatNumber adds. */
function yearLabel(lang: Lang): string {
  return new Intl.NumberFormat(NUMBER_LOCALE[lang], { useGrouping: false }).format(new Date().getFullYear());
}

/**
 * Three plain statements of what the app does. Each label is a literal t() call
 * so the i18n dead-key scan can see all three keys.
 */
function AuthFeatures({ lang, onPhoto }: { lang: Lang; onPhoto: boolean }) {
  const items = [
    { icon: Sprout, label: t("authFeatureDiseasePhoto", lang) },
    { icon: Store, label: t("authFeatureDirectMarket", lang) },
    { icon: CloudSun, label: t("authFeatureServices", lang) },
  ];
  return (
    <section aria-labelledby="auth-features-heading">
      <h2 id="auth-features-heading" className={`text-base font-semibold ${onPhoto ? "text-white" : "text-stone-900"}`}>
        {t("authFeaturesHeading", lang)}
      </h2>
      <ul className="mt-3 space-y-3">
        {items.map(({ icon: Icon, label }) => (
          <li key={label} className="flex items-start gap-3">
            <span
              aria-hidden
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-iconBox ${
                onPhoto ? "bg-white/15 text-white" : "border border-surface-border bg-surface-card text-brand-600"
              }`}
            >
              <Icon className="h-4 w-4" strokeWidth={2} />
            </span>
            <span className={`min-w-0 pt-1 text-sm leading-snug ${onPhoto ? "text-white/90" : "text-stone-700"}`}>{label}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * Shared frame for Login, Register and Reset.
 *  - Mobile: a short photo header (brand over the field photo), then the form
 *    on a plain surface sheet. Login also lists the three statements below.
 *  - Desktop: the form card on the left, a photo panel with the same three
 *    statements on the right. The form comes first in the DOM so screen
 *    readers and the Tab order reach it before the brand panel.
 * The hero is a child of the page root, not of <main>: as a flex item of the
 * padded main, a negative-margin bleed overflowed a 390 px viewport sideways.
 */
export function AuthShell({
  title,
  subline,
  features = false,
  lang,
  onToggleLang,
  children,
  footer,
}: {
  title: string;
  /** Optional second line under the title. */
  subline?: string;
  /** Show the three statements under the form on mobile (desktop always shows them in the panel). */
  features?: boolean;
  lang: Lang;
  onToggleLang: (l: Lang) => void;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const isDesktop = useIsDesktop();
  return (
    <div className="agro-shell relative flex min-h-[100dvh] flex-col md:grid md:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      {!isDesktop && (
        <div className="relative h-[32dvh] min-h-[200px] max-h-[300px] shrink-0 overflow-hidden bg-hero text-white md:hidden">
          <img
            src="/brand/login-bg-mobile-full.webp"
            alt=""
            aria-hidden
            {...LCP_IMG}
            className="absolute inset-0 h-full w-full object-cover object-[center_30%]"
          />
          <div aria-hidden className="absolute inset-0 bg-[image:var(--gradient-auth-scrim-mobile)]" />
          <div className="relative flex h-full items-end gap-3 px-5 pb-9">
            <img src="/brand/logo-emblem.webp" alt="" aria-hidden className="h-11 w-11 shrink-0 rounded-iconBox object-cover ring-1 ring-white/25" />
            <div className="min-w-0">
              <p className="text-lg font-semibold leading-tight">{t("appName", lang)}</p>
              <p className="mt-0.5 text-xs text-white/85">{t("authBrandLine", lang)}</p>
            </div>
          </div>
        </div>
      )}

      {/* Over the photo; anchored to the page so it never lands inside the form sheet. */}
      <div className="absolute right-4 top-4 z-10 md:hidden">
        <LangToggle lang={lang} onChange={onToggleLang} />
      </div>

      <main
        id="main"
        tabIndex={-1}
        className="relative -mt-5 flex flex-1 flex-col rounded-t-card bg-surface-card px-4 pb-10 pt-6 outline-none sm:px-6 md:mt-0 md:rounded-none md:bg-surface-bg md:px-8 md:pb-8 md:pt-6"
      >
        <div className="mb-8 hidden items-center justify-between gap-3 md:flex">
          <div className="flex min-w-0 items-center gap-2.5">
            <img src="/brand/logo-mark.webp" alt="" aria-hidden className="h-9 w-9 shrink-0 rounded-iconBox object-cover" />
            <span className="truncate text-base font-semibold text-stone-900">{t("appName", lang)}</span>
          </div>
          <LangToggle lang={lang} onChange={onToggleLang} />
        </div>

        <div className="mx-auto w-full max-w-md md:my-auto">
          <section className="md:rounded-card md:border md:border-surface-border md:bg-surface-card md:p-8 md:shadow-card">
            <header className="mb-6">
              <h1 className="h1 text-stone-900">{title}</h1>
              {subline && <p className="mt-1.5 text-sm text-stone-600">{subline}</p>}
            </header>
            {children}
          </section>

          {footer && <div className="mt-5">{footer}</div>}

          {features && !isDesktop && (
            <div className="mt-8 border-t border-surface-border pt-6">
              <AuthFeatures lang={lang} onPhoto={false} />
            </div>
          )}
        </div>
      </main>

      <aside className="relative hidden overflow-hidden bg-hero text-white md:sticky md:top-0 md:flex md:h-[100dvh] md:flex-col md:justify-end">
        {isDesktop && (
          <img
            src="/brand/login-bg-desktop.webp"
            srcSet="/brand/login-bg-mobile.webp 640w, /brand/login-bg-desktop.webp 1600w"
            sizes="50vw"
            alt=""
            aria-hidden
            {...LCP_IMG}
            className="absolute inset-0 h-full w-full object-cover object-[center_64%]"
          />
        )}
        {/* Token scrim keeps the white copy at AA over the brightest part of the photo. */}
        <div aria-hidden className="absolute inset-0 bg-[image:var(--gradient-auth-scrim-panel)]" />
        {isDesktop && (
          <div className="relative max-w-md p-10 lg:p-12">
            <AuthFeatures lang={lang} onPhoto />
            <p className="mt-8 text-xs text-white/75">
              © {yearLabel(lang)} {t("appName", lang)}
            </p>
          </div>
        )}
      </aside>
    </div>
  );
}
