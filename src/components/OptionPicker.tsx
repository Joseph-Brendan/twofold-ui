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
  fromHandlerFailure,
} from "../core/results";
import { useAgentAction } from "../core/useAgentAction";
import { joinClassNames } from "../ui/classes";
import { StatusMessage, type StatusTone } from "../ui/StatusMessage";

export interface OptionItem {
  readonly value: string;
  readonly label: string;
  readonly description?: string;
  readonly available?: boolean;
  readonly unavailableReason?: string;
}

export interface OptionSelectionData extends Record<string, unknown> {
  readonly value: string;
  readonly label: string;
}

export interface OptionPickerProps {
  readonly label: string;
  readonly options: readonly OptionItem[];
  readonly value?: string;
  readonly defaultValue?: string;
  readonly onChange?: (
    value: string,
  ) => void | HandlerFailure | Promise<void | HandlerFailure>;
  readonly name?: string;
  readonly helpText?: string;
  readonly actionName?: string;
  readonly disabled?: boolean;
  readonly className?: string;
  readonly onResult?: (result: ActionResult<OptionSelectionData>) => void;
}

interface ActiveChange {
  readonly caller: "person" | "agent";
  readonly done: Promise<void>;
  readonly finish: () => void;
}

const DEFAULT_ACTION_NAME = "choose_option";

function isOptionAvailable(option: OptionItem): boolean {
  return option.available !== false;
}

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

function readStringValue(
  values: Readonly<Record<string, string | boolean>>,
  key: string,
): string | undefined {
  const value = values[key];
  return typeof value === "string" ? value : undefined;
}

function availableValues(options: readonly OptionItem[]): string {
  const values = options
    .filter(isOptionAvailable)
    .map((option) => option.value);
  return values.length > 0 ? values.join(", ") : "no available choices";
}

function availableChoices(options: readonly OptionItem[]): string {
  const choices = options
    .filter(isOptionAvailable)
    .map((option) => `${option.value} (${option.label})`);

  return choices.length > 0
    ? choices.join(", ")
    : "No choices are available right now.";
}

function buildBusyError(label: string, actionName: string): ActionError {
  return buildErrorResult("busy", {
    what: `${label} is already updating.`,
    why: "Another selection change is still finishing.",
    fix: "Wait a moment before choosing again.",
    next: `Call ${actionName} again once the current change finishes.`,
  });
}

function buildInvalidInputError(
  options: readonly OptionItem[],
  actionName: string,
): ActionError {
  const values = availableValues(options);

  return buildErrorResult("invalid_input", {
    what: "Provide an option value to choose.",
    why: "The value field was missing, empty, or not text.",
    fix: `Send value as one of: ${values}.`,
    next: `Call ${actionName} with one of the available values.`,
    problems: [
      {
        field: "value",
        what: "Option value is required.",
        fix: `Pass one of: ${values}.`,
      },
    ],
  });
}

function buildUnavailableError(
  option: OptionItem,
  options: readonly OptionItem[],
  actionName: string,
): ActionError {
  const reason = option.unavailableReason?.trim();

  return buildErrorResult("unavailable", {
    what: `${option.label} is not available right now.`,
    why:
      reason !== undefined && reason.length > 0
        ? reason
        : "That option cannot be chosen right now.",
    fix: `Available choices are: ${availableChoices(options)}.`,
    next: `Call ${actionName} with one of the available choices.`,
  });
}

function buildNotFoundError(
  label: string,
  options: readonly OptionItem[],
  actionName: string,
): ActionError {
  return buildErrorResult("not_found", {
    what: `That option does not exist for ${label}.`,
    why: "No choice matches the value you sent.",
    fix: `Available choices are: ${availableChoices(options)}.`,
    next: `Call ${actionName} with one of the listed values.`,
  });
}

function buildHandlerFailedError(
  label: string,
  actionName: string,
  message: string | undefined,
): ActionError {
  return buildErrorResult("handler_failed", {
    what: message ?? `Could not update ${label} right now.`,
    why: "The page could not save the chosen option.",
    fix: "Try selecting the option again.",
    next: `Call ${actionName} again in a moment.`,
  });
}

function toSelectionResult(
  result: ActionResult,
  fallback: OptionSelectionData,
): ActionResult<OptionSelectionData> {
  if (!result.ok) {
    return result;
  }

  return {
    ok: true,
    summary: result.summary,
    data: {
      value: readStringProperty(result.data, "value") ?? fallback.value,
      label: readStringProperty(result.data, "label") ?? fallback.label,
    },
  };
}

function createDeferred(): {
  readonly promise: Promise<void>;
  readonly resolve: () => void;
} {
  let resolveFn: (() => void) | undefined;
  const promise = new Promise<void>((resolve) => {
    resolveFn = resolve;
  });

  return {
    promise,
    resolve: () => {
      resolveFn?.();
    },
  };
}

export const OptionPicker = React.forwardRef<
  HTMLFieldSetElement,
  OptionPickerProps
>(function OptionPicker(
  {
    label,
    options,
    value,
    defaultValue,
    onChange,
    name,
    helpText,
    actionName = DEFAULT_ACTION_NAME,
    disabled = false,
    className,
    onResult,
  },
  ref,
) {
  const groupId = React.useId();
  const groupName = name ?? groupId;
  const helpId = `${groupId}-help`;
  const statusId = `${groupId}-status`;
  const isControlled = value !== undefined;

  const availableOptions = React.useMemo(
    () => options.filter(isOptionAvailable),
    [options],
  );
  const hasAvailableOptions = availableOptions.length > 0;
  const choices = React.useMemo(
    () =>
      options.map((option) => ({
        value: option.value,
        label: option.label,
        ...(option.description !== undefined
          ? { description: option.description }
          : {}),
        available: isOptionAvailable(option),
        ...(option.unavailableReason !== undefined
          ? { unavailableReason: option.unavailableReason }
          : {}),
      })),
    [options],
  );
  const fields = React.useMemo<readonly FieldDefinition[]>(
    () => [
      {
        name: "value",
        kind: "choice",
        label,
        description: `Option value to select for ${label}.`,
        required: true,
        choices,
      },
    ],
    [choices, label],
  );

  const [internalValue, setInternalValue] = React.useState(() => {
    if (defaultValue === undefined) {
      return "";
    }
    return options.some(
      (option) => option.value === defaultValue && isOptionAvailable(option),
    )
      ? defaultValue
      : "";
  });
  const [changeState, setChangeState] =
    React.useState<ActionVisualState>("idle");
  const [statusText, setStatusText] = React.useState("");
  const [statusDetail, setStatusDetail] = React.useState("");
  const [statusProblems, setStatusProblems] = React.useState<
    readonly FieldProblem[]
  >([]);
  const [statusTone, setStatusTone] = React.useState<StatusTone>("neutral");

  const activeChangeRef = React.useRef<ActiveChange | null>(null);
  const personQueueRef = React.useRef<Promise<void>>(Promise.resolve());
  const personActionSeqRef = React.useRef(0);
  const agentStartSeqRef = React.useRef(0);
  const onResultRef = React.useRef(onResult);
  const radioRefs = React.useRef<Map<string, HTMLInputElement>>(new Map());

  const selectedValue = isControlled ? value : internalValue;
  const checkedValue =
    selectedValue !== undefined &&
    options.some(
      (option) => option.value === selectedValue && isOptionAvailable(option),
    )
      ? selectedValue
      : "";

  React.useEffect(() => {
    onResultRef.current = onResult;
  }, [onResult]);

  React.useEffect(() => {
    if (isControlled || internalValue.length === 0) {
      return;
    }

    const stillAvailable = options.some(
      (option) => option.value === internalValue && isOptionAvailable(option),
    );

    if (!stillAvailable) {
      setInternalValue("");
    }
  }, [internalValue, isControlled, options]);

  const beginChange = React.useCallback(
    (caller: "person" | "agent"): ActiveChange => {
      const deferred = createDeferred();
      const request: ActiveChange = {
        caller,
        done: deferred.promise,
        finish: deferred.resolve,
      };
      activeChangeRef.current = request;
      return request;
    },
    [],
  );

  const finishChange = React.useCallback((request: ActiveChange) => {
    if (activeChangeRef.current === request) {
      activeChangeRef.current = null;
    }
    request.finish();
  }, []);

  const handleResult = React.useCallback(
    (result: ActionResult, caller: "person" | "agent") => {
      const fallback: OptionSelectionData = { value: "", label: "" };
      onResultRef.current?.(toSelectionResult(result, fallback));

      if (caller === "agent") {
        if (
          !result.ok &&
          result.code === "busy" &&
          activeChangeRef.current !== null
        ) {
          return;
        }
        if (personActionSeqRef.current > agentStartSeqRef.current) {
          return;
        }
      }

      if (result.ok) {
        const selected = readStringProperty(result.data, "value") ?? "";
        const selectedLabel =
          readStringProperty(result.data, "label") ?? selected;

        if (!isControlled && selected.length > 0) {
          setInternalValue(selected);
        }

        setChangeState("success");
        setStatusTone("success");
        setStatusText(`Selected ${selectedLabel} for ${label}.`);
        setStatusDetail("");
        setStatusProblems([]);
        return;
      }

      setChangeState("error");
      setStatusTone("error");
      setStatusText(result.what);
      setStatusDetail(result.fix);
      setStatusProblems(result.problems ?? []);
    },
    [isControlled, label],
  );

  const invokeSelection = React.useCallback(
    async (
      optionValue: string,
      caller: "person" | "agent",
    ): Promise<ActionResult> => {
      const option = options.find((item) => item.value === optionValue);

      if (option === undefined) {
        return buildNotFoundError(label, options, actionName);
      }

      if (!isOptionAvailable(option)) {
        return buildUnavailableError(option, options, actionName);
      }

      if (activeChangeRef.current !== null) {
        return buildBusyError(label, actionName);
      }

      const request = beginChange(caller);

      try {
        let initial: void | HandlerFailure | Promise<void | HandlerFailure>;

        try {
          initial = onChange?.(option.value);
        } catch {
          return buildHandlerFailedError(label, actionName, undefined);
        }

        let outcome: void | HandlerFailure;

        if (initial instanceof Promise) {
          setChangeState("loading");
          setStatusTone("neutral");
          setStatusText("Saving choice...");
          setStatusDetail("");
          setStatusProblems([]);

          try {
            outcome = await initial;
          } catch {
            return buildHandlerFailedError(label, actionName, undefined);
          }
        } else {
          outcome = initial;
        }

        if (isHandlerFailure(outcome)) {
          if (outcome.code === "handler_failed") {
            return buildHandlerFailedError(label, actionName, outcome.message);
          }
          return fromHandlerFailure(outcome);
        }

        return buildSuccessResult(`Selected ${option.label} for ${label}.`, {
          value: option.value,
          label: option.label,
        });
      } finally {
        finishChange(request);
      }
    },
    [actionName, beginChange, finishChange, label, onChange, options],
  );

  const preValidate = React.useCallback(
    (rawInput: unknown): ActionError | null => {
      if (activeChangeRef.current !== null) {
        return buildBusyError(label, actionName);
      }

      const value = isPlainRecord(rawInput)
        ? readStringProperty(rawInput, "value")
        : undefined;

      if (value === undefined || value.trim().length === 0) {
        return buildInvalidInputError(options, actionName);
      }

      const option = options.find((item) => item.value === value);

      if (option === undefined) {
        return buildNotFoundError(label, options, actionName);
      }

      if (!isOptionAvailable(option)) {
        return buildUnavailableError(option, options, actionName);
      }

      return null;
    },
    [actionName, label, options],
  );

  const handleAgentSelection = React.useCallback(
    async (
      values: Readonly<Record<string, string | boolean>>,
    ): Promise<ActionResult> => {
      const value = readStringValue(values, "value");

      if (value === undefined) {
        return buildInvalidInputError(options, actionName);
      }

      agentStartSeqRef.current = personActionSeqRef.current;
      return invokeSelection(value, "agent");
    },
    [actionName, invokeSelection, options],
  );

  useAgentAction({
    name: actionName,
    description: `Chooses an option for ${label}. Updates the selected choice on the page.`,
    risk: "change",
    fields,
    available: hasAvailableOptions,
    disabled,
    handlerName: "onChange",
    preValidate,
    busyError: () => buildBusyError(label, actionName),
    handler: async (values) => handleAgentSelection(values),
    onResult: (result) => handleResult(result, "agent"),
  });

  const queuePersonSelection = React.useCallback(
    (optionValue: string) => {
      personActionSeqRef.current += 1;

      const task = personQueueRef.current.then(async () => {
        const active = activeChangeRef.current;

        if (active !== null) {
          await active.done;
        }

        const option = options.find((item) => item.value === optionValue);

        if (option === undefined) {
          handleResult(
            buildNotFoundError(label, options, actionName),
            "person",
          );
          return;
        }

        if (!isOptionAvailable(option)) {
          handleResult(
            buildUnavailableError(option, options, actionName),
            "person",
          );
          return;
        }

        const result = await invokeSelection(optionValue, "person");
        handleResult(result, "person");
      });

      personQueueRef.current = task.catch(() => undefined);
      void task;
    },
    [actionName, handleResult, invokeSelection, label, options],
  );

  const handleKeyDown = (
    event: React.KeyboardEvent<HTMLInputElement>,
    optionValue: string,
  ) => {
    if (disabled || !hasAvailableOptions) {
      return;
    }

    const isDown = event.key === "ArrowDown" || event.key === "ArrowRight";
    const isUp = event.key === "ArrowUp" || event.key === "ArrowLeft";

    if (!isDown && !isUp) {
      return;
    }

    event.preventDefault();

    const currentIndex = availableOptions.findIndex(
      (option) => option.value === optionValue,
    );

    if (currentIndex < 0) {
      return;
    }

    const step = isDown ? 1 : -1;
    const nextIndex =
      (currentIndex + step + availableOptions.length) % availableOptions.length;
    const next = availableOptions[nextIndex];

    if (next === undefined) {
      return;
    }

    const input = radioRefs.current.get(next.value);
    input?.focus();

    if (next.value !== optionValue) {
      queuePersonSelection(next.value);
    }
  };

  const visualState: ActionVisualState = disabled
    ? "disabled"
    : !hasAvailableOptions
      ? "unavailable"
      : changeState;
  const noOptionsMessage = !hasAvailableOptions
    ? "No options are available right now."
    : "";
  const displayStatusText =
    noOptionsMessage.length > 0 ? noOptionsMessage : statusText;
  const displayTone: StatusTone =
    noOptionsMessage.length > 0 ? "unavailable" : statusTone;
  const displayDetail = noOptionsMessage.length > 0 ? "" : statusDetail;
  const displayProblems = noOptionsMessage.length > 0 ? [] : statusProblems;
  const describedByIds = [
    helpText !== undefined ? helpId : undefined,
    changeState === "error" ? statusId : undefined,
  ]
    .filter((id): id is string => id !== undefined)
    .join(" ");

  return (
    <fieldset
      ref={ref}
      className={joinClassNames(
        "tf-option-picker",
        "tf-fieldset",
        "tf-root",
        className,
      )}
      disabled={disabled}
      aria-describedby={describedByIds.length > 0 ? describedByIds : undefined}
      aria-invalid={changeState === "error" ? true : undefined}
      {...getFallbackAttributes(actionName, "change", visualState)}
    >
      <legend className="tf-legend">{label}</legend>

      {helpText !== undefined ? (
        <p className="tf-help" id={helpId}>
          {helpText}
        </p>
      ) : null}

      <div className="tf-option-list">
        {options.map((option, index) => {
          const available = isOptionAvailable(option);
          const optionId = `${groupId}-option-${String(index)}`;
          const descriptionId = `${optionId}-description`;
          const reasonId = `${optionId}-reason`;
          const description =
            option.description !== undefined &&
            option.description.trim().length > 0
              ? option.description
              : undefined;
          const unavailableReason = option.unavailableReason?.trim();
          const reasonText = !available
            ? unavailableReason !== undefined && unavailableReason.length > 0
              ? `Unavailable: ${unavailableReason}`
              : "Unavailable right now."
            : undefined;
          const optionDescribedBy = [
            description !== undefined ? descriptionId : undefined,
            reasonText !== undefined ? reasonId : undefined,
          ]
            .filter((id): id is string => id !== undefined)
            .join(" ");

          return (
            <div
              className={joinClassNames(
                "tf-option-item",
                "tf-radio-row",
                !available && "tf-option-item-unavailable",
              )}
              key={option.value}
            >
              <input
                ref={(node) => {
                  if (node === null) {
                    radioRefs.current.delete(option.value);
                  } else {
                    radioRefs.current.set(option.value, node);
                  }
                }}
                className="tf-radio"
                type="radio"
                id={optionId}
                name={groupName}
                value={option.value}
                checked={option.value === checkedValue}
                disabled={disabled || !available}
                aria-describedby={
                  optionDescribedBy.length > 0 ? optionDescribedBy : undefined
                }
                onChange={() => {
                  queuePersonSelection(option.value);
                }}
                onKeyDown={(event) => {
                  handleKeyDown(event, option.value);
                }}
              />
              <div className="tf-option-body">
                <label className="tf-option-label" htmlFor={optionId}>
                  {option.label}
                </label>
                {description !== undefined ? (
                  <p className="tf-option-description" id={descriptionId}>
                    {description}
                  </p>
                ) : null}
                {reasonText !== undefined ? (
                  <p className="tf-option-reason" id={reasonId}>
                    {reasonText}
                  </p>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>

      <StatusMessage id={statusId} tone={displayTone}>
        {displayStatusText}
        {displayDetail.length > 0 ? (
          <p className="tf-help">{displayDetail}</p>
        ) : null}
        {displayProblems.length > 0 ? (
          <ul className="tf-error-list">
            {displayProblems.map((problem, problemIndex) => (
              <li
                className="tf-error-item"
                key={`${problem.field}-${String(problemIndex)}`}
              >
                {problem.what} {problem.fix}
              </li>
            ))}
          </ul>
        ) : null}
      </StatusMessage>
    </fieldset>
  );
});
