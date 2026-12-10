import { formatNumber } from "../lib/format";
import { t } from "../lib/i18n";
import { useUiLang } from "./ui";

// Progress through a short pipeline (checkout, a crop sale). Kept out of ui.tsx
// because only lazily loaded screens use it: everything ui.tsx exports ships in
// the entry bundle.

export interface StepItem {
  label: string;
  state: "done" | "current" | "todo";
}

/**
 * One equal column per step, never wrapping: a wrapped step left its connector
 * pointing at nothing. Long labels wrap inside their own column. Step numbers
 * use the reader's digits, and a finished step says so to screen readers.
 */
export function Stepper({ steps }: { steps: StepItem[] }) {
  const lang = useUiLang();
  return (
    <ol className="grid auto-cols-fr grid-flow-col items-start">
      {steps.map((step, i) => (
        <li
          key={`${step.label}-${i}`}
          className="relative flex min-w-0 flex-col items-center gap-1.5 px-0.5"
          aria-current={step.state === "current" ? "step" : undefined}
        >
          {i > 0 && (
            // From the previous step's centre to this one's; the circles cover the ends.
            <span
              aria-hidden
              className={`absolute right-1/2 top-4 h-0.5 w-full -translate-y-1/2 ${step.state === "todo" ? "bg-stone-200" : "bg-action"}`}
            />
          )}
          <span
            aria-hidden
            className={`relative z-[1] flex h-8 w-8 items-center justify-center rounded-full border-2 text-xs font-bold tabular-nums transition-colors duration-[var(--motion-short)] ${
              step.state === "done"
                ? "border-action bg-action text-white"
                : step.state === "current"
                  ? "border-action bg-surface-card text-accent"
                  : "border-surface-border-strong bg-surface-card text-stone-500"
            }`}
          >
            {step.state === "done" ? <CheckMark /> : formatNumber(i + 1, lang)}
          </span>
          <span
            className={`w-full break-words text-center text-xs font-medium leading-tight ${
              step.state === "todo" ? "text-stone-500" : step.state === "done" ? "text-success-text" : "text-stone-800"
            }`}
          >
            {step.label}
            {step.state === "done" && <span className="sr-only"> — {t("done", lang)}</span>}
          </span>
        </li>
      ))}
    </ol>
  );
}

function CheckMark() {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" aria-hidden>
      <path d="M3.5 8.5l3 3 6-7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
