import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import * as React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { Button } from "./Button";
import { ConfirmDialog } from "./ConfirmDialog";
import { Field } from "./Field";
import { Select } from "./Select";
import { StatusMessage } from "./StatusMessage";

afterEach(() => {
  cleanup();
});

function DialogHarness({
  busy = false,
  confirmVariant = "danger",
}: {
  readonly busy?: boolean;
  readonly confirmVariant?: "danger" | "primary";
}) {
  const [open, setOpen] = React.useState(false);
  const [confirmed, setConfirmed] = React.useState(0);

  return (
    <div>
      <button type="button" onClick={() => setOpen(true)}>
        Open settings
      </button>
      <output data-testid="confirmed">{confirmed}</output>
      <ConfirmDialog
        open={open}
        title="Delete account"
        description="This removes the account. This cannot be undone."
        cancelLabel="Keep account"
        confirmLabel="Delete account"
        busy={busy}
        confirmVariant={confirmVariant}
        className="extra-dialog"
        backdropClassName="extra-backdrop"
        data-testid="confirm-dialog"
        onCancel={() => setOpen(false)}
        onConfirm={() => {
          setConfirmed((current) => current + 1);
          setOpen(false);
        }}
      />
    </div>
  );
}

describe("S7 building blocks", () => {
  describe("Field", () => {
    it("S7 Field renders its label, help text and error text tied to the input", () => {
      const { container } = render(
        <Field
          label="Email address"
          helpText="We never share it."
          errorText="Enter an email address such as ada@example.com."
          name="email"
          placeholder="ada@example.com"
          autoComplete="email"
          data-testid="email-input"
          className="extra-field"
          inputClassName="extra-input"
        />,
      );

      const input = screen.getByLabelText("Email address");
      const label = container.querySelector("label");
      const help = screen.getByText("We never share it.");
      const error = screen.getByText(
        "Enter an email address such as ada@example.com.",
      );

      expect(input.tagName).toBe("INPUT");
      expect(input.getAttribute("type")).toBe("text");
      expect(input.getAttribute("name")).toBe("email");
      expect(input.getAttribute("placeholder")).toBe("ada@example.com");
      expect(input.getAttribute("autocomplete")).toBe("email");
      expect(input.dataset.testid).toBe("email-input");
      expect(input.className).toBe("tf-input extra-input");

      expect(label?.getAttribute("for")).toBe(input.id);
      expect(input.id.length).toBeGreaterThan(0);

      const describedBy = input.getAttribute("aria-describedby");
      expect(describedBy?.split(" ")).toEqual([help.id, error.id]);
      expect(input.getAttribute("aria-errormessage")).toBe(error.id);
      expect(input.getAttribute("aria-invalid")).toBe("true");

      const field = container.querySelector(".tf-field");
      expect(field?.className).toBe("tf-field extra-field");
      expect(help.className).toBe("tf-help");
      expect(error.className).toBe("tf-field-error");
    });

    it("S7 Field keeps only the described-by parts that exist and marks optional fields", () => {
      const { container } = render(
        <Field
          id="nickname"
          label="Nickname"
          helpText="Shown on your profile."
          optional
        />,
      );

      const input = screen.getByLabelText(/Nickname/);
      const help = screen.getByText("Shown on your profile.");

      expect(input.id).toBe("nickname");
      expect(input.getAttribute("aria-describedby")).toBe(help.id);
      expect(input.getAttribute("aria-invalid")).toBeNull();
      expect(input.getAttribute("aria-errormessage")).toBeNull();
      expect(screen.getByText("(optional)").className).toBe("tf-optional");
      expect(container.querySelector(".tf-field")).not.toBeNull();
    });

    it("S7 Field forwards its ref and accepts a caller supplied id with only an error", () => {
      const ref = React.createRef<HTMLInputElement>();
      render(
        <Field
          ref={ref}
          id="phone"
          label="Phone"
          errorText="Enter a phone number."
        />,
      );

      const input = screen.getByLabelText("Phone");
      const error = screen.getByText("Enter a phone number.");

      expect(ref.current).toBe(input);
      expect(input.getAttribute("aria-describedby")).toBe(error.id);
      expect(input.getAttribute("aria-errormessage")).toBe(error.id);
    });
  });

  describe("Select", () => {
    it("S7 Select renders a labelled combobox with options and help and error text", () => {
      const { container } = render(
        <Select
          label="Service"
          placeholder="Choose a service"
          options={[
            { value: "box-braids", label: "Box braids" },
            { value: "knotless", label: "Knotless braids" },
            { value: "cornrows", label: "Cornrows", disabled: true },
          ]}
          helpText="Pick the style you want."
          errorText="Choose a service."
          name="service"
          data-testid="service-select"
          className="extra-field"
          selectClassName="extra-select"
        />,
      );

      const select = screen.getByRole("combobox", { name: "Service" });
      const help = screen.getByText("Pick the style you want.");
      const error = screen.getByText("Choose a service.");

      expect(select.tagName).toBe("SELECT");
      expect(select.getAttribute("name")).toBe("service");
      expect(select.dataset.testid).toBe("service-select");
      expect(select.className).toBe("tf-select extra-select");

      const options = Array.from(select.querySelectorAll("option"));
      expect(options.map((option) => option.textContent)).toEqual([
        "Choose a service",
        "Box braids",
        "Knotless braids",
        "Cornrows",
      ]);
      expect(options[3]?.disabled).toBe(true);

      expect(select.getAttribute("aria-describedby")?.split(" ")).toEqual([
        help.id,
        error.id,
      ]);
      expect(select.getAttribute("aria-errormessage")).toBe(error.id);
      expect(select.getAttribute("aria-invalid")).toBe("true");

      const field = container.querySelector(".tf-field");
      expect(field?.className).toBe("tf-field extra-field");
    });

    it("S7 Select forwards attributes, its ref and keeps help described by", () => {
      const ref = React.createRef<HTMLSelectElement>();
      const onChange = () => undefined;
      render(
        <Select
          ref={ref}
          label="Sort order"
          options={[{ value: "new", label: "Newest" }]}
          helpText="Used for the list."
          disabled
          required
          onChange={onChange}
        />,
      );

      const select = screen.getByRole("combobox", { name: "Sort order" });
      const help = screen.getByText("Used for the list.");

      expect(ref.current).toBe(select);
      expect(select.hasAttribute("disabled")).toBe(true);
      expect(select.hasAttribute("required")).toBe(true);
      expect(select.getAttribute("aria-describedby")).toBe(help.id);
      expect(select.getAttribute("aria-invalid")).toBeNull();
    });
  });

  describe("Button", () => {
    it("S7 Button renders the right classes, default type and passes attributes through", async () => {
      const user = userEvent.setup();
      const onClick = () => undefined;
      render(
        <Button
          className="extra-button"
          data-testid="pay-button"
          name="pay"
          value="now"
          onClick={onClick}
        >
          Pay now
        </Button>,
      );

      const button = screen.getByRole("button", { name: "Pay now" });

      expect(button.getAttribute("type")).toBe("button");
      expect(button.getAttribute("name")).toBe("pay");
      expect(button.getAttribute("value")).toBe("now");
      expect(button.dataset.testid).toBe("pay-button");
      expect(button.className).toBe("tf-button tf-button-primary extra-button");

      await user.click(button);
      expect(document.activeElement).toBe(button);
    });

    it("S7 Button supports secondary, danger, a custom type and disabled", () => {
      const { rerender } = render(<Button variant="secondary">Cancel</Button>);
      expect(
        screen.getByRole("button", { name: "Cancel" }).className,
      ).toContain("tf-button-secondary");

      rerender(
        <Button variant="danger" type="submit" disabled>
          Delete
        </Button>,
      );
      const danger = screen.getByRole("button", { name: "Delete" });
      expect(danger.getAttribute("type")).toBe("submit");
      expect(danger.hasAttribute("disabled")).toBe(true);
      expect(danger.className).toBe("tf-button tf-button-danger");
    });

    it("S7 Button forwards its ref", () => {
      const ref = React.createRef<HTMLButtonElement>();
      render(<Button ref={ref}>Save</Button>);
      expect(ref.current).toBe(screen.getByRole("button", { name: "Save" }));
    });
  });

  describe("StatusMessage", () => {
    it("S7 StatusMessage is a polite live region that passes attributes through", () => {
      render(
        <StatusMessage
          tone="success"
          id="result"
          className="extra-status"
          data-testid="status"
        >
          Saved.
        </StatusMessage>,
      );

      const status = screen.getByRole("status");

      expect(status.getAttribute("aria-live")).toBe("polite");
      expect(status.getAttribute("aria-atomic")).toBe("true");
      expect(status.getAttribute("id")).toBe("result");
      expect(status.dataset.testid).toBe("status");
      expect(status.className).toBe(
        "tf-status tf-live-region tf-success extra-status",
      );
      expect(status.textContent).toBe("Saved.");
    });

    it("S7 StatusMessage supports every tone and stays mounted when empty", () => {
      const { rerender } = render(<StatusMessage tone="error" />);
      expect(screen.getByRole("status").className).toBe(
        "tf-status tf-live-region tf-error",
      );

      rerender(<StatusMessage tone="unavailable" />);
      expect(screen.getByRole("status").className).toBe(
        "tf-status tf-live-region tf-unavailable-note",
      );

      rerender(<StatusMessage tone="neutral" />);
      expect(screen.getByRole("status").className).toBe(
        "tf-status tf-live-region",
      );
      expect(screen.getByRole("status").textContent).toBe("");
    });

    it("S7 StatusMessage forwards its ref", () => {
      const ref = React.createRef<HTMLDivElement>();
      render(<StatusMessage ref={ref}>Done.</StatusMessage>);
      expect(ref.current).toBe(screen.getByRole("status"));
    });
  });

  describe("ConfirmDialog", () => {
    it("S7 ConfirmDialog renders a real modal dialog and starts focus on Cancel", async () => {
      const user = userEvent.setup();
      render(<DialogHarness />);

      expect(screen.queryByRole("dialog")).toBeNull();

      const trigger = screen.getByRole("button", { name: "Open settings" });
      await user.click(trigger);

      const dialog = screen.getByRole("dialog", { name: "Delete account" });
      const cancel = screen.getByRole("button", { name: "Keep account" });
      const confirm = screen.getByRole("button", { name: "Delete account" });

      expect(dialog.getAttribute("aria-modal")).toBe("true");
      expect(dialog.getAttribute("aria-describedby")).not.toBeNull();
      expect(dialog.dataset.testid).toBe("confirm-dialog");
      expect(dialog.className).toBe("tf-dialog extra-dialog");
      expect(dialog.parentElement?.className).toBe(
        "tf-dialog-backdrop extra-backdrop",
      );
      expect(document.activeElement).toBe(cancel);
      expect(confirm.className).toContain("tf-button-danger");
    });

    it("S7 ConfirmDialog keeps Tab and Shift+Tab focus inside the dialog", async () => {
      const user = userEvent.setup();
      render(<DialogHarness />);

      await user.click(screen.getByRole("button", { name: "Open settings" }));

      const cancel = screen.getByRole("button", { name: "Keep account" });
      const confirm = screen.getByRole("button", { name: "Delete account" });

      expect(document.activeElement).toBe(cancel);

      await user.tab();
      expect(document.activeElement).toBe(confirm);

      await user.tab();
      expect(document.activeElement).toBe(cancel);

      await user.tab({ shift: true });
      expect(document.activeElement).toBe(confirm);

      const outside = document.createElement("button");
      outside.type = "button";
      outside.textContent = "Outside";
      document.body.append(outside);

      act(() => {
        outside.focus();
      });

      expect(document.activeElement).toBe(cancel);
      outside.remove();
    });

    it("S7 ConfirmDialog closes on Escape and returns focus to the trigger", async () => {
      const user = userEvent.setup();
      render(<DialogHarness />);

      const trigger = screen.getByRole("button", { name: "Open settings" });
      trigger.focus();
      await user.click(trigger);

      expect(screen.getByRole("dialog")).not.toBeNull();

      await user.keyboard("{Escape}");

      expect(screen.queryByRole("dialog")).toBeNull();
      expect(document.activeElement).toBe(trigger);
    });

    it("S7 ConfirmDialog cancels and confirms, returning focus each time", async () => {
      const user = userEvent.setup();
      render(<DialogHarness />);

      const trigger = screen.getByRole("button", { name: "Open settings" });

      await user.click(trigger);
      await user.click(screen.getByRole("button", { name: "Keep account" }));

      expect(screen.queryByRole("dialog")).toBeNull();
      expect(screen.getByTestId("confirmed").textContent).toBe("0");
      expect(document.activeElement).toBe(trigger);

      await user.click(trigger);
      await user.click(screen.getByRole("button", { name: "Delete account" }));

      expect(screen.queryByRole("dialog")).toBeNull();
      expect(screen.getByTestId("confirmed").textContent).toBe("1");
      expect(document.activeElement).toBe(trigger);
    });

    it("S7 ConfirmDialog disables both buttons while busy and keeps focus in the dialog", async () => {
      const user = userEvent.setup();
      render(<DialogHarness busy />);

      await user.click(screen.getByRole("button", { name: "Open settings" }));

      const dialog = screen.getByRole("dialog", { name: "Delete account" });
      const cancel = screen.getByRole("button", { name: "Keep account" });
      const working = screen.getByRole("button", { name: "Working..." });

      expect(dialog.getAttribute("aria-busy")).toBe("true");
      expect(cancel.hasAttribute("disabled")).toBe(true);
      expect(working.hasAttribute("disabled")).toBe(true);
      expect(document.activeElement).toBe(dialog);

      await user.tab();
      expect(document.activeElement).toBe(dialog);
    });

    it("S7 ConfirmDialog supports a primary confirm button and no description", () => {
      const ref = React.createRef<HTMLDivElement>();
      render(
        <ConfirmDialog
          ref={ref}
          open
          title="Publish changes"
          confirmLabel="Publish"
          confirmVariant="primary"
          onCancel={() => undefined}
          onConfirm={() => undefined}
        />,
      );

      const dialog = screen.getByRole("dialog", { name: "Publish changes" });
      const confirm = screen.getByRole("button", { name: "Publish" });

      expect(ref.current).toBe(dialog);
      expect(dialog.getAttribute("aria-describedby")).toBeNull();
      expect(confirm.className).toBe("tf-button tf-button-primary");
    });
  });

  it("S8.1 building blocks render designed class names and no inline styles", () => {
    const { container } = render(
      <div>
        <Field label="Name" helpText="Your full name." />
        <Select label="Size" options={[{ value: "small", label: "Small" }]} />
        <Button>Save</Button>
        <StatusMessage>Ready.</StatusMessage>
        <ConfirmDialog
          open
          title="Confirm"
          confirmLabel="Yes"
          onCancel={() => undefined}
          onConfirm={() => undefined}
        />
      </div>,
    );

    const styled = Array.from(container.querySelectorAll("[style]"));
    expect(styled).toEqual([]);

    const classed = Array.from(container.querySelectorAll("[class]"));
    for (const element of classed) {
      expect(
        element.className.split(" ").every((name) => name.startsWith("tf-")),
      ).toBe(true);
    }
  });
});
