import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  buildActionDescription,
  isValidActionName,
  MAX_DESCRIPTION_LENGTH,
} from "./describe";
import { RISK_LEVELS } from "./risk";

describe("S4.3 and S2.9 action description and action name rules", () => {
  it("S2.9 validates action names against ^[A-Za-z0-9_.-]{1,30}$", () => {
    expect(isValidActionName("check_availability")).toBe(true);
    expect(isValidActionName("book-appointment.v1")).toBe(true);
    expect(isValidActionName("a".repeat(30))).toBe(true);

    expect(isValidActionName("")).toBe(false);
    expect(isValidActionName("a".repeat(31))).toBe(false);
    expect(isValidActionName("cancel booking")).toBe(false);
    expect(isValidActionName("pay$now")).toBe(false);
  });

  it("S4.3 builds plain-English descriptions for read, change, money, and irreversible actions", () => {
    expect(
      buildActionDescription({
        description: "Checks free appointment times on a date",
        risk: "read",
      }),
    ).toBe("Checks free appointment times on a date. Changes nothing.");

    expect(
      buildActionDescription({
        description: "Searches hairstyles. Changes nothing.",
        risk: "read",
      }),
    ).toBe("Searches hairstyles. Changes nothing.");

    expect(
      buildActionDescription({
        description: "Chooses an option for Braids length.",
        risk: "change",
      }),
    ).toBe("Chooses an option for Braids length.");

    expect(
      buildActionDescription({
        description: "Pays for Knotless braids deposit",
        risk: "money",
        formattedAmount: "₦25,000.00",
      }),
    ).toBe(
      "Pays for Knotless braids deposit. Amount: ₦25,000.00. Moves real money.",
    );

    expect(
      buildActionDescription({
        description: "Pays ₦25,000.00 (NGN). Moves real money.",
        risk: "money",
        formattedAmount: "₦25,000.00",
      }),
    ).toBe("Pays ₦25,000.00 (NGN). Moves real money.");

    expect(
      buildActionDescription({
        description: "   ",
        risk: "irreversible",
      }),
    ).toBe("Runs this action on the page. This action cannot be undone.");

    expect(
      buildActionDescription({
        description: "Cancels booking BK-104. This action cannot be undone!",
        risk: "irreversible",
      }),
    ).toBe("Cancels booking BK-104. This action cannot be undone!");
  });

  it("S4.3 property: description length is always between 1 and 500 chars and keeps money/irreversible facts", () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 0, maxLength: 900 }),
        fc.constantFrom(...RISK_LEVELS),
        fc.constantFrom("₦25,000.00", "$10.00", undefined),
        (rawDesc, risk, formattedAmount) => {
          const built = buildActionDescription(
            formattedAmount !== undefined
              ? { description: rawDesc, risk, formattedAmount }
              : { description: rawDesc, risk },
          );

          expect(built.length).toBeGreaterThan(0);
          expect(built.length).toBeLessThanOrEqual(MAX_DESCRIPTION_LENGTH);

          if (risk === "money") {
            expect(built.toLowerCase()).toContain("money");
            if (formattedAmount !== undefined) {
              expect(built).toContain(formattedAmount);
            }
          }

          if (risk === "irreversible") {
            expect(built.toLowerCase()).toContain("cannot be undone");
          }
        },
      ),
    );
  });
});
