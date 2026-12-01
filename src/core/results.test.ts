import { describe, expect, it } from "vitest";
import {
  buildErrorResult,
  buildSuccessResult,
  fromHandlerFailure,
  MAX_PROBLEMS_COUNT,
  MAX_RESULT_FIELD_LENGTH,
  MAX_RESULT_JSON_LENGTH,
  MAX_SUMMARY_LENGTH,
  toWebMCPResult,
  truncateText,
} from "./results";

describe("S5 result and error builders and S2.7 WebMCP envelope", () => {
  it("S5.1 builds a success result with ok: true, summary and data", () => {
    const res = buildSuccessResult("Booked Box braids at 14:00.", {
      reference: "BK-104",
      service: "box-braids",
    });

    expect(res).toEqual({
      ok: true,
      summary: "Booked Box braids at 14:00.",
      data: {
        reference: "BK-104",
        service: "box-braids",
      },
    });
  });

  it("S5.2 builds an error result with what, why, fix and next", () => {
    const err = buildErrorResult("slot_taken", {
      what: "14:00 on 2026-12-05 is already taken.",
      fix: "Next free times: 15:30, 16:30.",
    });

    expect(err).toEqual({
      ok: false,
      code: "slot_taken",
      what: "14:00 on 2026-12-05 is already taken.",
      why: expect.any(String),
      fix: "Next free times: 15:30, 16:30.",
      next: expect.any(String),
    });
    expect("problems" in err).toBe(false);
  });

  it("S2.7 converts success and error results into { content, isError }", () => {
    const success = buildSuccessResult("Paid ₦25,000.00.", {
      reference: "PAY-1",
    });
    const successWrapped = toWebMCPResult(success);
    expect(successWrapped).toEqual({
      content: [{ type: "text", text: JSON.stringify(success) }],
      isError: false,
    });

    const failure = buildErrorResult("busy");
    const failureWrapped = toWebMCPResult(failure);
    expect(failureWrapped).toEqual({
      content: [{ type: "text", text: JSON.stringify(failure) }],
      isError: true,
    });
  });

  it("S5.4 truncates long strings, caps problems at 5, and keeps JSON within 1400 chars", () => {
    expect(truncateText("short", 10)).toBe("short");
    expect(truncateText("abcdefghijk", 8)).toBe("abcde...");
    expect(truncateText("abcd", 2)).toBe("ab");

    const longSummary = "S".repeat(260);
    const longValue = "V".repeat(360);
    const res = buildSuccessResult(longSummary, {
      note: longValue,
      nested: { detail: longValue },
      count: 3,
      items: Array.from({ length: 20 }, (_, i) => ({
        id: `item-${i}`,
        title: "T".repeat(120),
      })),
    });

    expect(res.summary.length).toBeLessThanOrEqual(MAX_SUMMARY_LENGTH);
    expect(typeof res.data.note).toBe("string");
    if (typeof res.data.note === "string") {
      expect(res.data.note.length).toBe(MAX_RESULT_FIELD_LENGTH);
      expect(res.data.note.endsWith("...")).toBe(true);
    }
    expect(JSON.stringify(res).length).toBeLessThanOrEqual(
      MAX_RESULT_JSON_LENGTH,
    );
    expect(res.summary).toContain("left out");

    const manyProblems = Array.from({ length: 7 }, (_, i) => ({
      field: `field_${i}`,
      what: `Problem ${i}`,
      fix: `Fix ${i}`,
    }));
    const errWithMany = buildErrorResult("invalid_input", {
      what: "Some fields are invalid.",
      problems: manyProblems,
    });
    expect(errWithMany.problems).toHaveLength(MAX_PROBLEMS_COUNT);
    expect(errWithMany.what).toContain("2 more found");

    const alreadyCounted = buildErrorResult("invalid_input", {
      what: "7 fields need attention (2 more found).",
      problems: manyProblems,
    });
    expect(alreadyCounted.what).toBe("7 fields need attention (2 more found).");
  });

  it("S5.4 drops large non-array fields or long problem entries if JSON exceeds 1400 chars", () => {
    const hugeObjectData: Record<string, string> = {};
    for (let i = 0; i < 12; i += 1) {
      hugeObjectData[`key_${i}`] = "X".repeat(250);
    }
    const res = buildSuccessResult("Saved details.", hugeObjectData);
    expect(JSON.stringify(res).length).toBeLessThanOrEqual(
      MAX_RESULT_JSON_LENGTH,
    );

    const hugeProblems = Array.from({ length: 5 }, (_, i) => ({
      field: `f_${i}_${"k".repeat(80)}`,
      what: "W".repeat(290),
      fix: "F".repeat(290),
    }));
    const hugeErr = buildErrorResult("invalid_input", {
      what: "W".repeat(290),
      why: "Y".repeat(290),
      fix: "F".repeat(290),
      next: "N".repeat(290),
      problems: hugeProblems,
    });
    expect(JSON.stringify(hugeErr).length).toBeLessThanOrEqual(
      MAX_RESULT_JSON_LENGTH,
    );
  });

  it("S5.6 builds ActionError from HandlerFailure with optional safe message", () => {
    const withMessage = fromHandlerFailure({
      ok: false,
      code: "unavailable",
      message: "Booking closes at 18:00 on Sundays.",
    });
    expect(withMessage.code).toBe("unavailable");
    expect(withMessage.what).toBe("Booking closes at 18:00 on Sundays.");

    const blankMessage = fromHandlerFailure({
      ok: false,
      code: "handler_failed",
      message: "   ",
    });
    expect(blankMessage.code).toBe("handler_failed");
    expect(blankMessage.what.length).toBeGreaterThan(0);

    const withoutMessage = fromHandlerFailure({
      ok: false,
      code: "not_found",
    });
    expect(withoutMessage.code).toBe("not_found");
    expect(withoutMessage.what.length).toBeGreaterThan(0);
  });
});
