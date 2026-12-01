import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { formatCurrencyAmount } from "./CheckoutButton";

const CURRENCIES: readonly string[] = ["NGN", "USD", "JPY", "KWD"];

describe("S6.2 CheckoutButton amount formatting", () => {
  it("S6.2 keeps every smallest unit for any whole-number amount", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: Number.MAX_SAFE_INTEGER }),
        fc.constantFrom(...CURRENCIES),
        (amount, currency) => {
          const formatted = formatCurrencyAmount(amount, currency, "en-NG");
          const digits = formatted.replace(/\D/g, "");

          return BigInt(digits) === BigInt(amount);
        },
      ),
      { numRuns: 200 },
    );
  });

  it("S6.2 formats one example per currency with the expected decimals", () => {
    expect(formatCurrencyAmount(2500000, "NGN", "en-NG")).toBe("₦25,000.00");
    expect(formatCurrencyAmount(123456, "USD", "en-US")).toBe("$1,234.56");
    expect(formatCurrencyAmount(123456, "JPY", "en-US")).toBe("¥123,456");
    expect(formatCurrencyAmount(123456, "KWD", "en-US")).toBe(
      "KWD\u00a0123.456",
    );
  });
});
