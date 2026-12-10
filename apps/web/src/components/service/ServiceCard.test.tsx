/**
 * ServiceCard — the hero-image failure path (folded audit item).
 *
 * The old `onError` set `opacity: 0` on the broken `<img>`, so a hero that 404s
 * or is blocked left the largest area of the card as an empty tinted hole with
 * no explanation and no fallback. The card now swaps in the category mark inside
 * the same fixed-height slot; this pins that swap and the alt-text contract.
 *
 * The photo is a stock picture of the category, not the provider's machine, so
 * it is decorative (alt="") and carries a visible "illustrative" tag instead of
 * an alt that names the service.
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import type { ReactElement } from "react";

import { ServiceCard } from "./ServiceCard";
import { t } from "../../lib/i18n";
import { formatNumber } from "../../lib/format";

const mountedRoots: { unmount: () => void }[] = [];

function mount(node: ReactElement): { unmount: () => void } {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => root.render(node));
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

function renderCard() {
  return mount(
    <ServiceCard
      title="ট্রাক্টর ভাড়া"
      category="TRACTOR"
      pricePaisa={150000}
      priceUnit="PER_BIGHA"
      description={null}
      providers={[{ id: "pv1", name: "রহিম", district: "রংপুর", ratingSum: 9, ratingCount: 2 }]}
      lang="bn"
      onBook={() => {}}
    />
  );
}

beforeEach(() => {
  document.body.innerHTML = "";
});

afterEach(() => {
  while (mountedRoots.length) mountedRoots.pop()?.unmount();
  document.body.innerHTML = "";
});

describe("components/service — ServiceCard hero fallback", () => {
  it("shows the category photo as a labelled illustration, not as a picture of this service", () => {
    const { unmount } = renderCard();

    const img = document.querySelector("img");
    expect(img).toBeTruthy();
    expect(img?.getAttribute("alt")).toBe("");
    // The tag appears with the photo, not over the placeholder while it loads.
    expect(document.querySelector("div.relative.h-44")?.textContent).not.toContain(t("svcPhotoIllustrative", "bn"));
    act(() => {
      img?.dispatchEvent(new Event("load"));
    });
    expect(document.querySelector("div.relative.h-44")?.textContent).toContain(t("svcPhotoIllustrative", "bn"));
    unmount();
  });

  it("states the rating with its count in words and the session's digits", () => {
    const { unmount } = renderCard();
    // 9 / 2 = 4.5 from two ratings, one provider.
    const text = document.body.textContent ?? "";
    expect(text).toContain(formatNumber(4.5, "bn"));
    expect(text).toContain(t("svcRatingMany", "bn", { n: formatNumber(2, "bn") }));
    expect(text).toContain(`${formatNumber(1, "bn")} ${t("svcProviderOne", "bn")}`);
    expect(text).not.toMatch(/[0-9]/);
    unmount();
  });

  it("replaces a failed hero with the category mark instead of an invisible hole", () => {
    const { unmount } = renderCard();
    const img = document.querySelector("img");
    expect(img).toBeTruthy();

    // The browser fires `error` on the <img> when the bytes never arrive.
    act(() => {
      img?.dispatchEvent(new Event("error"));
    });

    // The broken image is gone (the old handler only made it invisible, so the
    // slot — and the alt text — stayed in the accessibility tree as a hole)…
    expect(document.querySelector("img")).toBeNull();
    // …and the slot is occupied by a decorative stand-in, not by an error banner
    // restating what the user cannot act on, nor by the "illustrative" tag.
    const hero = document.querySelector("div.relative.h-44");
    expect(hero?.querySelector("svg")).toBeTruthy();
    expect(hero?.textContent).not.toContain(t("svcPhotoIllustrative", "bn"));
    expect(document.querySelector('[role="alert"]')).toBeNull();
    // The card's own content is untouched by the image failure.
    expect(document.body.textContent).toContain("ট্রাক্টর ভাড়া");
    expect(document.body.textContent).toContain(t("bookNow", "bn"));
    unmount();
  });
});
