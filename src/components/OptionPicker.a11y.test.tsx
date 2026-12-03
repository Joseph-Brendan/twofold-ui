import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { expectEveryElementHasTfClass } from "../../test/helpers/tf-classes";
import type { HandlerFailure } from "../core/errors";
import { clearRegistry } from "../core/registry";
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
    available: false,
    unavailableReason: "Out of stock",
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

async function expectNoSeriousOrCriticalProblems(
  container: HTMLElement,
): Promise<void> {
  expectEveryElementHasTfClass(container);
  const results = await axe.run(container, {
    rules: {
      "color-contrast": { enabled: false },
    },
  });

  const blocking = results.violations.filter(
    (violation) =>
      violation.impact === "serious" || violation.impact === "critical",
  );

  expect(
    blocking.map((violation) => ({
      id: violation.id,
      impact: violation.impact,
      help: violation.help,
      nodes: violation.nodes.map((node) => node.target),
    })),
  ).toEqual([]);
}

afterEach(() => {
  cleanup();
  clearRegistry();
  Reflect.deleteProperty(document, "modelContext");
  vi.restoreAllMocks();
});

describe("S7, S8.1 and S11 axe and class checks for OptionPicker states", () => {
  it("S7 idle state has no serious or critical axe problems", async () => {
    const { container } = render(
      <OptionPicker
        label="Braids length"
        options={options}
        defaultValue="mid-back"
        helpText="Longer lengths add extra sitting time."
      />,
    );

    await expectNoSeriousOrCriticalProblems(container);
  }, 10000);

  it("S7 loading state has no serious or critical axe problems", async () => {
    const change = createDeferred<void>();
    const user = userEvent.setup();

    const { container } = render(
      <OptionPicker
        label="Braids length"
        options={options}
        defaultValue="shoulder"
        onChange={() => change.promise}
      />,
    );

    await user.click(screen.getByRole("radio", { name: "Mid-back" }));
    await screen.findByText("Saving choice...");

    await expectNoSeriousOrCriticalProblems(container);

    await act(async () => {
      change.resolve();
    });
  }, 10000);

  it("S7 success state has no serious or critical axe problems", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <OptionPicker
        label="Braids length"
        options={options}
        defaultValue="shoulder"
        onChange={() => undefined}
      />,
    );

    await user.click(screen.getByRole("radio", { name: "Mid-back" }));
    await screen.findByText("Selected Mid-back for Braids length.");

    await expectNoSeriousOrCriticalProblems(container);
  }, 10000);

  it("S7 error state has no serious or critical axe problems", async () => {
    const user = userEvent.setup();
    const onChange = (): HandlerFailure => ({
      ok: false,
      code: "handler_failed",
      message: "The length could not be saved.",
    });

    const { container } = render(
      <OptionPicker
        label="Braids length"
        options={options}
        defaultValue="shoulder"
        onChange={onChange}
      />,
    );

    await user.click(screen.getByRole("radio", { name: "Mid-back" }));

    await waitFor(() => {
      expect(screen.getByRole("status").textContent).toContain(
        "The length could not be saved.",
      );
    });

    await expectNoSeriousOrCriticalProblems(container);
  }, 10000);

  it("S7 disabled state has no serious or critical axe problems", async () => {
    const { container } = render(
      <OptionPicker label="Braids length" options={options} disabled />,
    );

    await expectNoSeriousOrCriticalProblems(container);
  }, 10000);

  it("S7 unavailable state has no serious or critical axe problems", async () => {
    const { container } = render(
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
      />,
    );

    await screen.findByText("No options are available right now.");
    await expectNoSeriousOrCriticalProblems(container);
  }, 10000);
});
