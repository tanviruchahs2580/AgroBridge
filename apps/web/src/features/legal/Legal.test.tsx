/**
 * Legal page chrome: the document title is the page's h1, and the policy date
 * and version are shown in the reader's language, never as a raw ISO string
 * (FE-40).
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";

import Legal from "./Legal";
import { LEGAL_DOCS, LEGAL_META } from "./content";
import { dict } from "../../lib/i18n";
import { PUBLIC_LANG_KEY } from "../../lib/publicLanguage";

function mount(node: React.ReactElement) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => root.render(node));
  return { unmount: () => act(() => root.unmount()) };
}

beforeEach(() => {
  document.body.innerHTML = "";
  localStorage.removeItem(PUBLIC_LANG_KEY);
});
afterEach(() => {
  document.body.innerHTML = "";
  localStorage.removeItem(PUBLIC_LANG_KEY);
});

describe("Legal page", () => {
  it("titles the page with the document and shows the date in Bengali, not ISO", () => {
    const mounted = mount(React.createElement(MemoryRouter, null, React.createElement(Legal, { docId: "privacy" })));
    expect(document.querySelectorAll("h1")).toHaveLength(1);
    expect(document.querySelector("h1")?.textContent).toBe(LEGAL_DOCS.privacy.title.bn);

    const text = document.body.textContent ?? "";
    expect(text).toContain(dict.legalVersionLabel.bn);
    expect(text, "the raw ISO date leaked").not.toContain(LEGAL_META.updated);
    const time = document.querySelector("time");
    expect(time?.getAttribute("datetime")).toBe(LEGAL_META.updated);
    expect(time?.textContent).toMatch(/[০-৯]/);
    expect(time?.textContent).not.toMatch(/[0-9]/);
    mounted.unmount();
  });

  it("follows the visitor's stored language", () => {
    localStorage.setItem(PUBLIC_LANG_KEY, "en");
    const mounted = mount(React.createElement(MemoryRouter, null, React.createElement(Legal, { docId: "deletion" })));
    expect(document.querySelector("h1")?.textContent).toBe(LEGAL_DOCS.deletion.title.en);
    expect(document.querySelector("time")?.textContent).not.toContain(LEGAL_META.updated);
    // Every section is reachable from the contents list.
    const anchors = Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href^="#legal-s"]'));
    expect(anchors).toHaveLength(LEGAL_DOCS.deletion.sections.length);
    for (const a of anchors) expect(document.getElementById(a.hash.slice(1))).toBeTruthy();
    mounted.unmount();
  });
});
