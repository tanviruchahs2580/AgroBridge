/**
 * First-run setup (FE-27): the district is saved on the PROFILE (weather reads
 * session.district), and finishing never creates a second farm for a user who
 * already has one. Raw react-dom/client + act, like the other screen tests.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";

let farms: unknown[] = [];
const mockApi = vi.fn((method: string, path: string) => {
  if (method === "GET" && path === "/farms") return Promise.resolve(farms);
  return Promise.resolve({});
});
const mockRefresh = vi.fn(async () => {});

vi.mock("../../lib/session", () => ({
  useSession: () => ({ session: { lang: "bn", fullName: "Test", role: "FARMER", district: null }, refresh: mockRefresh }),
}));
vi.mock("../../lib/api.js", async () => {
  const actual = await vi.importActual<typeof import("../../lib/api.js")>("../../lib/api.js");
  return { ...actual, api: (...args: [string, string]) => mockApi(...args) };
});
vi.mock("../../lib/analytics.js", () => ({ track: () => {} }));

import Onboarding from "./Onboarding";
import { dict } from "../../lib/i18n";

const mountedRoots: { unmount: () => void }[] = [];

function mount() {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() =>
    root.render(
      React.createElement(
        MemoryRouter,
        { initialEntries: ["/onboarding"] },
        React.createElement(
          Routes,
          null,
          React.createElement(Route, { path: "/onboarding", element: React.createElement(Onboarding) }),
          React.createElement(Route, { path: "/", element: React.createElement("p", null, "home-route") })
        )
      )
    )
  );
  let alive = true;
  const unmount = () => {
    if (!alive) return;
    alive = false;
    act(() => root.unmount());
    container.remove();
  };
  mountedRoots.push({ unmount });
  return { unmount };
}

async function flush(times = 3) {
  for (let i = 0; i < times; i++) {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
  }
}

function must<T extends Element>(sel: string): T {
  const el = document.querySelector<T>(sel);
  if (!el) throw new Error(`fixture element not found: ${sel}`);
  return el;
}

const NATIVE_VALUE_SETTER = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;

async function type(el: HTMLInputElement, value: string) {
  await act(async () => {
    NATIVE_VALUE_SETTER?.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function submit() {
  await act(async () => {
    must<HTMLButtonElement>('button[type="submit"]').click();
  });
  await flush();
}

const writes = () => mockApi.mock.calls.filter(([method]) => method !== "GET");

beforeEach(() => {
  document.body.innerHTML = "";
  farms = [];
  mockApi.mockClear();
  mockRefresh.mockClear();
});
afterEach(() => {
  while (mountedRoots.length) mountedRoots.pop()!.unmount();
  document.body.innerHTML = "";
});

describe("Onboarding — first run", () => {
  it("saves the district on the profile and creates the first farm once", async () => {
    mount();
    await flush();
    expect(document.querySelector("h1")?.textContent).toBe(dict.onboarding.bn);

    await type(must<HTMLInputElement>("#ob-district"), "রংপুর");
    await submit();
    // Step 2: the farm. Area typed on a Bangla keyboard is normalised.
    await type(must<HTMLInputElement>("#ob-farm"), "উত্তরের জমি");
    await type(must<HTMLInputElement>("#ob-area"), "২.৫");
    expect(must<HTMLInputElement>("#ob-area").value).toBe("2.5");
    await submit();

    expect(writes()).toEqual([
      ["POST", "/farms", { name: "উত্তরের জমি", district: "রংপুর", totalAreaBigha: 2.5 }],
      ["PATCH", "/auth/me", { district: "রংপুর" }],
    ]);
    expect(mockRefresh).toHaveBeenCalledTimes(1);
    expect(document.body.textContent).toContain("home-route");
  }, 15_000);

  it("rejects a non-positive area before any write", async () => {
    mount();
    await flush();
    await submit();
    await type(must<HTMLInputElement>("#ob-farm"), "খামার");
    await type(must<HTMLInputElement>("#ob-area"), "0");
    await submit();
    expect(document.querySelector("#ob-area-err")?.textContent).toBe(dict.errAreaPositive.bn);
    expect(writes()).toEqual([]);
  }, 15_000);
});

describe("Onboarding — repeat visit (FE-27)", () => {
  it("never creates a second farm for a user who already has one", async () => {
    farms = [{ id: "f1", name: "Existing", plots: [] }];
    mount();
    await flush();

    expect(document.body.textContent).toContain(dict.obHasFarmNote.bn);
    expect(document.querySelector("#ob-farm"), "the farm step must not be offered").toBeNull();

    await type(must<HTMLInputElement>("#ob-district"), "বগুড়া");
    await submit();

    expect(writes()).toEqual([["PATCH", "/auth/me", { district: "বগুড়া" }]]);
    expect(document.body.textContent).toContain("home-route");
  }, 15_000);

  it("offers no farm creation while the farm list cannot be read", async () => {
    mockApi.mockImplementationOnce(() => Promise.reject(new Error("network down")));
    mount();
    await flush();
    expect(document.querySelector("#ob-district")).toBeNull();
    expect(document.querySelector("#ob-farm")).toBeNull();
    expect(document.body.textContent).toContain(dict.retry.bn);
    expect(writes()).toEqual([]);
  }, 15_000);
});
