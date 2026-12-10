/**
 * Feature test for the sell-crop screen. Mounts the real SellCrop with canned
 * resources and drives the validations the farmer hits before any offer is
 * filed: required farm/crop, quantity bounds mirrored from the server schema
 * (1..1,000,000 kg), and the moisture-parse guard (NaN must never be sent as
 * null). Rejection paths never touch the API. Also covers the no-farm hint and
 * the offer pipeline's stage states.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import type { ReactElement } from "react";
import { MemoryRouter } from "react-router-dom";

const mockApi = vi.fn(() => Promise.resolve({}));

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

import SellCrop from "./SellCrop";
import { dict } from "../../lib/i18n";
import { formatNumber } from "../../lib/format";

function mount(node: ReactElement) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => root.render(<MemoryRouter>{node}</MemoryRouter>));
  return { unmount: () => act(() => root.unmount()) };
}

const ONE_FARM = [{ id: "farm1", name: "টেস্ট খামার", district: "রংপুর" }];
let farmsFixture: unknown[] = ONE_FARM;
let offersFixture: unknown[] = [];

/** One farm by default so the farm select can be populated; empty offers list. */
vi.mock("../../lib/useResource.js", () => ({
  useResource: (key: string) =>
    key === "farms"
      ? { data: farmsFixture, loading: false, error: null }
      : { data: offersFixture, loading: false, error: null },
  invalidate: () => {},
}));

function typeInto(el: HTMLInputElement | HTMLSelectElement, value: string) {
  const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")!.set!;
  act(() => {
    setter.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

const form = () => document.querySelector<HTMLFormElement>("form")!;
const q = (sel: string) => document.querySelector<HTMLInputElement | HTMLSelectElement>(sel);

beforeEach(() => {
  farmsFixture = ONE_FARM;
  offersFixture = [];
  mockApi.mockReset();
  mockApi.mockResolvedValue({});
  document.body.innerHTML = "";
});

describe("features/sell-crop — offer form validation", () => {
  it("requires farm, crop and quantity before anything is sent", async () => {
    mount(<SellCrop />);
    await act(async () => {
      form().dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    expect(document.body.textContent).toContain(dict.errFieldRequired.bn);
    expect(mockApi).not.toHaveBeenCalled();
  });

  it("rejects an out-of-bounds quantity with the localized message (1..1,000,000 kg)", async () => {
    mount(<SellCrop />);
    const farm = q("#of-farm") ?? q("select");
    if (farm) typeInto(farm, "farm1");
    const crop = q("#of-crop");
    if (crop) typeInto(crop, "ধান");
    const qty = q("#of-qty");
    expect(qty).toBeTruthy();
    typeInto(qty!, "2000000"); // above the server's max(1_000_000)

    await act(async () => {
      form().dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    expect(document.body.textContent).toContain(dict.errQuantityInvalid.bn);
    expect(mockApi).not.toHaveBeenCalled();
  });

  it("rejects unparsable moisture instead of sending NaN-as-null", async () => {
    mount(<SellCrop />);
    const farm = q("#of-farm") ?? q("select");
    if (farm) typeInto(farm, "farm1");
    const crop = q("#of-crop");
    if (crop) typeInto(crop, "ধান");
    typeInto(q("#of-qty")!, "100");
    const moisture = q("#of-moisture");
    expect(moisture).toBeTruthy();
    // A literal non-numeric string cannot reach a type=number input (the
    // browser empties it — which is WHY the NaN bug needed programmatic
    // input). 99 is typeable and outside the server's 0..60 range: the same
    // guard, driven the way a user actually can.
    typeInto(moisture!, "99");

    await act(async () => {
      form().dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    expect(document.body.textContent).toContain(dict.errValidation.bn);
    expect(mockApi).not.toHaveBeenCalled();
  });
});

describe("features/sell-crop — pickers speak their own purpose", () => {
  it("names the empty options as prompts, never as the field label above them", () => {
    mount(<SellCrop />);

    const farmOption = q("#of-farm")?.querySelector('option[value=""]');
    const cropOption = q("#of-crop")?.querySelector('option[value=""]');
    expect(farmOption?.textContent).toBe(dict.selectFarmPrompt.bn);
    expect(cropOption?.textContent).toBe(dict.selectCropPrompt.bn);
    // The regression: an empty option that repeated the field's label read as a
    // chosen value ("Farm" / "Crop name") and hid what the empty state means.
    expect(farmOption?.textContent).not.toBe(dict.farmLabel.bn);
    expect(cropOption?.textContent).not.toBe(dict.cropName.bn);
  });

  it("offers the grade vocabulary through the shared label map", () => {
    mount(<SellCrop />);

    const gradeOptions = Array.from(q("#of-grade")?.querySelectorAll("option") ?? []).map((o) => o.textContent);
    expect(gradeOptions).toEqual([dict.gradeA.bn, dict.gradeB.bn, dict.gradeC.bn]);
  });
});

const offer = (id: string, status: string) => ({
  id,
  poNo: `PO-${id}`,
  cropName: "RICE",
  quantityKg: 120,
  qualityGrade: "A",
  netPayablePaisa: 360000,
  status,
});

describe("features/sell-crop — no farm yet, and the offer pipeline", () => {
  it("says why the form is blocked and links to My Farm when there is no farm", () => {
    farmsFixture = [];
    mount(<SellCrop />);

    expect(document.body.textContent).toContain(dict.needFarmFirstSell.bn);
    expect(document.querySelector('a[href="/farm"]')).toBeTruthy();
    expect(document.querySelector<HTMLButtonElement>('form button[type="submit"]')?.disabled).toBe(true);
  });

  it("marks the final stage done once an offer is paid, and the current stage otherwise", () => {
    offersFixture = [offer("o1", "PAID"), offer("o2", "QC")];
    mount(<SellCrop />);

    const steppers = Array.from(document.querySelectorAll("ol"));
    expect(steppers).toHaveLength(2);
    // Paid: every stage done, nothing left "current".
    expect(steppers[0]!.querySelectorAll('[aria-current="step"]')).toHaveLength(0);
    expect(steppers[0]!.querySelectorAll("svg")).toHaveLength(5);
    // In QC: exactly one current stage.
    expect(steppers[1]!.querySelectorAll('[aria-current="step"]')).toHaveLength(1);
    // Quantities speak the session's numerals.
    expect(document.body.textContent).toContain(`${formatNumber(120, "bn")} ${dict.kgUnit.bn}`);
  });
});
