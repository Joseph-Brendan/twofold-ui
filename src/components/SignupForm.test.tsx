import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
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

afterEach(() => {
  cleanup();
  clearRegistry();
  Reflect.deleteProperty(document, "modelContext");
  vi.restoreAllMocks();
});

describe("S6.5 SignupForm human view", () => {
  it("S6.5 fills and submits with the keyboard, shows loading and announces success", async () => {
    const user = userEvent.setup();
    const submission = createDeferred<{ readonly message: string }>();
    const onSubmit = vi.fn(() => submission.promise);
    const onResult = vi.fn();

    const { container } = render(
      <SignupForm
        label="Contact us"
        submitLabel="Send message"
        fields={fields}
        onSubmit={onSubmit}
        onResult={onResult}
      />,
    );

    const name = screen.getByRole("textbox", { name: "Your name" });
    const email = screen.getByRole("textbox", { name: "Email address" });
    const phone = screen.getByRole("textbox", { name: "Phone number" });
    const message = screen.getByRole("textbox", { name: "Message" });
    const updates = screen.getByRole("checkbox", {
      name: /Send me style tips/,
    });
    const submit = screen.getByRole("button", { name: "Send message" });

    expect(
      screen.getByText("Optional. Only you can tick this box."),
    ).toBeDefined();

    await user.tab();
    expect(document.activeElement).toBe(name);
    await user.keyboard("Ada Obi");

    await user.tab();
    expect(document.activeElement).toBe(email);
    await user.keyboard("ada@example.com");

    await user.tab();
    expect(document.activeElement).toBe(phone);
    await user.keyboard("0803 123 4567");

    await user.tab();
    expect(document.activeElement).toBe(message);
    await user.keyboard("I would like box braids.");

    await user.tab();
    expect(document.activeElement).toBe(updates);
    await user.keyboard(" ");

    await user.tab();
    expect(document.activeElement).toBe(submit);
    await user.keyboard("{Enter}");

    const loadingButton = await screen.findByRole("button", {
      name: "Submitting...",
    });
    expect(loadingButton.hasAttribute("disabled")).toBe(true);
    expect(screen.getByRole("status").textContent).toContain("Submitting...");
    expect(container.querySelector("form")?.getAttribute("data-tf-state")).toBe(
      "loading",
    );

    await act(async () => {
      submission.resolve({ message: "Thank you, Ada." });
    });

    const status = screen.getByRole("status");
    await waitFor(() => {
      expect(status.textContent).toContain("Thank you, Ada.");
    });
    expect(document.activeElement).toBe(status);
    expect(onSubmit).toHaveBeenCalledWith({
      name: "Ada Obi",
      email: "ada@example.com",
      phone: "+2348031234567",
      message: "I would like box braids.",
      updates: true,
    });
    expect(onResult).toHaveBeenCalledWith(
      expect.objectContaining({
        ok: true,
        summary: "Thank you, Ada.",
        data: {
          submitted: true,
          values: {
            name: "Ada Obi",
            email: "ada@example.com",
            phone: "+2348031234567",
            message: "I would like box braids.",
            updates: true,
          },
        },
      }),
    );
    expect(container.querySelector("form")?.getAttribute("data-tf-state")).toBe(
      "success",
    );
  });

  it("S5.3 shows every field error next to its field and focuses the first one", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn(() => ({ message: "Saved." }));
    const requiredConsentFields: readonly SignupField[] = [
      ...fields.slice(0, 4),
      {
        name: "privacy",
        type: "checkbox",
        label: "I agree to the privacy notice",
        required: true,
        consent: true,
      },
    ];

    render(
      <SignupForm
        label="Contact us"
        submitLabel="Send message"
        fields={requiredConsentFields}
        onSubmit={onSubmit}
      />,
    );

    const name = screen.getByRole("textbox", { name: "Your name" });
    const email = screen.getByRole("textbox", { name: "Email address" });
    const phone = screen.getByRole("textbox", { name: "Phone number" });
    const message = screen.getByRole("textbox", { name: "Message" });
    const consent = screen.getByRole("checkbox", {
      name: "I agree to the privacy notice",
    });

    await user.click(screen.getByRole("button", { name: "Send message" }));

    const nameError = await screen.findByText("Enter your name.", {
      selector: ".tf-field-error",
    });
    const emailError = screen.getByText(
      "Enter an email address such as ada@example.com.",
      { selector: ".tf-field-error" },
    );
    const phoneError = screen.getByText(
      "Enter a phone number like 0803 123 4567 or +234 803 123 4567.",
      { selector: ".tf-field-error" },
    );
    const messageError = screen.getByText("Enter your message.", {
      selector: ".tf-field-error",
    });
    const consentError = screen.getByText(
      "Tick 'I agree to the privacy notice' to continue.",
      { selector: ".tf-field-error" },
    );

    for (const [field, error] of [
      [name, nameError],
      [email, emailError],
      [phone, phoneError],
      [message, messageError],
      [consent, consentError],
    ] as const) {
      expect(field.getAttribute("aria-invalid")).toBe("true");
      expect(field.getAttribute("aria-describedby")?.split(" ")).toContain(
        error.id,
      );
    }

    const status = screen.getByRole("status");
    expect(status.textContent).toContain(
      "Some form fields are missing or invalid.",
    );
    expect(status.textContent).toContain(
      "Enter a phone number like 0803 123 4567 or +234 803 123 4567.",
    );
    expect(status.textContent).toContain(
      "Tick 'I agree to the privacy notice' to continue.",
    );
    expect(onSubmit).not.toHaveBeenCalled();

    await waitFor(() => {
      expect(document.activeElement).toBe(name);
    });
  });

  it("S6.5 accepts every listed Nigerian phone format and stores one format", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn(() => ({ message: "Saved." }));
    const formats = [
      "0803 123 4567",
      "08031234567",
      "+234 803 123 4567",
      "+2348031234567",
      "0803-123-4567",
      "(0803) 123 4567",
      "+234-803-123-4567",
      "+234 (803) 123 4567",
    ];

    render(
      <SignupForm
        label="Contact us"
        fields={phoneFields}
        onSubmit={onSubmit}
      />,
    );

    const phone = screen.getByRole("textbox", { name: "Phone number" });
    const submit = screen.getByRole("button", { name: "Submit" });

    for (const [index, format] of formats.entries()) {
      if (index > 0) {
        await user.clear(phone);
      }
      await user.type(phone, format);
      await user.click(submit);

      await waitFor(() => {
        expect(onSubmit).toHaveBeenCalledTimes(index + 1);
      });
      expect(onSubmit).toHaveBeenNthCalledWith(index + 1, {
        phone: "+2348031234567",
      });
    }
  });

  it("S6.5 accepts a different country through phoneCountry", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn(() => ({ message: "Saved." }));
    const country = {
      dialCode: "44",
      trunkPrefix: "0",
      nationalDigits: 10,
      example: "020 7946 0958",
    };

    render(
      <SignupForm
        label="Contact us"
        fields={phoneFields}
        phoneCountry={country}
        onSubmit={onSubmit}
      />,
    );

    expect(screen.getByText("Example: 020 7946 0958")).toBeDefined();
    const phone = screen.getByRole("textbox", { name: "Phone number" });
    const submit = screen.getByRole("button", { name: "Submit" });

    await user.type(phone, "02079460958");
    await user.click(submit);
    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith({ phone: "+442079460958" });
    });

    await user.clear(phone);
    await user.type(phone, "12345");
    await user.click(submit);

    expect(
      await screen.findByText(
        "Enter a phone number like 020 7946 0958 or +44 20 7946 0958.",
        { selector: ".tf-field-error" },
      ),
    ).toBeDefined();
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("S6.5 shows optional help text and uses the default success sentence", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn(() => ({ message: "   " }));

    render(
      <SignupForm
        label="Contact us"
        fields={[
          ...phoneFields,
          {
            name: "company",
            type: "name",
            label: "Company",
            helpText: "Your workplace.",
          },
          {
            name: "subscribe",
            type: "checkbox",
            label: "Subscribe to news",
          },
        ]}
        onSubmit={onSubmit}
      />,
    );

    expect(screen.getByText("Your workplace.")).toBeDefined();
    expect(screen.getByRole("textbox", { name: /Company/ })).toBeDefined();

    await user.type(
      screen.getByRole("textbox", { name: "Phone number" }),
      "0803 123 4567",
    );
    await user.click(screen.getByRole("button", { name: "Submit" }));

    await screen.findByText("Thank you. Your details have been sent.");
    expect(onSubmit).toHaveBeenCalledWith({
      phone: "+2348031234567",
      subscribe: false,
    });
  });

  it("S6.5 explains the expected phone format next to the field", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn(() => ({ message: "Saved." }));

    render(
      <SignupForm
        label="Contact us"
        fields={phoneFields}
        onSubmit={onSubmit}
      />,
    );

    const phone = screen.getByRole("textbox", { name: "Phone number" });
    await user.type(phone, "12345");
    await user.click(screen.getByRole("button", { name: "Submit" }));

    const error = await screen.findByText(
      "Enter a phone number like 0803 123 4567 or +234 803 123 4567.",
      { selector: ".tf-field-error" },
    );
    expect(phone.getAttribute("aria-invalid")).toBe("true");
    expect(phone.getAttribute("aria-describedby")?.split(" ")).toContain(
      error.id,
    );
    expect(onSubmit).not.toHaveBeenCalled();

    await waitFor(() => {
      expect(document.activeElement).toBe(phone);
    });
  });

  it("S6.5 shows a safe error without leaking a thrown message", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn((): SignupHandlerResult => {
      throw new Error("SECRET_SIGNUP_DETAILS");
    });

    render(
      <SignupForm
        label="Contact us"
        fields={phoneFields}
        onSubmit={onSubmit}
      />,
    );

    await user.type(
      screen.getByRole("textbox", { name: "Phone number" }),
      "0803 123 4567",
    );
    await user.click(screen.getByRole("button", { name: "Submit" }));

    const status = screen.getByRole("status");
    await waitFor(() => {
      expect(status.textContent).toContain(
        "Could not submit Contact us right now.",
      );
    });
    expect(status.textContent).not.toContain("SECRET_SIGNUP_DETAILS");
    expect(document.activeElement).toBe(status);
  });

  it("S6.5 returns to idle after an edit and reports an exact duplicate", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn(() => ({ message: "Saved." }));

    const { container } = render(
      <SignupForm
        label="Contact us"
        fields={phoneFields}
        onSubmit={onSubmit}
      />,
    );

    const phone = screen.getByRole("textbox", { name: "Phone number" });
    const submit = screen.getByRole("button", { name: "Submit" });

    await user.type(phone, "0803 123 4567");
    await user.click(submit);
    await screen.findByText("Saved.");

    await user.click(submit);
    expect(
      await screen.findByText("This Contact us form was already submitted."),
    ).toBeDefined();
    expect(onSubmit).toHaveBeenCalledTimes(1);

    await user.type(phone, "1");
    expect(container.querySelector("form")?.getAttribute("data-tf-state")).toBe(
      "idle",
    );
    expect(
      screen.queryByText("This Contact us form was already submitted."),
    ).toBeNull();
  });

  it("S6.5 submits without WebMCP and passes an optional consent box as left", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn(() => ({ message: "Saved." }));
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);

    expect("modelContext" in document).toBe(false);

    render(
      <SignupForm
        label="Contact us"
        fields={[
          ...phoneFields,
          {
            name: "updates",
            type: "checkbox",
            label: "Send me style tips",
            consent: true,
          },
        ]}
        onSubmit={onSubmit}
      />,
    );

    await user.type(
      screen.getByRole("textbox", { name: "Phone number" }),
      "0803 123 4567",
    );
    await user.click(screen.getByRole("button", { name: "Submit" }));

    await screen.findByText("Saved.");
    expect(onSubmit).toHaveBeenCalledWith({
      phone: "+2348031234567",
      updates: false,
    });
    expect(consoleError).not.toHaveBeenCalled();
  });

  it("S2.4 disables every field and the submit button", () => {
    const { container } = render(
      <SignupForm
        label="Contact us"
        fields={fields}
        onSubmit={() => ({ message: "Saved." })}
        disabled
      />,
    );

    for (const control of [
      screen.getByRole("textbox", { name: "Your name" }),
      screen.getByRole("textbox", { name: "Email address" }),
      screen.getByRole("textbox", { name: "Phone number" }),
      screen.getByRole("textbox", { name: "Message" }),
      screen.getByRole("checkbox", { name: /Send me style tips/ }),
      screen.getByRole("button", { name: "Submit" }),
    ]) {
      expect(control.hasAttribute("disabled")).toBe(true);
    }

    expect(container.querySelector("form")?.getAttribute("data-tf-state")).toBe(
      "disabled",
    );
  });

  it("S6.5 shows the unavailable state when the form has no fields", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    const { container } = render(
      <SignupForm
        label="Contact us"
        fields={[]}
        onSubmit={() => ({ message: "Saved." })}
      />,
    );

    expect(
      screen.getByText("This form is not available right now."),
    ).toBeDefined();
    expect(
      screen.getByRole("button", { name: "Submit" }).hasAttribute("disabled"),
    ).toBe(true);
    expect(container.querySelector("form")?.getAttribute("data-tf-state")).toBe(
      "unavailable",
    );
  });

  it("S2.5 server renders the form, fields and fallback attributes", () => {
    const html = renderToString(
      <SignupForm
        label="Contact us"
        submitLabel="Send message"
        fields={fields}
        onSubmit={() => ({ message: "Saved." })}
      />,
    );

    expect(html).toContain("tf-signup-form");
    expect(html).toContain("Contact us");
    expect(html).toContain('data-tf-action="submit_form"');
    expect(html).toContain('data-tf-risk="change"');
    expect(html).toContain('type="tel"');
    expect(html).toContain("<textarea");
    expect(html).toContain('type="checkbox"');
    expect(html).toContain("Send message");
  });
});
