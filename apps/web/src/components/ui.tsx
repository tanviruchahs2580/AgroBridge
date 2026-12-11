import type { ButtonHTMLAttributes, HTMLAttributes, InputHTMLAttributes, LabelHTMLAttributes, ReactNode, SelectHTMLAttributes, TouchEvent } from "react";
import { createContext, forwardRef, useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CircleCheck, Inbox, Info, TriangleAlert, X } from "lucide-react";
import { NavLink } from "react-router-dom";
// `m`, not `motion`: animation features are loaded once by the root LazyMotion
// (main.tsx), which keeps the full motion runtime out of the entry chunk.
import { m, AnimatePresence } from "framer-motion";
import { motionTokens } from "../lib/motion";
import { t } from "../lib/i18n";
import type { Lang } from "../lib/i18n";

/*
 * AgroBridge UI primitives — design system v3 ("Field Ledger").
 *
 * Every screen composes these; visual decisions live here and in tokens.css,
 * not at call sites. Rules the primitives enforce:
 *  - 44px minimum touch target on every interactive element.
 *  - Resting surfaces are flat (hairline border); elevation is for layers
 *    that float (dialogs, toasts, popovers).
 *  - Status is never colour alone — an icon or text always carries it too.
 *  - Motion is short, decelerating, and disabled under reduced motion.
 */

// ── UI language for primitive-owned copy ─────────────────────────────────
// Some primitives own copy (the error banner's copy button, a dialog's close
// label). App publishes the session language once; reading it here instead of
// the session context avoids an import cycle with lib/session.tsx.
const UiLangCtx = createContext<Lang | null>(null);

export function UiLangProvider({ lang, children }: { lang: Lang; children: ReactNode }) {
  return <UiLangCtx.Provider value={lang}>{children}</UiLangCtx.Provider>;
}

/**
 * Current UI language, for primitives that own user-visible copy. The toast and
 * confirm hosts mount above App's provider, so outside it the document's `lang`
 * (which the session keeps current) decides: an English user's dialogs say
 * "Cancel", not "বাতিল" (FE-07).
 */
export function useUiLang(): Lang {
  const fromTree = useContext(UiLangCtx);
  if (fromTree) return fromTree;
  return typeof document !== "undefined" && document.documentElement.lang === "en" ? "en" : "bn";
}

type ButtonVariant = "primary" | "cta" | "soft" | "outline" | "ghost" | "danger" | "danger-outline";
type ButtonSize = "sm" | "md" | "lg";

/** Shared keyboard focus ring for interactive primitives. */
export const FOCUS_RING =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-color)] focus-visible:ring-offset-2 ring-offset-[var(--color-surface-bg)]";

/** Accessible spinner for loading states. */
export function Spinner({ className = "" }: { className?: string }) {
  return (
    <svg className={`animate-spin ${className}`} width="1em" height="1em" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9.5" stroke="currentColor" strokeWidth="3" className="opacity-20" />
      <path d="M12 2.5a9.5 9.5 0 0 1 9.5 9.5" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

function getFocusable(container: HTMLElement): HTMLElement[] {
  return Array.from(
    container.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), textarea, input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
    )
  ).filter((el) => el.offsetParent !== null || el === document.activeElement);
}

/**
 * Dialog behaviour (WCAG 2.4.3 / 2.1.2): traps Tab, locks body scroll, closes
 * on Escape, marks the app chrome inert, and restores focus on close.
 *
 * The effect depends on `open` alone and reads `onClose` through a ref: call
 * sites pass inline closures, and re-running the setup on every render would
 * move focus back to the first control while the user types.
 */
function useDialogA11y(open: boolean, onClose?: () => void) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const previouslyFocused = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    previouslyFocused.current = document.activeElement as HTMLElement;
    const prevOverflow = document.body.style.overflow;
    const scrollbarW = window.innerWidth - document.documentElement.clientWidth;
    document.body.style.overflow = "hidden";
    if (scrollbarW > 0) document.body.style.paddingRight = `${scrollbarW}px`;
    // Inert the chrome by landmark rather than every body child: the confirm
    // dialog renders inside the React tree, so a blanket inert would disable it.
    const container = containerRef.current;
    const chrome = Array.from(
      document.querySelectorAll<HTMLElement>("#main, header, nav[aria-label], aside, a[href='#main']"),
    ).filter((el) => !container || !el.contains(container));
    const marked = chrome.filter((el) => !el.hasAttribute("inert"));
    for (const el of marked) el.setAttribute("inert", "");

    if (container) {
      const focusables = getFocusable(container);
      (focusables[0] ?? container).focus();
    }

    function onKey(e: KeyboardEvent) {
      if (e.key === "Tab" && container) {
        const f = getFocusable(container);
        if (f.length === 0) {
          e.preventDefault();
          return;
        }
        const first = f[0];
        const last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
      if (e.key === "Escape" && onCloseRef.current) onCloseRef.current();
    }
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
      document.body.style.paddingRight = "";
      for (const el of marked) el.removeAttribute("inert");
      previouslyFocused.current?.focus?.();
    };
  }, [open]);

  return containerRef;
}

// ── Button ────────────────────────────────────────────────────────────────
export const Button = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: ButtonSize; loading?: boolean }>(function Button(
  { variant = "primary", size = "md", loading = false, className = "", children, disabled, ...props },
  ref
) {
  // Disabled keeps AA contrast (stone-600 on the subdued surface, 6.6:1)
  // instead of an opacity fade that blends label and fill toward the page.
  const base = `inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-button font-semibold transition-[background-color,border-color,color,box-shadow,transform] duration-[var(--motion-micro)] ease-[var(--ease-standard)] active:scale-[0.98] ${FOCUS_RING} disabled:cursor-not-allowed disabled:border-transparent disabled:bg-surface-subdued disabled:text-stone-600 disabled:shadow-none motion-reduce:transition-none motion-reduce:active:scale-100`;
  const sizes: Record<ButtonSize, string> = {
    sm: "min-h-[44px] px-3.5 py-1.5 text-sm",
    md: "min-h-[44px] px-4 py-2.5 text-sm",
    lg: "min-h-[52px] px-6 py-3 text-base",
  };
  const variants: Record<ButtonVariant, string> = {
    primary: "bg-action text-white shadow-button hover:bg-action-hover active:bg-action-active",
    cta: "bg-action text-white shadow-button hover:bg-action-hover active:bg-action-active",
    soft: "bg-brand-50 text-accent hover:bg-brand-100",
    outline: "border border-surface-border-strong bg-surface-card text-stone-800 hover:border-stone-400 hover:bg-stone-50",
    ghost: "text-stone-700 hover:bg-stone-100",
    danger: "bg-enterprise-critical-strong text-white shadow-button hover:brightness-110 active:brightness-95 motion-reduce:hover:brightness-100",
    // A secondary destructive action beside a primary one (reject, suspend, cancel booking).
    "danger-outline": "border border-surface-border-strong bg-surface-card text-danger-text hover:border-danger-border hover:bg-danger-bg",
  };
  return (
    <button ref={ref} className={`${base} ${sizes[size]} ${variants[variant]} ${className}`} disabled={disabled || loading} aria-busy={loading || undefined} {...props}>
      {loading ? <Spinner className="h-4 w-4" /> : children}
    </button>
  );
});

/** Square icon-only button with a guaranteed 44px touch target. */
export const IconButton = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "ghost" | "outline" | "soft" | "danger"; label: string }>(function IconButton(
  { variant = "ghost", label, className = "", children, ...props },
  ref
) {
  const variants = {
    ghost: "text-stone-600 hover:bg-stone-100 hover:text-stone-800",
    outline: "border border-surface-border-strong bg-surface-card text-stone-700 hover:bg-stone-50",
    soft: "bg-brand-50 text-accent hover:bg-brand-100",
    // Remove / delete on a row: quiet until hovered, but never neutral grey.
    danger: "text-danger-text hover:bg-danger-bg disabled:bg-transparent",
  } as const;
  return (
    <button
      ref={ref}
      type="button"
      aria-label={label}
      title={label}
      className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-colors duration-[var(--motion-micro)] ${FOCUS_RING} motion-reduce:transition-none ${variants[variant]} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
});

// ── Surfaces ──────────────────────────────────────────────────────────────
/**
 * Surface card.
 *  - default / static: resting surface, hairline border, no motion.
 *  - interactive: a whole-card tap target — border and shadow answer hover.
 *  - subdued: a quiet secondary panel inside a page or card.
 * `padded={false}` lets list rows supply their own spacing edge to edge.
 */
export function Card({
  className = "",
  variant = "default",
  padded = true,
  ...props
}: HTMLAttributes<HTMLDivElement> & { variant?: "default" | "static" | "subdued" | "interactive"; padded?: boolean }) {
  const variants = {
    default: "rounded-card border border-surface-border bg-surface-card shadow-card",
    static: "rounded-card border border-surface-border bg-surface-card shadow-card",
    interactive:
      "rounded-card border border-surface-border bg-surface-card shadow-card transition-[border-color,box-shadow] duration-[var(--motion-short)] hover:border-surface-border-strong hover:shadow-cardHover motion-reduce:transition-none",
    subdued: "rounded-card border border-surface-border bg-surface-subdued",
  } as const;
  return <div className={`${variants[variant]} ${padded ? "p-4 sm:p-5" : ""} ${className}`} {...props} />;
}

// ── Forms ─────────────────────────────────────────────────────────────────
export function Label({ className = "", ...props }: LabelHTMLAttributes<HTMLLabelElement>) {
  return <label className={`mb-1.5 block text-sm font-medium text-stone-700 ${className}`} {...props} />;
}

const CONTROL =
  "w-full min-h-[48px] rounded-input border border-surface-border-strong bg-surface-card px-3.5 py-2.5 text-base text-stone-900 transition-[border-color,box-shadow] duration-[var(--motion-micro)] hover:border-stone-400 focus:border-brand-600 focus:outline-none focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-brand-100 disabled:cursor-not-allowed disabled:bg-stone-100 disabled:text-stone-500 motion-reduce:transition-none";

export function Input({ className = "", ...props }: InputHTMLAttributes<HTMLInputElement>) {
  const isInvalid = props["aria-invalid"] === true || props["aria-invalid"] === "true";
  // Placeholder at stone-500 (5.3:1): placeholder text is real text to WCAG.
  return (
    <input
      className={`${CONTROL} placeholder:text-stone-500 ${isInvalid ? "animate-shake border-enterprise-critical focus:border-enterprise-critical" : ""} ${className}`}
      {...props}
    />
  );
}

export function Select({ className = "", children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  const isInvalid = props["aria-invalid"] === true || props["aria-invalid"] === "true";
  return (
    <select className={`${CONTROL} ${isInvalid ? "animate-shake border-enterprise-critical" : ""} ${className}`} {...props}>
      {children}
    </select>
  );
}

/** Label + control + hint/error — the house form pattern. The error carries
 *  the `<id>-err` id that call sites reference from `aria-describedby`. */
export function Field({
  label,
  htmlFor,
  error,
  hint,
  required,
  children,
  className = "",
}: {
  label: string;
  htmlFor?: string;
  error?: string;
  hint?: string;
  required?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={className}>
      <Label htmlFor={htmlFor}>
        {label}
        {required && <span className="text-enterprise-critical" aria-hidden> *</span>}
      </Label>
      {children}
      {hint && !error && <p className="mt-1.5 text-xs text-stone-500">{hint}</p>}
      {error && (
        <p id={htmlFor ? `${htmlFor}-err` : undefined} role="alert" className="mt-1.5 flex items-start gap-1 text-xs font-medium text-danger-text">
          <TriangleAlert className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}

// ── Status & feedback ─────────────────────────────────────────────────────
export type BadgeTone = "default" | "brand" | "success" | "warning" | "danger" | "info" | "ai" | "outline";

export function Badge({ className = "", tone = "default", ...props }: HTMLAttributes<HTMLSpanElement> & { tone?: BadgeTone }) {
  const tones: Record<BadgeTone, string> = {
    default: "bg-stone-100 text-stone-700",
    brand: "bg-brand-50 text-accent",
    success: "bg-success-bg text-success-text",
    warning: "bg-warning-bg text-warning-text",
    danger: "bg-danger-bg text-danger-text",
    info: "bg-sky-50 text-sky-800",
    ai: "bg-enterprise-ai-light text-enterprise-ai",
    outline: "border border-surface-border-strong text-stone-600",
  };
  return <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-semibold ${tones[tone]} ${className}`} {...props} />;
}

export function Skeleton({ className = "", ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div aria-hidden="true" className={`skeleton-shimmer rounded-xl ${className}`} {...props} />;
}

/**
 * "Nothing here yet" for a page or a section. No description prop by design:
 * an empty state that needs a second line needs an action instead.
 * `headingLevel` is 2 under a page `h1`, 3 inside a section that has an `h2`.
 */
export function EmptyState({
  icon = <Inbox className="h-6 w-6" aria-hidden />,
  title,
  action,
  headingLevel = 2,
}: {
  icon?: ReactNode;
  title: string;
  action?: React.ReactNode;
  headingLevel?: 2 | 3;
}) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  return (
    <div className="flex flex-col items-center gap-3 rounded-card border border-dashed border-surface-border-strong bg-surface-card px-4 py-10 text-center">
      <span aria-hidden className="flex h-12 w-12 items-center justify-center rounded-full bg-stone-100 text-stone-600">
        {icon}
      </span>
      <Heading className="max-w-[32ch] text-base font-semibold text-stone-800">{title}</Heading>
      {action && <div className="mt-1">{action}</div>}
    </div>
  );
}

export function ErrorBanner({
  code,
  message,
  copyLabel,
  copiedLabel,
}: {
  code?: string;
  message: string;
  copyLabel?: string;
  copiedLabel?: string;
}) {
  const lang = useUiLang();
  const resolvedCopy = copyLabel ?? t("errCopy", lang);
  const resolvedCopied = copiedLabel ?? t("errCopied", lang);
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(code ? `${message} [${code}]` : message);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // clipboard is unavailable in an insecure context
    }
  }
  return (
    <div role="alert" className="flex items-center justify-between gap-3 rounded-input border border-danger-border bg-danger-bg py-2 pl-3.5 pr-2 text-sm text-danger-text">
      <span className="flex min-w-0 items-start gap-2">
        <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        <span className="min-w-0">
          {message}
          {code && <span className="ml-2 font-mono text-xs opacity-80">[{code}]</span>}
        </span>
      </span>
      <button
        type="button"
        onClick={() => void copy()}
        className={`min-h-[44px] shrink-0 rounded-lg px-3 text-xs font-semibold text-danger-text underline-offset-2 hover:underline ${FOCUS_RING}`}
      >
        {copied ? resolvedCopied : resolvedCopy}
      </button>
    </div>
  );
}

/** A failed read plus its retry; renders nothing when there is no error. */
export function BlockError({ error, retryLabel, onRetry }: { error: string | null | undefined; retryLabel: string; onRetry: () => void }) {
  if (!error) return null;
  return (
    <div className="space-y-2">
      <ErrorBanner message={error} />
      <Button variant="outline" onClick={onRetry}>
        {retryLabel}
      </Button>
    </div>
  );
}

// ── Navigation ────────────────────────────────────────────────────────────
/**
 * Mobile bottom bar: a solid bar docked to the screen edge. The device inset
 * is padding on the bar itself, so the bar's surface covers the gesture strip
 * and no page content shows beneath it. The active tab is marked by shape
 * (filled indicator), weight and colour — never colour alone.
 *
 * `badgeLabel` names what the badge means (offline wallet changes waiting to
 * sync) and is rendered outside the aria-hidden icon so assistive technology
 * hears it. Labels carry `title` because `truncate` is the backstop for a
 * label that does not fit its slot.
 */
export function BottomNav({
  items,
  ariaLabel,
}: {
  items: { to: string; label: string; icon: ReactNode; badge?: boolean; badgeCount?: number; badgeLabel?: string }[];
  ariaLabel: string;
}) {
  if (import.meta.env.VITE_FEATURE_NEW_SHELL === "false") return null;
  return (
    <nav
      aria-label={ariaLabel}
      data-testid="bottom-nav"
      className="fixed inset-x-0 bottom-0 z-20 border-t border-surface-border bg-[var(--glass-nav)] pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden"
    >
      <ul className="mx-auto flex h-16 max-w-xl items-stretch px-1">
        {items.map((it) => (
          <li key={it.to} className="flex min-w-0 flex-1">
            <NavLink
              to={it.to}
              end={it.to === "/"}
              title={it.label}
              className={({ isActive }) =>
                `group flex min-h-[44px] w-full flex-col items-center justify-center gap-0.5 rounded-xl text-xs transition-colors duration-[var(--motion-short)] ${FOCUS_RING} ${
                  isActive ? "font-semibold text-accent" : "font-medium text-stone-600 hover:text-stone-900"
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <span
                    aria-hidden
                    className={`relative flex h-7 w-12 items-center justify-center rounded-full transition-colors duration-[var(--motion-short)] ${
                      isActive ? "bg-brand-100 text-accent" : "group-hover:bg-stone-100"
                    }`}
                  >
                    {it.icon}
                    {it.badge && (
                      <span className="absolute -right-0.5 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-enterprise-critical-strong px-1 text-2xs font-bold leading-none text-white ring-2 ring-surface-card">
                        {it.badgeCount && it.badgeCount > 9 ? "9+" : (it.badgeCount ?? "")}
                      </span>
                    )}
                  </span>
                  <span className="w-full truncate px-0.5 text-center leading-5">{it.label}</span>
                  {it.badge && it.badgeLabel && <span className="sr-only">{it.badgeLabel}</span>}
                </>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export interface SidebarItem {
  to: string;
  label: string;
  icon: ReactNode;
  /** Optional group heading rendered above the first item of a group. */
  group?: string;
}

/** Desktop navigation rail (md and up). `ariaLabel` distinguishes it from the bottom bar landmark. */
export function Sidebar({ items, ariaLabel }: { items: SidebarItem[]; ariaLabel: string }) {
  if (import.meta.env.VITE_FEATURE_NEW_SHELL === "false") return null;
  return (
    <aside className="hidden w-60 shrink-0 md:block">
      <nav aria-label={ariaLabel} data-testid="sidebar-nav" className="sticky top-[var(--shell-header-offset)] space-y-0.5 px-3 py-5">
        {items.map((it, i) => (
          <div key={it.to}>
            {it.group && (
              <div className={`px-3 pb-1.5 text-xs font-medium text-stone-500 ${i === 0 ? "" : "pt-5"}`}>{it.group}</div>
            )}
            <NavLink
              to={it.to}
              end={it.to === "/"}
              className={({ isActive }) =>
                `relative flex min-h-[44px] items-center gap-3 rounded-xl px-3 text-sm transition-colors duration-[var(--motion-micro)] ${FOCUS_RING} ${
                  isActive ? "bg-brand-50 font-semibold text-accent" : "font-medium text-stone-700 hover:bg-stone-100 hover:text-stone-900"
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && <span aria-hidden className="absolute inset-y-2 left-0 w-[3px] rounded-full bg-action" />}
                  <span aria-hidden className={isActive ? "text-accent" : "text-stone-500"}>{it.icon}</span>
                  <span className="truncate">{it.label}</span>
                </>
              )}
            </NavLink>
          </div>
        ))}
      </nav>
    </aside>
  );
}

// ── Page furniture ────────────────────────────────────────────────────────
/**
 * Page title + trailing action slot. No subtitle by design: a page says what
 * it is in its title and what it does in its content.
 */
export function PageHeader({
  title,
  icon,
  action,
  className = "",
}: {
  title: string;
  icon?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={`mb-5 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 ${className}`}>
      <div className="flex min-w-0 items-center gap-3">
        {icon && (
          <span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-iconBox border border-surface-border bg-surface-card text-brand-600">
            {icon}
          </span>
        )}
        <h1 className="h1 truncate text-stone-900">{title}</h1>
      </div>
      {/* min-w-0 lets a multi-control action slot wrap on narrow screens. */}
      {action && <div className="min-w-0">{action}</div>}
    </div>
  );
}

/** Section heading with an optional trailing action (e.g. "See all"). */
export function SectionHeader({ title, action, className = "" }: { title: string; action?: ReactNode; className?: string }) {
  return (
    <div className={`mb-3 flex items-center justify-between gap-2 ${className}`}>
      <h2 className="text-md font-semibold text-stone-800">{title}</h2>
      {action}
    </div>
  );
}

/** Compact metric: icon + value + label. */
export function StatTile({
  icon,
  value,
  label,
  tone = "brand",
  className = "",
}: {
  icon: ReactNode;
  value: string;
  label: string;
  tone?: "brand" | "sky" | "ai" | "warning" | "success" | "danger";
  className?: string;
}) {
  const tones = {
    brand: "bg-brand-50 text-brand-600",
    sky: "bg-sky-50 text-sky-600",
    ai: "bg-enterprise-ai-light text-enterprise-ai",
    warning: "bg-warning-bg text-warning-text",
    success: "bg-success-bg text-success-text",
    danger: "bg-danger-bg text-danger-text",
  } as const;
  return (
    <div className={`flex items-center gap-3 rounded-card border border-surface-border bg-surface-card p-4 ${className}`}>
      <span aria-hidden className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-iconBox ${tones[tone]}`}>
        {icon}
      </span>
      <div className="min-w-0">
        <div className="stat truncate text-stone-900">{value}</div>
        <div className="truncate text-xs text-stone-500">{label}</div>
      </div>
    </div>
  );
}

// ── Toasts ────────────────────────────────────────────────────────────────
export interface ToastApi {
  success(msg: string): void;
  error(msg: string): void;
  info(msg: string): void;
}

const ToastCtx = createContext<ToastApi>({ success() {}, error() {}, info() {} });

interface ToastItem {
  id: number;
  kind: "success" | "error" | "info";
  msg: string;
}

const TOAST_MS: Record<ToastItem["kind"], number> = { success: 4000, info: 4000, error: 10000 };

const TOAST_ICON_CLASS: Record<ToastItem["kind"], string> = {
  success: "text-brand-600",
  error: "text-enterprise-critical",
  info: "text-sky-600",
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const lang = useUiLang();
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(0);
  const swipeStart = useRef<{ id: number; x: number } | null>(null);
  /** Per-toast timers, so an early dismissal cannot later drop a different toast. */
  const timers = useRef(new Map<number, number>());

  const dismiss = useCallback((id: number) => {
    const timer = timers.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      timers.current.delete(id);
    }
    setItems((prev) => prev.filter((tst) => tst.id !== id));
  }, []);

  /** (Re)start a toast's timer. Errors stay longer: they carry the next step. */
  const arm = useCallback(
    (id: number, kind: ToastItem["kind"]) => {
      const prev = timers.current.get(id);
      if (prev !== undefined) window.clearTimeout(prev);
      timers.current.set(id, window.setTimeout(() => dismiss(id), TOAST_MS[kind]));
    },
    [dismiss]
  );

  /** Hover or focus holds a toast open until the pointer or focus leaves (WCAG 2.2.1). */
  const hold = useCallback((id: number) => {
    const timer = timers.current.get(id);
    if (timer !== undefined) window.clearTimeout(timer);
    timers.current.delete(id);
  }, []);

  const push = useCallback(
    (kind: ToastItem["kind"], msg: string) => {
      // Mint the id outside the updater: React may defer the updater when two
      // toasts are raised in one tick, and the timer must arm for this id.
      const id = ++nextId.current;
      setItems((prev) => [...prev.slice(-2), { id, kind, msg }]);
      arm(id, kind);
    },
    [arm]
  );

  const value = useMemo<ToastApi>(
    () => ({
      success: (msg) => push("success", msg),
      error: (msg) => push("error", msg),
      info: (msg) => push("info", msg),
    }),
    [push]
  );

  return (
    <ToastCtx.Provider value={value}>
      {children}
      {/* Not a live region itself: each toast owns exactly one role
          (alert = assertive for errors, status = polite otherwise). */}
      {/* Above dialogs (z-65/70): a toast raised from inside a dialog must be
          seen. `toast-stack` moves it to the top edge while a dialog is open
          (index.css), so it never covers a bottom sheet's actions. */}
      <div className="toast-stack pointer-events-none fixed inset-x-0 bottom-[calc(var(--shell-nav-offset)+env(safe-area-inset-bottom))] z-[75] flex flex-col items-center gap-2 px-4 md:bottom-6">
        <AnimatePresence>
          {items.map((tst) => (
            <m.div
              key={tst.id}
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 8, transition: { duration: motionTokens.duration.fast, ease: motionTokens.ease.exit } }}
              transition={{ duration: motionTokens.duration.normal, ease: motionTokens.ease.enter }}
              role={tst.kind === "error" ? "alert" : "status"}
              onMouseEnter={() => hold(tst.id)}
              onMouseLeave={() => arm(tst.id, tst.kind)}
              onFocus={() => hold(tst.id)}
              onBlur={() => arm(tst.id, tst.kind)}
              onTouchStart={(e: TouchEvent<HTMLDivElement>) => { swipeStart.current = { id: tst.id, x: e.touches[0].clientX }; }}
              onTouchMove={(e: TouchEvent<HTMLDivElement>) => {
                const s = swipeStart.current;
                if (s && s.id === tst.id) {
                  const dx = e.touches[0].clientX - s.x;
                  if (Math.abs(dx) > 10) (e.currentTarget as HTMLElement).style.transform = `translateX(${dx}px)`;
                  (e.currentTarget as HTMLElement).style.opacity = `${Math.max(0.2, 1 - Math.abs(dx) / 200)}`;
                }
              }}
              onTouchEnd={(e: TouchEvent<HTMLDivElement>) => {
                const s = swipeStart.current;
                (e.currentTarget as HTMLElement).style.transform = "";
                (e.currentTarget as HTMLElement).style.opacity = "";
                if (s && s.id === tst.id) {
                  const dx = e.changedTouches[0].clientX - s.x;
                  if (Math.abs(dx) > 60) dismiss(tst.id);
                }
                swipeStart.current = null;
              }}
              className="pointer-events-auto flex min-h-[48px] w-full max-w-sm items-start gap-3 rounded-xl border border-surface-border bg-surface-card py-1 pl-4 pr-1 text-sm font-medium text-stone-800 shadow-float motion-reduce:transition-none"
            >
              <span aria-hidden className={`mt-3 ${TOAST_ICON_CLASS[tst.kind]}`}>
                {tst.kind === "success" ? <CircleCheck className="h-5 w-5" /> : tst.kind === "error" ? <TriangleAlert className="h-5 w-5" /> : <Info className="h-5 w-5" />}
              </span>
              <span className="flex-1 py-2.5">{tst.msg}</span>
              <IconButton label={t("close", lang)} variant="ghost" onClick={() => dismiss(tst.id)} className="shrink-0">
                <X className="h-4 w-4" aria-hidden />
              </IconButton>
            </m.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastCtx.Provider>
  );
}

export function useToast(): ToastApi {
  return useContext(ToastCtx);
}

// ── Modal ─────────────────────────────────────────────────────────────────
/**
 * Accessible dialog, portalled to <body> so page-level transforms cannot trap
 * it below the fixed chrome. A bottom sheet on phones, a centred panel from
 * `sm` up. Every call site mounts it conditionally, so a mounted Modal is open.
 * Enter-only motion: callers unmount it directly (no AnimatePresence), so an
 * exit animation could never run (FE-13).
 */
export function Modal({
  title,
  onClose,
  closeLabel,
  children,
  footer,
}: {
  title: string;
  onClose?: () => void;
  closeLabel?: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const lang = useUiLang();
  const titleId = useId();
  const dialogRef = useDialogA11y(true, onClose);
  return createPortal(
    <m.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: motionTokens.duration.fast, ease: motionTokens.ease.standard }}
      className="fixed inset-0 z-[65] flex items-end justify-center bg-surface-overlay sm:items-center sm:p-4 motion-reduce:transition-none"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <m.div
        ref={dialogRef as unknown as React.RefObject<HTMLDivElement>}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        initial={{ y: 24, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={motionTokens.spring.sheet}
        className="flex max-h-[92vh] w-full max-w-lg flex-col rounded-t-[20px] border border-surface-border bg-surface-card shadow-float outline-none sm:rounded-card motion-reduce:transform-none motion-reduce:transition-none"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <span aria-hidden className="mx-auto mt-2 h-1 w-10 rounded-full bg-stone-300 sm:hidden" />
        <div className="flex items-center justify-between gap-2 px-5 pb-2 pt-3 sm:pt-4">
          <h2 id={titleId} className="text-lg font-semibold text-stone-900">{title}</h2>
          {onClose && (
            <IconButton label={closeLabel ?? t("close", lang)} onClick={onClose} className="-mr-2" variant="ghost">
              <X className="h-5 w-5" aria-hidden />
            </IconButton>
          )}
        </div>
        <div className="overflow-y-auto px-5 pb-5 pt-1">{children}</div>
        {footer && <div className="border-t border-surface-border px-5 py-3">{footer}</div>}
      </m.div>
    </m.div>,
    document.body
  );
}

// ── Confirm dialog ────────────────────────────────────────────────────────
export interface ConfirmOptions {
  title: string;
  body?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

type ConfirmFn = (opts: ConfirmOptions) => Promise<boolean>;

const ConfirmCtx = createContext<ConfirmFn>(async () => false);

interface PendingConfirm {
  opts: ConfirmOptions;
  resolve: (v: boolean) => void;
}

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<PendingConfirm | null>(null);

  // A second confirm() while one is open replaces it, and the first caller is
  // settled with `false`. Otherwise its promise never resolves and a double
  // activation on a money-moving handler drops one action silently.
  const confirm = useCallback<ConfirmFn>(
    (opts) =>
      new Promise<boolean>((resolve) => {
        setPending((current) => {
          current?.resolve(false);
          return { opts, resolve };
        });
      }),
    []
  );

  const settle = useCallback((value: boolean) => {
    setPending((current) => {
      current?.resolve(value);
      return null;
    });
  }, []);

  const lang = useUiLang();
  const titleId = useId();
  const bodyId = useId();
  const dialogRef = useDialogA11y(Boolean(pending), pending ? () => settle(false) : undefined);

  return (
    <>
      <ConfirmCtx.Provider value={confirm}>{children}</ConfirmCtx.Provider>
      {pending && (
        <m.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
              transition={{ duration: motionTokens.duration.fast, ease: motionTokens.ease.standard }}
          className="fixed inset-0 z-[70] flex items-end justify-center bg-surface-overlay p-4 sm:items-center motion-reduce:transition-none"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) settle(false);
          }}
        >
          <m.div
            ref={dialogRef as unknown as React.RefObject<HTMLDivElement>}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-describedby={pending.opts.body ? bodyId : undefined}
            initial={{ y: 16, opacity: 0, scale: 0.98 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            transition={{ duration: motionTokens.duration.normal, ease: motionTokens.ease.enter }}
            className="w-full max-w-md rounded-card border border-surface-border bg-surface-card p-5 shadow-float motion-reduce:transform-none motion-reduce:transition-none"
          >
            <div className="flex items-start gap-3">
              {pending.opts.danger && (
                <span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-danger-bg text-danger-text">
                  <TriangleAlert className="h-5 w-5" />
                </span>
              )}
              <div className="min-w-0">
                <h2 id={titleId} className="text-lg font-semibold text-stone-900">{pending.opts.title}</h2>
                {pending.opts.body && <p id={bodyId} className="mt-1.5 text-sm leading-relaxed text-stone-600">{pending.opts.body}</p>}
              </div>
            </div>
            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="outline" onClick={() => settle(false)}>
                {pending.opts.cancelLabel ?? t("cancel", lang)}
              </Button>
              <Button variant={pending.opts.danger ? "danger" : "primary"} onClick={() => settle(true)}>
                {pending.opts.confirmLabel ?? t("confirmAction", lang)}
              </Button>
            </div>
          </m.div>
        </m.div>
      )}
    </>
  );
}

/** Async confirm(opts) → true/false, rendered as an accessible dialog at the app root. */
export function useConfirm(): ConfirmFn {
  return useContext(ConfirmCtx);
}

