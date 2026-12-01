import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { HandlerFailure } from "../core/errors";
import { clearRegistry } from "../core/registry";
import { type OptionItem, OptionPicker } from "./OptionPicker";

const options: readonly OptionItem[] = [
  {
    value: "shoulder",
    label: "Shoulder length",
    description: "Sits above the shoulder.",
  },
  {
    value: "mid-back",
    label: "Mid-back",
    description: "Falls to the middle of your back.",
  },
  {
    value: "waist",
    label: "Waist length",
    available: false,
    unavailableReason: "Out of stock",
  },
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

function getRadio(name: string): HTMLInputElement {
  const element = screen.getByRole("radio", { name });

  if (!(element instanceof HTMLInputElement)) {
    throw new Error("Expected a radio input.");
  }

  return element;
}

afterEach(() => {
  cleanup();
  clearRegistry();
  Reflect.deleteProperty(document, "modelContext");
  vi.restoreAllMocks();
});

describe("S6.3 OptionPicker human view", () => {
  it("S6.3 chooses with arrow keys, skips unavailable options and keeps focus on the radio", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    render(
      <OptionPicker
        label="Braids length"
        options={options}
        defaultValue="mid-back"
        onChange={onChange}
      />,
    );

    const midBack = getRadio("Mid-back");
    expect(midBack.checked).toBe(true);

    await user.tab();
    expect(document.activeElement).toBe(midBack);

    await user.keyboard("{ArrowDown}");

    const shoulder = getRadio("Shoulder length");
    await waitFor(() => {
      expect(document.activeElement).toBe(shoulder);
      expect(shoulder.checked).toBe(true);
    });

    expect(getRadio("Waist length").hasAttribute("disabled")).toBe(true);
    expect(onChange).toHaveBeenCalledWith("shoulder");
    expect(screen.getByRole("status").textContent).toContain(
      "Selected Shoulder length for Braids length.",
    );
  });

  it("S7 announces unavailable choices with their reason in text", () => {
    render(<OptionPicker label="Braids length" options={options} />);

    const waist = getRadio("Waist length");
    const reason = screen.getByText("Unavailable: Out of stock");

    expect(waist.hasAttribute("disabled")).toBe(true);
    expect(waist.getAttribute("aria-describedby")?.split(" ")).toContain(
      reason.id,
    );
    expect(screen.getByText("Unavailable: Out of stock")).toBeDefined();
  });

  it("S6.3 supports uncontrolled selection with defaultValue", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    render(
      <OptionPicker
        label="Braids length"
        options={options}
        defaultValue="mid-back"
        onChange={onChange}
      />,
    );

    const midBack = getRadio("Mid-back");
    const shoulder = getRadio("Shoulder length");

    expect(midBack.checked).toBe(true);

    await user.click(shoulder);

    await waitFor(() => {
      expect(shoulder.checked).toBe(true);
      expect(midBack.checked).toBe(false);
    });
    expect(onChange).toHaveBeenCalledWith("shoulder");
  });

  it("S6.3 supports controlled selection and leaves the value to the parent", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    const { rerender } = render(
      <OptionPicker
        label="Braids length"
        options={options}
        value="shoulder"
        onChange={onChange}
      />,
    );

    const midBack = getRadio("Mid-back");
    const shoulder = getRadio("Shoulder length");

    expect(shoulder.checked).toBe(true);

    await user.click(midBack);
    await waitFor(() => {
      expect(onChange).toHaveBeenCalledWith("mid-back");
    });
    expect(midBack.checked).toBe(false);

    rerender(
      <OptionPicker
        label="Braids length"
        options={options}
        value="mid-back"
        onChange={onChange}
      />,
    );

    expect(midBack.checked).toBe(true);
    expect(shoulder.checked).toBe(false);
  });

  it("S6.3 ignores a defaultValue that points to an unavailable option", () => {
    render(
      <OptionPicker
        label="Braids length"
        options={options}
        defaultValue="waist"
      />,
    );

    expect(getRadio("Shoulder length").checked).toBe(false);
    expect(getRadio("Mid-back").checked).toBe(false);
    expect(getRadio("Waist length").checked).toBe(false);
  });

  it("S6.3 shows loading, then success, without moving focus off the radio", async () => {
    const user = userEvent.setup();
    const change = createDeferred<void>();
    const onChange = vi.fn(() => change.promise);

    const { container } = render(
      <OptionPicker
        label="Braids length"
        options={options}
        defaultValue="shoulder"
        onChange={onChange}
      />,
    );

    const midBack = getRadio("Mid-back");
    const shoulder = getRadio("Shoulder length");

    await user.click(midBack);

    expect(screen.getByRole("status").textContent).toContain(
      "Saving choice...",
    );
    expect(
      container.querySelector("fieldset")?.getAttribute("data-tf-state"),
    ).toBe("loading");
    expect(shoulder.checked).toBe(true);
    expect(midBack.checked).toBe(false);
    expect(document.activeElement).toBe(midBack);

    change.resolve();

    await waitFor(() => {
      expect(midBack.checked).toBe(true);
      expect(shoulder.checked).toBe(false);
    });
    expect(document.activeElement).toBe(midBack);
    expect(screen.getByRole("status").textContent).toContain(
      "Selected Mid-back for Braids length.",
    );
  });

  it("S5.6 shows an error and keeps the previous valid radio checked", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn(
      (): HandlerFailure => ({
        ok: false,
        code: "handler_failed",
        message: "Could not save the length.",
      }),
    );

    const { container } = render(
      <OptionPicker
        label="Braids length"
        options={options}
        defaultValue="shoulder"
        onChange={onChange}
      />,
    );

    const midBack = getRadio("Mid-back");
    const shoulder = getRadio("Shoulder length");

    await user.click(midBack);

    await waitFor(() => {
      expect(screen.getByRole("status").textContent).toContain(
        "Could not save the length.",
      );
    });

    expect(shoulder.checked).toBe(true);
    expect(midBack.checked).toBe(false);
    expect(document.activeElement).toBe(midBack);
    expect(
      container.querySelector("fieldset")?.getAttribute("data-tf-state"),
    ).toBe("error");
  });

  it("S6.3 shows no options and the unavailable state when every option is unavailable", () => {
    const { container } = render(
      <OptionPicker
        label="Braids length"
        options={[
          {
            value: "waist",
            label: "Waist length",
            available: false,
            unavailableReason: "Out of stock",
          },
        ]}
      />,
    );

    expect(
      screen.getByText("No options are available right now."),
    ).toBeDefined();
    expect(
      container.querySelector("fieldset")?.getAttribute("data-tf-state"),
    ).toBe("unavailable");
    expect(getRadio("Waist length").hasAttribute("disabled")).toBe(true);
  });

  it("S2.4 disables every radio and shows the disabled state", () => {
    const { container } = render(
      <OptionPicker label="Braids length" options={options} disabled />,
    );

    for (const radio of screen.getAllByRole("radio")) {
      expect(radio.hasAttribute("disabled")).toBe(true);
    }

    expect(
      container.querySelector("fieldset")?.getAttribute("data-tf-state"),
    ).toBe("disabled");
  });

  it("S2.3 works normally for a person when WebMCP is missing", async () => {
    const user = userEvent.setup();

    expect("modelContext" in document).toBe(false);

    render(<OptionPicker label="Braids length" options={options} />);

    await user.click(getRadio("Shoulder length"));

    expect(
      await screen.findByText("Selected Shoulder length for Braids length."),
    ).toBeDefined();
  });

  it("S2.5 server renders without touching the browser", () => {
    const html = renderToString(
      <OptionPicker
        label="Braids length"
        options={options}
        defaultValue="mid-back"
        helpText="Longer lengths add extra sitting time."
      />,
    );

    expect(html).toContain("Braids length");
    expect(html).toContain("Shoulder length");
    expect(html).toContain("Unavailable: Out of stock");
    expect(html).toContain('data-tf-action="choose_option"');
    expect(html).toContain('data-tf-risk="change"');
  });
});
