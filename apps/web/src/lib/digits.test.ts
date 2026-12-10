import { describe, expect, it } from "vitest";
import { toAsciiDigits } from "./digits";

describe("lib/digits — toAsciiDigits", () => {
  it("maps every Bengali digit to its ASCII digit", () => {
    expect(toAsciiDigits("০১২৩৪৫৬৭৮৯")).toBe("0123456789");
  });

  it("leaves ASCII digits, separators and other text untouched", () => {
    expect(toAsciiDigits("123.50")).toBe("123.50");
    expect(toAsciiDigits("৳১,২০০.৫০ টাকা")).toBe("৳1,200.50 টাকা");
    expect(toAsciiDigits("")).toBe("");
  });

  it("normalises mixed input, so a six-digit code typed on either keyboard validates", () => {
    expect(toAsciiDigits("১২3৪56")).toBe("123456");
    expect(/^\d{6}$/.test(toAsciiDigits("৬৫৪৩২১"))).toBe(true);
  });
});
