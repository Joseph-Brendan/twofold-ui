import { expect, type Page, test } from "@playwright/test";

const BASE_DATE = "2026-12-05";

interface ToolInfo {
  readonly name: string;
  readonly description: string;
  readonly readOnlyHint: boolean | undefined;
  readonly consequentialHint: boolean | undefined;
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

test("S6.1 WebMCP lists both BookingForm actions and runs them as an agent", async ({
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
    .toEqual(["book_appointment", "check_availability"]);

  const tools = await readTools(page);
  const checkTool = tools.find((tool) => tool.name === "check_availability");
  const bookTool = tools.find((tool) => tool.name === "book_appointment");

  expect(checkTool).toMatchObject({
    name: "check_availability",
    readOnlyHint: true,
  });
  expect(bookTool).toMatchObject({
    name: "book_appointment",
    readOnlyHint: false,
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
});
