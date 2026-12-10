import { Component, type ErrorInfo, type ReactNode } from "react";
import type { Lang } from "../lib/i18n";
import { t } from "../lib/i18n";
import { TriangleAlert } from "lucide-react";
import { Button, ErrorBanner } from "./ui";

interface Props {
  children: ReactNode;
  lang?: Lang;
}

interface State {
  error: Error | null;
}

/** App-level error boundary: shows an accessible fallback instead of a white screen. */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // No crash-reporting sink on the web yet (a known gap); the console is the record.
    console.error("[ErrorBoundary]", error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      const lang = this.props.lang ?? "bn";
      // role="alert", not <main>: the route boundaries render inside the shell's
      // own <main id="main">. "Go home" is a plain link, not a router Link: the
      // outer boundary sits outside <App>'s routes, and a full load also clears
      // whatever state crashed. Retry stays for failures that do not repeat.
      return (
        <div role="alert" className="mx-auto flex min-h-[60dvh] max-w-md flex-col items-center justify-center gap-4 px-4 py-10 text-center">
          <span aria-hidden className="flex h-12 w-12 items-center justify-center rounded-full bg-warning-bg text-warning-text">
            <TriangleAlert className="h-6 w-6" />
          </span>
          <h1 className="text-lg font-semibold text-stone-900">{t("errorGeneric", lang)}</h1>
          {import.meta.env.DEV && <ErrorBanner message={this.state.error.message} />}
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Button onClick={() => this.setState({ error: null })}>{t("retry", lang)}</Button>
            <a
              href="/"
              className="inline-flex min-h-[44px] items-center justify-center rounded-button border border-surface-border-strong bg-surface-card px-4 py-2.5 text-sm font-semibold text-stone-800 transition-colors hover:bg-stone-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-color)] focus-visible:ring-offset-2 motion-reduce:transition-none"
            >
              {t("backHome", lang)}
            </a>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
