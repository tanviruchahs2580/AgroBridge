import { m } from "framer-motion";
import type { ReactNode } from "react";
import { motionTokens } from "../lib/motion";

/**
 * Page entrance: a short fade and 6px rise when a route mounts. There is no
 * exit animation — routes are not wrapped in AnimatePresence, so an exit would
 * never play, and holding the old page on screen would delay the new one.
 * Reduced motion is honoured by the root MotionConfig.
 */
export function PageTransition({ children }: { children: ReactNode }) {
  return (
    <m.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: motionTokens.duration.normal, ease: motionTokens.ease.enter }}
    >
      {children}
    </m.div>
  );
}
