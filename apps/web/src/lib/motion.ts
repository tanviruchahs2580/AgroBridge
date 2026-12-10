/**
 * Motion tokens — the JS mirror of the `--motion-*` / `--ease-*` custom
 * properties in tokens.css. Framer-motion transitions read these; CSS
 * transitions read the custom properties. Keep the two in step.
 *
 * Four durations:
 *   micro  (120ms) press, hover, colour changes
 *   fast   (160ms) overlay fades, exits
 *   normal (240ms) entrances of small surfaces (toasts, dialogs, page content)
 *   slow   (420ms) one-off reveals; never on something the user waits behind
 *
 * Entrances decelerate (`enter`), exits accelerate (`exit`), state changes use
 * `standard`. Everything is disabled under prefers-reduced-motion by the root
 * MotionConfig (reducedMotion="user") and the CSS media query in index.css.
 */
export const motionTokens = {
  duration: {
    micro: 0.12,
    fast: 0.16,
    normal: 0.24,
    slow: 0.42,
  },
  ease: {
    standard: [0.2, 0, 0, 1] as const,
    enter: [0.05, 0.7, 0.1, 1] as const,
    exit: [0.3, 0, 0.8, 0.15] as const,
    emphasis: [0.2, 0, 0, 1] as const,
  },
  spring: {
    /** Bottom sheets and dialogs: settles quickly, no visible overshoot. */
    sheet: { type: "spring" as const, stiffness: 420, damping: 38, mass: 0.9 },
    snappy: { type: "spring" as const, stiffness: 420, damping: 32 },
    gentle: { type: "spring" as const, stiffness: 340, damping: 30 },
  },
  press: {
    scale: 0.98,
    duration: 0.12,
  },
} as const;
