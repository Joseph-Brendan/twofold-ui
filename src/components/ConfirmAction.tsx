import * as React from "react";
import type { ActionVisualState } from "../core/describe";
import { type HandlerFailure, isHandlerFailure } from "../core/errors";
import { getFallbackAttributes } from "../core/fallback";
import type { FieldDefinition } from "../core/fields";
import {
  type ActionError,
  type ActionResult,
  buildErrorResult,
  buildSuccessResult,
  type FieldProblem,
} from "../core/results";
import {
  type PreparedActionInput,
  useAgentAction,
} from "../core/useAgentAction";
import { Button } from "../ui/Button";
import { ConfirmDialog } from "../ui/ConfirmDialog";
import { joinClassNames } from "../ui/classes";
import { StatusMessage, type StatusTone } from "../ui/StatusMessage";

export interface ConfirmActionData extends Record<string, unknown> {
  readonly confirmed: true;
  readonly reason?: string;
}

export type ConfirmHandlerResult =
  | {
      readonly message?: string;
    }
  | HandlerFailure
  | void;

export interface ConfirmActionProps {
  readonly actionName: string;
  readonly buttonLabel: string;
  readonly consequence: string;
  readonly onConfirm: (details: {
    readonly reason?: string;
  }) => ConfirmHandlerResult | Promise<ConfirmHandlerResult>;
  readonly dialogTitle?: string;
  readonly confirmLabel?: string;
  readonly cancelLabel?: string;
  readonly available?: boolean;
  readonly unavailableReason?: string;
  readonly disabled?: boolean;
  readonly className?: string;
  readonly onResult?: (result: ActionResult<ConfirmActionData>) => void;
}

interface ActiveConfirm {
  readonly caller: "person" | "agent";
  readonly promise: Promise<ActionResult>;
}

type HandlerMessage =
  | { readonly ok: true; readonly message?: string }
  | { readonly ok: false };

const DEFAULT_UNAVAILABLE_REASON = "This action is not available right now.";
const DEFAULT_STATUS_LABEL = "Working...";
const MAX_CONSEQUENCE_LENGTH = 300;
const MAX_REASON_LENGTH = 200;
const CONFIRM_FIELDS: readonly FieldDefinition[] = [
  {
    name: "confirm",
    kind: "checkbox",
    label: "Confirm",
    description: "Must be true to run this permanent action.",
    required: true,
  },
  {
    name: "reason",
    kind: "name",
    label: "Reason",
    description:
      "Short plain-English reason for running this permanent action (up to 200 characters).",
    required: true,
  },
];

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readProperty(value: unknown, key: string): unknown {
  if (typeof value !== "object" || value === null) {
    return undefined;
  }
  if (!(key in value)) {
    return undefined;
  }
  return Reflect.get(value, key);
}

function readStringProperty(value: unknown, key: string): string | undefined {
  const candidate = readProperty(value, key);
  return typeof candidate === "string" ? candidate : undefined;
}

function readHandlerMessage(value: unknown): HandlerMessage {
  if (value === undefined || value === null) {
    return { ok: true };
  }

  if (!isPlainRecord(value)) {
    return { ok: false };
  }

  if (!("message" in value) || value.message === undefined) {
    return { ok: true };
  }

  if (typeof value.message !== "string") {
    return { ok: false };
  }

  const message = value.message.trim();
  return message.length > 0 ? { ok: true, message } : { ok: true };
}

function toConfirmResult(
  result: ActionResult,
): ActionResult<ConfirmActionData> {
  if (!result.ok) {
    return result;
  }

  const reason = readStringProperty(result.data, "reason");

  return {
    ok: true,
    summary: result.summary,
    data: {
      confirmed: true,
      ...(reason !== undefined && reason.length > 0 ? { reason } : {}),
    },
  };
}

function buildNeedsConfirmationError(
  consequence: string,
  buttonLabel: string,
  actionName: string,
): ActionError {
  return buildErrorResult("needs_confirmation", {
    what: `Confirmation and a short reason are required before running ${buttonLabel}.`,
    why: `${consequence} This action cannot be undone.`,
    fix: "Pass confirm: true and a non-empty reason explaining why this should run.",
    next: `Confirm with the person, then call ${actionName} with confirm: true and a short reason.`,
  });
}

function buildUnknownFieldError(
  actionName: string,
  fields: readonly string[],
): ActionError {
  const listed = fields.slice(0, 5).join(", ");
  return buildErrorResult("invalid_input", {
    what: "ConfirmAction takes only confirm and reason.",
    why: `Unknown fields were sent: ${listed}.`,
    fix: "Remove the extra fields.",
    next: `Call ${actionName} again with confirm: true and a short reason.`,
    problems: fields.slice(0, 5).map((field) => ({
      field,
      what: "Unknown field.",
      fix: "Remove it.",
    })),
  });
}

function buildReasonTooLongError(actionName: string): ActionError {
  return buildErrorResult("invalid_input", {
    what: "The confirmation reason is too long.",
    why: "ConfirmAction requires a short reason of 200 characters or fewer.",
    fix: "Shorten reason to 200 characters or fewer.",
    next: `Call ${actionName} again with confirm: true and a shorter reason.`,
    problems: [
      {
        field: "reason",
        what: "Reason exceeds 200 characters.",
        fix: "Shorten reason to 200 characters or fewer.",
      },
    ],
  });
}

function buildBusyError(buttonLabel: string, actionName: string): ActionError {
  return buildErrorResult("busy", {
    what: `${buttonLabel} is already running.`,
    why: "Only one request can run at a time.",
    fix: `Do not call ${actionName} again while it is running.`,
    next: "Wait for the current request to finish.",
  });
}

function buildUnavailableError(
  buttonLabel: string,
  actionName: string,
): ActionError {
  return buildErrorResult("unavailable", {
    what: `${buttonLabel} is not available right now.`,
    why: "The action is disabled or not available on the page.",
    fix: `Do not call ${actionName} while it is disabled or unavailable.`,
    next: "Ask the person to make the action available, then try again.",
  });
}

function buildAlreadyDoneError(
  buttonLabel: string,
  actionName: string,
): ActionError {
  return buildErrorResult("already_done", {
    what: `${buttonLabel} has already been completed.`,
    why: "This permanent action already ran and cannot be run a second time.",
    fix: `Do not call ${actionName} again.`,
    next: `Tell the person that ${buttonLabel} is already complete.`,
  });
}

function buildHandlerFailedError(
  buttonLabel: string,
  failure?: HandlerFailure,
): ActionError {
  const message = failure?.message?.trim();
  const code = failure?.code ?? "handler_failed";

  return buildErrorResult(code, {
    what:
      message !== undefined && message.length > 0
        ? message
        : `Could not complete ${buttonLabel} right now.`,
    why: "The permanent action did not complete.",
    fix: "Check whether the item still exists before trying again.",
    next: `Tell the person that ${buttonLabel} failed.`,
  });
}

function prepareConfirmInput(
  rawInput: unknown,
  consequence: string,
  buttonLabel: string,
  actionName: string,
): PreparedActionInput {
  const input = isPlainRecord(rawInput) ? rawInput : undefined;

  if (input !== undefined) {
    const unknownFields = Object.keys(input).filter(
      (key) => key !== "confirm" && key !== "reason",
    );
    if (unknownFields.length > 0) {
      return {
        ok: false,
        error: buildUnknownFieldError(actionName, unknownFields),
      };
    }
  }

  const confirm = input?.confirm;
  const rawReason = input?.reason;
  const reason = typeof rawReason === "string" ? rawReason.trim() : "";

  if (
    confirm !== true ||
    typeof rawReason !== "string" ||
    reason.length === 0
  ) {
    return {
      ok: false,
      error: buildNeedsConfirmationError(consequence, buttonLabel, actionName),
    };
  }

  if (reason.length > MAX_REASON_LENGTH) {
    return {
      ok: false,
      error: buildReasonTooLongError(actionName),
    };
  }

  return {
    ok: true,
    values: {
      confirm: true,
      reason,
    },
  };
}

export const ConfirmAction = React.forwardRef<
  HTMLDivElement,
  ConfirmActionProps
>(function ConfirmAction(
  {
    actionName,
    buttonLabel,
    consequence,
    onConfirm,
    dialogTitle,
    confirmLabel,
    cancelLabel = "Cancel",
    available = true,
    unavailableReason = DEFAULT_UNAVAILABLE_REASON,
    disabled = false,
    className,
    onResult,
  },
  ref,
) {
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [confirmState, setConfirmState] =
    React.useState<ActionVisualState>("idle");
  const [personConfirming, setPersonConfirming] = React.useState(false);
  const [statusText, setStatusText] = React.useState("");
  const [statusDetail, setStatusDetail] = React.useState("");
  const [statusProblems, setStatusProblems] = React.useState<
    readonly FieldProblem[]
  >([]);
  const [statusTone, setStatusTone] = React.useState<StatusTone>("neutral");
  const [focusRequested, setFocusRequested] = React.useState(false);

  const statusRef = React.useRef<HTMLDivElement>(null);
  const activeConfirmRef = React.useRef<ActiveConfirm | null>(null);
  const personConfirmingRef = React.useRef(false);
  const completedRef = React.useRef(false);
  const dialogOpenRef = React.useRef(false);
  const onResultRef = React.useRef(onResult);
  const noteId = React.useId();
  const consequenceTooLong = consequence.length > MAX_CONSEQUENCE_LENGTH;

  React.useEffect(() => {
    dialogOpenRef.current = dialogOpen;
  }, [dialogOpen]);

  React.useEffect(() => {
    onResultRef.current = onResult;
  }, [onResult]);

  React.useEffect(() => {
    if ((disabled || !available) && dialogOpen) {
      setDialogOpen(false);
    }
  }, [available, dialogOpen, disabled]);

  React.useEffect(() => {
    if (!focusRequested) {
      return;
    }
    statusRef.current?.focus();
    setFocusRequested(false);
  }, [focusRequested]);

  const requestFocus = React.useCallback(() => {
    setFocusRequested(true);
  }, []);

  const handleResult = React.useCallback(
    (result: ActionResult, caller: "person" | "agent", moveFocus: boolean) => {
      const dialogWasOpen = dialogOpenRef.current;
      onResultRef.current?.(toConfirmResult(result));

      if (caller === "agent") {
        if (
          !result.ok &&
          result.code === "busy" &&
          activeConfirmRef.current !== null
        ) {
          return;
        }
        if (
          !result.ok &&
          result.code === "already_done" &&
          completedRef.current
        ) {
          return;
        }
      }

      if (result.ok) {
        setConfirmState("success");
        setStatusTone("success");
        setStatusText(result.summary);
        setStatusDetail("");
        setStatusProblems([]);
        setDialogOpen(false);

        if (caller === "person" && moveFocus) {
          requestFocus();
        } else if (caller === "agent" && dialogWasOpen) {
          requestFocus();
        }
        return;
      }

      if (result.code === "already_done" && caller === "person") {
        setConfirmState("success");
        setStatusTone("success");
        setStatusText(result.what);
        setStatusDetail("");
        setStatusProblems([]);
        setDialogOpen(false);

        if (moveFocus) {
          requestFocus();
        }
        return;
      }

      setConfirmState("error");
      setStatusTone("error");
      setStatusText(result.what);
      setStatusDetail(result.fix);
      setStatusProblems(result.problems ?? []);

      const keepDialogOpen =
        caller === "agent" &&
        (result.code === "needs_confirmation" ||
          result.code === "invalid_input");

      if (!keepDialogOpen) {
        setDialogOpen(false);
        if (caller === "agent" && dialogWasOpen) {
          requestFocus();
        }
      }

      if (caller === "person" && moveFocus) {
        requestFocus();
      }
    },
    [requestFocus],
  );

  const performConfirm = React.useCallback(
    async (
      caller: "person" | "agent",
      reason: string | undefined,
    ): Promise<ActionResult> => {
      let outcome: unknown;

      try {
        outcome = await onConfirm(reason !== undefined ? { reason } : {});
      } catch {
        return buildHandlerFailedError(buttonLabel);
      }

      if (isHandlerFailure(outcome)) {
        return buildHandlerFailedError(buttonLabel, outcome);
      }

      const parsed = readHandlerMessage(outcome);

      if (!parsed.ok) {
        return buildHandlerFailedError(buttonLabel);
      }

      completedRef.current = true;

      const summary =
        parsed.message ??
        (caller === "person"
          ? `${buttonLabel} complete.`
          : `${buttonLabel} completed.`);

      return buildSuccessResult(summary, {
        confirmed: true,
        ...(reason !== undefined ? { reason } : {}),
      });
    },
    [buttonLabel, onConfirm],
  );

  const runConfirm = React.useCallback(
    async (
      caller: "person" | "agent",
      reason: string | undefined,
    ): Promise<ActionResult> => {
      const active = activeConfirmRef.current;

      if (active !== null) {
        return active.promise;
      }

      if (completedRef.current) {
        return buildAlreadyDoneError(buttonLabel, actionName);
      }

      const promise = performConfirm(caller, reason);
      activeConfirmRef.current = { caller, promise };

      try {
        return await promise;
      } finally {
        if (activeConfirmRef.current?.promise === promise) {
          activeConfirmRef.current = null;
        }
      }
    },
    [actionName, buttonLabel, performConfirm],
  );

  const handleAgentConfirm = React.useCallback(
    async (
      values: Readonly<Record<string, string | boolean>>,
    ): Promise<ActionResult> => {
      if (disabled || !available || consequenceTooLong) {
        return buildUnavailableError(buttonLabel, actionName);
      }

      if (completedRef.current) {
        return buildAlreadyDoneError(buttonLabel, actionName);
      }

      if (activeConfirmRef.current !== null) {
        return buildBusyError(buttonLabel, actionName);
      }

      const reason = readStringProperty(values, "reason")?.trim();

      if (
        values.confirm !== true ||
        reason === undefined ||
        reason.length === 0
      ) {
        return buildNeedsConfirmationError(
          consequence,
          buttonLabel,
          actionName,
        );
      }

      if (reason.length > MAX_REASON_LENGTH) {
        return buildReasonTooLongError(actionName);
      }

      setConfirmState("loading");
      setStatusTone("neutral");
      setStatusText(DEFAULT_STATUS_LABEL);
      setStatusDetail("");
      setStatusProblems([]);

      return runConfirm("agent", reason);
    },
    [
      actionName,
      available,
      buttonLabel,
      consequence,
      consequenceTooLong,
      disabled,
      runConfirm,
    ],
  );

  const preValidate = React.useCallback(
    (_rawInput: unknown): ActionError | null => {
      if (completedRef.current) {
        return buildAlreadyDoneError(buttonLabel, actionName);
      }

      if (activeConfirmRef.current !== null) {
        return buildBusyError(buttonLabel, actionName);
      }

      return null;
    },
    [actionName, buttonLabel],
  );

  const prepareInput = React.useCallback(
    (rawInput: unknown): PreparedActionInput => {
      return prepareConfirmInput(
        rawInput,
        consequence,
        buttonLabel,
        actionName,
      );
    },
    [actionName, buttonLabel, consequence],
  );

  useAgentAction({
    name: actionName,
    description: `${consequence} This action cannot be undone.`,
    risk: "irreversible",
    fields: CONFIRM_FIELDS,
    available,
    disabled,
    handlerName: "onConfirm",
    preValidate,
    prepareInput,
    busyError: () => buildBusyError(buttonLabel, actionName),
    handler: async (values) => handleAgentConfirm(values),
    onResult: (result) => handleResult(result, "agent", false),
    ...(consequenceTooLong
      ? {
          invalidSetupReason: `The consequence is longer than ${String(MAX_CONSEQUENCE_LENGTH)} characters.`,
        }
      : {}),
  });

  const handleCancel = () => {
    if (personConfirmingRef.current) {
      return;
    }
    setDialogOpen(false);
  };

  const handleConfirm = async () => {
    if (
      personConfirmingRef.current ||
      disabled ||
      !available ||
      confirmState === "success"
    ) {
      return;
    }

    personConfirmingRef.current = true;
    setPersonConfirming(true);

    try {
      const active = activeConfirmRef.current;

      if (active !== null) {
        await active.promise;
        setDialogOpen(false);
        requestFocus();
        return;
      }

      setConfirmState("loading");
      setStatusTone("neutral");
      setStatusText(DEFAULT_STATUS_LABEL);
      setStatusDetail("");
      setStatusProblems([]);

      const result = await runConfirm("person", undefined);
      handleResult(result, "person", true);
    } finally {
      personConfirmingRef.current = false;
      setPersonConfirming(false);
    }
  };

  const visualState: ActionVisualState = disabled
    ? "disabled"
    : !available
      ? "unavailable"
      : confirmState;
  const canTrigger =
    available && !disabled && confirmState !== "success" && !personConfirming;
  const displayStatusText = statusText;
  const displayTone: StatusTone = statusTone;
  const resolvedDialogTitle = dialogTitle ?? `Confirm: ${buttonLabel}`;
  const resolvedConfirmLabel =
    confirmLabel ?? `Yes, ${buttonLabel.toLowerCase()}`;
  const triggerText =
    confirmState === "success" ? `${buttonLabel} complete` : buttonLabel;

  return (
    <div
      ref={ref}
      className={joinClassNames("tf-confirm-action", "tf-root", className)}
    >
      <Button
        type="button"
        variant="danger"
        disabled={!canTrigger}
        aria-describedby={!available ? noteId : undefined}
        {...getFallbackAttributes(actionName, "irreversible", visualState)}
        onClick={() => {
          if (canTrigger) {
            setDialogOpen(true);
          }
        }}
      >
        {triggerText}
      </Button>

      {!available ? (
        <p className="tf-unavailable-note" id={noteId}>
          {unavailableReason}
        </p>
      ) : null}

      <ConfirmDialog
        open={dialogOpen}
        title={resolvedDialogTitle}
        description={`${consequence} This cannot be undone.`}
        cancelLabel={cancelLabel}
        confirmLabel={resolvedConfirmLabel}
        busy={personConfirming}
        confirmVariant="danger"
        onCancel={handleCancel}
        onConfirm={() => {
          void handleConfirm();
        }}
      />

      <StatusMessage ref={statusRef} tabIndex={-1} tone={displayTone}>
        {displayStatusText}
        {statusDetail.length > 0 ? (
          <p className="tf-help">{statusDetail}</p>
        ) : null}
        {statusProblems.length > 0 ? (
          <ul className="tf-error-list">
            {statusProblems.map((problem, index) => (
              <li
                className="tf-error-item"
                key={`${problem.field}-${String(index)}`}
              >
                {problem.what} {problem.fix}
              </li>
            ))}
          </ul>
        ) : null}
      </StatusMessage>
    </div>
  );
});
