import { describe, expect, it } from "vitest";
import { analyticsEventLabel, auditActionLabel, humanizeCode } from "./adminLabels";

describe("features/admin-panel — readable event and audit labels", () => {
  it("labels known analytics events and audit actions in both languages", () => {
    expect(analyticsEventLabel("route_view", "bn")).toBe("পাতা দেখা");
    expect(analyticsEventLabel("route_view", "en")).toBe("Page views");
    expect(auditActionLabel("AUTH_LOGIN", "bn")).toEqual({ label: "লগইন", known: true });
    expect(auditActionLabel("WITHDRAWAL_APPROVE", "en")).toEqual({ label: "Withdrawal approved", known: true });
  });

  it("falls back to a readable sentence instead of the raw code", () => {
    expect(humanizeCode("AUTH_LOGIN_FAILED")).toBe("Auth login failed");
    expect(humanizeCode("route_view")).toBe("Route view");
    expect(analyticsEventLabel("some_new_event", "bn")).toBe("Some new event");
    expect(auditActionLabel("PROCUREMENT_QC_PASS", "bn")).toEqual({ label: "Procurement qc pass", known: false });
    // Nothing to humanize: keep what we were given rather than an empty label.
    expect(humanizeCode("__")).toBe("__");
  });
});
