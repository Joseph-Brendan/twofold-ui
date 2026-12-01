import { cleanup, render } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, describe, expect, it } from "vitest";
import { Button } from "./Button";
import { ConfirmDialog } from "./ConfirmDialog";
import { Field } from "./Field";
import { Select } from "./Select";
import { StatusMessage } from "./StatusMessage";

afterEach(() => {
  cleanup();
});

async function expectNoSeriousOrCriticalProblems(
  container: HTMLElement,
): Promise<void> {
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

describe("S7 axe-core checks for each building block", () => {
  it("S7 Field has no serious or critical axe problems", async () => {
    const { container } = render(
      <Field
        label="Email address"
        helpText="We never share it."
        errorText="Enter an email address such as ada@example.com."
        type="email"
      />,
    );

    await expectNoSeriousOrCriticalProblems(container);
  }, 10000);

  it("S7 Select has no serious or critical axe problems", async () => {
    const { container } = render(
      <Select
        label="Service"
        helpText="Pick the style you want."
        options={[
          { value: "box-braids", label: "Box braids" },
          { value: "knotless", label: "Knotless braids" },
        ]}
      />,
    );

    await expectNoSeriousOrCriticalProblems(container);
  }, 10000);

  it("S7 Button has no serious or critical axe problems", async () => {
    const { container } = render(<Button>Pay now</Button>);

    await expectNoSeriousOrCriticalProblems(container);
  }, 10000);

  it("S7 StatusMessage has no serious or critical axe problems", async () => {
    const { container } = render(
      <StatusMessage tone="success">Appointment booked.</StatusMessage>,
    );

    await expectNoSeriousOrCriticalProblems(container);
  }, 10000);

  it("S7 ConfirmDialog has no serious or critical axe problems", async () => {
    const { container } = render(
      <ConfirmDialog
        open
        title="Delete account"
        description="This removes the account. This cannot be undone."
        cancelLabel="Keep account"
        confirmLabel="Delete account"
        onCancel={() => undefined}
        onConfirm={() => undefined}
      />,
    );

    await expectNoSeriousOrCriticalProblems(container);
  }, 10000);
});
