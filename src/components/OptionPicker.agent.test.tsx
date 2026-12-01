import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  installFakeModelContext,
  parseToolEnvelope,
  type RegisteredToolSnapshot,
} from "../../test/helpers/fake-model-context";
import type { HandlerFailure } from "../core/errors";
import { clearRegistry, getRegistryActions } from "../core/registry";
import { type OptionItem, OptionPicker } from "./OptionPicker";

const options: readonly OptionItem[] = [
  {
    value: "shoulder",
    label: "Shoulder length",
    description: "Sits above the shoulder.",
  },
  {
    value: "mid-back",
    label: "Mid-back",
    description: "Falls to the middle of your back.",
  },
  {
    value: "waist",
    label: "Waist length",
    description: "Falls at the waist.",
    available: false,
    unavailableReason: "Out of stock",
  },
];

const longOptions: readonly OptionItem[] = [
  ...options,
  {
    value: "extra-long",
    label: "Extra long",
    description: "Falls past the waist.",
  },
];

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

function getRadio(name: string): HTMLInputElement {
  const element = screen.getByRole("radio", { name });

  if (!(element instanceof HTMLInputElement)) {
    throw new Error("Expected a radio input.");
  }

  return element;
}

async function getOptionTool(
  modelContext: ReturnType<typeof installFakeModelContext>["modelContext"],
): Promise<RegisteredToolSnapshot> {
  await waitFor(async () => {
    expect(await modelContext.getTools()).toHaveLength(1);
  });

  const tools = await modelContext.getTools();
  const tool = tools[0];

  if (tool === undefined) {
    throw new Error("The choose_option tool is not registered.");
  }

  return tool;
}

afterEach(() => {
  cleanup();
  clearRegistry();
  Reflect.deleteProperty(document, "modelContext");
  vi.restoreAllMocks();
});

describe("S6.3 OptionPicker agent action", () => {
  it("S6.3 registers choose_option with only available values and no unavailable choices in the description", async () => {
    const { modelContext } = installFakeModelContext();

    render(
      <OptionPicker
        label="Braids length"
        options={options}
        onChange={() => undefined}
      />,
    );

    const tool = await getOptionTool(modelContext);

    expect(tool).toMatchObject({
      name: "choose_option",
      description:
        "Chooses an option for Braids length. Updates the selected choice on the page.",
      annotations: {
        readOnlyHint: false,
      },
      inputSchema: {
        type: "object",
        properties: {
          value: {
            type: "string",
            description: "Option value to select for Braids length.",
            enum: ["shoulder", "mid-back"],
          },
        },
        required: ["value"],
      },
    });
    expect(JSON.stringify(tool.inputSchema)).not.toContain("waist");
    expect(tool.description).not.toContain("waist");
  });

  it("S6.3 calls onChange once for a valid choice and returns the selected option", async () => {
    const { modelContext } = installFakeModelContext();
    const onChange = vi.fn();
    const onResult = vi.fn();

    render(
      <OptionPicker
        label="Braids length"
        options={options}
        onChange={onChange}
        onResult={onResult}
      />,
    );

    const tool = await getOptionTool(modelContext);
    const parsed = parseToolEnvelope(
      await modelContext.executeTool(tool, { value: "mid-back" }),
    );

    expect(parsed.isError).toBe(false);
    expect(parsed.result).toMatchObject({
      ok: true,
      summary: "Selected Mid-back for Braids length.",
      data: {
        value: "mid-back",
        label: "Mid-back",
      },
    });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith("mid-back");
    expect(onResult).toHaveBeenCalledTimes(1);

    await waitFor(() => {
      expect(getRadio("Mid-back").checked).toBe(true);
    });
    expect(screen.getByRole("status").textContent).toContain(
      "Selected Mid-back for Braids length.",
    );
  });

  it("S6.3 returns the unavailable error when an agent sends an unavailable option", async () => {
    const { modelContext } = installFakeModelContext();
    const onChange = vi.fn();

    render(
      <OptionPicker
        label="Braids length"
        options={options}
        onChange={onChange}
      />,
    );

    const tool = await getOptionTool(modelContext);
    const parsed = parseToolEnvelope(
      await modelContext.executeTool(tool, { value: "waist" }),
    );

    expect(parsed.isError).toBe(true);
    expect(parsed.result).toMatchObject({
      ok: false,
      code: "unavailable",
      what: "Waist length is not available right now.",
      why: "Out of stock",
      fix: "Available choices are: shoulder (Shoulder length), mid-back (Mid-back).",
      next: "Call choose_option with one of the available choices.",
    });
    expect(onChange).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(screen.getByRole("status").textContent).toContain(
        "Waist length is not available right now.",
      );
    });
  });

  it("S6.3 returns not_found for an unknown value and invalid_input for a missing value", async () => {
    const { modelContext } = installFakeModelContext();
    const onChange = vi.fn();

    render(
      <OptionPicker
        label="Braids length"
        options={options}
        onChange={onChange}
      />,
    );

    const tool = await getOptionTool(modelContext);

    const missing = parseToolEnvelope(await modelContext.executeTool(tool, {}));
    expect(missing.isError).toBe(true);
    expect(missing.result).toMatchObject({
      ok: false,
      code: "invalid_input",
      what: "Provide an option value to choose.",
      problems: [{ field: "value" }],
    });

    const unknown = parseToolEnvelope(
      await modelContext.executeTool(tool, { value: "unknown" }),
    );
    expect(unknown.isError).toBe(true);
    expect(unknown.result).toMatchObject({
      ok: false,
      code: "not_found",
      what: "That option does not exist for Braids length.",
      fix: "Available choices are: shoulder (Shoulder length), mid-back (Mid-back).",
    });
    expect(onChange).not.toHaveBeenCalled();
  });

  it("S2.6 returns busy to a second agent call while onChange is still running", async () => {
    const { modelContext } = installFakeModelContext();
    const change = createDeferred<void>();
    const onChange = vi.fn(() => change.promise);

    render(
      <OptionPicker
        label="Braids length"
        options={options}
        onChange={onChange}
      />,
    );

    const tool = await getOptionTool(modelContext);
    const firstChange = modelContext.executeTool(tool, { value: "mid-back" });
    const second = parseToolEnvelope(
      await modelContext.executeTool(tool, { value: "shoulder" }),
    );

    expect(second.isError).toBe(true);
    expect(second.result).toMatchObject({
      ok: false,
      code: "busy",
      what: "Braids length is already updating.",
      why: "Another selection change is still finishing.",
      next: "Call choose_option again once the current change finishes.",
    });
    expect(onChange).toHaveBeenCalledTimes(1);

    change.resolve();
    const first = parseToolEnvelope(await firstChange);

    expect(first.isError).toBe(false);
    expect(first.result).toMatchObject({
      ok: true,
      data: { value: "mid-back", label: "Mid-back" },
    });
  });

  it("S1.1 updates the human options and the agent allowed values when options change", async () => {
    const { modelContext } = installFakeModelContext();

    const { rerender } = render(
      <OptionPicker
        label="Braids length"
        options={options.slice(0, 1)}
        onChange={() => undefined}
      />,
    );

    await waitFor(async () => {
      const tool = await getOptionTool(modelContext);
      expect(tool.inputSchema).toMatchObject({
        properties: {
          value: {
            enum: ["shoulder"],
          },
        },
      });
    });

    rerender(
      <OptionPicker
        label="Braids length"
        options={options}
        onChange={() => undefined}
      />,
    );

    expect(getRadio("Mid-back")).toBeDefined();

    await waitFor(async () => {
      const tool = await getOptionTool(modelContext);
      expect(tool.inputSchema).toMatchObject({
        properties: {
          value: {
            enum: ["shoulder", "mid-back"],
          },
        },
      });
    });

    const tool = await getOptionTool(modelContext);
    const parsed = parseToolEnvelope(
      await modelContext.executeTool(tool, { value: "mid-back" }),
    );
    expect(parsed.result).toMatchObject({
      ok: true,
      data: { value: "mid-back", label: "Mid-back" },
    });
  });

  it("S5.6 hides a thrown onChange message and shows a safe handler failure", async () => {
    const { modelContext } = installFakeModelContext();
    let mode: "throw" | "message" = "throw";
    const onChange = vi.fn((): HandlerFailure => {
      if (mode === "throw") {
        throw new Error("SECRET_SAVE_DETAILS");
      }
      return {
        ok: false,
        code: "handler_failed",
        message: "The length could not be saved.",
      };
    });

    render(
      <OptionPicker
        label="Braids length"
        options={options}
        onChange={onChange}
      />,
    );

    const tool = await getOptionTool(modelContext);

    const thrown = parseToolEnvelope(
      await modelContext.executeTool(tool, { value: "mid-back" }),
    );
    expect(thrown.isError).toBe(true);
    expect(thrown.result).toMatchObject({
      ok: false,
      code: "handler_failed",
      what: "Could not update Braids length right now.",
    });
    expect(thrown.text).not.toContain("SECRET_SAVE_DETAILS");

    mode = "message";
    const safeMessage = parseToolEnvelope(
      await modelContext.executeTool(tool, { value: "mid-back" }),
    );
    expect(safeMessage.result).toMatchObject({
      ok: false,
      code: "handler_failed",
      what: "The length could not be saved.",
    });
  });

  it("S2.4 removes the action and disables every radio when disabled", async () => {
    const { modelContext } = installFakeModelContext();

    render(
      <OptionPicker
        label="Braids length"
        options={options}
        onChange={() => undefined}
        disabled
      />,
    );

    await waitFor(() => {
      const actions = getRegistryActions();
      expect(actions).toHaveLength(1);
      expect(actions[0]?.status).toBe("disabled");
    });

    expect(await modelContext.getTools()).toHaveLength(0);
    for (const radio of screen.getAllByRole("radio")) {
      expect(radio.hasAttribute("disabled")).toBe(true);
    }
  });

  it("S6.3 removes the action when no option is available", async () => {
    const { modelContext } = installFakeModelContext();

    render(
      <OptionPicker
        label="Braids length"
        options={[
          {
            value: "waist",
            label: "Waist length",
            available: false,
            unavailableReason: "Out of stock",
          },
        ]}
        onChange={() => undefined}
      />,
    );

    await waitFor(() => {
      const actions = getRegistryActions();
      expect(actions).toHaveLength(1);
      expect(actions[0]?.status).toBe("unavailable");
    });

    expect(await modelContext.getTools()).toHaveLength(0);
    expect(
      screen.getByText("No options are available right now."),
    ).toBeDefined();
  });

  it("S2.6 lets a person replace an agent choice after the agent change finishes", async () => {
    const user = userEvent.setup();
    const { modelContext } = installFakeModelContext();
    const firstChange = createDeferred<void>();
    const secondChange = createDeferred<void>();
    let callCount = 0;
    const onChange = vi.fn(() => {
      callCount += 1;
      return callCount === 1 ? firstChange.promise : secondChange.promise;
    });

    render(
      <OptionPicker
        label="Braids length"
        options={longOptions}
        defaultValue="shoulder"
        onChange={onChange}
      />,
    );

    const tool = await getOptionTool(modelContext);
    const agentChoice = modelContext.executeTool(tool, { value: "mid-back" });

    await waitFor(() => {
      expect(onChange).toHaveBeenCalledTimes(1);
    });

    await user.click(getRadio("Extra long"));

    await act(async () => {
      firstChange.resolve();
      await agentChoice;
    });

    await waitFor(() => {
      expect(onChange).toHaveBeenCalledTimes(2);
    });
    expect(onChange).toHaveBeenLastCalledWith("extra-long");

    secondChange.resolve();

    await waitFor(() => {
      expect(getRadio("Extra long").checked).toBe(true);
    });
    expect(screen.getByRole("status").textContent).toContain(
      "Selected Extra long for Braids length.",
    );
  });

  it("S2.6 returns busy to an agent when a person already started a change", async () => {
    const user = userEvent.setup();
    const { modelContext } = installFakeModelContext();
    const change = createDeferred<void>();
    const onChange = vi.fn(() => change.promise);

    render(
      <OptionPicker
        label="Braids length"
        options={options}
        defaultValue="shoulder"
        onChange={onChange}
      />,
    );

    const tool = await getOptionTool(modelContext);

    await user.click(getRadio("Mid-back"));

    await waitFor(() => {
      expect(onChange).toHaveBeenCalledTimes(1);
    });

    const busy = parseToolEnvelope(
      await modelContext.executeTool(tool, { value: "shoulder" }),
    );
    expect(busy.isError).toBe(true);
    expect(busy.result).toMatchObject({
      ok: false,
      code: "busy",
      what: "Braids length is already updating.",
    });
    expect(onChange).toHaveBeenCalledTimes(1);

    change.resolve();

    await waitFor(() => {
      expect(getRadio("Mid-back").checked).toBe(true);
    });
  });
});
