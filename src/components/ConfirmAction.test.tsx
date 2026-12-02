import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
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

afterEach(() => {
  cleanup();
  clearRegistry();
  Reflect.deleteProperty(document, "modelContext");
  vi.restoreAllMocks();
});

describe("S6.6 ConfirmAction human view", () => {
  it("S6.6 opens the dialog with focus on Cancel and Escape closes it", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn(() => ({}));

    render(
      <ConfirmAction
        actionName="cancel_booking"
        buttonLabel="Cancel my booking"
        consequence={CONSEQUENCE}
        onConfirm={onConfirm}
      />,
    );

    const trigger = screen.getByRole("button", {
      name: "Cancel my booking",
    });
    await user.click(trigger);

    const dialog = await screen.findByRole("dialog", {
      name: "Confirm: Cancel my booking",
    });
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(dialog.getAttribute("aria-describedby")).not.toBeNull();
    expect(
      screen.getByText(`${CONSEQUENCE} This cannot be undone.`),
    ).toBeDefined();
    const cancel = screen.getByRole("button", { name: "Cancel" });
    expect(document.activeElement).toBe(cancel);
    expect(
      screen.getByRole("button", { name: "Yes, cancel my booking" }),
    ).toBeDefined();

    await user.keyboard("{Escape}");

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect(onConfirm).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(trigger);
  });

  it("S6.6 cancels without running the action and returns focus", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn(() => ({}));

    render(
      <ConfirmAction
        actionName="cancel_booking"
        buttonLabel="Cancel my booking"
        consequence={CONSEQUENCE}
        onConfirm={onConfirm}
      />,
    );

    const trigger = screen.getByRole("button", {
      name: "Cancel my booking",
    });
    await user.click(trigger);
    await screen.findByRole("dialog");
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect(onConfirm).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(trigger);
  });

  it("S6.6 confirms once, shows Working, then announces success and focuses it", async () => {
    const user = userEvent.setup();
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

    await user.click(screen.getByRole("button", { name: "Cancel my booking" }));
    await screen.findByRole("dialog");
    await user.click(
      screen.getByRole("button", { name: "Yes, cancel my booking" }),
    );

    const working = await screen.findByRole("button", {
      name: "Working...",
    });
    expect(working.hasAttribute("disabled")).toBe(true);
    expect(
      screen.getByRole("button", { name: "Cancel" }).hasAttribute("disabled"),
    ).toBe(true);
    expect(screen.getByRole("dialog").getAttribute("aria-busy")).toBe("true");
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onConfirm).toHaveBeenCalledWith({});

    await user.keyboard("{Escape}");
    expect(screen.getByRole("dialog")).toBeDefined();

    await act(async () => {
      confirmation.resolve(undefined);
    });

    const status = screen.getByRole("status");
    await waitFor(() => {
      expect(status.textContent).toContain("Cancel my booking complete.");
    });
    expect(document.activeElement).toBe(status);
    expect(screen.queryByRole("dialog")).toBeNull();

    const completedTrigger = screen.getByRole("button", {
      name: "Cancel my booking complete",
    });
    expect(completedTrigger.hasAttribute("disabled")).toBe(true);
    expect(completedTrigger.getAttribute("data-tf-state")).toBe("success");
    expect(onResult).toHaveBeenCalledWith(
      expect.objectContaining({
        ok: true,
        summary: "Cancel my booking complete.",
        data: { confirmed: true },
      }),
    );
  });

  it("S6.6 shows a returned confirmation message", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn(() => ({
      message: "Your booking was cancelled.",
    }));

    render(
      <ConfirmAction
        actionName="cancel_booking"
        buttonLabel="Cancel my booking"
        consequence={CONSEQUENCE}
        onConfirm={onConfirm}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Cancel my booking" }));
    await screen.findByRole("dialog");
    await user.click(
      screen.getByRole("button", { name: "Yes, cancel my booking" }),
    );

    const status = screen.getByRole("status");
    await waitFor(() => {
      expect(status.textContent).toContain("Your booking was cancelled.");
    });
    expect(document.activeElement).toBe(status);
  });

  it("S6.6 treats a blank returned message as the default completion sentence", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn(() => ({ message: "   " }));

    render(
      <ConfirmAction
        actionName="cancel_booking"
        buttonLabel="Cancel my booking"
        consequence={CONSEQUENCE}
        onConfirm={onConfirm}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Cancel my booking" }));
    await screen.findByRole("dialog");
    await user.click(
      screen.getByRole("button", { name: "Yes, cancel my booking" }),
    );

    const status = screen.getByRole("status");
    await waitFor(() => {
      expect(status.textContent).toContain("Cancel my booking complete.");
    });
  });

  it("S6.6 shows a safe error, keeps the trigger usable and hides thrown text", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn((): ConfirmHandlerResult => {
      throw new Error("SECRET_CANCEL_DETAILS");
    });

    render(
      <ConfirmAction
        actionName="cancel_booking"
        buttonLabel="Cancel my booking"
        consequence={CONSEQUENCE}
        onConfirm={onConfirm}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Cancel my booking" }));
    await screen.findByRole("dialog");
    await user.click(
      screen.getByRole("button", { name: "Yes, cancel my booking" }),
    );

    const status = screen.getByRole("status");
    await waitFor(() => {
      expect(status.textContent).toContain(
        "Could not complete Cancel my booking right now.",
      );
    });
    expect(status.textContent).toContain(
      "Check whether the item still exists before trying again.",
    );
    expect(status.textContent).not.toContain("SECRET_CANCEL_DETAILS");
    expect(document.activeElement).toBe(status);
    expect(screen.queryByRole("dialog")).toBeNull();

    const trigger = screen.getByRole("button", { name: "Cancel my booking" });
    expect(trigger.hasAttribute("disabled")).toBe(false);
    expect(trigger.getAttribute("data-tf-state")).toBe("error");
  });

  it("S6.6 disables the trigger and closes an open dialog when disabled", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn(() => ({}));

    const { rerender } = render(
      <ConfirmAction
        actionName="cancel_booking"
        buttonLabel="Cancel my booking"
        consequence={CONSEQUENCE}
        onConfirm={onConfirm}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Cancel my booking" }));
    await screen.findByRole("dialog");

    rerender(
      <ConfirmAction
        actionName="cancel_booking"
        buttonLabel="Cancel my booking"
        consequence={CONSEQUENCE}
        onConfirm={onConfirm}
        disabled
      />,
    );

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    const trigger = screen.getByRole("button", { name: "Cancel my booking" });
    expect(trigger.hasAttribute("disabled")).toBe(true);
    expect(trigger.getAttribute("data-tf-state")).toBe("disabled");
  });

  it("S6.6 shows the unavailable state and reason", () => {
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

    expect(screen.getByText("There is no booking to cancel.")).toBeDefined();
    const trigger = screen.getByRole("button", { name: "Cancel my booking" });
    expect(trigger.hasAttribute("disabled")).toBe(true);
    expect(trigger.getAttribute("data-tf-state")).toBe("unavailable");
    expect(trigger.getAttribute("aria-describedby")).not.toBeNull();
  });

  it("S2.3 confirms normally without WebMCP and logs nothing", async () => {
    const user = userEvent.setup();
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);

    expect("modelContext" in document).toBe(false);

    render(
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
    expect(consoleError).not.toHaveBeenCalled();
  });

  it("S2.5 server renders the trigger and fallback attributes", () => {
    const html = renderToString(
      <ConfirmAction
        actionName="cancel_booking"
        buttonLabel="Cancel my booking"
        consequence={CONSEQUENCE}
        onConfirm={() => ({})}
      />,
    );

    expect(html).toContain("tf-confirm-action");
    expect(html).toContain("Cancel my booking");
    expect(html).toContain('data-tf-action="cancel_booking"');
    expect(html).toContain('data-tf-risk="irreversible"');
    expect(html).toContain('data-tf-state="idle"');
    expect(html).not.toContain('role="dialog"');
  });
});
