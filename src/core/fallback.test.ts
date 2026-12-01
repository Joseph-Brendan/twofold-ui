import { describe, expect, it } from "vitest";
import { getFallbackAttributes } from "./fallback";
import { RISK_LEVELS } from "./risk";

describe("S4.4 fallback attributes for page-reading agents", () => {
  it("S4.4 returns data-tf-action, data-tf-risk and data-tf-state for every risk level and visual state", () => {
    const states = [
      "idle",
      "loading",
      "success",
      "error",
      "disabled",
      "unavailable",
    ] as const;

    for (const risk of RISK_LEVELS) {
      for (const state of states) {
        expect(getFallbackAttributes(`action_${risk}`, risk, state)).toEqual({
          "data-tf-action": `action_${risk}`,
          "data-tf-risk": risk,
          "data-tf-state": state,
        });
      }
    }
  });
});
