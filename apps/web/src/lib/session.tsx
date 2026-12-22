import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { api, ApiError, hasPlausibleSession, logoutViaSessionCookie, refreshAccessToken, setUnauthorizedHandler } from "./api";
import { broadcastLogout, clearTokens as smClearTokens, getTokens, onChange } from "./sessionManager";
import { track } from "./analytics";
import { t } from "./i18n";
import { useToast } from "../components/ui";

export interface Session {
  userId: string;
  fullName: string;
  role: string;
  lang: "bn" | "en";
  /** Profile district, used to localise weather advice (null until the user sets one). */
  district: string | null;
}

interface Ctx {
  session: Session | null;
  loading: boolean;
  dark: boolean;
  refresh: () => Promise<void>;
  logout: () => void;
  /**
   * Ends the local session WITHOUT calling the server (no /auth/logout).
   * Used after self-deletion: the account is gone, its tokens are already
   * revoked server-side, and asking the deleted credential to log itself out
   * produced a 401 that the transport reported as "session expired" — a
   * misleading toast on the very screen where the user just deleted the
   * account (found by the live acceptance run 2026-10-19).
   */
  endSession: () => void;
  setLang: (l: "bn" | "en") => void;
  toggleDark: () => void;
}

const SessionCtx = createContext<Ctx>({ session: null, loading: true, dark: false, refresh: async () => {}, logout: () => {}, endSession: () => {}, setLang: () => {}, toggleDark: () => {} });

/** Apply the theme to <html> + browser chrome colors. Single source of truth
 *  for the DOM side-effects so React and the index.html boot script agree. */
export function applyTheme(dark: boolean) {
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  const meta = document.querySelector('meta[name="theme-color"]');
  // Literal on purpose: the browser reads <meta name="theme-color"> before any
  // stylesheet resolves, so var(--color-…) would be ignored and the address bar
  // would keep the wrong green. Values mirror --color-header (light) and
  // --color-splash-from (dark) in tokens.css; preflight.mjs allowlists this one
  // site for the raw-hex scan.
  if (meta) meta.setAttribute("content", dark ? "#0b2b1a" : "#166534");
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [dark, setDark] = useState<boolean>(() => {
    if (typeof document === "undefined") return false;
    return document.documentElement.dataset.theme === "dark";
  });
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  // Dark mode — the boot script in index.html already set data-theme before
  // React mounted; keep the context state and browser-chrome colors in sync
  // and follow live OS preference changes while the user has no explicit choice.
  //
  // The paint is keyed on `dark`, not run once on mount. It used to run once
  // with the listener calling only setDark, so when the OS flipped light→dark the
  // icon and aria-pressed moved while html[data-theme] stayed light: the control
  // reported the opposite of the theme actually painted. The suppression that
  // hid it (`eslint-disable exhaustive-deps` on an empty deps array) was
  // load-bearing, so re-running the effect — which reapplies the theme and
  // re-binds the listener — is the fix, not a workaround.
  useEffect(() => {
    applyTheme(dark);
    const mq = typeof window.matchMedia === "function" ? window.matchMedia("(prefers-color-scheme: dark)") : null;
    const onChange = (e: MediaQueryListEvent) => {
      let stored: string | null = null;
      try {
        stored = localStorage.getItem("agro_dark_mode");
      } catch {
        /* ignore */
      }
      if (stored !== null) return; // explicit user choice wins over OS changes
      setDark(e.matches);
    };
    mq?.addEventListener?.("change", onChange);
    return () => mq?.removeEventListener?.("change", onChange);
  }, [dark]);

  const refresh = useCallback(async () => {
    if (!getTokens().accessToken) {
      // SEC-02: tokens no longer persist across reloads. A plausible session
      // (the per-tab fallback mirror, or the readable half of the session-
      // cookie pair) mints an access token from /auth/refresh before the
      // /auth/me restore below; a guest boots with no auth call at all,
      // exactly as before.
      if (hasPlausibleSession() && (await refreshAccessToken())) {
        // fall through to the restore with the freshly minted access token
      } else {
        setSession(null);
        setLoading(false);
        return;
      }
    }
    // A boot-time network failure or transient 5xx must NOT destroy valid
    // tokens — that would log an offline user out and defeat the offline
    // story. Only a definitive 401 (the api layer already did its refresh
    // attempt) clears the session. The api layer retries GETs on network
    // errors and 5xx before we ever see the throw.
    try {
      const me = await api<{ id: string; fullName: string; role: string; langPref: "bn" | "en"; farmerProfile?: { district?: string | null } | null }>("GET", "/auth/me");
      setSession({ userId: me.id, fullName: me.fullName, role: me.role, lang: me.langPref, district: me.farmerProfile?.district?.trim() || null });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        smClearTokens();
      }
      setSession(null); // tokens survive network failures; session restores next boot
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Final-401 hook from the http layer: clear session, notify, send to /login
  // keeping the current path so login can return the user.
  useEffect(() => {
    setUnauthorizedHandler(() => {
      smClearTokens();
      setSession(null);
      track("session_expired");
      toast.error(t("sessionExpired", session?.lang ?? "bn"));
      if (location.pathname !== "/login" && location.pathname !== "/register") {
        navigate("/login", { replace: true, state: { from: location.pathname + location.search } });
      }
    });
    return () => setUnauthorizedHandler(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname, location.search, session?.lang]);

  // Cross-tab sign-out. `logout()` broadcasts, and the session manager's
  // storage/BroadcastChannel listeners clear its mirrors in every other tab —
  // but React state is not part of that mirror, so this tab kept rendering the
  // signed-in app (shell, wallet, farm data) for a session that no longer
  // existed anywhere else. Adopting the manager's cleared state signs the tab
  // out through the normal guard rather than on the next 401.
  useEffect(
    () =>
      onChange(({ tokens }) => {
        if (!tokens.accessToken) {
          // Another tab changed the session. If this tab holds no token but
          // the cookie pair is alive (login in the other tab), restore from
          // it; after a logout the server has cleared the cookies, so the
          // restore attempt simply lands signed-out.
          if (hasPlausibleSession()) {
            void refresh();
          } else {
            setSession((current) => (current ? null : current));
          }
        }
      }),
    [refresh]
  );

  // Keep <html lang> in sync with the active UI language.
  useEffect(() => {
    document.documentElement.lang = session?.lang === "en" ? "en" : "bn";
  }, [session?.lang]);

  const logout = useCallback(() => {
    // The refresh token MUST reach the server or the server-side row stays
    // valid for its full 7-day TTL (a copied token kept minting access tokens
    // after the user had logged out — measured on the running stack; the API
    // test suite asserts the revocation contract). SEC-02 layering: the
    // per-tab mirror rides the body when present (every browser), and the
    // HttpOnly session cookie backs the rare case where the mirror is empty
    // but the cookie still names the session.
    const { refreshToken } = getTokens();
    if (refreshToken) {
      void api("POST", "/auth/logout", { refreshToken }).catch(() => undefined);
    } else {
      logoutViaSessionCookie();
    }
    // broadcastLogout, not clearTokens: signing out is an intent that applies to
    // every tab on this device, and only the broadcast tells the others.
    broadcastLogout();
    setSession(null);
  }, []);

  const endSession = useCallback(() => {
    // Also a broadcast: the account is gone, so every tab on this device must
    // stop rendering it. No server call — see the docblock above.
    broadcastLogout();
    setSession(null);
  }, []);

  const setLang = useCallback(async (l: "bn" | "en") => {
    setSession((s) => (s ? { ...s, lang: l } : s));
    document.documentElement.lang = l;
    track("language_switch", { to: l });
    try {
      await api("PATCH", "/auth/me", { langPref: l });
    } catch {
      /* keep UI language even if persist fails */
    }
  }, []);

  const toggleDark = useCallback(() => {
    setDark((prev) => {
      const next = !prev;
      document.documentElement.classList.add("theme-transition");
      applyTheme(next);
      window.setTimeout(() => document.documentElement.classList.remove("theme-transition"), 300);
      try {
        localStorage.setItem("agro_dark_mode", next ? "true" : "false");
      } catch {
        /* ignore storage errors */
      }
      track("dark_mode_toggle", { mode: next ? "dark" : "light" });
      return next;
    });
  }, []);

  /**
   * Memoised context value. It was rebuilt on every provider render — including
   * renders caused by state this context does not expose — so every consumer of
   * useSession re-rendered with it (the whole shell on each toast, every
   * useResource subscriber on each queued-mutation tick). The handlers are
   * useCallback-stable, so the memo now actually holds between those renders.
   */
  const value = useMemo<Ctx>(
    () => ({ session, loading, dark, refresh, logout, endSession, setLang, toggleDark }),
    [session, loading, dark, refresh, logout, endSession, setLang, toggleDark]
  );

  return <SessionCtx.Provider value={value}>{children}</SessionCtx.Provider>;
}

export function useSession() {
  return useContext(SessionCtx);
}
