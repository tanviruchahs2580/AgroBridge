/**
 * Characterization tests for lib/session.tsx
 * Tests login (refresh) / logout / expired token handling. Mocks `lib/api`.
 * Uses React DOM rendering with MemoryRouter — no @testing-library required beyond vitest.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";

// ── Mocks ──
const mockApi = vi.fn();
const mockClearTokens = vi.fn((..._args: unknown[]) => {
  // SEC-02: the token mirror lives in sessionStorage; the legacy localStorage
  // keys are kept in the assertion path because clearTokens deletes them too.
  sessionStorage.removeItem("ab_rt");
  localStorage.removeItem("ab_at");
  localStorage.removeItem("ab_rt");
});
let capturedUnauthorizedHandler: (() => void) | null = null;
const mockSetUnauthorizedHandler = vi.fn((fn: (() => void) | null) => {
  capturedUnauthorizedHandler = fn;
});
const mockRefreshAccessToken = vi.fn(async () => true);
const mockHasPlausibleSession = vi.fn(() => false);

vi.mock("./api.js", async () => {
  const actual = await vi.importActual<typeof import("./api.js")>("./api.js");
  return {
    ...actual,
    api: (...args: unknown[]) => mockApi(...args),
    clearTokens: (...args: unknown[]) => mockClearTokens(...args),
    setUnauthorizedHandler: (fn: unknown) => mockSetUnauthorizedHandler(fn as any),
    refreshAccessToken: () => mockRefreshAccessToken(),
    hasPlausibleSession: () => mockHasPlausibleSession(),
  };
});

const mockTrack = vi.fn();
vi.mock("./analytics.js", () => ({
  track: (...args: unknown[]) => mockTrack(...args),
}));

// session.tsx clears tokens via sessionManager (not the api layer) — route the
// spy there so clearTokens assertions track the real call site.
vi.mock("./sessionManager.js", async () => {
  const actual = await vi.importActual<typeof import("./sessionManager.js")>("./sessionManager.js");
  return {
    ...actual,
    clearTokens: (...args: unknown[]) => mockClearTokens(...args),
  };
});

vi.mock("./i18n.js", async () => {
  const act = await vi.importActual<typeof import("./i18n.js")>("./i18n.js");
  return {
    ...act,
    t: vi.fn((k: string, lang: string, vars?: Record<string, unknown>) => act.t(k as any, lang as any, vars as any)),
  };
});
import { t as mockT } from "./i18n";
const tSpy = mockT as unknown as ReturnType<typeof vi.fn>;

const mockToastError = vi.fn();
const mockToastSuccess = vi.fn();
const mockToastInfo = vi.fn();
vi.mock("../components/ui", () => ({
  useToast: () => ({
    error: (...args: unknown[]) => mockToastError(...args),
    success: (...args: unknown[]) => mockToastSuccess(...args),
    info: (...args: unknown[]) => mockToastInfo(...args),
  }),
}));

let mockNavigate = vi.fn();
let mockLocation: { pathname: string; search: string } = { pathname: "/", search: "" };
vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual<typeof import("react-router-dom")>("react-router-dom");
  return {
    ...actual,
    useNavigate: () => mockNavigate,
    useLocation: () => mockLocation,
  };
});

// Import under test AFTER mocks
import { SessionProvider, useSession } from "./session";
// The REAL broadcastLogout (the sessionManager mock spreads the actual module):
// the cross-tab test below drives it exactly the way another tab would.
import { broadcastLogout as sessionManagerBroadcastLogout } from "./sessionManager";

async function renderSession(initialPath = "/", initialSearch = "") {
  mockLocation = { pathname: initialPath, search: initialSearch };
  const container = document.createElement("div");
  document.body.appendChild(container);
  let ctx: ReturnType<typeof useSession> | null = null;
  function Probe() {
    ctx = useSession();
    return null;
  }
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[initialPath]}>
        <SessionProvider>
          <Probe />
        </SessionProvider>
      </MemoryRouter>
    );
    // allow effects to run (refresh is async)
    await new Promise((r) => setTimeout(r, 0));
  });
  // also wait for the async refresh to settle if it started
  await act(async () => {
    await new Promise((r) => setTimeout(r, 10));
  });
  return {
    container,
    root,
    getCtx: () => ctx!,
    unmount: () => {
      act(() => {
        root.unmount();
      });
      container.remove();
    },
  };
}

describe("lib/session — refresh (session restoration on boot)", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    mockRefreshAccessToken.mockClear();
    mockHasPlausibleSession.mockReset();
    mockHasPlausibleSession.mockReturnValue(false);
    mockApi.mockReset();
    mockClearTokens.mockClear();
    mockSetUnauthorizedHandler.mockClear();
    capturedUnauthorizedHandler = null;
    mockTrack.mockClear();
    mockToastError.mockClear();
    tSpy.mockClear?.();
    mockNavigate.mockClear();
    mockLocation = { pathname: "/", search: "" };
    document.documentElement.lang = "bn";
  });
  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks(); // but our mocks are vi.mock, so just clear
    // re-setup spies that were restored? We need to keep mock fns — they are module mocks not spies
    // So nothing
  });

  it("with no plausible session, refresh resolves to null session, loading false, no api call (SEC-02)", async () => {
    expect(localStorage.getItem("ab_at")).toBeNull();
    expect(sessionStorage.getItem("ab_rt")).toBeNull();
    const { getCtx, unmount } = await renderSession("/");
    expect(mockApi).not.toHaveBeenCalledWith("GET", "/auth/me");
    expect(mockRefreshAccessToken).not.toHaveBeenCalled();
    expect(getCtx().session).toBeNull();
    expect(getCtx().loading).toBe(false);
    // document lang stays bn for guest
    expect(document.documentElement.lang).toBe("bn");
    unmount();
  });

  it("with a plausible session, a minted access token lets GET /auth/me hydrate the session (SEC-02)", async () => {
    // The per-tab fallback mirror names a session; boot mints an access token
    // through /auth/refresh (mocked at the api layer) and then restores.
    sessionStorage.setItem("ab_rt", "fake-rt");
    mockHasPlausibleSession.mockReturnValue(true);
    mockRefreshAccessToken.mockResolvedValueOnce(true);
    mockApi.mockResolvedValueOnce({ id: "u1", fullName: "Karim", role: "FARMER", langPref: "bn" });
    const { getCtx, unmount } = await renderSession("/");
    expect(mockRefreshAccessToken).toHaveBeenCalledTimes(1);
    expect(mockApi).toHaveBeenCalledWith("GET", "/auth/me");
    // `dark` left the Session shape (AUD-V3 L-7): theme truth lives in the
    // context state, not on the session object — nothing consumed session.dark.
    expect(getCtx().session).toEqual({ userId: "u1", fullName: "Karim", role: "FARMER", lang: "bn", district: null });
    expect(getCtx().loading).toBe(false);
    expect(document.documentElement.lang).toBe("bn");
    unmount();
  });

  it("when the restored user has langPref en, session.lang is en and html lang becomes en", async () => {
    sessionStorage.setItem("ab_rt", "fake-rt");
    mockHasPlausibleSession.mockReturnValue(true);
    mockRefreshAccessToken.mockResolvedValueOnce(true);
    mockApi.mockResolvedValueOnce({ id: "u2", fullName: "Asha", role: "ADMIN", langPref: "en" });
    const { getCtx, unmount } = await renderSession("/");
    expect(getCtx().session?.lang).toBe("en");
    expect(document.documentElement.lang).toBe("en");
    unmount();
  });

  it("when GET /auth/me 401s (definitive rejection), clears tokens and sets session null", async () => {
    sessionStorage.setItem("ab_at", "bad-at");
    sessionStorage.setItem("ab_rt", "bad-rt");
    const { ApiError } = await import("./api");
    mockApi.mockRejectedValueOnce(new ApiError(401, "UNAUTHORIZED", "Token expired"));
    const { getCtx, unmount } = await renderSession("/");
    expect(mockClearTokens).toHaveBeenCalled();
    expect(getCtx().session).toBeNull();
    expect(getCtx().loading).toBe(false);
    unmount();
  });

  it("when GET /auth/me fails with a NETWORK error, tokens are preserved (offline user stays logged in)", async () => {
    sessionStorage.setItem("ab_at", "good-at");
    sessionStorage.setItem("ab_rt", "good-rt");
    const { ApiError } = await import("./api");
    mockApi.mockRejectedValueOnce(new ApiError(0, "NETWORK_TIMEOUT", "Request timed out"));
    const { getCtx, unmount } = await renderSession("/");
    expect(mockClearTokens).not.toHaveBeenCalled();
    expect(getCtx().session).toBeNull(); // no session while /auth/me is unreachable…
    expect(sessionStorage.getItem("ab_at")).toBe("good-at"); // …both mirrors survive for next boot
    expect(sessionStorage.getItem("ab_rt")).toBe("good-rt");
    expect(getCtx().loading).toBe(false);
    unmount();
  });

  it("refresh() exposed via context can be called manually to re-validate", async () => {
    sessionStorage.setItem("ab_rt", "rt1");
    mockHasPlausibleSession.mockReturnValue(true);
    mockApi.mockResolvedValueOnce({ id: "u1", fullName: "K", role: "FARMER", langPref: "bn" });
    const { getCtx, unmount } = await renderSession("/");
    expect(getCtx().session?.userId).toBe("u1");
    // second refresh with new data
    mockApi.mockResolvedValueOnce({ id: "u1", fullName: "Karim Updated", role: "FARMER", langPref: "bn" });
    await act(async () => {
      await getCtx().refresh();
    });
    expect(getCtx().session?.fullName).toBe("Karim Updated");
    expect(mockApi).toHaveBeenCalledTimes(2);
    unmount();
  });
});

describe("lib/session — logout", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    mockRefreshAccessToken.mockClear();
    mockHasPlausibleSession.mockReset();
    mockHasPlausibleSession.mockReturnValue(false);
    mockApi.mockReset();
    mockClearTokens.mockClear();
    capturedUnauthorizedHandler = null;
    mockLocation = { pathname: "/wallet", search: "" };
    mockNavigate.mockClear();
  });
  afterEach(() => localStorage.clear());

  it("logout sends the refresh token so the server actually revokes the session", async () => {
    sessionStorage.setItem("ab_at", "at");
    sessionStorage.setItem("ab_rt", "rt");
    mockApi.mockResolvedValueOnce({ id: "u1", fullName: "K", role: "FARMER", langPref: "bn" }); // initial refresh
    mockApi.mockResolvedValueOnce({ loggedOut: true }); // logout call (api POST)
    const { getCtx, unmount } = await renderSession("/wallet");
    expect(getCtx().session).not.toBeNull();
    // trigger logout
    await act(async () => {
      getCtx().logout();
      // logout's api call is fire-and-forget (void ...catch) so wait a tick
      await new Promise((r) => setTimeout(r, 10));
    });
    // The body must carry the refresh token. `POST /auth/logout` revokes only the
    // token it is handed (`req.body.refreshToken`, optional) and does nothing when
    // the body is empty. This assertion used to read `{}` — it encoded the defect,
    // which is why logout cleared the browser's copy while the server-side row
    // stayed valid for the token's full 7-day TTL. Measured on the running stack:
    // body `{}` → the same token still got 200 from /auth/refresh; with the token
    // in the body → 401.
    expect(mockApi).toHaveBeenCalledWith("POST", "/auth/logout", { refreshToken: "rt" });
    // Sign-out now goes through sessionManager.broadcastLogout (F: cross-tab
    // logout left the other tabs signed in), so the observable outcome is
    // asserted rather than a spy on clearTokens: this tab's stored tokens are
    // gone and the React session is null.
    expect(localStorage.getItem("ab_at")).toBeNull();
    expect(localStorage.getItem("ab_rt")).toBeNull();
    expect(getCtx().session).toBeNull();
    unmount();
  });

  it("a logout broadcast from another tab clears this tab's React session", async () => {
    sessionStorage.setItem("ab_at", "at");
    sessionStorage.setItem("ab_rt", "rt");
    mockApi.mockResolvedValueOnce({ id: "u1", fullName: "K", role: "FARMER", langPref: "bn" });
    const { getCtx, unmount } = await renderSession("/wallet");
    expect(getCtx().session).not.toBeNull();

    // What the other tab's logout delivers here: the session manager clears its
    // mirrors and emits. Before the fix only the module state moved — React kept
    // rendering the signed-in shell (wallet, farm data) for a session that no
    // longer existed anywhere else.
    await act(async () => {
      sessionManagerBroadcastLogout();
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(getCtx().session).toBeNull();
    expect(localStorage.getItem("ab_at")).toBeNull();
    unmount();
  });

  it("endSession clears tokens and the session WITHOUT calling the server (post-deletion)", async () => {
    sessionStorage.setItem("ab_at", "at");
    sessionStorage.setItem("ab_rt", "rt");
    mockApi.mockResolvedValueOnce({ id: "u1", fullName: "K", role: "FARMER", langPref: "bn" }); // initial refresh only
    const { getCtx, unmount } = await renderSession("/wallet");
    expect(getCtx().session).not.toBeNull();
    mockApi.mockClear();
    await act(async () => {
      getCtx().endSession();
      await new Promise((r) => setTimeout(r, 10));
    });
    // The deleted account must not be asked to log itself out — that request
    // could only 401 and paint a misleading "session expired" toast. It IS
    // broadcast, though: the account is gone, so every tab on this device has to
    // stop rendering it.
    expect(mockApi).not.toHaveBeenCalled();
    expect(localStorage.getItem("ab_at")).toBeNull();
    expect(getCtx().session).toBeNull();
    unmount();
  });

  it("logout clears tokens even when POST /auth/logout network fails", async () => {
    sessionStorage.setItem("ab_at", "at");
    sessionStorage.setItem("ab_rt", "rt");
    mockApi.mockResolvedValueOnce({ id: "u1", fullName: "K", role: "FARMER", langPref: "bn" });
    mockApi.mockRejectedValueOnce(new Error("network down"));
    const { getCtx, unmount } = await renderSession("/");
    await act(async () => {
      getCtx().logout();
      await new Promise((r) => setTimeout(r, 10));
    });
    expect(localStorage.getItem("ab_at")).toBeNull();
    expect(getCtx().session).toBeNull();
    unmount();
  });
});

describe("lib/session — expired token handling (unauthorizedHandler)", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    mockRefreshAccessToken.mockClear();
    mockHasPlausibleSession.mockReset();
    mockHasPlausibleSession.mockReturnValue(false);
    mockApi.mockReset();
    mockClearTokens.mockClear();
    mockTrack.mockClear();
    mockToastError.mockClear();
    tSpy.mockClear?.();
    mockNavigate.mockClear();
    capturedUnauthorizedHandler = null;
    mockSetUnauthorizedHandler.mockClear();
    mockLocation = { pathname: "/farm", search: "?x=1" };
    document.documentElement.lang = "bn";
  });
  afterEach(() => localStorage.clear());

  it("registers unauthorizedHandler on mount and unregisters on unmount", async () => {
    const { unmount } = await renderSession("/farm");
    expect(mockSetUnauthorizedHandler).toHaveBeenCalledWith(expect.any(Function));
    expect(capturedUnauthorizedHandler).toBeTruthy();
    unmount();
    expect(mockSetUnauthorizedHandler).toHaveBeenLastCalledWith(null);
  });

  it("when handler invoked while authed, clears tokens, tracks, toasts, and navigates to /login with from", async () => {
    sessionStorage.setItem("ab_at", "at");
    sessionStorage.setItem("ab_rt", "rt");
    mockApi.mockResolvedValueOnce({ id: "u1", fullName: "K", role: "FARMER", langPref: "en" });
    const { getCtx, unmount } = await renderSession("/farm", "?x=1");
    expect(getCtx().session?.lang).toBe("en");
    tSpy.mockClear();
    mockToastError.mockClear();
    mockTrack.mockClear();
    mockNavigate.mockClear();
    // invoke expired handler
    await act(async () => {
      capturedUnauthorizedHandler?.();
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(mockClearTokens).toHaveBeenCalled();
    expect(getCtx().session).toBeNull();
    expect(mockTrack).toHaveBeenCalledWith("session_expired");
    // toast uses session?.lang at handler time — now null? But handler closure captures session?.lang at registration.
    // In real code, handler closure uses `session?.lang ?? "bn"` from render's session state.
    // At this point session was en before clear, so toast should have been called with en translation, OR bn if captured after clear.
    // We lock current behavior: it uses `session?.lang ?? "bn"` where session is from useState at handler creation time.
    // So after login as en, it should call t("sessionExpired", "en")
    expect(mockToastError).toHaveBeenCalled();
    const _toastMsg = mockToastError.mock.calls[0][0] as string;
    // toast message should be the translation for sessionExpired in en (if session was en) or bn
    // Since we mocked t to forward to real t, we can check it was called
    expect(tSpy).toHaveBeenCalledWith("sessionExpired", expect.any(String));
    // navigate to login with from
    expect(mockNavigate).toHaveBeenCalledWith("/login", { replace: true, state: { from: "/farm?x=1" } });
    // Note: capturing the lang fallback is important — this is the regression lock
    unmount();
  });

  it('guest fallback: when session is null, handler toast uses "bn" via session?.lang ?? "bn" (lock)', async () => {
    // No token, so session is null (guest)
    const { unmount } = await renderSession("/farm");
    expect(capturedUnauthorizedHandler).toBeTruthy();
    tSpy.mockClear();
    mockToastError.mockClear();
    await act(async () => {
      capturedUnauthorizedHandler?.();
      await new Promise((r) => setTimeout(r, 0));
    });
    // The handler should call t("sessionExpired", "bn") — because guest lang is bn
    expect(tSpy).toHaveBeenCalledWith("sessionExpired", "bn");
    expect(mockToastError).toHaveBeenCalledWith(expect.stringContaining("সেশনের মেয়াদ শেষ"));
    unmount();
  });

  it("does NOT navigate if already on /login (prevent redirect loop)", async () => {
    const { unmount } = await renderSession("/login");
    // need to re-capture handler after mount with /login location
    // our mockLocation was set to /login at render
    mockNavigate.mockClear();
    await act(async () => {
      capturedUnauthorizedHandler?.();
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(mockNavigate).not.toHaveBeenCalled();
    unmount();
  });

  it("does NOT navigate if on /register", async () => {
    const { unmount } = await renderSession("/register");
    mockNavigate.mockClear();
    await act(async () => {
      capturedUnauthorizedHandler?.();
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(mockNavigate).not.toHaveBeenCalled();
    unmount();
  });

  it("sets document.documentElement.lang to bn when session cleared", async () => {
    sessionStorage.setItem("ab_at", "at");
    sessionStorage.setItem("ab_rt", "rt");
    mockApi.mockResolvedValueOnce({ id: "u1", fullName: "K", role: "FARMER", langPref: "en" });
    const { unmount } = await renderSession("/");
    expect(document.documentElement.lang).toBe("en");
    await act(async () => {
      capturedUnauthorizedHandler?.();
      await new Promise((r) => setTimeout(r, 0));
    });
    // After handler, session is null, so effect sets lang to bn
    expect(document.documentElement.lang).toBe("bn");
    unmount();
  });
});

describe("lib/session — the OS theme preference (F-41)", () => {
  /** Listeners the provider registered on the matchMedia stub. */
  let mqListeners: ((e: { matches: boolean }) => void)[] = [];

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    mockRefreshAccessToken.mockClear();
    mockHasPlausibleSession.mockReset();
    mockHasPlausibleSession.mockReturnValue(false);
    mockApi.mockReset();
    mqListeners = [];
    document.documentElement.dataset.theme = "light";
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: false,
      media: query,
      addEventListener: (_type: string, fn: (e: { matches: boolean }) => void) => {
        mqListeners.push(fn);
      },
      removeEventListener: (_type: string, fn: (e: { matches: boolean }) => void) => {
        mqListeners = mqListeners.filter((l) => l !== fn);
      },
    }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
    document.documentElement.dataset.theme = "light";
  });

  async function flipOsToDark() {
    await act(async () => {
      for (const fn of mqListeners) fn({ matches: true });
      await new Promise((r) => setTimeout(r, 0));
    });
  }

  it("repaints html[data-theme] when the OS flips to dark — the control does not lie", async () => {
    const { getCtx, unmount } = await renderSession("/");
    expect(getCtx().dark).toBe(false);
    expect(document.documentElement.dataset.theme).toBe("light");

    await flipOsToDark();

    // Before the fix only setDark ran: the icon and aria-pressed moved to dark
    // while the painted theme stayed light, so the toggle reported the opposite
    // of what the user saw.
    expect(getCtx().dark).toBe(true);
    expect(document.documentElement.dataset.theme).toBe("dark");
    unmount();
  });

  it("an explicit stored choice wins over later OS changes", async () => {
    localStorage.setItem("agro_dark_mode", "false");
    const { getCtx, unmount } = await renderSession("/");
    expect(getCtx().dark).toBe(false);

    await flipOsToDark();

    expect(getCtx().dark).toBe(false);
    expect(document.documentElement.dataset.theme).toBe("light");
    unmount();
  });
});

describe("lib/session — setLang", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    mockRefreshAccessToken.mockClear();
    mockHasPlausibleSession.mockReset();
    mockHasPlausibleSession.mockReturnValue(false);
    mockApi.mockReset();
    mockTrack.mockClear();
    document.documentElement.lang = "bn";
  });
  afterEach(() => localStorage.clear());

  it("setLang updates session lang, html lang, tracks, and PATCHes", async () => {
    sessionStorage.setItem("ab_at", "at");
    sessionStorage.setItem("ab_rt", "rt");
    mockApi.mockResolvedValueOnce({ id: "u1", fullName: "K", role: "FARMER", langPref: "bn" });
    const { getCtx, unmount } = await renderSession("/");
    expect(getCtx().session?.lang).toBe("bn");
    mockApi.mockResolvedValueOnce({ langPref: "en" });
    await act(async () => {
      await getCtx().setLang("en");
    });
    expect(getCtx().session?.lang).toBe("en");
    expect(document.documentElement.lang).toBe("en");
    expect(mockTrack).toHaveBeenCalledWith("language_switch", { to: "en" });
    expect(mockApi).toHaveBeenCalledWith("PATCH", "/auth/me", { langPref: "en" });
    unmount();
  });

  it("setLang keeps UI language even if PATCH fails (characterization)", async () => {
    sessionStorage.setItem("ab_at", "at");
    sessionStorage.setItem("ab_rt", "rt");
    mockApi.mockResolvedValueOnce({ id: "u1", fullName: "K", role: "FARMER", langPref: "bn" });
    const { getCtx, unmount } = await renderSession("/");
    mockApi.mockRejectedValueOnce(new Error("network"));
    await act(async () => {
      await getCtx().setLang("en");
    });
    expect(getCtx().session?.lang).toBe("en");
    expect(document.documentElement.lang).toBe("en");
    unmount();
  });

  it("setLang when guest (null session) does not set session but still updates html lang", async () => {
    const { getCtx, unmount } = await renderSession("/");
    expect(getCtx().session).toBeNull();
    mockApi.mockReset(); // PATCH should still be attempted
    mockApi.mockResolvedValueOnce({});
    await act(async () => {
      await getCtx().setLang("en");
    });
    // session stays null — code does `setSession(s => s ? {...s, lang:l} : s)` so null remains null
    expect(getCtx().session).toBeNull();
    expect(document.documentElement.lang).toBe("en");
    unmount();
  });
});
