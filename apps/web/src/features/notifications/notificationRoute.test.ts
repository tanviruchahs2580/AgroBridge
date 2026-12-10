import { describe, expect, it } from "vitest";
import { notificationRoute } from "./notificationRoute";

describe("features/notifications — notificationRoute", () => {
  it("maps the reference type the API writes to the screen that lists it", () => {
    expect(notificationRoute({ type: "ORDER", refType: "ORDER" })).toBe("/orders");
    expect(notificationRoute({ type: "BOOKING", refType: "BOOKING" })).toBe("/services");
    expect(notificationRoute({ type: "PROCUREMENT", refType: "PROCUREMENT_ORDER" })).toBe("/sell");
    expect(notificationRoute({ type: "PAYMENT", refType: "WITHDRAWAL" })).toBe("/wallet");
    expect(notificationRoute({ type: "PAYMENT", refType: "PAYMENT" })).toBe("/wallet");
    expect(notificationRoute({ type: "AI", refType: "DISEASE_CASE" })).toBe("/advisor");
  });

  it("falls back to the notification type when there is no reference", () => {
    expect(notificationRoute({ type: "ORDER", refType: null })).toBe("/orders");
    expect(notificationRoute({ type: "MEMBERSHIP", refType: null })).toBe("/wallet");
  });

  it("leaves notices with no screen of their own as plain rows", () => {
    expect(notificationRoute({ type: "SYSTEM", refType: null })).toBeNull();
    expect(notificationRoute({ type: "WEATHER", refType: null })).toBeNull();
    expect(notificationRoute({ type: "SOMETHING_NEW", refType: "UNKNOWN" })).toBeNull();
  });
});
