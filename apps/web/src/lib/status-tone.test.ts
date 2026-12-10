import { describe, expect, it } from "vitest";
import { statusTone } from "./status-tone";

describe("statusTone", () => {
  it("keeps waiting work neutral rather than alarming", () => {
    expect(statusTone("REQUESTED")).toBe("default");
    expect(statusTone("PENDING")).toBe("default");
  });
  it("separates accepted, moving, finished and stopped work", () => {
    expect(statusTone("CONFIRMED")).toBe("brand");
    expect(statusTone("IN_PROGRESS")).toBe("info");
    expect(statusTone("DELIVERED")).toBe("success");
    expect(statusTone("CANCELLED")).toBe("danger");
  });
  it("is case-insensitive and falls back to neutral", () => {
    expect(statusTone("completed")).toBe("success");
    expect(statusTone("SOMETHING_NEW")).toBe("default");
    expect(statusTone(undefined)).toBe("default");
  });
});
