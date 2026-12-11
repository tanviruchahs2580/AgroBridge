/**
 * Feature test for the orders screen. Mounts the real MyOrders with a canned
 * list through the useResource seam and asserts what the farmer sees: localized
 * status badges, tab filtering and per-tab empty states, the truncation notice,
 * and the pay / cancel path for an unpaid order. No network.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import type { ReactElement } from "react";
import { MemoryRouter } from "react-router-dom";

let ordersFixture: unknown[] = [];
/** X-Total-Count as the resource seam delivers it; null = header absent. */
let ordersTotalFixture: number | null = null;

const calls: { method: string; path: string; body?: unknown }[] = [];
const mockApi = vi.fn((...args: unknown[]) => {
  const [method, path, body] = args as [string, string, unknown];
  calls.push({ method, path, body });
  if (method === "POST" && path === "/payments/intent") {
    return Promise.resolve({ paymentId: "pay1", refNo: "PAY-1", amountPaisa: 150000, providerMode: "sandbox" });
  }
  return Promise.resolve({});
});

vi.mock("../../lib/session", () => ({
  useSession: () => ({ session: { userId: "u1", lang: "bn", fullName: "Test", role: "FARMER" }, refresh: async () => {} }),
}));
vi.mock("../../lib/api.js", async () => {
  const actual = await vi.importActual<typeof import("../../lib/api.js")>("../../lib/api.js");
  return { ...actual, api: (...args: unknown[]) => mockApi(...args) };
});
vi.mock("../../lib/analytics.js", () => ({ track: () => {} }));
vi.mock("../../lib/useResource.js", () => ({
  // The real hook's data is the API response plus its X-Total-Count (see
  // OrdersPage in MyOrders.tsx), so the seam hands back the same shape.
  useResource: () => ({ data: { items: ordersFixture, total: ordersTotalFixture }, loading: false, error: null }),
  invalidate: () => {},
}));

import MyOrders from "./MyOrders";
import { ConfirmProvider } from "../../components/ui";
import { dict, t } from "../../lib/i18n";
import { formatNumber } from "../../lib/format";
import { orderStatusLabel } from "../../lib/labels";

function mount(node: ReactElement) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() =>
    root.render(
      <MemoryRouter>
        <ConfirmProvider>{node}</ConfirmProvider>
      </MemoryRouter>
    )
  );
  return { unmount: () => act(() => root.unmount()) };
}

async function flush(times = 3) {
  for (let i = 0; i < times; i++) {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
  }
}

function buttons(needle: string): HTMLButtonElement[] {
  return Array.from(document.querySelectorAll("button")).filter((b) => (b.textContent ?? "").includes(needle));
}

const order = (id: string, status: string, paymentStatus = "PAID", userId = "u1") => ({
  id,
  userId,
  orderNo: `ORD-${id}`,
  status,
  paymentStatus,
  totalPaisa: 150000,
  createdAt: "2026-10-01T00:00:00.000Z",
  items: [{ id: "i1", productName: "ইউরিয়া", qty: 2, pricePaisa: 75000 }],
});

beforeEach(() => {
  ordersFixture = [];
  ordersTotalFixture = null;
  calls.length = 0;
  mockApi.mockClear();
  document.body.innerHTML = "";
});

describe("features/orders — MyOrders derived UI", () => {
  it("renders each order with its localized status badge", () => {
    ordersFixture = [order("o1", "PAID"), order("o2", "SHIPPED", "UNPAID"), order("o3", "CANCELLED", "UNPAID")];
    mount(<MyOrders />);

    expect(document.body.textContent).toContain("ORD-o1");
    expect(document.body.textContent).toContain("ORD-o2");
    expect(document.body.textContent).toContain("ORD-o3");
    // Badges speak the dictionary's language for the status, in the session's bn.
    expect(document.body.textContent).toContain(orderStatusLabel("PAID", "bn"));
    expect(document.body.textContent).toContain(orderStatusLabel("SHIPPED", "bn"));
    expect(document.body.textContent).toContain(orderStatusLabel("CANCELLED", "bn"));
  });

  it("shows the honest empty state when there are no orders", () => {
    mount(<MyOrders />);
    expect(document.body.textContent).toContain(dict.ordEmptyTitle.bn);
  });

  it("tab filtering changes which orders are listed", () => {
    ordersFixture = [order("a1", "DELIVERED"), order("a2", "PENDING", "UNPAID")];
    mount(<MyOrders />);
    expect(document.body.textContent).toContain("ORD-a1");
    expect(document.body.textContent).toContain("ORD-a2");

    const deliveredTab = Array.from(document.querySelectorAll("button")).find((b) =>
      b.textContent?.includes(dict.ordTabDelivered.bn)
    );
    expect(deliveredTab).toBeTruthy();
    act(() => deliveredTab!.click());
    expect(document.body.textContent).toContain("ORD-a1");
    expect(document.body.textContent).not.toContain("ORD-a2");
  });

  it("renders one screen heading through the shared PageHeader", () => {
    ordersFixture = [order("h9", "PAID")];
    mount(<MyOrders />);

    const h1s = Array.from(document.querySelectorAll("h1"));
    expect(h1s.length).toBe(1);
    expect(h1s[0]?.textContent).toBe(dict.myOrders.bn);
    // This screen used to hand-roll its h1 with the lucide icon inside it; the
    // shared PageHeader keeps the icon in its own decorative tile instead.
    expect(h1s[0]?.querySelector("svg")).toBeNull();
    // Size now comes from the heading-role class (typography rebuild,
    // 2026-11-13) — PageHeader binds text-xl through .h1, not inline.
    expect(h1s[0]?.className).toContain("h1");
  });

  it("states the truncation when X-Total-Count exceeds the returned slice", () => {
    ordersFixture = [order("t1", "PAID"), order("t2", "SHIPPED")];
    ordersTotalFixture = 7;
    mount(<MyOrders />);

    // The server's number (7) beats the array's length (2): the screen must say
    // the list is a window, not present the two rows as the whole history.
    expect(document.body.textContent).toContain(
      t("ordersTruncatedNotice", "bn", { shown: formatNumber(2, "bn"), total: formatNumber(7, "bn") })
    );
  });

  it("does not claim truncation when the slice is the whole history", () => {
    // The sentence's leading words, before the first placeholder: constant no
    // matter what counts are substituted, so it is the honest absence marker.
    const [noticePrefix] = dict.ordersTruncatedNotice.bn.split("{");

    ordersFixture = [order("w1", "PAID")];
    // Header absent (null) means the server did not vouch for a total.
    ordersTotalFixture = null;
    mount(<MyOrders />);
    expect(document.body.textContent).toContain("ORD-w1");
    expect(document.body.textContent).not.toContain(noticePrefix);

    ordersFixture = [order("w2", "PAID")];
    // Header equal to the row count is a complete list.
    ordersTotalFixture = 1;
    mount(<MyOrders />);
    expect(document.body.textContent).toContain("ORD-w2");
    expect(document.body.textContent).not.toContain(noticePrefix);
  });

  it("keeps refunded orders out of the Active tab and gives each tab its own empty state", () => {
    ordersFixture = [order("r1", "REFUNDED", "REFUNDED"), order("c1", "CANCELLED", "UNPAID")];
    mount(<MyOrders />);

    act(() => buttons(dict.ordTabActive.bn)[0]!.click());
    expect(document.body.textContent).not.toContain("ORD-r1");
    expect(document.body.textContent).toContain(dict.ordEmptyActive.bn);

    act(() => buttons(dict.ordTabDelivered.bn)[0]!.click());
    expect(document.body.textContent).toContain(dict.ordEmptyDelivered.bn);
  });
});

describe("features/orders — an unpaid order has a way forward", () => {
  it("offers Pay now and Cancel order on my own unpaid, confirmed order only", () => {
    ordersFixture = [
      order("mine", "CONFIRMED", "UNPAID"),
      order("pending", "PENDING", "UNPAID"),
      order("theirs", "CONFIRMED", "UNPAID", "someone-else"),
      order("paid", "PAID", "PAID"),
    ];
    mount(<MyOrders />);

    // Only CONFIRMED + UNPAID is payable: settlement refuses anything else, so
    // a PENDING order offers neither; another buyer's order is neither too.
    expect(buttons(dict.payNow.bn)).toHaveLength(1);
    expect(buttons(dict.cancelOrder.bn)).toHaveLength(1);
  });

  it("cancels only after the buyer confirms, through POST /orders/:id/cancel", async () => {
    ordersFixture = [order("x1", "CONFIRMED", "UNPAID")];
    mount(<MyOrders />);

    await act(async () => {
      buttons(dict.cancelOrder.bn)[0]!.click();
    });
    await flush();
    expect(calls.some((c) => c.path.endsWith("/cancel"))).toBe(false);
    // The dialog names what is destroyed and what is kept.
    expect(buttons(dict.keepOrder.bn)).toHaveLength(1);

    const confirmButton = buttons(dict.cancelOrder.bn).at(-1)!;
    await act(async () => {
      confirmButton.click();
    });
    await flush();
    expect(calls).toContainEqual({ method: "POST", path: "/orders/x1/cancel", body: undefined });
  });

  it("pays through the same intent path as checkout, disclosing sandbox mode before the commitment", async () => {
    ordersFixture = [order("p1", "CONFIRMED", "UNPAID")];
    mount(<MyOrders />);

    await act(async () => {
      buttons(dict.payNow.bn)[0]!.click();
    });
    await flush();
    expect(calls[0]).toEqual({ method: "POST", path: "/payments/intent", body: { purposeType: "ORDER", purposeId: "p1" } });
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain(dict.sandboxPaymentNote.bn);
    expect(calls.some((c) => c.path === "/payments/pay1/confirm")).toBe(false);

    const dialogPay = Array.from(document.querySelectorAll('[role="dialog"] button')).find((b) => b.textContent === dict.payNow.bn) as HTMLButtonElement;
    await act(async () => {
      dialogPay.click();
    });
    await flush();
    expect(calls).toContainEqual({ method: "POST", path: "/payments/pay1/confirm", body: undefined });
  });
});
