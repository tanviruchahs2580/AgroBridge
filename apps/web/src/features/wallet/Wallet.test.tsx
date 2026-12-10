/**
 * Feature test for the withdrawal form and the ledger's labels. Mounts the real
 * Wallet screen with canned resources and drives the money guardrails: the
 * 100-taka minimum, the available-balance ceiling (balance minus pending
 * withdrawal holds), and the step-up gate. On an enforced deployment the
 * request carries a fresh six-digit `otp` and the submit stays disabled until
 * one is present; on a waived deployment the submit is clickable without one.
 * No network is touched on the rejection paths.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import type { ReactElement } from "react";

const mockApi = vi.fn((..._args: unknown[]) => Promise.resolve({} as unknown));

vi.mock("../../lib/session", () => ({
  useSession: () => ({ session: { lang: "bn", fullName: "Test", role: "FARMER" }, refresh: async () => {} }),
}));
vi.mock("../../lib/api.js", () => ({
  api: (...args: unknown[]) => mockApi(...args),
  setTokens: () => {},
  clearTokens: () => {},
  hasToken: () => false,
  API_BASE: "/api/v1",
}));
vi.mock("../../lib/analytics.js", () => ({ track: () => {} }));

/** Canned resources: a 500-taka balance with a 50-taka pending withdrawal. */
const fixtures = vi.hoisted(() => ({
  transactions: [] as unknown[],
  withdrawals: [] as unknown[],
  plans: [] as unknown[],
}));

vi.mock("../../lib/useResource.js", () => ({
  useResource: (key: string) => {
    if (key === "wallet") {
      return { data: { balancePaisa: 50000, transactions: fixtures.transactions }, loading: false, error: null };
    }
    if (key === "wallet-summary") {
      return {
        data: { monthCreditsPaisa: 0, monthDebitsPaisa: 0, pendingWithdrawalsPaisa: 5000, membership: { tier: "BRONZE", expiresAt: null, discountPct: 0 } },
        loading: false,
        error: null,
      };
    }
    if (key === "wallet-withdrawals") return { data: fixtures.withdrawals, loading: false, error: null };
    if (key === "wallet-plans") return { data: fixtures.plans, loading: false, error: null };
    return { data: [], loading: false, error: null };
  },
  invalidate: () => {},
}));

import WalletPage from "./Wallet";
import { dict } from "../../lib/i18n";

function mount(node: ReactElement) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => root.render(node));
  return { unmount: () => act(() => root.unmount()) };
}

function typeInto(el: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  act(() => {
    setter.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function buttonWith(text: string): HTMLButtonElement | undefined {
  return Array.from(document.querySelectorAll("button")).find((b) => b.textContent?.includes(text));
}

function openWithdrawDialog() {
  const openBtn = buttonWith(dict.withdrawTitle.bn);
  expect(openBtn).toBeTruthy();
  act(() => openBtn!.click());
}

beforeEach(() => {
  mockApi.mockReset();
  mockApi.mockResolvedValue({});
  fixtures.transactions = [];
  fixtures.withdrawals = [];
  fixtures.plans = [];
  document.body.innerHTML = "";
  localStorage.clear();
});

describe("features/wallet — withdrawal guardrails", () => {
  it("refuses an amount below the 100-taka minimum without touching the API", () => {
    mount(<WalletPage />);
    openWithdrawDialog();

    const amount = document.querySelector<HTMLInputElement>("#wd-amount");
    expect(amount).toBeTruthy();
    const form = amount!.closest("form")!;
    typeInto(amount!, "50"); // below MIN_WITHDRAWAL_PAISA (10_000 = 100 taka)
    act(() => form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));

    expect(document.body.textContent).toContain(dict.errAmountInvalid.bn);
    expect(mockApi).not.toHaveBeenCalled();
  });

  it("refuses an amount above the available balance (balance minus pending holds)", () => {
    mount(<WalletPage />);
    openWithdrawDialog();

    const amount = document.querySelector<HTMLInputElement>("#wd-amount")!;
    const form = amount.closest("form")!;
    typeInto(amount, "460"); // 460 taka > available 450 (500 - 50 pending)
    act(() => form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));

    expect(document.body.textContent).toContain(dict.errInsufficientBalance.bn);
    expect(mockApi).not.toHaveBeenCalled();
  });

  it("accepts an amount within the available balance and posts paisa with the step-up otp", async () => {
    mount(<WalletPage />);
    openWithdrawDialog();

    const amount = document.querySelector<HTMLInputElement>("#wd-amount")!;
    const form = amount.closest("form")!;
    typeInto(amount, "450"); // exactly the available balance

    // The step-up gate: send the code to the account's phone, then enter it.
    const sendBtn = buttonWith(dict.stepUpSendCode.bn);
    expect(sendBtn, "the send-code control must be in the dialog").toBeTruthy();
    await act(async () => {
      sendBtn!.click();
    });
    expect(mockApi).toHaveBeenCalledWith("POST", "/auth/otp/stepup");
    expect(document.body.textContent).toContain(dict.stepUpSent.bn);

    const otp = document.querySelector<HTMLInputElement>("#wd-otp");
    expect(otp, "the six-digit input appears once the code is sent").toBeTruthy();
    typeInto(otp!, "123456");

    await act(async () => {
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });

    expect(mockApi).toHaveBeenCalledTimes(2);
    const [method, path, body] = mockApi.mock.calls[1]!;
    expect(method).toBe("POST");
    expect(path).toBe("/wallet/withdrawals");
    expect((body as { amountPaisa: number }).amountPaisa).toBe(45000);
    expect((body as { otp: string }).otp).toBe("123456");
  });

  it("keeps the request button disabled until the six-digit code is present", async () => {
    mount(<WalletPage />);
    openWithdrawDialog();

    const amount = document.querySelector<HTMLInputElement>("#wd-amount")!;
    typeInto(amount, "450");
    const submitBtn = amount.closest("form")!.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    expect(submitBtn.disabled, "no code yet — the money must not move").toBe(true);

    await act(async () => {
      buttonWith(dict.stepUpSendCode.bn)!.click();
    });
    typeInto(document.querySelector<HTMLInputElement>("#wd-otp")!, "123456");
    expect(submitBtn.disabled).toBe(false);
  });

  it("on a waived deployment the request button is clickable without a code and posts no otp", async () => {
    mockApi.mockImplementation((...args: unknown[]) =>
      Promise.resolve(args[1] === "/auth/otp/stepup" ? { sent: true, enforced: false } : {})
    );
    mount(<WalletPage />);
    openWithdrawDialog();

    const amount = document.querySelector<HTMLInputElement>("#wd-amount")!;
    typeInto(amount, "200");
    await act(async () => {
      buttonWith(dict.stepUpSendCode.bn)!.click();
    });

    // The widget shows the waiver instead of an input nobody could fill.
    expect(document.body.textContent).toContain(dict.stepUpWaived.bn);
    expect(document.querySelector("#wd-otp")).toBeNull();

    // Click the real button (not a synthetic submit), so a disabled control fails here.
    const submitBtn = amount.closest("form")!.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    expect(submitBtn.disabled, "the waiver must not leave the request disabled").toBe(false);
    await act(async () => {
      submitBtn.click();
    });

    const call = mockApi.mock.calls.find((c) => c[1] === "/wallet/withdrawals");
    expect(call, "the withdrawal reached the API").toBeTruthy();
    expect(call![2]).toMatchObject({ amountPaisa: 20000, channel: "BKASH" });
    expect(call![2]).not.toHaveProperty("otp");
  });

  it("accepts Bengali digits in the amount and the code, and sends ASCII", async () => {
    mount(<WalletPage />);
    openWithdrawDialog();

    const amount = document.querySelector<HTMLInputElement>("#wd-amount")!;
    typeInto(amount, "৪৫০");
    await act(async () => {
      buttonWith(dict.stepUpSendCode.bn)!.click();
    });
    const otp = document.querySelector<HTMLInputElement>("#wd-otp")!;
    typeInto(otp, "১২৩৪৫৬");
    expect(otp.value).toBe("123456");

    const submitBtn = amount.closest("form")!.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    expect(submitBtn.disabled).toBe(false);
    await act(async () => {
      submitBtn.click();
    });

    const call = mockApi.mock.calls.find((c) => c[1] === "/wallet/withdrawals");
    expect(call![2]).toMatchObject({ amountPaisa: 45000, otp: "123456" });
  });
});

describe("features/wallet — farmer-facing labels", () => {
  it("never shows raw reason codes, tier enums or database ids", () => {
    fixtures.transactions = [
      { id: "cm3txinternal0001", userId: "u1", direction: "CREDIT", amountPaisa: 250000, reason: "DEMO_SEED_GRANT", balanceAfterPaisa: 250000, refType: null, refId: null, createdAt: "2026-11-01T00:00:00.000Z" },
      { id: "cm3txinternal0002", userId: "u1", direction: "DEBIT", amountPaisa: 10000, reason: "Withdrawal WD-20261102-1A2B3C4D", balanceAfterPaisa: 240000, refType: null, refId: null, createdAt: "2026-11-02T00:00:00.000Z" },
    ];
    fixtures.withdrawals = [
      { id: "cm3wdinternal0001", refNo: "WD-20261102-1A2B3C4D", userId: "u1", amountPaisa: 10000, status: "PENDING", channel: "BKASH", destination: null, note: null, decidedBy: null, decidedAt: null, createdAt: "2026-11-02T00:00:00.000Z", updatedAt: "2026-11-02T00:00:00.000Z" },
    ];
    fixtures.plans = [
      { id: "p1", tier: "BRONZE", pricePaisa: 0, durationDays: 0, benefitsStr: "[]", benefits: [], isActive: true },
      { id: "p2", tier: "SILVER", pricePaisa: 50000, durationDays: 30, benefitsStr: "[]", benefits: [], isActive: true },
    ];
    mount(<WalletPage />);
    const text = document.body.textContent ?? "";

    expect(text).toContain(dict.walletDemoCredit.bn);
    expect(text).toContain(dict.walletWITHDRAWAL.bn);
    expect(text).toContain(dict.membershipTierBronze.bn);
    expect(text).toContain(dict.membershipCurrentPlan.bn);
    // The human reference stays; the internal ids and enums do not.
    expect(text).toContain("WD-20261102-1A2B3C4D");
    expect(text).not.toContain("DEMO_SEED_GRANT");
    expect(text).not.toContain("BRONZE");
    expect(text).not.toContain("cm3txinternal");
    expect(text).not.toContain("cm3wdinternal");
    // The paid plan keeps its payment action.
    expect(buttonWith(dict.payNow.bn)).toBeTruthy();
  });
});
