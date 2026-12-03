import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  type FakeModelContext,
  installFakeModelContext,
} from "../../test/helpers/fake-model-context";
import {
  clearRegistry,
  getRegistryActions,
  type RegistryActionEntry,
  upsertRegistryAction,
} from "../core/registry";
import {
  BookingForm,
  CheckoutButton,
  ConfirmAction,
  OptionPicker,
  SearchBox,
  SignupForm,
} from "../index.js";
import { AgentOverlay } from "../overlay.js";

const services = [{ id: "box-braids", label: "Box braids" }];
const signupFields = [
  { name: "name", type: "name" as const, label: "Your name", required: true },
  {
    name: "email",
    type: "email" as const,
    label: "Email address",
    required: true,
  },
];

const expectedActions = [
  {
    name: "book_appointment",
    description:
      "Books an appointment for Book an appointment on a chosen date and free time. Creates a booking for the named person.",
    risk: "change",
    annotations: "Read only: no. Consequential: no. Untrusted content: no.",
    inputs: [
      "Service ID to book.",
      "Appointment date as YYYY-MM-DD in local time.",
      "Free 24-hour start time as HH:MM, such as 14:00.",
      "Full name of the person attending.",
      "Email address for the booking confirmation.",
    ],
  },
  {
    name: "cancel_booking",
    description: "This cancels the demo booking. This action cannot be undone.",
    risk: "irreversible",
    annotations: "Read only: no. Consequential: yes. Untrusted content: no.",
    inputs: [
      "Must be true to run this permanent action.",
      "Short plain-English reason for running this permanent action (up to 200 characters).",
    ],
  },
  {
    name: "check_availability",
    description:
      "Checks free appointment times on a date for Book an appointment. Changes nothing.",
    risk: "read",
    annotations: "Read only: yes. Consequential: no. Untrusted content: no.",
    inputs: [
      "Service ID to check.",
      "Date to check as YYYY-MM-DD in the site's local time.",
    ],
  },
  {
    name: "choose_option",
    description:
      "Chooses an option for Braids length. Updates the selected choice on the page.",
    risk: "change",
    annotations: "Read only: no. Consequential: no. Untrusted content: no.",
    inputs: ["Option value to select for Braids length."],
  },
  {
    name: "pay",
    description: "Pays ₦25,000.00 (NGN). Moves real money.",
    risk: "money",
    annotations: "Read only: no. Consequential: yes. Untrusted content: no.",
    inputs: ["The person approved this payment."],
  },
  {
    name: "search",
    description:
      "Searches Hairstyles by keyword and optional filters. Changes nothing on the page.",
    risk: "read",
    annotations: "Read only: yes. Consequential: no. Untrusted content: yes.",
    inputs: [
      "Search words to look up.",
      "Optional filter values to narrow results.",
      "Length",
    ],
  },
  {
    name: "submit_form",
    description:
      "Submits the Contact us form on the page. Sends the entered contact or sign-up details.",
    risk: "change",
    annotations: "Read only: no. Consequential: no. Untrusted content: no.",
    inputs: ["Your name.", "Email address (email address)."],
  },
] as const;

function findActionItem(name: string): HTMLElement {
  const heading = screen.getByRole("heading", { name });
  const item = heading.parentElement;

  if (item === null) {
    throw new Error(`The action item for ${name} is missing.`);
  }

  return item;
}

async function openOverlay(): Promise<HTMLElement> {
  const user = userEvent.setup();
  const toggle = await screen.findByRole("button", {
    name: "Developer tools",
  });
  await user.click(toggle);
  return screen.findByRole("region", { name: "Developer overlay" });
}

function renderTestPage(): void {
  render(
    <>
      <BookingForm
        services={services}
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
        label="Braids length"
        options={[{ value: "mid-back", label: "Mid-back" }]}
      />
      <SearchBox
        label="Hairstyles"
        filters={[
          {
            id: "length",
            label: "Length",
            options: [{ value: "long", label: "Long" }],
          },
        ]}
        onSearch={() => []}
      />
      <SignupForm
        label="Contact us"
        fields={signupFields}
        onSubmit={() => ({})}
      />
      <ConfirmAction
        actionName="cancel_booking"
        buttonLabel="Cancel my booking"
        consequence="This cancels the demo booking."
        onConfirm={() => ({})}
      />
      <AgentOverlay enabled />
    </>,
  );
}

async function waitForRegisteredActions(
  modelContext: FakeModelContext,
): Promise<void> {
  await waitFor(async () => {
    expect(await modelContext.getTools()).toHaveLength(7);
  });
  await waitFor(() => {
    const actions = getRegistryActions();
    expect(actions).toHaveLength(7);
    expect(actions.every((action) => action.status === "registered")).toBe(
      true,
    );
  });
}

afterEach(() => {
  cleanup();
  clearRegistry();
  Reflect.deleteProperty(document, "modelContext");
  vi.restoreAllMocks();
});

describe("S9.2 AgentOverlay", () => {
  it("S9.2 renders nothing when disabled", () => {
    render(<AgentOverlay enabled={false} />);

    expect(
      screen.queryByRole("button", { name: "Developer tools" }),
    ).toBeNull();
    expect(
      screen.queryByRole("region", { name: "Developer overlay" }),
    ).toBeNull();
  });

  it("S9.2 renders nothing in production unless allowInProduction is true", async () => {
    const previous = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";

    try {
      const { rerender } = render(<AgentOverlay enabled />);

      expect(
        screen.queryByRole("button", { name: "Developer tools" }),
      ).toBeNull();

      rerender(<AgentOverlay enabled allowInProduction />);

      expect(
        await screen.findByRole("button", { name: "Developer tools" }),
      ).toBeDefined();
    } finally {
      if (previous === undefined) {
        Reflect.deleteProperty(process.env, "NODE_ENV");
      } else {
        process.env.NODE_ENV = previous;
      }
    }
  });

  it("S2.5 renders nothing on the server", () => {
    const html = renderToString(<AgentOverlay enabled />);

    expect(html).toBe("");
  });

  it("S9.2 lists every Twofold action with details, inputs and registered status", async () => {
    const { modelContext } = installFakeModelContext();
    renderTestPage();
    await waitForRegisteredActions(modelContext);
    await modelContext.registerTool({
      name: "outside_tool",
      description: "This tool is not from Twofold.",
      execute: async () => ({ content: [] }),
    });

    await openOverlay();

    expect(
      screen.getByText(
        (content) => content.includes("An action is one job an agent can do"),
        { selector: "p" },
      ),
    ).toBeDefined();
    expect(
      screen.getByRole("heading", { name: "What the risk levels mean" }),
    ).toBeDefined();
    expect(
      screen.getByRole("heading", { name: "If agent support is missing" }),
    ).toBeDefined();
    expect(screen.queryByRole("heading", { name: "outside_tool" })).toBeNull();

    for (const expected of expectedActions) {
      const item = findActionItem(expected.name);
      const text = item.textContent ?? "";

      expect(text).toContain(expected.description);
      expect(text).toContain(`Risk: ${expected.risk}`);
      expect(text).toContain(expected.annotations);
      expect(text).toContain("Status: registered");
      expect(text).toContain("Registered with this browser's agent support.");

      for (const input of expected.inputs) {
        expect(text).toContain(input);
      }
    }
  });

  it("S2.3 shows not supported when the browser has no WebMCP", async () => {
    render(
      <>
        <SearchBox label="Hairstyles" onSearch={() => []} />
        <AgentOverlay enabled />
      </>,
    );

    await waitFor(() => {
      expect(getRegistryActions()[0]?.status).toBe("not supported");
    });

    const panel = await openOverlay();
    const item = findActionItem("search");

    expect(item.textContent).toContain("Status: not supported");
    expect(item.textContent).toContain(
      "This browser does not offer WebMCP, so agents cannot call this action here.",
    );
    expect(panel.textContent).toContain(
      "This browser does not offer WebMCP, so agents cannot call these actions here.",
    );
  });

  it("S9.2 runs a read action and shows the real success and error results", async () => {
    const user = userEvent.setup();
    const onSearch = vi.fn(() => [
      {
        id: "box-braids",
        title: "Box braids",
        summary: "Neat box braids.",
        url: "#services",
      },
    ]);

    render(
      <>
        <SearchBox
          label="Hairstyles"
          filters={[
            {
              id: "length",
              label: "Length",
              options: [{ value: "long", label: "Long" }],
            },
          ]}
          onSearch={onSearch}
        />
        <AgentOverlay enabled />
      </>,
    );

    await waitFor(() => {
      expect(getRegistryActions()).toHaveLength(1);
    });
    await openOverlay();
    const item = findActionItem("search");
    const query = within(item).getByLabelText(/Search words to look up/);
    const button = within(item).getByRole("button", {
      name: "Try as agent",
    });

    await user.type(query, "box");
    await user.click(button);

    await waitFor(() => {
      expect(onSearch).toHaveBeenCalledWith("box", {});
    });
    expect(item.textContent).toContain('"ok": true');
    expect(item.textContent).toContain("Found 1 result for 'box'.");
    expect(item.textContent).toContain('"title": "Box braids"');

    await user.selectOptions(
      within(item).getByRole("combobox", { name: /Length/ }),
      "long",
    );
    await user.click(button);

    await waitFor(() => {
      expect(onSearch).toHaveBeenCalledWith("box", { length: "long" });
    });

    await user.clear(query);
    await user.click(button);

    await waitFor(() => {
      expect(item.textContent).toContain('"code": "invalid_input"');
    });
    expect(item.textContent).toContain(
      "Enter search words and valid filter values.",
    );
  });

  it("S9.2 lists every registry status with a plain explanation", async () => {
    const statuses: readonly {
      readonly name: string;
      readonly status: RegistryActionEntry["status"];
      readonly explanation: string;
    }[] = [
      {
        name: "action_unavailable",
        status: "unavailable",
        explanation:
          "The component says this action is not available right now.",
      },
      {
        name: "action_disabled",
        status: "disabled",
        explanation: "The developer disabled this action.",
      },
      {
        name: "action_name_used",
        status: "name already used",
        explanation: "Another action on this page is using this name.",
      },
      {
        name: "invalid name",
        status: "invalid name",
        explanation: "The action name is not allowed.",
      },
      {
        name: "invalid_setup",
        status: "invalid setup",
        explanation: "The component setup is not valid.",
      },
    ];

    for (const entry of statuses) {
      upsertRegistryAction({
        id: `status-${entry.status}`,
        name: entry.name,
        description: "A status test action.",
        risk: "change",
        fields: [],
        inputSchema: {
          type: "object",
          properties: {
            value: {
              type: "string",
              description: "",
            },
          },
        },
        annotations: { readOnlyHint: false },
        status: entry.status,
        run: async () => ({
          ok: true,
          summary: "Ran the status action.",
          data: {},
        }),
      });
    }

    render(<AgentOverlay enabled />);
    await openOverlay();

    for (const entry of statuses) {
      const item = findActionItem(entry.name);
      expect(item.textContent).toContain(`Status: ${entry.status}`);
      expect(item.textContent).toContain(entry.explanation);
      expect(item.textContent).toContain("value (value)");
    }
  });

  it("S9.2 shows the empty panel and the toggle closes it", async () => {
    const user = userEvent.setup();

    render(<AgentOverlay enabled />);

    const toggle = await screen.findByRole("button", {
      name: "Developer tools",
    });
    await user.click(toggle);
    expect(
      screen.getByText("No Twofold actions are on this page yet."),
    ).toBeDefined();

    await user.click(toggle);
    await waitFor(() => {
      expect(
        screen.queryByRole("region", { name: "Developer overlay" }),
      ).toBeNull();
    });
  });

  it("S9.2 reports a failed overlay run and falls back without a handler name", async () => {
    const user = userEvent.setup();
    const action: RegistryActionEntry = {
      id: "failed-action",
      name: "failed_action",
      description: "Fails on purpose.",
      risk: "money",
      fields: [],
      inputSchema: {
        type: "object",
        properties: {},
      },
      annotations: {
        readOnlyHint: false,
        consequentialHint: true,
      },
      status: "registered",
      run: async () => {
        throw new Error("Secret overlay failure.");
      },
    };
    upsertRegistryAction(action);

    render(<AgentOverlay enabled />);
    await openOverlay();
    const item = findActionItem("failed_action");

    await user.click(
      within(item).getByRole("button", { name: "Try as agent" }),
    );
    await user.click(
      within(item).getByRole("button", {
        name: "Yes, call your real handler",
      }),
    );

    await waitFor(() => {
      expect(item.textContent).toContain("The action could not run.");
    });
    expect(item.textContent).not.toContain("Secret overlay failure.");
  });

  it("S9.2 asks for a second click before money and irreversible actions", async () => {
    const user = userEvent.setup();
    const onPay = vi.fn(() => ({ reference: "PAY-1" }));
    const onConfirm = vi.fn(() => ({ message: "Cancelled." }));

    render(
      <>
        <CheckoutButton amount={2500000} currency="NGN" onPay={onPay} />
        <ConfirmAction
          actionName="cancel_booking"
          buttonLabel="Cancel my booking"
          consequence="This cancels the demo booking."
          onConfirm={onConfirm}
        />
        <AgentOverlay enabled />
      </>,
    );

    await waitFor(() => {
      expect(getRegistryActions()).toHaveLength(2);
    });
    await openOverlay();

    const payItem = findActionItem("pay");
    await user.click(
      within(payItem).getByRole("button", { name: "Try as agent" }),
    );

    expect(
      within(payItem).getByText("This calls your real handler on the page."),
    ).toBeDefined();
    const payCancel = within(payItem).getByRole("button", {
      name: "Cancel",
    });
    expect(document.activeElement).toBe(payCancel);
    expect(onPay).not.toHaveBeenCalled();

    await user.click(payCancel);
    expect(document.activeElement).toBe(
      within(payItem).getByRole("button", { name: "Try as agent" }),
    );

    await user.click(
      within(payItem).getByRole("checkbox", { name: /approved/i }),
    );
    await user.click(
      within(payItem).getByRole("button", { name: "Try as agent" }),
    );
    await user.click(
      within(payItem).getByRole("button", {
        name: "Yes, call your real onPay",
      }),
    );

    await waitFor(() => {
      expect(payItem.textContent).toContain('"ok": true');
    });
    expect(onPay).toHaveBeenCalledTimes(1);

    const confirmItem = findActionItem("cancel_booking");
    await user.click(
      within(confirmItem).getByRole("checkbox", {
        name: /Must be true/,
      }),
    );
    await user.type(
      within(confirmItem).getByLabelText(/Short plain-English reason/),
      "Ada asked.",
    );
    await user.click(
      within(confirmItem).getByRole("button", { name: "Try as agent" }),
    );

    expect(
      within(confirmItem).getByText(
        "This calls your real handler on the page.",
      ),
    ).toBeDefined();
    expect(onConfirm).not.toHaveBeenCalled();

    await user.click(
      within(confirmItem).getByRole("button", {
        name: "Yes, call your real onConfirm",
      }),
    );

    await waitFor(() => {
      expect(confirmItem.textContent).toContain('"ok": true');
    });
    expect(onConfirm).toHaveBeenCalledWith({ reason: "Ada asked." });
  });

  it("S7 opens, moves, runs and closes with the keyboard", async () => {
    const user = userEvent.setup();
    const action: RegistryActionEntry = {
      id: "keyboard-action",
      name: "test_action",
      description: "Runs a keyboard test.",
      risk: "change",
      fields: [],
      inputSchema: {
        type: "object",
        properties: {
          query: {
            type: "string",
            description: "Query.",
          },
        },
        required: ["query"],
      },
      annotations: { readOnlyHint: false },
      status: "registered",
      handlerName: "onTest",
      run: async (rawInput) => ({
        ok: true,
        summary: "Ran the test action.",
        data: { input: rawInput },
      }),
    };
    upsertRegistryAction(action);

    render(<AgentOverlay enabled />);

    const toggle = await screen.findByRole("button", {
      name: "Developer tools",
    });
    await user.tab();
    expect(document.activeElement).toBe(toggle);
    await user.keyboard("{Enter}");

    const panel = await screen.findByRole("region", {
      name: "Developer overlay",
    });
    await waitFor(() => {
      expect(document.activeElement).toBe(panel);
    });

    await user.tab();
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: "Close developer overlay" }),
    );

    await user.tab();
    const query = screen.getByLabelText(/Query/);
    expect(document.activeElement).toBe(query);
    await user.keyboard("hello");

    await user.tab();
    const tryButton = screen.getByRole("button", { name: "Try as agent" });
    expect(document.activeElement).toBe(tryButton);
    await user.keyboard("{Enter}");

    await waitFor(() => {
      expect(screen.getByRole("region").textContent).toContain(
        "Ran the test action.",
      );
    });

    await user.keyboard("{Escape}");
    await waitFor(() => {
      expect(
        screen.queryByRole("region", { name: "Developer overlay" }),
      ).toBeNull();
    });
    expect(document.activeElement).toBe(toggle);
  });
});
