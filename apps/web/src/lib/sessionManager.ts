// SessionManager — the single owner of session state.
//
// Tokens live in memory only. The access token never touches Web Storage;
// the refresh token is not held by the web client at all (it rides the
// HttpOnly ab_rt cookie — see lib/api.ts). A refresh token exists in memory
// only when the server offered the body transport (native app origins,
// where the WebView cannot rely on cross-site cookies); it is dropped with
// the tab. Legacy storage keys from the pre-cookie era are removed at init
// and never read.
//
// Cross-tab sync: BroadcastChannel("agrobridge:session") carries only
// token-free notifications — {type:"session-changed"} after a token/session
// change, {type:"logout"} on sign-out. Receiving tabs clear their in-memory
// state (logout) or re-derive it from the cookie (session-changed).

export type Lang = "bn" | "en";

export interface SessionUser {
  userId: string;
  fullName: string;
  role: string;
  lang: Lang;
}

export interface Tokens {
  accessToken: string;
  refreshToken: string;
}

type ChangePayload = {
  tokens: Tokens;
  session: SessionUser | null;
};

type ChangeCb = (payload: ChangePayload) => void;

const CHANNEL_NAME = "agrobridge:session" as const;

type ChannelMessage = { type: "session-changed" } | { type: "logout" };

// ── in-memory state ──────────────────────────────────────────────────────────
let _at = "";
let _rt = "";
let _session: SessionUser | null = null;

// Migration cleanup: remove every legacy token/session mirror so no stale
// credential survives in storage. Nothing is read back — a tab that needs a
// session mints one from the cookie via /auth/refresh at boot.
function clearLegacyStorage(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem("ab_at");
    window.localStorage.removeItem("ab_rt");
    window.localStorage.removeItem("ab_session");
  } catch {
    /* ignore */
  }
  try {
    window.sessionStorage.removeItem("ab_at");
    window.sessionStorage.removeItem("ab_rt");
  } catch {
    /* ignore */
  }
}
clearLegacyStorage();

// ── subscribers ──────────────────────────────────────────────────────────────
const listeners = new Set<ChangeCb>();

function emit(): void {
  const payload: ChangePayload = {
    tokens: { accessToken: _at, refreshToken: _rt },
    session: _session,
  };
  for (const cb of listeners) {
    try {
      cb(payload);
    } catch {
      // subscriber error must not break manager
    }
  }
}

// ── BroadcastChannel wiring (token-free notifications only) ─────────────────
let bc: BroadcastChannel | null = null;

function postToChannel(message: ChannelMessage): void {
  const ch = getChannel();
  if (!ch) return;
  try {
    ch.postMessage(message);
  } catch {
    /* ignore */
  }
}

function getChannel(): BroadcastChannel | null {
  if (bc) return bc;
  if (typeof BroadcastChannel === "undefined") return null;
  try {
    bc = new BroadcastChannel(CHANNEL_NAME);
    bc.onmessage = (ev: MessageEvent<ChannelMessage>) => {
      const msg = ev.data;
      if (!msg || typeof msg !== "object") return;
      if (msg.type === "logout") {
        _at = "";
        _rt = "";
        _session = null;
        emit();
      } else if (msg.type === "session-changed") {
        // Another tab changed the session. Our in-memory tokens are ours
        // alone; subscribers re-derive (sign out, or restore from cookie).
        emit();
      }
    };
  } catch {
    bc = null;
  }
  return bc;
}

// Bind eagerly in browser so a logout/login in another tab is never missed.
if (typeof window !== "undefined") getChannel();

// ── Public API ───────────────────────────────────────────────────────────────

export function getTokens(): Tokens {
  return { accessToken: _at, refreshToken: _rt };
}

export function getAccessToken(): string {
  return _at;
}

/**
 * Store tokens in memory and notify. `refreshToken` is empty on the cookie
 * transport (the HttpOnly cookie carries it) and present only when the
 * server offered the body transport to this origin.
 */
export function setTokens(at: string, rt?: string): void {
  _at = at ?? "";
  _rt = rt ?? "";
  postToChannel({ type: "session-changed" });
  emit();
}

/** Store a freshly minted access token (cookie transport). */
export function setAccessToken(at: string): void {
  _at = at ?? "";
  postToChannel({ type: "session-changed" });
  emit();
}

/** Clear tokens + session locally. Does NOT broadcast — see broadcastLogout. */
export function clearTokens(): void {
  _at = "";
  _rt = "";
  emit();
}

/** Clear the whole session locally (tokens and profile). Does NOT broadcast. */
export function clearSession(): void {
  _at = "";
  _rt = "";
  _session = null;
  emit();
}

export function getSession(): SessionUser | null {
  return _session;
}

export function setSession(user: SessionUser | null): void {
  _session = user;
  postToChannel({ type: "session-changed" });
  emit();
}

/**
 * Subscribe to any token/session change.
 * Returns unsubscribe fn.
 */
export function onChange(cb: ChangeCb): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

/** Subscribe to session changes with no payload (token-free by construction). */
export function onSessionChanged(cb: () => void): () => void {
  return onChange(() => cb());
}

/**
 * Log out every tab: clears local state and broadcasts a token-free logout
 * notification. The caller also revokes server-side (`POST /auth/logout`),
 * which clears the session cookies the other tabs would refresh from.
 */
export function broadcastLogout(): void {
  _at = "";
  _rt = "";
  _session = null;
  postToChannel({ type: "logout" });
  emit();
}
