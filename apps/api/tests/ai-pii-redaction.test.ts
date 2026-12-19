/**
 * AI-4: outbound PII redaction must see through the separators people type.
 *
 * A farmer writes a phone number the way it is printed on a card ("017-1234-5678",
 * "+880 1712 345678") at least as often as unbroken. The redactor matched only unbroken digit
 * runs, so every separated identifier went to the third-party model verbatim. The agronomy
 * numbers in a question (dates, fertiliser ratios, doses) must still pass through untouched.
 */
import { describe, expect, it } from "vitest";
import { redactOutboundPii } from "../src/providers/ai/pii.js";

describe("outbound PII redaction — separated identifiers (AI-4)", () => {
  it.each([
    "017-1234-5678",
    "017 1234 5678",
    "01712-345678",
    "+880 1712-345678",
    "+880-17-1234-5678",
    "0171.234.5678",
  ])("redacts the phone number %s", (phone) => {
    const out = redactOutboundPii(`call me on ${phone} about my rice`);
    expect(out).toBe("call me on [redacted-phone] about my rice");
  });

  it("redacts a Bengali-digit phone number written with separators", () => {
    expect(redactOutboundPii("ফোন ০১৭১২-৩৪৫৬৭৮ ধান")).toBe("ফোন [redacted-phone] ধান");
  });

  it.each(["123 456 7890", "1234-5678-90123", "1990 123 456 7890 123", "1234-5678-9012-3456"])(
    "redacts the identifier %s",
    (id) => {
      expect(redactOutboundPii(`NID ${id} please`)).toBe("NID [redacted-number] please");
    },
  );

  it("redacts a Bengali-digit NID written with spaces", () => {
    expect(redactOutboundPii("এনআইডি ১২৩ ৪৫৬ ৭৮৯০")).toBe("এনআইডি [redacted-number]");
  });

  it.each([
    "sown on 2024-12-12 10:30",
    "apply NPK 20-10-10 at 50 kg per bigha",
    "yield was 1,500 kg over 12 13 14 days",
    "spray 2 ml per 1 litre, repeat after 7-10 days",
    "temperature 30 31 32 33 34",
  ])("leaves agronomy numbers alone: %s", (text) => {
    expect(redactOutboundPii(text)).toBe(text);
  });

  it("still redacts the unbroken forms it handled before", () => {
    expect(redactOutboundPii("01712345678 and 1234567890123")).toBe("[redacted-phone] and [redacted-number]");
  });
});
