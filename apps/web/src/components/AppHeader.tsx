import { useEffect, useId, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Bell, ChevronDown, CloudUpload, Coins, LogOut, Moon, Settings as SettingsIcon, ShieldCheck, Sun, Wrench } from "lucide-react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { AnimatePresence, m } from "framer-motion";
import { formatNumber } from "../lib/format";
import { otherLang, t } from "../lib/i18n";
import type { Lang } from "../lib/i18n";
import { roleLabel } from "../lib/role-label";
import { motionTokens } from "../lib/motion";
import { FOCUS_RING } from "./ui";

const CHROME_BUTTON = `inline-flex h-11 min-w-[44px] items-center justify-center rounded-xl text-stone-700 transition-colors duration-[var(--motion-micro)] hover:bg-stone-100 hover:text-stone-900 ${FOCUS_RING}`;

function initials(name: string): string {
  const parts = name.replace(/\(.*?\)/g, "").trim().split(/\s+/).filter(Boolean);
  const letters = parts.slice(0, 2).map((p) => Array.from(p)[0] ?? "");
  return letters.join("") || "•";
}

export interface AppHeaderProps {
  lang: Lang;
  fullName: string;
  role: string;
  dark: boolean;
  onToggleDark: () => void;
  onSetLang: (lang: Lang) => void;
  onLogout: () => void;
  /** Offline changes (cart, orders, farm records) still waiting to sync. */
  pendingSync?: number;
}

/**
 * Signed-in app bar. The bar itself carries only what is used on every visit
 * — language, theme, notifications, and the account menu. Settings, sign-out
 * and (on phones) the destinations the bottom bar has no room for live in the
 * account menu, a disclosure panel (not role="menu": its contents are links and
 * buttons that keep their native semantics and tab order).
 */
export function AppHeader({ lang, fullName, role, dark, onToggleDark, onSetLang, onLogout, pendingSync = 0 }: AppHeaderProps) {
  const isAdmin = role === "ADMIN" || role === "SUPER_ADMIN";
  return (
    <header
      className="agro-header sticky top-0 z-30"
      // Android 15+ draws edge-to-edge: without the top inset the sticky bar
      // renders under the status bar.
      style={{ paddingTop: "env(safe-area-inset-top)" }}
    >
      {/* The row wraps rather than truncating the brand when the controls run
          out of room (320px, or large text scaling); the bar grows instead. */}
      <div className="mx-auto flex min-h-14 max-w-7xl flex-wrap items-center justify-between gap-x-2 gap-y-1 px-3 py-1.5 sm:px-5">
        <Link to="/" className={`flex shrink-0 items-center gap-2.5 rounded-lg pr-1 ${FOCUS_RING}`} aria-label={t("appName", lang)}>
          <span aria-hidden className="h-8 w-8 overflow-hidden rounded-[10px] ring-1 ring-surface-border">
            <img src="/brand/logo-mark.webp" alt="" className="h-full w-full object-cover" />
          </span>
          <span className="truncate text-[15px] font-semibold leading-snug text-stone-900">{t("appName", lang)}</span>
        </Link>
        <div className="flex min-w-0 flex-wrap items-center justify-end gap-0.5 sm:gap-1">
          {pendingSync > 0 && (
            // Not a live region: enqueue and sync outcomes are already toasts.
            <span
              title={t("queuePendingBadge", lang, { n: formatNumber(pendingSync, lang) })}
              className="mr-1 inline-flex h-8 items-center gap-1.5 rounded-full bg-warning-bg px-2.5 text-xs font-semibold text-warning-text"
            >
              <CloudUpload className="h-4 w-4" aria-hidden />
              <span aria-hidden className="tabular-nums">{formatNumber(pendingSync, lang)}</span>
              <span className="sr-only">{t("queuePendingBadge", lang, { n: formatNumber(pendingSync, lang) })}</span>
            </span>
          )}
          <button
            type="button"
            // The accessible name starts with the visible text (WCAG 2.5.3).
            aria-label={`${t("langToggleButton", lang)} — ${t("langSwitchAria", lang)}`}
            onClick={() => onSetLang(otherLang(lang))}
            className={`${CHROME_BUTTON} px-3 text-sm font-semibold`}
          >
            {t("langToggleButton", lang)}
          </button>
          <button
            type="button"
            aria-label={t("themeToggleAria", lang)}
            title={t("themeToggleAria", lang)}
            aria-pressed={dark}
            onClick={onToggleDark}
            className={CHROME_BUTTON}
          >
            {dark ? <Sun className="h-5 w-5" aria-hidden /> : <Moon className="h-5 w-5" aria-hidden />}
          </button>
          <NavLink
            to="/notifications"
            aria-label={t("notifications", lang)}
            title={t("notifications", lang)}
            className={({ isActive }) => `${CHROME_BUTTON} ${isActive ? "bg-brand-50 text-accent" : ""}`}
          >
            <Bell className="h-5 w-5" aria-hidden />
          </NavLink>
          {isAdmin && (
            <NavLink
              to="/admin"
              aria-label={t("admin", lang)}
              title={t("admin", lang)}
              className={({ isActive }) => `${CHROME_BUTTON} gap-1.5 px-2.5 text-sm font-semibold ${isActive ? "bg-brand-50 text-accent" : ""}`}
            >
              <ShieldCheck className="h-5 w-5" aria-hidden />
              <span className="hidden lg:inline">{t("admin", lang)}</span>
            </NavLink>
          )}
          <AccountMenu lang={lang} fullName={fullName} role={role} onLogout={onLogout} />
        </div>
      </div>
    </header>
  );
}

function AccountMenu({ lang, fullName, role, onLogout }: { lang: Lang; fullName: string; role: string; onLogout: () => void }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const location = useLocation();

  // Any navigation closes the panel.
  useEffect(() => setOpen(false), [location.pathname]);

  useEffect(() => {
    if (!open) return;
    function onPointer(e: PointerEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    }
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-label={t("accountMenuAria", lang)}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
        className={`${CHROME_BUTTON} gap-1 pl-1 pr-1.5`}
      >
        <span aria-hidden className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-100 text-sm font-semibold text-accent">
          {initials(fullName)}
        </span>
        <ChevronDown className={`h-4 w-4 text-stone-500 transition-transform duration-[var(--motion-short)] ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>
      <AnimatePresence>
        {open && (
          <m.div
            id={panelId}
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, transition: { duration: motionTokens.duration.fast, ease: motionTokens.ease.exit } }}
            transition={{ duration: motionTokens.duration.normal, ease: motionTokens.ease.enter }}
            style={{ transformOrigin: "top right" }}
            className="absolute right-0 top-[calc(100%+6px)] z-40 w-72 overflow-hidden rounded-card border border-surface-border bg-surface-card shadow-float"
          >
            <div className="border-b border-surface-border px-4 py-3">
              <div className="truncate text-sm font-semibold text-stone-900">{fullName}</div>
              <div className="truncate text-xs text-stone-500">{roleLabel(role, lang)}</div>
            </div>
            {/* Destinations the six-tab bottom bar has no room for. */}
            <p className="px-4 pt-3 text-xs font-medium text-stone-500 md:hidden">{t("moreDestinations", lang)}</p>
            <ul className="border-b border-surface-border p-1.5 md:hidden">
              <MenuLink to="/services" icon={<Wrench className="h-[18px] w-[18px]" />}>{t("services", lang)}</MenuLink>
              <MenuLink to="/sell" icon={<Coins className="h-[18px] w-[18px]" />}>{t("sellCrop", lang)}</MenuLink>
            </ul>
            <ul className="p-1.5">
              <MenuLink to="/settings" icon={<SettingsIcon className="h-[18px] w-[18px]" />}>{t("settings", lang)}</MenuLink>
              <li>
                <button
                  type="button"
                  onClick={() => {
                    // Close the panel and park focus on its trigger before the
                    // confirm opens, so the dialog restores focus to a control
                    // that still exists and the panel's outside-click and Escape
                    // listeners are gone while the dialog owns the screen.
                    setOpen(false);
                    buttonRef.current?.focus();
                    onLogout();
                  }}
                  className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-medium text-danger-text hover:bg-danger-bg ${FOCUS_RING}`}
                >
                  <LogOut className="h-[18px] w-[18px]" aria-hidden />
                  {t("logout", lang)}
                </button>
              </li>
            </ul>
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function MenuLink({ to, icon, children }: { to: string; icon: ReactNode; children: ReactNode }) {
  return (
    <li>
      <NavLink
        to={to}
        className={({ isActive }) =>
          `flex min-h-[44px] items-center gap-3 rounded-xl px-3 text-sm font-medium ${FOCUS_RING} ${
            isActive ? "bg-brand-50 text-accent" : "text-stone-800 hover:bg-stone-100"
          }`
        }
      >
        <span aria-hidden className="text-stone-500">{icon}</span>
        {children}
      </NavLink>
    </li>
  );
}
