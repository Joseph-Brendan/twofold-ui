import fc from "fast-check";
import { describe, it } from "vitest";
import { DEFAULT_PHONE_COUNTRY } from "../core/fields";
import { normalizePhone } from "../core/validate";

describe("S6.5 SignupForm phone normalisation", () => {
  it("S6.5 stores every valid Nigerian number in one format", () => {
    fc.assert(
      fc.property(
        fc.constantFrom("7", "8", "9"),
        fc.array(fc.integer({ min: 0, max: 9 }), {
          minLength: 9,
          maxLength: 9,
        }),
        (firstDigit, otherDigits) => {
          const national = `${firstDigit}${otherDigits.join("")}`;
          const first = national.slice(0, 3);
          const second = national.slice(3, 6);
          const third = national.slice(6);
          const formats = [
            `0${national}`,
            `0${first} ${second} ${third}`,
            `0${first}-${second}-${third}`,
            `0${first}(${second})${third}`,
            `(0${first}) ${second} ${third}`,
            `+234${national}`,
            `+234 ${first} ${second} ${third}`,
            `+234-${first}-${second}-${third}`,
            `+234 (${first}) ${second} ${third}`,
          ];
          const expected = `+234${national}`;

          return formats.every(
            (format) =>
              normalizePhone(format, DEFAULT_PHONE_COUNTRY) === expected,
          );
        },
      ),
      { numRuns: 200 },
    );
  });
});
