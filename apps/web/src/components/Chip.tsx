import type { ButtonHTMLAttributes, ReactNode } from "react";
import { FOCUS_RING } from "./ui";

// Filter and tab chips. Kept out of ui.tsx because only lazily loaded screens
// use them: everything ui.tsx exports ships in the entry bundle.

/**
 * One filter or tab choice. `aria-pressed` carries the selection, so a row of
 * chips reads as a set of toggle buttons; the count sits inside the name.
 * `relative` keeps any sr-only text inside the chip, so it cannot escape the
 * strip's scroll clip and widen the page.
 */
export function Chip({
  selected = false,
  count,
  className = "",
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { selected?: boolean; count?: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={`relative inline-flex min-h-[44px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-4 text-sm font-medium transition-colors duration-[var(--motion-micro)] motion-reduce:transition-none ${FOCUS_RING} ${
        selected
          ? "border-transparent bg-action text-white"
          : "border-surface-border-strong bg-surface-card text-stone-700 hover:bg-stone-50"
      } ${className}`}
      {...props}
    >
      {children}
      {count !== undefined && count !== null && (
        <span className={`text-xs tabular-nums ${selected ? "text-white/85" : "text-stone-500"}`}>{count}</span>
      )}
    </button>
  );
}

/** Horizontal chip strip: scrolls edge to edge on phones, wraps from `sm`. */
export function ChipRow({ label, className = "", children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className={`-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 ${className}`}>
      {children}
    </div>
  );
}
