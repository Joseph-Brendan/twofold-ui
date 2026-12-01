import {
  type ErrorCode,
  getDefaultErrorText,
  type HandlerFailure,
} from "./errors";

export const MAX_RESULT_JSON_LENGTH = 1400;
export const MAX_SUMMARY_LENGTH = 200;
export const MAX_RESULT_FIELD_LENGTH = 300;
export const MAX_PROBLEMS_COUNT = 5;

export interface FieldProblem {
  readonly field: string;
  readonly what: string;
  readonly fix: string;
}

export interface ActionSuccess<
  TData extends Record<string, unknown> = Record<string, unknown>,
> {
  readonly ok: true;
  readonly summary: string;
  readonly data: TData;
}

export interface ActionError {
  readonly ok: false;
  readonly code: ErrorCode;
  readonly what: string;
  readonly why: string;
  readonly fix: string;
  readonly next: string;
  readonly problems?: readonly FieldProblem[];
}

export type ActionResult<
  TData extends Record<string, unknown> = Record<string, unknown>,
> = ActionSuccess<TData> | ActionError;

export interface ErrorOverrides {
  readonly what?: string;
  readonly why?: string;
  readonly fix?: string;
  readonly next?: string;
  readonly problems?: readonly FieldProblem[];
}

export interface WebMCPTextContent {
  readonly type: "text";
  readonly text: string;
}

export interface WebMCPToolResult {
  readonly content: readonly [WebMCPTextContent];
  readonly isError: boolean;
}

export function truncateText(text: string, maxLength: number): string {
  if (text.length <= maxLength) {
    return text;
  }
  if (maxLength <= 3) {
    return text.slice(0, Math.max(0, maxLength));
  }
  return `${text.slice(0, maxLength - 3)}...`;
}

function sanitizeValue(value: unknown): unknown {
  if (typeof value === "string") {
    return truncateText(value, MAX_RESULT_FIELD_LENGTH);
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item));
  }
  if (typeof value === "object" && value !== null) {
    return sanitizeRecord(value);
  }
  return value;
}

function sanitizeRecord(record: object): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(record)) {
    out[key] = sanitizeValue(val);
  }
  return out;
}

function appendLeftOutNote(
  baseSummary: string,
  droppedCount: number,
  maxLength: number,
): string {
  const suffix = ` (${String(droppedCount)} left out.)`;
  const trimmedBase = truncateText(baseSummary, maxLength - suffix.length);
  return `${trimmedBase}${suffix}`;
}

export function buildSuccessResult(
  summary: string,
  data: Readonly<Record<string, unknown>> = {},
): ActionSuccess {
  const baseSummary = truncateText(summary, MAX_SUMMARY_LENGTH);
  let workingData = sanitizeRecord(data);
  let currentSummary = baseSummary;
  let droppedCount = 0;

  while (
    JSON.stringify({
      ok: true,
      summary: currentSummary,
      data: workingData,
    }).length > MAX_RESULT_JSON_LENGTH
  ) {
    let longestArray:
      | { readonly key: string; readonly items: unknown[] }
      | undefined;

    for (const [key, val] of Object.entries(workingData)) {
      if (
        Array.isArray(val) &&
        val.length > (longestArray?.items.length ?? 0)
      ) {
        longestArray = { key, items: val };
      }
    }

    if (longestArray !== undefined) {
      workingData = {
        ...workingData,
        [longestArray.key]: longestArray.items.slice(0, -1),
      };
    } else {
      workingData = Object.fromEntries(
        Object.entries(workingData).slice(0, -1),
      );
    }

    droppedCount += 1;
    currentSummary = appendLeftOutNote(
      baseSummary,
      droppedCount,
      MAX_SUMMARY_LENGTH,
    );
  }

  return {
    ok: true,
    summary: currentSummary,
    data: workingData,
  };
}

function formatProblemsWhat(baseWhat: string, extraCount: number): string {
  if (extraCount <= 0) {
    return baseWhat;
  }
  if (
    baseWhat.includes("more found") ||
    baseWhat.includes("showing the first")
  ) {
    return baseWhat;
  }
  const note = ` (${String(extraCount)} more found.)`;
  return `${truncateText(baseWhat, MAX_RESULT_FIELD_LENGTH - note.length)}${note}`;
}

export function buildErrorResult(
  code: ErrorCode,
  overrides?: ErrorOverrides,
): ActionError {
  const defaults = getDefaultErrorText(code);
  const baseWhat = truncateText(
    overrides?.what ?? defaults.what,
    MAX_RESULT_FIELD_LENGTH,
  );
  const why = truncateText(
    overrides?.why ?? defaults.why,
    MAX_RESULT_FIELD_LENGTH,
  );
  const fix = truncateText(
    overrides?.fix ?? defaults.fix,
    MAX_RESULT_FIELD_LENGTH,
  );
  const next = truncateText(
    overrides?.next ?? defaults.next,
    MAX_RESULT_FIELD_LENGTH,
  );

  if (overrides?.problems === undefined) {
    return {
      ok: false,
      code,
      what: baseWhat,
      why,
      fix,
      next,
    };
  }

  const sanitizedProblems: FieldProblem[] = overrides.problems.map((p) => ({
    field: truncateText(p.field, MAX_RESULT_FIELD_LENGTH),
    what: truncateText(p.what, MAX_RESULT_FIELD_LENGTH),
    fix: truncateText(p.fix, MAX_RESULT_FIELD_LENGTH),
  }));

  let kept = sanitizedProblems.slice(0, MAX_PROBLEMS_COUNT);
  let extraCount = sanitizedProblems.length - kept.length;
  let what = formatProblemsWhat(baseWhat, extraCount);

  while (
    kept.length > 0 &&
    JSON.stringify({
      ok: false,
      code,
      what,
      why,
      fix,
      next,
      problems: kept,
    }).length > MAX_RESULT_JSON_LENGTH
  ) {
    kept = kept.slice(0, -1);
    extraCount += 1;
    what = formatProblemsWhat(baseWhat, extraCount);
  }

  return {
    ok: false,
    code,
    what,
    why,
    fix,
    next,
    problems: kept,
  };
}

export function fromHandlerFailure(failure: HandlerFailure): ActionError {
  const trimmed = failure.message?.trim();
  if (trimmed !== undefined && trimmed.length > 0) {
    return buildErrorResult(failure.code, { what: trimmed });
  }
  return buildErrorResult(failure.code);
}

export function toWebMCPResult<
  TData extends Record<string, unknown> = Record<string, unknown>,
>(result: ActionResult<TData>): WebMCPToolResult {
  return {
    content: [{ type: "text", text: JSON.stringify(result) }],
    isError: !result.ok,
  };
}
