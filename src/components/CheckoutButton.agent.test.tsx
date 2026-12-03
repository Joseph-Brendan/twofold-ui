import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  installFakeModelContext,
  parseToolEnvelope,
  type RegisteredToolSnapshot,
} from "../../test/helpers/fake-model-context";
import { clearRegistry, getRegistryActions } from "../core/registry";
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

async function getPayTool(
  modelContext: ReturnType<typeof installFakeModelContext>["modelContext"],
): Promise<RegisteredToolSnapshot> {
  await waitFor(async () => {
    expect(await modelContext.getTools()).toHaveLength(1);
  });

  const tools = await modelContext.getTools();
  const tool = tools[0];

  if (tool === undefined) {
    throw new Error("The pay tool is not registered.");
  }

  return tool;
}

afterEach(() => {
  cleanup();
  clearRegistry();
  Reflect.deleteProperty(document, "modelContext");
  vi.restoreAllMocks();
});

describe("S6.2 CheckoutButton agent action", () => {
  it("S2.2, S4 and S6.2 registers pay with money annotations, the amount in its description and a required confirmation field", async () => {
    const { modelContext } = installFakeModelContext();

    render(
      <CheckoutButton
        amount={2500000}
        currency="NGN"
        itemLabel="Knotless braids deposit"
        onPay={() => ({ reference: "PAY-8821" })}
      />,
    );

    const tool = await getPayTool(modelContext);

    expect(tool).toMatchObject({
      name: "pay",
      description:
        "Pays ₦25,000.00 (NGN) for Knotless braids deposit. Moves real money.",
      annotations: {
        readOnlyHint: false,
        consequentialHint: true,
      },
      inputSchema: {
        type: "object",
        properties: {
          confirm: {
            type: "boolean",
            description: "The person approved this payment.",
          },
        },
        required: ["confirm"],
      },
    });
  });

  it("S6.2 requires confirm true and never calls onPay without it", async () => {
    const { modelContext } = installFakeModelContext();
    const onPay = vi.fn(() => ({ reference: "PAY-8821" }));

    render(<CheckoutButton amount={2500000} currency="NGN" onPay={onPay} />);

    const tool = await getPayTool(modelContext);
    const missingInputs: readonly Record<string, unknown>[] = [
      {},
      { confirm: false },
      { confirm: "true" },
    ];

    for (const input of missingInputs) {
      const parsed = parseToolEnvelope(
        await modelContext.executeTool(tool, input),
      );
      expect(parsed.isError).toBe(true);
      expect(parsed.result).toMatchObject({
        ok: false,
        code: "needs_confirmation",
        what: "Payment of ₦25,000.00 needs confirmation.",
      });
    }

    expect(onPay).not.toHaveBeenCalled();
  });

  it("S6.2 runs onPay once, returns the reference and reports already_done after success", async () => {
    const { modelContext } = installFakeModelContext();
    const onPay = vi.fn(() => ({ reference: "PAY-8821" }));
    const onResult = vi.fn();

    render(
      <CheckoutButton
        amount={2500000}
        currency="NGN"
        onPay={onPay}
        onResult={onResult}
      />,
    );

    const tool = await getPayTool(modelContext);
    const parsed = parseToolEnvelope(
      await modelContext.executeTool(tool, { confirm: true }),
    );

    expect(parsed.isError).toBe(false);
    expect(parsed.result).toMatchObject({
      ok: true,
      summary: "Paid ₦25,000.00. Reference: PAY-8821.",
      data: {
        reference: "PAY-8821",
        formattedAmount: "₦25,000.00",
        amount: 2500000,
        currency: "NGN",
      },
    });
    expect(onPay).toHaveBeenCalledTimes(1);
    expect(onResult).toHaveBeenCalledWith(parsed.result);
    expect(await modelContext.getTools()).toHaveLength(1);

    const repeat = parseToolEnvelope(
      await modelContext.executeTool(tool, { confirm: true }),
    );

    expect(repeat.isError).toBe(true);
    expect(repeat.result).toMatchObject({
      ok: false,
      code: "already_done",
      what: "Payment of ₦25,000.00 already succeeded (Reference: PAY-8821).",
    });
    expect(onPay).toHaveBeenCalledTimes(1);
  });

  it("S2.6 returns busy to a second agent call while onPay is still running", async () => {
    const { modelContext } = installFakeModelContext();
    const payment = createDeferred<{ readonly reference: string }>();
    const onPay = vi.fn(() => payment.promise);

    render(<CheckoutButton amount={2500000} currency="NGN" onPay={onPay} />);

    const tool = await getPayTool(modelContext);
    const firstPayment = modelContext.executeTool(tool, { confirm: true });
    const second = parseToolEnvelope(
      await modelContext.executeTool(tool, { confirm: true }),
    );

    expect(second.isError).toBe(true);
    expect(second.result).toMatchObject({
      ok: false,
      code: "busy",
      what: "Payment of ₦25,000.00 is already in progress.",
      why: "A payment is currently running on this button.",
    });
    expect(onPay).toHaveBeenCalledTimes(1);

    payment.resolve({ reference: "PAY-8821" });
    const first = parseToolEnvelope(await firstPayment);

    expect(first.isError).toBe(false);
    expect(first.result).toMatchObject({
      ok: true,
      data: { reference: "PAY-8821" },
    });
  });

  it("S5.5 and S5.6 hides a thrown onPay message behind handler_failed", async () => {
    const { modelContext } = installFakeModelContext();
    const onPay = vi.fn(() => {
      throw new Error("SECRET_PAYMENT_TOKEN_12345");
    });

    render(<CheckoutButton amount={2500000} currency="NGN" onPay={onPay} />);

    const tool = await getPayTool(modelContext);
    const parsed = parseToolEnvelope(
      await modelContext.executeTool(tool, { confirm: true }),
    );

    expect(parsed.isError).toBe(true);
    expect(parsed.result).toMatchObject({
      ok: false,
      code: "handler_failed",
      what: "Payment of ₦25,000.00 did not go through.",
    });
    expect(parsed.text).not.toContain("SECRET_PAYMENT_TOKEN_12345");
  });

  it("S5.2 rejects any agent field and never calls onPay", async () => {
    const { modelContext } = installFakeModelContext();
    const onPay = vi.fn(() => ({ reference: "PAY-8821" }));

    render(<CheckoutButton amount={2500000} currency="NGN" onPay={onPay} />);

    const tool = await getPayTool(modelContext);
    const parsed = parseToolEnvelope(
      await modelContext.executeTool(tool, { confirm: true, amount: 1 }),
    );

    expect(parsed.isError).toBe(true);
    expect(parsed.result).toMatchObject({
      ok: false,
      code: "invalid_input",
      what: "Pay takes only the confirm field.",
      problems: [{ field: "input" }],
    });
    expect(onPay).not.toHaveBeenCalled();
  });

  it("S5.6 turns every onPay HandlerFailure into the designed error", async () => {
    const { modelContext } = installFakeModelContext();
    let mode: "unavailable" | "not_found" | "slot_taken" | "handler_failed" =
      "unavailable";
    const onPay = vi.fn((): CheckoutHandlerResult => {
      if (mode === "unavailable") {
        return {
          ok: false,
          code: "unavailable",
          message: "Checkout is closed.",
        };
      }
      if (mode === "not_found") {
        return { ok: false, code: "not_found" };
      }
      if (mode === "slot_taken") {
        return { ok: false, code: "slot_taken" };
      }
      return {
        ok: false,
        code: "handler_failed",
        message: "The card was declined.",
      };
    });

    render(<CheckoutButton amount={2500000} currency="NGN" onPay={onPay} />);

    const tool = await getPayTool(modelContext);

    const unavailable = parseToolEnvelope(
      await modelContext.executeTool(tool, { confirm: true }),
    );
    expect(unavailable.result).toMatchObject({
      ok: false,
      code: "unavailable",
      what: "Checkout is closed.",
      why: "Checkout cannot accept this payment at the moment.",
    });

    mode = "not_found";
    const notFound = parseToolEnvelope(
      await modelContext.executeTool(tool, { confirm: true }),
    );
    expect(notFound.result).toMatchObject({
      ok: false,
      code: "not_found",
      what: "The order for this payment could not be found.",
      fix: "Refresh the order on the page before paying.",
    });

    mode = "slot_taken";
    const slotTaken = parseToolEnvelope(
      await modelContext.executeTool(tool, { confirm: true }),
    );
    expect(slotTaken.result).toMatchObject({
      ok: false,
      code: "slot_taken",
      what: "The slot for this payment was just taken.",
      next: "Tell the person no charge was made and choose another time.",
    });

    mode = "handler_failed";
    const failed = parseToolEnvelope(
      await modelContext.executeTool(tool, { confirm: true }),
    );
    expect(failed.result).toMatchObject({
      ok: false,
      code: "handler_failed",
      what: "The card was declined.",
      why: "The payment step failed before completing.",
    });
    expect(onPay).toHaveBeenCalledTimes(4);
  });

  it("S2.9 refuses an item label over 100 characters, logs once and still lets the person pay", async () => {
    const { modelContext } = installFakeModelContext();
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {
      return undefined;
    });
    const user = userEvent.setup();
    const onPay = vi.fn(() => ({ reference: "PAY-8821" }));

    render(
      <CheckoutButton
        amount={2500000}
        currency="NGN"
        itemLabel={"x".repeat(101)}
        onPay={onPay}
      />,
    );

    await waitFor(() => {
      const actions = getRegistryActions();
      expect(actions).toHaveLength(1);
      expect(actions[0]?.status).toBe("invalid setup");
    });

    expect(await modelContext.getTools()).toHaveLength(0);
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(String(errorSpy.mock.calls[0]?.[0] ?? "")).toContain(
      "Invalid setup",
    );

    await user.click(screen.getByRole("button", { name: "Pay ₦25,000.00" }));

    expect(
      await screen.findByText(
        "Payment of ₦25,000.00 complete. Reference: PAY-8821.",
      ),
    ).toBeDefined();
    expect(onPay).toHaveBeenCalledTimes(1);
  });

  it("S6.2 does not register pay when the amount is invalid", async () => {
    const { modelContext } = installFakeModelContext();
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    render(
      <CheckoutButton
        amount={0}
        currency="NGN"
        onPay={() => ({ reference: "PAY-8821" })}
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
        .getByRole("button", {
          name: "Payment is unavailable right now.",
        })
        .hasAttribute("disabled"),
    ).toBe(true);
  });

  it("S2.4 removes the action and disables the button when disabled", async () => {
    const { modelContext } = installFakeModelContext();

    render(
      <CheckoutButton
        amount={2500000}
        currency="NGN"
        onPay={() => ({ reference: "PAY-8821" })}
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
        .getByRole("button", { name: "Pay ₦25,000.00" })
        .hasAttribute("disabled"),
    ).toBe(true);
  });

  it("S6.2 lets a person join an agent payment without calling onPay twice", async () => {
    const user = userEvent.setup();
    const { modelContext } = installFakeModelContext();
    const payment = createDeferred<{ readonly reference: string }>();
    const onPay = vi.fn(() => payment.promise);

    render(<CheckoutButton amount={2500000} currency="NGN" onPay={onPay} />);

    const tool = await getPayTool(modelContext);
    const agentPayment = modelContext.executeTool(tool, { confirm: true });

    await waitFor(() => {
      expect(onPay).toHaveBeenCalledTimes(1);
    });

    const button = screen.getByRole("button", { name: "Pay ₦25,000.00" });
    expect(button.hasAttribute("disabled")).toBe(false);

    await user.click(button);

    const payingButton = screen.getByRole("button", {
      name: "Paying ₦25,000.00...",
    });
    expect(payingButton.hasAttribute("disabled")).toBe(true);
    expect(screen.getByRole("status").textContent).toContain(
      "Processing payment of ₦25,000.00...",
    );

    await act(async () => {
      payment.resolve({ reference: "PAY-8821" });
      await agentPayment;
    });

    const status = screen.getByRole("status");
    expect(status.textContent).toContain(
      "Payment of ₦25,000.00 complete. Reference: PAY-8821.",
    );
    expect(document.activeElement).toBe(status);
    expect(onPay).toHaveBeenCalledTimes(1);
  });

  it("S2.6 returns busy to an agent when a person already started paying", async () => {
    const user = userEvent.setup();
    const { modelContext } = installFakeModelContext();
    const payment = createDeferred<{ readonly reference: string }>();
    const onPay = vi.fn(() => payment.promise);

    render(<CheckoutButton amount={2500000} currency="NGN" onPay={onPay} />);

    const tool = await getPayTool(modelContext);

    await user.click(screen.getByRole("button", { name: "Pay ₦25,000.00" }));

    const busy = parseToolEnvelope(
      await modelContext.executeTool(tool, { confirm: true }),
    );
    expect(busy.isError).toBe(true);
    expect(busy.result).toMatchObject({
      ok: false,
      code: "busy",
      what: "Payment of ₦25,000.00 is already in progress.",
    });
    expect(onPay).toHaveBeenCalledTimes(1);

    payment.resolve({ reference: "PAY-8821" });
    expect(
      await screen.findByText(
        "Payment of ₦25,000.00 complete. Reference: PAY-8821.",
      ),
    ).toBeDefined();
    expect(onPay).toHaveBeenCalledTimes(1);
  });
});
