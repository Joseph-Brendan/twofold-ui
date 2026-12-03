import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  installFakeModelContext,
  type ParsedToolEnvelope,
  parseToolEnvelope,
  type RegisteredToolSnapshot,
} from "../../test/helpers/fake-model-context";
import type { HandlerFailure } from "../core/errors";
import { clearRegistry, getRegistryActions } from "../core/registry";
import { ConfirmAction, type ConfirmHandlerResult } from "./ConfirmAction";

const CONSEQUENCE =
  "This cancels Ada Obi's appointment on 5 December 2026 at 14:00.";
const DESCRIPTION = `${CONSEQUENCE} This action cannot be undone.`;

interface Deferred<T> {
  readonly promise: Promise<T>;
  readonly resolve: (value: T) => void;
}

function createDeferred<T>(): Deferred<T> {
  let resolveFn: (value: T) => void = () => undefined;
  const promise = new Promise<T>((resolve) => {
    resolveFn = resolve;
  });
  return { promise, resolve: resolveFn };
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function getResultData(parsed: ParsedToolEnvelope): Record<string, unknown> {
  if (!isPlainRecord(parsed.result) || !isPlainRecord(parsed.result.data)) {
    throw new Error("Expected a data object.");
  }
  return parsed.result.data;
}

function getProblems(parsed: ParsedToolEnvelope): readonly unknown[] {
  if (!isPlainRecord(parsed.result) || !Array.isArray(parsed.result.problems)) {
    throw new Error("Expected problems.");
  }
  return parsed.result.problems;
}

async function getTool(
  modelContext: ReturnType<typeof installFakeModelContext>["modelContext"],
): Promise<RegisteredToolSnapshot> {
  await waitFor(async () => {
    expect(await modelContext.getTools()).toHaveLength(1);
  });

  const tools = await modelContext.getTools();
  const tool = tools[0];

  if (tool === undefined) {
    throw new Error("The cancel_booking tool is not registered.");
  }

  return tool;
}

afterEach(() => {
  cleanup();
  clearRegistry();
  Reflect.deleteProperty(document, "modelContext");
  vi.restoreAllMocks();
});

describe("S6.6 ConfirmAction agent action", () => {
  it("S6.6 registers the irreversible action with consequential and the exact description and schema", async () => {
    const { modelContext } = installFakeModelContext();

    render(
      <ConfirmAction
        actionName="cancel_booking"
        buttonLabel="Cancel my booking"
        consequence={CONSEQUENCE}
        onConfirm={() => ({})}
      />,
    );

    const tool = await getTool(modelContext);

    expect(tool).toMatchObject({
      name: "cancel_booking",
      description: DESCRIPTION,
      annotations: {
        readOnlyHint: false,
        consequentialHint: true,
      },
      inputSchema: {
        type: "object",
        properties: {
          confirm: {
            type: "boolean",
            description: "Must be true to run this permanent action.",
          },
          reason: {
            type: "string",
            description:
              "Short plain-English reason for running this permanent action (up to 200 characters).",
          },
        },
        required: ["confirm", "reason"],
      },
    });

    const actions = getRegistryActions();
    expect(actions[0]?.risk).toBe("irreversible");
    expect(actions[0]?.annotations).toMatchObject({
      readOnlyHint: false,
      consequentialHint: true,
    });
  });

  it("S5.3 returns needs_confirmation for every missing confirmation input and does nothing", async () => {
    const { modelContext } = installFakeModelContext();
    const onConfirm = vi.fn(() => ({}));

    render(
      <ConfirmAction
        actionName="cancel_booking"
        buttonLabel="Cancel my booking"
        consequence={CONSEQUENCE}
        onConfirm={onConfirm}
      />,
    );

    const tool = await getTool(modelContext);
    const inputs: readonly Record<string, unknown>[] = [
      {},
      { confirm: false, reason: "Ada asked." },
      { confirm: true },
      { confirm: true, reason: "   " },
    ];

    for (const input of inputs) {
      const parsed = parseToolEnvelope(
        await modelContext.executeTool(tool, input),
      );
      expect(parsed.isError).toBe(true);
      expect(parsed.result).toMatchObject({
        ok: false,
        code: "needs_confirmation",
        what: "Confirmation and a short reason are required before running Cancel my booking.",
        why: DESCRIPTION,
        fix: "Pass confirm: true and a non-empty reason explaining why this should run.",
        next: "Confirm with the person, then call cancel_booking with confirm: true and a short reason.",
      });
    }

    expect(onConfirm).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();

    await waitFor(() => {
      expect(getRegistryActions()).toHaveLength(1);
    });
    const entry = getRegistryActions()[0];
    if (entry === undefined) {
      return;
    }
    const direct = await entry.run("not an object");
    expect(direct).toMatchObject({
      ok: false,
      code: "needs_confirmation",
    });
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("S5.2 rejects unknown fields with invalid_input and does nothing", async () => {
    const { modelContext } = installFakeModelContext();
    const onConfirm = vi.fn(() => ({}));

    render(
      <ConfirmAction
        actionName="cancel_booking"
        buttonLabel="Cancel my booking"
        consequence={CONSEQUENCE}
        onConfirm={onConfirm}
      />,
    );

    const tool = await getTool(modelContext);
    const parsed = parseToolEnvelope(
      await modelContext.executeTool(tool, {
        confirm: true,
        reason: "Ada asked.",
        extra: "not allowed",
      }),
    );

    expect(parsed.isError).toBe(true);
    expect(parsed.result).toMatchObject({
      ok: false,
      code: "invalid_input",
      what: "ConfirmAction takes only confirm and reason.",
      problems: [
        {
          field: "extra",
          what: "Unknown field.",
          fix: "Remove it.",
        },
      ],
    });
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("S6.6 trims the reason, runs onConfirm once and returns the confirmed data", async () => {
    const { modelContext } = installFakeModelContext();
    const onConfirm = vi.fn((): ConfirmHandlerResult => undefined);
    const onResult = vi.fn();

    render(
      <ConfirmAction
        actionName="cancel_booking"
        buttonLabel="Cancel my booking"
        consequence={CONSEQUENCE}
        onConfirm={onConfirm}
        onResult={onResult}
      />,
    );

    const tool = await getTool(modelContext);
    const parsed = parseToolEnvelope(
      await modelContext.executeTool(tool, {
        confirm: true,
        reason: "  Ada asked to cancel.  ",
      }),
    );

    expect(parsed.isError).toBe(false);
    expect(parsed.result).toMatchObject({
      ok: true,
      summary: "Cancel my booking completed.",
      data: {
        confirmed: true,
        reason: "Ada asked to cancel.",
      },
    });
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onConfirm).toHaveBeenCalledWith({
      reason: "Ada asked to cancel.",
    });
    expect(onResult).toHaveBeenCalledWith(parsed.result);
    expect(getResultData(parsed)).toMatchObject({
      confirmed: true,
      reason: "Ada asked to cancel.",
    });

    const trigger = await screen.findByRole("button", {
      name: "Cancel my booking complete",
    });
    expect(trigger.hasAttribute("disabled")).toBe(true);
  });

  it("S6.6 returns the developer confirmation message", async () => {
    const { modelContext } = installFakeModelContext();

    render(
      <ConfirmAction
        actionName="cancel_booking"
        buttonLabel="Cancel my booking"
        consequence={CONSEQUENCE}
        onConfirm={() => ({ message: "Your booking was cancelled." })}
      />,
    );

    const tool = await getTool(modelContext);
    const parsed = parseToolEnvelope(
      await modelContext.executeTool(tool, {
        confirm: true,
        reason: "Ada asked.",
      }),
    );

    expect(parsed.isError).toBe(false);
    expect(parsed.result).toMatchObject({
      ok: true,
      summary: "Your booking was cancelled.",
      data: { confirmed: true, reason: "Ada asked." },
    });
  });

  it("S5.3 rejects a reason longer than 200 characters without running", async () => {
    const { modelContext } = installFakeModelContext();
    const onConfirm = vi.fn(() => ({}));
    const onResult = vi.fn();

    render(
      <ConfirmAction
        actionName="cancel_booking"
        buttonLabel="Cancel my booking"
        consequence={CONSEQUENCE}
        onConfirm={onConfirm}
        onResult={onResult}
      />,
    );

    const tool = await getTool(modelContext);
    const parsed = parseToolEnvelope(
      await modelContext.executeTool(tool, {
        confirm: true,
        reason: "r".repeat(201),
      }),
    );

    expect(parsed.isError).toBe(true);
    expect(parsed.result).toMatchObject({
      ok: false,
      code: "invalid_input",
      what: "The confirmation reason is too long.",
      why: "ConfirmAction requires a short reason of 200 characters or fewer.",
      fix: "Shorten reason to 200 characters or fewer.",
      next: "Call cancel_booking again with confirm: true and a shorter reason.",
    });
    expect(getProblems(parsed)).toEqual([
      {
        field: "reason",
        what: "Reason exceeds 200 characters.",
        fix: "Shorten reason to 200 characters or fewer.",
      },
    ]);
    expect(onConfirm).not.toHaveBeenCalled();
    expect(onResult).toHaveBeenCalledWith(parsed.result);
    await screen.findByText(
      "Reason exceeds 200 characters. Shorten reason to 200 characters or fewer.",
    );
  });

  it("S6.6 returns already_done after success while the action stays registered", async () => {
    const { modelContext } = installFakeModelContext();
    const onConfirm = vi.fn(() => ({}));

    render(
      <ConfirmAction
        actionName="cancel_booking"
        buttonLabel="Cancel my booking"
        consequence={CONSEQUENCE}
        onConfirm={onConfirm}
      />,
    );

    const tool = await getTool(modelContext);
    const first = parseToolEnvelope(
      await modelContext.executeTool(tool, {
        confirm: true,
        reason: "Ada asked.",
      }),
    );
    expect(first.isError).toBe(false);

    const repeated = parseToolEnvelope(
      await modelContext.executeTool(tool, {}),
    );

    expect(repeated.isError).toBe(true);
    expect(repeated.result).toMatchObject({
      ok: false,
      code: "already_done",
      what: "Cancel my booking has already been completed.",
      why: "This permanent action already ran and cannot be run a second time.",
      fix: "Do not call cancel_booking again.",
      next: "Tell the person that Cancel my booking is already complete.",
    });
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(await modelContext.getTools()).toHaveLength(1);
  });

  it("S2.6 returns busy to a second agent while the first confirm is running", async () => {
    const { modelContext } = installFakeModelContext();
    const confirmation = createDeferred<ConfirmHandlerResult>();
    const onConfirm = vi.fn(() => confirmation.promise);

    render(
      <ConfirmAction
        actionName="cancel_booking"
        buttonLabel="Cancel my booking"
        consequence={CONSEQUENCE}
        onConfirm={onConfirm}
      />,
    );

    const tool = await getTool(modelContext);
    const firstCall = modelContext.executeTool(tool, {
      confirm: true,
      reason: "Ada asked.",
    });
    const second = parseToolEnvelope(
      await modelContext.executeTool(tool, {
        confirm: true,
        reason: "Ada asked again.",
      }),
    );

    expect(second.isError).toBe(true);
    expect(second.result).toMatchObject({
      ok: false,
      code: "busy",
      what: "Cancel my booking is already running.",
      why: "Only one request can run at a time.",
      fix: "Do not call cancel_booking again while it is running.",
      next: "Wait for the current request to finish.",
    });
    expect(onConfirm).toHaveBeenCalledTimes(1);

    await act(async () => {
      confirmation.resolve(undefined);
      await firstCall;
    });
  });

  it("S2.6 returns busy to an agent while a person confirm is running", async () => {
    const user = userEvent.setup();
    const { modelContext } = installFakeModelContext();
    const confirmation = createDeferred<ConfirmHandlerResult>();
    const onConfirm = vi.fn(() => confirmation.promise);

    render(
      <ConfirmAction
        actionName="cancel_booking"
        buttonLabel="Cancel my booking"
        consequence={CONSEQUENCE}
        onConfirm={onConfirm}
      />,
    );

    const tool = await getTool(modelContext);
    await user.click(screen.getByRole("button", { name: "Cancel my booking" }));
    await screen.findByRole("dialog");
    await user.click(
      screen.getByRole("button", { name: "Yes, cancel my booking" }),
    );

    await waitFor(() => {
      expect(onConfirm).toHaveBeenCalledTimes(1);
    });

    const blocked = parseToolEnvelope(
      await modelContext.executeTool(tool, {
        confirm: true,
        reason: "Ada asked.",
      }),
    );

    expect(blocked.isError).toBe(true);
    expect(blocked.result).toMatchObject({
      ok: false,
      code: "busy",
      what: "Cancel my booking is already running.",
    });
    expect(onConfirm).toHaveBeenCalledTimes(1);

    await act(async () => {
      confirmation.resolve(undefined);
    });
  });

  it("S2.6 attaches a person confirm to the agent request and never runs onConfirm twice", async () => {
    const user = userEvent.setup();
    const { modelContext } = installFakeModelContext();
    const confirmation = createDeferred<ConfirmHandlerResult>();
    const onConfirm = vi.fn(() => confirmation.promise);
    const onResult = vi.fn();

    render(
      <ConfirmAction
        actionName="cancel_booking"
        buttonLabel="Cancel my booking"
        consequence={CONSEQUENCE}
        onConfirm={onConfirm}
        onResult={onResult}
      />,
    );

    const tool = await getTool(modelContext);
    await user.click(screen.getByRole("button", { name: "Cancel my booking" }));
    await screen.findByRole("dialog");

    const agentCall = modelContext.executeTool(tool, {
      confirm: true,
      reason: "Ada asked.",
    });

    await waitFor(() => {
      expect(onConfirm).toHaveBeenCalledTimes(1);
    });

    await user.click(
      screen.getByRole("button", { name: "Yes, cancel my booking" }),
    );

    await act(async () => {
      confirmation.resolve(undefined);
      await agentCall;
    });

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });

    const status = screen.getByRole("status");
    await waitFor(() => {
      expect(status.textContent).toContain("Cancel my booking completed.");
    });
    expect(document.activeElement).toBe(status);
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onConfirm).toHaveBeenCalledWith({ reason: "Ada asked." });
    expect(onResult).toHaveBeenCalledTimes(1);
  });

  it("S6.6 closes an open dialog when an agent completes the action", async () => {
    const user = userEvent.setup();
    const { modelContext } = installFakeModelContext();
    const confirmation = createDeferred<ConfirmHandlerResult>();
    const onConfirm = vi.fn(() => confirmation.promise);

    render(
      <ConfirmAction
        actionName="cancel_booking"
        buttonLabel="Cancel my booking"
        consequence={CONSEQUENCE}
        onConfirm={onConfirm}
      />,
    );

    const tool = await getTool(modelContext);
    await user.click(screen.getByRole("button", { name: "Cancel my booking" }));
    await screen.findByRole("dialog");

    const agentCall = modelContext.executeTool(tool, {
      confirm: true,
      reason: "Ada asked.",
    });

    await act(async () => {
      confirmation.resolve(undefined);
      await agentCall;
    });

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    const status = screen.getByRole("status");
    expect(status.textContent).toContain("Cancel my booking completed.");
    expect(document.activeElement).toBe(status);
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(
      screen
        .getByRole("button", { name: "Cancel my booking complete" })
        .hasAttribute("disabled"),
    ).toBe(true);
  });

  it("S5.5 and S5.6 maps handler failures and hides thrown messages", async () => {
    const { modelContext } = installFakeModelContext();
    let mode: "throw" | "message" = "throw";
    const onConfirm = vi.fn((): ConfirmHandlerResult => {
      if (mode === "throw") {
        throw new Error("SECRET_CANCEL_DETAILS");
      }
      const failure: HandlerFailure = {
        ok: false,
        code: "handler_failed",
        message: "The booking could not be cancelled.",
      };
      return failure;
    });

    render(
      <ConfirmAction
        actionName="cancel_booking"
        buttonLabel="Cancel my booking"
        consequence={CONSEQUENCE}
        onConfirm={onConfirm}
      />,
    );

    const tool = await getTool(modelContext);
    const thrown = parseToolEnvelope(
      await modelContext.executeTool(tool, {
        confirm: true,
        reason: "Ada asked.",
      }),
    );

    expect(thrown.result).toMatchObject({
      ok: false,
      code: "handler_failed",
      what: "Could not complete Cancel my booking right now.",
      why: "The permanent action did not complete.",
      fix: "Check whether the item still exists before trying again.",
      next: "Tell the person that Cancel my booking failed.",
    });
    expect(thrown.text).not.toContain("SECRET_CANCEL_DETAILS");

    mode = "message";
    const returned = parseToolEnvelope(
      await modelContext.executeTool(tool, {
        confirm: true,
        reason: "Ada asked.",
      }),
    );
    expect(returned.result).toMatchObject({
      ok: false,
      code: "handler_failed",
      what: "The booking could not be cancelled.",
    });
  });

  it("S2.4 removes the action when disabled", async () => {
    const { modelContext } = installFakeModelContext();

    render(
      <ConfirmAction
        actionName="cancel_booking"
        buttonLabel="Cancel my booking"
        consequence={CONSEQUENCE}
        onConfirm={() => ({})}
        disabled
      />,
    );

    await waitFor(() => {
      const actions = getRegistryActions();
      expect(actions).toHaveLength(1);
      expect(actions[0]?.status).toBe("disabled");
    });

    expect(await modelContext.getTools()).toHaveLength(0);
    expect(
      screen
        .getByRole("button", { name: "Cancel my booking" })
        .hasAttribute("disabled"),
    ).toBe(true);
  });

  it("S6.6 removes the action and shows the reason when unavailable", async () => {
    const { modelContext } = installFakeModelContext();

    render(
      <ConfirmAction
        actionName="cancel_booking"
        buttonLabel="Cancel my booking"
        consequence={CONSEQUENCE}
        onConfirm={() => ({})}
        available={false}
        unavailableReason="There is no booking to cancel."
      />,
    );

    await waitFor(() => {
      const actions = getRegistryActions();
      expect(actions).toHaveLength(1);
      expect(actions[0]?.status).toBe("unavailable");
    });

    expect(await modelContext.getTools()).toHaveLength(0);
    expect(screen.getByText("There is no booking to cancel.")).toBeDefined();
  });

  it("S6.6 refuses a consequence longer than 300 characters as invalid setup", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { modelContext } = installFakeModelContext();

    render(
      <ConfirmAction
        actionName="cancel_booking"
        buttonLabel="Cancel my booking"
        consequence={"c".repeat(301)}
        onConfirm={() => ({})}
      />,
    );

    await waitFor(() => {
      const actions = getRegistryActions();
      expect(actions).toHaveLength(1);
      expect(actions[0]?.status).toBe("invalid setup");
    });

    expect(await modelContext.getTools()).toHaveLength(0);
    expect(
      screen
        .getByRole("button", { name: "Cancel my booking" })
        .hasAttribute("disabled"),
    ).toBe(false);
  });
});
