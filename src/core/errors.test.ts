import { describe, expect, it } from "vitest";
import {
  DEFAULT_ERROR_TEXT,
  ERROR_CODES,
  getDefaultErrorText,
  isHandlerFailure,
} from "./errors";

describe("S5.3 stable error codes and default plain-English text", () => {
  it("S5.3 lists all nine stable error codes from SPEC.md section 5.3", () => {
    expect(ERROR_CODES).toEqual([
      "invalid_input",
      "busy",
      "already_done",
      "needs_confirmation",
      "needs_person",
      "unavailable",
      "slot_taken",
      "not_found",
      "handler_failed",
    ]);
  });

  it("S5.2 gives every error code non-empty plain-English what, why, fix and next", () => {
    for (const code of ERROR_CODES) {
      const entry = getDefaultErrorText(code);
      expect(entry).toBe(DEFAULT_ERROR_TEXT[code]);
      expect(entry.what.trim().length).toBeGreaterThan(0);
      expect(entry.why.trim().length).toBeGreaterThan(0);
      expect(entry.fix.trim().length).toBeGreaterThan(0);
      expect(entry.next.trim().length).toBeGreaterThan(0);
    }
  });

  it("S5.6 identifies valid HandlerFailure objects and rejects everything else", () => {
    expect(isHandlerFailure({ ok: false, code: "slot_taken" })).toBe(true);
    expect(
      isHandlerFailure({
        ok: false,
        code: "handler_failed",
        message: "Could not reach booking calendar.",
      }),
    ).toBe(true);
    expect(isHandlerFailure({ ok: false, code: "not_found" })).toBe(true);
    expect(isHandlerFailure({ ok: false, code: "unavailable" })).toBe(true);

    expect(isHandlerFailure(null)).toBe(false);
    expect(isHandlerFailure("error")).toBe(false);
    expect(isHandlerFailure(["ok"])).toBe(false);
    expect(isHandlerFailure({ ok: true, code: "slot_taken" })).toBe(false);
    expect(isHandlerFailure({ ok: false, code: "busy" })).toBe(false);
    expect(
      isHandlerFailure({ ok: false, code: "slot_taken", message: 123 }),
    ).toBe(false);
  });
});
