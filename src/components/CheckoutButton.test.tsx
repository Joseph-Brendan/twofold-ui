import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { clearRegistry } from "../core/registry";
import { CheckoutButton, type CheckoutHandlerResult } from "./CheckoutButton";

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

afterEach(() => {
  cleanup();
  clearRegistry();
  Reflect.deleteProperty(document, "modelContext");
  vi.restoreAllMocks();
});

describe("S6.2 CheckoutButton human view", () => {
  it("S7 pays with the keyboard, shows loading, success and moves focus to the confirmation", async () => {
    const user = userEvent.setup();
    const payment = createDeferred<{ readonly reference: string }>();
    const onPay = vi.fn((): Promise<{ readonly reference: string }> => {
      return payment.promise;
    });

    render(
      <CheckoutButton
        amount={2500000}
        currency="NGN"
        itemLabel="Knotless braids deposit"
        onPay={onPay}
      />,
    );

    expect(
      screen.getByText("Knotless braids deposit - ₦25,000.00"),
    ).toBeDefined();

    const button = screen.getByRole("button", { name: "Pay ₦25,000.00" });
    expect(button.getAttribute("data-tf-state")).toBe("idle");

    await user.tab();
    expect(document.activeElement).toBe(button);

    await user.keyboard("{Enter}");

    const payingButton = screen.getByRole("button", {
      name: "Paying ₦25,000.00...",
    });
    expect(payingButton.hasAttribute("disabled")).toBe(true);
    expect(payingButton.getAttribute("data-tf-state")).toBe("loading");
    expect(screen.getByRole("status").textContent).toContain(
      "Processing payment of ₦25,000.00...",
    );

    payment.resolve({ reference: "PAY-8821" });

    expect(
      await screen.findByText(
        "Payment of ₦25,000.00 complete. Reference: PAY-8821.",
      ),
    ).toBeDefined();
    expect(document.activeElement).toBe(screen.getByRole("status"));
    expect(button.textContent).toBe("Paid ₦25,000.00");
    expect(button.hasAttribute("disabled")).toBe(true);
    expect(button.getAttribute("data-tf-state")).toBe("success");
    expect(onPay).toHaveBeenCalledTimes(1);
  });

  it("S5.6 shows an error, keeps the button ready for a retry and moves focus to the error", async () => {
    const user = userEvent.setup();
    const onPay = vi.fn(
      (): CheckoutHandlerResult => ({
        ok: false,
        code: "unavailable",
        message: "Checkout is closed.",
      }),
    );

    render(<CheckoutButton amount={2500000} currency="NGN" onPay={onPay} />);

    const button = screen.getByRole("button", { name: "Pay ₦25,000.00" });
    await user.click(button);

    const status = screen.getByRole("status");
    expect(status.textContent).toContain("Checkout is closed.");
    expect(status.textContent).toContain(
      "Try again later when checkout is open.",
    );
    expect(document.activeElement).toBe(status);

    const retryButton = screen.getByRole("button", {
      name: "Pay ₦25,000.00",
    });
    expect(retryButton.hasAttribute("disabled")).toBe(false);
    expect(retryButton.getAttribute("data-tf-state")).toBe("error");
    expect(onPay).toHaveBeenCalledTimes(1);
  });

  it("S6.2 shows naira, dollars and a currency with no smaller unit correctly", () => {
    const { rerender } = render(
      <CheckoutButton
        amount={2500000}
        currency="NGN"
        onPay={() => ({ reference: "PAY-1" })}
      />,
    );

    expect(screen.getByText("Amount due: ₦25,000.00")).toBeDefined();
    expect(
      screen.getByRole("button", { name: "Pay ₦25,000.00" }),
    ).toBeDefined();

    rerender(
      <CheckoutButton
        amount={123456}
        currency="USD"
        locale="en-US"
        onPay={() => ({ reference: "PAY-2" })}
      />,
    );

    expect(screen.getByText("Amount due: $1,234.56")).toBeDefined();
    expect(screen.getByRole("button", { name: "Pay $1,234.56" })).toBeDefined();

    rerender(
      <CheckoutButton
        amount={123456}
        currency="JPY"
        locale="en-US"
        onPay={() => ({ reference: "PAY-3" })}
      />,
    );

    expect(screen.getByText("Amount due: ¥123,456")).toBeDefined();
    expect(screen.getByRole("button", { name: "Pay ¥123,456" })).toBeDefined();
  });

  it("S7 links a custom button label to the visible amount for screen readers", () => {
    render(
      <CheckoutButton
        amount={2500000}
        currency="NGN"
        itemLabel="Deposit for knotless braids"
        buttonLabel="Pay deposit"
        onPay={() => ({ reference: "PAY-1" })}
      />,
    );

    const amountLine = screen.getByText(
      "Deposit for knotless braids - ₦25,000.00",
    );
    const button = screen.getByRole("button", { name: "Pay deposit" });

    expect(button.getAttribute("aria-describedby")).toBe(amountLine.id);
  });

  it("S6.2 treats a zero, fractional or unsafe amount and a bad currency as unavailable", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    const { rerender } = render(
      <CheckoutButton
        amount={0}
        currency="NGN"
        onPay={() => ({ reference: "PAY-1" })}
      />,
    );

    const unavailableButton = screen.getByRole("button", {
      name: "Payment is unavailable right now.",
    });
    expect(unavailableButton.hasAttribute("disabled")).toBe(true);
    expect(unavailableButton.getAttribute("data-tf-state")).toBe("unavailable");
    expect(screen.getByRole("status").textContent).toContain(
      "Payment is unavailable right now.",
    );

    rerender(
      <CheckoutButton
        amount={12.5}
        currency="NGN"
        onPay={() => ({ reference: "PAY-1" })}
      />,
    );
    expect(
      screen
        .getByRole("button", {
          name: "Payment is unavailable right now.",
        })
        .hasAttribute("disabled"),
    ).toBe(true);

    rerender(
      <CheckoutButton
        amount={Number.MAX_SAFE_INTEGER + 1}
        currency="NGN"
        onPay={() => ({ reference: "PAY-1" })}
      />,
    );
    expect(
      screen
        .getByRole("button", {
          name: "Payment is unavailable right now.",
        })
        .hasAttribute("disabled"),
    ).toBe(true);

    rerender(
      <CheckoutButton
        amount={2500000}
        currency="NOT"
        onPay={() => ({ reference: "PAY-1" })}
      />,
    );
    expect(
      screen
        .getByRole("button", {
          name: "Payment is unavailable right now.",
        })
        .hasAttribute("disabled"),
    ).toBe(true);
  });

  it("S2.4 disables the button and shows the disabled state", () => {
    const { container } = render(
      <CheckoutButton
        amount={2500000}
        currency="NGN"
        onPay={() => ({ reference: "PAY-1" })}
        disabled
      />,
    );

    const button = screen.getByRole("button", { name: "Pay ₦25,000.00" });
    expect(button.hasAttribute("disabled")).toBe(true);
    expect(button.getAttribute("data-tf-action")).toBe("pay");
    expect(button.getAttribute("data-tf-risk")).toBe("money");
    expect(button.getAttribute("data-tf-state")).toBe("disabled");
    expect(container.querySelector(".tf-checkout")).not.toBeNull();
  });

  it("S2.3 works normally for a person when WebMCP is missing", async () => {
    const user = userEvent.setup();
    const onPay = vi.fn(() => ({ reference: "PAY-200" }));

    expect("modelContext" in document).toBe(false);

    render(
      <CheckoutButton
        amount={500000}
        currency="NGN"
        buttonLabel="Pay deposit"
        onPay={onPay}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Pay deposit" }));

    expect(
      await screen.findByText(
        "Payment of ₦5,000.00 complete. Reference: PAY-200.",
      ),
    ).toBeDefined();
    expect(onPay).toHaveBeenCalledTimes(1);
  });

  it("S2.5 server renders without touching the browser", () => {
    const html = renderToString(
      <CheckoutButton
        amount={2500000}
        currency="NGN"
        itemLabel="Knotless braids deposit"
        onPay={() => ({ reference: "PAY-1" })}
      />,
    );

    expect(html).toContain("Knotless braids deposit - ₦25,000.00");
    expect(html).toContain("Pay ₦25,000.00");
    expect(html).toContain('data-tf-action="pay"');
    expect(html).toContain('data-tf-risk="money"');
  });
});
