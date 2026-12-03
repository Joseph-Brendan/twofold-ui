import * as React from "react";
import type { ActionVisualState } from "../core/describe";
import { type HandlerFailure, isHandlerFailure } from "../core/errors";
import { getFallbackAttributes } from "../core/fallback";
import {
  DEFAULT_PHONE_COUNTRY,
  type FieldDefinition,
  type PhoneCountry,
} from "../core/fields";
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
import { validateInput } from "../core/validate";
import { Button } from "../ui/Button";
import { joinClassNames } from "../ui/classes";
import { Field } from "../ui/Field";
import { FieldFrame, getFieldIds } from "../ui/field-parts";
import { StatusMessage, type StatusTone } from "../ui/StatusMessage";

export type SignupFieldType =
  | "name"
  | "email"
  | "phone"
  | "message"
  | "checkbox";

export interface SignupField {
  readonly name: string;
  readonly type: SignupFieldType;
  readonly label: string;
  readonly required?: boolean;
  readonly helpText?: string;
  readonly consent?: boolean;
}

export interface SignupData extends Record<string, unknown> {
  readonly submitted: true;
  readonly values: Readonly<Record<string, string | boolean>>;
}

export type SignupHandlerResult =
  | {
      readonly message?: string;
    }
  | HandlerFailure
  | void;

export interface SignupFormProps {
  readonly fields: readonly SignupField[];
  readonly onSubmit: (
    values: Readonly<Record<string, string | boolean>>,
  ) => SignupHandlerResult | Promise<SignupHandlerResult>;
  readonly label?: string;
  readonly submitLabel?: string;
  readonly phoneCountry?: PhoneCountry;
  readonly actionName?: string;
  readonly disabled?: boolean;
  readonly className?: string;
  readonly onResult?: (result: ActionResult<SignupData>) => void;
}

interface ActiveSubmit {
  readonly caller: "person" | "agent";
  readonly done: Promise<void>;
  readonly finish: () => void;
}

type FocusRequest =
  | { readonly target: "status" }
  | { readonly target: "field"; readonly field: string };

type HandlerMessage =
  | { readonly ok: true; readonly message?: string }
  | { readonly ok: false };

const DEFAULT_ACTION_NAME = "submit_form";
const DEFAULT_LABEL = "Sign up";
const DEFAULT_SUBMIT_LABEL = "Submit";
const DEFAULT_SUCCESS_MESSAGE = "Thank you. Your details have been sent.";
const DEFAULT_SETUP_REASON = "Add at least one field to the form.";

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

function readSubmittedValues(
  value: unknown,
): Readonly<Record<string, string | boolean>> {
  const values: Record<string, string | boolean> = {};

  if (!isPlainRecord(value)) {
    return values;
  }

  for (const [key, item] of Object.entries(value)) {
    if (typeof item === "string" || typeof item === "boolean") {
      values[key] = item;
    }
  }

  return values;
}

function toSignupResult(result: ActionResult): ActionResult<SignupData> {
  if (!result.ok) {
    return result;
  }

  return {
    ok: true,
    summary: result.summary,
    data: {
      submitted: true,
      values: readSubmittedValues(readProperty(result.data, "values")),
    },
  };
}

function internationalPhoneExample(country: PhoneCountry): string {
  const trimmedExample = country.example.trim();
  const nationalExample =
    country.trunkPrefix.length > 0 &&
    trimmedExample.startsWith(country.trunkPrefix)
      ? trimmedExample.slice(country.trunkPrefix.length).trim()
      : trimmedExample;

  return nationalExample.length > 0
    ? `+${country.dialCode} ${nationalExample}`
    : `+${country.dialCode}`;
}

function phoneProblemFix(country: PhoneCountry): string {
  return `Enter a phone number like ${country.example} or ${internationalPhoneExample(country)}.`;
}

function buildPhoneDescription(label: string, country: PhoneCountry): string {
  return `${label}, such as ${country.example} or ${internationalPhoneExample(country)}.`;
}

function buildSignupFields(
  fields: readonly SignupField[],
  country: PhoneCountry,
): readonly FieldDefinition[] {
  return fields.map((field) => {
    const required = field.required === true;
    const base = {
      name: field.name,
      label: field.label,
      required,
      ...(field.helpText !== undefined ? { helpText: field.helpText } : {}),
    };

    switch (field.type) {
      case "name":
        return { ...base, kind: "name", description: `${field.label}.` };
      case "email":
        return {
          ...base,
          kind: "email",
          description: `${field.label} (email address).`,
        };
      case "phone":
        return {
          ...base,
          kind: "phone",
          description: buildPhoneDescription(field.label, country),
          phoneCountry: country,
        };
      case "message":
        return { ...base, kind: "message", description: `${field.label}.` };
      case "checkbox":
        return {
          ...base,
          kind: "checkbox",
          description: `${field.label}.`,
          consent: field.consent === true,
        };
      default:
        throw new Error(`Unsupported signup field type: ${field.type}`);
    }
  });
}

function fieldHelpText(
  field: SignupField,
  country: PhoneCountry,
): string | undefined {
  if (field.helpText !== undefined) {
    return field.helpText;
  }
  if (field.type === "phone") {
    return `Example: ${country.example}`;
  }
  if (field.type === "checkbox" && field.consent === true) {
    return field.required === true
      ? "Requires your own click."
      : "Optional. Only you can tick this box.";
  }
  return undefined;
}

function humanProblemText(field: SignupField, country: PhoneCountry): string {
  if (field.type === "phone") {
    return phoneProblemFix(country);
  }
  if (field.type === "email") {
    return "Enter an email address such as ada@example.com.";
  }
  if (field.type === "checkbox") {
    return `Tick '${field.label}' to continue.`;
  }
  if (field.type === "name") {
    return "Enter your name.";
  }
  if (field.type === "message") {
    return "Enter your message.";
  }
  return `Check '${field.label}'.`;
}

function normalizeProblems(
  fields: readonly SignupField[],
  problems: readonly FieldProblem[],
  country: PhoneCountry,
): readonly FieldProblem[] {
  const byName = new Map(fields.map((field) => [field.name, field]));

  return problems.map((problem) => {
    const field = byName.get(problem.field);
    if (field?.type === "phone") {
      return {
        field: problem.field,
        what: problem.what,
        fix: phoneProblemFix(country),
      };
    }
    return problem;
  });
}

function readProblemCount(
  what: string,
  problems: readonly FieldProblem[],
): number {
  const match = /^(\d+) fields need attention/.exec(what);
  const countText = match?.[1];

  if (countText !== undefined) {
    const count = Number(countText);
    if (Number.isFinite(count)) {
      return count;
    }
  }

  return problems.length;
}

function buildInvalidInputError(
  fields: readonly SignupField[],
  problems: readonly FieldProblem[],
  totalCount: number,
  country: PhoneCountry,
  actionName: string,
): ActionError {
  const normalized = normalizeProblems(fields, problems, country);
  const what =
    totalCount > 5
      ? `Some form fields are missing or invalid. ${String(totalCount)} fields need attention; showing the first 5.`
      : "Some form fields are missing or invalid.";

  return buildErrorResult("invalid_input", {
    what,
    why: "One or more fields failed validation.",
    fix: `Fix each field listed in problems. For phone numbers, use a format like ${country.example}.`,
    next: `Call ${actionName} again with the corrected fields.`,
    problems: normalized,
  });
}

function buildNeedsPersonError(
  field: SignupField,
  actionName: string,
): ActionError {
  return buildErrorResult("needs_person", {
    what:
      field.required === true
        ? `A person must tick '${field.label}' on the page.`
        : `An agent cannot set '${field.label}'.`,
    why: "Only the person using the page is allowed to give consent.",
    fix: `Do not send '${field.name}'; let the person tick '${field.label}' themselves.`,
    next: `Ask the person to tick '${field.label}' on the page and submit, or call ${actionName} without '${field.name}' after they tick it.`,
  });
}

function buildBusyError(actionName: string): ActionError {
  return buildErrorResult("busy", {
    what: "This form is already submitting.",
    why: "Only one submission can run at a time.",
    fix: "Wait for the current submission to finish.",
    next: `Wait a moment before calling ${actionName} again.`,
  });
}

function buildAlreadyDoneError(label: string): ActionError {
  return buildErrorResult("already_done", {
    what: `This ${label} form was already submitted.`,
    why: "Sending the exact same details again would create a duplicate entry.",
    fix: "Do not submit the same details twice.",
    next: `Tell the person their ${label} submission has already been received.`,
  });
}

function buildHandlerFailedError(
  label: string,
  actionName: string,
  failure?: HandlerFailure,
): ActionError {
  const message = failure?.message?.trim();
  const code = failure?.code ?? "handler_failed";

  return buildErrorResult(code, {
    what:
      message !== undefined && message.length > 0
        ? message
        : `Could not submit ${label} right now.`,
    why: "The page could not finish saving the form.",
    fix: "Try submitting again in a moment.",
    next: `Call ${actionName} again or tell the person submission failed.`,
  });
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

function buildEffectiveValues(
  fields: readonly SignupField[],
  values: Readonly<Record<string, string | boolean>>,
): Record<string, string | boolean> {
  const effective: Record<string, string | boolean> = {};

  for (const field of fields) {
    const current = values[field.name];

    if (field.type === "checkbox") {
      effective[field.name] = typeof current === "boolean" ? current : false;
    } else {
      effective[field.name] = typeof current === "string" ? current : "";
    }
  }

  return effective;
}

function initialValues(
  fields: readonly SignupField[],
): Record<string, string | boolean> {
  return buildEffectiveValues(fields, {});
}

function buildConsentState(
  fields: readonly SignupField[],
  values: Readonly<Record<string, string | boolean>>,
): Record<string, boolean> {
  const consentState: Record<string, boolean> = {};

  for (const field of fields) {
    if (field.type === "checkbox" && field.consent === true) {
      consentState[field.name] = values[field.name] === true;
    }
  }

  return consentState;
}

function prepareAgentInput(
  rawInput: unknown,
  fields: readonly SignupField[],
  definitions: readonly FieldDefinition[],
  consentState: Readonly<Record<string, boolean>>,
  country: PhoneCountry,
  actionName: string,
): PreparedActionInput {
  if (isPlainRecord(rawInput)) {
    for (const field of fields) {
      if (field.type !== "checkbox" || field.consent !== true) {
        continue;
      }

      if (Object.hasOwn(rawInput, field.name)) {
        return {
          ok: false,
          error: buildNeedsPersonError(field, actionName),
        };
      }
    }

    for (const field of fields) {
      if (
        field.type === "checkbox" &&
        field.consent === true &&
        field.required === true &&
        consentState[field.name] !== true
      ) {
        return {
          ok: false,
          error: buildNeedsPersonError(field, actionName),
        };
      }
    }
  }

  const validation = validateInput(definitions, rawInput, { consentState });

  if (!validation.ok) {
    if (validation.error.code === "invalid_input") {
      const problems = validation.error.problems ?? [];
      return {
        ok: false,
        error: buildInvalidInputError(
          fields,
          problems,
          readProblemCount(validation.error.what, problems),
          country,
          actionName,
        ),
      };
    }
    return validation;
  }

  return { ok: true, values: validation.values };
}

function preparePersonInput(
  fields: readonly SignupField[],
  definitions: readonly FieldDefinition[],
  values: Readonly<Record<string, string | boolean>>,
  country: PhoneCountry,
  actionName: string,
): PreparedActionInput {
  const regularFields = fields.filter(
    (field) => !(field.type === "checkbox" && field.consent === true),
  );
  const regularDefinitions = definitions.filter(
    (definition) =>
      !(definition.kind === "checkbox" && definition.consent === true),
  );
  const rawInput: Record<string, unknown> = {};

  for (const field of regularFields) {
    rawInput[field.name] =
      field.type === "checkbox"
        ? values[field.name] === true
        : typeof values[field.name] === "string"
          ? values[field.name]
          : "";
  }

  const validation = validateInput(regularDefinitions, rawInput);
  const regularProblems = validation.ok
    ? []
    : [...(validation.error.problems ?? [])];
  const regularCount = validation.ok
    ? 0
    : readProblemCount(validation.error.what, regularProblems);
  const problems: FieldProblem[] = [...regularProblems];

  for (const field of fields) {
    if (
      field.type === "checkbox" &&
      field.consent === true &&
      field.required === true &&
      values[field.name] !== true
    ) {
      problems.push({
        field: field.name,
        what: `'${field.label}' is required.`,
        fix: `Tick '${field.label}' to continue.`,
      });
    }
  }

  if (problems.length > 0) {
    const fieldOrder = new Map(
      fields.map((field, index) => [field.name, index]),
    );

    problems.sort(
      (left, right) =>
        (fieldOrder.get(left.field) ?? Number.MAX_SAFE_INTEGER) -
        (fieldOrder.get(right.field) ?? Number.MAX_SAFE_INTEGER),
    );

    return {
      ok: false,
      error: buildInvalidInputError(
        fields,
        problems,
        regularCount + (problems.length - regularProblems.length),
        country,
        actionName,
      ),
    };
  }

  if (!validation.ok) {
    return validation;
  }

  const submitted = { ...validation.values };

  for (const field of fields) {
    if (field.type === "checkbox" && field.consent === true) {
      submitted[field.name] = values[field.name] === true;
    }
  }

  return { ok: true, values: submitted };
}

function sameValues(
  left: Readonly<Record<string, string | boolean>>,
  right: Readonly<Record<string, string | boolean>>,
): boolean {
  const leftKeys = Object.keys(left);
  const rightKeys = Object.keys(right);

  if (leftKeys.length !== rightKeys.length) {
    return false;
  }

  return leftKeys.every(
    (key) => Object.hasOwn(right, key) && left[key] === right[key],
  );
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

export const SignupForm = React.forwardRef<HTMLFormElement, SignupFormProps>(
  function SignupForm(
    {
      fields,
      onSubmit,
      label = DEFAULT_LABEL,
      submitLabel = DEFAULT_SUBMIT_LABEL,
      phoneCountry = DEFAULT_PHONE_COUNTRY,
      actionName = DEFAULT_ACTION_NAME,
      disabled = false,
      className,
      onResult,
    },
    ref,
  ) {
    const fieldList = fields;
    const definitions = React.useMemo(
      () => buildSignupFields(fieldList, phoneCountry),
      [fieldList, phoneCountry],
    );
    const [values, setValues] = React.useState<
      Record<string, string | boolean>
    >(() => initialValues(fieldList));
    const effectiveValues = React.useMemo(
      () => buildEffectiveValues(fieldList, values),
      [fieldList, values],
    );
    const consentStateRef = React.useRef<Record<string, boolean>>({});

    const [submitState, setSubmitState] =
      React.useState<ActionVisualState>("idle");
    const [personSubmitting, setPersonSubmitting] = React.useState(false);
    const [fieldErrors, setFieldErrors] = React.useState<
      Readonly<Record<string, string>>
    >({});
    const [statusText, setStatusText] = React.useState("");
    const [statusDetail, setStatusDetail] = React.useState("");
    const [statusProblems, setStatusProblems] = React.useState<
      readonly FieldProblem[]
    >([]);
    const [statusTone, setStatusTone] = React.useState<StatusTone>("neutral");
    const [focusRequest, setFocusRequest] = React.useState<FocusRequest | null>(
      null,
    );

    const statusRef = React.useRef<HTMLDivElement>(null);
    const fieldRefs = React.useRef<Record<string, HTMLElement | null>>({});
    const activeSubmitRef = React.useRef<ActiveSubmit | null>(null);
    const personSubmittingRef = React.useRef(false);
    const personActionSeqRef = React.useRef(0);
    const agentStartSeqRef = React.useRef(0);
    const completedValuesRef = React.useRef<Readonly<
      Record<string, string | boolean>
    > | null>(null);
    const onResultRef = React.useRef(onResult);
    const latestValuesRef = React.useRef(effectiveValues);
    const formId = React.useId();
    const noFields = fieldList.length === 0;

    React.useEffect(() => {
      onResultRef.current = onResult;
    }, [onResult]);

    React.useEffect(() => {
      latestValuesRef.current = effectiveValues;
    }, [effectiveValues]);

    const requestFocus = React.useCallback((request: FocusRequest) => {
      setFocusRequest(request);
    }, []);

    React.useEffect(() => {
      if (focusRequest === null) {
        return;
      }

      if (focusRequest.target === "status") {
        statusRef.current?.focus();
      } else {
        const target = fieldRefs.current[focusRequest.field];
        if (target !== null && target !== undefined) {
          target.focus();
        } else {
          statusRef.current?.focus();
        }
      }

      setFocusRequest(null);
    }, [focusRequest]);

    const beginSubmit = React.useCallback(
      (caller: "person" | "agent"): ActiveSubmit => {
        const deferred = createDeferred();
        const active: ActiveSubmit = {
          caller,
          done: deferred.promise,
          finish: deferred.resolve,
        };
        activeSubmitRef.current = active;
        return active;
      },
      [],
    );

    const finishSubmit = React.useCallback((active: ActiveSubmit) => {
      if (activeSubmitRef.current === active) {
        activeSubmitRef.current = null;
      }
      active.finish();
    }, []);

    const buildHumanErrors = React.useCallback(
      (problems: readonly FieldProblem[]): Readonly<Record<string, string>> => {
        const byName = new Map(fieldList.map((field) => [field.name, field]));
        const errors: Record<string, string> = {};

        for (const problem of problems) {
          const field = byName.get(problem.field);
          if (field !== undefined && errors[field.name] === undefined) {
            errors[field.name] = humanProblemText(field, phoneCountry);
          }
        }

        return errors;
      },
      [fieldList, phoneCountry],
    );

    const handleResult = React.useCallback(
      (
        result: ActionResult,
        caller: "person" | "agent",
        moveFocus: boolean,
      ) => {
        onResultRef.current?.(toSignupResult(result));

        if (
          caller === "agent" &&
          personActionSeqRef.current > agentStartSeqRef.current
        ) {
          return;
        }

        if (result.ok) {
          setSubmitState("success");
          setStatusTone("success");
          setStatusText(result.summary);
          setStatusDetail("");
          setStatusProblems([]);
          setFieldErrors({});
          if (caller === "person" && moveFocus) {
            requestFocus({ target: "status" });
          }
          return;
        }

        if (result.code === "already_done") {
          setSubmitState("success");
          setStatusTone("success");
          setStatusText(result.what);
          setStatusDetail("");
          setStatusProblems([]);
          setFieldErrors({});
          if (caller === "person" && moveFocus) {
            requestFocus({ target: "status" });
          }
          return;
        }

        const problems = result.problems ?? [];
        setSubmitState("error");
        setStatusTone("error");
        setStatusText(result.what);
        setStatusDetail(problems.length === 0 ? result.fix : "");
        setStatusProblems(problems);
        setFieldErrors(buildHumanErrors(problems));

        if (caller === "person" && moveFocus) {
          const firstProblem = problems[0]?.field;
          if (firstProblem !== undefined) {
            requestFocus({ target: "field", field: firstProblem });
          } else {
            requestFocus({ target: "status" });
          }
        }
      },
      [buildHumanErrors, requestFocus],
    );

    const invokeSubmit = React.useCallback(
      async (
        submittedValues: Readonly<Record<string, string | boolean>>,
        caller: "person" | "agent",
      ): Promise<ActionResult> => {
        if (activeSubmitRef.current !== null) {
          return buildBusyError(actionName);
        }

        const completed = completedValuesRef.current;
        if (completed !== null && sameValues(completed, submittedValues)) {
          return buildAlreadyDoneError(label);
        }

        const active = beginSubmit(caller);

        try {
          let outcome: unknown;

          try {
            outcome = await onSubmit(submittedValues);
          } catch {
            return buildHandlerFailedError(label, actionName);
          }

          if (isHandlerFailure(outcome)) {
            return buildHandlerFailedError(label, actionName, outcome);
          }

          const parsed = readHandlerMessage(outcome);

          if (!parsed.ok) {
            return buildHandlerFailedError(label, actionName);
          }

          completedValuesRef.current = { ...submittedValues };

          const summary =
            parsed.message ??
            (caller === "person"
              ? DEFAULT_SUCCESS_MESSAGE
              : `Submitted ${label}.`);

          return buildSuccessResult(summary, {
            submitted: true,
            values: { ...submittedValues },
          });
        } finally {
          finishSubmit(active);
        }
      },
      [actionName, beginSubmit, finishSubmit, label, onSubmit],
    );

    const handleAgentSubmit = React.useCallback(
      async (
        submittedValues: Readonly<Record<string, string | boolean>>,
      ): Promise<ActionResult> => {
        if (activeSubmitRef.current !== null) {
          return buildBusyError(actionName);
        }

        agentStartSeqRef.current = personActionSeqRef.current;
        setSubmitState("loading");
        setStatusTone("neutral");
        setStatusText("Submitting...");
        setStatusDetail("");
        setStatusProblems([]);
        setFieldErrors({});

        return invokeSubmit(submittedValues, "agent");
      },
      [actionName, invokeSubmit],
    );

    const preValidate = React.useCallback(
      (_rawInput: unknown): ActionError | null => {
        return activeSubmitRef.current !== null
          ? buildBusyError(actionName)
          : null;
      },
      [actionName],
    );

    const prepareInput = React.useCallback(
      (rawInput: unknown): PreparedActionInput => {
        return prepareAgentInput(
          rawInput,
          fieldList,
          definitions,
          consentStateRef.current,
          phoneCountry,
          actionName,
        );
      },
      [actionName, definitions, fieldList, phoneCountry],
    );

    useAgentAction({
      name: actionName,
      description: `Submits the ${label} form on the page. Sends the entered contact or sign-up details.`,
      risk: "change",
      fields: definitions,
      available: !noFields,
      disabled,
      handlerName: "onSubmit",
      preValidate,
      prepareInput,
      busyError: () => buildBusyError(actionName),
      handler: async (submittedValues) => handleAgentSubmit(submittedValues),
      onResult: (result) => handleResult(result, "agent", false),
      ...(noFields ? { invalidSetupReason: DEFAULT_SETUP_REASON } : {}),
    });

    const handleFieldChange = (field: SignupField, value: string | boolean) => {
      setValues((current) => {
        const next = { ...current, [field.name]: value };
        const nextValues = buildEffectiveValues(fieldList, next);
        latestValuesRef.current = nextValues;
        consentStateRef.current = buildConsentState(fieldList, nextValues);
        return next;
      });
      completedValuesRef.current = null;
      setFieldErrors({});

      if (submitState !== "idle") {
        setSubmitState("idle");
        setStatusTone("neutral");
        setStatusText("");
        setStatusDetail("");
        setStatusProblems([]);
      }
    };

    const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault();

      if (disabled || noFields || personSubmittingRef.current) {
        return;
      }

      personActionSeqRef.current += 1;
      personSubmittingRef.current = true;
      setPersonSubmitting(true);
      setSubmitState("loading");
      setStatusTone("neutral");
      setStatusText("Submitting...");
      setStatusDetail("");
      setStatusProblems([]);
      setFieldErrors({});

      try {
        const active = activeSubmitRef.current;
        if (active?.caller === "agent") {
          await active.done;
        }

        const prepared = preparePersonInput(
          fieldList,
          definitions,
          latestValuesRef.current,
          phoneCountry,
          actionName,
        );

        if (!prepared.ok) {
          handleResult(prepared.error, "person", true);
          return;
        }

        const result = await invokeSubmit(prepared.values, "person");
        handleResult(result, "person", true);
      } finally {
        personSubmittingRef.current = false;
        setPersonSubmitting(false);
      }
    };

    const unavailableMessage = noFields
      ? "This form is not available right now."
      : "";
    const displayText =
      unavailableMessage.length > 0 ? unavailableMessage : statusText;
    const displayTone: StatusTone =
      unavailableMessage.length > 0 ? "unavailable" : statusTone;
    const displayDetail = unavailableMessage.length > 0 ? "" : statusDetail;
    const displayProblems = unavailableMessage.length > 0 ? [] : statusProblems;
    const visualState: ActionVisualState = disabled
      ? "disabled"
      : noFields
        ? "unavailable"
        : submitState;
    const controlsDisabled = disabled || noFields || personSubmitting;
    const buttonDisabled = disabled || noFields || personSubmitting;

    return (
      <form
        ref={ref}
        noValidate
        className={joinClassNames("tf-signup-form", "tf-root", className)}
        {...getFallbackAttributes(actionName, "change", visualState)}
        onSubmit={handleSubmit}
      >
        <h2 className="tf-heading">{label}</h2>

        <div className="tf-signup-fields">
          {fieldList.map((field, index) => {
            const fieldId = `${formId}-${String(index)}`;
            const errorText = fieldErrors[field.name];
            const helpText = fieldHelpText(field, phoneCountry);
            const optional = field.required !== true;
            const required = field.required === true;
            const currentValue = effectiveValues[field.name];

            if (field.type === "checkbox") {
              const showHelp = helpText !== undefined;
              const showError = errorText !== undefined;
              const ids = getFieldIds(fieldId, showHelp, showError);

              return (
                <div className="tf-field" key={field.name}>
                  <div className="tf-checkbox-row">
                    <input
                      ref={(node) => {
                        fieldRefs.current[field.name] = node;
                      }}
                      id={fieldId}
                      className="tf-checkbox"
                      type="checkbox"
                      checked={currentValue === true}
                      onChange={(event) => {
                        handleFieldChange(field, event.target.checked);
                      }}
                      disabled={controlsDisabled}
                      required={required}
                      aria-required={required ? true : undefined}
                      aria-describedby={ids.describedBy}
                      aria-invalid={showError ? true : undefined}
                      aria-errormessage={ids.errorId}
                    />
                    <label className="tf-label" htmlFor={fieldId}>
                      {field.label}
                      {optional ? (
                        <span className="tf-optional"> (optional)</span>
                      ) : null}
                    </label>
                  </div>
                  {showHelp ? (
                    <p className="tf-help" id={ids.helpId}>
                      {helpText}
                    </p>
                  ) : null}
                  {showError ? (
                    <p className="tf-field-error" id={ids.errorId}>
                      {errorText}
                    </p>
                  ) : null}
                </div>
              );
            }

            if (field.type === "message") {
              const showHelp = helpText !== undefined;
              const showError = errorText !== undefined;
              const ids = getFieldIds(fieldId, showHelp, showError);

              return (
                <FieldFrame
                  key={field.name}
                  fieldId={fieldId}
                  label={field.label}
                  optional={optional}
                  helpText={helpText}
                  errorText={errorText}
                  helpId={ids.helpId}
                  errorId={ids.errorId}
                  className={undefined}
                >
                  <textarea
                    ref={(node) => {
                      fieldRefs.current[field.name] = node;
                    }}
                    id={fieldId}
                    className="tf-textarea"
                    rows={4}
                    value={typeof currentValue === "string" ? currentValue : ""}
                    onChange={(event) => {
                      handleFieldChange(field, event.target.value);
                    }}
                    disabled={controlsDisabled}
                    required={required}
                    aria-required={required ? true : undefined}
                    aria-describedby={ids.describedBy}
                    aria-invalid={showError ? true : undefined}
                    aria-errormessage={ids.errorId}
                  />
                </FieldFrame>
              );
            }

            const inputType =
              field.type === "email"
                ? "email"
                : field.type === "phone"
                  ? "tel"
                  : "text";
            const autoComplete =
              field.type === "name"
                ? "name"
                : field.type === "email"
                  ? "email"
                  : field.type === "phone"
                    ? "tel"
                    : undefined;

            return (
              <Field
                key={field.name}
                ref={(node) => {
                  fieldRefs.current[field.name] = node;
                }}
                id={fieldId}
                label={field.label}
                optional={optional}
                helpText={helpText}
                errorText={errorText}
                type={inputType}
                autoComplete={autoComplete}
                value={typeof currentValue === "string" ? currentValue : ""}
                onChange={(event) => {
                  handleFieldChange(field, event.target.value);
                }}
                disabled={controlsDisabled}
                required={required}
                aria-required={required ? true : undefined}
              />
            );
          })}
        </div>

        <Button type="submit" variant="primary" disabled={buttonDisabled}>
          {personSubmitting ? "Submitting..." : submitLabel}
        </Button>

        <StatusMessage ref={statusRef} tabIndex={-1} tone={displayTone}>
          {displayText}
          {displayDetail.length > 0 ? (
            <p className="tf-help">{displayDetail}</p>
          ) : null}
          {displayProblems.length > 0 ? (
            <ul className="tf-error-list">
              {displayProblems.map((problem, index) => (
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
      </form>
    );
  },
);
