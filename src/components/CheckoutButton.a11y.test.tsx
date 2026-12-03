import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { expectEveryElementHasTfClass } from "../../test/helpers/tf-classes";
import { clearRegistry } from "../core/registry";
import { CheckoutButton } from "./CheckoutButton";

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

describe("S7, S8.1 and S11 axe and class checks for CheckoutButton states", () => {
  it("S7 idle state has no serious or critical axe problems", async () => {
    const { container } = render(
      <CheckoutButton
        amount={2500000}
        currency="NGN"
        itemLabel="Knotless braids deposit"
        onPay={() => ({ reference: "PAY-1" })}
      />,
    );

    await expectNoSeriousOrCriticalProblems(container);
  }, 10000);

  it("S7 loading state has no serious or critical axe problems", async () => {
    const payment = createDeferred<{ readonly reference: string }>();
    const user = userEvent.setup();

    const { container } = render(
      <CheckoutButton
        amount={2500000}
        currency="NGN"
        onPay={() => payment.promise}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Pay ₦25,000.00" }));
    await screen.findByRole("button", { name: "Paying ₦25,000.00..." });

    await expectNoSeriousOrCriticalProblems(container);

    await act(async () => {
      payment.resolve({ reference: "PAY-1" });
    });
  }, 10000);

  it("S7 success state has no serious or critical axe problems", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <CheckoutButton
        amount={2500000}
        currency="NGN"
        onPay={() => ({ reference: "PAY-1" })}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Pay ₦25,000.00" }));
    await screen.findByText(
      "Payment of ₦25,000.00 complete. Reference: PAY-1.",
    );

    await expectNoSeriousOrCriticalProblems(container);
  }, 10000);

  it("S7 error state has no serious or critical axe problems", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <CheckoutButton
        amount={2500000}
        currency="NGN"
        onPay={() => ({
          ok: false,
          code: "handler_failed",
          message: "The card was declined.",
        })}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Pay ₦25,000.00" }));

    await waitFor(() => {
      expect(screen.getByRole("status").textContent).toContain(
        "The card was declined.",
      );
    });

    await expectNoSeriousOrCriticalProblems(container);
  }, 10000);

  it("S7 disabled state has no serious or critical axe problems", async () => {
    const { container } = render(
      <CheckoutButton
        amount={2500000}
        currency="NGN"
        onPay={() => ({ reference: "PAY-1" })}
        disabled
      />,
    );

    await expectNoSeriousOrCriticalProblems(container);
  }, 10000);

  it("S7 unavailable state has no serious or critical axe problems", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    const { container } = render(
      <CheckoutButton
        amount={0}
        currency="NGN"
        onPay={() => ({ reference: "PAY-1" })}
      />,
    );

    await screen.findByRole("button", {
      name: "Payment is unavailable right now.",
    });
    await expectNoSeriousOrCriticalProblems(container);
  }, 10000);
});
