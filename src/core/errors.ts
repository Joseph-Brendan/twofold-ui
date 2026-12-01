export const ERROR_CODES = [
  "invalid_input",
  "busy",
  "already_done",
  "needs_confirmation",
  "needs_person",
  "unavailable",
  "slot_taken",
  "not_found",
  "handler_failed",
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

export const HANDLER_FAILURE_CODES = [
  "slot_taken",
  "not_found",
  "unavailable",
  "handler_failed",
] as const;

export type HandlerFailureCode = (typeof HANDLER_FAILURE_CODES)[number];

export interface HandlerFailure {
  readonly ok: false;
  readonly code: HandlerFailureCode;
  readonly message?: string;
}

export interface ErrorTemplate {
  readonly what: string;
  readonly why: string;
  readonly fix: string;
  readonly next: string;
}

export const DEFAULT_ERROR_TEXT: Readonly<Record<ErrorCode, ErrorTemplate>> = {
  invalid_input: {
    what: "Some details are missing or need fixing.",
    why: "One or more fields did not match what this form expects.",
    fix: "Correct each listed field and try again.",
    next: "Check the listed field fixes and try again.",
  },
  busy: {
    what: "This action is already working on a request.",
    why: "Only one request can run at a time on this component.",
    fix: "Keep the same details and wait a moment.",
    next: "Wait a moment, then try again.",
  },
  already_done: {
    what: "This action has already been completed.",
    why: "Running it a second time would repeat work that already succeeded.",
    fix: "Do not run this action again for the same item.",
    next: "Share the completed result with the person.",
  },
  needs_confirmation: {
    what: "Confirmation and a short reason are required first.",
    why: "This permanent action cannot be undone.",
    fix: "Send confirm set to true along with a short reason.",
    next: "Confirm with the person, then call again with confirm and a reason.",
  },
  needs_person: {
    what: "A person must complete this step on the page.",
    why: "Only the person using the page may give consent.",
    fix: "Leave consent fields out and let the person tick them.",
    next: "Ask the person to tick the box on the page first.",
  },
  unavailable: {
    what: "This choice or action is not available right now.",
    why: "The requested item cannot be used at the moment.",
    fix: "Pick one of the available choices instead.",
    next: "Choose an available option or tell the person it is unavailable.",
  },
  slot_taken: {
    what: "That appointment time is no longer free.",
    why: "Someone else booked that time or it is not offered.",
    fix: "Pick one of the free times instead.",
    next: "Check free times and try one of the open slots.",
  },
  not_found: {
    what: "That item could not be found.",
    why: "Nothing on this page matches what was asked for.",
    fix: "Use one of the items shown on the page.",
    next: "Check the available choices and try again.",
  },
  handler_failed: {
    what: "Something went wrong while completing this request.",
    why: "The page could not finish the requested step.",
    fix: "Wait a moment and try again.",
    next: "Try once more or tell the person it could not be completed.",
  },
};

export function getDefaultErrorText(code: ErrorCode): ErrorTemplate {
  return DEFAULT_ERROR_TEXT[code];
}

function isHandlerFailureCode(code: unknown): code is HandlerFailureCode {
  return (
    code === "slot_taken" ||
    code === "not_found" ||
    code === "unavailable" ||
    code === "handler_failed"
  );
}

export function isHandlerFailure(value: unknown): value is HandlerFailure {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  if (!("ok" in value) || value.ok !== false) {
    return false;
  }
  if (!("code" in value) || !isHandlerFailureCode(value.code)) {
    return false;
  }
  if (
    "message" in value &&
    value.message !== undefined &&
    typeof value.message !== "string"
  ) {
    return false;
  }
  return true;
}
