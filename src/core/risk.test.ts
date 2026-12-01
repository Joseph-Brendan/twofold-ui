import { describe, expect, it } from "vitest";
import { RISK_LEVELS, riskToAnnotations } from "./risk";

describe("S4 risk levels and WebMCP annotations", () => {
  it("S4.1 exposes all four risk levels in order", () => {
    expect(RISK_LEVELS).toEqual(["read", "change", "money", "irreversible"]);
  });

  it("S4.2 maps each risk level to the exact WebMCP annotations from research/webmcp.md section 4", () => {
    expect(riskToAnnotations("read")).toEqual({ readOnlyHint: true });
    expect(riskToAnnotations("change")).toEqual({ readOnlyHint: false });
    expect(riskToAnnotations("money")).toEqual({
      readOnlyHint: false,
      consequentialHint: true,
    });
    expect(riskToAnnotations("irreversible")).toEqual({
      readOnlyHint: false,
      consequentialHint: true,
    });
  });

  it("S6.4 adds untrustedContentHint: true when untrustedContent is set", () => {
    expect(riskToAnnotations("read", { untrustedContent: true })).toEqual({
      readOnlyHint: true,
      untrustedContentHint: true,
    });
    expect(riskToAnnotations("money", { untrustedContent: true })).toEqual({
      readOnlyHint: false,
      consequentialHint: true,
      untrustedContentHint: true,
    });
    expect(riskToAnnotations("read", { untrustedContent: false })).toEqual({
      readOnlyHint: true,
    });
  });
});
