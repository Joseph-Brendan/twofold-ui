import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  installFakeModelContext,
  parseToolEnvelope,
} from "../../test/helpers/fake-model-context";
import type { FieldDefinition } from "./fields";
import { clearRegistry, getRegistryActions } from "./registry";
import { buildErrorResult, buildSuccessResult } from "./results";
import {
  type AgentActionInput,
  type BusyLock,
  useAgentAction,
} from "./useAgentAction";

const optionFields: readonly FieldDefinition[] = [
  {
    name: "value",
    kind: "choice",
    label: "Braids length",
    description: "Option value to select.",
    required: true,
    choices: [
      { value: "shoulder", label: "Shoulder" },
      { value: "mid-back", label: "Mid-back" },
    ],
  },
];

function ServerWidget() {
  const state = useAgentAction({
    name: "pay",
    description: "Pays ₦25,000.00 (NGN). Moves real money.",
    risk: "money",
    fields: [],
    available: true,
    disabled: false,
    handler: () => ({ summary: "Paid." }),
  });
  return (
    <button type="button" data-registered={String(state.registered)}>
      Pay ₦25,000.00
    </button>
  );
}

describe("S2, S4 and S5 useAgentAction hook", () => {
  afterEach(() => {
    cleanup();
    clearRegistry();
    Reflect.deleteProperty(document, "modelContext");
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("S2.2 and S2.4 registers on mount with the right name, description, schema and annotations, and removes on unmount", async () => {
    const { modelContext } = installFakeModelContext();
    const changeEvents: number[] = [];
    modelContext.addEventListener("toolchange", () => {
      changeEvents.push(changeEvents.length + 1);
    });

    const { result, unmount } = renderHook(() =>
      useAgentAction({
        name: "choose_option",
        description: "Chooses an option for Braids length",
        risk: "change",
        fields: optionFields,
        available: true,
        disabled: false,
        handler: ({ value }) => ({
          summary: `Selected ${String(value)}.`,
          data: { value },
        }),
      }),
    );

    await waitFor(() => {
      expect(result.current.registered).toBe(true);
    });
    expect(result.current.supported).toBe(true);
    expect(result.current.status).toBe("registered");

    const tools = await modelContext.getTools();
    expect(tools).toHaveLength(1);
    expect(tools[0]).toMatchObject({
      name: "choose_option",
      description: "Chooses an option for Braids length.",
      inputSchema: {
        type: "object",
        properties: {
          value: {
            type: "string",
            description: "Option value to select.",
            enum: ["shoulder", "mid-back"],
          },
        },
        required: ["value"],
      },
      annotations: {
        readOnlyHint: false,
      },
    });
    expect(getRegistryActions()).toHaveLength(1);
    expect(getRegistryActions()[0]?.status).toBe("registered");

    unmount();

    const afterUnmount = await modelContext.getTools();
    expect(afterUnmount).toHaveLength(0);
    expect(getRegistryActions()).toHaveLength(0);
    expect(changeEvents.length).toBeGreaterThanOrEqual(2);
  });

  it("S2.2 and S2.7 runs handler once on valid input and returns { content, isError } to use-webmcp-tool", async () => {
    const { modelContext } = installFakeModelContext();
    const onResult = vi.fn();
    const handler = vi.fn(
      (values: Readonly<Record<string, string | boolean>>) =>
        buildSuccessResult(`Selected ${String(values.value)}.`, {
          value: values.value,
        }),
    );

    const { result } = renderHook(() =>
      useAgentAction({
        name: "choose_option",
        description: "Chooses a length.",
        risk: "change",
        fields: optionFields,
        available: true,
        disabled: false,
        handler,
        onResult,
      }),
    );

    await waitFor(() => {
      expect(result.current.registered).toBe(true);
    });

    const [tool] = await modelContext.getTools();
    expect(tool).toBeDefined();
    if (!tool) return;

    const rawJson = await modelContext.executeTool(tool, { value: "shoulder" });
    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledWith({ value: "shoulder" }, "agent");

    const expectedResult = {
      ok: true,
      summary: "Selected shoulder.",
      data: { value: "shoulder" },
    };
    const expectedEnvelope = {
      content: [{ type: "text", text: JSON.stringify(expectedResult) }],
      isError: false,
    };

    expect(modelContext.getRawReturns()[0]).toEqual(expectedEnvelope);
    expect(JSON.parse(rawJson)).toEqual(expectedEnvelope);
    expect(onResult).toHaveBeenCalledWith(expectedResult);
  });

  it("S5.2 and S5.3 rejects invalid input without running the handler and returns every problem", async () => {
    const { modelContext } = installFakeModelContext();
    const handler = vi.fn(() => ({ summary: "Submitted." }));

    const twoRequiredFields: readonly FieldDefinition[] = [
      {
        name: "name",
        kind: "name",
        label: "Your name",
        description: "Name.",
        required: true,
      },
      {
        name: "email",
        kind: "email",
        label: "Email address",
        description: "Email.",
        required: true,
      },
    ];

    const { result } = renderHook(() =>
      useAgentAction({
        name: "submit_form",
        description: "Submits the sign-up form.",
        risk: "change",
        fields: twoRequiredFields,
        available: true,
        disabled: false,
        handler,
      }),
    );

    await waitFor(() => {
      expect(result.current.registered).toBe(true);
    });

    const [tool] = await modelContext.getTools();
    expect(tool).toBeDefined();
    if (!tool) return;

    const rawJson = await modelContext.executeTool(tool, {
      name: "",
      email: "bad-email",
      unknownKey: "nope",
    });

    expect(handler).not.toHaveBeenCalled();

    const parsed = parseToolEnvelope(rawJson);
    expect(parsed.isError).toBe(true);
    expect(parsed.result).toMatchObject({
      ok: false,
      code: "invalid_input",
      problems: [
        { field: "unknownKey" },
        { field: "name" },
        { field: "email" },
      ],
    });
  });

  it("S2.6 returns busy when a second call arrives while the first is still running (including shared busyRef)", async () => {
    const { modelContext } = installFakeModelContext();
    const sharedLock: BusyLock = { current: false };
    let resolveFirst: (() => void) | undefined;

    const handler = vi.fn(
      () =>
        new Promise<{ summary: string; data: { reference: string } }>(
          (resolve) => {
            resolveFirst = () => {
              resolve({
                summary: "Paid ₦25,000.00.",
                data: { reference: "PAY-1" },
              });
            };
          },
        ),
    );

    const { result } = renderHook(() =>
      useAgentAction({
        name: "pay",
        description: "Pays ₦25,000.00 (NGN). Moves real money.",
        risk: "money",
        formattedAmount: "₦25,000.00",
        fields: [],
        available: true,
        disabled: false,
        handlerName: "onPay",
        busyRef: sharedLock,
        handler,
      }),
    );

    await waitFor(() => {
      expect(result.current.registered).toBe(true);
    });

    const [tool] = await modelContext.getTools();
    expect(tool).toBeDefined();
    if (!tool) return;

    const firstPromise = modelContext.executeTool(tool, {});
    const secondRaw = await modelContext.executeTool(tool, {});

    const secondParsed = parseToolEnvelope(secondRaw);
    expect(secondParsed.isError).toBe(true);
    expect(secondParsed.result).toMatchObject({
      ok: false,
      code: "busy",
    });
    expect(handler).toHaveBeenCalledTimes(1);

    resolveFirst?.();
    const firstRaw = await firstPromise;
    const firstParsed = parseToolEnvelope(firstRaw);
    expect(firstParsed.isError).toBe(false);
    expect(firstParsed.result).toMatchObject({
      ok: true,
      data: { reference: "PAY-1" },
    });
  });

  it("S5.5 and S5.6 hides thrown error messages behind handler_failed and passes HandlerFailure and ActionError on", async () => {
    const { modelContext } = installFakeModelContext();
    let mode:
      | "throw"
      | "failure"
      | "action_error"
      | "action_error_problems"
      | "action_error_slot_taken"
      | "summary_only" = "throw";

    const { result } = renderHook(() =>
      useAgentAction({
        name: "book_appointment",
        description: "Books an appointment.",
        risk: "change",
        fields: [],
        available: true,
        disabled: false,
        handler: () => {
          if (mode === "throw") {
            throw new Error("SECRET_DB_PASSWORD_LEAK_12345");
          }
          if (mode === "failure") {
            return {
              ok: false,
              code: "slot_taken",
              message: "14:00 was just taken by another customer.",
            };
          }
          if (mode === "action_error") {
            return buildErrorResult("already_done", {
              what: "Already booked as BK-9.",
            });
          }
          if (mode === "action_error_problems") {
            return buildErrorResult("invalid_input", {
              what: "Custom field problem.",
              problems: [
                {
                  field: "time",
                  what: "Closed at lunch.",
                  fix: "Pick 14:00.",
                },
              ],
            });
          }
          if (mode === "action_error_slot_taken") {
            return buildErrorResult("slot_taken", {
              what: "14:00 is no longer free.",
              why: "Another person booked it.",
              fix: "Next free times: 2026-12-05 at 15:30.",
              next: "Call book_appointment again.",
            });
          }
          return { summary: "Saved without extra data." };
        },
      }),
    );

    await waitFor(() => {
      expect(result.current.registered).toBe(true);
    });

    const [tool] = await modelContext.getTools();
    expect(tool).toBeDefined();
    if (!tool) return;

    const thrownRaw = await modelContext.executeTool(tool, {});
    expect(thrownRaw).not.toContain("SECRET_DB_PASSWORD_LEAK_12345");
    const thrownParsed = parseToolEnvelope(thrownRaw);
    expect(thrownParsed.isError).toBe(true);
    expect(thrownParsed.result).toMatchObject({
      ok: false,
      code: "handler_failed",
    });

    mode = "failure";
    const failureParsed = parseToolEnvelope(
      await modelContext.executeTool(tool, {}),
    );
    expect(failureParsed.isError).toBe(true);
    expect(failureParsed.result).toMatchObject({
      ok: false,
      code: "slot_taken",
      what: "14:00 was just taken by another customer.",
    });

    mode = "action_error";
    const actionErrParsed = parseToolEnvelope(
      await modelContext.executeTool(tool, {}),
    );
    expect(actionErrParsed.isError).toBe(true);
    expect(actionErrParsed.result).toMatchObject({
      ok: false,
      code: "already_done",
      what: "Already booked as BK-9.",
    });

    mode = "action_error_problems";
    const problemsErrParsed = parseToolEnvelope(
      await modelContext.executeTool(tool, {}),
    );
    expect(problemsErrParsed.isError).toBe(true);
    expect(problemsErrParsed.result).toMatchObject({
      ok: false,
      code: "invalid_input",
      problems: [{ field: "time" }],
    });

    mode = "action_error_slot_taken";
    const slotTakenParsed = parseToolEnvelope(
      await modelContext.executeTool(tool, {}),
    );
    expect(slotTakenParsed.isError).toBe(true);
    expect(slotTakenParsed.result).toMatchObject({
      ok: false,
      code: "slot_taken",
      what: "14:00 is no longer free.",
      why: "Another person booked it.",
      fix: "Next free times: 2026-12-05 at 15:30.",
      next: "Call book_appointment again.",
    });

    mode = "summary_only";
    const summaryOnlyParsed = parseToolEnvelope(
      await modelContext.executeTool(tool, {}),
    );
    expect(summaryOnlyParsed.isError).toBe(false);
    expect(summaryOnlyParsed.result).toMatchObject({
      ok: true,
      summary: "Saved without extra data.",
      data: {},
    });
  });

  it("S2.4 removes the tool when unavailable or disabled, and re-registers when available again", async () => {
    const { modelContext } = installFakeModelContext();

    const { result, rerender } = renderHook(
      (props: { available: boolean; disabled: boolean }) =>
        useAgentAction({
          name: "choose_option",
          description: "Chooses a size.",
          risk: "change",
          fields: optionFields,
          available: props.available,
          disabled: props.disabled,
          handler: () => ({ summary: "Chosen." }),
        }),
      { initialProps: { available: true, disabled: false } },
    );

    await waitFor(() => {
      expect(result.current.registered).toBe(true);
    });
    expect(await modelContext.getTools()).toHaveLength(1);

    rerender({ available: false, disabled: false });
    await waitFor(() => {
      expect(result.current.registered).toBe(false);
    });
    expect(result.current.status).toBe("unavailable");
    expect(await modelContext.getTools()).toHaveLength(0);
    expect(getRegistryActions()[0]?.status).toBe("unavailable");

    rerender({ available: true, disabled: true });
    await waitFor(() => {
      expect(result.current.status).toBe("disabled");
    });
    expect(await modelContext.getTools()).toHaveLength(0);

    rerender({ available: true, disabled: false });
    await waitFor(() => {
      expect(result.current.registered).toBe(true);
    });
    expect(result.current.status).toBe("registered");
    expect(await modelContext.getTools()).toHaveLength(1);
  });

  it("S2.3 works cleanly with no document.modelContext, registers nothing, and records not supported in registry", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const { result } = renderHook(() =>
      useAgentAction({
        name: "search",
        description: "Searches hairstyles.",
        risk: "read",
        untrustedContent: true,
        fields: [],
        available: true,
        disabled: false,
        handler: () => ({ summary: "Found 0 results." }),
      }),
    );

    expect(result.current.supported).toBe(false);
    expect(result.current.registered).toBe(false);
    expect(result.current.status).toBe("not supported");
    expect(getRegistryActions()[0]?.status).toBe("not supported");

    const directResult = await act(async () => result.current.runAsAgent({}));
    expect(directResult).toEqual({
      ok: true,
      summary: "Found 0 results.",
      data: {},
    });

    expect(warnSpy).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("S2.5 renders on the server with renderToString without throwing or touching document.modelContext", () => {
    const getter = vi.fn(() => {
      throw new Error("document.modelContext must not be read during SSR");
    });
    Object.defineProperty(document, "modelContext", {
      get: getter,
      configurable: true,
    });

    const html = renderToString(<ServerWidget />);
    expect(html).toContain("Pay ₦25,000.00");
    expect(html).toContain('data-registered="false"');
    expect(getter).not.toHaveBeenCalled();
  });

  it("S2.9, D23, D26 and S6.6 handle invalid names, invalid setup, duplicate names, permissions errors, preValidate, and production silence", async () => {
    const { modelContext, uninstall } = installFakeModelContext();
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    const invalidNameHook = renderHook(
      (props: { setupNote?: string }) =>
        useAgentAction({
          name: "bad name!",
          description: "Invalid name action.",
          risk: "irreversible",
          fields: [],
          available: true,
          disabled: false,
          ...(props.setupNote !== undefined
            ? { invalidSetupReason: props.setupNote }
            : {}),
          handler: () => ({ summary: "Done." }),
        }),
      { initialProps: {} },
    );
    expect(invalidNameHook.result.current.status).toBe("invalid name");
    invalidNameHook.rerender({ setupNote: "Extra setup change" });
    expect(errorSpy).toHaveBeenCalledTimes(1);

    const invalidSetupHook = renderHook(
      (props: { count: number }) =>
        useAgentAction({
          name: "cancel_booking",
          description: `Cancels booking ${String(props.count)}.`,
          risk: "irreversible",
          fields: [],
          available: true,
          disabled: false,
          invalidSetupReason: "Consequence exceeds 300 characters.",
          handler: () => ({ summary: "Done." }),
        }),
      { initialProps: { count: 1 } },
    );
    expect(invalidSetupHook.result.current.status).toBe("invalid setup");
    invalidSetupHook.rerender({ count: 2 });
    expect(errorSpy).toHaveBeenCalledTimes(2);

    const firstValid = renderHook(() =>
      useAgentAction({
        name: "duplicate_tool",
        description: "First instance.",
        risk: "read",
        fields: [
          {
            name: "terms",
            kind: "checkbox",
            label: "Terms",
            description: "Terms.",
            required: false,
            consent: true,
          },
        ],
        consentState: { terms: true },
        preValidate: (raw) => {
          if (
            typeof raw === "object" &&
            raw !== null &&
            "block" in raw &&
            raw.block === true
          ) {
            return buildErrorResult("needs_confirmation");
          }
          return null;
        },
        available: true,
        disabled: false,
        handler: (vals) => ({
          summary: "Ran first.",
          data: { terms: vals.terms },
        }),
      }),
    );

    await waitFor(() => {
      expect(firstValid.result.current.registered).toBe(true);
    });

    const preValErr = await act(async () =>
      firstValid.result.current.runAsAgent({ block: true }),
    );
    expect(preValErr).toMatchObject({
      ok: false,
      code: "needs_confirmation",
    });

    const consentPass = await act(async () =>
      firstValid.result.current.runAsAgent({}),
    );
    expect(consentPass).toMatchObject({
      ok: true,
      data: { terms: true },
    });

    const secondDuplicate = renderHook(
      (props: { count: number }) =>
        useAgentAction({
          name: "duplicate_tool",
          description: `Second colliding instance ${String(props.count)}.`,
          risk: "read",
          fields: [],
          available: true,
          disabled: false,
          handler: () => ({ summary: "Ran second." }),
        }),
      { initialProps: { count: 1 } },
    );

    await waitFor(() => {
      expect(secondDuplicate.result.current.status).toBe("name already used");
    });
    secondDuplicate.rerender({ count: 2 });
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(await modelContext.getTools()).toHaveLength(1);

    vi.stubEnv("NODE_ENV", "production");
    errorSpy.mockClear();
    warnSpy.mockClear();

    renderHook(() =>
      useAgentAction({
        name: "also bad!",
        description: "Silent in production.",
        risk: "read",
        fields: [],
        available: true,
        disabled: false,
        handler: () => ({ summary: "Noop." }),
      }),
    );
    expect(errorSpy).not.toHaveBeenCalled();

    vi.stubGlobal("process", undefined);
    renderHook(() =>
      useAgentAction({
        name: "still bad!",
        description: "Silent without process global.",
        risk: "read",
        fields: [],
        available: true,
        disabled: false,
        handler: () => ({ summary: "Noop." }),
      }),
    );
    expect(errorSpy).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();

    uninstall();
    installFakeModelContext({ blockPermissionsPolicy: true });
    const blockedHook = renderHook(() =>
      useAgentAction({
        name: "blocked_tool",
        description: "Blocked by permissions policy.",
        risk: "read",
        fields: [],
        available: true,
        disabled: false,
        handler: () => ({ summary: "Noop." }),
      }),
    );
    await waitFor(() => {
      expect(blockedHook.result.current.supported).toBe(true);
    });
    expect(blockedHook.result.current.registered).toBe(false);
    expect(blockedHook.result.current.status).toBe("not supported");

    const baseInput: AgentActionInput = {
      name: "valid_prod",
      description: "Valid prod tool.",
      risk: "read",
      fields: [],
      available: true,
      disabled: false,
      handler: () => ({ summary: "Ok." }),
    };
    expect(baseInput.name).toBe("valid_prod");
  });

  it("S2.2 and S5.2 uses an overridden schema and prepared values for nested input", async () => {
    const { modelContext } = installFakeModelContext();
    const handler = vi.fn(
      (values: Readonly<Record<string, string | boolean>>) => ({
        summary: `Searched ${String(values.query)}`,
      }),
    );

    const { result } = renderHook(() =>
      useAgentAction({
        name: "search",
        description: "Searches the list.",
        risk: "read",
        fields: [],
        inputSchemaOverride: {
          type: "object",
          properties: {
            query: {
              type: "string",
              description: "Search words.",
            },
          },
          required: ["query"],
        },
        prepareInput: (rawInput) => {
          if (
            typeof rawInput !== "object" ||
            rawInput === null ||
            !("query" in rawInput) ||
            typeof rawInput.query !== "string"
          ) {
            return {
              ok: false,
              error: buildErrorResult("invalid_input"),
            };
          }

          return {
            ok: true,
            values: { query: rawInput.query.trim() },
          };
        },
        available: true,
        disabled: false,
        handler,
      }),
    );

    await waitFor(() => {
      expect(result.current.registered).toBe(true);
    });

    const tool = (await modelContext.getTools())[0];
    expect(tool).toBeDefined();
    if (tool === undefined) {
      return;
    }

    expect(tool.inputSchema).toMatchObject({
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Search words.",
        },
      },
      required: ["query"],
    });

    const parsed = parseToolEnvelope(
      await modelContext.executeTool(tool, { query: "  braids  " }),
    );
    expect(parsed.result).toMatchObject({
      ok: true,
      summary: "Searched braids",
    });
    expect(handler).toHaveBeenCalledWith({ query: "braids" }, "agent");
  });
});
