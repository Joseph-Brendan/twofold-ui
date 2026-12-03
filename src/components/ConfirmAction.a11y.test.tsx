import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { expectEveryElementHasTfClass } from "../../test/helpers/tf-classes";
import { clearRegistry } from "../core/registry";
import { ConfirmAction, type ConfirmHandlerResult } from "./ConfirmAction";

const CONSEQUENCE =
  "This cancels Ada Obi's appointment on 5 December 2026 at 14:00.";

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

describe("S7, S8.1 and S11 axe and class checks for ConfirmAction states", () => {
  it("S7 idle state has no serious or critical axe problems", async () => {
    const { container } = render(
      <ConfirmAction
        actionName="cancel_booking"
        buttonLabel="Cancel my booking"
        consequence={CONSEQUENCE}
        onConfirm={() => ({})}
      />,
    );

    await expectNoSeriousOrCriticalProblems(container);
  }, 10000);

  it("S7 open dialog has no serious or critical axe problems", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <ConfirmAction
        actionName="cancel_booking"
        buttonLabel="Cancel my booking"
        consequence={CONSEQUENCE}
        onConfirm={() => ({})}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Cancel my booking" }));
    await screen.findByRole("dialog");

    await expectNoSeriousOrCriticalProblems(container);
  }, 10000);

  it("S7 loading state has no serious or critical axe problems", async () => {
    const user = userEvent.setup();
    const confirmation = createDeferred<ConfirmHandlerResult>();
    const { container } = render(
      <ConfirmAction
        actionName="cancel_booking"
        buttonLabel="Cancel my booking"
        consequence={CONSEQUENCE}
        onConfirm={() => confirmation.promise}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Cancel my booking" }));
    await screen.findByRole("dialog");
    await user.click(
      screen.getByRole("button", { name: "Yes, cancel my booking" }),
    );
    await screen.findByRole("button", { name: "Working..." });

    await expectNoSeriousOrCriticalProblems(container);

    await act(async () => {
      confirmation.resolve({ message: "Your booking was cancelled." });
    });
  }, 10000);

  it("S7 success state has no serious or critical axe problems", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <ConfirmAction
        actionName="cancel_booking"
        buttonLabel="Cancel my booking"
        consequence={CONSEQUENCE}
        onConfirm={() => ({ message: "Your booking was cancelled." })}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Cancel my booking" }));
    await screen.findByRole("dialog");
    await user.click(
      screen.getByRole("button", { name: "Yes, cancel my booking" }),
    );
    await screen.findByText("Your booking was cancelled.");

    await expectNoSeriousOrCriticalProblems(container);
  }, 10000);

  it("S7 error state has no serious or critical axe problems", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <ConfirmAction
        actionName="cancel_booking"
        buttonLabel="Cancel my booking"
        consequence={CONSEQUENCE}
        onConfirm={(): ConfirmHandlerResult => {
          throw new Error("Cancellation failed.");
        }}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Cancel my booking" }));
    await screen.findByRole("dialog");
    await user.click(
      screen.getByRole("button", { name: "Yes, cancel my booking" }),
    );
    await screen.findByText("Could not complete Cancel my booking right now.");

    await expectNoSeriousOrCriticalProblems(container);
  }, 10000);

  it("S7 disabled state has no serious or critical axe problems", async () => {
    const { container } = render(
      <ConfirmAction
        actionName="cancel_booking"
        buttonLabel="Cancel my booking"
        consequence={CONSEQUENCE}
        onConfirm={() => ({})}
        disabled
      />,
    );

    await expectNoSeriousOrCriticalProblems(container);
  }, 10000);

  it("S7 unavailable state has no serious or critical axe problems", async () => {
    const { container } = render(
      <ConfirmAction
        actionName="cancel_booking"
        buttonLabel="Cancel my booking"
        consequence={CONSEQUENCE}
        onConfirm={() => ({})}
        available={false}
        unavailableReason="There is no booking to cancel."
      />,
    );

    await screen.findByText("There is no booking to cancel.");
    await expectNoSeriousOrCriticalProblems(container);
  }, 10000);
});
