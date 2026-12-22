import { lazy, Suspense, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { Bell, Bot, Coins, Home as HomeIcon, LogOut, Moon, Package, Settings as SettingsIcon, ShieldCheck, ShoppingCart, Sun, Tractor, TriangleAlert, Wallet as WalletIcon, Wrench } from "lucide-react";
import { Link, NavLink, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { useSession } from "./lib/session";
import { otherLang, t } from "./lib/i18n";
import type { DictKey, Lang } from "./lib/i18n";
import { usePublicLang } from "./lib/publicLanguage";
import { isOnline, onOnlineStatusChange, wakeBackend } from "./lib/api";

// The offline queue loads lazily (one shared promise): it is not on the
// first-paint path, and a static import here would pull it into the entry
// chunk and defeat the dynamic import in lib/api.ts. Effects subscribe once
// the module lands; the boot flush runs after subscribing, in load order.
let queuePromise: Promise<typeof import("./lib/offlineQueue")> | null = null;
function loadQueue(): Promise<typeof import("./lib/offlineQueue")> {
  queuePromise ??= import("./lib/offlineQueue");
  return queuePromise;
}
import { track } from "./lib/analytics";
import { BottomNav, Sidebar, Skeleton, UiLangProvider, useToast } from "./components/ui";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { PageTransition } from "./components/PageTransition";
import { TopBar } from "./components/TopBar";
import { Splash } from "./components/Splash";
// `m` (not `motion`): the animation features are provided once at the root via
// LazyMotion in main.tsx, which keeps the full motion component — gestures,
// drag, layout projection — out of the initial bundle. Same component, same
// animations; see the bundle note in main.tsx.
import { m } from "framer-motion";
// Login is eager (critical path); all other pages are code-split via lazy + Suspense.
import Login from "./features/auth/Login";
// Route table for the public legal documents (shared with the in-page switcher).
import { LEGAL_ROUTES } from "./features/legal/routes";

// All non-auth pages are code-split via lazy + Suspense.
const Register = lazy(() => import("./features/auth/Register"));
const Reset = lazy(() => import("./features/auth/Reset"));
const Home = lazy(() => import("./features/home/Home"));
const MyFarm = lazy(() => import("./features/farms/MyFarm"));
const Market = lazy(() => import("./features/marketplace/Market"));
const Services = lazy(() => import("./features/services/Services"));
const SellCrop = lazy(() => import("./features/sell-crop/SellCrop"));
const WalletPage = lazy(() => import("./features/wallet/Wallet"));
const Notifications = lazy(() => import("./features/notifications/Notifications"));
const Onboarding = lazy(() => import("./features/onboarding/Onboarding"));
const Advisor = lazy(() => import("./features/advisor/Advisor"));
const AdminPanel = lazy(() => import("./features/admin-panel/Admin"));
const MyOrdersPage = lazy(() => import("./features/orders/MyOrders"));
const SettingsPage = lazy(() => import("./features/settings/Settings"));
const LegalDoc = lazy(() => import("./features/legal/Legal"));

const ROUTE_TITLES: Record<string, DictKey> = {
  "/": "home",
  "/farm": "myFarm",
  "/advisor": "aiAgent",
  "/market": "market",
  "/services": "services",
  "/sell": "sellCrop",
  "/wallet": "wallet",
  "/orders": "myOrders",
  "/notifications": "notifications",
  "/admin": "admin",
  "/onboarding": "onboarding",
  "/login": "login",
  "/register": "register",
  "/reset": "resetTitle",
  "/settings": "settings",
  "/privacy": "privacyPolicy",
  "/terms": "termsOfService",
  "/account-deletion": "dataDeletionInfo",
};

/** Live connectivity state driven by navigator online/offline events. */
function useIsOnline(): boolean {
  const [online, setOnline] = useState(isOnline);
  useEffect(() => onOnlineStatusChange(setOnline), []);
  return online;
}

/** Pending offline mutation count for UI badges. */
function useQueuedCount(): number {
  const [count, setCount] = useState(0);
  useEffect(() => {
    let live = true;
    let unsubscribe: (() => void) | undefined;
    void loadQueue().then((oq) => {
      if (!live) return;
      setCount(oq.size());
      unsubscribe = oq.subscribe(setCount);
    });
    return () => {
      live = false;
      unsubscribe?.();
    };
  }, []);
  return count;
}

/** Authenticated users never see /login|/register — bounce back to where they came from. */
function ReverseGuard({ children }: { children: ReactNode }) {
  const { session } = useSession();
  const location = useLocation();
  if (!session) return <>{children}</>;
  const from = (location.state as { from?: string } | null)?.from;
  return <Navigate to={from && from !== "/login" && from !== "/register" ? from : "/"} replace />;
}

function PageFallback() {
  return (
    <div className="rounded-xl border border-surface-border bg-surface-card p-4 shadow-sm space-y-3">
      <Skeleton className="h-6 w-32" />
      <Skeleton className="h-20 w-full" />
      <Skeleton className="h-10 w-full" />
    </div>
  );
}

function NotFound() {
  // Public route: an anonymous visitor gets the language they chose on the public
  // screens rather than Bengali (same rule as the legal documents).
  const [lang] = usePublicLang();
  return (
    <main id="main" className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center px-4">
      {/* Heading + the way out, nothing else. The illustration and the "the address
          you are looking for…" sentence both restated the heading; a 404 is the
          one screen where the user wants a door, not an explanation. */}
      <div className="flex flex-col items-center gap-4 rounded-xl border border-surface-border bg-surface-card p-4 py-10 text-center shadow-sm">
        <h1 className="text-lg font-bold text-stone-800">{t("notFoundTitle", lang)}</h1>
        <Link to="/" className="inline-flex min-h-[44px] items-center rounded-button bg-action px-4 py-2 font-semibold text-white shadow-button hover:bg-action-hover">
          {t("backHome", lang)}
        </Link>
      </div>
    </main>
  );
}

function Shell({ children }: { children: ReactNode }) {
  const { session, dark, logout, setLang, toggleDark } = useSession();
  const location = useLocation();
  const online = useIsOnline();
  const queued = useQueuedCount();
  // Preserve the intended destination: the session hydrates asynchronously, so a
  // cold load of a deep link passes through /login — hand the path back so
  // ReverseGuard returns the user to where they were heading.
  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  const lang = session.lang;

  // `key` is the full phrase (page headings, document title). `navKey` is the
  // short form the bottom bar needs to fit six tabs on one line — see the note
  // above `navHome` in lib/i18n.ts for the measurements.
  const primaryNav: { to: string; key: Parameters<typeof t>[0]; navKey: Parameters<typeof t>[0]; icon: ReactNode }[] = [
    { to: "/", key: "home", navKey: "navHome", icon: <HomeIcon className="h-5 w-5" /> },
    { to: "/farm", key: "myFarm", navKey: "navFarm", icon: <Tractor className="h-5 w-5" /> },
    { to: "/advisor", key: "aiAgent", navKey: "navAdvisor", icon: <Bot className="h-5 w-5" /> },
    { to: "/market", key: "market", navKey: "navMarket", icon: <ShoppingCart className="h-5 w-5" /> },
    { to: "/wallet", key: "wallet", navKey: "navWallet", icon: <WalletIcon className="h-5 w-5" /> },
    { to: "/orders", key: "myOrders", navKey: "navOrders", icon: <Package className="h-5 w-5" /> },
  ];
  const secondaryNav: { to: string; key: Parameters<typeof t>[0]; icon: ReactNode }[] = [
    { to: "/services", key: "services", icon: <Wrench className="h-5 w-5" /> },
    { to: "/sell", key: "sellCrop", icon: <Coins className="h-5 w-5" /> },
    { to: "/notifications", key: "notifications", icon: <Bell className="h-5 w-5" /> },
  ];

  const bottomItems = primaryNav.map((n) => ({
    to: n.to,
    label: t(n.navKey, lang),
    icon: n.icon,
    badge: n.to === "/wallet" && queued > 0,
    badgeCount: n.to === "/wallet" ? queued : undefined,
    // What the dot MEANS. It used to be a hardcoded "new notifications" inside
    // the aria-hidden icon span: wrong text (this badge is the offline write
    // queue) and invisible to assistive technology, so the badge was colour-only.
    badgeLabel: n.to === "/wallet" && queued > 0 ? t("queuePendingBadge", lang, { n: queued }) : undefined,
  }));
  const sidebarItems = [...primaryNav, ...secondaryNav].map((n) => ({ to: n.to, label: t(n.key, lang), icon: n.icon }));

  return (
    <div className="agro-shell min-h-screen">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-[80] focus:min-h-[44px] focus:rounded-lg focus:bg-green-700 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600 focus-visible:ring-offset-2"
      >
        {t("skipToContent", lang)}
      </a>
      <header
        className="agro-header sticky top-0 z-10"
        // Android 15+ (targetSdk 35+) draws edge-to-edge: without the top inset
        // the sticky header renders underneath the status bar.
        style={{ paddingTop: "env(safe-area-inset-top)" }}
      >
        {/* `flex-wrap` + a non-shrinking brand. Measured defect: the brand was
            `min-w-0` inside a non-wrapping `justify-between` row, so it absorbed
            ALL of the control cluster's width pressure and `truncate` rendered a
            real ellipsis — "AgroBrid…" — at every width below 412px (390: 77/78,
            375: 73/78, 360: 69/78, 320: 59/78). The ellipsis was width, not
            leading: forcing `line-height:1` left the numbers identical. Wrapping
            is the same fix the cluster below already uses, and it makes the header
            SHORTER (108px vs 120px at 390) because the brand no longer steals a
            line's worth of width from the row. */}
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-3">
          <div className="flex shrink-0 items-center gap-2.5">
            <span aria-hidden className="h-8 w-8 overflow-hidden rounded-xl ring-1 ring-white/20">
              <img src="/brand/logo-mark.webp" alt="" className="h-full w-full object-cover" />
            </span>
            {/* Name only. The tagline that sat under it was the one piece of brand
                copy in the chrome: it said nothing about where the user is or what
                they can do here, and it was the first thing to wrap at 360px. The
                mark and the name are the identity.
                `leading-none` removed: at 15px this put the wordmark's 21px em box
                inside an 18.75px line box, with `truncate`'s `overflow:hidden` as
                the clip. At 3× DPR the ink measured 1px clear of the edge, so the
                old line box was not visibly cutting it — `leading-snug` (1.375)
                removes the hazard without changing the header's height budget
                (the 32px brand mark, not this line, sets that). */}
            <div className="truncate text-[15px] font-bold leading-snug text-white">{t("appName", lang)}</div>
          </div>
          {/* The control cluster wraps instead of overflowing. Measured defect
              (Quick Services report §8.2): at ≤320px, and at 125% text scaling
              on a 390px phone, this row extended past the viewport by 22px/8px
              because it was `shrink-0` with no wrap. Wrapping is the fix that
              needs no magic breakpoint: at every width where the controls fit
              (all normal phone cases) nothing changes, and where they cannot,
              they take a second line and the header grows — the header is
              padding-height (py-3), not a fixed h-*, so nothing clips. */}
          <div className="flex min-w-0 flex-wrap items-center justify-end gap-2">
            {/* Account & settings: profile edit, phone verification, policies,
 and the in-app account-deletion path Google Play requires.*/}
            <NavLink
              to="/settings"
              aria-label={t("settings", lang)}
              title={t("settings", lang)}
              className="inline-flex min-h-[44px] items-center rounded-lg border border-white/25 bg-white/10 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <SettingsIcon className="h-4 w-4" aria-hidden />
            </NavLink>
            {/* Dark/Light Mode Toggle — driven by session context (reactive)*/}
            <button
              type="button"
              aria-label={t("themeToggleAria", lang)}
              aria-pressed={dark}
              onClick={toggleDark}
              className="inline-flex min-h-[44px] items-center rounded-lg border border-white/25 bg-white/10 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              title={t("themeToggleAria", lang)}
            >
              {dark ? <Sun className="h-4 w-4" aria-hidden /> : <Moon className="h-4 w-4" aria-hidden />}
            </button>
            <button
              type="button"
              // The accessible name must START with the visible text (WCAG 2.5.3
              // Label in Name): the control reads "EN"/"বাং", and a name of
              // "Switch to English" alone left speech-input users unable to
              // activate it by the name they can see. Same fix as LangToggle.
              aria-label={`${t("langToggleButton", lang)} — ${t("langSwitchAria", lang)}`}
              onClick={() => setLang(otherLang(lang))}
              className="inline-flex min-h-[44px] items-center rounded-lg border border-white/25 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              {t("langToggleButton", lang)}
            </button>
            {/* Admin entry. One link, two presentations: below `sm` it is an icon
 carrying the accessible name, at `sm` and above the text label — the panel
 used to be unreachable by navigation on a phone, which is where this product
 actually ships. A single anchor keeps the element count stable for the shell's
 own guard spec. */}
            {(session.role === "ADMIN" || session.role === "SUPER_ADMIN") && (
              <NavLink
                to="/admin"
                aria-label={t("admin", lang)}
                title={t("admin", lang)}
                className="inline-flex min-h-[44px] items-center rounded-lg border border-white/30 bg-white/10 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:px-3"
              >
                <ShieldCheck className="h-4 w-4 sm:hidden" aria-hidden />
                <span className="hidden sm:inline">{t("admin", lang)}</span>
              </NavLink>
            )}
            <button onClick={logout} className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-white/25 bg-white/5 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">
              <LogOut className="h-4 w-4" aria-hidden /> {t("logout", lang)}
            </button>
          </div>
        </div>
      </header>
      <TopBar />
      {!online && (
        <m.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
          role="status"
          aria-live="polite"
          data-testid="offline-banner"
          className="border-b border-warning-border bg-warning-bg px-4 py-1.5 text-center text-xs font-semibold text-warning-text motion-reduce:transition-none"
        >
          <TriangleAlert className="mr-1 inline h-4 w-4" aria-hidden /> {t("offlineBanner", lang)}
          {/* No nested aria-live here: the banner is already `role="status"
              aria-live="polite"`, and a live region inside a live region can
              announce the queued count twice. */}
          {queued > 0 && <span className="ml-1">({queued})</span>}
        </m.div>
      )}
      <div className="mx-auto flex max-w-6xl">
        <Sidebar items={sidebarItems} ariaLabel={t("sidebarNavAria", lang)} />
        {/* The mobile bottom padding must clear the FIXED BottomNav, and the nav's
            height is not a constant: it is its 72px of content plus
            `env(safe-area-inset-bottom)`, sitting 12px above the viewport edge
            (ui.tsx BottomNav). A flat `pb-24` (96px) therefore only cleared it on
            a device with no inset — measured at 390×844 with CDP safe-area
            emulation: 12px hidden at a 24px inset, 36px at 48px, 52px at 64px,
            i.e. the last section of Home sat permanently behind the nav on every
            Android device with gesture navigation or a punch-hole bar. The
            padding now carries the same inset term as the nav, so the 12px of
            slack it has without an inset is kept at every inset. `md:` is
            unchanged: the nav is hidden from `md` up. */}
        <main
          id="main"
          tabIndex={-1}
          className="min-w-0 flex-1 px-4 py-5 pb-[calc(var(--shell-nav-offset)_+_1rem_+_env(safe-area-inset-bottom))] outline-none md:pb-5"
        >
          {children}
        </main>
      </div>
      <BottomNav items={bottomItems} ariaLabel={t("primaryNavAria", lang)} />
    </div>
  );
}

export default function App() {
  const { session, loading } = useSession();
  const location = useLocation();
  const lang: Lang = session?.lang ?? "bn";
  const [showSplash, setShowSplash] = useState(() => {
    if (typeof window !== "undefined" && (navigator as unknown as { webdriver?: boolean }).webdriver) return false;
    // Cold start only: once the splash has played this browser session, deep links
    // and reloads must not replay it (flag is set in onDone below).
    try {
      if (sessionStorage.getItem("agro_splash_done") === "1") return false;
    } catch {
      // ignore storage errors (private mode / quota)
    }
    return true;
  });

  // Offline mutation queue: flush at boot and whenever connectivity returns.
  useEffect(() => {
    wakeBackend(); // warm the idle-spun-down hosted API during splash/login
    let live = true;
    let unsubscribeOnline: (() => void) | undefined;
    void loadQueue().then((oq) => {
      if (!live) return;
      void oq.flushAll();
      unsubscribeOnline = onOnlineStatusChange((online) => {
        if (online) void oq.flushAll();
      });
    });
    return () => {
      live = false;
      unsubscribeOnline?.();
    };
  }, []);

  // Queued-change outcomes. A flush that saved work says so, once, with
  // the count; a dropped write still names which change was lost, and a
  // conflict-ish drop (409/422) reads as "needs your review" instead.
  // Enqueue stays one subscription only: the queue notifies through this
  // callback, and the window-event mirror that used to sit beside it made every
  // queued mutation raise the toast twice.
  const toast = useToast();
  useEffect(() => {
    let live = true;
    let unsubscribe: (() => void) | undefined;
    void loadQueue().then((oq) => {
      if (!live) return;
      unsubscribe = oq.onEnqueue(() => toast.info(t("offlineBanner", lang)));
    });
    return () => {
      live = false;
      unsubscribe?.();
    };
  }, [toast, lang]);
  useEffect(() => {
    let live = true;
    let unsubscribe: (() => void) | undefined;
    void loadQueue().then((oq) => {
      if (!live) return;
      unsubscribe = oq.onSync((count) => toast.success(oq.syncToastMessage(count, lang)));
    });
    return () => {
      live = false;
      unsubscribe?.();
    };
  }, [toast, lang]);

  // Permanent queue drop: the server refused the queued change for
  // good and the queue discarded it — the user hears which change was lost
  // instead of the failure staying in console.warn.
  useEffect(() => {
    let live = true;
    let unsubscribe: (() => void) | undefined;
    void loadQueue().then((oq) => {
      if (!live) return;
      unsubscribe = oq.onDrop((entry, _status, outcome) => toast.error(oq.dropToastMessage(entry, outcome, lang)));
    });
    return () => {
      live = false;
      unsubscribe?.();
    };
  }, [toast, lang]);

  // Queue persistence failure: private-mode/quota storage rejects the write and
  // the queued change survives only in this tab's memory. Say so at once —
  // finding out after the reload that closed the app is how work is lost twice.
  useEffect(() => {
    let live = true;
    let unsubscribe: (() => void) | undefined;
    void loadQueue().then((oq) => {
      if (!live) return;
      unsubscribe = oq.onStorageError(() => toast.error(t("queueStorageFailed", lang)));
    });
    return () => {
      live = false;
      unsubscribe?.();
    };
  }, [toast, lang]);

  // Route-view analytics + bilingual document.title + move focus to main on navigation.
  useEffect(() => {
    track("route_view", { path: location.pathname });
    const key = ROUTE_TITLES[location.pathname];
    // A route without a table entry (the 404, a legal document) is named by the
    // product alone — the tagline that used to follow it here duplicated the
    // visible header and added nothing a window list can act on.
    document.title = key ? `${t(key, lang)} · ${t("appName", lang)}` : t("appName", lang);
    // Move focus to the main landmark so screen-reader users land on page content.
    const mainEl = document.getElementById("main");
    if (mainEl && document.activeElement !== mainEl) {
      (mainEl as HTMLElement).focus();
    }
  }, [location.pathname, lang]);

  const splashOverlay = showSplash ? (
    <Splash
      onDone={() => {
        setShowSplash(false);
        try {
          sessionStorage.setItem("agro_splash_done", "1");
        } catch {
          // ignore storage errors (private mode / quota)
        }
      }}
    />
  ) : null;

  if (loading && !showSplash) {
    return <div className="flex min-h-screen items-center justify-center text-green-700">{t("loading", lang)}</div>;
  }

  return (
    // Primitive-owned copy (the error banner's copy button, a dialog's close
    // label) follows the session language from here, so a screen that does not
    // pass a label no longer shows English chrome on a Bengali page.
    <UiLangProvider lang={lang}>
      {splashOverlay}
      <Routes>
        <Route path="/login" element={<ReverseGuard><PageTransition><Login /></PageTransition></ReverseGuard>} />
        <Route path="/register" element={<ReverseGuard><Suspense fallback={<PageFallback />}><PageTransition><Register /></PageTransition></Suspense></ReverseGuard>} />
        <Route path="/reset" element={<ReverseGuard><Suspense fallback={<PageFallback />}><PageTransition><Reset /></PageTransition></Suspense></ReverseGuard>} />
        <Route path="/" element={<Shell><ErrorBoundary key={location.pathname} lang={lang}><Suspense fallback={<PageFallback />}><PageTransition><Home /></PageTransition></Suspense></ErrorBoundary></Shell>} />
        <Route path="/farm" element={<Shell><ErrorBoundary key={location.pathname} lang={lang}><Suspense fallback={<PageFallback />}><PageTransition><MyFarm /></PageTransition></Suspense></ErrorBoundary></Shell>} />
        <Route path="/advisor" element={<Shell><ErrorBoundary key={location.pathname} lang={lang}><Suspense fallback={<PageFallback />}><PageTransition><Advisor /></PageTransition></Suspense></ErrorBoundary></Shell>} />
        <Route path="/market" element={<Shell><ErrorBoundary key={location.pathname} lang={lang}><Suspense fallback={<PageFallback />}><PageTransition><Market /></PageTransition></Suspense></ErrorBoundary></Shell>} />
        <Route path="/services" element={<Shell><ErrorBoundary key={location.pathname} lang={lang}><Suspense fallback={<PageFallback />}><PageTransition><Services /></PageTransition></Suspense></ErrorBoundary></Shell>} />
        <Route path="/sell" element={<Shell><ErrorBoundary key={location.pathname} lang={lang}><Suspense fallback={<PageFallback />}><PageTransition><SellCrop /></PageTransition></Suspense></ErrorBoundary></Shell>} />
        <Route path="/wallet" element={<Shell><ErrorBoundary key={location.pathname} lang={lang}><Suspense fallback={<PageFallback />}><PageTransition><WalletPage /></PageTransition></Suspense></ErrorBoundary></Shell>} />
        <Route path="/notifications" element={<Shell><ErrorBoundary key={location.pathname} lang={lang}><Suspense fallback={<PageFallback />}><PageTransition><Notifications /></PageTransition></Suspense></ErrorBoundary></Shell>} />
        <Route path="/orders" element={<Shell><ErrorBoundary key={location.pathname} lang={lang}><Suspense fallback={<PageFallback />}><PageTransition><MyOrdersPage /></PageTransition></Suspense></ErrorBoundary></Shell>} />
        <Route path="/admin" element={<Shell><ErrorBoundary key={location.pathname} lang={lang}><Suspense fallback={<PageFallback />}><PageTransition><AdminPanel /></PageTransition></Suspense></ErrorBoundary></Shell>} />
        <Route path="/onboarding" element={<Shell><ErrorBoundary key={location.pathname} lang={lang}><Suspense fallback={<PageFallback />}><PageTransition><Onboarding /></PageTransition></Suspense></ErrorBoundary></Shell>} />
        <Route path="/settings" element={<Shell><ErrorBoundary key={location.pathname} lang={lang}><Suspense fallback={<PageFallback />}><PageTransition><SettingsPage /></PageTransition></Suspense></ErrorBoundary></Shell>} />
        {/* Public legal pages: must be reachable without an account (Play requires a
 public privacy-policy URL and a public data-deletion URL). Paths come from
 LEGAL_ROUTES — the same table the document switcher links from — so a chip
 cannot point at a path that was never mounted here.*/}
        {LEGAL_ROUTES.map((doc) => (
          <Route key={doc.id} path={doc.path} element={<Suspense fallback={<PageFallback />}><LegalDoc docId={doc.id} /></Suspense>} />
        ))}
        <Route path="*" element={<NotFound />} />
      </Routes>
    </UiLangProvider>
  );
}
