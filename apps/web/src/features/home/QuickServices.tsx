import { Link } from "react-router-dom";
import { Bell, Bot, ChevronRight, Tractor, Wheat } from "lucide-react";
import { formatNumber } from "../../lib/format";
import { t, type DictKey, type Lang } from "../../lib/i18n";

/**
 * Quick services (দ্রুত সেবা) — four shortcuts on Home. Each tile's icon well
 * uses the semantic hue of its destination (advisory teal, info blue, harvest
 * earth, brand green) at tint strength, on the same card surface as the rest
 * of the page: the section is part of the page, not a second theme inside it.
 * Destinations are the existing routes; nothing here invents a screen.
 */
type Card = { to: string; labelKey: DictKey; icon: typeof Bot; well: string };

const CARDS: Card[] = [
  { to: "/advisor", labelKey: "aiAgent", icon: Bot, well: "bg-enterprise-ai-light text-enterprise-ai" },
  { to: "/services", labelKey: "services", icon: Tractor, well: "bg-sky-50 text-sky-600" },
  { to: "/sell", labelKey: "sellCrop", icon: Wheat, well: "bg-enterprise-earth-50 text-enterprise-earth" },
  { to: "/notifications", labelKey: "notifications", icon: Bell, well: "bg-brand-50 text-brand-600" },
];

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-color)] focus-visible:ring-offset-2";

export function QuickServices({ lang, unread, unreadKnown }: { lang: Lang; unread: number; unreadKnown: boolean }) {
  return (
    <section aria-labelledby="quick-services-heading">
      <div className="mb-3 flex items-center justify-between gap-3 px-0.5">
        <h2 id="quick-services-heading" className="card-title text-stone-900">
          {t("quickActions", lang)}
        </h2>
        {/* /services is the only services listing; "view all" reuses it. */}
        <Link to="/services" className={`inline-flex min-h-[44px] items-center gap-0.5 rounded-lg px-2 text-sm font-semibold text-link hover:underline ${FOCUS}`}>
          {t("viewAll", lang)}
          <ChevronRight className="h-4 w-4" aria-hidden />
        </Link>
      </div>
      {/* 2×2 from phone width; a single column below 360px rather than
          clipping a Bengali label or shrinking the touch target. */}
      <div className="grid grid-cols-2 gap-3 max-[359px]:grid-cols-1 lg:grid-cols-4">
        {CARDS.map(({ to, labelKey, icon: Icon, well }) => (
          <Link
            key={to}
            to={to}
            data-quick-card
            className={`group flex min-h-[72px] items-center gap-3 rounded-card border border-surface-border bg-surface-card p-3.5 transition-[border-color,box-shadow] duration-[var(--motion-short)] hover:border-surface-border-strong hover:shadow-cardHover motion-reduce:transition-none ${FOCUS}`}
          >
            {/* Not aria-hidden: the unread badge inside carries state to
                assistive technology; only the icon well itself is decorative. */}
            <span className="relative flex h-11 w-11 shrink-0 items-center justify-center">
              <span className={`flex h-11 w-11 items-center justify-center rounded-iconBox ${well}`} aria-hidden>
                <Icon className="h-5 w-5" />
              </span>
              {to === "/notifications" && unreadKnown && unread > 0 && (
                <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-enterprise-critical-strong px-1 text-xs font-bold text-white ring-2 ring-surface-card">
                  <span aria-hidden>{unread > 9 ? `${formatNumber(9, lang)}+` : formatNumber(unread, lang)}</span>
                  <span className="sr-only">
                    {t("notifUnread", lang)} {formatNumber(unread, lang)}
                  </span>
                </span>
              )}
              {/* A failed read shows "unknown", never a silently clean inbox. */}
              {to === "/notifications" && !unreadKnown && (
                <span className="absolute -right-1.5 -top-1.5 flex h-5 items-center justify-center rounded-full bg-warning-bg px-1.5 text-xs font-bold text-warning-text ring-2 ring-surface-card">
                  <span aria-hidden>!</span>
                  <span className="sr-only">{t("unreadCountUnavailable", lang)}</span>
                </span>
              )}
            </span>
            <span className="min-w-0 flex-1 text-start text-sm font-semibold leading-snug text-stone-800">{t(labelKey, lang)}</span>
            <ChevronRight className="h-4 w-4 shrink-0 text-stone-400 transition-transform duration-[var(--motion-short)] group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden />
          </Link>
        ))}
      </div>
    </section>
  );
}
