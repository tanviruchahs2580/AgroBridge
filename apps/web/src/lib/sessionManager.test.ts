import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Memory-only session state: tokens never enter Web Storage, and
// BroadcastChannel traffic carries no token material — only the fact that
// the session changed (or ended), so other tabs re-derive their own state.

class FakeBroadcastChannel {
  static instances: FakeBroadcastChannel[] = [];
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  readonly posted: unknown[] = [];
  constructor(readonly name: string) {
    FakeBroadcastChannel.instances.push(this);
  }
  postMessage(message: unknown): void {
    this.posted.push(message);
  }
}

let sm: typeof import("./sessionManager.js");

beforeEach(async () => {
  vi.resetModules();
  localStorage.clear();
  sessionStorage.clear();
  FakeBroadcastChannel.instances = [];
  vi.stubGlobal("BroadcastChannel", FakeBroadcastChannel);
  sm = await import("./sessionManager.js");
});

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  sessionStorage.clear();
});

describe("sessionManager memory-only tokens", () => {
  it("setTokens keeps both tokens in memory and out of Web Storage", () => {
    sm.setTokens("at-1", "rt-1");
    expect(sm.getTokens()).toEqual({ accessToken: "at-1", refreshToken: "rt-1" });
    expect(sm.getAccessToken()).toBe("at-1");
    expect(sessionStorage.getItem("ab_at")).toBeNull();
    expect(sessionStorage.getItem("ab_rt")).toBeNull();
    expect(localStorage.getItem("ab_at")).toBeNull();
    expect(localStorage.getItem("ab_rt")).toBeNull();
    expect(localStorage.getItem("ab_session")).toBeNull();
  });

  it("setAccessToken (cookie transport) holds no refresh token", () => {
    sm.setAccessToken("at-cookie");
    expect(sm.getTokens()).toEqual({ accessToken: "at-cookie", refreshToken: "" });
  });

  it("clearSession drops tokens and profile", () => {
    sm.setTokens("at-1", "rt-1");
    sm.setSession({ userId: "u1", fullName: "K", role: "FARMER", lang: "bn" });
    sm.clearSession();
    expect(sm.getTokens()).toEqual({ accessToken: "", refreshToken: "" });
    expect(sm.getSession()).toBeNull();
  });

  it("legacy storage mirrors are removed at module load and never restored", async () => {
    localStorage.setItem("ab_at", "legacy-at");
    localStorage.setItem("ab_rt", "legacy-rt");
    sessionStorage.setItem("ab_at", "legacy-at");
    vi.resetModules();
    const fresh = await import("./sessionManager.js");
    expect(fresh.getTokens()).toEqual({ accessToken: "", refreshToken: "" });
    expect(localStorage.getItem("ab_at")).toBeNull();
    expect(localStorage.getItem("ab_rt")).toBeNull();
    expect(sessionStorage.getItem("ab_at")).toBeNull();
  });
});

describe("sessionManager cross-tab notifications", () => {
  it("broadcasts carry no token material", () => {
    sm.setTokens("at-secret", "rt-secret");
    sm.broadcastLogout();
    const channel = FakeBroadcastChannel.instances.find((c) => c.name === "agrobridge:session");
    expect(channel).toBeTruthy();
    const serialized = JSON.stringify(channel!.posted);
    expect(serialized).not.toContain("at-secret");
    expect(serialized).not.toContain("rt-secret");
    for (const message of channel!.posted) {
      expect(message).toEqual({ type: expect.stringMatching(/^(session-changed|logout)$/) });
    }
  });

  it("a logout notification clears local state; session-changed leaves tokens alone", () => {
    sm.setTokens("at-1", "rt-1");
    const channel = FakeBroadcastChannel.instances.find((c) => c.name === "agrobridge:session")!;
    channel.onmessage?.({ data: { type: "session-changed" } });
    expect(sm.getAccessToken()).toBe("at-1");
    channel.onmessage?.({ data: { type: "logout" } });
    expect(sm.getTokens()).toEqual({ accessToken: "", refreshToken: "" });
  });

  it("onSessionChanged fires on token changes", () => {
    const cb = vi.fn();
    const unsubscribe = sm.onSessionChanged(cb);
    sm.setAccessToken("at-2");
    expect(cb).toHaveBeenCalledTimes(1);
    unsubscribe();
    sm.setAccessToken("at-3");
    expect(cb).toHaveBeenCalledTimes(1);
  });
});
