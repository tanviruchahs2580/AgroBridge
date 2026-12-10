/**
 * Marketplace screen: the catalogue pager, search, and the cart write path.
 *
 * `GET /products` answers a Paged payload (page/pageSize/total/totalPages); the
 * screen must request a page, show where that page sits in the whole catalogue,
 * and page forward. These tests drive the real useResource against a canned
 * transport, so the request URL, the pager and the cart write are observable
 * rather than asserted from state.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import type { ReactElement } from "react";
import { MemoryRouter } from "react-router-dom";

const calls: { method: string; path: string; body?: unknown }[] = [];
let productTotal = 0;
/** Cart lines GET /cart answers with; empty by default. */
let cartItems: unknown[] = [];

function page(pageNo: number, pageSize = 50) {
  const start = (pageNo - 1) * pageSize;
  const remaining = Math.max(0, productTotal - start);
  const count = Math.min(pageSize, remaining);
  return {
    items: Array.from({ length: count }, (_, i) => ({
      id: `p${start + i + 1}`,
      sku: `SKU-${start + i + 1}`,
      name: `পণ্য ${start + i + 1}`,
      category: "SEED",
      description: null,
      unit: "kg",
      pricePaisa: 12000,
      stockQty: 25,
      supplier: null,
      cropRelevance: null,
      expiryDate: null,
    })),
    page: pageNo,
    pageSize,
    total: productTotal,
    totalPages: Math.max(1, Math.ceil(productTotal / pageSize)),
  };
}

const mockApi = vi.fn((...args: unknown[]) => {
  const method = args[0] as string;
  const path = args[1] as string;
  calls.push({ method, path, body: args[2] });
  if (method === "GET" && path.startsWith("/products")) {
    const pageNo = Number(new URLSearchParams(path.split("?")[1] ?? "").get("page") ?? "1");
    return Promise.resolve(page(pageNo));
  }
  if (method === "GET" && path === "/cart") return Promise.resolve({ items: cartItems, subtotalPaisa: 0 });
  if (method === "GET" && path === "/auth/me") return Promise.resolve({ phone: "01712345678", farmerProfile: null });
  if (method === "POST" && path === "/cart/items") return Promise.resolve({ ok: true });
  return Promise.resolve({});
});

vi.mock("../../lib/session", () => ({
  useSession: () => ({ session: { lang: "bn", fullName: "Test", role: "FARMER" }, refresh: async () => {} }),
}));
vi.mock("../../lib/api.js", async () => {
  const actual = await vi.importActual<typeof import("../../lib/api.js")>("../../lib/api.js");
  return { ...actual, api: (...args: unknown[]) => mockApi(...args) };
});
vi.mock("../../lib/analytics.js", () => ({ track: () => {} }));

import Market from "./Market";
import { dict, t } from "../../lib/i18n";
import { formatNumber } from "../../lib/format";

/**
 * Roots mounted by the current test. Tracked so a failing assertion still tears
 * the tree down: a leaked mount keeps its useResource subscription alive, and the
 * next test in the file then sees an invalidate refetch from the previous test's
 * component (observed as an extra GET in the request log).
 */
const mountedRoots: { unmount: () => void }[] = [];

function mount(node: ReactElement) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => root.render(<MemoryRouter>{node}</MemoryRouter>));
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

async function flush(times = 2) {
  for (let i = 0; i < times; i++) {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
  }
}

function buttonWithText(needle: string): HTMLButtonElement {
  const hit = Array.from(document.querySelectorAll("button")).find((b) => (b.textContent ?? "").includes(needle));
  if (!hit) throw new Error(`no button containing "${needle}"`);
  return hit as HTMLButtonElement;
}

function pageOf(pageNo: number, total: number): string {
  return t("pagerPageOf", "bn", { page: formatNumber(pageNo, "bn"), total: formatNumber(total, "bn") });
}

/** Catalogue requests in order. */
function productRequests(): string[] {
  return calls.filter((c) => c.path.startsWith("/products")).map((c) => c.path);
}

beforeEach(() => {
  calls.length = 0;
  productTotal = 0;
  cartItems = [];
  document.body.innerHTML = "";
  mockApi.mockClear();
});

afterEach(() => {
  while (mountedRoots.length) mountedRoots.pop()!.unmount();
  document.body.innerHTML = "";
});

describe("features/marketplace — catalogue pager", () => {
  it("renders page 1 with a pager built from total/totalPages, and pages forward", async () => {
    productTotal = 120; // 3 pages at pageSize 50 — the recorded shape of the defect
    const { unmount } = mount(<Market />);
    await flush();

    // Page 1: the window is visible AND admitted to be a window.
    expect(document.body.textContent).toContain("পণ্য 1");
    expect(document.body.textContent).toContain("পণ্য 50");
    expect(document.body.textContent).not.toContain("পণ্য 51");
    expect(productRequests()[0]).toContain("page=1");
    // Positions speak the session's numerals (bn: ১ / ৩, মোট ১২০টি).
    expect(document.body.textContent).toContain(pageOf(1, 3));
    expect(document.body.textContent).toContain(t("marketTotalProducts", "bn", { n: formatNumber(120, "bn") }));
    // Nothing before page 1.
    expect(buttonWithText(dict.pagerPrev.bn).disabled).toBe(true);
    expect(buttonWithText(dict.pagerNext.bn).disabled).toBe(false);

    await act(async () => {
      buttonWithText(dict.pagerNext.bn).click();
    });
    await flush();

    expect(productRequests().at(-1)).toContain("page=2");
    expect(document.body.textContent).toContain("পণ্য 51");
    expect(document.body.textContent).not.toContain("পণ্য 50");
    expect(buttonWithText(dict.pagerPrev.bn).disabled).toBe(false);
    unmount();
  });

  it("resets to page 1 when the category chip changes", async () => {
    productTotal = 120;
    const { unmount } = mount(<Market />);
    await flush();
    await act(async () => {
      buttonWithText(dict.pagerNext.bn).click();
    });
    await flush();
    expect(productRequests().at(-1)).toContain("page=2");

    // The page must not survive a chip change, or a narrower category renders an
    // empty grid while the pager still claims page 2.
    await act(async () => {
      buttonWithText(dict.catSEED.bn).click();
    });
    await flush();
    const last = productRequests().at(-1) ?? "";
    expect(last).toContain("page=1");
    expect(last).toContain("category=SEED");
    unmount();
  }, 30_000);

  it("renders the position and no pager buttons when the catalogue fits one page", async () => {
    productTotal = 3;
    const { unmount } = mount(<Market />);
    await flush();
    expect(document.body.textContent).toContain("পণ্য 3");
    expect(document.body.textContent).toContain(pageOf(1, 1));
    const next = Array.from(document.querySelectorAll("button")).find((b) => (b.textContent ?? "").includes(dict.pagerNext.bn));
    expect(next).toBeUndefined();
    unmount();
  });
});

describe("features/marketplace — cart write path", () => {
  it("adds a product to the cart and acknowledges it on the card", async () => {
    productTotal = 2;
    const { unmount } = mount(<Market />);
    await flush();

    const addButton = Array.from(document.querySelectorAll("button")).find((b) => (b.textContent ?? "").includes(dict.addToCart.bn));
    expect(addButton).toBeTruthy();
    await act(async () => {
      addButton!.click();
    });
    await flush();

    // Absolute quantity upsert, the contract POST /cart/items implements.
    expect(mockApi).toHaveBeenCalledWith("POST", "/cart/items", { productId: "p1", qty: 1 });
    // Transient success state on the grid, not a silent no-op.
    expect(document.body.textContent).toContain(dict.addedToCart.bn);
    unmount();
  });
});

function typeInto(el: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  act(() => {
    setter.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("features/marketplace — search and localized product facts", () => {
  it("sends a settled search term to GET /products and starts again from page 1", async () => {
    productTotal = 120;
    const { unmount } = mount(<Market />);
    await flush();
    await act(async () => {
      buttonWithText(dict.pagerNext.bn).click();
    });
    await flush();
    expect(productRequests().at(-1)).toContain("page=2");

    const field = document.querySelector<HTMLInputElement>("#market-search");
    expect(field).toBeTruthy();
    typeInto(field!, "ইউরিয়া");
    // Debounced: nothing is sent on the keystroke itself.
    expect(productRequests().some((r) => r.includes("search="))).toBe(false);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 450));
    });
    await flush();

    const last = productRequests().at(-1) ?? "";
    expect(last).toContain(`search=${encodeURIComponent("ইউরিয়া")}`);
    expect(last).toContain("page=1");
    unmount();
  });

  it("shows the unit and the stock count in the session language", async () => {
    productTotal = 1;
    const { unmount } = mount(<Market />);
    await flush();
    // The API's unit enum ("kg") is never shown raw on a Bangla screen.
    expect(document.body.textContent).toContain(`/ ${dict.kgUnit.bn}`);
    expect(document.body.textContent).toContain(t("stockLeft", "bn", { n: formatNumber(25, "bn") }));
    unmount();
  });
});

describe("features/marketplace — cart summary", () => {
  it("renders one Checkout control with the localized count and subtotal when the cart has lines", async () => {
    productTotal = 1;
    cartItems = [
      { id: "l1", cartId: "c1", productId: "p1", qty: 3, product: { id: "p1", name: "পণ্য 1", unit: "BAG", pricePaisa: 12000 } },
    ];
    const { unmount } = mount(<Market />);
    await flush();

    // Phones dock it as a bar, wide screens show it beside the grid: still one
    // element, so the e2e `.first()` Checkout locator can never hit a hidden twin.
    const checkout = Array.from(document.querySelectorAll("button")).filter((b) => (b.textContent ?? "").includes(dict.checkout.bn));
    expect(checkout).toHaveLength(1);
    expect(document.body.textContent).toContain(t("cartItemsCount", "bn", { n: formatNumber(1, "bn") }));
    expect(document.body.textContent).toContain(`× ${formatNumber(3, "bn")}`);
    unmount();
  });
});
