import { readdir, readFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { ERROR_CODES } from "../core/errors";
import { clearRegistry, getRegistryActions } from "../core/registry";
import {
  BookingForm,
  CheckoutButton,
  ConfirmAction,
  OptionPicker,
  SearchBox,
  SignupForm,
} from "../index.js";

const RISK_STATES: ReadonlySet<string> = new Set([
  "idle",
  "loading",
  "success",
  "error",
  "disabled",
  "unavailable",
]);

async function collectSourceFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    const path = join(directory, entry.name);

    if (entry.isDirectory()) {
      files.push(...(await collectSourceFiles(path)));
      continue;
    }

    if (
      /\.(ts|tsx)$/.test(entry.name) &&
      !/\.test\.(ts|tsx)$/.test(entry.name)
    ) {
      files.push(path);
    }
  }

  return files;
}

async function sourceFiles(): Promise<readonly string[]> {
  return collectSourceFiles(join(process.cwd(), "src"));
}

afterEach(() => {
  cleanup();
  clearRegistry();
  Reflect.deleteProperty(document, "modelContext");
});

describe("S4.1, S4.4 and S8.1 shared component contract", () => {
  it("S4.1 and S4.4 registers every action at its designed risk and renders fallback attributes", async () => {
    const { container } = render(
      <div>
        <BookingForm
          services={[{ id: "box-braids", label: "Box braids" }]}
          defaultService="box-braids"
          defaultDate="2026-12-05"
          getSlots={() => ["09:00"]}
          onBook={() => ({ reference: "BK-1" })}
        />
        <CheckoutButton
          amount={2500000}
          currency="NGN"
          onPay={() => ({ reference: "PAY-1" })}
        />
        <OptionPicker
          label="Length"
          options={[{ value: "short", label: "Short" }]}
        />
        <SearchBox label="Styles" onSearch={() => []} />
        <SignupForm
          label="Contact"
          fields={[
            {
              name: "email",
              type: "email",
              label: "Email",
              required: true,
            },
          ]}
          onSubmit={() => ({})}
        />
        <ConfirmAction
          actionName="cancel_booking"
          buttonLabel="Cancel booking"
          consequence="This cancels the booking."
          onConfirm={() => ({})}
        />
      </div>,
    );

    await waitFor(() => {
      expect(getRegistryActions()).toHaveLength(7);
    });

    expect(
      Object.fromEntries(
        getRegistryActions().map((action) => [action.name, action.risk]),
      ),
    ).toEqual({
      check_availability: "read",
      book_appointment: "change",
      pay: "money",
      choose_option: "change",
      search: "read",
      submit_form: "change",
      cancel_booking: "irreversible",
    });

    const expected = new Map<string, string>([
      ["check_availability", "read"],
      ["book_appointment", "change"],
      ["pay", "money"],
      ["choose_option", "change"],
      ["search", "read"],
      ["submit_form", "change"],
      ["cancel_booking", "irreversible"],
    ]);
    const marked = Array.from(
      container.querySelectorAll<HTMLElement>("[data-tf-action]"),
    );

    for (const [actionName, risk] of expected) {
      const matches = marked.filter(
        (element) => element.getAttribute("data-tf-action") === actionName,
      );

      expect(matches, `${actionName} fallback element`).toHaveLength(1);
      const element = matches[0];

      if (element === undefined) {
        throw new Error(`Missing fallback element for ${actionName}.`);
      }

      expect(element.getAttribute("data-tf-risk")).toBe(risk);
      expect(RISK_STATES.has(element.getAttribute("data-tf-state") ?? "")).toBe(
        true,
      );
    }
  });

  it("S8.1 BookingForm renders its designed class names", async () => {
    const { container } = render(
      <BookingForm
        services={[
          { id: "box-braids", label: "Box braids" },
          {
            id: "waist",
            label: "Waist length",
            available: false,
            unavailableReason: "Fully booked this week",
          },
        ]}
        defaultService="box-braids"
        defaultDate="2026-12-05"
        getSlots={() => ["09:00"]}
        onBook={() => ({ reference: "BK-1" })}
      />,
    );

    await screen.findByRole("radio", { name: "09:00" });

    for (const selector of [
      ".tf-booking-form",
      ".tf-booking-availability",
      ".tf-booking-slots",
      ".tf-booking-customer",
      ".tf-legend",
      ".tf-radio-row",
      ".tf-radio",
      ".tf-unavailable-note",
    ]) {
      expect(container.querySelector(selector), selector).not.toBeNull();
    }

    expect(
      container
        .querySelector(".tf-booking-form")
        ?.classList.contains("tf-root"),
    ).toBe(true);
  });

  it("S8.1 CheckoutButton renders its designed class names", () => {
    const { container } = render(
      <CheckoutButton
        amount={2500000}
        currency="NGN"
        onPay={() => ({ reference: "PAY-1" })}
      />,
    );

    for (const selector of [".tf-checkout", ".tf-checkout-amount"]) {
      expect(container.querySelector(selector), selector).not.toBeNull();
    }
    expect(
      container.querySelector(".tf-checkout")?.classList.contains("tf-root"),
    ).toBe(true);
  });

  it("S8.1 OptionPicker renders its designed class names", () => {
    const { container } = render(
      <OptionPicker
        label="Length"
        options={[
          {
            value: "short",
            label: "Short",
            description: "Sits above the shoulder.",
          },
          {
            value: "waist",
            label: "Waist",
            available: false,
            unavailableReason: "Fully booked this week",
          },
        ]}
      />,
    );

    for (const selector of [
      ".tf-option-picker",
      ".tf-option-list",
      ".tf-option-item",
      ".tf-option-item-unavailable",
      ".tf-option-description",
      ".tf-option-reason",
      ".tf-radio",
    ]) {
      expect(container.querySelector(selector), selector).not.toBeNull();
    }
    expect(
      container
        .querySelector(".tf-option-picker")
        ?.classList.contains("tf-root"),
    ).toBe(true);
  });

  it("S8.1 SearchBox renders its designed class names", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <SearchBox
        label="Styles"
        filters={[
          {
            id: "length",
            label: "Length",
            options: [{ value: "short", label: "Short" }],
          },
        ]}
        onSearch={() => [
          {
            id: "safe",
            title: "Safe style",
            summary: "A safe result.",
            url: "https://example.com/style",
          },
          {
            id: "unsafe",
            title: "Unsafe style",
            summary: "An unsafe result.",
            url: "javascript:alert(1)",
          },
        ]}
      />,
    );

    await user.type(screen.getByRole("searchbox", { name: "Styles" }), "style");
    await user.click(screen.getByRole("button", { name: "Search" }));
    await screen.findByRole("link", { name: "Safe style" });

    for (const selector of [
      ".tf-search",
      ".tf-search-form",
      ".tf-search-controls",
      ".tf-search-filters",
      ".tf-search-results",
      ".tf-search-result-item",
      ".tf-search-result-title",
      ".tf-search-result-link",
      ".tf-search-result-url",
      ".tf-search-result-summary",
    ]) {
      expect(container.querySelector(selector), selector).not.toBeNull();
    }
    expect(
      container.querySelector(".tf-search")?.classList.contains("tf-root"),
    ).toBe(true);
  });

  it("S8.1 SignupForm renders its designed class names", () => {
    const { container } = render(
      <SignupForm
        label="Contact"
        fields={[
          {
            name: "message",
            type: "message",
            label: "Message",
            required: true,
          },
          {
            name: "updates",
            type: "checkbox",
            label: "Send me style tips",
            consent: true,
          },
        ]}
        onSubmit={() => ({})}
      />,
    );

    for (const selector of [
      ".tf-signup-form",
      ".tf-signup-fields",
      ".tf-heading",
      ".tf-textarea",
      ".tf-checkbox-row",
      ".tf-checkbox",
    ]) {
      expect(container.querySelector(selector), selector).not.toBeNull();
    }
    expect(
      container.querySelector(".tf-signup-form")?.classList.contains("tf-root"),
    ).toBe(true);
  });

  it("S8.1 ConfirmAction renders its designed class names", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <ConfirmAction
        actionName="cancel_booking"
        buttonLabel="Cancel booking"
        consequence="This cancels the booking."
        onConfirm={() => ({})}
      />,
    );

    expect(container.querySelector(".tf-confirm-action")).not.toBeNull();
    expect(container.querySelector(".tf-button-danger")).not.toBeNull();
    expect(
      container
        .querySelector(".tf-confirm-action")
        ?.classList.contains("tf-root"),
    ).toBe(true);

    await user.click(screen.getByRole("button", { name: "Cancel booking" }));
    await screen.findByRole("dialog");

    for (const selector of [
      ".tf-dialog-backdrop",
      ".tf-dialog",
      ".tf-dialog-title",
      ".tf-dialog-body",
      ".tf-dialog-actions",
    ]) {
      expect(container.querySelector(selector), selector).not.toBeNull();
    }
  });
});

describe("S2.2, S3 and S5.3 source checks", () => {
  it("S2.2 no non-test file under src reads document.modelContext directly", async () => {
    const offenders: string[] = [];

    for (const file of await sourceFiles()) {
      const text = await readFile(file, "utf8");
      if (text.includes("document.modelContext")) {
        offenders.push(relative(process.cwd(), file));
      }
    }

    expect(offenders).toEqual([]);
  });

  it("S3 no non-test file under src makes a network request", async () => {
    const offenders: string[] = [];
    const networkPattern =
      /\bfetch\s*\(|XMLHttpRequest|\bWebSocket\b|\bEventSource\b|\bsendBeacon\b/;

    for (const file of await sourceFiles()) {
      const text = await readFile(file, "utf8");
      if (networkPattern.test(text)) {
        offenders.push(relative(process.cwd(), file));
      }
    }

    expect(offenders).toEqual([]);
  });

  it("S5.3 every statically built error code is in the stable list", async () => {
    const used = new Set<string>();

    for (const file of await sourceFiles()) {
      const text = await readFile(file, "utf8");
      for (const match of text.matchAll(/buildErrorResult\(\s*"([a-z_]+)"/g)) {
        const code = match[1];
        if (code !== undefined) {
          used.add(code);
        }
      }
    }

    const stable = new Set<string>(ERROR_CODES);
    expect([...used].filter((code) => !stable.has(code))).toEqual([]);
    expect(used.size).toBeGreaterThan(0);
  });
});
