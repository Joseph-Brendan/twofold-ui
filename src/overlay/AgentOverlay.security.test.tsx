import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { clearRegistry, getRegistryActions } from "../core/registry";
import {
  BookingForm,
  CheckoutButton,
  ConfirmAction,
  OptionPicker,
  SearchBox,
  SignupForm,
} from "../index.js";
import { AgentOverlay } from "./AgentOverlay.js";

const actionNames = [
  "book_appointment",
  "cancel_booking",
  "check_availability",
  "choose_option",
  "pay",
  "search",
  "submit_form",
] as const;

afterEach(() => {
  cleanup();
  clearRegistry();
  vi.restoreAllMocks();
});

function actionItem(name: string): HTMLElement {
  const heading = screen.getByRole("heading", { name });
  const item = heading.parentElement;

  if (item === null) {
    throw new Error(`The action item for ${name} is missing.`);
  }

  return item;
}

async function expectCannotRunInOverlay(): Promise<void> {
  const user = userEvent.setup();
  await user.click(
    await screen.findByRole("button", { name: "Developer tools" }),
  );

  for (const name of actionNames) {
    const item = actionItem(name);
    const button = within(item).getByRole("button", {
      name: "Try as agent",
    });

    expect(button.hasAttribute("disabled"), name).toBe(true);
    expect(item.textContent, name).toContain(
      "This action cannot be run from the overlay.",
    );
  }
}

async function expectRegistryCannotRun(
  handlers: readonly { readonly name: string; readonly spy: () => void }[],
): Promise<void> {
  await waitFor(() => {
    expect(getRegistryActions()).toHaveLength(7);
  });

  const actions = getRegistryActions();
  for (const name of actionNames) {
    const action = actions.find((entry) => entry.name === name);
    expect(action, name).toBeDefined();
    if (action === undefined) {
      throw new Error(`The action ${name} is missing.`);
    }

    const result = await action.run({});
    expect(result, name).toMatchObject({
      ok: false,
      code: "unavailable",
    });
  }

  for (const handler of handlers) {
    expect(handler.spy, handler.name).not.toHaveBeenCalled();
  }
}

describe("S2.4 and S9.2 protected overlay actions", () => {
  it("cannot run a disabled handler for any of the six components", async () => {
    const getSlots = vi.fn(() => ["09:00"]);
    const onBook = vi.fn(() => ({ reference: "BOOK-1" }));
    const onPay = vi.fn(() => ({ reference: "PAY-1" }));
    const onChange = vi.fn();
    const onSearch = vi.fn(() => []);
    const onSubmit = vi.fn(() => ({}));
    const onConfirm = vi.fn(() => ({}));

    render(
      <>
        <BookingForm
          services={[{ id: "box-braids", label: "Box braids" }]}
          defaultService="box-braids"
          getSlots={getSlots}
          onBook={onBook}
          disabled
        />
        <CheckoutButton
          amount={2500000}
          currency="NGN"
          onPay={onPay}
          disabled
        />
        <OptionPicker
          label="Length"
          options={[{ value: "short", label: "Short" }]}
          onChange={onChange}
          disabled
        />
        <SearchBox label="Styles" onSearch={onSearch} disabled />
        <SignupForm
          fields={[
            { name: "name", type: "name", label: "Name", required: true },
          ]}
          onSubmit={onSubmit}
          disabled
        />
        <ConfirmAction
          actionName="cancel_booking"
          buttonLabel="Cancel"
          consequence="This cancels the booking."
          onConfirm={onConfirm}
          disabled
        />
        <AgentOverlay enabled />
      </>,
    );

    await waitFor(() => {
      const actions = getRegistryActions();
      expect(actions).toHaveLength(7);
      expect(actions.every((action) => action.status === "disabled")).toBe(
        true,
      );
    });

    await expectRegistryCannotRun([
      { name: "getSlots", spy: getSlots },
      { name: "onBook", spy: onBook },
      { name: "onPay", spy: onPay },
      { name: "onChange", spy: onChange },
      { name: "onSearch", spy: onSearch },
      { name: "onSubmit", spy: onSubmit },
      { name: "onConfirm", spy: onConfirm },
    ]);
    await expectCannotRunInOverlay();
  });

  it("cannot run an action with an invalid name", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const user = userEvent.setup();
    const onPay = vi.fn(() => ({ reference: "PAY-1" }));

    render(
      <>
        <CheckoutButton
          actionName="bad name"
          amount={2500000}
          currency="NGN"
          onPay={onPay}
        />
        <AgentOverlay enabled />
      </>,
    );

    await waitFor(() => {
      const actions = getRegistryActions();
      expect(actions).toHaveLength(1);
      expect(actions[0]?.status).toBe("invalid name");
    });

    const action = getRegistryActions()[0];
    expect(action).toBeDefined();
    if (action === undefined) {
      throw new Error("The invalid action is missing.");
    }

    expect(await action.run({})).toMatchObject({
      ok: false,
      code: "unavailable",
    });
    expect(onPay).not.toHaveBeenCalled();

    await user.click(
      await screen.findByRole("button", { name: "Developer tools" }),
    );
    const item = actionItem("bad name");
    expect(
      within(item)
        .getByRole("button", { name: "Try as agent" })
        .hasAttribute("disabled"),
    ).toBe(true);
    expect(item.textContent).toContain(
      "This action cannot be run from the overlay.",
    );
  });

  it("cannot run an unavailable or invalid setup handler for any component", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const getSlots = vi.fn(() => []);
    const onBook = vi.fn(() => ({ reference: "BOOK-1" }));
    const onPay = vi.fn(() => ({ reference: "PAY-1" }));
    const onChange = vi.fn();
    const onSearch = vi.fn(() => []);
    const onSubmit = vi.fn(() => ({}));
    const onConfirm = vi.fn(() => ({}));

    render(
      <>
        <BookingForm services={[]} getSlots={getSlots} onBook={onBook} />
        <CheckoutButton amount={0} currency="NGN" onPay={onPay} />
        <OptionPicker label="Length" options={[]} onChange={onChange} />
        <SearchBox
          label="Styles"
          filters={[{ id: "length", label: "Length", options: [] }]}
          onSearch={onSearch}
        />
        <SignupForm fields={[]} onSubmit={onSubmit} />
        <ConfirmAction
          actionName="cancel_booking"
          buttonLabel="Cancel"
          consequence="This cancels the booking."
          onConfirm={onConfirm}
          available={false}
        />
        <AgentOverlay enabled />
      </>,
    );

    await waitFor(() => {
      const actions = getRegistryActions();
      expect(actions).toHaveLength(7);
      expect(
        actions.every(
          (action) =>
            action.status === "unavailable" ||
            action.status === "invalid setup",
        ),
      ).toBe(true);
    });

    await expectRegistryCannotRun([
      { name: "getSlots", spy: getSlots },
      { name: "onBook", spy: onBook },
      { name: "onPay", spy: onPay },
      { name: "onChange", spy: onChange },
      { name: "onSearch", spy: onSearch },
      { name: "onSubmit", spy: onSubmit },
      { name: "onConfirm", spy: onConfirm },
    ]);
    await expectCannotRunInOverlay();
  });
});
