import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { expectEveryElementHasTfClass } from "../../test/helpers/tf-classes";
import { clearRegistry } from "../core/registry";
import {
  type SignupField,
  SignupForm,
  type SignupHandlerResult,
} from "./SignupForm";

const fields: readonly SignupField[] = [
  { name: "name", type: "name", label: "Your name", required: true },
  { name: "email", type: "email", label: "Email address", required: true },
  { name: "phone", type: "phone", label: "Phone number", required: true },
  { name: "message", type: "message", label: "Message", required: true },
  {
    name: "updates",
    type: "checkbox",
    label: "Send me style tips",
    consent: true,
  },
];

const phoneFields: readonly SignupField[] = [
  { name: "phone", type: "phone", label: "Phone number", required: true },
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

describe("S7, S8.1 and S11 axe and class checks for SignupForm states", () => {
  it("S7 idle state has no serious or critical axe problems", async () => {
    const { container } = render(
      <SignupForm
        label="Contact us"
        fields={fields}
        onSubmit={() => ({ message: "Saved." })}
      />,
    );

    await expectNoSeriousOrCriticalProblems(container);
  }, 10000);

  it("S7 loading state has no serious or critical axe problems", async () => {
    const submission = createDeferred<SignupHandlerResult>();
    const user = userEvent.setup();
    const { container } = render(
      <SignupForm
        label="Contact us"
        fields={phoneFields}
        onSubmit={() => submission.promise}
      />,
    );

    await user.type(
      screen.getByRole("textbox", { name: "Phone number" }),
      "0803 123 4567",
    );
    await user.click(screen.getByRole("button", { name: "Submit" }));
    await screen.findByRole("button", { name: "Submitting..." });

    await expectNoSeriousOrCriticalProblems(container);

    await act(async () => {
      submission.resolve({ message: "Saved." });
    });
  }, 10000);

  it("S7 success state has no serious or critical axe problems", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <SignupForm
        label="Contact us"
        fields={phoneFields}
        onSubmit={() => ({ message: "Saved." })}
      />,
    );

    await user.type(
      screen.getByRole("textbox", { name: "Phone number" }),
      "0803 123 4567",
    );
    await user.click(screen.getByRole("button", { name: "Submit" }));
    await screen.findByText("Saved.");

    await expectNoSeriousOrCriticalProblems(container);
  }, 10000);

  it("S7 error state has no serious or critical axe problems", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <SignupForm
        label="Contact us"
        fields={fields}
        onSubmit={() => ({ message: "Saved." })}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Submit" }));
    await screen.findByText("Enter your name.", {
      selector: ".tf-field-error",
    });

    await expectNoSeriousOrCriticalProblems(container);
  }, 10000);

  it("S7 disabled state has no serious or critical axe problems", async () => {
    const { container } = render(
      <SignupForm
        label="Contact us"
        fields={fields}
        onSubmit={() => ({ message: "Saved." })}
        disabled
      />,
    );

    await expectNoSeriousOrCriticalProblems(container);
  }, 10000);

  it("S7 unavailable state has no serious or critical axe problems", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    const { container } = render(
      <SignupForm
        label="Contact us"
        fields={[]}
        onSubmit={() => ({ message: "Saved." })}
      />,
    );

    await screen.findByText("This form is not available right now.");
    await expectNoSeriousOrCriticalProblems(container);
  }, 10000);
});
