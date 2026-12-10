/**
 * Component test for the consent checkbox (PRD-05/AUD-150).
 *
 * Registering now requires accepting the Terms + Privacy Policy: the API
 * refuses a body without `consent: true`, so the form must (a) block submit
 * while the box is unchecked and (b) send `consent: true` when it is. Mounted
 * the same way as Login.test.tsx (raw react-dom/client + act), with the
 * transport mocked so no network is touched.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";

const { mockApi, mockSetTokens } = vi.hoisted(() => ({ mockApi: vi.fn(() => Promise.resolve({ accessToken: "a", refreshToken: "r" })), mockSetTokens: vi.fn() }));

vi.mock("../../lib/session", () => ({
  useSession: () => ({ session: { lang: "bn", fullName: "Test", role: "FARMER" }, refresh: async () => {} }),
}));
vi.mock("../../lib/api.js", () => ({
  api: (...args: unknown[]) => mockApi(...args),
  setTokens: (...args: unknown[]) => mockSetTokens(...args),
  hasToken: () => false,
  API_BASE: "/api/v1",
}));
vi.mock("../../lib/analytics.js", () => ({ track: () => {} }));

import Register from "./Register";
import { dict } from "../../lib/i18n";
import { PUBLIC_LANG_KEY } from "../../lib/publicLanguage";

function mount(node: React.ReactElement) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => root.render(node));
  return { unmount: () => act(() => root.unmount()) };
}

function must<T extends Element>(sel: string): T {
  const el = document.querySelector<T>(sel);
  if (!el) throw new Error(`fixture element not found: ${sel}`);
  return el;
}

const NATIVE_VALUE_SETTER = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;

async function type(el: HTMLInputElement, value: string) {
  await act(async () => {
    if (NATIVE_VALUE_SETTER) NATIVE_VALUE_SETTER.call(el, value);
    else el.value = value;
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function fillValidForm() {
  await type(must<HTMLInputElement>("#name"), "Test Farmer");
  await type(must<HTMLInputElement>("#rphone"), "01712345678");
  await type(must<HTMLInputElement>("#rpass"), "Test@1234");
}

beforeEach(() => {
  document.body.innerHTML = "";
  localStorage.removeItem(PUBLIC_LANG_KEY);
  mockApi.mockClear();
  mockSetTokens.mockClear();
});
afterEach(() => {
  document.body.innerHTML = "";
  localStorage.removeItem(PUBLIC_LANG_KEY);
});

describe("Register — consent capture (PRD-05/AUD-150)", () => {
  it("blocks submit while the consent checkbox is unchecked and sends no request", async () => {
    const mounted = mount(React.createElement(MemoryRouter, null, React.createElement(Register)));
    await fillValidForm();

    const submit = must<HTMLButtonElement>('button[type="submit"]');
    expect(must<HTMLInputElement>("#consent").checked).toBe(false);
    expect(submit.disabled).toBe(true);
    // The reason is visible, not just a dead button.
    expect(document.body.textContent).toContain(dict.errConsentRequired.bn);

    await act(async () => {
      submit.click();
    });
    expect(mockApi).not.toHaveBeenCalled();
    mounted.unmount();
  }, 15_000);

  it("sends consent:true once the box is checked", async () => {
    const mounted = mount(React.createElement(MemoryRouter, null, React.createElement(Register)));
    await fillValidForm();

    const checkbox = must<HTMLInputElement>("#consent");
    await act(async () => {
      checkbox.click();
    });
    expect(checkbox.checked).toBe(true);

    const submit = must<HTMLButtonElement>('button[type="submit"]');
    expect(submit.disabled).toBe(false);
    await act(async () => {
      submit.click();
    });

    expect(mockApi).toHaveBeenCalledTimes(1);
    expect(mockApi).toHaveBeenCalledWith("POST", "/auth/register", {
      fullName: "Test Farmer",
      phone: "01712345678",
      password: "Test@1234",
      langPref: "bn",
      consent: true,
    });
    mounted.unmount();
  }, 15_000);

  it("registers in the language the visitor actually chose, not a hard-coded Bengali (F-36)", async () => {
    // The visitor switched to English on /login, so the public screens stored it.
    // The form used to seed `langPref` with a literal "bn" regardless, so the
    // account was created in English and the whole app flipped to Bengali the
    // moment they signed in.
    localStorage.setItem(PUBLIC_LANG_KEY, "en");
    const mounted = mount(React.createElement(MemoryRouter, null, React.createElement(Register)));
    await fillValidForm();

    await act(async () => {
      must<HTMLInputElement>("#consent").click();
    });
    await act(async () => {
      must<HTMLButtonElement>('button[type="submit"]').click();
    });

    expect(mockApi).toHaveBeenCalledWith(
      "POST",
      "/auth/register",
      expect.objectContaining({ langPref: "en" })
    );
    mounted.unmount();
  }, 15_000);

  it("sends a new account to first-run setup (FE-27)", async () => {
    const mounted = mount(
      React.createElement(
        MemoryRouter,
        { initialEntries: ["/register"] },
        React.createElement(
          Routes,
          null,
          React.createElement(Route, { path: "/register", element: React.createElement(Register) }),
          React.createElement(Route, { path: "/onboarding", element: React.createElement("p", null, "onboarding-route") })
        )
      )
    );
    await fillValidForm();
    await act(async () => {
      must<HTMLInputElement>("#consent").click();
    });
    await act(async () => {
      must<HTMLButtonElement>('button[type="submit"]').click();
    });
    expect(document.body.textContent).toContain("onboarding-route");
    mounted.unmount();
  }, 15_000);
});

/**
 * FE-21: the language choice is a native radio group, so the browser supplies
 * the ARIA radio pattern (one tab stop, arrow keys move and select).
 */
describe("Register — language choice", () => {
  it("is one named group of native radios with the current language checked", () => {
    const mounted = mount(React.createElement(MemoryRouter, null, React.createElement(Register)));
    const radios = Array.from(document.querySelectorAll<HTMLInputElement>('fieldset input[type="radio"]'));
    expect(radios.map((r) => r.value)).toEqual(["bn", "en"]);
    expect(new Set(radios.map((r) => r.name)).size).toBe(1);
    expect(radios.filter((r) => r.checked).map((r) => r.value)).toEqual(["bn"]);
    expect(document.querySelector("fieldset legend")?.textContent).toBe(dict.langSelectLabel.bn);
    // No hand-rolled role="radio" buttons left behind.
    expect(document.querySelector('[role="radio"]')).toBeNull();
    mounted.unmount();
  });

  it("registers in the language picked in the group", async () => {
    const mounted = mount(React.createElement(MemoryRouter, null, React.createElement(Register)));
    await fillValidForm();
    await act(async () => {
      must<HTMLInputElement>('input[type="radio"][value="en"]').click();
    });
    await act(async () => {
      must<HTMLInputElement>("#consent").click();
    });
    await act(async () => {
      must<HTMLButtonElement>('button[type="submit"]').click();
    });
    expect(mockApi).toHaveBeenCalledWith("POST", "/auth/register", expect.objectContaining({ langPref: "en" }));
    mounted.unmount();
  }, 15_000);

  it("accepts a phone number typed in Bengali digits (FE-08)", async () => {
    const mounted = mount(React.createElement(MemoryRouter, null, React.createElement(Register)));
    await type(must<HTMLInputElement>("#rphone"), "০১৭১২৩৪৫৬৭৮");
    expect(must<HTMLInputElement>("#rphone").value).toBe("01712345678");
    mounted.unmount();
  });
});
