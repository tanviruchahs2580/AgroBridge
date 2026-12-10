/**
 * Route progress bar. It is mounted by the route's Suspense fallback, so it is
 * on screen exactly while a page chunk is loading and never otherwise — the
 * bar reports real work instead of playing a fixed animation on every
 * navigation. Under reduced motion it renders as a static strip.
 */
export function TopBar({ label }: { label: string }) {
  return (
    <div
      role="progressbar"
      aria-label={label}
      className="pointer-events-none fixed inset-x-0 top-0 z-[100] h-[3px] overflow-hidden bg-brand-100"
    >
      <div className="animate-progress h-full w-full bg-action" />
    </div>
  );
}
