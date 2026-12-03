import * as React from "react";
import { useWebMCP } from "use-webmcp-tool";
import {
  buildActionDescription,
  isValidActionName,
  type RegistryActionStatus,
} from "./describe";
import type { HandlerFailure } from "./errors";
import {
  type FieldDefinition,
  fieldsToJsonSchema,
  type JsonObjectSchema,
} from "./fields";
import { removeRegistryAction, upsertRegistryAction } from "./registry";
import {
  type ActionError,
  type ActionResult,
  buildErrorResult,
  buildSuccessResult,
  fromHandlerFailure,
  toWebMCPResult,
} from "./results";
import { type RiskLevel, riskToAnnotations } from "./risk";
import { validateInput } from "./validate";

export interface BusyLock {
  current: boolean;
}

export type AgentHandlerOutput =
  | {
      readonly summary: string;
      readonly data?: Readonly<Record<string, unknown>>;
    }
  | ActionResult
  | HandlerFailure;

export type PreparedActionInput =
  | {
      readonly ok: true;
      readonly values: Readonly<Record<string, string | boolean>>;
    }
  | {
      readonly ok: false;
      readonly error: ActionError;
    };

export interface AgentActionInput {
  readonly name: string;
  readonly description: string;
  readonly risk: RiskLevel;
  readonly untrustedContent?: boolean;
  readonly formattedAmount?: string;
  readonly fields: readonly FieldDefinition[];
  readonly inputSchemaOverride?: JsonObjectSchema;
  readonly prepareInput?: (rawInput: unknown) => PreparedActionInput;
  readonly consentState?: Readonly<Record<string, boolean>>;
  readonly preValidate?: (rawInput: unknown) => ActionError | null;
  readonly available: boolean;
  readonly disabled: boolean;
  readonly invalidSetupReason?: string;
  readonly handlerName?: string;
  readonly busyRef?: BusyLock;
  readonly busyError?: () => ActionError;
  readonly onResult?: (result: ActionResult) => void;
  readonly handler: (
    values: Readonly<Record<string, string | boolean>>,
    caller: "agent" | "person",
  ) => Promise<AgentHandlerOutput> | AgentHandlerOutput;
}

export interface UseAgentActionState {
  readonly supported: boolean;
  readonly registered: boolean;
  readonly status: RegistryActionStatus;
  readonly runAsAgent: (rawInput: unknown) => Promise<ActionResult>;
}

function isDevEnvironment(): boolean {
  if (typeof process === "undefined" || process.env === undefined) {
    return false;
  }
  return process.env.NODE_ENV !== "production";
}

function logDiagnosticOnce(
  loggedRef: { current: string | null },
  key: string,
  level: "error" | "warn",
  message: string,
): void {
  if (loggedRef.current === key) {
    return;
  }
  loggedRef.current = key;
  if (level === "error") {
    console.error(message);
  } else {
    console.warn(message);
  }
}

function normalizeHandlerOutcome(outcome: AgentHandlerOutput): ActionResult {
  if ("ok" in outcome) {
    if (outcome.ok) {
      return buildSuccessResult(outcome.summary, outcome.data);
    }

    if ("what" in outcome) {
      return buildErrorResult(
        outcome.code,
        outcome.problems !== undefined
          ? {
              what: outcome.what,
              why: outcome.why,
              fix: outcome.fix,
              next: outcome.next,
              problems: outcome.problems,
            }
          : {
              what: outcome.what,
              why: outcome.why,
              fix: outcome.fix,
              next: outcome.next,
            },
      );
    }

    return fromHandlerFailure(outcome);
  }

  return buildSuccessResult(outcome.summary, outcome.data ?? {});
}

function computeStatus(
  nameValid: boolean,
  hasInvalidSetup: boolean,
  disabled: boolean,
  available: boolean,
  supported: boolean,
  registered: boolean,
  error: Error | null,
): RegistryActionStatus {
  if (!nameValid) {
    return "invalid name";
  }
  if (hasInvalidSetup) {
    return "invalid setup";
  }
  if (disabled) {
    return "disabled";
  }
  if (!available) {
    return "unavailable";
  }
  if (error !== null && error.name === "InvalidStateError") {
    return "name already used";
  }
  if (!supported || !registered) {
    return "not supported";
  }
  return "registered";
}

export function useAgentAction(input: AgentActionInput): UseAgentActionState {
  const instanceId = React.useId();
  const internalBusyRef = React.useRef<boolean>(false);
  const latestInputRef = React.useRef<AgentActionInput>(input);
  const loggedDiagnosticRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    latestInputRef.current = input;
  });

  const nameValid = isValidActionName(input.name);
  const hasInvalidSetup = input.invalidSetupReason !== undefined;

  const description = buildActionDescription(
    input.formattedAmount !== undefined
      ? {
          description: input.description,
          risk: input.risk,
          formattedAmount: input.formattedAmount,
        }
      : {
          description: input.description,
          risk: input.risk,
        },
  );
  const inputSchema =
    input.inputSchemaOverride ?? fieldsToJsonSchema(input.fields);
  const annotations = riskToAnnotations(
    input.risk,
    input.untrustedContent !== undefined
      ? { untrustedContent: input.untrustedContent }
      : undefined,
  );

  const shouldEnable =
    nameValid && !hasInvalidSetup && !input.disabled && input.available;

  const runAsAgent = React.useCallback(
    async (rawInput: unknown): Promise<ActionResult> => {
      const current = latestInputRef.current;
      const lock = current.busyRef ?? internalBusyRef;

      if (
        current.disabled ||
        !current.available ||
        current.invalidSetupReason !== undefined ||
        !isValidActionName(current.name)
      ) {
        const unavailable = buildErrorResult("unavailable");
        current.onResult?.(unavailable);
        return unavailable;
      }

      if (lock.current) {
        const busyErr = current.busyError?.() ?? buildErrorResult("busy");
        current.onResult?.(busyErr);
        return busyErr;
      }

      if (current.preValidate !== undefined) {
        const preError = current.preValidate(rawInput);
        if (preError !== null) {
          current.onResult?.(preError);
          return preError;
        }
      }

      let values: Readonly<Record<string, string | boolean>>;

      if (current.prepareInput !== undefined) {
        const prepared = current.prepareInput(rawInput);
        if (!prepared.ok) {
          current.onResult?.(prepared.error);
          return prepared.error;
        }
        values = prepared.values;
      } else {
        const validation = validateInput(
          current.fields,
          rawInput,
          current.consentState !== undefined
            ? { consentState: current.consentState }
            : undefined,
        );
        if (!validation.ok) {
          current.onResult?.(validation.error);
          return validation.error;
        }
        values = validation.values;
      }

      lock.current = true;
      let finalResult: ActionResult;
      try {
        const outcome = await current.handler(values, "agent");
        finalResult = normalizeHandlerOutcome(outcome);
      } catch {
        finalResult = buildErrorResult("handler_failed");
      } finally {
        lock.current = false;
      }

      current.onResult?.(finalResult);
      return finalResult;
    },
    [],
  );

  const webmcpState = useWebMCP({
    name: input.name,
    description,
    inputSchema,
    annotations,
    enabled: shouldEnable,
    execute: async (args) => {
      const result = await runAsAgent(args);
      return toWebMCPResult(result);
    },
  });

  const status = computeStatus(
    nameValid,
    hasInvalidSetup,
    input.disabled,
    input.available,
    webmcpState.supported,
    webmcpState.registered,
    webmcpState.error,
  );

  React.useEffect(() => {
    if (!isDevEnvironment()) {
      return;
    }

    if (!nameValid) {
      logDiagnosticOnce(
        loggedDiagnosticRef,
        `invalid-name:${input.name}`,
        "error",
        `Twofold UI: Action name '${input.name}' must use 1 to 30 letters, numbers, dots, hyphens, or underscores.`,
      );
      return;
    }

    if (input.invalidSetupReason !== undefined) {
      logDiagnosticOnce(
        loggedDiagnosticRef,
        `invalid-setup:${input.name}:${input.invalidSetupReason}`,
        "error",
        `Twofold UI: Invalid setup for '${input.name}': ${input.invalidSetupReason}`,
      );
      return;
    }

    if (
      webmcpState.error !== null &&
      webmcpState.error.name === "InvalidStateError"
    ) {
      logDiagnosticOnce(
        loggedDiagnosticRef,
        `duplicate:${input.name}`,
        "warn",
        `Twofold UI: Action name '${input.name}' is already used on this page. Pass actionName to give each component its own name.`,
      );
    }
  }, [nameValid, input.name, input.invalidSetupReason, webmcpState.error]);

  React.useEffect(() => {
    upsertRegistryAction({
      id: instanceId,
      name: input.name,
      description,
      risk: input.risk,
      fields: input.fields,
      inputSchema,
      annotations,
      status,
      ...(input.handlerName !== undefined
        ? { handlerName: input.handlerName }
        : {}),
      run: runAsAgent,
    });
  });

  React.useEffect(() => {
    return () => {
      removeRegistryAction(instanceId);
    };
  }, [instanceId]);

  return {
    supported: webmcpState.supported,
    registered: webmcpState.registered,
    status,
    runAsAgent,
  };
}
