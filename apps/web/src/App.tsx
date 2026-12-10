import { lazy, Suspense, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { Bell, Bot, Coins, Home as HomeIcon, Package, ShoppingCart, Tractor, TriangleAlert, Wallet as WalletIcon, Wrench } from "lucide-react";
import { Link, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { useSession } from "./lib/session";
import { t } from "./lib/i18n";
import type { DictKey, Lang } from "./lib/i18n";
import { usePublicLang } from "./lib/publicLanguage";
import { isOnline, onOnlineStatusChange, wakeBackend } from "./lib/api";
import { flushAll, onDrop as onQueueDrop, onSync as onQueueSync, onStorageError as onQueueStorageError, dropToastMessage, syncToastMessage, size as queuedMutations, subscribe as subscribeQueue } from "./lib/offlineQueue";
import { track } from "./lib/analytics";
import { BottomNav, Sidebar, Skeleton, Spinner, UiLangProvider, useConfirm, useToast } from "./components/ui";
import { formatNumber } from "./lib/format";
import type { SidebarItem } from "./components/ui";
import { AppHeader } from "./components/AppHeader";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { PageTransition } from "./components/PageTransition";
import { TopBar } from "./components/TopBar";
import { Splash } from "./components/Splash";
import { onEnqueue as onOfflineEnqueue } from "./lib/offlineQueue";
// `m` (not `motion`): the animation features are provided once at the root via
// LazyMotion in main.tsx, which keeps the full motion component — gestures,
// drag, layout projection — out of the initial bundle. Same component, same
// animations; see the bundle note in main.tsx.
import { m } from "framer-motion";
import { motionTokens } from "./lib/motion";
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
  const [count, setCount] = useState(queuedMutations());
  useEffect(() => subscribeQueue(setCount), []);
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

/** Suspense fallback while a route chunk loads: the real progress bar plus a
 *  skeleton shaped like a page header and two cards. */
function PageFallback({ lang = "bn" }: { lang?: Lang }) {
  return (
    <div className="space-y-4" aria-busy="true">
      <TopBar label={t("pageLoading", lang)} />
      <Skeleton className="h-8 w-44" />
      <Skeleton className="h-36 w-full rounded-card" />
      <div className="grid gap-4 sm:grid-cols-2">
        <Skeleton className="h-28 w-full rounded-card" />
        <Skeleton className="h-28 w-full rounded-card" />
      </div>
    </div>
  );
}

function NotFound() {
  // Public route: an anonymous visitor gets the language they chose on the
  // public screens. Heading plus the way out — a 404 is a door, not an essay.
  const [lang] = usePublicLang();
  return (
    <main id="main" className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center px-4">
      <div className="flex w-full flex-col items-center gap-5 rounded-card border border-surface-border bg-surface-card px-6 py-12 text-center">
        <span aria-hidden className="text-5xl font-semibold tabular-nums tracking-[var(--tracking-display)] text-stone-300">404</span>
        <h1 className="h2 text-stone-900">{t("notFoundTitle", lang)}</h1>
        <Link to="/" className="inline-flex min-h-[44px] items-center rounded-button bg-action px-5 py-2 text-sm font-semibold text-white hover:bg-action-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-color)] focus-visible:ring-offset-2">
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
  const confirm = useConfirm();
  // Preserve the intended destination: the session hydrates asynchronously, so a
  // cold load of a deep link passes through /login — hand the path back so
  // ReverseGuard returns the user to where they were heading.
  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  const lang = session.lang;

  // Logout purges the offline queue (it belongs to this session), so unsent
  // cart, order and farm-record changes would vanish silently. Say so first,
  // with staying signed in as the safe default (FE-02).
  async function confirmLogout() {
    if (queued > 0) {
      const discard = await confirm({
        title: t("logoutUnsyncedTitle", lang),
        body: t("logoutUnsyncedBody", lang, { n: formatNumber(queued, lang) }),
        confirmLabel: t("logoutDiscardConfirm", lang),
        cancelLabel: t("logoutStaySignedIn", lang),
        danger: true,
      });
      if (!discard) return;
    }
    logout();
  }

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
  }));
  // The rail groups destinations by job: running the farm, trading and money,
  // and the account. Same nine destinations as before, in task order.
  const byPath = new Map([...primaryNav, ...secondaryNav].map((n) => [n.to, n]));
  const groups: { label: string; paths: string[] }[] = [
    { label: t("navGroupFarming", lang), paths: ["/", "/farm", "/advisor", "/services"] },
    { label: t("navGroupTrade", lang), paths: ["/market", "/sell", "/orders", "/wallet"] },
    { label: t("navGroupAccount", lang), paths: ["/notifications"] },
  ];
  const sidebarItems: SidebarItem[] = groups.flatMap((g) =>
    g.paths.map((p, i) => {
      const n = byPath.get(p)!;
      return { to: n.to, label: t(n.key, lang), icon: n.icon, group: i === 0 ? g.label : undefined };
    })
  );

  return (
    <div className="agro-shell min-h-screen">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-[80] focus:min-h-[44px] focus:rounded-lg focus:bg-action focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-color)] focus-visible:ring-offset-2"
      >
        {t("skipToContent", lang)}
      </a>
      <AppHeader
        lang={lang}
        fullName={session.fullName}
        role={session.role}
        dark={dark}
        onToggleDark={toggleDark}
        onSetLang={setLang}
        onLogout={() => void confirmLogout()}
        pendingSync={queued}
      />
      {!online && (
        <m.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: motionTokens.duration.normal, ease: motionTokens.ease.enter }}
          role="status"
          aria-live="polite"
          data-testid="offline-banner"
          className="flex items-center justify-center gap-1.5 border-b border-warning-border bg-warning-bg px-4 py-2 text-center text-xs font-semibold text-warning-text motion-reduce:transition-none"
        >
          <TriangleAlert className="h-4 w-4 shrink-0" aria-hidden /> {t("offlineBanner", lang)}
          {/* Plain span, not a nested live region: the banner already is one. */}
          {queued > 0 && <span>({formatNumber(queued, lang)})</span>}
        </m.div>
      )}
      <div className="mx-auto flex max-w-7xl">
        <Sidebar items={sidebarItems} ariaLabel={t("sidebarNavAria", lang)} />
        {/* Bottom padding clears the fixed bottom bar: its height token plus the
            device inset (the bar adds the same inset), plus 1rem of air. */}
        <main
          id="main"
          tabIndex={-1}
          className="min-w-0 flex-1 px-4 py-5 pb-[calc(var(--shell-nav-offset)_+_1rem_+_env(safe-area-inset-bottom))] outline-none sm:px-6 md:pb-10 md:pt-7 lg:px-8"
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
    void flushAll();
    return onOnlineStatusChange((online) => {
      if (online) void flushAll();
    });
  }, []);

  // Queued-change outcomes. A flush that saved work says so, once, with
  // the count; a dropped write still names which change was lost, and a
  // conflict-ish drop (409/422) reads as "needs your review" instead.
  // Enqueue stays one subscription only: the queue notifies through this
  // callback, and the window-event mirror that used to sit beside it made every
  // queued mutation raise the toast twice.
  const toast = useToast();
  useEffect(() => onOfflineEnqueue(() => toast.info(t("offlineBanner", lang))), [toast, lang]);
  useEffect(() => onQueueSync((count) => toast.success(syncToastMessage(count, lang))), [toast, lang]);

  // Permanent queue drop: the server refused the queued change for
  // good and the queue discarded it — the user hears which change was lost
  // instead of the failure staying in console.warn.
  useEffect(
    () => onQueueDrop((entry, _status, outcome) => toast.error(dropToastMessage(entry, outcome, lang))),
    [toast, lang]
  );

  // Queue persistence failure: private-mode/quota storage rejects the write and
  // the queued change survives only in this tab's memory. Say so at once —
  // finding out after the reload that closed the app is how work is lost twice.
  useEffect(
    () => onQueueStorageError(() => toast.error(t("queueStorageFailed", lang))),
    [toast, lang]
  );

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
    return (
      <div className="flex min-h-screen items-center justify-center gap-2 text-sm font-medium text-stone-600" role="status">
        <Spinner className="h-5 w-5 text-brand-600" />
        {t("loading", lang)}
      </div>
    );
  }

  return (
    // Primitive-owned copy (the error banner's copy button, a dialog's close
    // label) follows the session language from here, so a screen that does not
    // pass a label no longer shows English chrome on a Bengali page.
    <UiLangProvider lang={lang}>
      {splashOverlay}
      <Routes>
        <Route path="/login" element={<ReverseGuard><PageTransition><Login /></PageTransition></ReverseGuard>} />
        <Route path="/register" element={<ReverseGuard><Suspense fallback={<PageFallback lang={lang} />}><PageTransition><Register /></PageTransition></Suspense></ReverseGuard>} />
        <Route path="/reset" element={<ReverseGuard><Suspense fallback={<PageFallback lang={lang} />}><PageTransition><Reset /></PageTransition></Suspense></ReverseGuard>} />
        <Route path="/" element={<Shell><ErrorBoundary key={location.pathname} lang={lang}><Suspense fallback={<PageFallback lang={lang} />}><PageTransition><Home /></PageTransition></Suspense></ErrorBoundary></Shell>} />
        <Route path="/farm" element={<Shell><ErrorBoundary key={location.pathname} lang={lang}><Suspense fallback={<PageFallback lang={lang} />}><PageTransition><MyFarm /></PageTransition></Suspense></ErrorBoundary></Shell>} />
        <Route path="/advisor" element={<Shell><ErrorBoundary key={location.pathname} lang={lang}><Suspense fallback={<PageFallback lang={lang} />}><PageTransition><Advisor /></PageTransition></Suspense></ErrorBoundary></Shell>} />
        <Route path="/market" element={<Shell><ErrorBoundary key={location.pathname} lang={lang}><Suspense fallback={<PageFallback lang={lang} />}><PageTransition><Market /></PageTransition></Suspense></ErrorBoundary></Shell>} />
        <Route path="/services" element={<Shell><ErrorBoundary key={location.pathname} lang={lang}><Suspense fallback={<PageFallback lang={lang} />}><PageTransition><Services /></PageTransition></Suspense></ErrorBoundary></Shell>} />
        <Route path="/sell" element={<Shell><ErrorBoundary key={location.pathname} lang={lang}><Suspense fallback={<PageFallback lang={lang} />}><PageTransition><SellCrop /></PageTransition></Suspense></ErrorBoundary></Shell>} />
        <Route path="/wallet" element={<Shell><ErrorBoundary key={location.pathname} lang={lang}><Suspense fallback={<PageFallback lang={lang} />}><PageTransition><WalletPage /></PageTransition></Suspense></ErrorBoundary></Shell>} />
        <Route path="/notifications" element={<Shell><ErrorBoundary key={location.pathname} lang={lang}><Suspense fallback={<PageFallback lang={lang} />}><PageTransition><Notifications /></PageTransition></Suspense></ErrorBoundary></Shell>} />
        <Route path="/orders" element={<Shell><ErrorBoundary key={location.pathname} lang={lang}><Suspense fallback={<PageFallback lang={lang} />}><PageTransition><MyOrdersPage /></PageTransition></Suspense></ErrorBoundary></Shell>} />
        <Route path="/admin" element={<Shell><ErrorBoundary key={location.pathname} lang={lang}><Suspense fallback={<PageFallback lang={lang} />}><PageTransition><AdminPanel /></PageTransition></Suspense></ErrorBoundary></Shell>} />
        <Route path="/onboarding" element={<Shell><ErrorBoundary key={location.pathname} lang={lang}><Suspense fallback={<PageFallback lang={lang} />}><PageTransition><Onboarding /></PageTransition></Suspense></ErrorBoundary></Shell>} />
        <Route path="/settings" element={<Shell><ErrorBoundary key={location.pathname} lang={lang}><Suspense fallback={<PageFallback lang={lang} />}><PageTransition><SettingsPage /></PageTransition></Suspense></ErrorBoundary></Shell>} />
        {/* Public legal pages: must be reachable without an account (Play requires a
 public privacy-policy URL and a public data-deletion URL). Paths come from
 LEGAL_ROUTES — the same table the document switcher links from — so a chip
 cannot point at a path that was never mounted here.*/}
        {LEGAL_ROUTES.map((doc) => (
          <Route key={doc.id} path={doc.path} element={<Suspense fallback={<PageFallback lang={lang} />}><LegalDoc docId={doc.id} /></Suspense>} />
        ))}
        <Route path="*" element={<NotFound />} />
      </Routes>
    </UiLangProvider>
  );
}
