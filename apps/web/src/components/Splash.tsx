import { useEffect, useRef, useState } from "react";
import { m, AnimatePresence, useReducedMotion } from "framer-motion";
import { t } from "../lib/i18n";
import type { Lang } from "../lib/i18n";
import { motionTokens } from "../lib/motion";
// One home for the storage key, shared with the auth screens the splash hands over to.
import { PUBLIC_LANG_KEY } from "../lib/publicLanguage";

interface SplashProps {
  onDone?: () => void;
  /** Force the static frame without animation, for reduced motion and tests. */
  staticOnly?: boolean;
}

/** How long the mark holds before handing over. Short on purpose: it measures no work. */
const HOLD_MS = 1500;
const STATIC_HOLD_MS = 1200;
/** When the single status announcement is made, after the name has appeared. */
const ANNOUNCE_MS = 400;
const EXIT_S = motionTokens.duration.normal;

/** Pre-login language (the key the public screens own), so the splash follows the visitor's choice. */
function splashLang(): Lang {
  try {
    const stored = localStorage.getItem(PUBLIC_LANG_KEY);
    if (stored === "bn" || stored === "en") return stored;
  } catch {
    // ignore storage errors (private mode)
  }
  return "bn";
}

/**
 * Cold-start brand moment: the mark on the launch colour, the app name, then a
 * fade to the app. It shows no progress because it measures none. The flat
 * `--color-splash-from` backdrop is the same colour the manifest, the Android
 * launch screen and the empty #root paint, so the hand-over has no flash.
 */
export function Splash({ onDone, staticOnly = false }: SplashProps) {
  const shouldReduce = useReducedMotion();
  const isStatic = Boolean(shouldReduce) || staticOnly;
  // Read through a ref: App passes an inline closure, and re-running the timer
  // effect on every parent render would restart the splash.
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  const [lang] = useState<Lang>(splashLang);
  const [exiting, setExiting] = useState(false);
  // The status region mounts empty and is filled once, so it is announced once.
  const [announced, setAnnounced] = useState(false);

  useEffect(() => {
    if (!isStatic) return;
    setAnnounced(true);
    const id = window.setTimeout(() => onDoneRef.current?.(), STATIC_HOLD_MS);
    return () => window.clearTimeout(id);
  }, [isStatic]);

  useEffect(() => {
    if (isStatic) return;
    let handoff: number | undefined;
    const announce = window.setTimeout(() => setAnnounced(true), ANNOUNCE_MS);
    const exit = window.setTimeout(() => {
      setExiting(true);
      handoff = window.setTimeout(() => onDoneRef.current?.(), EXIT_S * 1000);
    }, HOLD_MS);
    return () => {
      window.clearTimeout(announce);
      window.clearTimeout(exit);
      if (handoff) window.clearTimeout(handoff);
    };
  }, [isStatic]);

  const frame =
    "fixed inset-0 z-[100] flex min-h-[100dvh] flex-col items-center justify-center bg-[var(--color-splash-from)] px-6 text-center pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]";

  // Mirrors the native launch bitmap: the mark on a white rounded tile, so the
  // hand-over from the Android launch screen shows the same shape in the same place.
  const mark = (
    <span className="flex h-16 w-16 items-center justify-center rounded-[18px] bg-white ring-1 ring-black/5">
      <img src="/brand/logo-mark.webp" alt="" className="h-14 w-14 rounded-2xl object-cover" />
    </span>
  );

  const status = (
    <p role="status" className="sr-only">
      {announced ? t("splashStatusReady", lang) : ""}
    </p>
  );

  if (isStatic) {
    return (
      <div data-testid="splash" className={frame}>
        {mark}
        <h1 className="h1 mt-5 text-white">{t("appName", lang)}</h1>
        {status}
      </div>
    );
  }

  return (
    <AnimatePresence>
      {!exiting && (
        <m.div
          key="splash"
          data-testid="splash"
          className={frame}
          initial={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: EXIT_S, ease: motionTokens.ease.exit }}
        >
          {/* Rendered settled, not faded in: the launch screen already showed it. */}
          {mark}
          <m.h1
            className="h1 mt-5 text-white"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: EXIT_S, delay: 0.12, ease: motionTokens.ease.enter }}
          >
            {t("appName", lang)}
          </m.h1>
          {status}
        </m.div>
      )}
    </AnimatePresence>
  );
}
