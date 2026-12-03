import { expect, type Page, test } from "@playwright/test";

const BASE_DATE = "2026-12-05";

interface ToolInfo {
  readonly name: string;
  readonly description: string;
  readonly readOnlyHint: boolean | undefined;
  readonly consequentialHint: boolean | undefined;
  readonly untrustedContentHint: boolean | undefined;
  readonly inputSchema: object | undefined;
}

interface ToolCall {
  readonly isError: boolean;
  readonly result: unknown;
}

async function readTools(page: Page): Promise<readonly ToolInfo[]> {
  return page.evaluate(async () => {
    const context = document.modelContext;

    if (context === undefined) {
      return [];
    }

    const tools = await context.getTools();

    return tools.map((tool) => ({
      name: tool.name,
      description: tool.description,
      readOnlyHint: tool.annotations?.readOnlyHint,
      consequentialHint: tool.annotations?.consequentialHint,
      untrustedContentHint: tool.annotations?.untrustedContentHint,
      inputSchema: tool.inputSchema,
    }));
  });
}

async function callTool(
  page: Page,
  name: string,
  input: Record<string, unknown>,
): Promise<ToolCall> {
  return page.evaluate(
    async ({ toolName, toolInput }) => {
      const context = document.modelContext;

      if (context === undefined) {
        throw new Error("WebMCP is not available.");
      }

      const tools = await context.getTools();
      const tool = tools.find((item) => item.name === toolName);

      if (tool === undefined) {
        throw new Error(`The tool ${toolName} is missing.`);
      }

      const raw = await context.executeTool(tool, toolInput);
      const envelope: unknown = JSON.parse(raw);

      if (typeof envelope !== "object" || envelope === null) {
        throw new Error("The tool returned an unexpected envelope.");
      }

      const content: unknown = Reflect.get(envelope, "content");

      if (!Array.isArray(content) || content.length === 0) {
        throw new Error("The tool returned no content.");
      }

      const first: unknown = content[0];

      if (typeof first !== "object" || first === null) {
        throw new Error("The tool returned an unexpected content item.");
      }

      const text: unknown = Reflect.get(first, "text");

      if (typeof text !== "string") {
        throw new Error("The tool returned no text.");
      }

      const result: unknown = JSON.parse(text);

      return {
        isError: Reflect.get(envelope, "isError") === true,
        result,
      };
    },
    { toolName: name, toolInput: input },
  );
}

test("S6.1, S6.2, S6.3, S6.4, S6.5 and S6.6 WebMCP lists all example actions and runs them as an agent", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByRole("radio", { name: "09:00" })).toBeVisible();

  await expect
    .poll(
      () => page.evaluate(() => typeof document.modelContext !== "undefined"),
      { timeout: 10000 },
    )
    .toBe(true);

  await expect
    .poll(
      async () => {
        const tools = await readTools(page);
        return tools.map((tool) => tool.name).sort();
      },
      { timeout: 10000 },
    )
    .toEqual([
      "book_appointment",
      "cancel_booking",
      "check_availability",
      "choose_option",
      "pay",
      "search",
      "submit_form",
    ]);

  const tools = await readTools(page);
  const checkTool = tools.find((tool) => tool.name === "check_availability");
  const bookTool = tools.find((tool) => tool.name === "book_appointment");
  const cancelTool = tools.find((tool) => tool.name === "cancel_booking");
  const chooseTool = tools.find((tool) => tool.name === "choose_option");
  const payTool = tools.find((tool) => tool.name === "pay");
  const searchTool = tools.find((tool) => tool.name === "search");
  const submitTool = tools.find((tool) => tool.name === "submit_form");

  expect(checkTool).toMatchObject({
    name: "check_availability",
    readOnlyHint: true,
  });
  expect(bookTool).toMatchObject({
    name: "book_appointment",
    readOnlyHint: false,
  });
  expect(cancelTool).toMatchObject({
    name: "cancel_booking",
    description:
      "This cancels Ada Obi's demo appointment on 5 December 2026 at 12:00. This action cannot be undone.",
    readOnlyHint: false,
    consequentialHint: true,
  });
  expect(cancelTool?.inputSchema).toMatchObject({
    type: "object",
    properties: {
      confirm: {
        type: "boolean",
        description: "Must be true to run this permanent action.",
      },
      reason: {
        type: "string",
        description:
          "Short plain-English reason for running this permanent action (up to 200 characters).",
      },
    },
    required: ["confirm", "reason"],
  });
  expect(chooseTool).toMatchObject({
    name: "choose_option",
    description:
      "Chooses an option for Braids length. Updates the selected choice on the page.",
    readOnlyHint: false,
  });
  expect(chooseTool?.inputSchema).toMatchObject({
    type: "object",
    properties: {
      value: {
        type: "string",
        description: "Option value to select for Braids length.",
        enum: ["shoulder", "mid-back"],
      },
    },
    required: ["value"],
  });
  expect(JSON.stringify(chooseTool?.inputSchema)).not.toContain("waist");
  expect(searchTool).toMatchObject({
    name: "search",
    description:
      "Searches Hairstyles by keyword and optional filters. Changes nothing on the page.",
    readOnlyHint: true,
    untrustedContentHint: true,
  });
  expect(searchTool?.inputSchema).toMatchObject({
    type: "object",
    properties: {
      query: {
        type: "string",
        description: "Search words to look up.",
      },
      filters: {
        type: "object",
        description: "Optional filter values to narrow results.",
        properties: {
          length: {
            type: "string",
            description: "Length",
            enum: ["short", "medium", "long"],
          },
        },
      },
    },
    required: ["query"],
  });
  expect(submitTool).toMatchObject({
    name: "submit_form",
    description:
      "Submits the Contact us form on the page. Sends the entered contact or sign-up details.",
    readOnlyHint: false,
  });
  expect(submitTool?.inputSchema).toMatchObject({
    type: "object",
    properties: {
      name: {
        type: "string",
        description: "Contact name.",
      },
      email: {
        type: "string",
        description: "Contact email (email address).",
      },
      phone: {
        type: "string",
        description:
          "Phone number, such as 0803 123 4567 or +234 803 123 4567.",
      },
      message: {
        type: "string",
        description: "Message.",
      },
    },
    required: ["name", "email", "phone", "message"],
  });
  expect(JSON.stringify(submitTool?.inputSchema)).not.toContain("updates");
  expect(payTool).toMatchObject({
    name: "pay",
    description:
      "Pays ₦5,000.00 (NGN) for Deposit for your appointment. Moves real money.",
    readOnlyHint: false,
    consequentialHint: true,
  });
  expect(payTool?.inputSchema).toMatchObject({
    type: "object",
    properties: {
      confirm: {
        type: "boolean",
        description: "The person approved this payment.",
      },
    },
    required: ["confirm"],
  });
  expect(checkTool?.inputSchema).toMatchObject({
    type: "object",
    properties: {
      service: {
        type: "string",
        description: "Service ID to check.",
        enum: ["box-braids", "knotless"],
      },
      date: {
        type: "string",
        description: "Date to check as YYYY-MM-DD in the site's local time.",
      },
    },
    required: ["service", "date"],
  });

  const availability = await callTool(page, "check_availability", {
    service: "box-braids",
    date: BASE_DATE,
  });

  expect(availability.isError).toBe(false);
  expect(availability.result).toMatchObject({
    ok: true,
    data: {
      service: "box-braids",
      serviceLabel: "Box braids",
      date: BASE_DATE,
      freeTimes: ["09:00", "10:00", "13:00", "14:00", "15:00"],
    },
  });

  const booking = await callTool(page, "book_appointment", {
    service: "box-braids",
    date: BASE_DATE,
    time: "09:00",
    name: "Ada Obi",
    email: "ada@example.com",
  });

  expect(booking.isError).toBe(false);
  expect(booking.result).toMatchObject({
    ok: true,
    data: {
      reference: "AB-1001",
      service: "box-braids",
      serviceLabel: "Box braids",
      date: BASE_DATE,
      time: "09:00",
      name: "Ada Obi",
      email: "ada@example.com",
    },
  });

  const taken = await callTool(page, "book_appointment", {
    service: "box-braids",
    date: BASE_DATE,
    time: "11:00",
    name: "Ada Obi",
    email: "ada@example.com",
  });

  expect(taken.isError).toBe(true);
  expect(taken.result).toMatchObject({
    ok: false,
    code: "slot_taken",
    what: "11:00 on 2026-12-05 is no longer free.",
    fix: "Next free times: 2026-12-05 at 13:00, 2026-12-05 at 14:00, 2026-12-05 at 15:00.",
  });

  const choice = await callTool(page, "choose_option", {
    value: "shoulder",
  });

  expect(choice.isError).toBe(false);
  expect(choice.result).toMatchObject({
    ok: true,
    summary: "Selected Shoulder length for Braids length.",
    data: {
      value: "shoulder",
      label: "Shoulder length",
    },
  });

  const unavailableChoice = await callTool(page, "choose_option", {
    value: "waist",
  });

  expect(unavailableChoice.isError).toBe(true);
  expect(unavailableChoice.result).toMatchObject({
    ok: false,
    code: "unavailable",
    what: "Waist length is not available right now.",
    why: "Fully booked this week",
    fix: "Available choices are: shoulder (Shoulder length), mid-back (Mid-back).",
  });

  const search = await callTool(page, "search", { query: "box" });

  expect(search.isError).toBe(false);
  expect(search.result).toMatchObject({
    ok: true,
    summary: "Found 1 result for 'box'.",
    data: {
      query: "box",
      totalCount: 1,
      results: [
        {
          id: "box-braids",
          title: "Box braids",
          summary: "Neat box braids with a soft finish.",
          url: "#services",
        },
      ],
    },
  });

  const invalidSearch = await callTool(page, "search", {
    query: "braids",
    filters: { length: "huge" },
  });

  expect(invalidSearch.isError).toBe(true);
  expect(invalidSearch.result).toMatchObject({
    ok: false,
    code: "invalid_input",
    what: "Enter search words and valid filter values.",
    problems: [{ field: "filters.length" }],
  });

  const contactInput = {
    name: "Ada Obi",
    email: "ada@example.com",
    phone: "0803 123 4567",
    message: "Do you have space on Saturday?",
  };

  const contact = await callTool(page, "submit_form", contactInput);

  expect(contact.isError).toBe(false);
  expect(contact.result).toMatchObject({
    ok: true,
    summary: "Thank you, Ada Obi. We will reply soon.",
    data: {
      submitted: true,
      values: {
        name: "Ada Obi",
        email: "ada@example.com",
        phone: "+2348031234567",
        message: "Do you have space on Saturday?",
        updates: false,
      },
    },
  });

  const repeatedContact = await callTool(page, "submit_form", contactInput);

  expect(repeatedContact.isError).toBe(true);
  expect(repeatedContact.result).toMatchObject({
    ok: false,
    code: "already_done",
    what: "This Contact us form was already submitted.",
  });

  const consentContact = await callTool(page, "submit_form", {
    ...contactInput,
    updates: true,
  });

  expect(consentContact.isError).toBe(true);
  expect(consentContact.result).toMatchObject({
    ok: false,
    code: "needs_person",
    what: "An agent cannot set 'Send me style tips'.",
  });

  const invalidContact = await callTool(page, "submit_form", {
    name: "Ada Obi",
    email: "ada",
    phone: "123",
    message: "",
  });

  expect(invalidContact.isError).toBe(true);
  expect(invalidContact.result).toMatchObject({
    ok: false,
    code: "invalid_input",
    what: "Some form fields are missing or invalid.",
    problems: [{ field: "email" }, { field: "phone" }, { field: "message" }],
  });

  const unconfirmedCancel = await callTool(page, "cancel_booking", {});

  expect(unconfirmedCancel.isError).toBe(true);
  expect(unconfirmedCancel.result).toMatchObject({
    ok: false,
    code: "needs_confirmation",
    what: "Confirmation and a short reason are required before running Cancel my booking.",
    why: "This cancels Ada Obi's demo appointment on 5 December 2026 at 12:00. This action cannot be undone.",
    next: "Confirm with the person, then call cancel_booking with confirm: true and a short reason.",
  });

  const cancellation = await callTool(page, "cancel_booking", {
    confirm: true,
    reason: "Ada asked to cancel.",
  });

  expect(cancellation.isError).toBe(false);
  expect(cancellation.result).toMatchObject({
    ok: true,
    summary: "Your demo booking has been cancelled.",
    data: {
      confirmed: true,
      reason: "Ada asked to cancel.",
    },
  });

  const repeatedCancellation = await callTool(page, "cancel_booking", {
    confirm: true,
    reason: "Ada asked again.",
  });

  expect(repeatedCancellation.isError).toBe(true);
  expect(repeatedCancellation.result).toMatchObject({
    ok: false,
    code: "already_done",
    what: "Cancel my booking has already been completed.",
  });

  const unconfirmedPayment = await callTool(page, "pay", {});

  expect(unconfirmedPayment.isError).toBe(true);
  expect(unconfirmedPayment.result).toMatchObject({
    ok: false,
    code: "needs_confirmation",
    what: "Payment of ₦5,000.00 needs confirmation.",
  });

  const payment = await callTool(page, "pay", { confirm: true });

  expect(payment.isError).toBe(false);
  expect(payment.result).toMatchObject({
    ok: true,
    summary: "Paid ₦5,000.00. Reference: DEP-1001.",
    data: {
      reference: "DEP-1001",
      formattedAmount: "₦5,000.00",
      amount: 500000,
      currency: "NGN",
    },
  });

  const repeatedPayment = await callTool(page, "pay", { confirm: true });

  expect(repeatedPayment.isError).toBe(true);
  expect(repeatedPayment.result).toMatchObject({
    ok: false,
    code: "already_done",
    what: "Payment of ₦5,000.00 already succeeded (Reference: DEP-1001).",
  });
});
